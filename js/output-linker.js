/**
 * MIRA Web Research/PkM <-> Publication & IPR Output Linker (#/tautan-luaran).
 * Includes Jaccard title-similarity recommender + 1-click linking + JSON export for LP2M.
 */

import {
  checkJournalInLyra,
  fetchLyraReferenceCache,
  getCachedLyraMemory,
  renderLyraGateResultHtml,
} from "./lyra-gate.js";
import { escHtml, safeHref, svgIcon } from "./proposal-wizard.js";
import {
  EXECUTION_ACTIVE_STATES,
  loadOutputLinkSubmissions,
  loadWorkflowSubmissions,
  resolveProjectOutputStatus,
  syncWorkflowToLocalServer,
  upsertOutputLinkSubmission,
  upsertWorkflowSubmission,
} from "./workflow-store.js";

export const OUTPUT_LINKS_KEY_PREFIX = "mira_output_links_v1:";
export const OUTPUT_LINK_SCHEMA_VERSION = "1.0";
export const OUTPUT_LINK_KIND = "mira_output_link_submission";

export const MANUAL_OUTPUT_TYPES = [
  "Jurnal Nasional (SINTA)",
  "Jurnal Internasional (Scopus/WoS)",
  "Prosiding",
  "Buku / Monograf",
  "HKI / Paten / Hak Cipta",
];

export const MANUAL_OUTPUT_STATUSES = [
  "Submitted",
  "Accepted / LoA",
  "Published",
];

const STOPWORDS = new Set([
  "dan", "atau", "yang", "di", "ke", "dari", "pada", "dalam", "untuk", "dengan", "sebagai",
  "terhadap", "atas", "melalui", "berbasis", "menggunakan", "studi", "kasus", "kota", "kabupaten",
  "the", "and", "of", "in", "on", "to", "for", "with", "using", "based", "study", "case",
  "pkm", "pm", "hibah", "penelitian", "pengabdian", "masyarakat", "program",
]);

export function tokenizeForJaccard(text) {
  const clean = String(text ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .trim();
  const tokens = new Set();
  for (const tok of clean.split(/\s+/)) {
    if (tok.length >= 3 && !STOPWORDS.has(tok)) {
      tokens.add(tok);
    }
  }
  return tokens;
}

export function jaccardSimilarity(textA, textB) {
  const a = textA instanceof Set ? textA : tokenizeForJaccard(textA);
  const b = textB instanceof Set ? textB : tokenizeForJaccard(textB);
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const tok of a) {
    if (b.has(tok)) inter += 1;
  }
  const union = a.size + b.size - inter;
  return union > 0 ? inter / union : 0;
}

export function recommendOutputsForProject(project, publications = [], iprs = [], alreadyLinkedKeys = new Set(), topN = 3) {
  const projTokens = tokenizeForJaccard(project?.title || "");
  const projYear = Number(project?.implementation_year || project?.proposal_year || 0);
  const candidates = [];

  for (const pub of publications || []) {
    const key = pub.pub_key || `db:${pub.db_publication_id}`;
    if (alreadyLinkedKeys.has(key)) continue;
    const base = jaccardSimilarity(projTokens, pub.title || "");
    if (base <= 0) continue;
    const py = Number(pub.year || 0);
    const yearBoost = projYear > 0 && py >= projYear && py <= projYear + 2 ? 0.08 : 0;
    const score = Math.min(1, base + yearBoost);
    if (score >= 0.14) {
      candidates.push({
        output_kind: "publication",
        output_key: key,
        db_publication_id: pub.db_publication_id ?? null,
        source_id: pub.source_id || "",
        title: pub.title || "",
        venue: pub.venue || "",
        year: pub.year || "",
        doi: pub.doi || "",
        rank_label: pub.rank_label || pub.lyra_quartile || pub.lyra_sinta_rank || "",
        similarity: Number(score.toFixed(3)),
      });
    }
  }

  for (const ipr of iprs || []) {
    const key = ipr.ipr_key || `db:${ipr.db_ip_id}`;
    if (alreadyLinkedKeys.has(key)) continue;
    const base = jaccardSimilarity(projTokens, ipr.title || "");
    if (base >= 0.14) {
      candidates.push({
        output_kind: "ipr",
        output_key: key,
        db_ip_id: ipr.db_ip_id ?? null,
        source_id: ipr.source_id || "",
        title: ipr.title || "",
        venue: ipr.ip_type || "HKI",
        year: ipr.year || "",
        doi: "",
        rank_label: ipr.ip_type || "HKI",
        similarity: Number(base.toFixed(3)),
      });
    }
  }

  candidates.sort((a, b) => b.similarity - a.similarity);
  return candidates.slice(0, topN);
}

