/**
 * MIRA Web Research/PkM <-> Publication & IPR Output Linker (#/tautan-luaran).
 * Includes Jaccard title-similarity recommender + 1-click linking + JSON export for LP2M.
 */

import { escHtml, svgIcon } from "./proposal-wizard.js";

export const OUTPUT_LINKS_KEY_PREFIX = "mira_output_links_v1:";
export const OUTPUT_LINK_SCHEMA_VERSION = "1.0";
export const OUTPUT_LINK_KIND = "mira_output_link_submission";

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
  const outKey = outputItem.output_key || outputItem.pub_key || outputItem.ipr_key;
  const linkKey = `${project.domain}:${project.id}:${outKey}`;
  if (existing.some((l) => l.link_key === linkKey)) {
    return existing;
  }
  const rec = {
    link_key: linkKey,
    domain: project.domain,
    project_id: Number(project.id),
    project_source_id: project.source_id || "",
    project_title: project.title || "",
    output_kind: outputItem.output_kind || (outputItem.ipr_key ? "ipr" : "publication"),
    output_key: outKey,
    db_publication_id: outputItem.db_publication_id ?? null,
    db_ip_id: outputItem.db_ip_id ?? null,
    source_id: outputItem.source_id || "",
    title: outputItem.title || "",
    doi: outputItem.doi || "",
    year: outputItem.year || null,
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
      domain: l.domain,
      project_id: l.project_id,
      project_source_id: l.project_source_id,
      output_kind: l.output_kind,
      db_publication_id: l.db_publication_id ?? null,
      db_ip_id: l.db_ip_id ?? null,
      source_id: l.source_id || "",
      title: l.title || "",
      doi: l.doi || "",
      match_method: l.match_method || "manual",
    })),
  };
}

export function renderOutputLinkerPage(container, ctx) {
  const { lecturer, state, onToast, downloadJson, openConfirmModal } = ctx;
  const userHash = lecturer?.profile?.user_hash || "";
  const customLinks = loadCustomOutputLinks(userHash);
  const allProjects = [
    ...(lecturer.researches || []).map((r) => ({ ...r, _domLabel: "Penelitian" })),
    ...(lecturer.pkms || []).map((p) => ({ ...p, _domLabel: "PkM" })),
  ].sort((a, b) => Number(b.implementation_year || b.proposal_year || 0) - Number(a.implementation_year || a.proposal_year || 0));

  const filterStatus = state.linkerFilter || "all";
  const searchQuery = String(state.linkerQuery || "").trim().toLowerCase();
  const showRecs = Boolean(state.linkerShowRecs);

  const enrichedProjects = allProjects.map((proj) => {
    const dbLinked = proj.linked_publications || [];
    const userLinked = customLinks.filter((l) => l.domain === proj.domain && Number(l.project_id) === Number(proj.id));
    const totalLinked = dbLinked.length + userLinked.length;
    const status = totalLinked > 0 ? "TERTAUT" : "BELUM_ADA_LUARAN";

    const linkedKeys = new Set();
    for (const dp of dbLinked) linkedKeys.add(`db:${dp.publication_id}`);
    for (const ul of userLinked) linkedKeys.add(ul.output_key);

    const recs = showRecs
      ? recommendOutputsForProject(proj, lecturer.publications || [], lecturer.iprs || [], linkedKeys, 3)
      : [];

    return { proj, dbLinked, userLinked, totalLinked, status, recs };
  });

  const filtered = enrichedProjects.filter(({ proj, status }) => {
    if (filterStatus === "TERTAUT" && status !== "TERTAUT") return false;
    if (filterStatus === "BELUM_ADA_LUARAN" && status !== "BELUM_ADA_LUARAN") return false;
    if (searchQuery && !String(proj.title || "").toLowerCase().includes(searchQuery)) return false;
    return true;
  });

  const linkedCount = enrichedProjects.filter((x) => x.status === "TERTAUT").length;
  const unlinkedCount = enrichedProjects.length - linkedCount;

  const allOutputs = [
    ...(lecturer.publications || []).map((p) => ({
      output_key: p.pub_key,
      output_kind: "publication",
      db_publication_id: p.db_publication_id,
      source_id: p.source_id,
      title: p.title,
      year: p.year,
      doi: p.doi,
      label: `[Pub ${p.year || "-"}] ${p.title}`,
    })),
    ...(lecturer.iprs || []).map((ip) => ({
      output_key: ip.ipr_key,
      output_kind: "ipr",
      db_ip_id: ip.db_ip_id,
      source_id: ip.source_id,
      title: ip.title,
      year: ip.year,
      doi: "",
      label: `[HKI ${ip.year || "-"}] ${ip.title}`,
    })),
  ];

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${svgIcon("link")} Tautan Penelitian &amp; PkM ↔ Publikasi / HKI</h2>
          <p class="card-subtitle">Tautkan kegiatan Penelitian/PkM (${allProjects.length}) dengan publikasi/HKI Anda (${allOutputs.length}) untuk pemenuhan luaran &amp; LKPS Akreditasi.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-gold btn-sm" id="btn-run-jaccard">${svgIcon("zap")} Rekomendasi Otomatis</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-export-links" ${customLinks.length === 0 ? "disabled" : ""}>${svgIcon("download")} Simpan &amp; Unduh Tautan Luaran (${customLinks.length})</button>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px;">
        <button type="button" class="btn btn-sm ${filterStatus === "all" ? "btn-primary" : "btn-outline"}" data-link-filter="all" aria-pressed="${filterStatus === "all" ? "true" : "false"}">Semua (${enrichedProjects.length})</button>
        <button type="button" class="btn btn-sm ${filterStatus === "BELUM_ADA_LUARAN" ? "btn-primary" : "btn-outline"}" data-link-filter="BELUM_ADA_LUARAN" aria-pressed="${filterStatus === "BELUM_ADA_LUARAN" ? "true" : "false"}">Belum Ada Luaran (${unlinkedCount})</button>
        <button type="button" class="btn btn-sm ${filterStatus === "TERTAUT" ? "btn-primary" : "btn-outline"}" data-link-filter="TERTAUT" aria-pressed="${filterStatus === "TERTAUT" ? "true" : "false"}">Tertaut (${linkedCount})</button>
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
                .map(({ proj, dbLinked, userLinked, status, recs }) => `
              <div style="border:1px solid var(--border-subtle);border-radius:var(--radius-md);padding:14px;background:var(--bg-surface);">
                <div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap;">
                  <div style="flex:1;min-width:0;">
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                      <span class="badge ${proj.domain === "research" ? "badge-blue" : "badge-gold"}">${escHtml(proj._domLabel)} ${escHtml(proj.implementation_year || proj.proposal_year || "")}</span>
                      <span class="badge ${status === "TERTAUT" ? "badge-green" : "badge-slate"}">${status === "TERTAUT" ? "Tertaut" : "Belum Ada Luaran"}</span>
                      <span class="badge badge-slate">${escHtml(proj.source_id)}</span>
                    </div>
                    <strong style="font-size:14px;color:var(--bima-navy);">${escHtml(proj.title)}</strong>
                    <div style="font-size:12.5px;color:var(--text-muted);margin-top:2px;">Skema: ${escHtml(proj.scheme_name || "-")} &bull; Peran: ${escHtml(proj.my_role === "leader" ? "Ketua" : "Anggota")}</div>
                  </div>
                </div>

                ${
                  dbLinked.length > 0 || userLinked.length > 0
                    ? `<div style="margin-top:10px;padding:10px 12px;background:var(--emerald-tint);border:1px solid var(--emerald-border);border-radius:var(--radius-sm);font-size:12.5px;">
                        <b>Luaran Tertaut:</b>
                        <ul style="margin:4px 0 0 18px;padding:0;">
                          ${dbLinked.map((dp) => `<li>[LP2M DB] <b>${escHtml(dp.title)}</b> (${escHtml(dp.year || "-")}, ${escHtml(dp.venue || "-")})</li>`).join("")}
                          ${userLinked.map((ul) => `<li>[Tautan Baru MIRA] <b>${escHtml(ul.title)}</b> (${escHtml(ul.year || "-")}) <button type="button" class="btn btn-outline btn-sm" style="padding:2px 8px;font-size:12px;margin-left:6px;" data-unlink-key="${escHtml(ul.link_key)}">Batalkan</button></li>`).join("")}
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
                            <button type="button" class="btn btn-primary btn-sm" data-quick-link="${escHtml(proj.domain)}:${proj.id}:${idx}">${svgIcon("link")} Tautkan 1-Klik</button>
                          </div>`
                          )
                          .join("")}
                      </div>`
                    : ""
                }

                <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;align-items:center;">
                  <label class="sr-only" for="manual-sel-${escHtml(proj.domain)}-${proj.id}">Pilih publikasi atau HKI untuk ${escHtml(proj.title)}</label>
                  <select class="form-select" style="flex:1;min-width:min(100%, 240px);" id="manual-sel-${escHtml(proj.domain)}-${proj.id}">
                    <option value="">-- Pilih Manual Publikasi / HKI untuk ditautkan --</option>
                    ${allOutputs.map((o) => `<option value="${escHtml(o.output_key)}">${escHtml(o.label.slice(0, 110))}</option>`).join("")}
                  </select>
                  <button type="button" class="btn btn-outline btn-sm" data-manual-link="${escHtml(proj.domain)}:${proj.id}">${svgIcon("link")} Tautkan Manual</button>
                </div>
              </div>`
                )
                .join("")
        }
      </div>
    </div>
  `;

  const rerender = () => renderOutputLinkerPage(container, ctx);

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

  container.querySelectorAll("[data-quick-link]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [dom, pidStr, idxStr] = btn.getAttribute("data-quick-link").split(":");
      const match = enrichedProjects.find((x) => x.proj.domain === dom && String(x.proj.id) === pidStr);
      const rec = match?.recs?.[Number(idxStr)];
      if (match && rec) {
        addCustomOutputLink(userHash, match.proj, rec, `jaccard:${rec.similarity}`);
        onToast("Luaran berhasil ditautkan!");
        rerender();
      }
    });
  });

  container.querySelectorAll("[data-manual-link]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const [dom, pidStr] = btn.getAttribute("data-manual-link").split(":");
      const sel = container.querySelector(`#manual-sel-${dom}-${pidStr}`);
      const chosen = allOutputs.find((o) => o.output_key === sel?.value);
      const match = enrichedProjects.find((x) => x.proj.domain === dom && String(x.proj.id) === pidStr);
      if (match && chosen) {
        addCustomOutputLink(userHash, match.proj, chosen, "manual");
        onToast("Luaran berhasil ditautkan secara manual!");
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