export function loadCustomOutputLinks(userHash, storage = globalThis.localStorage) {
  if (!storage || !userHash) return [];
  try {
    const raw = storage.getItem(`${OUTPUT_LINKS_KEY_PREFIX}${userHash}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomOutputLinks(userHash, links, storage = globalThis.localStorage) {
  if (!storage || !userHash) return false;
  try {
    storage.setItem(`${OUTPUT_LINKS_KEY_PREFIX}${userHash}`, JSON.stringify(links));
    return true;
  } catch {
    return false;
  }
}

export function addCustomOutputLink(userHash, project, outputItem, method = "manual", storage = globalThis.localStorage) {
  const existing = loadCustomOutputLinks(userHash, storage);
  const isWorkflow = Boolean(project?._isWorkflow);
  const pidVal = isWorkflow ? String(project.submission_id || project.id || "").trim() : Number(project.id);
  const outKey =
    outputItem.output_key ||
    outputItem.pub_key ||
    outputItem.ipr_key ||
    `manual:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 6)}`;
  const linkKey = `${project.domain}:${pidVal}:${outKey}`;
  if (existing.some((l) => l.link_key === linkKey)) {
    return existing;
  }
  const outType = String(outputItem.output_type || "").trim();
  const isIpr =
    outputItem.output_kind === "ipr" ||
    Boolean(outputItem.ipr_key) ||
    /hki|paten|hak cipta/i.test(outType);
  const rec = {
    link_key: linkKey,
    submission_id: isWorkflow ? String(project.submission_id || project.id || "").trim() : "",
    is_workflow: isWorkflow,
    domain: project.domain,
    project_id: pidVal,
    project_source_id: project.source_id || "",
    project_title: project.title || "",
    project_year: Number(project.implementation_year || project.proposal_year || 0),
    leader_key: project.leader_key || project.leader?.key || "",
    leader_name: project.leader_name || project.leader?.name || "",
    output_kind: isIpr ? "ipr" : "publication",
    output_type: outType || (isIpr ? "HKI / Paten / Hak Cipta" : "Jurnal Nasional (SINTA)"),
    entry_mode: outputItem.entry_mode || (method === "manual_input" ? "manual_input" : "catalog_select"),
    output_key: outKey,
    db_publication_id: outputItem.db_publication_id ?? null,
    db_ip_id: outputItem.db_ip_id ?? null,
    source_id: outputItem.source_id || "",
    title: String(outputItem.title || "").trim(),
    venue: String(outputItem.venue || "").trim(),
    pub_status: String(outputItem.pub_status || "Published").trim(),
    year: outputItem.year ? Number(outputItem.year) : null,
    volume_issue_pages: String(outputItem.volume_issue_pages || "").trim(),
    issn_isbn: String(outputItem.issn_isbn || "").trim(),
    doi: String(outputItem.doi || "").trim(),
    url: String(outputItem.url || "").trim(),
    authors: String(outputItem.authors || "").trim(),
    lyra_status: String(outputItem.lyra_status || "").trim(),
    lyra_discontinued: Boolean(outputItem.lyra_discontinued),
    verification_status: String(outputItem.verification_status || "pending_verification"),
    match_method: method,
    created_at: new Date().toISOString(),
  };
  const next = [rec, ...existing];
  saveCustomOutputLinks(userHash, next, storage);
  return next;
}

export function removeCustomOutputLink(userHash, linkKey, storage = globalThis.localStorage) {
  const next = loadCustomOutputLinks(userHash, storage).filter((l) => l.link_key !== linkKey);
  saveCustomOutputLinks(userHash, next, storage);
  return next;
}

export function buildOutputLinkSubmissionPayload(lecturerProfile, customLinks = []) {
  return {
    schema_version: OUTPUT_LINK_SCHEMA_VERSION,
    kind: OUTPUT_LINK_KIND,
    exported_at: new Date().toISOString(),
    lecturer: {
      key: lecturerProfile?.key || "",
      person_id: lecturerProfile?.person_id ?? null,
      name: lecturerProfile?.display_name || lecturerProfile?.name || "",
      sinta_id: lecturerProfile?.sinta_id || "",
    },
    links: (customLinks || []).map((l) => ({
      link_key: l.link_key,
      submission_id: l.submission_id || "",
      is_workflow: Boolean(l.is_workflow),
      domain: l.domain,
      project_id: l.project_id,
      project_source_id: l.project_source_id,
      project_title: l.project_title || "",
      output_kind: l.output_kind,
      output_type: l.output_type || "",
      entry_mode: l.entry_mode || "catalog_select",
      db_publication_id: l.db_publication_id ?? null,
      db_ip_id: l.db_ip_id ?? null,
      source_id: l.source_id || "",
      title: l.title || "",
      venue: l.venue || "",
      pub_status: l.pub_status || "",
      year: l.year ?? null,
      volume_issue_pages: l.volume_issue_pages || "",
      issn_isbn: l.issn_isbn || "",
      doi: l.doi || "",
      url: l.url || "",
      authors: l.authors || "",
      lyra_status: l.lyra_status || "",
      verification_status: l.verification_status || "pending_verification",
      match_method: l.match_method || "manual",
    })),
  };
}

function matchIdentityInSub(personObj, lecturer) {
  if (!personObj || !lecturer?.profile) return false;
  const myKey = String(lecturer.profile.key || "").trim();
  const pk = String(personObj.key || personObj.lecturer_key || "").trim();
  if (myKey && pk) return pk === myKey;
  const mySinta = String(lecturer.profile.sinta_id || "").trim();
  const ps = String(personObj.sinta_id || "").trim();
  return Boolean(mySinta && ps && mySinta === ps);
}

function buildDefaultAuthorsForProject(proj, lecturer) {
  if (proj?._isWorkflow) {
    const names = [];
    if (proj.leader?.name) names.push(proj.leader.name);
    for (const m of proj.co_lecturers || []) {
      if (String(m?.approval_status || "approved").toLowerCase() === "approved" && m?.name) {
        names.push(m.name);
      }
    }
    if (names.length > 0) return names.join("; ");
  }
  const memNames = (proj?.members || [])
    .filter((m) => m && m.role_code !== "student" && m.name)
    .map((m) => m.name);
  if (memNames.length > 0) return memNames.join("; ");
  return lecturer?.profile?.display_name || lecturer?.profile?.name || "";
}

function getProjectKeyStr(proj) {
  return proj?._isWorkflow ? `wf:${proj.submission_id}` : `${proj.domain}:${proj.id}`;
}

export function renderOutputLinkerPage(container, ctx) {
  const {
    lecturer,
    catalog = null,
    allSubs: ctxAllSubs = null,
    state = {},
    onToast = () => {},
    downloadJson = () => {},
    openConfirmModal,
    lyraCache = null,
  } = ctx;
  const userHash = lecturer?.profile?.user_hash || "";
  const customLinks = loadCustomOutputLinks(userHash);
  const outputLinkRecords = loadOutputLinkSubmissions(catalog);
  const allSubs = Array.isArray(ctxAllSubs) ? ctxAllSubs : loadWorkflowSubmissions(catalog);

  const activeWorkflowProjects = [];
  const seenWfSourceIds = new Set();
  for (const s of allSubs) {
    if (!s || typeof s !== "object") continue;
    const wf = String(s.workflow_state || "").trim().toLowerCase();
    if (!EXECUTION_ACTIVE_STATES.has(wf)) continue;
    const isLeader = matchIdentityInSub(s.leader, lecturer);
    const isMember =
      !isLeader &&
      (s.co_lecturers || []).some(
        (m) =>
          matchIdentityInSub(m, lecturer) &&
          String(m.approval_status || "approved").trim().toLowerCase() === "approved"
      );
    if (!isLeader && !isMember) continue;
    const sid = String(s.submission_id || "").trim();
    if (sid) seenWfSourceIds.add(`MIRA-PROP-${sid}`);
    activeWorkflowProjects.push({
      ...s,
      id: sid,
      submission_id: sid,
      _isWorkflow: true,
      _domLabel: String(s.domain || "").toLowerCase() === "pkm" ? "PkM" : "Penelitian",
      domain: String(s.domain || "").toLowerCase() === "pkm" ? "pkm" : "research",
      source_id: s.blind_code || sid,
      implementation_year: s.implementation_year || s.proposal_year || 2026,
      proposal_year: s.proposal_year || 2026,
      scheme_name: s.scheme_name || s.grant_call_code || "-",
      my_role: isLeader ? "leader" : "member",
      leader_key: s.leader?.key || "",
      leader_name: s.leader?.name || "",
      linked_publications: [],
    });
  }

  const historicalProjects = [
    ...(lecturer.researches || []).map((r) => ({ ...r, _isWorkflow: false, _domLabel: "Penelitian" })),
    ...(lecturer.pkms || []).map((p) => ({ ...p, _isWorkflow: false, _domLabel: "PkM" })),
  ]
    .filter((p) => {
      const sid = String(p.source_id || "").trim();
      return !sid || !seenWfSourceIds.has(sid);
    })
    .sort((a, b) => Number(b.implementation_year || b.proposal_year || 0) - Number(a.implementation_year || a.proposal_year || 0));

  const allProjects = [...activeWorkflowProjects, ...historicalProjects];

  const filterStatus = state.linkerFilter || "all";
  const searchQuery = String(state.linkerQuery || "").trim().toLowerCase();
  const showRecs = Boolean(state.linkerShowRecs);
  if (!state.linkerManualDrafts || typeof state.linkerManualDrafts !== "object") {
    state.linkerManualDrafts = {};
  }

  const enrichedProjects = allProjects.map((proj) => {
    const projKey = getProjectKeyStr(proj);
    const dbLinked = proj.linked_publications || [];
    const outStatus = resolveProjectOutputStatus(proj, {
      isWorkflow: proj._isWorkflow,
      customLinks,
      outputLinkRecords,
    });
    const userLinked = outStatus.links;
    const totalLinked = dbLinked.length + userLinked.length;
    const status =
      outStatus.status === "verified"
        ? "TERTAUT"
        : outStatus.status === "pending_verification"
          ? "MENUNGGU_VERIFIKASI"
          : "BELUM_ADA_LUARAN";

    const linkedKeys = new Set();
    for (const dp of dbLinked) linkedKeys.add(`db:${dp.publication_id}`);
    for (const ul of userLinked) {
      if (ul.output_key) linkedKeys.add(ul.output_key);
    }

    const recs = showRecs
      ? recommendOutputsForProject(proj, lecturer.publications || [], lecturer.iprs || [], linkedKeys, 3)
      : [];

    return { proj, projKey, dbLinked, userLinked, totalLinked, outStatus, status, recs };
  });

  const filtered = enrichedProjects.filter(({ proj, status }) => {
    if (filterStatus === "TERTAUT" && status !== "TERTAUT") return false;
    if (filterStatus === "MENUNGGU_VERIFIKASI" && status !== "MENUNGGU_VERIFIKASI") return false;
    if (filterStatus === "BELUM_ADA_LUARAN" && status !== "BELUM_ADA_LUARAN") return false;
    if (searchQuery && !String(proj.title || "").toLowerCase().includes(searchQuery)) return false;
    return true;
  });

  const verifiedCount = enrichedProjects.filter((x) => x.status === "TERTAUT").length;
  const pendingCount = enrichedProjects.filter((x) => x.status === "MENUNGGU_VERIFIKASI").length;
  const unlinkedCount = enrichedProjects.filter((x) => x.status === "BELUM_ADA_LUARAN").length;

  const allOutputs = [
    ...(lecturer.publications || []).map((p) => ({
      output_key: p.pub_key,
      output_kind: "publication",
      db_publication_id: p.db_publication_id,
      source_id: p.source_id,
      title: p.title,
      venue: p.venue || "",
      year: p.year,
      doi: p.doi,
      url: p.url || "",
      label: `[Pub ${p.year || "-"}] ${p.title}`,
    })),
    ...(lecturer.iprs || []).map((ip) => ({
      output_key: ip.ipr_key,
      output_kind: "ipr",
      db_ip_id: ip.db_ip_id,
      source_id: ip.source_id,
      title: ip.title,
      venue: ip.ip_type || "HKI",
      year: ip.year,
      doi: "",
      url: ip.url || "",
      label: `[HKI ${ip.year || "-"}] ${ip.title}`,
    })),
  ];

  const getManualDraft = (projKey, proj) => {
    if (!state.linkerManualDrafts[projKey]) {
      state.linkerManualDrafts[projKey] = {
        output_type: MANUAL_OUTPUT_TYPES[0],
        title: "",
        venue: "",
        pub_status: MANUAL_OUTPUT_STATUSES[2],
        year: String(proj?.implementation_year || proj?.proposal_year || 2026),
        volume_issue_pages: "",
        issn_isbn: "",
        doi: "",
        url: "",
        authors: buildDefaultAuthorsForProject(proj, lecturer),
        lyra_result: null,
      };
    }
    return state.linkerManualDrafts[projKey];
  };

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${svgIcon("link")} Tautan Penelitian &amp; PkM ↔ Publikasi / HKI</h2>
          <p class="card-subtitle">Tautkan kegiatan Penelitian/PkM (${allProjects.length}, termasuk Siklus Aktif) dengan publikasi/HKI VEGA (${allOutputs.length}) atau ajukan input luaran manual untuk diverifikasi Admin LP2M.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-gold btn-sm" id="btn-run-jaccard">${svgIcon("zap")} Rekomendasi Otomatis</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-export-links" ${customLinks.length === 0 ? "disabled" : ""}>${svgIcon("download")} Simpan &amp; Unduh Tautan Luaran (${customLinks.length})</button>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px;">
        <button type="button" class="btn btn-sm ${filterStatus === "all" ? "btn-primary" : "btn-outline"}" data-link-filter="all" aria-pressed="${filterStatus === "all" ? "true" : "false"}">Semua (${enrichedProjects.length})</button>
        <button type="button" class="btn btn-sm ${filterStatus === "BELUM_ADA_LUARAN" ? "btn-primary" : "btn-outline"}" data-link-filter="BELUM_ADA_LUARAN" aria-pressed="${filterStatus === "BELUM_ADA_LUARAN" ? "true" : "false"}">Belum Ada Luaran (${unlinkedCount})</button>
        <button type="button" class="btn btn-sm ${filterStatus === "MENUNGGU_VERIFIKASI" ? "btn-primary" : "btn-outline"}" data-link-filter="MENUNGGU_VERIFIKASI" aria-pressed="${filterStatus === "MENUNGGU_VERIFIKASI" ? "true" : "false"}">Menunggu Verifikasi (${pendingCount})</button>
        <button type="button" class="btn btn-sm ${filterStatus === "TERTAUT" ? "btn-primary" : "btn-outline"}" data-link-filter="TERTAUT" aria-pressed="${filterStatus === "TERTAUT" ? "true" : "false"}">Luaran Terverifikasi (${verifiedCount})</button>
        <label class="sr-only" for="linker-search">Cari judul penelitian atau PkM</label>
        <input type="search" class="form-control" style="max-width:300px;margin-left:auto;" id="linker-search" value="${escHtml(state.linkerQuery || "")}" placeholder="Cari judul penelitian/PkM..." />
      </div>

      <div style="display:flex;flex-direction:column;gap:12px;">
        ${
          filtered.length === 0
            ? `<div class="empty-state-box">
                 <p>${allProjects.length === 0 ? "Belum ada data Penelitian atau PkM tercatat untuk ditautkan pada akun ini." : "Tidak ada kegiatan yang cocok dengan filter atau kata kunci pencarian saat ini."}</p>
                 ${allProjects.length > 0 ? `<button type="button" class="btn btn-outline btn-sm" id="btn-linker-reset-filter">${svgIcon("refresh")} Reset Filter &amp; Pencarian</button>` : ""}
               </div>`
            : filtered
                .slice(0, 60)
                .map(({ proj, projKey, dbLinked, userLinked, status, recs }) => {
                  const statusBadgeHtml =
                    status === "TERTAUT"
                      ? `<span class="badge badge-green">Luaran Terverifikasi</span>`
                      : status === "MENUNGGU_VERIFIKASI"
                        ? `<span class="badge badge-blue">Menunggu Verifikasi Admin LP2M</span>`
                        : `<span class="badge badge-red">Belum Ada Luaran</span>`;
                  const isManualOpen = state.linkerManualOpenFor === projKey;
                  const mDraft = isManualOpen ? getManualDraft(projKey, proj) : null;
                  const domIdSlug = escHtml(projKey.replace(/[^a-zA-Z0-9_-]/g, "_"));

                  return `
              <div style="border:1px solid var(--border-subtle);border-radius:var(--radius-md);padding:14px;background:var(--bg-surface);" data-linker-card="${escHtml(projKey)}">
                <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap;">
                  <div style="flex:1;min-width:0;">
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                      ${proj._isWorkflow ? `<span class="badge badge-green">[Siklus Aktif]</span>` : ""}
                      <span class="badge ${proj.domain === "research" ? "badge-blue" : "badge-gold"}">${escHtml(proj._domLabel)} ${escHtml(proj.implementation_year || proj.proposal_year || "")}</span>
                      ${statusBadgeHtml}
                      <span class="badge badge-slate">${escHtml(proj.my_role === "leader" ? "Ketua" : "Anggota")}</span>
                      <span class="badge badge-slate">${escHtml(proj.source_id)}</span>
                    </div>
                    <strong style="font-size:14px;color:var(--bima-navy);">${escHtml(proj.title)}</strong>
                    <div style="font-size:12.5px;color:var(--text-muted);margin-top:2px;">Skema: ${escHtml(proj.scheme_name || "-")} &bull; Ketua: ${escHtml(proj.leader_name || lecturer?.profile?.display_name || "-")}</div>
                  </div>
                </div>

                ${
                  dbLinked.length > 0 || userLinked.length > 0
                    ? `<div style="margin-top:10px;padding:10px 12px;background:var(--emerald-tint);border:1px solid var(--emerald-border);border-radius:var(--radius-sm);font-size:12.5px;">
                        <b>Luaran Tertaut &amp; Pengajuan Verifikasi:</b>
                        <ul style="margin:4px 0 0 18px;padding:0;">
                          ${dbLinked.map((dp) => `<li>[LP2M DB] <b>${escHtml(dp.title)}</b> (${escHtml(dp.year || "-")}, ${escHtml(dp.venue || "-")}) <span class="badge badge-green">Terverifikasi</span></li>`).join("")}
                          ${userLinked
                            .map((ul) => {
                              const isVer = String(ul.verification_status || "").toLowerCase() === "verified";
                              const href = safeHref(ul.url);
                              return `<li style="margin-top:4px;">
                                [${escHtml(ul.entry_mode === "manual_input" ? ul.output_type || "Input Manual" : "Tautan MIRA")}]
                                <b>${escHtml(ul.title)}</b>
                                (${escHtml(ul.year || "-")}${ul.venue ? `, ${escHtml(ul.venue)}` : ""}${ul.pub_status ? ` &bull; ${escHtml(ul.pub_status)}` : ""})
                                ${ul.doi ? ` &bull; DOI: <code>${escHtml(ul.doi)}</code>` : ""}
                                ${href ? ` &bull; <a href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">[Bukti/Tautan]</a>` : ""}
                                <span class="badge ${isVer ? "badge-green" : "badge-blue"}" style="margin-left:4px;">${isVer ? "Terverifikasi" : "Menunggu Verifikasi Admin LP2M"}</span>
                                ${!isVer ? `<button type="button" class="btn btn-outline btn-sm" style="padding:2px 8px;font-size:12px;margin-left:6px;" data-unlink-key="${escHtml(ul.link_key)}">Batalkan</button>` : ""}
                              </li>`;
                            })
                            .join("")}
                        </ul>
                      </div>`
                    : ""
                }

                ${
                  showRecs && recs.length > 0
                    ? `<div style="margin-top:10px;padding:10px 12px;background:var(--amber-tint);border:1px solid var(--amber-border);border-radius:var(--radius-sm);font-size:12.5px;">
                        <b>Rekomendasi Kemiripan Judul:</b>
                        ${recs
                          .map(
                            (r, idx) => `
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px;flex-wrap:wrap;">
                            <span><b>${Math.round(r.similarity * 100)}%</b> &mdash; ${escHtml(r.title)} (${escHtml(r.year || "-")})</span>
                            <button type="button" class="btn btn-primary btn-sm" data-quick-link="${escHtml(projKey)}::${idx}">${svgIcon("link")} Tautkan 1-Klik</button>
                          </div>`
                          )
                          .join("")}
                      </div>`
                    : ""
                }

                <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;align-items:center;">
                  <label class="sr-only" for="manual-sel-${domIdSlug}">Pilih publikasi atau HKI untuk ${escHtml(proj.title)}</label>
                  <select class="form-select" style="flex:1;min-width:min(100%, 240px);" id="manual-sel-${domIdSlug}">
                    <option value="">-- Pilih dari Daftar Publikasi / HKI VEGA/LP2M --</option>
                    ${allOutputs.map((o) => `<option value="${escHtml(o.output_key)}">${escHtml(o.label.slice(0, 110))}</option>`).join("")}
                  </select>
                  <button type="button" class="btn btn-outline btn-sm" data-manual-link="${escHtml(projKey)}">${svgIcon("link")} Tautkan Pilihan</button>
                  <button type="button" class="btn ${isManualOpen ? "btn-gold" : "btn-primary"} btn-sm" data-toggle-manual-form="${escHtml(projKey)}">${svgIcon("plus")} ${isManualOpen ? "Tutup Form Manual" : "+ Input Luaran Manual"}</button>
                </div>

                ${
                  isManualOpen && mDraft
                    ? `<div class="mira-dossier-box" style="margin-top:12px;" data-manual-form="${escHtml(projKey)}">
                         <div class="mira-section-heading">${svgIcon("plus")} Formulir Input Luaran Manual (Jalur Hybrid)</div>
                         <div class="grid-3">
                           <div class="form-group">
                             <label class="form-label" for="man-type-${domIdSlug}">Jenis Luaran *</label>
                             <select class="form-select" id="man-type-${domIdSlug}" data-man-field="output_type" data-man-proj="${escHtml(projKey)}">
                               ${MANUAL_OUTPUT_TYPES.map((t) => `<option value="${escHtml(t)}" ${mDraft.output_type === t ? "selected" : ""}>${escHtml(t)}</option>`).join("")}
                             </select>
                           </div>
                           <div class="form-group">
                             <label class="form-label" for="man-status-${domIdSlug}">Status Luaran *</label>
                             <select class="form-select" id="man-status-${domIdSlug}" data-man-field="pub_status" data-man-proj="${escHtml(projKey)}">
                               ${MANUAL_OUTPUT_STATUSES.map((st) => `<option value="${escHtml(st)}" ${mDraft.pub_status === st ? "selected" : ""}>${escHtml(st)}</option>`).join("")}
                             </select>
                           </div>
                           <div class="form-group">
                             <label class="form-label" for="man-year-${domIdSlug}">Tahun Terbit *</label>
                             <input type="number" min="1990" max="2100" class="form-control" id="man-year-${domIdSlug}" data-man-field="year" data-man-proj="${escHtml(projKey)}" value="${escHtml(mDraft.year)}" placeholder="2026" />
                           </div>
                         </div>
                         <div class="form-group">
                           <label class="form-label" for="man-title-${domIdSlug}">Judul Artikel / Luaran *</label>
                           <input type="text" class="form-control" id="man-title-${domIdSlug}" data-man-field="title" data-man-proj="${escHtml(projKey)}" value="${escHtml(mDraft.title)}" placeholder="Judul artikel jurnal, prosiding, buku, atau ciptaan HKI..." />
                         </div>
                         <div class="grid-2">
                           <div class="form-group">
                             <label class="form-label" for="man-venue-${domIdSlug}">Nama Jurnal / Penerbit / Forum *</label>
                             <div style="display:flex;gap:6px;flex-wrap:wrap;">
                               <input type="text" class="form-control" style="flex:1;min-width:180px;" id="man-venue-${domIdSlug}" data-man-field="venue" data-man-proj="${escHtml(projKey)}" value="${escHtml(mDraft.venue)}" placeholder="Nama jurnal / penerbit / konferensi..." />
                               <button type="button" class="btn btn-gold btn-sm" data-man-lyra-check="${escHtml(projKey)}">${svgIcon("search")} Cek LYRA</button>
                             </div>
                           </div>
                           <div class="form-group">
                             <label class="form-label" for="man-issn-${domIdSlug}">ISSN / ISBN / No. Permohonan HKI</label>
                             <input type="text" class="form-control" id="man-issn-${domIdSlug}" data-man-field="issn_isbn" data-man-proj="${escHtml(projKey)}" value="${escHtml(mDraft.issn_isbn)}" placeholder="Contoh: 2597-4637 atau ISBN / EC00..." />
                           </div>
                         </div>
                         ${mDraft.lyra_result ? `<div id="man-lyra-preview-${domIdSlug}" style="margin-bottom:10px;">${renderLyraGateResultHtml(mDraft.lyra_result)}</div>` : ""}
                         <div class="grid-3">
                           <div class="form-group">
                             <label class="form-label" for="man-vol-${domIdSlug}">Volume / Nomor / Halaman</label>
                             <input type="text" class="form-control" id="man-vol-${domIdSlug}" data-man-field="volume_issue_pages" data-man-proj="${escHtml(projKey)}" value="${escHtml(mDraft.volume_issue_pages)}" placeholder="Vol. 5 No. 2, hal. 10-20" />
                           </div>
                           <div class="form-group">
                             <label class="form-label" for="man-doi-${domIdSlug}">DOI (Opsional)</label>
                             <input type="text" class="form-control" id="man-doi-${domIdSlug}" data-man-field="doi" data-man-proj="${escHtml(projKey)}" value="${escHtml(mDraft.doi)}" placeholder="10.xxxx/xxxxx" />
                           </div>
                           <div class="form-group">
                             <label class="form-label" for="man-url-${domIdSlug}">Tautan Artikel / Bukti LoA (https://...) *</label>
                             <input type="url" class="form-control" id="man-url-${domIdSlug}" data-man-field="url" data-man-proj="${escHtml(projKey)}" value="${escHtml(mDraft.url)}" placeholder="https://..." />
                           </div>
                         </div>
                         <div class="form-group">
                           <label class="form-label" for="man-authors-${domIdSlug}">Daftar Penulis / Anggota</label>
                           <input type="text" class="form-control" id="man-authors-${domIdSlug}" data-man-field="authors" data-man-proj="${escHtml(projKey)}" value="${escHtml(mDraft.authors)}" placeholder="Nama Penulis 1, Nama Penulis 2..." />
                         </div>
                         <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
                           <button type="button" class="btn btn-outline btn-sm" data-toggle-manual-form="${escHtml(projKey)}">Batal</button>
                           <button type="button" class="btn btn-primary btn-sm" data-submit-manual-output="${escHtml(projKey)}">${svgIcon("send")} Simpan &amp; Ajukan Verifikasi Luaran</button>
                         </div>
                       </div>`
                    : ""
                }
              </div>`;
                })
                .join("")
        }
      </div>
    </div>
  `;

  const rerender = () => renderOutputLinkerPage(container, ctx);

  const syncLinkToWorkflowAndServer = async (matchProj, rec) => {
    upsertOutputLinkSubmission(rec, catalog);
    if (matchProj._isWorkflow && matchProj.submission_id) {
      const subsNow = loadWorkflowSubmissions(catalog);
      const subTarget = subsNow.find((s) => s.submission_id === matchProj.submission_id);
      if (subTarget) {
        const prevOutputs = Array.isArray(subTarget.linked_outputs) ? subTarget.linked_outputs : [];
        const nextOutputs = [rec, ...prevOutputs.filter((o) => o.link_key !== rec.link_key)];
        upsertWorkflowSubmission(
          {
            ...subTarget,
            linked_outputs: nextOutputs,
          },
          catalog
        );
      }
    }
    const serverRec = {
      ...rec,
      record_id: rec.record_id || rec.link_key,
      article_url: rec.article_url || rec.url || "",
      status: rec.status || rec.pub_status || "Submitted",
      issn_isbn_hki: rec.issn_isbn_hki || rec.issn_isbn || "",
    };
    await syncWorkflowToLocalServer("/api/local/save-output-link", {
      record: serverRec,
      link: serverRec,
      lecturer: {
        key: lecturer?.profile?.key || "",
        person_id: lecturer?.profile?.person_id ?? null,
        name: lecturer?.profile?.display_name || lecturer?.profile?.name || "",
      },
    });
  };

  container.querySelector("#btn-linker-reset-filter")?.addEventListener("click", () => {
    state.linkerFilter = "all";
    state.linkerQuery = "";
    rerender();
  });

  container.querySelector("#btn-run-jaccard")?.addEventListener("click", () => {
    state.linkerShowRecs = true;
    onToast("Rekomendasi kemiripan judul dihitung untuk seluruh penelitian & PkM Anda.");
    rerender();
  });

  container.querySelectorAll("[data-link-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.linkerFilter = btn.getAttribute("data-link-filter");
      rerender();
    });
  });

  container.querySelector("#linker-search")?.addEventListener("input", (e) => {
    state.linkerQuery = e.target.value;
    rerender();
    const inp = container.querySelector("#linker-search");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });

  container.querySelectorAll("[data-toggle-manual-form]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const pk = btn.getAttribute("data-toggle-manual-form");
      state.linkerManualOpenFor = state.linkerManualOpenFor === pk ? null : pk;
      rerender();
    });
  });

  container.querySelectorAll("[data-man-field]").forEach((el) => {
    const evName = el.tagName === "SELECT" ? "change" : "input";
    el.addEventListener(evName, (e) => {
      const pk = el.getAttribute("data-man-proj");
      const fld = el.getAttribute("data-man-field");
      const match = enrichedProjects.find((x) => x.projKey === pk);
      if (match && fld) {
        const d = getManualDraft(pk, match.proj);
        d[fld] = e.target.value;
        if (fld === "venue" || fld === "issn_isbn") {
          d.lyra_result = null;
        }
      }
    });
  });

  const runLyraCheckForDraft = async (mDraft) => {
    const cache = lyraCache || getCachedLyraMemory() || (await fetchLyraReferenceCache().catch(() => null));
    const res = checkJournalInLyra({ issn: mDraft.issn_isbn, title: mDraft.venue }, cache);
    mDraft.lyra_result = res;
    if (res.matched && res.issn && !mDraft.issn_isbn) {
      mDraft.issn_isbn = res.issn;
    }
    return res;
  };

  container.querySelectorAll("[data-man-lyra-check]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const pk = btn.getAttribute("data-man-lyra-check");
      const match = enrichedProjects.find((x) => x.projKey === pk);
      if (!match) return;
      const d = getManualDraft(pk, match.proj);
      if (!String(d.venue || "").trim() && !String(d.issn_isbn || "").trim()) {
        onToast("Isi Nama Jurnal atau ISSN terlebih dahulu untuk cek LYRA.", true);
        return;
      }
      btn.disabled = true;
      const res = await runLyraCheckForDraft(d);
      if (res.discontinued) {
        onToast("DISCONTINUED_BLOCK: Jurnal berstatus Scopus DISCONTINUED dan diblokir!", true);
      } else if (res.matched) {
        onToast(`LYRA terverifikasi: ${res.scopus_status || "Aktif"}${res.quartile ? ` (${res.quartile})` : ""}${res.sinta_rank ? ` SINTA ${res.sinta_rank}` : ""}`);
      } else {
        onToast("Jurnal belum ditemukan pada indeks LYRA; pastikan nama/ISSN valid.", false);
      }
      rerender();
    });
  });

  container.querySelectorAll("[data-submit-manual-output]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const pk = btn.getAttribute("data-submit-manual-output");
      const match = enrichedProjects.find((x) => x.projKey === pk);
      if (!match) return;
      const d = getManualDraft(pk, match.proj);
      const title = String(d.title || "").trim();
      const venue = String(d.venue || "").trim();
      const yearNum = Number(d.year || 0);
      const safeUrl = safeHref(d.url);
      if (!title) {
        onToast("Judul Artikel / Luaran wajib diisi.", true);
        return;
      }
      if (!venue) {
        onToast("Nama Jurnal / Penerbit / Forum wajib diisi.", true);
        return;
      }
      if (!Number.isFinite(yearNum) || yearNum < 1990 || yearNum > 2100) {
        onToast("Tahun Terbit harus valid (mis. 2026).", true);
        return;
      }
      if (!safeUrl) {
        onToast("Tautan Artikel / Bukti LoA wajib diisi dan diawali http:// atau https://.", true);
        return;
      }

      const isJournalType = /jurnal/i.test(String(d.output_type || ""));
      let lyraRes = d.lyra_result;
      if (!lyraRes && (isJournalType || String(d.issn_isbn || "").trim())) {
        const mem = lyraCache || getCachedLyraMemory();
        if (mem) {
          lyraRes = checkJournalInLyra({ issn: d.issn_isbn, title: venue }, mem);
          d.lyra_result = lyraRes;
        }
      }
      if (lyraRes?.discontinued) {
        onToast("DIBLOKIR LYRA GATE: Jurnal berstatus Scopus DISCONTINUED tidak dapat diajukan sebagai luaran!", true);
        rerender();
        return;
      }

      const lyraStatusLabel = lyraRes?.matched
        ? [lyraRes.scopus_status, lyraRes.quartile, lyraRes.sinta_rank ? `SINTA ${lyraRes.sinta_rank}` : ""]
            .filter(Boolean)
            .join(" ")
        : lyraRes?.checked
          ? lyraRes.scopus_status || "Belum Terindeks LYRA"
          : "";

      const itemPayload = {
        output_type: d.output_type,
        entry_mode: "manual_input",
        title,
        venue,
        pub_status: d.pub_status || "Published",
        year: yearNum,
        volume_issue_pages: String(d.volume_issue_pages || "").trim(),
        issn_isbn: String(d.issn_isbn || "").trim(),
        doi: String(d.doi || "").trim(),
        url: safeUrl,
        authors: String(d.authors || "").trim() || buildDefaultAuthorsForProject(match.proj, lecturer),
        lyra_status: lyraStatusLabel,
        lyra_discontinued: false,
        verification_status: "pending_verification",
      };

      btn.disabled = true;
      const nextLinks = addCustomOutputLink(userHash, match.proj, itemPayload, "manual_input");
      const savedRec = nextLinks[0];
      await syncLinkToWorkflowAndServer(match.proj, savedRec);
      state.linkerManualOpenFor = null;
      delete state.linkerManualDrafts[pk];
      onToast("Luaran manual berhasil disimpan & diajukan untuk verifikasi Admin LP2M!");
      rerender();
    });
  });

  container.querySelectorAll("[data-quick-link]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const [pk, idxStr] = String(btn.getAttribute("data-quick-link") || "").split("::");
      const match = enrichedProjects.find((x) => x.projKey === pk);
      const rec = match?.recs?.[Number(idxStr)];
      if (match && rec) {
        const nextLinks = addCustomOutputLink(userHash, match.proj, { ...rec, entry_mode: "jaccard" }, `jaccard:${rec.similarity}`);
        await syncLinkToWorkflowAndServer(match.proj, nextLinks[0]);
        onToast("Luaran berhasil ditautkan & diajukan untuk verifikasi Admin LP2M!");
        rerender();
      }
    });
  });

  container.querySelectorAll("[data-manual-link]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const pk = btn.getAttribute("data-manual-link");
      const domIdSlug = String(pk || "").replace(/[^a-zA-Z0-9_-]/g, "_");
      const sel = container.querySelector(`#manual-sel-${domIdSlug}`);
      const chosen = allOutputs.find((o) => o.output_key === sel?.value);
      const match = enrichedProjects.find((x) => x.projKey === pk);
      if (match && chosen) {
        const nextLinks = addCustomOutputLink(userHash, match.proj, { ...chosen, entry_mode: "catalog_select" }, "manual");
        await syncLinkToWorkflowAndServer(match.proj, nextLinks[0]);
        onToast("Luaran berhasil ditautkan & diajukan untuk verifikasi Admin LP2M!");
        rerender();
      }
    });
  });

  container.querySelectorAll("[data-unlink-key]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const linkKey = btn.getAttribute("data-unlink-key");
      const doUnlink = () => {
        removeCustomOutputLink(userHash, linkKey);
        onToast("Tautan luaran baru telah dibatalkan.");
        rerender();
      };
      if (typeof openConfirmModal === "function") {
        openConfirmModal({
          title: "Konfirmasi Batalkan Tautan Luaran",
          message: "Apakah Anda yakin ingin membatalkan tautan luaran ini dari daftar browser Anda?",
          confirmLabel: "Ya, Batalkan Tautan",
          confirmVariant: "danger",
          triggerEl: btn,
          onConfirm: doUnlink,
        });
      } else {
        doUnlink();
      }
    });
  });

  container.querySelector("#btn-export-links")?.addEventListener("click", () => {
    const payload = buildOutputLinkSubmissionPayload(lecturer.profile, loadCustomOutputLinks(userHash));
    downloadJson(`mira_tautan_luaran_${lecturer.profile.key}.json`, payload);
    onToast("Berkas tautan luaran berhasil diunduh untuk LP2M.");
  });
}