/**
 * MIRA Web Dedicated Admin LP2M Executive Workspace:
 * - #/admin: Role Assignment, Cycle Schedule & Simulation Switch, GitHub Sync, Password Token Sync
 * - #/usulan: Multi-year Grants Recap + Automatic Desk Eval (7-Day) & Blind Review Plotting
 * - #/pelaksanaan: Campus-wide Execution, Monev & Reporting Progress Matrix + Excel Export
 * - #/reviewer: Reviewer Evaluations Recap (Skala 700, Passing Grade, Detail Modal + Excel Export)
 * - #/validator: WR I Decisions, SK/Contract, & Termin 1 (70%) / Termin 2 (30%) Disbursement Management
 */

import {
  bindPdfOpenHandlers,
  escHtml,
  formatIdr,
  getSchemeByCode,
  renderPdfOpenActionHtml,
  safeHref,
  safePdfHref,
  svgIcon,
} from "./proposal-wizard.js";
import {
  clearBrowserRoleOverrides,
  convertProposalSubmissionToBlindPackage,
  DESK_EVAL_RESULT_KIND,
  getCustomRubricsForStage,
  readBrowserRoleOverrides,
  saveBrowserRoleOverrides,
} from "./reviewer-panel.js";
import {
  EXECUTION_ACTIVE_STATES,
  applyContractDisbursementToSubmission,
  applyDeskEvalToSubmission,
  applyExecutionProgressToSubmission,
  applyStageReviewersToSubmission,
  canEvaluateDeskEval,
  canReturnProposalToDraft,
  canUnlockExecutionStage,
  clearAllUatBrowserData,
  CYCLE_PHASE_META,
  downloadExcelXmlTable,
  getUnapprovedCoLecturers,
  loadCustomRubrics,
  loadCycleSchedule,
  loadOutputLinkSubmissions,
  loadReviewerDecrees,
  loadWorkflowSubmissions,
  lookupLecturerIdentity,
  markOutputLinksVerifiedInStore,
  markWorkflowSubmissionsServerAuthoritative,
  parseScheduleTargetYear,
  recordUatResetApplied,
  resetInMemoryUatState,
  resolveActiveScheduleGates,
  resolveKetuaLp2mNidn,
  resolvePersonNidnOrNuptk,
  resolveProjectOutputStatus,
  returnProposalToDraft,
  saveCustomRubrics,
  saveCycleArchives,
  saveCycleSchedule,
  saveReviewerDecrees,
  saveWorkflowSubmissions,
  syncWorkflowToLocalServer,
  unlockExecutionStage,
} from "./workflow-store.js";

export { clearAllUatBrowserData };

function isValidPasswordTokenKind(kind) {
  const k = String(kind || "").trim().toLowerCase();
  return k === "mira_password_change_request" || k.endsWith("_password_change_request");
}

export function resolveLecturerClusterClient(lec) {
  if (lec?.cluster) return String(lec.cluster);
  const hay = `${lec?.fakultas || ""} ${lec?.prodi || ""}`.toUpperCase();
  if (["FTD", "TEKNOLOGI", "INFORMATIKA", "KOMPUTER", "DKV", "DESAIN"].some((tok) => hay.includes(tok))) {
    return "FTD";
  }
  return "FEB & Pascasarjana";
}

export function buildDeskEvalAdminDecision({
  rawProposal,
  decision, // "passed" | "returned_for_revision" | "rejected"
  checklist = {},
  notes = "",
  revisionDueAt = "",
  plotReviewers = [],
  catalog = {},
} = {}) {
  const prop = rawProposal?.proposal || rawProposal || {};
  const subId = String(prop.submission_id || `SUB-${Date.now().toString(36).toUpperCase()}`);
  const reqEth = Boolean(prop.requires_ethical_clearance);
  const ethValid = !reqEth ? true : Boolean(checklist.ethical_clearance_valid);

  if ((decision === "returned_for_revision" || decision === "draft" || decision === "rejected") && !String(notes || "").trim()) {
    throw new Error("Catatan rincian kekurangan / alasan wajib diisi saat mengembalikan ke Draft atau menolak usulan.");
  }

  if (decision === "returned_for_revision" || decision === "draft") {
    const returnGate = canReturnProposalToDraft(prop);
    if (!returnGate.ok) {
      throw new Error(returnGate.reason);
    }
  }

  const plottedList = (plotReviewers || []).map((k) => String(k || "").trim()).filter(Boolean);
  // Anti-COI check on plotted reviewers first (before count check so COI always surfaces clearly)
  const teamKeys = new Set(
    [prop.leader?.key, ...(prop.co_lecturers || []).map((m) => m?.key)]
      .map((k) => String(k || "").trim())
      .filter(Boolean)
  );
  for (const rKey of plottedList) {
    if (teamKeys.has(rKey)) {
      throw new Error(`Conflict of Interest (COI): dosen ${rKey} termasuk tim pengusul dan dilarang menjadi Reviewer.`);
    }
  }
  if (decision === "passed") {
    const unapprovedCo = getUnapprovedCoLecturers(prop);
    if (unapprovedCo.length > 0) {
      const totalCo = (prop.co_lecturers || []).length;
      const names = unapprovedCo.map((m) => m.name || m.key).filter(Boolean).join(", ");
      throw new Error(
        `Persetujuan Dosen Anggota belum lengkap: ${unapprovedCo.length} dari ${totalCo} anggota belum menyetujui (${names}). Seluruh anggota wajib menyetujui sebelum lolos Desk Evaluation.`
      );
    }
    if (plottedList.length < 2) {
      throw new Error("Minimal 2 Reviewer berbeda (Reviewer 1 dan Reviewer 2) wajib dipilih sebelum meloloskan Desk Evaluation ke Blind Review.");
    }
    if (new Set(plottedList).size !== plottedList.length) {
      throw new Error("Reviewer yang diplot harus berbeda (R1 ≠ R2 ≠ R3). Pilih 2 Reviewer berbeda sebelum lolos ke Blind Review.");
    }
  }

  let computedDue = String(revisionDueAt || "").trim();
  if (decision === "returned_for_revision" && !computedDue) {
    computedDue = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  }

  const dirs = catalog?.lecturers_directory || [];
  const leaderMeta = dirs.find((d) => d.key === prop.leader?.key);
  const propCluster = resolveLecturerClusterClient(leaderMeta || prop.leader || {});
  const clusterSummary = (plotReviewers || []).filter(Boolean).map((rKey, idx) => {
    const revMeta = dirs.find((d) => d.key === rKey);
    const revCluster = resolveLecturerClusterClient(revMeta || {});
    return {
      slot: `Reviewer ${idx + 1}`,
      reviewer_key: rKey,
      reviewer_cluster: revCluster,
      match_label: revCluster === propCluster ? `Sesuai Rumpun (${propCluster})` : "Lintas Klaster (Multidisiplin)",
    };
  });

  return {
    schema_version: "1.0",
    kind: DESK_EVAL_RESULT_KIND,
    exported_at: new Date().toISOString(),
    submission_id: subId,
    domain: prop.domain || "research",
    title: String(prop.title || "(Usulan Tanpa Judul)"),
    decision,
    status_label:
      decision === "passed"
        ? "Lolos Cek Kelengkapan -> Lanjut Blind Review"
        : decision === "draft"
          ? "Dikembalikan ke Draft oleh Admin LP2M"
          : decision === "returned_for_revision"
            ? "Dikembalikan ke Draft (Waktu Perbaikan 7 Hari)"
            : "Ditolak Administrasi",
    checklist: {
      proposal_file_valid: Boolean(checklist.proposal_file_valid ?? true),
      commitment_file_valid: Boolean(checklist.commitment_file_valid ?? true),
      partner_statement_present: Boolean(checklist.partner_statement_present ?? false),
      student_requirement_met: Boolean(checklist.student_requirement_met ?? true),
      requires_ethical_clearance: reqEth,
      ethical_clearance_valid: ethValid,
    },
    revision_due_at: decision === "returned_for_revision" ? computedDue : "",
    revision_notes: decision === "returned_for_revision" ? String(notes || "").trim() : "",
    notes: String(notes || "").trim(),
    proposal_cluster: propCluster,
    assigned_reviewers: plottedList,
    plotted_reviewers: clusterSummary,
  };
}

export function getAdminBlockedMessage() {
  return "Akses Panel Admin LP2M ditolak. Halaman ini hanya dapat diakses oleh akun resmi Admin LP2M ITB Asia Malang.";
}

export function renderAdminBlockedCardHtml() {
  return `
    <div class="card">
      <div class="access-blocked-card" role="alert" data-role-blocked="admin_lp2m">
        <h2>${svgIcon("lock")} Akses Panel Admin LP2M Ditolak</h2>
        <p>${escHtml(getAdminBlockedMessage())}</p>
        <div style="font-size:12.5px;color:var(--text-secondary);">
          Silakan masuk menggunakan username resmi <code>admin_lp2m</code> untuk mengelola penugasan Reviewer/Validator dan sinkronisasi GitHub Pages.
        </div>
      </div>
    </div>
  `;
}

export function createInitialRoleDraft(lecturersDirectory = [], browserOverride = null) {
  const reviewers = new Set();
  const validators = new Set();
  if (browserOverride && (Array.isArray(browserOverride.reviewers) || Array.isArray(browserOverride.validators))) {
    for (const k of browserOverride.reviewers || []) {
      if (k) reviewers.add(String(k));
    }
    for (const k of browserOverride.validators || []) {
      if (k) validators.add(String(k));
    }
  } else {
    for (const lec of lecturersDirectory || []) {
      if (!lec?.key) continue;
      if (lec.roles?.is_reviewer === true) reviewers.add(lec.key);
      if (lec.roles?.is_validator === true) validators.add(lec.key);
    }
  }
  return {
    reviewers,
    validators,
    dirty: false,
  };
}

export function toggleRoleInDraft(draft, lecturerKey, roleType, isChecked) {
  if (!draft || !lecturerKey) return draft;
  const targetSet = roleType === "validator" ? draft.validators : draft.reviewers;
  if (isChecked) {
    targetSet.add(lecturerKey);
  } else {
    targetSet.delete(lecturerKey);
  }
  draft.dirty = true;
  return draft;
}

export function buildRoleAssignmentsPayload(draft, lecturersDirectory = []) {
  const reviewers = Array.from(draft?.reviewers || []).sort();
  const byKey = new Map((lecturersDirectory || []).map((l) => [l.key, l]));
  const reviewer_clusters = {};
  for (const k of reviewers) {
    const lec = byKey.get(k);
    if (lec) reviewer_clusters[k] = resolveLecturerClusterClient(lec);
  }
  return {
    schema_version: "1.0",
    assigned_by: "Admin LP2M",
    updated_at: new Date().toISOString(),
    validator_role_note: "Melekat pada WR I (validasi RAB, pendanaan & termin 70%/30%); dapat disesuaikan Admin LP2M",
    notes: "Daftar resmi key dosen yang ditunjuk Admin LP2M sebagai Reviewer Hibah atau Validator WR I (validasi RAB, pendanaan & termin 70%/30%).",
    reviewer_clusters,
    reviewers,
    validators: Array.from(draft?.validators || []).sort(),
  };
}

export function filterAdminLecturers(lecturersDirectory = [], draft = null, query = "", filterMode = "all") {
  const q = String(query || "").trim().toLowerCase();
  return (lecturersDirectory || []).filter((l) => {
    const isRev = Boolean(draft?.reviewers?.has(l.key));
    const isVal = Boolean(draft?.validators?.has(l.key));
    const cluster = resolveLecturerClusterClient(l);
    if (filterMode === "reviewer" && !isRev) return false;
    if (filterMode === "validator" && !isVal) return false;
    if (filterMode === "unassigned" && (isRev || isVal)) return false;
    if (filterMode === "cluster_ftd" && cluster !== "FTD") return false;
    if (filterMode === "cluster_feb" && cluster !== "FEB & Pascasarjana") return false;
    if (q) {
      const hay = `${l.name || ""} ${l.prodi || ""} ${l.fakultas || ""} ${cluster} ${l.key || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

async function fetchLocalApiJson(path, opts = {}) {
  const mergedHeaders = { ...(opts.headers || {}) };
  if (!mergedHeaders["X-Mira-Role"]) {
    try {
      const rawSess = globalThis.sessionStorage?.getItem("mira_astra_session_v1");
      const parsedSess = rawSess ? JSON.parse(rawSess) : null;
      if (parsedSess?.role) {
        mergedHeaders["X-Mira-Role"] = String(parsedSess.role);
      }
      if (parsedSess?.key && !mergedHeaders["X-Mira-Viewer-Key"]) {
        mergedHeaders["X-Mira-Viewer-Key"] = String(parsedSess.key);
      }
    } catch {
      // Ignore storage read failure
    }
  }
  const resp = await fetch(path, { cache: "no-store", ...opts, headers: mergedHeaders });
  const text = await resp.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { ok: false, error: text || `HTTP ${resp.status}` };
  }
  return { ok: resp.ok && Boolean(data.ok), status: resp.status, data };
}

export function buildAdminOutputArrearsRows(catalog = null, wfSubs = null, outputLinkRecords = null) {
  const subsList = Array.isArray(wfSubs) ? wfSubs : loadWorkflowSubmissions(catalog);
  const histSummary = Array.isArray(catalog?.internal_projects_summary) ? catalog.internal_projects_summary : [];
  const linkRecords = Array.isArray(outputLinkRecords) ? outputLinkRecords : loadOutputLinkSubmissions(catalog);
  const schedule = loadCycleSchedule(catalog);
  const targetYear = parseScheduleTargetYear(schedule);
  const effectiveYear = Number(schedule.output_block_effective_year ?? 2026);
  const dirByKey = new Map((catalog?.lecturers_directory || []).map((l) => [String(l.key || "").trim(), l]));

  const computeImpact = (yearNum) => {
    const y = Number(yearNum || 0);
    if (effectiveYear <= 0) return { label: "Pemantauan Historis", badgeCls: "badge-slate", code: "historical_watch" };
    if (y >= effectiveYear && y < targetYear) return { label: "Memblokir Ketua", badgeCls: "badge-red", code: "blocking_now" };
    if (y >= targetYear) return { label: "Akan Blokir Ketua", badgeCls: "badge-gold", code: "will_block_next" };
    return { label: "Pemantauan Historis", badgeCls: "badge-slate", code: "historical_watch" };
  };

  const rows = [];
  const seenSourceIds = new Set();

  for (const s of subsList) {
    if (!s || typeof s !== "object") continue;
    const wf = String(s.workflow_state || "").toLowerCase();
    if (!EXECUTION_ACTIVE_STATES.has(wf)) continue;
    const sid = String(s.submission_id || "").trim();
    if (sid) seenSourceIds.add(`MIRA-PROP-${sid}`);

    const outSt = resolveProjectOutputStatus(s, {
      isWorkflow: true,
      outputLinkRecords: linkRecords,
    });
    if (outSt.status === "verified") continue;

    const year = Number(s.implementation_year || s.proposal_year || targetYear || 2026);
    const impact = computeImpact(year);
    const lKey = String(s.leader?.key || "").trim();
    const lMeta = lKey ? dirByKey.get(lKey) : null;
    rows.push({
      rowKey: `wf:${sid}`,
      source: "workflow",
      sourceLabel: "Siklus Aktif",
      submission_id: sid,
      domain: s.domain === "pkm" ? "pkm" : "research",
      project_id: sid,
      year,
      scheme: s.scheme_name || s.grant_call_code || "-",
      title: s.title || "(Tanpa Judul)",
      leaderKey: lKey,
      leaderName: s.leader?.name || lMeta?.name || "-",
      leaderProdi: s.prodi || s.leader?.prodi || lMeta?.prodi || "",
      leaderFakultas: s.faculty || s.leader?.fakultas || lMeta?.fakultas || "",
      outputStatus: outSt.status,
      outputStatusLabel: outSt.status === "pending_verification" ? "Menunggu Verifikasi Admin" : "Belum Ada Luaran",
      submittedOutputs: outSt.links,
      impactLabel: impact.label,
      impactBadgeCls: impact.badgeCls,
      impactCode: impact.code,
    });
  }

  for (const h of histSummary) {
    const wf = String(h.workflow_state || "").toLowerCase();
    if (wf === "rejected" || String(h.decision_status || "").toLowerCase() === "rejected") continue;
    const srcId = String(h.source_id || "").trim();
    if (srcId && seenSourceIds.has(srcId)) continue;

    const outSt = resolveProjectOutputStatus(h, {
      isWorkflow: false,
      outputLinkRecords: linkRecords,
    });
    if (outSt.status === "verified") continue;

    const year = Number(h.implementation_year || h.proposal_year || 0);
    const impact = computeImpact(year);
    const lKey = String(h.leader_key || "").trim();
    const lMeta = lKey ? dirByKey.get(lKey) : null;
    rows.push({
      rowKey: `hist:${h.domain}:${h.id}`,
      source: "historical",
      sourceLabel: "Database LP2M",
      submission_id: "",
      domain: h.domain === "pkm" ? "pkm" : "research",
      project_id: h.id,
      year,
      scheme: h.scheme_name || (h.domain === "pkm" ? "PkM Internal" : "Penelitian Internal"),
      title: h.title || "(Tanpa Judul)",
      leaderKey: lKey,
      leaderName: h.leader_name || lMeta?.name || "-",
      leaderProdi: h.leader_prodi || lMeta?.prodi || "",
      leaderFakultas: h.leader_fakultas || lMeta?.fakultas || "",
      outputStatus: outSt.status,
      outputStatusLabel: outSt.status === "pending_verification" ? "Menunggu Verifikasi Admin" : "Belum Ada Luaran",
      submittedOutputs: outSt.links,
      impactLabel: impact.label,
      impactBadgeCls: impact.badgeCls,
      impactCode: impact.code,
    });
  }

  rows.sort((a, b) => {
    const srcDiff = (b.source === "workflow" ? 1 : 0) - (a.source === "workflow" ? 1 : 0);
    if (srcDiff !== 0) return srcDiff;
    const stDiff = (b.outputStatus === "pending_verification" ? 1 : 0) - (a.outputStatus === "pending_verification" ? 1 : 0);
    if (stDiff !== 0) return stDiff;
    return Number(b.year || 0) - Number(a.year || 0);
  });
  return { rows, targetYear, effectiveYear };
}

function renderSubmittedOutputDetailsHtml(outputs = []) {
  if (!Array.isArray(outputs) || outputs.length === 0) return "";
  return `<div style="margin-top:6px;display:flex;flex-direction:column;gap:4px;">
    ${outputs
      .map((o) => {
        const href = safeHref(o.url);
        const isVer = String(o.verification_status || "").toLowerCase() === "verified";
        return `<div style="padding:6px 8px;border:1px solid var(--border-subtle);border-radius:var(--radius-sm);background:var(--bg-muted);font-size:11.5px;">
          <div>
            <span class="badge ${isVer ? "badge-green" : "badge-blue"}">${isVer ? "Terverifikasi" : "Menunggu Verifikasi"}</span>
            ${o.output_type ? `<span class="badge badge-slate">${escHtml(o.output_type)}</span>` : ""}
            ${o.lyra_status ? `<span class="badge badge-gold">LYRA: ${escHtml(o.lyra_status)}</span>` : ""}
          </div>
          <div style="margin-top:3px;"><b>${escHtml(o.title || "-")}</b> (${escHtml(o.year || "-")}${o.pub_status ? ` &bull; ${escHtml(o.pub_status)}` : ""})</div>
          <div style="color:var(--text-secondary);">
            ${escHtml(o.venue || "-")}${o.volume_issue_pages ? ` &bull; ${escHtml(o.volume_issue_pages)}` : ""}${o.issn_isbn ? ` &bull; ISSN/ISBN: ${escHtml(o.issn_isbn)}` : ""}${o.doi ? ` &bull; DOI: ${escHtml(o.doi)}` : ""}
          </div>
          ${o.authors ? `<div style="color:var(--text-muted);">Penulis: ${escHtml(o.authors)}</div>` : ""}
          ${href ? `<div><a href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">Buka Tautan / Bukti LoA &rarr;</a></div>` : ""}
        </div>`;
      })
      .join("")}
  </div>`;
}

export function renderAdminPage(container, ctx) {
  const { authAdapter, catalog, state, onToast, downloadJson, onRefreshCatalog, openConfirmModal, onNavigate } = ctx;

  if (!authAdapter?.isAdmin()) {
    container.innerHTML = renderAdminBlockedCardHtml();
    return;
  }

  const lecturersDir = catalog?.lecturers_directory || [];
  const browserOverride = readBrowserRoleOverrides();
  if (!state.adminRoleDraft) {
    state.adminRoleDraft = createInitialRoleDraft(lecturersDir, browserOverride);
  }
  const draft = state.adminRoleDraft;
  const searchQuery = String(state.adminSearchQuery || "");
  const filterMode = String(state.adminRoleFilter || "all");
  const filtered = filterAdminLecturers(lecturersDir, draft, searchQuery, filterMode);

  const localStatus = state.localStatus || null;
  const localActive = Boolean(localStatus?.local_control);
  const lanMode = Boolean(localStatus?.lan_mode);
  const lanUrls = Array.isArray(localStatus?.lan_urls) ? localStatus.lan_urls : [];
  const isLoopbackClient = localStatus?.is_loopback_client !== false;
  const jobState = localStatus?.job || state.localJobState || { running: false, step: "idle" };
  const jobLines = state.localJobLines || [];

  if (!state.admScheduleDraft) {
    state.admScheduleDraft = loadCycleSchedule(catalog);
  }
  const schedDraft = state.admScheduleDraft;
  const schedGates = resolveActiveScheduleGates(schedDraft);

  // Probe local control server once automatically when entering #/admin
  if (!state.localStatusProbed) {
    state.localStatusProbed = true;
    fetchLocalApiJson("/api/local/status")
      .then((res) => {
        state.localStatus = res.ok ? res.data : { local_control: false };
        if (state.activeMenu === "admin") {
          renderAdminPage(container, ctx);
        }
      })
      .catch(() => {
        state.localStatus = { local_control: false };
      });
  }

  const totalDosen = lecturersDir.length;
  const totalRev = draft.reviewers.size;
  const totalVal = draft.validators.size;
  const arrearsSummary = buildAdminOutputArrearsRows(catalog);
  const arrearsWorkflowCnt = arrearsSummary.rows.filter((r) => r.source === "workflow").length;
  const arrearsHistCnt = arrearsSummary.rows.length - arrearsWorkflowCnt;

  const borangStages = [
    { key: "proposal", label: "Proposal" },
    { key: "monev", label: "Monev" },
    { key: "semhas", label: "Semhas" },
  ];
  const activeBorangStage = state.admBorangStage || "proposal";
  if (!state.admBorangDraft) {
    const rawMap = loadCustomRubrics(catalog);
    const baseMap = rawMap?.stages && typeof rawMap.stages === "object" ? rawMap.stages : rawMap;
    state.admBorangDraft = {
      proposal: (baseMap?.proposal?.length ? baseMap.proposal : getCustomRubricsForStage(catalog, 1, "proposal", "research")).map((c, i) => ({ ...c, sequence: i + 1 })),
      monev: (baseMap?.monev?.length ? baseMap.monev : getCustomRubricsForStage(catalog, 1, "monev", "research")).map((c, i) => ({ ...c, sequence: i + 1 })),
      semhas: (baseMap?.semhas?.length ? baseMap.semhas : getCustomRubricsForStage(catalog, 1, "semhas", "research")).map((c, i) => ({ ...c, sequence: i + 1 })),
    };
  }
  const activeBorangList = state.admBorangDraft[activeBorangStage] || [];
  const borangWeightSum = activeBorangList.reduce((acc, c) => acc + Number(c.weight_percent || 0), 0);

  const pSub = schedDraft.phases?.submission || { start: "", end: "" };
  const pDesk = schedDraft.phases?.desk_eval || { start: "", end: "" };
  const pRev = schedDraft.phases?.review || schedDraft.phases?.blind_review || schedDraft.phases?.validation || { start: "", end: "" };
  const pCon = schedDraft.phases?.contract_t1 || schedDraft.phases?.validation || { start: "", end: "" };
  const pProg = schedDraft.phases?.progress_report || { start: "", end: "" };
  const pMon = schedDraft.phases?.monev || schedDraft.phases?.progress_report || { start: "", end: "" };
  const pSem = schedDraft.phases?.semhas || { start: "", end: "" };
  const pFin = schedDraft.phases?.final_report_t2 || schedDraft.phases?.semhas || schedDraft.phases?.final_report || { start: "", end: "" };
  const periodMilestones = [
    { key: "usulan", label: "1. Usulan", start: pSub.start || "", end: pSub.end || "" },
    { key: "review_validasi", label: "2. Review & Validasi", start: pDesk.start || pRev.start || "", end: pCon.end || pRev.end || "" },
    { key: "monev", label: "3. Monev", start: pProg.start || pMon.start || "", end: pMon.end || "" },
    { key: "semhas_laporan", label: "4. Semhas & Laporan", start: pSem.start || "", end: pFin.end || pSem.end || "" },
  ];

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <h2 class="card-title">${svgIcon("sliders")} Panel Admin LP2M — Pusat Kontrol Ekosistem MIRA</h2>
            ${draft.dirty ? `<span class="badge badge-gold">Perubahan Peran Belum Disimpan</span>` : ""}
            ${browserOverride ? `<span class="badge badge-blue">Pratinjau Browser Aktif</span>` : ""}
          </div>
          <p class="card-subtitle">Kelola penugasan resmi Reviewer &amp; Validator (WR I), jadwal siklus hibah TA ${escHtml(schedDraft.academic_year)}, sinkronisasi repositori, serta pembaruan kata sandi dosen.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-adm-refresh-status">${svgIcon("refresh")} Cek Server Lokal</button>
          <button type="button" class="btn btn-gold btn-sm" id="btn-adm-save-browser">${svgIcon("save")} Simpan Sesi Browser</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-adm-dl-roles">${svgIcon("download")} Unduh Daftar Penugasan</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-adm-save-roles" ${localActive && isLoopbackClient && !jobState.running ? "" : "disabled"}>${svgIcon("zap")} Simpan Permanen &amp; Rebuild Cepat</button>
          <button type="button" class="btn btn-danger btn-sm" id="btn-adm-reset-uat-session" ${localActive && !isLoopbackClient ? 'disabled title="Reset Data Sesi UAT pada server hanya dapat dijalankan dari PC Host (127.0.0.1)."' : 'title="Bersihkan seluruh sisa data uji coba UAT (usulan, review, validasi, draf, laporan &amp; peran sementara)."'}>
            ${svgIcon("trash")} Reset Data Sesi UAT
          </button>
        </div>
      </div>

      ${
        localActive && lanMode
          ? `<div class="alert alert-info" role="status" id="adm-lan-uat-banner">
               <div>
                 <strong>${svgIcon("globe")} Mode UAT Multi-Perangkat LAN Aktif</strong>
                 <div style="font-size:12.5px;margin-top:4px;">
                   <b>Alamat LAN UAT</b> untuk tim penguji (laptop/HP di Wi-Fi atau Hotspot yang sama):
                   ${
                     lanUrls.length > 0
                       ? lanUrls.map((u) => `<code style="margin-right:6px;">${escHtml(u)}</code>`).join("")
                       : `<code>http://&lt;IP-LAN-PC-Host&gt;:${escHtml(localStatus?.port || 8099)}</code>`
                   }
                 </div>
                 <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">
                   Perubahan peran lewat <b>Simpan Penugasan Reviewer &amp; Validator</b>, pengajuan usulan, review, dan validasi WR I otomatis tersinkron antar-perangkat.
                   ${isLoopbackClient ? "" : " (Reset Data Sesi UAT hanya dapat dijalankan dari PC Host <code>127.0.0.1</code>.)"}
                 </div>
               </div>
             </div>`
          : ""
      }

      ${
        browserOverride
          ? `<div class="alert alert-info" role="status" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
               <span><b>Mode Pratinjau Browser Aktif:</b> Penugasan Reviewer (${browserOverride.reviewers.length}) &amp; Validator (${browserOverride.validators.length}) berlaku seketika saat dosen login pada <b>browser ini</b>. Untuk menerbitkan ke seluruh pengguna, jalankan server lokal melalui <code>BUKA_MIRA_WEB.bat</code> lalu klik <b>Simpan Permanen &amp; Rebuild Cepat</b>.</span>
               <button type="button" class="btn btn-outline btn-sm" id="btn-adm-clear-browser">Reset Pratinjau Browser</button>
             </div>`
          : ""
      }

      ${
        state.adminFeedback
          ? `<div class="alert ${state.adminFeedback.ok ? "alert-success" : "alert-danger"}" role="status" id="adm-feedback-box">${escHtml(state.adminFeedback.message)}</div>`
          : ""
      }

      <div class="grid-4" style="margin-bottom:16px;">
        <div class="kpi-card">
          <div class="kpi-label">Total Dosen</div>
          <div class="kpi-value" id="adm-kpi-total">${escHtml(totalDosen)}</div>
          <div class="kpi-sub">Direktori terautentikasi MIRA</div>
        </div>
        <div class="kpi-card gold">
          <div class="kpi-label">Reviewer Aktif</div>
          <div class="kpi-value" id="adm-kpi-rev">${escHtml(totalRev)}</div>
          <div class="kpi-sub">Akses modul Penilaian Reviewer</div>
        </div>
        <div class="kpi-card green">
          <div class="kpi-label">Validator (WR I) Aktif</div>
          <div class="kpi-value" id="adm-kpi-val">${escHtml(totalVal)}</div>
          <div class="kpi-sub">Validasi RAB, Pendanaan &amp; Termin 70%/30%</div>
        </div>
        <div class="kpi-card warn">
          <div class="kpi-label">Tunggakan Luaran (Didanai)</div>
          <div class="kpi-value" id="adm-kpi-arrears">${escHtml(arrearsSummary.rows.length)}</div>
          <div class="kpi-sub">Aktif: ${escHtml(arrearsWorkflowCnt)} &bull; DB LP2M: ${escHtml(arrearsHistCnt)} <button type="button" class="btn btn-outline btn-sm" style="margin-top:4px;padding:2px 8px;font-size:11.5px;" id="btn-adm-goto-arrears">Pantau Tunggakan &rarr;</button></div>
        </div>
      </div>

      <h3 style="margin:0 0 10px;font-size:15px;color:var(--bima-navy);">1. Kelola Penugasan Reviewer &amp; Validator WR I (${totalDosen} Dosen)</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
        <button type="button" class="btn btn-sm ${filterMode === "all" ? "btn-primary" : "btn-outline"}" data-adm-filter="all" aria-pressed="${filterMode === "all" ? "true" : "false"}">Semua (${totalDosen})</button>
        <button type="button" class="btn btn-sm ${filterMode === "reviewer" ? "btn-primary" : "btn-outline"}" data-adm-filter="reviewer" aria-pressed="${filterMode === "reviewer" ? "true" : "false"}">Reviewer (${totalRev})</button>
        <button type="button" class="btn btn-sm ${filterMode === "validator" ? "btn-primary" : "btn-outline"}" data-adm-filter="validator" aria-pressed="${filterMode === "validator" ? "true" : "false"}">Validator (${totalVal})</button>
        <button type="button" class="btn btn-sm ${filterMode === "cluster_ftd" ? "btn-primary" : "btn-outline"}" data-adm-filter="cluster_ftd" aria-pressed="${filterMode === "cluster_ftd" ? "true" : "false"}">Klaster FTD</button>
        <button type="button" class="btn btn-sm ${filterMode === "cluster_feb" ? "btn-primary" : "btn-outline"}" data-adm-filter="cluster_feb" aria-pressed="${filterMode === "cluster_feb" ? "true" : "false"}">Klaster FEB &amp; Pasca</button>
        <button type="button" class="btn btn-sm ${filterMode === "unassigned" ? "btn-primary" : "btn-outline"}" data-adm-filter="unassigned" aria-pressed="${filterMode === "unassigned" ? "true" : "false"}">Belum Ditunjuk</button>
        <label class="sr-only" for="adm-role-search">Cari dosen berdasarkan nama, program studi, atau fakultas</label>
        <input type="search" class="form-control" style="max-width:300px;margin-left:auto;" id="adm-role-search" value="${escHtml(searchQuery)}" placeholder="Cari nama, prodi, atau fakultas..." />
      </div>

      <div class="table-wrap" style="max-height:420px;overflow-y:auto;">
        <table class="mira-table">
          <thead>
            <tr>
              <th>Nama Dosen</th>
              <th>Prodi / Fakultas</th>
              <th>Jabfung</th>
              <th width="160">Reviewer Hibah</th>
              <th width="180">Validator (WR I)</th>
            </tr>
          </thead>
          <tbody>
            ${
              filtered.length === 0
                ? `<tr><td colspan="5">
                     <div class="empty-state-box">
                       <p>Tidak ada dosen yang cocok dengan filter atau kata kunci pencarian saat ini.</p>
                       <button type="button" class="btn btn-outline btn-sm" id="btn-adm-reset-filter">${svgIcon("refresh")} Reset Filter Dosen</button>
                     </div>
                   </td></tr>`
                : filtered
                    .map((l) => {
                      const isRev = draft.reviewers.has(l.key);
                      const isVal = draft.validators.has(l.key);
                      const lecCluster = resolveLecturerClusterClient(l);
                      return `
                        <tr>
                          <td>
                            <b>${escHtml(l.name)}</b>
                            <div style="font-size:12px;color:var(--text-muted);"><code>${escHtml(l.key)}</code>${l.sinta_id ? ` &bull; SINTA ${escHtml(l.sinta_id)}` : ""}</div>
                          </td>
                          <td>${escHtml(l.prodi || "-")}<div style="font-size:12px;color:var(--text-muted);">${escHtml(l.fakultas || "-")} &bull; <span class="badge ${lecCluster === "FTD" ? "badge-blue" : "badge-gold"}">Klaster ${escHtml(lecCluster)}</span></div></td>
                          <td>${escHtml(l.jabfung || "-")}</td>
                          <td>
                            <label class="adm-role-toggle" for="adm-rev-${escHtml(l.key)}">
                              <input type="checkbox" id="adm-rev-${escHtml(l.key)}" data-adm-rev="${escHtml(l.key)}" ${isRev ? "checked" : ""} />
                              <span>${isRev ? "Reviewer Aktif" : "Nonaktif"}</span>
                            </label>
                          </td>
                          <td>
                            <label class="adm-role-toggle" for="adm-val-${escHtml(l.key)}">
                              <input type="checkbox" id="adm-val-${escHtml(l.key)}" data-adm-val="${escHtml(l.key)}" ${isVal ? "checked" : ""} />
                              <span>${isVal ? "Validator Aktif" : "Nonaktif"}</span>
                            </label>
                          </td>
                        </tr>`;
                    })
                    .join("")
            }
          </tbody>
        </table>
      </div>

      <div id="adm-role-assignments-bar" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-top:14px;padding-top:14px;border-top:1px solid var(--border-hairline);">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:13px;color:var(--ink-secondary);">
          <span id="adm-role-selection-summary">Reviewer: <b>${escHtml(totalRev)}</b> &bull; Validator WR I: <b>${escHtml(totalVal)}</b></span>
          ${
            draft.dirty
              ? `<span class="badge badge-gold" id="adm-role-dirty-indicator">Perubahan belum disimpan</span>`
              : `<span class="badge badge-green" id="adm-role-dirty-indicator">Tersimpan</span>`
          }
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-adm-save-role-assignments">
          ${svgIcon("save")} Simpan Penugasan Reviewer &amp; Validator
        </button>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("clipboard")} 2. Pengaturan Jadwal 1 Periode Siklus Hibah (TA ${escHtml(schedDraft.academic_year || "2026/2027")})</h3>
          <p class="card-subtitle">Atur status siklus eksplisit, jadwal 1 periode aktif beserta 4 tanggal milestone utama, atau tutup siklus selesai untuk masuk ke periode berikutnya.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-gold btn-sm" id="btn-adm-close-reset-cycle" title="Arsipkan seluruh proyek siklus berjalan ke riwayat permanen dan kosongkan antrean untuk siklus baru.">${svgIcon("archive")} Tutup Siklus &amp; Reset untuk Siklus Berikutnya</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-adm-save-schedule">${svgIcon("save")} Simpan Jadwal 1 Periode</button>
        </div>
      </div>

      <div class="alert alert-info" role="status" id="adm-sched-status-preview">
        <b>Status Jadwal Aktif Saat Ini:</b> Periode <code>${escHtml(schedDraft.period_id || "003")}</code> &bull; ${escHtml(schedGates.scheduleSummary)} &bull; Jendela Usulan: <b>${schedGates.submissionWindowOpen ? "DIBUKA" : "DITUTUP"}</b> &bull; Status Siklus: <b>${escHtml(schedGates.cycleStatus)}</b>
      </div>

      ${
        state.admScheduleFeedback
          ? `<div class="alert ${state.admScheduleFeedback.ok ? "alert-success" : "alert-danger"}" role="status">${escHtml(state.admScheduleFeedback.message)}</div>`
          : ""
      }

      <div class="grid-4" style="margin-bottom:14px;">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-period-id">ID Periode</label>
          <input type="text" class="form-control" id="adm-period-id" value="${escHtml(schedDraft.period_id || "003")}" placeholder="003" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-period-label">Label Periode / TA</label>
          <input type="text" class="form-control" id="adm-period-label" value="${escHtml(schedDraft.academic_year || "2026/2027")}" placeholder="2026/2027" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-period-start">Tanggal Mulai Periode</label>
          <input type="date" class="form-control" id="adm-period-start" value="${escHtml(schedDraft.period_start || pSub.start || "")}" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-period-end">Tanggal Selesai Periode</label>
          <input type="date" class="form-control" id="adm-period-end" value="${escHtml(schedDraft.period_end || pFin.end || pSem.end || "")}" />
        </div>
      </div>

      <div class="grid-4" style="margin-bottom:14px;">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-cycle-status">Status Siklus Hibah</label>
          <select class="form-select" id="adm-cycle-status">
            <option value="auto" ${schedDraft.cycle_status === "auto" || !schedDraft.cycle_status ? "selected" : ""}>Otomatis (Kalender / Simulasi)</option>
            <option value="idle" ${schedDraft.cycle_status === "idle" ? "selected" : ""}>Belum Dibuka (Idle)</option>
            <option value="submission_open" ${schedDraft.cycle_status === "submission_open" ? "selected" : ""}>Pendaftaran Dibuka</option>
            <option value="in_progress" ${schedDraft.cycle_status === "in_progress" ? "selected" : ""}>Siklus Berjalan (Pendaftaran Tutup)</option>
            <option value="closed" ${schedDraft.cycle_status === "closed" ? "selected" : ""}>Siklus Ditutup (Selesai)</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-sched-mode">Mode Penentuan Tahap Aktif</label>
          <select class="form-select" id="adm-sched-mode">
            <option value="auto" ${schedDraft.mode !== "override" ? "selected" : ""}>Ikuti Tanggal Kalender 1 Periode (Otomatis)</option>
            <option value="override" ${schedDraft.mode === "override" ? "selected" : ""}>Simulasi Tahap Aktif (Khusus Uji Coba)</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-sched-override-phase">Pilih Tahap Simulasi (Aktif Bila Mode Simulasi)</label>
          <select class="form-select" id="adm-sched-override-phase" ${schedDraft.mode === "override" ? "" : "disabled"}>
            ${CYCLE_PHASE_META.map(
              (m) =>
                `<option value="${escHtml(m.key)}" ${schedDraft.override_phase === m.key ? "selected" : ""}>${escHtml(m.order)}. ${escHtml(m.label)}</option>`
            ).join("")}
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-output-block-year">Tahun Batas Efektif Blokir Ketua (Tunggakan Luaran)</label>
          <input type="number" min="0" max="2100" class="form-control" id="adm-output-block-year" value="${escHtml(schedDraft.output_block_effective_year ?? 2026)}" placeholder="2026" />
          <div style="font-size:11.5px;color:var(--text-muted);margin-top:3px;">Default <code>2026</code> (isi <code>0</code> untuk menonaktifkan blokir Ketua).</div>
        </div>
      </div>

      <div class="table-wrap">
        <table class="mira-table">
          <thead>
            <tr>
              <th>Milestone 1 Periode</th>
              <th width="190">Tanggal Mulai</th>
              <th width="190">Tanggal Selesai</th>
            </tr>
          </thead>
          <tbody>
            ${periodMilestones
              .map(
                (ms) => `
              <tr>
                <td><b>${escHtml(ms.label)}</b></td>
                <td><input type="date" class="form-control table-input-sm" id="adm-ms-start-${escHtml(ms.key)}" data-adm-ms-start="${escHtml(ms.key)}" aria-label="Tanggal mulai ${escHtml(ms.label)}" value="${escHtml(ms.start)}" /></td>
                <td><input type="date" class="form-control table-input-sm" id="adm-ms-end-${escHtml(ms.key)}" data-adm-ms-end="${escHtml(ms.key)}" aria-label="Tanggal selesai ${escHtml(ms.label)}" value="${escHtml(ms.end)}" /></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card" id="adm-borang-editor">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("scale")} 2b. Pengaturan Borang Penilaian (3 Proses: Proposal, Monev, Semhas)</h3>
          <p class="card-subtitle">Edit pertanyaan/indikator, deskripsi, dan bobot (%) untuk borang penilaian Reviewer skala 1–7 (total bobot wajib 100%, setara skor maksimal 700).</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-adm-borang-add">${svgIcon("plus")} Tambah Indikator</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-adm-borang-save">${svgIcon("save")} Simpan Borang (${escHtml(activeBorangStage.toUpperCase())})</button>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
        ${borangStages
          .map(
            (st) =>
              `<button type="button" class="btn btn-sm ${activeBorangStage === st.key ? "btn-primary" : "btn-outline"}" data-adm-borang-stage="${escHtml(st.key)}">${escHtml(st.label)} (${escHtml((state.admBorangDraft[st.key] || []).length)})</button>`
          )
          .join("")}
        <span class="badge ${Math.abs(borangWeightSum - 100) < 0.01 ? "badge-green" : "badge-red"}" style="margin-left:auto;">
          Total Bobot ${escHtml(activeBorangStage.toUpperCase())}: ${escHtml(borangWeightSum)}% ${Math.abs(borangWeightSum - 100) < 0.01 ? "(Valid 100%)" : "(Harus 100%)"}
        </span>
      </div>

      ${
        state.admBorangFeedback
          ? `<div class="alert ${state.admBorangFeedback.ok ? "alert-success" : "alert-danger"}" role="status">${escHtml(state.admBorangFeedback.message)}</div>`
          : ""
      }

      <div class="table-wrap">
        <table class="mira-table">
          <thead>
            <tr>
              <th width="95">Kode</th>
              <th>Pertanyaan / Indikator Penilaian</th>
              <th>Deskripsi Panduan</th>
              <th width="95">Bobot (%)</th>
              <th width="70">Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${activeBorangList
              .map(
                (item, bIdx) => `
              <tr>
                <td><input type="text" class="form-control table-input-sm" data-borang-code="${bIdx}" value="${escHtml(item.criterion_code || "")}" aria-label="Kode indikator ${bIdx + 1}" /></td>
                <td><input type="text" class="form-control" data-borang-label="${bIdx}" value="${escHtml(item.label || "")}" aria-label="Pertanyaan indikator ${bIdx + 1}" /></td>
                <td><input type="text" class="form-control" data-borang-desc="${bIdx}" value="${escHtml(item.description || "")}" aria-label="Deskripsi indikator ${bIdx + 1}" /></td>
                <td><input type="number" min="1" max="100" class="form-control table-input-sm" data-borang-weight="${bIdx}" value="${escHtml(item.weight_percent ?? 0)}" aria-label="Bobot indikator ${bIdx + 1}" /></td>
                <td><button type="button" class="btn btn-outline btn-sm" data-borang-del="${bIdx}" aria-label="Hapus indikator ${bIdx + 1}">&times;</button></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("zap")} 3. Pusat Kontrol 1-Klik Sinkronisasi &amp; Push GitHub (<code>astra-mira</code>)</h3>
          <p class="card-subtitle">Sinkronkan pembaruan portal web ke repositori lokal <code>astra-mira</code> dan terbitkan ke GitHub Pages dengan konfirmasi eksplisit.</p>
        </div>
        <span class="badge ${localActive ? "badge-green" : "badge-slate"}">
          ${localActive ? `Server Lokal Aktif (Port ${escHtml(localStatus?.port || 8099)})` : "Mode Web Statis (GitHub Pages)"}
        </span>
      </div>

      ${
        localActive && isLoopbackClient
          ? `
        <div class="grid-2" style="align-items:end;margin-bottom:12px;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="adm-repo-path">Folder Repo Lokal <code>astra-mira</code></label>
            <input type="text" class="form-control" id="adm-repo-path" value="${escHtml(localStatus?.repo_path || "")}" placeholder="Contoh: C:\\Users\\USER\\Documents\\GitHub\\astra-mira" />
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="btn btn-outline" id="btn-adm-save-repo">${svgIcon("folder")} Simpan Folder Repo</button>
            ${
              localStatus?.repo_is_git
                ? `<span class="badge badge-green">Repo Git Valid (cabang: ${escHtml(localStatus.git_branch || "main")})</span>`
                : localStatus?.repo_path
                  ? `<span class="badge badge-red">Bukan folder .git valid</span>`
                  : `<span class="badge badge-slate">Belum diatur</span>`
            }
          </div>
        </div>

        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;">
          <button type="button" class="btn btn-primary" id="btn-adm-run-sync" ${jobState.running ? "disabled" : ""}>
            ${svgIcon("zap")} 1-Klik Rebuild &amp; Sinkronkan ke Repo astra-mira
          </button>
          <button type="button" class="btn btn-gold" id="btn-adm-open-push" ${localStatus?.repo_is_git && !jobState.running ? "" : "disabled"}>
            ${svgIcon("send")} Commit &amp; Push ke GitHub
          </button>
        </div>

        ${
          state.showGitPushModal
            ? `<div class="mira-modal-backdrop" id="adm-git-push-panel">
                <div class="mira-modal" role="dialog" aria-modal="true" aria-labelledby="adm-git-push-title">
                  <div class="mira-modal-header">
                    <h3 class="mira-modal-title" id="adm-git-push-title">Konfirmasi Commit &amp; Push ke GitHub (<code>astra-mira</code>)</h3>
                    <button type="button" class="mira-modal-close" id="btn-adm-close-push" aria-label="Tutup dialog">${svgIcon("x")}</button>
                  </div>
                  <div class="mira-modal-body">
                    <div class="form-group" style="margin-bottom:0;">
                      <label class="form-label" for="adm-commit-msg">Pesan Commit (Git)</label>
                      <input type="text" class="form-control" id="adm-commit-msg" value="${escHtml(state.admCommitMsg || "Perbarui data & peran MIRA Web")}" />
                    </div>
                  </div>
                  <div class="mira-modal-footer">
                    <button type="button" class="btn btn-outline btn-sm" id="btn-adm-cancel-push">Batal</button>
                    <button type="button" class="btn btn-primary btn-sm" id="btn-adm-confirm-push">${svgIcon("send")} Konfirmasi &amp; Push Sekarang</button>
                  </div>
                </div>
              </div>`
            : ""
        }

        <div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <strong style="font-size:12.5px;color:var(--bima-navy);">Log Progres Sinkronisasi (Status: ${escHtml(jobState.step || "idle")})</strong>
            <button type="button" class="btn btn-outline btn-sm" id="btn-adm-poll-log">${svgIcon("refresh")} Segarkan Log</button>
          </div>
          <pre class="adm-job-log" id="adm-job-log">${escHtml(jobLines.length ? jobLines.join("\n") : "Belum ada aktivitas tugas pada sesi ini.")}</pre>
        </div>`
          : localActive && !isLoopbackClient
            ? `
        <div class="alert alert-info" style="margin-bottom:0;">
          <b>Mode UAT LAN (Perangkat Jaringan):</b> Pengaturan repo lokal, rebuild permanen, dan Commit &amp; Push GitHub terkunci demi keamanan dan hanya dapat dijalankan langsung dari PC Host (<code>http://127.0.0.1:${escHtml(localStatus?.port || 8099)}</code>).
        </div>`
            : `
        <div class="alert alert-info" style="margin-bottom:0;">
          <b>Mode Web Statis (GitHub Pages):</b> Server kontrol lokal tidak aktif pada origin ini.
          Gunakan tombol <b>Simpan Sesi Browser (Pratinjau Perangkat Ini)</b> untuk langsung menguji akun Reviewer/Validator pada browser ini, atau unduh daftar penugasan dan jalankan <b><code>BUKA_MIRA_WEB.bat</code></b> (<code>http://127.0.0.1:8099</code>) untuk <b>Simpan Permanen &amp; Push GitHub</b>.
        </div>`
      }
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("key")} 4. Terapkan Pembaruan Kata Sandi Dosen</h3>
          <p class="card-subtitle">Unggah berkas permintaan ubah kata sandi dari dosen untuk disinkronkan ke <b>MIRA, LYRA, dan VEGA</b> secara aman (tanpa kata sandi asli).</p>
        </div>
      </div>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
        <label class="btn btn-outline btn-sm" for="adm-inp-pwd-token" style="cursor:pointer;">
          ${svgIcon("upload")} Unggah &amp; Terapkan Berkas Kata Sandi
          <input type="file" accept=".json,application/json" id="adm-inp-pwd-token" class="sr-only" />
        </label>
        <span style="font-size:12.5px;color:var(--text-muted);">
          ${
            localActive
              ? "Server lokal aktif — pembaruan sandi akan langsung disinkronkan ke MIRA, LYRA, dan VEGA."
              : "Mode web statis — unggah berkas untuk memvalidasi integritas sebelum diterapkan di server lokal."
          }
        </span>
      </div>
      ${
        state.adminTokenFeedback
          ? `<div class="alert ${state.adminTokenFeedback.ok ? "alert-success" : "alert-warn"}" role="status" style="margin-top:12px;margin-bottom:0;">${escHtml(state.adminTokenFeedback.message)}</div>`
          : ""
      }
    </div>
  `;

  const rerender = () => renderAdminPage(container, ctx);

  if (state._admEscHandler && typeof document !== "undefined") {
    document.removeEventListener("keydown", state._admEscHandler);
    state._admEscHandler = null;
  }

  const closePushModal = () => {
    state.showGitPushModal = false;
    if (state._admEscHandler && typeof document !== "undefined") {
      document.removeEventListener("keydown", state._admEscHandler);
      state._admEscHandler = null;
    }
    rerender();
    container.querySelector("#btn-adm-open-push")?.focus();
  };

  if (state.showGitPushModal && typeof document !== "undefined") {
    state._admEscHandler = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closePushModal();
      }
    };
    document.addEventListener("keydown", state._admEscHandler);
    container.querySelector("#adm-commit-msg")?.focus();
  }

  const pollJobUntilDone = () => {
    if (state._admPollTimer) clearInterval(state._admPollTimer);
    state._admPollTimer = setInterval(async () => {
      try {
        const res = await fetchLocalApiJson("/api/local/job-log");
        if (!res.ok) return;
        state.localJobLines = res.data.lines || [];
        state.localJobState = res.data.job || {};
        if (state.localStatus) state.localStatus.job = state.localJobState;
        const logEl = container.querySelector("#adm-job-log");
        if (logEl) {
          logEl.textContent = state.localJobLines.join("\n");
          logEl.scrollTop = logEl.scrollHeight;
        }
        if (!state.localJobState.running) {
          clearInterval(state._admPollTimer);
          state._admPollTimer = null;
          if (state.localJobState.exit_code === 0) {
            clearBrowserRoleOverrides();
            if (typeof onRefreshCatalog === "function") {
              await onRefreshCatalog();
            }
            draft.dirty = false;
            state.adminFeedback = { ok: true, message: "Rebuild & sinkronisasi permanen MIRA Web selesai dengan sukses." };
            onToast("Rebuild & sinkronisasi MIRA Web selesai!");
          } else {
            state.adminFeedback = { ok: false, message: "Terjadi kegagalan saat rebuild/sinkronisasi; lihat Log Progres." };
            onToast("Rebuild/sinkronisasi gagal; periksa log.", true);
          }
          if (state.activeMenu === "admin") rerender();
        }
      } catch {
        clearInterval(state._admPollTimer);
        state._admPollTimer = null;
      }
    }, 800);
  };

  container.querySelectorAll("[data-adm-goto]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetMenu = btn.getAttribute("data-adm-goto");
      if (targetMenu && typeof onNavigate === "function") {
        onNavigate(targetMenu);
      }
    });
  });

  container.querySelector("#btn-adm-goto-arrears")?.addEventListener("click", () => {
    state.adminExecMatrix = {
      ...(state.adminExecMatrix || {}),
      activeTab: "arrears",
    };
    if (typeof onNavigate === "function") onNavigate("execution");
  });

  container.querySelector("#btn-adm-reset-filter")?.addEventListener("click", () => {
    state.adminRoleFilter = "all";
    state.adminSearchQuery = "";
    rerender();
  });

  container.querySelectorAll("[data-adm-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.adminRoleFilter = btn.getAttribute("data-adm-filter");
      rerender();
    });
  });

  container.querySelector("#adm-role-search")?.addEventListener("input", (e) => {
    state.adminSearchQuery = e.target.value;
    rerender();
    const inp = container.querySelector("#adm-role-search");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });

  container.querySelectorAll("[data-adm-rev]").forEach((chk) => {
    chk.addEventListener("change", (e) => {
      toggleRoleInDraft(draft, chk.getAttribute("data-adm-rev"), "reviewer", Boolean(e.target.checked));
      rerender();
    });
  });

  container.querySelectorAll("[data-adm-val]").forEach((chk) => {
    chk.addEventListener("change", (e) => {
      toggleRoleInDraft(draft, chk.getAttribute("data-adm-val"), "validator", Boolean(e.target.checked));
      rerender();
    });
  });

  const applyRoleAssignmentsSession = async ({ source = "section1" } = {}) => {
    const payload = buildRoleAssignmentsPayload(draft, lecturersDir);
    const saved = saveBrowserRoleOverrides(payload);
    if (!saved) {
      onToast("Penyimpanan browser tidak tersedia.", true);
      return;
    }
    let syncRes = null;
    if (localActive || source === "header") {
      syncRes = await syncWorkflowToLocalServer("/api/local/save-uat-roles", payload);
    }
    draft.dirty = false;
    if (localActive && isLoopbackClient && syncRes?.synced) {
      state.adminFeedback = {
        ok: true,
        message: `Penugasan Reviewer & Validator telah tersimpan (${saved.reviewers.length} Reviewer, ${saved.validators.length} Validator WR I) dan langsung aktif di seluruh akun pada sesi ini.`,
      };
      onToast("Penugasan Reviewer & Validator tersimpan & aktif di seluruh akun!");
    } else if (syncRes?.synced) {
      state.adminFeedback = {
        ok: true,
        message: `Penugasan (${saved.reviewers.length} Reviewer, ${saved.validators.length} Validator WR I) disimpan di sesi browser ini & disinkronkan ke perangkat UAT LAN.`,
      };
      onToast("Penugasan disimpan & disiarkan ke sesi UAT LAN!");
    } else if (localActive && syncRes && !syncRes.synced) {
      state.adminFeedback = {
        ok: true,
        message: `Penugasan (${saved.reviewers.length} Reviewer, ${saved.validators.length} Validator WR I) disimpan pada sesi browser ini (sinkronisasi server lokal gagal: ${syncRes.error || "offline"}).`,
      };
      onToast("Penugasan disimpan di browser; sinkronisasi server gagal.", true);
    } else {
      state.adminFeedback = {
        ok: true,
        message: `Penugasan (${saved.reviewers.length} Reviewer, ${saved.validators.length} Validator WR I) disimpan di sesi browser ini. Saat dosen tersebut login di browser ini, menu Reviewer/Validator langsung aktif.`,
      };
      onToast("Penugasan disimpan pada sesi browser ini!");
    }
    rerender();
  };

  container.querySelector("#btn-adm-save-role-assignments")?.addEventListener("click", async () => {
    await applyRoleAssignmentsSession({ source: "section1" });
  });

  container.querySelector("#btn-adm-save-browser")?.addEventListener("click", async () => {
    await applyRoleAssignmentsSession({ source: "header" });
  });

  container.querySelector("#btn-adm-reset-uat-session")?.addEventListener("click", (e) => {
    if (localActive && !isLoopbackClient) {
      onToast("Reset Data Sesi UAT pada server hanya dapat dijalankan dari PC Host (127.0.0.1).", true);
      return;
    }
    const doResetUat = async () => {
      let serverResetAt = "";
      if (localActive) {
        const res = await fetchLocalApiJson("/api/local/reset-uat-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        });
        if (!res.ok) {
          const errMsg = res.data?.error || "Gagal mereset data sesi UAT.";
          state.adminFeedback = { ok: false, message: errMsg };
          onToast(errMsg, true);
          rerender();
          return;
        }
        serverResetAt = String(res.data?.uat_reset_at || "").trim();
      }
      clearAllUatBrowserData(globalThis.localStorage, serverResetAt);
      if (serverResetAt) {
        recordUatResetApplied(serverResetAt);
      }
      if (localActive) {
        markWorkflowSubmissionsServerAuthoritative(true);
      }
      if (catalog && Array.isArray(catalog.workflow_submissions)) {
        catalog.workflow_submissions = [];
      }
      resetInMemoryUatState(state);
      state.adminRoleDraft = createInitialRoleDraft(lecturersDir, null);
      if (typeof ctx.onNotificationsChanged === "function") {
        ctx.onNotificationsChanged();
      }
      state.adminFeedback = {
        ok: true,
        message: localActive
          ? "Seluruh data sesi UAT (usulan uji coba, file inbox, penugasan peran sementara & cache browser) berhasil direset bersih tanpa menyentuh database utama."
          : "Seluruh sisa data uji coba UAT di browser (usulan, review, validasi, draf, laporan, & penugasan peran sementara) berhasil direset bersih tanpa menyentuh sesi login Admin.",
      };
      onToast("Data sesi UAT berhasil direset bersih!");
      rerender();
    };
    if (typeof openConfirmModal === "function") {
      openConfirmModal({
        title: "Konfirmasi Reset Data Sesi UAT",
        message: localActive
          ? "Bersihkan seluruh usulan uji coba, file inbox transaksi UAT, penugasan peran sementara, serta sisa draf/review/validasi di server & browser? Data resmi di database utama dan sesi login Admin tetap aman."
          : "Bersihkan seluruh sisa data uji coba UAT di browser ini (usulan, review, validasi, draf proposal, laporan, & penugasan peran sementara)? Data resmi katalog dan sesi login Admin tetap aman.",
        confirmLabel: "Ya, Reset Data UAT",
        confirmVariant: "danger",
        triggerEl: e.currentTarget,
        onConfirm: doResetUat,
      });
    } else {
      doResetUat();
    }
  });

  container.querySelector("#btn-adm-clear-browser")?.addEventListener("click", (e) => {
    const doReset = () => {
      clearBrowserRoleOverrides();
      state.adminRoleDraft = createInitialRoleDraft(lecturersDir, null);
      state.adminFeedback = { ok: true, message: "Pratinjau peran di browser dikembalikan ke data resmi katalog." };
      onToast("Pratinjau peran browser direset.");
      rerender();
    };
    if (typeof openConfirmModal === "function") {
      openConfirmModal({
        title: "Konfirmasi Reset Pratinjau Browser",
        message: "Kembalikan daftar Reviewer & Validator pada browser ini ke konfigurasi resmi LP2M?",
        confirmLabel: "Ya, Reset Pratinjau",
        confirmVariant: "danger",
        triggerEl: e.currentTarget,
        onConfirm: doReset,
      });
    } else {
      doReset();
    }
  });

  container.querySelector("#btn-adm-dl-roles")?.addEventListener("click", () => {
    const payload = buildRoleAssignmentsPayload(draft, lecturersDir);
    downloadJson("role_assignments.json", payload);
    onToast("Daftar penugasan Reviewer & Validator berhasil diunduh.");
  });

  container.querySelector("#btn-adm-refresh-status")?.addEventListener("click", async () => {
    const res = await fetchLocalApiJson("/api/local/status");
    state.localStatus = res.ok ? res.data : { local_control: false };
    onToast(res.ok ? "Server lokal terhubung." : "Server lokal tidak aktif.", !res.ok);
    rerender();
  });

  container.querySelector("#btn-adm-save-roles")?.addEventListener("click", async () => {
    const payload = buildRoleAssignmentsPayload(draft, lecturersDir);
    const res = await fetchLocalApiJson("/api/local/save-roles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      state.adminFeedback = { ok: false, message: res.data?.error || "Gagal menyimpan penugasan peran." };
      onToast(state.adminFeedback.message, true);
      rerender();
      return;
    }
    state.localJobState = res.data.job || { running: true, step: "starting" };
    if (state.localStatus) state.localStatus.job = state.localJobState;
    state.adminFeedback = { ok: true, message: "Menyimpan penugasan peran & menjalankan pembaruan cepat..." };
    rerender();
    if (state.localJobState.running) {
      pollJobUntilDone();
    } else {
      clearBrowserRoleOverrides();
      if (typeof onRefreshCatalog === "function") {
        await onRefreshCatalog();
      }
      draft.dirty = false;
      rerender();
    }
  });

  // Schedule (1 Periode) & Simulation controls
  const splitIsoRangeSequential = (startIso, endIso, count) => {
    if (!startIso || !endIso || startIso > endIso || count <= 1) {
      return Array.from({ length: count }, () => ({ start: startIso || endIso, end: endIso || startIso }));
    }
    const startMs = Date.parse(`${startIso}T00:00:00Z`);
    const endMs = Date.parse(`${endIso}T00:00:00Z`);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
      return Array.from({ length: count }, () => ({ start: startIso, end: endIso }));
    }
    const totalDays = Math.round((endMs - startMs) / 86400000) + 1;
    const fmt = (ms) => new Date(ms).toISOString().slice(0, 10);
    if (totalDays < count) {
      return Array.from({ length: count }, (_, idx) => {
        const dMs = startMs + Math.min(totalDays - 1, idx) * 86400000;
        const dStr = fmt(dMs);
        return { start: dStr, end: dStr };
      });
    }
    const ranges = [];
    let cursor = 0;
    for (let i = 0; i < count; i += 1) {
      const remSlots = count - i;
      const remDays = totalDays - cursor;
      const span = Math.max(1, Math.floor(remDays / remSlots));
      const sMs = startMs + cursor * 86400000;
      const eOff = i === count - 1 ? totalDays - 1 : cursor + span - 1;
      const eMs = startMs + eOff * 86400000;
      ranges.push({ start: fmt(sMs), end: fmt(eMs) });
      cursor = eOff + 1;
    }
    return ranges;
  };

  const syncMilestoneToPhases = (msKey, field, value) => {
    const msGroups = {
      usulan: ["submission"],
      review_validasi: ["desk_eval", "review", "validation", "contract_t1"],
      monev: ["progress_report", "monev"],
      semhas_laporan: ["semhas", "final_report_t2"],
    };
    const keys = msGroups[msKey] || [];
    if (keys.length === 0 || !schedDraft.phases) return;
    const firstKey = keys[0];
    const lastKey = keys[keys.length - 1];
    const msStart = field === "start" ? value : (schedDraft.phases[firstKey]?.start || value);
    const msEnd = field === "end" ? value : (schedDraft.phases[lastKey]?.end || value);
    if (msStart && msEnd && msStart <= msEnd) {
      const slices = splitIsoRangeSequential(msStart, msEnd, keys.length);
      keys.forEach((pKey, idx) => {
        if (schedDraft.phases[pKey]) {
          schedDraft.phases[pKey].start = slices[idx].start;
          schedDraft.phases[pKey].end = slices[idx].end;
        }
      });
      if (msKey === "review_validasi" && schedDraft.phases.execution) {
        const cEnd = slices[slices.length - 1].end;
        const mStart = schedDraft.phases.progress_report?.start || schedDraft.phases.monev?.start || "";
        if (cEnd && mStart && cEnd < mStart) {
          const nextMs = Date.parse(`${cEnd}T00:00:00Z`) + 86400000;
          const prevMonevMs = Date.parse(`${mStart}T00:00:00Z`) - 86400000;
          schedDraft.phases.execution.start = new Date(nextMs).toISOString().slice(0, 10);
          schedDraft.phases.execution.end = new Date(Math.max(nextMs, prevMonevMs)).toISOString().slice(0, 10);
        }
      }
      if (msKey === "usulan" && field === "start") {
        schedDraft.period_start = msStart;
      }
      if (msKey === "semhas_laporan" && field === "end") {
        schedDraft.period_end = msEnd;
      }
    } else {
      const targetKey = field === "start" ? firstKey : lastKey;
      if (schedDraft.phases[targetKey]) schedDraft.phases[targetKey][field] = value;
    }
  };

  container.querySelector("#adm-period-id")?.addEventListener("input", (e) => {
    schedDraft.period_id = e.target.value;
  });
  container.querySelector("#adm-period-label")?.addEventListener("input", (e) => {
    schedDraft.academic_year = e.target.value;
  });
  container.querySelector("#adm-period-start")?.addEventListener("change", (e) => {
    schedDraft.period_start = e.target.value;
  });
  container.querySelector("#adm-period-end")?.addEventListener("change", (e) => {
    schedDraft.period_end = e.target.value;
  });
  container.querySelector("#adm-cycle-status")?.addEventListener("change", (e) => {
    schedDraft.cycle_status = e.target.value;
    rerender();
  });

  container.querySelector("#adm-sched-mode")?.addEventListener("change", (e) => {
    schedDraft.mode = e.target.value === "override" ? "override" : "auto";
    rerender();
  });

  container.querySelector("#adm-sched-override-phase")?.addEventListener("change", (e) => {
    schedDraft.override_phase = e.target.value;
    rerender();
  });

  container.querySelector("#adm-output-block-year")?.addEventListener("input", (e) => {
    const raw = String(e.target.value || "").trim();
    if (raw === "") return;
    const val = Number(raw);
    if (Number.isFinite(val) && val >= 0) {
      schedDraft.output_block_effective_year = Math.trunc(val);
    }
  });

  container.querySelectorAll("[data-adm-ms-start]").forEach((inp) => {
    inp.addEventListener("change", (e) => {
      syncMilestoneToPhases(inp.getAttribute("data-adm-ms-start"), "start", e.target.value);
    });
  });

  container.querySelectorAll("[data-adm-ms-end]").forEach((inp) => {
    inp.addEventListener("change", (e) => {
      syncMilestoneToPhases(inp.getAttribute("data-adm-ms-end"), "end", e.target.value);
    });
  });

  container.querySelector("#btn-adm-close-reset-cycle")?.addEventListener("click", (e) => {
    const doCloseCycle = async () => {
      let srvData = null;
      if (localActive) {
        const res = await syncWorkflowToLocalServer("/api/local/close-and-reset-cycle", {
          next_cycle_status: "closed",
        });
        if (!res.synced) {
          const errMsg = res.error || "Gagal menutup dan mereset siklus hibah.";
          state.admScheduleFeedback = { ok: false, message: errMsg };
          onToast(errMsg, true);
          rerender();
          return;
        }
        srvData = res;
      }
      const nextSched = saveCycleSchedule(
        srvData?.schedule || {
          ...schedDraft,
          mode: "auto",
          cycle_status: "closed",
        }
      );
      state.admScheduleDraft = nextSched;
      if (Array.isArray(srvData?.cycle_archives)) {
        saveCycleArchives(srvData.cycle_archives);
      }
      saveWorkflowSubmissions([]);
      if (catalog && Array.isArray(catalog.workflow_submissions)) {
        catalog.workflow_submissions = [];
      }
      if (typeof ctx.onNotificationsChanged === "function") {
        ctx.onNotificationsChanged();
      }
      const archCount = srvData?.archived_count ?? 0;
      state.admScheduleFeedback = {
        ok: true,
        message: `Siklus periode ${nextSched.period_id} (${nextSched.academic_year}) berhasil ditutup & ${archCount} proyek diarsipkan ke riwayat permanen. Antrean aktif kini kosong dan siap dibuka untuk siklus berikutnya.`,
      };
      onToast("Siklus hibah ditutup & diarsipkan; sistem siap untuk periode berikutnya.");
      rerender();
    };
    if (typeof openConfirmModal === "function") {
      openConfirmModal({
        title: "Konfirmasi Tutup Siklus & Reset untuk Siklus Berikutnya",
        message: "Arsipkan seluruh proyek siklus berjalan ke riwayat permanen (menjaga riwayat pencairan termin & deteksi tunggakan luaran), kosongkan antrean usulan aktif, dan setel status siklus ke Ditutup agar siap dibuka kembali untuk periode baru?",
        confirmLabel: "Ya, Tutup & Arsipkan Siklus",
        confirmVariant: "primary",
        triggerEl: e.currentTarget,
        onConfirm: doCloseCycle,
      });
    } else {
      doCloseCycle();
    }
  });

  container.querySelector("#btn-adm-save-schedule")?.addEventListener("click", async () => {
    if (schedDraft.period_start && schedDraft.period_end && schedDraft.period_start > schedDraft.period_end) {
      const msg = "Tanggal Mulai Periode tidak boleh lebih besar dari Tanggal Selesai Periode.";
      state.admScheduleFeedback = { ok: false, message: msg };
      onToast(msg, true);
      rerender();
      return;
    }
    const msRows = [
      { key: "usulan", label: "1. Usulan", start: container.querySelector("#adm-ms-start-usulan")?.value || pSub.start || "", end: container.querySelector("#adm-ms-end-usulan")?.value || pSub.end || "" },
      { key: "review_validasi", label: "2. Review & Validasi", start: container.querySelector("#adm-ms-start-review_validasi")?.value || pDesk.start || "", end: container.querySelector("#adm-ms-end-review_validasi")?.value || pCon.end || "" },
      { key: "monev", label: "3. Monev", start: container.querySelector("#adm-ms-start-monev")?.value || pProg.start || "", end: container.querySelector("#adm-ms-end-monev")?.value || pMon.end || "" },
      { key: "semhas_laporan", label: "4. Semhas & Laporan", start: container.querySelector("#adm-ms-start-semhas_laporan")?.value || pSem.start || "", end: container.querySelector("#adm-ms-end-semhas_laporan")?.value || pFin.end || "" },
    ];
    for (let i = 0; i < msRows.length; i += 1) {
      const ms = msRows[i];
      if (ms.start && ms.end && ms.start > ms.end) {
        const msg = `Tanggal mulai pada "${ms.label}" tidak boleh lebih besar dari tanggal selesai.`;
        state.admScheduleFeedback = { ok: false, message: msg };
        onToast(msg, true);
        rerender();
        return;
      }
      if (i > 0 && msRows[i - 1].end && ms.start && ms.start <= msRows[i - 1].end) {
        const msg = `Rentang tanggal "${ms.label}" tumpang tindih dengan "${msRows[i - 1].label}" (mulai harus setelah ${msRows[i - 1].end}).`;
        state.admScheduleFeedback = { ok: false, message: msg };
        onToast(msg, true);
        rerender();
        return;
      }
      syncMilestoneToPhases(ms.key, "start", ms.start);
      syncMilestoneToPhases(ms.key, "end", ms.end);
    }
    const chosenMode = container.querySelector("#adm-sched-mode")?.value === "override" ? "override" : "auto";
    schedDraft.mode = chosenMode;
    schedDraft.cycle_status = container.querySelector("#adm-cycle-status")?.value || schedDraft.cycle_status || "auto";
    const rawBlockYear = container.querySelector("#adm-output-block-year")?.value;
    if (rawBlockYear !== undefined && String(rawBlockYear).trim() !== "") {
      const parsedBy = Number(rawBlockYear);
      if (!Number.isFinite(parsedBy) || parsedBy < 0) {
        const msg = "Tahun Batas Efektif Blokir Ketua harus berupa angka >= 0.";
        state.admScheduleFeedback = { ok: false, message: msg };
        onToast(msg, true);
        rerender();
        return;
      }
      schedDraft.output_block_effective_year = Math.trunc(parsedBy);
    }
    const saved = saveCycleSchedule(schedDraft);
    state.admScheduleDraft = saved;
    const syncRes = await syncWorkflowToLocalServer("/api/local/save-schedule", { schedule: saved });
    const g = resolveActiveScheduleGates(saved);
    state.admScheduleFeedback = {
      ok: true,
      message: `Jadwal Periode ${saved.period_id || "003"} (${saved.academic_year}) berhasil disimpan (${g.scheduleSummary})${syncRes.synced ? " & tersinkron ke server lokal." : " pada sesi perangkat ini."}`,
    };
    onToast("Jadwal 1 Periode berhasil diperbarui & langsung berlaku pada portal dosen!");
    rerender();
  });

  // Borang Penilaian (3 Proses) bindings
  container.querySelectorAll("[data-adm-borang-stage]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.admBorangStage = btn.getAttribute("data-adm-borang-stage") || "proposal";
      state.admBorangFeedback = null;
      rerender();
    });
  });
  container.querySelectorAll("[data-borang-code]").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      const idx = Number(inp.getAttribute("data-borang-code"));
      if (activeBorangList[idx]) activeBorangList[idx].criterion_code = e.target.value;
    });
  });
  container.querySelectorAll("[data-borang-label]").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      const idx = Number(inp.getAttribute("data-borang-label"));
      if (activeBorangList[idx]) activeBorangList[idx].label = e.target.value;
    });
  });
  container.querySelectorAll("[data-borang-desc]").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      const idx = Number(inp.getAttribute("data-borang-desc"));
      if (activeBorangList[idx]) activeBorangList[idx].description = e.target.value;
    });
  });
  container.querySelectorAll("[data-borang-weight]").forEach((inp) => {
    inp.addEventListener("change", (e) => {
      const idx = Number(inp.getAttribute("data-borang-weight"));
      if (activeBorangList[idx]) {
        activeBorangList[idx].weight_percent = Math.max(0, Number(e.target.value || 0));
        rerender();
      }
    });
  });
  container.querySelectorAll("[data-borang-del]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.getAttribute("data-borang-del"));
      if (activeBorangList.length <= 1) {
        onToast("Minimal harus terdapat 1 indikator penilaian pada borang.", true);
        return;
      }
      activeBorangList.splice(idx, 1);
      rerender();
    });
  });
  container.querySelector("#btn-adm-borang-add")?.addEventListener("click", () => {
    const nextNum = activeBorangList.length + 1;
    const prefix = activeBorangStage === "monev" ? "MONEV" : activeBorangStage === "semhas" ? "SEMHAS" : "MIRA";
    activeBorangList.push({
      id: Date.now(),
      stage: activeBorangStage,
      sequence: nextNum,
      criterion_code: `${prefix}-${nextNum}`,
      label: `Indikator Baru ${nextNum}`,
      description: "",
      weight_percent: 0,
      min_score: 1,
      max_score: 7,
    });
    rerender();
  });
  container.querySelector("#btn-adm-borang-save")?.addEventListener("click", async () => {
    const sum = activeBorangList.reduce((acc, c) => acc + Number(c.weight_percent || 0), 0);
    if (Math.abs(sum - 100) > 0.01) {
      const msg = `Total bobot borang ${activeBorangStage.toUpperCase()} saat ini ${sum}%. Total bobot wajib tepat 100%.`;
      state.admBorangFeedback = { ok: false, message: msg };
      onToast(msg, true);
      rerender();
      return;
    }
    const cleanPayload = {
      proposal: (state.admBorangDraft.proposal || []).map((c, i) => ({ ...c, stage: "proposal", sequence: i + 1 })),
      monev: (state.admBorangDraft.monev || []).map((c, i) => ({ ...c, stage: "monev", sequence: i + 1 })),
      semhas: (state.admBorangDraft.semhas || []).map((c, i) => ({ ...c, stage: "semhas", sequence: i + 1 })),
    };
    const saved = saveCustomRubrics(cleanPayload);
    const syncRes = await syncWorkflowToLocalServer("/api/local/save-rubrics", saved);
    state.admBorangFeedback = {
      ok: true,
      message: `Borang Penilaian (${activeBorangStage.toUpperCase()}) tersimpan${syncRes?.synced ? " & disinkronkan ke server lokal" : " pada sesi perangkat ini"}. Reviewer langsung memakai borang terbaru.`,
    };
    onToast("Borang Penilaian 3 proses berhasil disimpan!");
    rerender();
  });

  container.querySelector("#btn-adm-save-repo")?.addEventListener("click", async () => {
    const repoPath = container.querySelector("#adm-repo-path")?.value?.trim() || "";
    const res = await fetchLocalApiJson("/api/local/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repo_path: repoPath }),
    });
    if (!res.ok) {
      state.adminFeedback = { ok: false, message: res.data?.error || "Gagal menyimpan folder repo." };
      onToast(state.adminFeedback.message, true);
      rerender();
      return;
    }
    state.localStatus = res.data;
    state.adminFeedback = { ok: true, message: `Folder repo lokal disimpan: ${res.data.repo_path || "(kosong)"}` };
    onToast("Folder repo lokal berhasil disimpan.");
    rerender();
  });

  container.querySelector("#btn-adm-run-sync")?.addEventListener("click", async () => {
    const res = await fetchLocalApiJson("/api/local/run-sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (!res.ok) {
      state.adminFeedback = { ok: false, message: res.data?.error || "Gagal memulai rebuild & sinkronisasi." };
      onToast(state.adminFeedback.message, true);
      rerender();
      return;
    }
    state.localJobState = res.data.job || { running: true, step: "starting" };
    if (state.localStatus) state.localStatus.job = state.localJobState;
    state.adminFeedback = { ok: true, message: "Menjalankan 1-Klik Rebuild & Sinkronisasi ke folder repo astra-mira..." };
    rerender();
    pollJobUntilDone();
  });

  container.querySelector("#btn-adm-poll-log")?.addEventListener("click", async () => {
    const res = await fetchLocalApiJson("/api/local/job-log");
    if (res.ok) {
      state.localJobLines = res.data.lines || [];
      state.localJobState = res.data.job || {};
      rerender();
    }
  });

  container.querySelector("#btn-adm-open-push")?.addEventListener("click", () => {
    state.showGitPushModal = true;
    rerender();
  });

  container.querySelector("#btn-adm-cancel-push")?.addEventListener("click", closePushModal);
  container.querySelector("#btn-adm-close-push")?.addEventListener("click", closePushModal);
  container.querySelector("#adm-git-push-panel")?.addEventListener("click", (e) => {
    if (e.target?.id === "adm-git-push-panel") closePushModal();
  });

  container.querySelector("#adm-commit-msg")?.addEventListener("input", (e) => {
    state.admCommitMsg = e.target.value;
  });

  container.querySelector("#btn-adm-confirm-push")?.addEventListener("click", async () => {
    const commitMsg = container.querySelector("#adm-commit-msg")?.value?.trim() || "Perbarui data MIRA Web";
    state.admCommitMsg = commitMsg;
    const btn = container.querySelector("#btn-adm-confirm-push");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Menjalankan git push...";
    }
    const res = await fetchLocalApiJson("/api/local/git-push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmed: true, commit_message: commitMsg }),
    });
    state.showGitPushModal = false;
    if (state._admEscHandler && typeof document !== "undefined") {
      document.removeEventListener("keydown", state._admEscHandler);
      state._admEscHandler = null;
    }
    if (res.ok) {
      state.adminFeedback = { ok: true, message: `${res.data.message || "Commit & push berhasil!"}` };
      if (Array.isArray(res.data.logs)) {
        state.localJobLines = [...(state.localJobLines || []), ...res.data.logs];
      }
      onToast(state.adminFeedback.message);
    } else {
      state.adminFeedback = { ok: false, message: res.data?.error || "Git push gagal." };
      if (Array.isArray(res.data?.logs)) {
        state.localJobLines = [...(state.localJobLines || []), ...res.data.logs];
      }
      onToast(state.adminFeedback.message, true);
    }
    rerender();
  });

  container.querySelector("#adm-inp-pwd-token")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== "object" || !isValidPasswordTokenKind(parsed.kind)) {
        throw new Error("Berkas bukan token ubah kata sandi MIRA yang valid.");
      }
      if ("password" in parsed || "new_password" in parsed || "old_password" in parsed) {
        throw new Error("Token ditolak karena mengandung field plaintext kata sandi.");
      }
      if (!localActive) {
        state.adminTokenFeedback = {
          ok: false,
          message: `Berkas ${file.name} valid dan aman (terenkripsi). Jalankan portal lokal melalui BUKA_MIRA_WEB.bat untuk menerapkan sinkronisasi.`,
        };
        rerender();
        return;
      }
      const res = await fetchLocalApiJson("/api/local/apply-password-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: parsed }),
      });
      if (!res.ok) {
        throw new Error(res.data?.error || "Gagal menerapkan token kata sandi.");
      }
      state.adminTokenFeedback = {
        ok: true,
        message: `Kata sandi dosen "${res.data.lecturer_name || "-"}" berhasil disinkronkan ke MIRA + LYRA + VEGA (${(res.data.targets_written || []).length} berkas diperbarui).`,
      };
      onToast("Token ubah kata sandi berhasil diterapkan lintas ekosistem!");
      rerender();
    } catch (err) {
      state.adminTokenFeedback = { ok: false, message: `Gagal: ${err.message}` };
      onToast(err.message, true);
      rerender();
    }
  });
}

const ADMIN_FUNDED_STATES = new Set([
  "funded",
  "contracted",
  "contract_signed",
  "disbursed_t1",
  "execution",
  "progress_report",
  "monev",
  "semhas",
  "final_report",
  "output_verified",
  "disbursed_t2",
  "closed",
]);

const ADMIN_WF_LABELS = {
  draft: "Draft (Dikembalikan Admin)",
  submitted: "Menunggu Desk Eval",
  desk_eval: "Cek Kelengkapan",
  returned_for_revision: "Dikembalikan (7 Hari)",
  desk_rejected: "Ditolak Desk Eval",
  revision_requested: "Perlu Revisi",
  under_review: "Sedang Direview",
  blind_review: "Blind Review",
  review_completed: "Siap Validasi WR I",
  funded: "Didanai",
  rejected: "Tidak Didanai",
  contracted: "Kontrak & T1",
  contract_signed: "Kontrak Terbit",
  disbursed_t1: "Termin 1 (70%) Cair",
  execution: "Pelaksanaan",
  progress_report: "Laporan Kemajuan",
  monev: "Laporan Kemajuan & Monev",
  semhas: "Laporan Akhir & Semhas",
  final_report: "Laporan Akhir & Semhas",
  output_verified: "Luaran Terverifikasi",
  disbursed_t2: "Termin II (30%) Cair",
  closed: "Selesai",
  legacy_imported: "Arsip LP2M",
};

function formatAdminWfLabel(wf) {
  const k = String(wf || "").trim().toLowerCase();
  return ADMIN_WF_LABELS[k] || String(wf || "-");
}

function validateProofInput(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return { ok: true, value: "" };
  if (/^(https?:|javascript:|data:|vbscript:)/i.test(s)) {
    try {
      const u = new URL(s);
      if (u.protocol !== "https:") {
        return { ok: false, error: "Tautan web bukti transfer wajib menggunakan protokol https://." };
      }
      return { ok: true, value: u.href };
    } catch {
      return { ok: false, error: "Format tautan bukti transfer tidak valid." };
    }
  }
  return { ok: true, value: s };
}

function renderProofCellHtml(val, label = "Buka") {
  const s = String(val || "").trim();
  if (!s) return `<span class="badge badge-slate">Belum</span>`;
  const href = safeHref(s);
  if (href) {
    return `<a class="btn btn-outline btn-sm" href="${escHtml(href)}" target="_blank" rel="noopener noreferrer">${svgIcon("external-link")} ${escHtml(label)}</a>`;
  }
  return `<span class="badge badge-green" title="${escHtml(s)}">Arsip: ${escHtml(s.slice(0, 22))}</span>`;
}

export function renderAdminProposalsHub(container, ctx) {
  const { authAdapter, catalog, state, onToast } = ctx;
  if (!authAdapter?.isAdmin()) {
    container.innerHTML = renderAdminBlockedCardHtml();
    return;
  }

  const lecturersDir = catalog?.lecturers_directory || [];
  const wfSubs = loadWorkflowSubmissions(catalog);
  const histSummary = Array.isArray(catalog?.internal_projects_summary) ? catalog.internal_projects_summary : [];

  const hubState = (state.adminProposalsHub = state.adminProposalsHub || {
    yearFilter: "all",
    domainFilter: "all",
    statusFilter: "all",
    search: "",
    selectedSubId: "",
    detailSubId: "",
    clearedAfterDecision: false,
  });

  // Build unified multi-year recap rows (Workflow current cycle + Historical DB internal projects)
  const recapRows = [];
  for (const s of wfSubs) {
    const wf = String(s.workflow_state || "submitted").toLowerCase();
    const isFunded = ADMIN_FUNDED_STATES.has(wf);
    const isRejected = wf === "rejected";
    const isPendingDesk = ["submitted", "desk_eval", "returned_for_revision"].includes(wf);
    const missingDocs = isFunded && (!s.proposal_pdf_url || !s.commitment_pdf_url);
    const isReturned = wf === "returned_for_revision";
    const isProblematic = isReturned || missingDocs;
    const problemNote = isReturned
      ? "Dikembalikan ke Draf (7 Hari)"
      : missingDocs
        ? "Dokumen proposal/komitmen belum lengkap"
        : "";
    recapRows.push({
      id: s.submission_id,
      source: "workflow",
      year: Number(s.implementation_year || s.proposal_year || 2026),
      domain: s.domain === "pkm" ? "pkm" : "research",
      title: s.title || "(Tanpa Judul)",
      leaderName: s.leader?.name || "-",
      scheme: s.grant_call_code || (s.domain === "pkm" ? "MIRA-PKM-2026-1" : "MIRA-RES-2026-1"),
      wf,
      statusLabel: formatAdminWfLabel(wf),
      statusBucket: isPendingDesk ? "pending_desk" : isFunded ? "funded" : isRejected ? "rejected" : "in_review",
      isFunded,
      isRejected,
      isPendingDesk,
      isProblematic,
      problemNote,
      budget: Number(s.approved_budget_idr ?? s.total_rab_idr ?? 0),
    });
  }

  for (const h of histSummary) {
    const wf = String(h.workflow_state || "legacy_imported").toLowerCase();
    const isRejected = wf === "rejected" || String(h.decision_status || "").toLowerCase() === "rejected";
    const isFunded = !isRejected;
    const noOutputs = isFunded && Number(h.linked_publications_count || 0) === 0;
    const isProblematic = noOutputs;
    recapRows.push({
      id: `HIST-${h.domain}-${h.id}`,
      source: "historical",
      year: Number(h.implementation_year || h.proposal_year || 0),
      domain: h.domain === "pkm" ? "pkm" : "research",
      title: h.title || "(Tanpa Judul)",
      leaderName: h.leader_name || "-",
      scheme: h.scheme_name || (h.domain === "pkm" ? "PkM Internal" : "Penelitian Internal"),
      wf,
      statusLabel: isRejected ? "Ditolak" : "Didanai (Arsip LP2M)",
      statusBucket: isRejected ? "rejected" : "funded",
      isFunded,
      isRejected,
      isPendingDesk: false,
      isProblematic,
      problemNote: noOutputs ? "Belum tertaut luaran publikasi/HKI" : "",
      budget: Number(h.amount_approved || h.amount_requested || 0),
    });
  }

  recapRows.sort((a, b) => Number(b.year || 0) - Number(a.year || 0));
  const years = Array.from(new Set(recapRows.map((r) => r.year).filter((y) => y > 0))).sort((a, b) => b - a);

  const filteredRecap = recapRows.filter((r) => {
    if (hubState.yearFilter !== "all" && String(r.year) !== String(hubState.yearFilter)) return false;
    if (hubState.domainFilter !== "all" && r.domain !== hubState.domainFilter) return false;
    if (hubState.statusFilter === "pending_desk" && !r.isPendingDesk) return false;
    if (hubState.statusFilter === "funded" && !r.isFunded) return false;
    if (hubState.statusFilter === "rejected" && !r.isRejected) return false;
    if (hubState.statusFilter === "problematic" && !r.isProblematic) return false;
    if (hubState.search.trim()) {
      const q = hubState.search.trim().toLowerCase();
      if (!`${r.title} ${r.leaderName} ${r.scheme} ${r.id}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const totalAll = recapRows.length;
  const totalFunded = recapRows.filter((r) => r.isFunded).length;
  const totalRejected = recapRows.filter((r) => r.isRejected).length;
  const totalProblematic = recapRows.filter((r) => r.isProblematic).length;

  // Block B: Automatic Incoming Proposals Inbox (prioritize submitted/desk_eval/returned_for_revision/draft)
  const inboxList = [...wfSubs].sort((a, b) => {
    const prio = (wf) => (wf === "submitted" || wf === "desk_eval" ? 0 : wf === "returned_for_revision" || wf === "draft" ? 1 : 2);
    return prio(a.workflow_state) - prio(b.workflow_state);
  });

  const isAwaitingDeskEval = (sub) => Boolean(sub && canEvaluateDeskEval(sub)?.ok);
  if (hubState.selectedSubId && !wfSubs.some((s) => s.submission_id === hubState.selectedSubId && isAwaitingDeskEval(s))) {
    hubState.selectedSubId = "";
  }
  if (!hubState.clearedAfterDecision && !hubState.selectedSubId) {
    const firstWaiting = inboxList.find((s) => isAwaitingDeskEval(s));
    hubState.selectedSubId = firstWaiting ? firstWaiting.submission_id : "";
  }
  const activeSub = hubState.selectedSubId
    ? wfSubs.find((s) => s.submission_id === hubState.selectedSubId && isAwaitingDeskEval(s)) || null
    : null;
  const detailStepsSub = hubState.detailSubId ? wfSubs.find((s) => s.submission_id === hubState.detailSubId) || null : null;

  if (activeSub && state.adminDeskSubId !== activeSub.submission_id) {
    state.adminDeskSubId = activeSub.submission_id;
    state.adminDeskChecklist = {
      proposal_file_valid: Boolean(safePdfHref(activeSub.proposal_pdf_url)),
      commitment_file_valid: Boolean(safePdfHref(activeSub.commitment_pdf_url)),
      partner_statement_present: Boolean(String(activeSub.partner_name || "").trim()),
      student_requirement_met: (Array.isArray(activeSub.students) ? activeSub.students.length : Number(activeSub.student_count || 0)) >= 2,
      ethical_clearance_valid: !activeSub.requires_ethical_clearance || Boolean(safePdfHref(activeSub.ethical_clearance_pdf_url)),
      notes: activeSub.administrative_comment || activeSub.revision_notes || "",
      r1_key: activeSub.assigned_reviewers?.[0] || "",
      r2_key: activeSub.assigned_reviewers?.[1] || "",
      r3_key: activeSub.assigned_reviewers?.[2] || "",
    };
  }
  const deskChecklist = state.adminDeskChecklist || {
    proposal_file_valid: true,
    commitment_file_valid: true,
    partner_statement_present: false,
    student_requirement_met: true,
    ethical_clearance_valid: true,
    notes: "",
    r1_key: "",
    r2_key: "",
    r3_key: "",
  };

  const browserOverride = readBrowserRoleOverrides();
  const roleDraft = state.adminRoleDraft || createInitialRoleDraft(lecturersDir, browserOverride);
  const activeCluster = activeSub
    ? resolveLecturerClusterClient(lecturersDir.find((d) => d.key === activeSub.leader?.key) || activeSub.leader || {})
    : "FTD";
  const reviewerPool = lecturersDir
    .filter((l) => roleDraft.reviewers.has(l.key) || l.roles?.is_reviewer)
    .concat(lecturersDir.filter((l) => !roleDraft.reviewers.has(l.key) && !l.roles?.is_reviewer))
    .map((l) => ({ ...l, _cluster: resolveLecturerClusterClient(l) }))
    .sort((a, b) => Number(b._cluster === activeCluster) - Number(a._cluster === activeCluster) || a.name.localeCompare(b.name));

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${svgIcon("file-text")} Rekap Usulan Penelitian &amp; PkM Lintas Tahun</h2>
          <p class="card-subtitle">Pemantauan seluruh usulan siklus berjalan dan riwayat Penelitian/PkM LP2M lintas tahun, lengkap dengan status pendanaan &amp; deteksi masalah luaran/kelengkapan.</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-adm-export-proposals-xls">${svgIcon("download")} Ekspor Excel (.xls)</button>
      </div>

      <div class="grid-4" style="margin-bottom:16px;">
        <div class="kpi-card">
          <div class="kpi-label">Total Usulan</div>
          <div class="kpi-value">${escHtml(totalAll)}</div>
          <div class="kpi-sub">Siklus aktif: ${escHtml(wfSubs.length)} &bull; Arsip: ${escHtml(histSummary.length)}</div>
        </div>
        <div class="kpi-card green">
          <div class="kpi-label">Didanai</div>
          <div class="kpi-value">${escHtml(totalFunded)}</div>
          <div class="kpi-sub">Penelitian &amp; PkM disetujui</div>
        </div>
        <div class="kpi-card warn">
          <div class="kpi-label">Ditolak</div>
          <div class="kpi-value">${escHtml(totalRejected)}</div>
          <div class="kpi-sub">Tidak lolos administrasi / WR I</div>
        </div>
        <div class="kpi-card gold">
          <div class="kpi-label">Bermasalah</div>
          <div class="kpi-value">${escHtml(totalProblematic)}</div>
          <div class="kpi-sub">Revisi 7 hari / belum ada luaran</div>
        </div>
      </div>

      <div class="grid-4" style="margin-bottom:12px;">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-prop-year">Filter Tahun</label>
          <select class="form-select" id="adm-prop-year">
            <option value="all">Semua Tahun</option>
            ${years.map((y) => `<option value="${y}" ${String(hubState.yearFilter) === String(y) ? "selected" : ""}>${y}</option>`).join("")}
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-prop-domain">Bidang</label>
          <select class="form-select" id="adm-prop-domain">
            <option value="all" ${hubState.domainFilter === "all" ? "selected" : ""}>Semua Bidang</option>
            <option value="research" ${hubState.domainFilter === "research" ? "selected" : ""}>Penelitian</option>
            <option value="pkm" ${hubState.domainFilter === "pkm" ? "selected" : ""}>PkM</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-prop-status">Status</label>
          <select class="form-select" id="adm-prop-status">
            <option value="all" ${hubState.statusFilter === "all" ? "selected" : ""}>Semua Status</option>
            <option value="pending_desk" ${hubState.statusFilter === "pending_desk" ? "selected" : ""}>Menunggu Desk Eval</option>
            <option value="funded" ${hubState.statusFilter === "funded" ? "selected" : ""}>Didanai</option>
            <option value="rejected" ${hubState.statusFilter === "rejected" ? "selected" : ""}>Ditolak</option>
            <option value="problematic" ${hubState.statusFilter === "problematic" ? "selected" : ""}>Bermasalah</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-prop-search">Cari Judul / Ketua</label>
          <input type="search" class="form-control" id="adm-prop-search" value="${escHtml(hubState.search)}" placeholder="Ketik judul atau nama ketua..." />
        </div>
      </div>

      <div class="table-wrap" style="max-height:360px;overflow-y:auto;">
        <table class="mira-table">
          <thead>
            <tr>
              <th>Tahun &amp; Bidang</th>
              <th>Judul &amp; Ketua</th>
              <th>Skema</th>
              <th style="text-align:right;">Anggaran</th>
              <th>Status</th>
              <th>Catatan / Masalah</th>
            </tr>
          </thead>
          <tbody>
            ${
              filteredRecap.length === 0
                ? `<tr><td colspan="6"><div class="empty-state-box"><p>Tidak ada usulan yang cocok dengan filter saat ini.</p></div></td></tr>`
                : filteredRecap
                    .slice(0, 80)
                    .map(
                      (r) => `
                  <tr>
                    <td><b>${escHtml(r.year || "-")}</b><div style="font-size:12px;"><span class="badge ${r.domain === "pkm" ? "badge-gold" : "badge-blue"}">${r.domain === "pkm" ? "PkM" : "Penelitian"}</span></div></td>
                    <td><b>${escHtml(r.title)}</b><div style="font-size:12px;color:var(--text-muted);">Ketua: ${escHtml(r.leaderName)}</div></td>
                    <td>${escHtml(r.scheme)}</td>
                    <td style="text-align:right;"><b>${r.budget > 0 ? escHtml(formatIdr(r.budget)) : "-"}</b></td>
                    <td><span class="badge ${r.isFunded ? "badge-green" : r.isRejected ? "badge-red" : r.isPendingDesk ? "badge-gold" : "badge-blue"}">${escHtml(r.statusLabel)}</span></td>
                    <td>${r.isProblematic ? `<span class="badge badge-gold">${escHtml(r.problemNote)}</span>` : `<span style="color:var(--text-muted);font-size:12px;">Normal</span>`}</td>
                  </tr>`
                    )
                    .join("")
            }
          </tbody>
        </table>
      </div>
      ${
        filteredRecap.length > 80
          ? `<div style="margin-top:8px;font-size:12px;color:var(--text-muted);">Menampilkan 80 dari ${escHtml(filteredRecap.length)} usulan. Gunakan filter atau klik <b>Ekspor Excel (.xls)</b> untuk mengunduh seluruh baris.</div>`
          : ""
      }
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("scale")} Kotak Masuk Usulan Otomatis &amp; Cek Kelengkapan Admin LP2M (7 Hari)</h3>
          <p class="card-subtitle">Usulan yang dikirim dosen langsung masuk otomatis. Periksa kelengkapan berkas, status persetujuan anggota dosen, lalu kembalikan (7 hari), tolak, atau plot 2 Reviewer klaster untuk Blind Review.</p>
        </div>
        <span class="badge badge-blue">Usulan Siklus Aktif: ${escHtml(inboxList.length)}</span>
      </div>

      ${
        inboxList.length === 0
          ? `<div class="empty-state-box"><p>Belum ada usulan baru yang masuk dari dosen pada siklus berjalan saat ini.</p></div>`
          : `
        <div class="table-wrap" style="margin-bottom:14px;max-height:240px;overflow-y:auto;">
          <table class="mira-table">
            <thead>
              <tr>
                <th>Kode &amp; Skema</th>
                <th>Judul &amp; Ketua</th>
                <th>Persetujuan Anggota</th>
                <th>Status</th>
                <th>Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${inboxList
                .map((s) => {
                  const coList = Array.isArray(s.co_lecturers) ? s.co_lecturers : [];
                  const coApproved = coList.filter((m) => m.approval_status === "approved").length;
                  const isAct = activeSub && activeSub.submission_id === s.submission_id;
                  return `
                    <tr>
                      <td><b>${escHtml(s.blind_code || s.submission_id)}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(s.grant_call_code)}</div></td>
                      <td><b>${escHtml(s.title || "(Tanpa Judul)")}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(s.leader?.name || "-")} &bull; ${escHtml(formatIdr(s.total_rab_idr || 0))}</div></td>
                      <td>${coList.length > 0 ? `<span class="badge ${coApproved === coList.length ? "badge-green" : "badge-gold"}">${coApproved}/${coList.length} Setuju</span>` : `<span class="badge badge-slate">Mandiri</span>`}</td>
                      <td><span class="badge ${s.workflow_state === "blind_review" || s.workflow_state === "review_completed" ? "badge-blue" : s.workflow_state === "returned_for_revision" ? "badge-gold" : s.workflow_state === "rejected" ? "badge-red" : "badge-slate"}">${escHtml(formatAdminWfLabel(s.workflow_state))}</span></td>
                      <td>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                          ${
                            isAwaitingDeskEval(s)
                              ? `<button type="button" class="btn btn-sm ${isAct ? "btn-primary" : "btn-outline"}" data-adm-pick-sub="${escHtml(s.submission_id)}">${svgIcon("sliders")} Periksa &amp; Plot Reviewer</button>`
                              : `<span class="badge badge-green">Desk Eval Selesai</span>`
                          }
                          <button type="button" class="btn btn-outline btn-sm" data-adm-view-steps="${escHtml(s.submission_id)}">${svgIcon("eye")} Lihat Detail Langkah 1–4</button>
                        </div>
                      </td>
                    </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>

        ${
          activeSub && isAwaitingDeskEval(activeSub)
            ? (() => {
                const unapprovedCo = getUnapprovedCoLecturers(activeSub);
                const returnGate = canReturnProposalToDraft(activeSub);
                return `<div class="mira-dossier-box">
                 <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
                   <div>
                     <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                       <span class="badge badge-blue">${escHtml(activeSub.blind_code)}</span>
                       ${activeSub.scheme_code ? `<span class="badge badge-slate">${escHtml(activeSub.scheme_code)}</span>` : ""}
                       <span class="badge badge-slate">Klaster Usulan: ${escHtml(activeCluster)}</span>
                       <span class="badge badge-green">Identitas Pengusul Disamarkan Otomatis Saat Blind Review</span>
                     </div>
                     <h4 style="margin:0;color:var(--bima-navy);font-size:15px;">${escHtml(activeSub.title)}</h4>
                     <div style="font-size:12.5px;color:var(--text-secondary);">Ketua: <b>${escHtml(activeSub.leader?.name || "-")}</b> &bull; Skema: <b>${escHtml(activeSub.scheme_name || activeSub.grant_call_code)}</b> &bull; Total RAB: <b>${escHtml(formatIdr(activeSub.total_rab_idr || 0))}</b></div>
                   </div>
                   <div style="display:flex;gap:6px;flex-wrap:wrap;">
                     <button type="button" class="btn btn-outline btn-sm" data-adm-view-steps="${escHtml(activeSub.submission_id)}">${svgIcon("eye")} Lihat Detail Langkah 1–4</button>
                     ${safePdfHref(activeSub.proposal_pdf_url) ? renderPdfOpenActionHtml(activeSub.proposal_pdf_url, activeSub.proposal_pdf_name || "Proposal PDF", "btn-outline btn-sm") : `<span class="badge badge-red">Proposal PDF Kosong</span>`}
                     ${safePdfHref(activeSub.commitment_pdf_url) ? renderPdfOpenActionHtml(activeSub.commitment_pdf_url, activeSub.commitment_pdf_name || "Surat Pernyataan", "btn-outline btn-sm") : `<span class="badge badge-red">Surat Pernyataan Kosong</span>`}
                     ${activeSub.requires_ethical_clearance && safePdfHref(activeSub.ethical_clearance_pdf_url) ? renderPdfOpenActionHtml(activeSub.ethical_clearance_pdf_url, activeSub.ethical_clearance_pdf_name || "Ethical Clearance", "btn-outline btn-sm") : ""}
                   </div>
                 </div>

                 <div style="margin-bottom:10px;padding:8px 10px;border-radius:var(--radius-sm);background:var(--bg-surface);border:1px solid var(--border-subtle);font-size:12.5px;">
                   <b>Status Persetujuan Anggota Dosen:</b>
                   ${
                     (activeSub.co_lecturers || []).length === 0
                       ? "Pengusul Mandiri (tidak ada anggota dosen)."
                       : (activeSub.co_lecturers || [])
                           .map(
                             (m) =>
                               `<span class="badge ${m.approval_status === "approved" ? "badge-green" : m.approval_status === "rejected" ? "badge-red" : "badge-gold"}" style="margin-left:6px;">${escHtml(m.name || m.key)}: ${m.approval_status === "approved" ? "Disetujui" : m.approval_status === "rejected" ? "Ditolak" : "Menunggu"}</span>`
                           )
                           .join("")
                   }
                 </div>

                 ${
                   unapprovedCo.length > 0
                     ? `<div class="alert alert-warn" id="adm-desk-member-gate-alert" role="alert" style="margin-bottom:10px;">
                          ${svgIcon("lock")} <b>Menunggu Persetujuan Anggota (${unapprovedCo.length}/${(activeSub.co_lecturers || []).length} belum menyetujui):</b>
                          Seluruh dosen anggota (${escHtml(unapprovedCo.map((m) => m.name || m.key).join(", "))}) wajib berstatus <b>Disetujui</b> sebelum Admin dapat meloloskan usulan ke Blind Review.
                        </div>`
                     : ""
                 }

                 ${
                   !returnGate.ok
                     ? `<div class="alert alert-info" id="adm-desk-review-locked-alert" role="status" style="margin-bottom:10px;">
                          ${svgIcon("lock")} <b>Kunci Proses Review:</b> ${escHtml(returnGate.reason)} Tombol pengembalian ke draft dinonaktifkan.
                        </div>`
                     : ""
                 }

                 <div class="grid-2" style="margin-bottom:10px;">
                   <label for="adm-chk-prop" style="display:flex;align-items:center;gap:8px;font-size:12.5px;"><input type="checkbox" id="adm-chk-prop" ${deskChecklist.proposal_file_valid ? "checked" : ""} /> Berkas Proposal PDF Valid</label>
                   <label for="adm-chk-stmt" style="display:flex;align-items:center;gap:8px;font-size:12.5px;"><input type="checkbox" id="adm-chk-stmt" ${deskChecklist.commitment_file_valid ? "checked" : ""} /> Surat Pernyataan Ketua Valid</label>
                   <label for="adm-chk-stu" style="display:flex;align-items:center;gap:8px;font-size:12.5px;"><input type="checkbox" id="adm-chk-stu" ${deskChecklist.student_requirement_met ? "checked" : ""} /> Keterlibatan Mahasiswa Terpenuhi</label>
                   ${
                     activeSub.requires_ethical_clearance
                       ? `<label for="adm-chk-ethical" style="display:flex;align-items:center;gap:8px;font-size:12.5px;"><input type="checkbox" id="adm-chk-ethical" ${deskChecklist.ethical_clearance_valid ? "checked" : ""} /> Ethical Clearance Valid</label>`
                       : `<div style="font-size:12px;color:var(--text-secondary);">Ethical Clearance: <b>N/A (Otomatis — Tidak Diperlukan)</b></div>`
                   }
                 </div>

                 <div class="grid-3" style="margin-bottom:10px;">
                   <div class="form-group" style="margin-bottom:0;">
                     <label class="form-label" for="adm-plot-r1">Reviewer 1 (Prioritas ${escHtml(activeCluster)})</label>
                     <select class="form-select" id="adm-plot-r1">
                       <option value="">-- Pilih Reviewer 1 --</option>
                       ${reviewerPool.map((r) => `<option value="${escHtml(r.key)}" ${deskChecklist.r1_key === r.key ? "selected" : ""}>${escHtml(r.name)} [${escHtml(r._cluster)}] ${r._cluster === activeCluster ? "(Sesuai Rumpun)" : "(Lintas Klaster)"}</option>`).join("")}
                     </select>
                   </div>
                   <div class="form-group" style="margin-bottom:0;">
                     <label class="form-label" for="adm-plot-r2">Reviewer 2 (Prioritas ${escHtml(activeCluster)})</label>
                     <select class="form-select" id="adm-plot-r2">
                       <option value="">-- Pilih Reviewer 2 --</option>
                       ${reviewerPool.map((r) => `<option value="${escHtml(r.key)}" ${deskChecklist.r2_key === r.key ? "selected" : ""}>${escHtml(r.name)} [${escHtml(r._cluster)}] ${r._cluster === activeCluster ? "(Sesuai Rumpun)" : "(Lintas Klaster)"}</option>`).join("")}
                     </select>
                   </div>
                   <div class="form-group" style="margin-bottom:0;">
                     <label class="form-label" for="adm-plot-r3">Reviewer 3 (Opsional Selisih Lebar)</label>
                     <select class="form-select" id="adm-plot-r3">
                       <option value="">-- Opsional R3 --</option>
                       ${reviewerPool.map((r) => `<option value="${escHtml(r.key)}" ${deskChecklist.r3_key === r.key ? "selected" : ""}>${escHtml(r.name)} [${escHtml(r._cluster)}]</option>`).join("")}
                     </select>
                   </div>
                 </div>

                 <div class="form-group" style="margin-bottom:10px;">
                   <label class="form-label" for="adm-desk-notes">Catatan Kelengkapan / Kekurangan (Wajib untuk Kembalikan ke Draft / Tolak)</label>
                   <textarea class="form-textarea" id="adm-desk-notes" rows="2" placeholder="Rincian kekurangan berkas atau catatan verifikator LP2M...">${escHtml(deskChecklist.notes || "")}</textarea>
                 </div>

                 ${
                   state.adminDeskError
                     ? `<div class="alert alert-danger" id="adm-desk-error-box" style="margin-bottom:10px;">${escHtml(state.adminDeskError)}</div>`
                     : ""
                 }

                 <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
                   <button type="button" class="btn btn-danger btn-sm" id="btn-adm-reject-overdue">${svgIcon("x")} Tolak (Tenggat 7 Hari Terlewat)</button>
                   <button type="button" class="btn btn-danger btn-sm" id="btn-adm-reject-admin">${svgIcon("x")} Tolak Administrasi</button>
                   <button type="button" class="btn btn-outline btn-sm" id="btn-adm-return-draft" ${returnGate.ok ? "" : `disabled title="${escHtml(returnGate.reason)}"`}>${svgIcon("refresh")} Kembalikan ke Draft</button>
                   <button type="button" class="btn btn-gold btn-sm" id="btn-adm-return-7d" ${returnGate.ok ? "" : `disabled title="${escHtml(returnGate.reason)}"`}>${svgIcon("refresh")} Kembalikan ke Draft (7 Hari)</button>
                   <button type="button" class="btn btn-primary btn-sm" id="btn-adm-pass-blind" ${unapprovedCo.length > 0 ? `disabled title="Menunggu ${unapprovedCo.length} anggota menyetujui"` : ""}>${svgIcon("send")} Lolos &amp; Teruskan ke Reviewer (Blind)</button>
                 </div>
               </div>`;
              })()
            : inboxList.some(isAwaitingDeskEval)
              ? `<div class="empty-state-box" id="adm-desk-empty-box"><p>Belum ada usulan dipilih (kondisi reset bersih). Pilih usulan dari daftar Kotak Masuk di atas untuk memeriksa berkas atau memplot Reviewer.</p></div>`
              : ""
        }
      `
      }
    </div>

    ${
      detailStepsSub
        ? (() => {
            const ds = detailStepsSub;
            const dScheme = getSchemeByCode(catalog, ds.domain || "research", ds.scheme_code);
            const rabList = Array.isArray(ds.rab_items) ? ds.rab_items : [];
            const rabSum = rabList.reduce((a, b) => a + Number(b.subtotal_idr ?? Number(b.volume || 1) * Number(b.unit_price_idr || 0)), 0) || Number(ds.total_rab_idr || 0);
            const plafon = Number(ds.scheme_max_budget_idr || dScheme?.max_budget_idr || ds.max_budget_idr || 2000000);
            return `
          <div class="mira-modal-backdrop" id="adm-steps-modal-backdrop">
            <div class="mira-modal" style="max-width:860px;" role="dialog" aria-modal="true" aria-labelledby="adm-steps-modal-title">
              <div class="mira-modal-header">
                <h3 class="mira-modal-title" id="adm-steps-modal-title">Detail Lengkap Isian Langkah 1–4 Pengusul (${escHtml(ds.blind_code || ds.submission_id)})</h3>
                <button type="button" class="mira-modal-close" id="btn-adm-steps-close" aria-label="Tutup dialog">${svgIcon("x")}</button>
              </div>
              <div class="mira-modal-body" style="max-height:74vh;overflow-y:auto;">
                <div class="mira-dossier-box" style="margin-bottom:10px;">
                  <div class="mira-section-heading">Langkah 1 &bull; Identitas, Skema, Roadmap &amp; Mitra</div>
                  <div><b>Judul:</b> ${escHtml(ds.title || "-")}</div>
                  <div style="font-size:12.5px;margin-top:4px;"><b>Domain &amp; Skema:</b> ${ds.domain === "pkm" ? "PkM" : "Penelitian"} &bull; ${escHtml(ds.scheme_name || dScheme?.label || ds.grant_call_code || "-")} (Plafon ${escHtml(formatIdr(plafon))})</div>
                  ${ds.faculty || ds.prodi ? `<div style="font-size:12.5px;margin-top:4px;"><b>Fakultas &amp; Prodi:</b> ${escHtml(ds.faculty || "-")} &bull; ${escHtml(ds.prodi || "-")}</div>` : ""}
                  <div style="font-size:12.5px;margin-top:4px;"><b>Abstrak:</b> ${escHtml(ds.abstract_text || "-")}</div>
                  <div style="font-size:12.5px;margin-top:4px;"><b>Taksonomi &amp; TKT &amp; SDG:</b> ${escHtml(ds.science_taxonomy_label || (ds.rumpun_ilmu && ds.pohon_ilmu && ds.cabang_ilmu ? `${ds.rumpun_ilmu} -> ${ds.pohon_ilmu} -> ${ds.cabang_ilmu}` : "") || ds.science_taxonomy_id || "-")} &bull; TKT ${escHtml(ds.tkt_level ?? "-")} &bull; ${escHtml(ds.sdg_primary || "-")}</div>
                  <div style="font-size:12.5px;margin-top:4px;"><b>Roadmap Institut (Wajib):</b> ${escHtml(ds.institutional_roadmap || "-")}</div>
                  <div style="font-size:12.5px;margin-top:4px;"><b>Kelompok / RG (Opsional):</b> ${escHtml(ds.group_name || "-")} &bull; <b>Roadmap Kelompok:</b> ${escHtml(ds.group_roadmap || "-")}</div>
                  <div style="font-size:12.5px;margin-top:4px;">
                    <b>Mitra Sasaran:</b> ${escHtml(ds.partner_name || "Tanpa Mitra")}
                    ${ds.partner_level ? ` &bull; ${escHtml(ds.partner_level)}` : ""}${ds.partner_type ? ` (${escHtml(ds.partner_type)})` : ""}
                    ${ds.partner_mode === "custom" ? `<span class="badge badge-gold">Mitra Baru</span>` : ""}
                    ${safeHref(ds.partner_statement_url) ? ` &bull; <a href="${escHtml(safeHref(ds.partner_statement_url))}" target="_blank" rel="noopener noreferrer">Buka Surat Pernyataan Mitra</a>` : ""}
                  </div>
                </div>
                <div class="mira-dossier-box" style="margin-bottom:10px;">
                  <div class="mira-section-heading">Langkah 2 &bull; Tim Dosen &amp; Mahasiswa</div>
                  <div style="font-size:12.5px;"><b>Ketua Pengusul:</b> ${escHtml(ds.leader?.name || "-")} (${escHtml(ds.leader?.prodi || "-")})</div>
                  <div style="font-size:12.5px;margin-top:4px;"><b>Anggota Dosen:</b> ${(ds.co_lecturers || []).length ? ds.co_lecturers.map((m) => `${escHtml(m.name || m.key)} [${escHtml(m.approval_status || "pending")}]`).join(", ") : "Tidak ada anggota dosen"}</div>
                  <div style="font-size:12.5px;margin-top:4px;"><b>Mahasiswa (${(ds.students || []).length}):</b> ${(ds.students || []).map((st) => `${escHtml(st.nim || "-")} - ${escHtml(st.name || "-")} (${escHtml(st.prodi || "-")})`).join("; ") || "-"}</div>
                </div>
                <div class="mira-dossier-box" style="margin-bottom:10px;">
                  <div class="mira-section-heading">Langkah 3 &bull; Rencana Anggaran Biaya (RAB)</div>
                  ${
                    rabList.length > 0
                      ? `<div class="table-wrap"><table class="mira-table"><thead><tr><th>Kategori</th><th>Uraian Item</th><th>Volume</th><th style="text-align:right;">Subtotal</th></tr></thead><tbody>
                          ${rabList.map((it) => `<tr><td>${escHtml(it.category || "-")}</td><td>${escHtml(it.item_name || "-")}</td><td>${escHtml(it.volume ?? 1)} ${escHtml(it.unit || "paket")}</td><td class="num-col">${escHtml(formatIdr(it.subtotal_idr ?? Number(it.volume || 1) * Number(it.unit_price_idr || 0)))}</td></tr>`).join("")}
                        </tbody></table></div>`
                      : `<div style="font-size:12.5px;color:var(--text-muted);">Tidak ada rincian item RAB.</div>`
                  }
                  <div style="font-size:12.5px;margin-top:6px;"><b>Total Usulan RAB:</b> ${escHtml(formatIdr(rabSum))} / Plafon Skema: ${escHtml(formatIdr(plafon))}</div>
                </div>
                <div class="mira-dossier-box" style="margin-bottom:0;">
                  <div class="mira-section-heading">Langkah 4 &bull; Target Luaran, LYRA &amp; Dokumen</div>
                  <div style="font-size:12.5px;"><b>Target Luaran:</b> ${escHtml(ds.target_output_type || ds.scheme_target_output || "-")}</div>
                  <div style="font-size:12.5px;margin-top:4px;"><b>Jurnal Target LYRA:</b> ${escHtml(ds.target_journal_title || "-")} (${escHtml(ds.target_journal_issn || "-")}) &bull; ${escHtml(ds.target_journal_lyra_status || "-")}</div>
                  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
                    ${safePdfHref(ds.proposal_pdf_url) ? renderPdfOpenActionHtml(ds.proposal_pdf_url, ds.proposal_pdf_name || "PDF Proposal", "btn-outline btn-sm") : ""}
                    ${safePdfHref(ds.commitment_pdf_url) ? renderPdfOpenActionHtml(ds.commitment_pdf_url, ds.commitment_pdf_name || "Surat Pernyataan Ketua", "btn-outline btn-sm") : ""}
                    ${ds.requires_ethical_clearance && safePdfHref(ds.ethical_clearance_pdf_url) ? renderPdfOpenActionHtml(ds.ethical_clearance_pdf_url, ds.ethical_clearance_pdf_name || "Ethical Clearance", "btn-outline btn-sm") : ""}
                    ${safePdfHref(ds.partner_statement_url) ? renderPdfOpenActionHtml(ds.partner_statement_url, ds.partner_statement_name || "Surat Pernyataan Mitra", "btn-outline btn-sm") : ""}
                  </div>
                </div>
              </div>
              <div class="mira-modal-footer">
                <button type="button" class="btn btn-primary btn-sm" id="btn-adm-steps-ok">Tutup</button>
              </div>
            </div>
          </div>`;
          })()
        : ""
    }
  `;

  const rerender = () => renderAdminProposalsHub(container, ctx);
  bindPdfOpenHandlers(container);

  container.querySelector("#adm-prop-year")?.addEventListener("change", (e) => {
    hubState.yearFilter = e.target.value;
    rerender();
  });
  container.querySelector("#adm-prop-domain")?.addEventListener("change", (e) => {
    hubState.domainFilter = e.target.value;
    rerender();
  });
  container.querySelector("#adm-prop-status")?.addEventListener("change", (e) => {
    hubState.statusFilter = e.target.value;
    rerender();
  });
  container.querySelector("#adm-prop-search")?.addEventListener("input", (e) => {
    hubState.search = e.target.value;
    rerender();
    const inp = container.querySelector("#adm-prop-search");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });

  container.querySelector("#btn-adm-export-proposals-xls")?.addEventListener("click", () => {
    downloadExcelXmlTable({
      filename: `Rekap_Usulan_Penelitian_PkM_MIRA_${new Date().toISOString().slice(0, 10)}.xls`,
      sheetName: "Rekap_Usulan",
      headers: ["ID", "Tahun", "Bidang", "Judul", "Ketua", "Skema", "Anggaran (Rp)", "Status", "Catatan Masalah"],
      rows: filteredRecap.map((r) => [
        r.id,
        String(r.year || "-"),
        r.domain === "pkm" ? "PkM" : "Penelitian",
        r.title,
        r.leaderName,
        r.scheme,
        String(Math.round(r.budget || 0)),
        r.statusLabel,
        r.problemNote || "-",
      ]),
    });
    onToast(`Rekap Usulan (${filteredRecap.length} baris) berhasil diekspor ke Excel (.xls).`);
  });

  container.querySelectorAll("[data-adm-pick-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      hubState.selectedSubId = btn.getAttribute("data-adm-pick-sub") || "";
      hubState.clearedAfterDecision = false;
      state.adminDeskSubId = "";
      state.adminDeskError = "";
      rerender();
    });
  });

  container.querySelectorAll("[data-adm-view-steps]").forEach((btn) => {
    btn.addEventListener("click", () => {
      hubState.detailSubId = btn.getAttribute("data-adm-view-steps") || "";
      rerender();
    });
  });
  const closeStepsModal = () => {
    hubState.detailSubId = "";
    rerender();
  };
  container.querySelector("#btn-adm-steps-close")?.addEventListener("click", closeStepsModal);
  container.querySelector("#btn-adm-steps-ok")?.addEventListener("click", closeStepsModal);
  container.querySelector("#adm-steps-modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target?.id === "adm-steps-modal-backdrop") closeStepsModal();
  });

  state.adminDeskChecklist = deskChecklist;
  const syncChk = (id, key) => {
    container.querySelector(`#${id}`)?.addEventListener("change", (e) => {
      state.adminDeskChecklist[key] = Boolean(e.target.checked);
    });
  };
  syncChk("adm-chk-prop", "proposal_file_valid");
  syncChk("adm-chk-stmt", "commitment_file_valid");
  syncChk("adm-chk-stu", "student_requirement_met");
  syncChk("adm-chk-ethical", "ethical_clearance_valid");
  container.querySelector("#adm-desk-notes")?.addEventListener("input", (e) => {
    state.adminDeskChecklist.notes = e.target.value;
  });
  container.querySelector("#adm-plot-r1")?.addEventListener("change", (e) => {
    state.adminDeskChecklist.r1_key = e.target.value;
    state.adminDeskError = "";
  });
  container.querySelector("#adm-plot-r2")?.addEventListener("change", (e) => {
    state.adminDeskChecklist.r2_key = e.target.value;
    state.adminDeskError = "";
  });
  container.querySelector("#adm-plot-r3")?.addEventListener("change", (e) => {
    state.adminDeskChecklist.r3_key = e.target.value;
    state.adminDeskError = "";
  });

  const handleDeskDecision = async (decision, defaultNote = "") => {
    if (!activeSub) return;
    const deGate = canEvaluateDeskEval(activeSub);
    if (!deGate.ok) {
      const lockedMsg = deGate.reason || `Usulan ${activeSub.blind_code || activeSub.submission_id} sudah melewati Desk Eval (status: ${activeSub.workflow_state}) dan tidak dapat dievaluasi ulang.`;
      state.adminDeskError = lockedMsg;
      onToast(lockedMsg, true);
      rerender();
      return;
    }
    if (!authAdapter?.isAdmin()) {
      onToast(getAdminBlockedMessage(), true);
      return;
    }
    try {
      state.adminDeskError = "";
      const noteVal = String(state.adminDeskChecklist.notes || defaultNote).trim();
      if (decision === "returned_for_revision" || decision === "draft") {
        const returnGate = canReturnProposalToDraft(activeSub);
        if (!returnGate.ok) {
          throw new Error(returnGate.reason);
        }
        if (!noteVal) {
          throw new Error("Catatan/alasan pengembalian ke draft wajib diisi.");
        }
      }
      if (decision === "draft") {
        const updatedDraft = returnProposalToDraft(activeSub.submission_id, noteVal, "admin_lp2m", catalog);
        const srvRes = await syncWorkflowToLocalServer("/api/local/return-to-draft", {
          submission_id: activeSub.submission_id,
          reason: noteVal,
          actor_role: "admin_lp2m",
        });
        if (srvRes?.status && srvRes.status >= 400) {
          throw new Error(srvRes.error || "Server menolak pengembalian ke draft.");
        }
        onToast(`Usulan ${updatedDraft.blind_code} dikembalikan ke Draft untuk diperbaiki oleh Pengusul.`);
        hubState.selectedSubId = "";
        hubState.clearedAfterDecision = true;
        state.adminDeskSubId = "";
        state.adminDeskError = "";
        rerender();
        return;
      }

      const r1Key = String(state.adminDeskChecklist.r1_key || "").trim();
      const r2Key = String(state.adminDeskChecklist.r2_key || "").trim();
      const r3Key = String(state.adminDeskChecklist.r3_key || "").trim();
      const plotted = [r1Key, r2Key, r3Key].filter(Boolean);
      const teamKeys = new Set(
        [activeSub.leader?.key, ...(activeSub.co_lecturers || []).map((m) => m?.key)]
          .map((k) => String(k || "").trim())
          .filter(Boolean)
      );
      const coiKey = plotted.find((k) => teamKeys.has(k));
      if (coiKey) {
        throw new Error(`Conflict of Interest (COI): dosen ${coiKey} termasuk tim pengusul dan dilarang menjadi Reviewer.`);
      }
      if (decision === "passed") {
        const unapprovedCo = getUnapprovedCoLecturers(activeSub);
        if (unapprovedCo.length > 0) {
          const totalCo = (activeSub.co_lecturers || []).length;
          const names = unapprovedCo.map((m) => m.name || m.key).filter(Boolean).join(", ");
          throw new Error(
            `Persetujuan Dosen Anggota belum lengkap (${unapprovedCo.length}/${totalCo} belum menyetujui: ${names}). Seluruh anggota wajib menyetujui sebelum lolos Desk Evaluation.`
          );
        }
        if (!r1Key || !r2Key) {
          throw new Error("Wajib memilih 2 Reviewer berbeda (Reviewer 1 dan Reviewer 2) sebelum meloloskan ke Blind Review.");
        }
        if (r1Key === r2Key || (r3Key && (r3Key === r1Key || r3Key === r2Key))) {
          throw new Error("Reviewer 1, Reviewer 2, dan Reviewer 3 harus dosen berbeda (R1 ≠ R2).");
        }
      }
      const decPayload = buildDeskEvalAdminDecision({
        rawProposal: activeSub,
        decision,
        checklist: state.adminDeskChecklist,
        notes: noteVal,
        plotReviewers: plotted,
        catalog,
      });

      const updatedSub = applyDeskEvalToSubmission(
        activeSub.submission_id,
        {
          decision,
          checklist: decPayload.checklist,
          notes: noteVal,
          revision_due_at: decPayload.revision_due_at,
          assigned_reviewers: plotted,
        },
        catalog
      );

      await syncWorkflowToLocalServer("/api/local/save-desk-eval", { ...decPayload, actor_role: "admin_lp2m" });
      if (decision === "passed") {
        const blindPkg = convertProposalSubmissionToBlindPackage(updatedSub, {
          blindCode: updatedSub.blind_code,
          stage: "proposal",
          catalog,
        });
        await syncWorkflowToLocalServer("/api/local/save-blind-package", {
          ...blindPkg,
          assigned_reviewers: plotted,
        });
      }

      onToast(
        decision === "passed"
          ? `Usulan ${updatedSub.blind_code} lolos Desk Eval & langsung diteruskan ke antrean Reviewer.`
          : decPayload.status_label
      );
      hubState.selectedSubId = "";
      hubState.clearedAfterDecision = true;
      state.adminDeskSubId = "";
      state.adminDeskError = "";
      rerender();
    } catch (err) {
      state.adminDeskError = err.message || "Gagal memproses Desk Evaluation.";
      onToast(state.adminDeskError, true);
      rerender();
    }
  };

  container.querySelector("#btn-adm-return-draft")?.addEventListener("click", () => handleDeskDecision("draft"));
  container.querySelector("#btn-adm-return-7d")?.addEventListener("click", () => handleDeskDecision("returned_for_revision"));
  container.querySelector("#btn-adm-reject-admin")?.addEventListener("click", () => handleDeskDecision("rejected"));
  container.querySelector("#btn-adm-reject-overdue")?.addEventListener("click", () =>
    handleDeskDecision("rejected", "Ditolak karena tenggat waktu perbaikan administrasi (7 hari) terlewat.")
  );
  container.querySelector("#btn-adm-pass-blind")?.addEventListener("click", () => handleDeskDecision("passed"));
}

export function renderAdminExecutionMatrix(container, ctx) {
  const { authAdapter, catalog, state, onToast } = ctx;
  if (!authAdapter?.isAdmin()) {
    container.innerHTML = renderAdminBlockedCardHtml();
    return;
  }

  const wfSubs = loadWorkflowSubmissions(catalog);
  const histSummary = Array.isArray(catalog?.internal_projects_summary) ? catalog.internal_projects_summary : [];
  const outputLinkRecords = loadOutputLinkSubmissions(catalog);

  const matrixState = (state.adminExecMatrix = state.adminExecMatrix || {
    activeTab: "all",
    yearFilter: "all",
    domainFilter: "all",
    statusFilter: "all",
    search: "",
    arrearsSource: "all",
    arrearsYear: "all",
    arrearsSearch: "",
  });
  if (!matrixState.activeTab) matrixState.activeTab = "all";
  if (!matrixState.arrearsSource) matrixState.arrearsSource = "all";
  if (!matrixState.arrearsYear) matrixState.arrearsYear = "all";
  if (matrixState.arrearsSearch === undefined) matrixState.arrearsSearch = "";

  const rows = [];
  for (const s of wfSubs) {
    const wf = String(s.workflow_state || "").toLowerCase();
    if (!ADMIN_FUNDED_STATES.has(wf)) continue;
    const t1Done = String(s.t1_status || "").toLowerCase() === "disbursed";
    const t2Done = String(s.t2_status || "").toLowerCase() === "disbursed";
    const hasLogbook = Boolean(String(s.logbook_url || "").trim());
    const hasProgress = Boolean(String(s.progress_report_url || "").trim());
    const hasMonev = Boolean(String(s.monev_material_url || "").trim());
    const hasSemhas = Boolean(String(s.semhas_material_url || "").trim());
    const hasFinal = Boolean(String(s.final_report_url || "").trim());
    const hasMonevStage = hasProgress || hasMonev;
    const hasSemhasStage = hasFinal || hasSemhas;
    const outSt = resolveProjectOutputStatus(s, { isWorkflow: true, outputLinkRecords });
    const hasOutput = wf === "output_verified" || wf === "disbursed_t2" || wf === "closed" || outSt.status === "verified";
    const isComplete = t1Done && hasLogbook && hasMonevStage && hasSemhasStage && hasOutput && t2Done;

    const reviewsList = Array.isArray(s.reviews) ? s.reviews : [];
    const monevRevs = reviewsList.filter((rv) => String(rv?.stage || "").toLowerCase() === "monev");
    const semhasRevs = reviewsList.filter((rv) => String(rv?.stage || "").toLowerCase() === "semhas");
    const monevRevDone = Number(s.monev_reviews_count ?? monevRevs.length);
    const semhasRevDone = Number(s.semhas_reviews_count ?? semhasRevs.length);
    const monevTarget = Math.max(1, monevRevDone);
    const semhasTarget = Math.max(1, semhasRevDone);

    rows.push({
      submission_id: s.submission_id,
      rawSub: s,
      wfState: wf,
      source: "workflow",
      year: Number(s.implementation_year || s.proposal_year || 2026),
      domain: s.domain === "pkm" ? "pkm" : "research",
      title: s.title || "(Tanpa Judul)",
      leaderName: s.leader?.name || "-",
      skContract: [s.sk_number, s.contract_number].filter(Boolean).join(" / ") || "-",
      t1Done,
      t1Proof: s.t1_proof_url || "",
      logbookUrl: s.logbook_url || "",
      progressUrl: s.progress_report_url || "",
      monevUrl: s.monev_material_url || "",
      semhasUrl: s.semhas_material_url || "",
      finalUrl: s.final_report_url || "",
      spjUrl: s.spj_url || "",
      monevRevDone,
      monevTarget,
      monevAvgScore: s.monev_avg_score ?? null,
      semhasRevDone,
      semhasTarget,
      semhasAvgScore: s.semhas_avg_score ?? null,
      t2Done,
      t2Proof: s.t2_proof_url || "",
      submittedOutputs: outSt.links,
      outputLabel: hasOutput ? "Terverifikasi" : outSt.status === "pending_verification" ? `Menunggu Verifikasi (${outSt.pendingCount})` : "Menunggu",
      hasOutput,
      isComplete,
      statusLabel: isComplete ? "Lengkap" : formatAdminWfLabel(wf),
    });
  }

  for (const h of histSummary) {
    const wf = String(h.workflow_state || "").toLowerCase();
    if (wf === "rejected" || String(h.decision_status || "").toLowerCase() === "rejected") continue;
    const outCnt = Number(h.linked_publications_count || 0);
    const isComplete = Boolean(h.has_reportings && outCnt > 0);
    rows.push({
      submission_id: "",
      wfState: wf || "legacy_imported",
      source: "historical",
      year: Number(h.implementation_year || h.proposal_year || 0),
      domain: h.domain === "pkm" ? "pkm" : "research",
      title: h.title || "(Tanpa Judul)",
      leaderName: h.leader_name || "-",
      skContract: h.contract_number || "-",
      t1Done: Boolean(h.t1_disbursed),
      t1Proof: h.t1_disbursed ? "Arsip Keuangan" : "",
      logbookUrl: h.has_proposal_docs ? "Tercatat" : "",
      progressUrl: h.has_reportings ? "Tercatat" : "",
      monevUrl: h.has_monitorings ? "Tercatat" : "",
      semhasUrl: h.has_reportings ? "Tercatat" : "",
      finalUrl: h.has_reportings ? "Tercatat" : "",
      spjUrl: h.has_reportings ? "Tercatat" : "",
      monevRevDone: h.has_monitorings ? 1 : 0,
      monevTarget: 1,
      monevAvgScore: null,
      semhasRevDone: h.has_reportings ? 1 : 0,
      semhasTarget: 1,
      semhasAvgScore: null,
      t2Done: Boolean(h.t2_disbursed),
      t2Proof: h.t2_disbursed ? "Arsip Keuangan" : "",
      outputLabel: outCnt > 0 ? `Tertaut (${outCnt})` : "Belum",
      hasOutput: outCnt > 0,
      isComplete,
      statusLabel: isComplete ? "Lengkap" : "Belum Lengkap",
    });
  }

  rows.sort((a, b) => {
    const srcDiff = (b.source === "workflow" ? 1 : 0) - (a.source === "workflow" ? 1 : 0);
    if (srcDiff !== 0) return srcDiff;
    return Number(b.year || 0) - Number(a.year || 0);
  });
  const years = Array.from(new Set(rows.map((r) => r.year).filter((y) => y > 0))).sort((a, b) => b - a);
  const filtered = rows.filter((r) => {
    if (matrixState.yearFilter !== "all" && String(r.year) !== String(matrixState.yearFilter)) return false;
    if (matrixState.domainFilter !== "all" && r.domain !== matrixState.domainFilter) return false;
    if (matrixState.statusFilter === "complete" && !r.isComplete) return false;
    if (matrixState.statusFilter === "incomplete" && r.isComplete) return false;
    if (matrixState.search.trim()) {
      const q = matrixState.search.trim().toLowerCase();
      if (!`${r.title} ${r.leaderName} ${r.skContract}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const completeCnt = rows.filter((r) => r.isComplete).length;
  const incompleteCnt = rows.length - completeCnt;

  const arrearsInfo = buildAdminOutputArrearsRows(catalog, wfSubs, outputLinkRecords);
  const arrearsRows = arrearsInfo.rows;
  const arrearsYears = Array.from(new Set(arrearsRows.map((r) => r.year).filter((y) => y > 0))).sort((a, b) => b - a);
  const filteredArrears = arrearsRows.filter((r) => {
    if (matrixState.arrearsSource !== "all" && r.source !== matrixState.arrearsSource) return false;
    if (matrixState.arrearsYear !== "all" && String(r.year) !== String(matrixState.arrearsYear)) return false;
    if (String(matrixState.arrearsSearch || "").trim()) {
      const q = String(matrixState.arrearsSearch).trim().toLowerCase();
      if (!`${r.title} ${r.leaderName} ${r.leaderProdi} ${r.leaderFakultas} ${r.scheme}`.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });
  const showMatrix = matrixState.activeTab === "all" || matrixState.activeTab === "matrix";
  const showArrears = matrixState.activeTab === "all" || matrixState.activeTab === "arrears";

  container.innerHTML = `
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
      <button type="button" class="btn btn-sm ${matrixState.activeTab === "all" ? "btn-primary" : "btn-outline"}" data-adm-exec-tab="all">Semua Panel (${rows.length})</button>
      <button type="button" class="btn btn-sm ${matrixState.activeTab === "matrix" ? "btn-primary" : "btn-outline"}" data-adm-exec-tab="matrix">Matriks Progres Pelaksanaan (${rows.length})</button>
      <button type="button" class="btn btn-sm ${matrixState.activeTab === "arrears" ? "btn-primary" : "btn-outline"}" data-adm-exec-tab="arrears">Monitoring Tunggakan Luaran (${arrearsRows.length})</button>
    </div>

    ${
      showMatrix
        ? `<div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${svgIcon("clipboard")} Matriks Progres Pelaksanaan, Monev &amp; Laporan Hibah</h2>
          <p class="card-subtitle">Pantau kelengkapan kontrak, Termin 1 (70%), Logbook, Laporan Kemajuan, Monev, Semhas, Laporan Akhir &amp; SPJ, Termin 2 (30%), serta luaran wajib di seluruh kegiatan didanai.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-adm-exec-goto-reviewers">${svgIcon("users")} Kelola &amp; Ganti Reviewer per Proses</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-adm-export-exec-xls">${svgIcon("download")} Ekspor Matriks Progres ke Excel (.xls)</button>
        </div>
      </div>

      <div class="grid-3" style="margin-bottom:16px;">
        <div class="kpi-card">
          <div class="kpi-label">Total Hibah Didanai</div>
          <div class="kpi-value">${escHtml(rows.length)}</div>
          <div class="kpi-sub">Penelitian &amp; PkM Internal</div>
        </div>
        <div class="kpi-card green">
          <div class="kpi-label">Progres &amp; Luaran Lengkap</div>
          <div class="kpi-value">${escHtml(completeCnt)}</div>
          <div class="kpi-sub">Laporan &amp; luaran terpenuhi</div>
        </div>
        <div class="kpi-card warn">
          <div class="kpi-label">Belum Lengkap / Berjalan</div>
          <div class="kpi-value">${escHtml(incompleteCnt)}</div>
          <div class="kpi-sub">Perlu tindak lanjut berkas/luaran</div>
        </div>
      </div>

      <div class="grid-4" style="margin-bottom:14px;">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-exec-year">Filter Tahun</label>
          <select class="form-select" id="adm-exec-year">
            <option value="all">Semua Tahun</option>
            ${years.map((y) => `<option value="${y}" ${String(matrixState.yearFilter) === String(y) ? "selected" : ""}>${y}</option>`).join("")}
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-exec-domain">Bidang</label>
          <select class="form-select" id="adm-exec-domain">
            <option value="all" ${matrixState.domainFilter === "all" ? "selected" : ""}>Semua Bidang</option>
            <option value="research" ${matrixState.domainFilter === "research" ? "selected" : ""}>Penelitian</option>
            <option value="pkm" ${matrixState.domainFilter === "pkm" ? "selected" : ""}>PkM</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-exec-status">Kelengkapan</label>
          <select class="form-select" id="adm-exec-status">
            <option value="all" ${matrixState.statusFilter === "all" ? "selected" : ""}>Semua Status</option>
            <option value="incomplete" ${matrixState.statusFilter === "incomplete" ? "selected" : ""}>Belum Lengkap</option>
            <option value="complete" ${matrixState.statusFilter === "complete" ? "selected" : ""}>Lengkap</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-exec-search">Cari Judul / Ketua / SK</label>
          <input type="search" class="form-control" id="adm-exec-search" value="${escHtml(matrixState.search)}" placeholder="Ketik kata kunci..." />
        </div>
      </div>

      <div class="table-wrap" style="max-height:480px;overflow:auto;">
        <table class="mira-table">
          <thead>
            <tr>
              <th>Tahun &amp; Bidang</th>
              <th>Judul &amp; Ketua</th>
              <th>No. SK / Kontrak</th>
              <th>T1 (70%)</th>
              <th>Logbook</th>
              <th>Lap. Kemajuan / Monev</th>
              <th>Lap. Akhir &amp; SPJ (Semhas)</th>
              <th>Nilai Reviewer</th>
              <th>T2 (30%)</th>
              <th>Luaran</th>
              <th>Status Progres</th>
              <th>Aksi &amp; Verifikasi</th>
            </tr>
          </thead>
          <tbody>
            ${
              filtered.length === 0
                ? `<tr><td colspan="12"><div class="empty-state-box"><p>Belum ada data pelaksanaan hibah yang cocok dengan filter saat ini.</p></div></td></tr>`
                : filtered
                    .slice(0, 80)
                    .map((r) => {
                      const monevDocLink = safeHref(r.progressUrl || r.monevUrl);
                      const monevExtraLink = r.progressUrl && safeHref(r.monevUrl) && safeHref(r.monevUrl) !== monevDocLink ? safeHref(r.monevUrl) : "";
                      const semhasDocLink = safeHref(r.finalUrl || r.semhasUrl);
                      const semhasExtraLink = r.finalUrl && safeHref(r.semhasUrl) && safeHref(r.semhasUrl) !== semhasDocLink ? safeHref(r.semhasUrl) : "";
                      const spjDocLink = safeHref(r.spjUrl);
                      return `
                  <tr>
                    <td><b>${escHtml(r.year || "-")}</b><div style="font-size:12px;"><span class="badge ${r.domain === "pkm" ? "badge-gold" : "badge-blue"}">${r.domain === "pkm" ? "PkM" : "Penelitian"}</span></div></td>
                    <td>
                      <div style="display:flex;gap:4px;flex-wrap:wrap;margin-bottom:2px;">
                        ${r.source === "workflow" ? `<span class="badge badge-green">[Siklus Aktif]</span>` : `<span class="badge badge-slate">Arsip</span>`}
                      </div>
                      <b>${escHtml(r.title)}</b>
                      <div style="font-size:12px;color:var(--text-muted);">${escHtml(r.leaderName)}</div>
                    </td>
                    <td><code>${escHtml(r.skContract)}</code></td>
                    <td>${r.t1Done ? (safeHref(r.t1Proof) ? `<a href="${escHtml(safeHref(r.t1Proof))}" target="_blank" rel="noopener noreferrer" class="badge badge-green">Cair (Buka)</a>` : `<span class="badge badge-green">Cair</span>`) : `<span class="badge badge-slate">Belum</span>`}</td>
                    <td>${r.logbookUrl ? (safeHref(r.logbookUrl) ? `<a href="${escHtml(safeHref(r.logbookUrl))}" target="_blank" rel="noopener noreferrer">Buka</a>` : `<span class="badge badge-green">Lengkap</span>`) : `<span class="badge badge-slate">Belum</span>`}</td>
                    <td>
                      ${
                        r.progressUrl || r.monevUrl
                          ? monevDocLink
                            ? `<a class="btn btn-outline btn-sm" href="${escHtml(monevDocLink)}" target="_blank" rel="noopener noreferrer">${svgIcon("external-link")} ${r.progressUrl ? "Lap. Kemajuan" : "Materi Monev"}</a>${monevExtraLink ? `<div style="margin-top:4px;font-size:11.5px;"><a href="${escHtml(monevExtraLink)}" target="_blank" rel="noopener noreferrer">[Materi Monev]</a></div>` : ""}`
                            : `<span class="badge badge-green">Lengkap</span>`
                          : `<span class="badge badge-slate">Belum</span>`
                      }
                    </td>
                    <td>
                      ${
                        r.finalUrl || r.semhasUrl || r.spjUrl
                          ? semhasDocLink
                            ? `<a class="btn btn-outline btn-sm" href="${escHtml(semhasDocLink)}" target="_blank" rel="noopener noreferrer">${svgIcon("external-link")} ${r.finalUrl ? "Lap. Akhir" : "Materi Semhas"}</a>${semhasExtraLink ? `<div style="margin-top:4px;font-size:11.5px;"><a href="${escHtml(semhasExtraLink)}" target="_blank" rel="noopener noreferrer">[Materi Semhas]</a></div>` : ""}${spjDocLink ? `<div style="margin-top:2px;font-size:11.5px;"><a href="${escHtml(spjDocLink)}" target="_blank" rel="noopener noreferrer">[SPJ 100%]</a></div>` : ""}`
                            : spjDocLink
                              ? `<a href="${escHtml(spjDocLink)}" target="_blank" rel="noopener noreferrer">Buka SPJ</a>`
                              : `<span class="badge badge-green">Lengkap</span>`
                          : `<span class="badge badge-slate">Belum</span>`
                      }
                    </td>
                    <td style="font-size:12px;">
                      <div>Monev: <b>${escHtml(r.monevRevDone)}/${escHtml(r.monevTarget)}</b>${r.monevAvgScore != null ? ` (${escHtml(r.monevAvgScore)})` : ""}</div>
                      <div>Semhas: <b>${escHtml(r.semhasRevDone)}/${escHtml(r.semhasTarget)}</b>${r.semhasAvgScore != null ? ` (${escHtml(r.semhasAvgScore)})` : ""}</div>
                    </td>
                    <td>${r.t2Done ? (safeHref(r.t2Proof) ? `<a href="${escHtml(safeHref(r.t2Proof))}" target="_blank" rel="noopener noreferrer" class="badge badge-green">Cair (Buka)</a>` : `<span class="badge badge-green">Cair</span>`) : `<span class="badge badge-slate">Belum</span>`}</td>
                    <td>
                      <span class="badge ${r.hasOutput ? "badge-green" : (r.submittedOutputs || []).length > 0 ? "badge-blue" : "badge-gold"}">${escHtml(r.outputLabel)}</span>
                      ${renderSubmittedOutputDetailsHtml(r.submittedOutputs || [])}
                    </td>
                    <td><span class="badge ${r.isComplete ? "badge-green" : "badge-gold"}">${escHtml(r.statusLabel)}</span></td>
                    <td>
                      ${
                        r.source === "workflow" && r.submission_id
                          ? (() => {
                              const rawS = r.rawSub || {};
                              const unlocks = rawS.stage_unlocks && typeof rawS.stage_unlocks === "object" ? rawS.stage_unlocks : {};
                              const stageMeta = [
                                [3, "Logbook", Boolean(r.logbookUrl)],
                                [4, "Kemajuan/Monev", Boolean(r.progressUrl || r.monevUrl)],
                                [5, "Akhir/Semhas", Boolean(r.finalUrl || r.semhasUrl || r.spjUrl)],
                              ];
                              const stageUnlockHtml = stageMeta
                                .filter(([, , hasDoc]) => hasDoc)
                                .map(([stNum, stLbl]) => {
                                  if (unlocks[String(stNum)]?.unlocked) {
                                    return `<span class="badge badge-gold" data-adm-unlocked-badge="${escHtml(r.submission_id)}:${stNum}">Tahap ${stNum} Dibuka</span>`;
                                  }
                                  const chk = canUnlockExecutionStage(rawS, stNum);
                                  return chk.ok
                                    ? `<button type="button" class="btn btn-gold btn-sm" data-adm-unlock-stage="${escHtml(r.submission_id)}" data-unlock-stage-num="${stNum}">${svgIcon("refresh")} Buka Kunci Tahap ${stNum} (${escHtml(stLbl)})</button>`
                                    : `<button type="button" class="btn btn-outline btn-sm" data-adm-unlock-stage="${escHtml(r.submission_id)}" data-unlock-stage-num="${stNum}" disabled title="${escHtml(chk.reason)}">${svgIcon("lock")} Tahap ${stNum} Terkunci (Review Masuk)</button>`;
                                })
                                .join("");
                              return `<div style="display:flex;flex-direction:column;gap:6px;align-items:flex-start;">
                                ${
                                  !r.hasOutput
                                    ? `<button type="button" class="btn btn-primary btn-sm" data-adm-verify-output="${escHtml(r.submission_id)}">${svgIcon("check-circle")} Verifikasi Luaran (Tahap 6)</button>`
                                    : `<span class="badge badge-green">Tahap 6 Terverifikasi</span>`
                                }
                                ${stageUnlockHtml}
                                <button type="button" class="btn btn-outline btn-sm" data-adm-exec-reassign="${escHtml(r.submission_id)}">${svgIcon("users")} Ganti Reviewer</button>
                              </div>`;
                            })()
                          : `<span style="font-size:12px;color:var(--text-muted);">Arsip</span>`
                      }
                    </td>
                  </tr>`;
                    })
                    .join("")
            }
          </tbody>
        </table>
      </div>
    </div>`
        : ""
    }

    ${
      showArrears
        ? `<div class="card" id="adm-output-arrears-panel">
             <div class="card-header">
               <div>
                 <h2 class="card-title">${svgIcon("alert-triangle")} Monitoring Tunggakan Luaran (Penelitian &amp; PkM Didanai Belum Berluaran)</h2>
                 <p class="card-subtitle">Daftar seluruh penelitian &amp; PkM didanai yang belum memiliki luaran terverifikasi (Siklus Aktif &amp; Database LP2M). Batas efektif blokir Ketua: <b>${arrearsInfo.effectiveYear > 0 ? `Mulai Tahun ${escHtml(arrearsInfo.effectiveYear)}` : "Nonaktif (0)"}</b> &bull; Siklus Berjalan: <b>${escHtml(arrearsInfo.targetYear)}</b>.</p>
               </div>
               <button type="button" class="btn btn-primary btn-sm" id="btn-adm-export-arrears-xls">${svgIcon("download")} Ekspor Rekap Tunggakan Luaran (.xls)</button>
             </div>

             <div class="grid-3" style="margin-bottom:14px;">
               <div class="form-group" style="margin-bottom:0;">
                 <label class="form-label" for="adm-arrears-source">Filter Sumber Data</label>
                 <select class="form-select" id="adm-arrears-source">
                   <option value="all" ${matrixState.arrearsSource === "all" ? "selected" : ""}>Semua Sumber (${arrearsRows.length})</option>
                   <option value="workflow" ${matrixState.arrearsSource === "workflow" ? "selected" : ""}>Siklus Aktif</option>
                   <option value="historical" ${matrixState.arrearsSource === "historical" ? "selected" : ""}>Database LP2M</option>
                 </select>
               </div>
               <div class="form-group" style="margin-bottom:0;">
                 <label class="form-label" for="adm-arrears-year">Filter Tahun</label>
                 <select class="form-select" id="adm-arrears-year">
                   <option value="all">Semua Tahun</option>
                   ${arrearsYears.map((y) => `<option value="${y}" ${String(matrixState.arrearsYear) === String(y) ? "selected" : ""}>${y}</option>`).join("")}
                 </select>
               </div>
               <div class="form-group" style="margin-bottom:0;">
                 <label class="form-label" for="adm-arrears-search">Cari Nama Ketua / Judul / Prodi</label>
                 <input type="search" class="form-control" id="adm-arrears-search" value="${escHtml(matrixState.arrearsSearch || "")}" placeholder="Ketik nama dosen atau judul..." />
               </div>
             </div>

             <div class="table-wrap" style="max-height:460px;overflow:auto;">
               <table class="mira-table">
                 <thead>
                   <tr>
                     <th>Sumber</th>
                     <th>Tahun</th>
                     <th>Skema</th>
                     <th>Judul Penelitian / PkM</th>
                     <th>Ketua Pengusul</th>
                     <th>Status Luaran</th>
                     <th>Dampak Tahun Depan</th>
                     <th>Aksi</th>
                   </tr>
                 </thead>
                 <tbody>
                   ${
                     filteredArrears.length === 0
                       ? `<tr><td colspan="8"><div class="empty-state-box"><p>Tidak ada penelitian/PkM didanai tanpa luaran yang cocok dengan filter saat ini.</p></div></td></tr>`
                       : filteredArrears
                           .slice(0, 100)
                           .map((ar) => {
                             const pendingLinks = (ar.submittedOutputs || []).filter(
                               (o) => String(o.verification_status || "").toLowerCase() !== "verified"
                             );
                             const firstPendingLink = pendingLinks[0] || null;
                             const actionCell =
                               ar.source === "workflow" && ar.submission_id
                                 ? `<button type="button" class="btn btn-primary btn-sm" data-adm-verify-output="${escHtml(ar.submission_id)}">${svgIcon("check-circle")} Verifikasi Luaran (Tahap 6)</button>`
                                 : firstPendingLink
                                   ? `<button type="button" class="btn btn-primary btn-sm" data-adm-verify-output-link="${escHtml(firstPendingLink.link_key)}" data-verify-dom="${escHtml(ar.domain)}" data-verify-pid="${escHtml(ar.project_id)}">${svgIcon("check-circle")} Verifikasi Luaran</button>`
                                   : `<span style="font-size:12px;color:var(--text-muted);">Menunggu Input Dosen</span>`;

                             return `<tr>
                               <td><span class="badge ${ar.source === "workflow" ? "badge-green" : "badge-slate"}">${escHtml(ar.sourceLabel)}</span></td>
                               <td><b>${escHtml(ar.year || "-")}</b><div><span class="badge ${ar.domain === "pkm" ? "badge-gold" : "badge-blue"}">${ar.domain === "pkm" ? "PkM" : "Penelitian"}</span></div></td>
                               <td>${escHtml(ar.scheme)}</td>
                               <td><b>${escHtml(ar.title)}</b></td>
                               <td>
                                 <b>${escHtml(ar.leaderName)}</b>
                                 ${ar.leaderProdi || ar.leaderFakultas ? `<div style="font-size:12px;color:var(--text-muted);">${escHtml([ar.leaderProdi, ar.leaderFakultas].filter(Boolean).join(" · "))}</div>` : ""}
                               </td>
                               <td>
                                 <span class="badge ${ar.outputStatus === "pending_verification" ? "badge-blue" : "badge-red"}">${escHtml(ar.outputStatusLabel)}</span>
                                 ${renderSubmittedOutputDetailsHtml(ar.submittedOutputs || [])}
                               </td>
                               <td><span class="badge ${escHtml(ar.impactBadgeCls)}">${escHtml(ar.impactLabel)}</span></td>
                               <td>${actionCell}</td>
                             </tr>`;
                           })
                           .join("")
                   }
                 </tbody>
               </table>
             </div>
             ${
               filteredArrears.length > 100
                 ? `<div style="margin-top:8px;font-size:12px;color:var(--text-muted);">Menampilkan 100 dari ${escHtml(filteredArrears.length)} baris. Gunakan filter atau klik <b>Ekspor Rekap Tunggakan Luaran (.xls)</b> untuk mengunduh seluruh data.</div>`
                 : ""
             }
           </div>`
        : ""
    }

    ${
      matrixState.unlockModal
        ? `<div class="mira-modal-backdrop" id="adm-unlock-modal-backdrop">
             <div class="mira-modal" style="max-width:520px;" role="dialog" aria-modal="true" aria-labelledby="adm-unlock-modal-title">
               <div class="mira-modal-header">
                 <h3 class="mira-modal-title" id="adm-unlock-modal-title">Buka Kunci Tahap ${escHtml(matrixState.unlockModal.stageNum)} (Kembalikan ke Draft)</h3>
                 <button type="button" class="mira-modal-close" id="btn-adm-unlock-close" aria-label="Tutup dialog">${svgIcon("x")}</button>
               </div>
               <div class="mira-modal-body">
                 <p style="font-size:13px;margin-top:0;">Kegiatan: <b>${escHtml(matrixState.unlockModal.title || matrixState.unlockModal.subId)}</b></p>
                 <div class="form-group" style="margin-bottom:0;">
                   <label class="form-label" for="adm-unlock-reason">Catatan / Alasan Buka Kunci untuk Dosen Pengusul *</label>
                   <textarea class="form-textarea" id="adm-unlock-reason" rows="3" placeholder="Misal: Tautan berkas belum dapat diakses atau dokumen perlu diperbarui sebelum penilaian reviewer...">${escHtml(matrixState.unlockModal.reason || "")}</textarea>
                 </div>
               </div>
               <div class="mira-modal-footer">
                 <button type="button" class="btn btn-outline btn-sm" id="btn-adm-unlock-cancel">Batal</button>
                 <button type="button" class="btn btn-gold btn-sm" id="btn-adm-unlock-confirm">${svgIcon("refresh")} Ya, Buka Kunci Tahap ${escHtml(matrixState.unlockModal.stageNum)}</button>
               </div>
             </div>
           </div>`
        : ""
    }
  `;

  const rerender = () => renderAdminExecutionMatrix(container, ctx);
  container.querySelectorAll("[data-adm-exec-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      matrixState.activeTab = btn.getAttribute("data-adm-exec-tab") || "all";
      rerender();
    });
  });
  container.querySelector("#btn-adm-exec-goto-reviewers")?.addEventListener("click", () => {
    if (typeof ctx.onNavigate === "function") ctx.onNavigate("kelola_reviewer");
  });
  container.querySelectorAll("[data-adm-verify-output]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const subId = btn.getAttribute("data-adm-verify-output") || "";
      if (!subId) return;
      btn.disabled = true;
      try {
        markOutputLinksVerifiedInStore({ submissionId: subId, verifiedBy: "admin_lp2m" }, catalog);
        const updatedSub = applyExecutionProgressToSubmission(
          subId,
          { submission_id: subId, workflow_state: "output_verified" },
          catalog
        );
        const srvRes = await syncWorkflowToLocalServer("/api/local/verify-output", {
          submission_id: subId,
          verified_by: "admin_lp2m",
        });
        if (srvRes?.status && srvRes.status >= 400) {
          throw new Error(srvRes.error || "Server menolak verifikasi luaran.");
        }
        if (Array.isArray(srvRes?.output_link_submissions)) {
          saveOutputLinkSubmissions(srvRes.output_link_submissions);
        }
        const dbSyncNote = srvRes?.synced_to_lppm_db ? " & tersinkron otomatis ke database induk LP2M" : "";
        onToast(`Luaran wajib '${updatedSub.title || subId}' terverifikasi (Tahap 6)${dbSyncNote}. Siap pencairan Termin II (30%).`);
        rerender();
      } catch (err) {
        btn.disabled = false;
        onToast(err?.message || "Gagal memverifikasi luaran.", true);
      }
    });
  });
  container.querySelectorAll("[data-adm-verify-output-link]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const linkKey = btn.getAttribute("data-adm-verify-output-link") || "";
      const dom = btn.getAttribute("data-verify-dom") || "";
      const pid = btn.getAttribute("data-verify-pid") || "";
      if (!linkKey) return;
      btn.disabled = true;
      try {
        markOutputLinksVerifiedInStore(
          { linkKey, domain: dom, projectId: pid, verifiedBy: "admin_lp2m" },
          catalog
        );
        const srvRes = await syncWorkflowToLocalServer("/api/local/verify-output", {
          link_key: linkKey,
          domain: dom,
          project_id: pid,
          verified_by: "admin_lp2m",
        });
        if (srvRes?.status && srvRes.status >= 400) {
          throw new Error(srvRes.error || "Server menolak verifikasi luaran.");
        }
        if (Array.isArray(srvRes?.output_link_submissions)) {
          saveOutputLinkSubmissions(srvRes.output_link_submissions);
        }
        const dbSyncNote = srvRes?.synced_to_lppm_db ? " & tersinkron otomatis ke database induk LP2M" : "";
        onToast(`Luaran berhasil diverifikasi Admin LP2M${dbSyncNote}.`);
        rerender();
      } catch (err) {
        btn.disabled = false;
        onToast(err?.message || "Gagal memverifikasi luaran.", true);
      }
    });
  });
  container.querySelector("#adm-arrears-source")?.addEventListener("change", (e) => {
    matrixState.arrearsSource = e.target.value;
    rerender();
  });
  container.querySelector("#adm-arrears-year")?.addEventListener("change", (e) => {
    matrixState.arrearsYear = e.target.value;
    rerender();
  });
  container.querySelector("#adm-arrears-search")?.addEventListener("input", (e) => {
    matrixState.arrearsSearch = e.target.value;
    rerender();
    const inp = container.querySelector("#adm-arrears-search");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });
  container.querySelector("#btn-adm-export-arrears-xls")?.addEventListener("click", () => {
    downloadExcelXmlTable({
      filename: `Rekap_Tunggakan_Luaran_MIRA_${new Date().toISOString().slice(0, 10)}.xls`,
      sheetName: "Tunggakan_Luaran",
      headers: [
        "Sumber",
        "Tahun",
        "Bidang",
        "Skema",
        "Judul Penelitian / PkM",
        "Ketua Pengusul",
        "Prodi / Fakultas",
        "Status Luaran",
        "Dampak Tahun Depan",
      ],
      rows: filteredArrears.map((ar) => [
        ar.sourceLabel,
        String(ar.year || "-"),
        ar.domain === "pkm" ? "PkM" : "Penelitian",
        ar.scheme,
        ar.title,
        ar.leaderName,
        [ar.leaderProdi, ar.leaderFakultas].filter(Boolean).join(" / ") || "-",
        ar.outputStatusLabel,
        ar.impactLabel,
      ]),
    });
    onToast(`Rekap Tunggakan Luaran (${filteredArrears.length} baris) berhasil diekspor ke Excel (.xls).`);
  });
  container.querySelectorAll("[data-adm-exec-reassign]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.admReviewerFocusSubId = btn.getAttribute("data-adm-exec-reassign") || "";
      if (typeof ctx.onNavigate === "function") ctx.onNavigate("kelola_reviewer");
    });
  });
  container.querySelectorAll("[data-adm-unlock-stage]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!authAdapter?.isAdmin()) {
        onToast(getAdminBlockedMessage(), true);
        return;
      }
      const subId = btn.getAttribute("data-adm-unlock-stage") || "";
      const stageNum = Number(btn.getAttribute("data-unlock-stage-num") || 0);
      const row = rows.find((x) => x.submission_id === subId);
      if (!subId || ![3, 4, 5].includes(stageNum)) return;
      matrixState.unlockModal = {
        subId,
        stageNum,
        title: row?.title || subId,
        reason: "",
      };
      rerender();
    });
  });
  const closeUnlockModal = () => {
    matrixState.unlockModal = null;
    rerender();
  };
  container.querySelector("#btn-adm-unlock-close")?.addEventListener("click", closeUnlockModal);
  container.querySelector("#btn-adm-unlock-cancel")?.addEventListener("click", closeUnlockModal);
  container.querySelector("#adm-unlock-modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target?.id === "adm-unlock-modal-backdrop") closeUnlockModal();
  });
  container.querySelector("#adm-unlock-reason")?.addEventListener("input", (e) => {
    if (matrixState.unlockModal) matrixState.unlockModal.reason = e.target.value;
  });
  container.querySelector("#btn-adm-unlock-confirm")?.addEventListener("click", async () => {
    if (!authAdapter?.isAdmin()) {
      onToast(getAdminBlockedMessage(), true);
      return;
    }
    const modal = matrixState.unlockModal;
    if (!modal) return;
    const reason = String(container.querySelector("#adm-unlock-reason")?.value ?? modal.reason ?? "").trim();
    if (!reason) {
      onToast("Alasan/catatan buka kunci wajib diisi.", true);
      return;
    }
    try {
      const updated = unlockExecutionStage(modal.subId, modal.stageNum, reason, "admin_lp2m", catalog);
      const srvRes = await syncWorkflowToLocalServer("/api/local/unlock-execution-stage", {
        submission_id: modal.subId,
        stage: modal.stageNum,
        reason,
        actor_role: "admin_lp2m",
      });
      if (srvRes?.status && srvRes.status >= 400) {
        throw new Error(srvRes.error || "Server menolak buka kunci tahap pelaksanaan.");
      }
      matrixState.unlockModal = null;
      onToast(`Tahap ${modal.stageNum} pada '${updated.title || modal.subId}' berhasil dibuka kembali untuk perbaikan Pengusul.`);
      rerender();
    } catch (err) {
      onToast(err?.message || "Gagal membuka kunci tahap pelaksanaan.", true);
    }
  });
  container.querySelector("#adm-exec-year")?.addEventListener("change", (e) => {
    matrixState.yearFilter = e.target.value;
    rerender();
  });
  container.querySelector("#adm-exec-domain")?.addEventListener("change", (e) => {
    matrixState.domainFilter = e.target.value;
    rerender();
  });
  container.querySelector("#adm-exec-status")?.addEventListener("change", (e) => {
    matrixState.statusFilter = e.target.value;
    rerender();
  });
  container.querySelector("#adm-exec-search")?.addEventListener("input", (e) => {
    matrixState.search = e.target.value;
    rerender();
    const inp = container.querySelector("#adm-exec-search");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });
  container.querySelector("#btn-adm-export-exec-xls")?.addEventListener("click", () => {
    downloadExcelXmlTable({
      filename: `Matriks_Progres_Pelaksanaan_MIRA_${new Date().toISOString().slice(0, 10)}.xls`,
      sheetName: "Matriks_Pelaksanaan",
      headers: [
        "Tahun",
        "Bidang",
        "Judul",
        "Ketua",
        "No. SK / Kontrak",
        "T1 (70%)",
        "Logbook",
        "Lap. Kemajuan",
        "Monev",
        "Semhas",
        "Lap. Akhir & SPJ",
        "T2 (30%)",
        "Luaran",
        "Status Progres",
      ],
      rows: filtered.map((r) => [
        String(r.year || "-"),
        r.domain === "pkm" ? "PkM" : "Penelitian",
        r.title,
        r.leaderName,
        r.skContract,
        r.t1Done ? r.t1Proof || "Cair" : "Belum",
        r.logbookUrl || "Belum",
        r.progressUrl || "Belum",
        r.monevUrl || "Belum",
        r.semhasUrl || "Belum",
        r.finalUrl || r.spjUrl || "Belum",
        r.t2Done ? r.t2Proof || "Cair" : "Belum",
        r.outputLabel,
        r.statusLabel,
      ]),
    });
    onToast(`Matriks Progres (${filtered.length} baris) berhasil diekspor ke Excel (.xls).`);
  });
}

export function renderAdminReviewsRecap(container, ctx) {
  const { authAdapter, catalog, state, onToast } = ctx;
  if (!authAdapter?.isAdmin()) {
    container.innerHTML = renderAdminBlockedCardHtml();
    return;
  }

  const lecturersDir = catalog?.lecturers_directory || [];
  const wfSubs = loadWorkflowSubmissions(catalog);
  const valQueue = Array.isArray(catalog?.validator_queue) ? catalog.validator_queue : [];
  const histSummary = Array.isArray(catalog?.internal_projects_summary) ? catalog.internal_projects_summary : [];

  const revState = (state.adminReviewsRecap = state.adminReviewsRecap || {
    stageFilter: "all",
    domainFilter: "all",
    search: "",
    detailKey: null,
  });

  const rows = [];
  const seenKeys = new Set();

  const pushStageRowsFromSub = (sub) => {
    const cluster = resolveLecturerClusterClient(lecturersDir.find((d) => d.key === sub.leader?.key) || sub.leader || {});
    const reviews = Array.isArray(sub.reviews) ? sub.reviews : [];
    const stages = Array.from(new Set(reviews.map((r) => String(r.stage || "proposal").toLowerCase())));
    if (stages.length === 0 && (sub.r1_score != null || sub.average_score != null || ["blind_review", "review_completed", "funded", "rejected"].includes(sub.workflow_state))) {
      stages.push("proposal");
    }
    for (const st of stages) {
      const stReviews = reviews.filter((r) => String(r.stage || "proposal").toLowerCase() === st);
      const scores = stReviews.map((r) => Number(r.bima_score ?? r.bima_score_700 ?? Math.round(Number(r.weighted_score_7 || 0) * 100)));
      const r1 = scores[0] ?? (st === "proposal" ? sub.r1_score : null) ?? null;
      const r2 = scores[1] ?? (st === "proposal" ? sub.r2_score : null) ?? null;
      const r3 = scores[2] ?? (st === "proposal" ? sub.r3_score : null) ?? null;
      const vals = [r1, r2, r3].filter((v) => v != null && Number.isFinite(Number(v)));
      const avg = vals.length > 0 ? Number((vals.reduce((a, b) => a + Number(b), 0) / vals.length).toFixed(2)) : (st === "proposal" && sub.average_score != null ? Number(sub.average_score) : null);
      const key = `${sub.submission_id}:${st}`;
      seenKeys.add(key);
      rows.push({
        key,
        source: "workflow",
        scheme: sub.scheme_name || sub.grant_call_code || (sub.domain === "pkm" ? "MIRA-PKM-2026-1" : "MIRA-RES-2026-1"),
        year: Number(sub.implementation_year || sub.proposal_year || 2026),
        domain: sub.domain === "pkm" ? "pkm" : "research",
        title: sub.title || "(Tanpa Judul)",
        leaderName: sub.leader?.name || "-",
        cluster,
        stage: st,
        r1,
        r2,
        r3,
        avg,
        avg7: avg != null ? Number((avg / 100).toFixed(2)) : null,
        reviews: stReviews,
      });
    }
  };

  for (const s of wfSubs) pushStageRowsFromSub(s);

  for (const v of valQueue) {
    const key = `${v.submission_id}:proposal`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    const vals = [v.r1_score, v.r2_score, v.r3_score].filter((x) => x != null && Number.isFinite(Number(x)));
    const avg = vals.length > 0 ? Number((vals.reduce((a, b) => a + Number(b), 0) / vals.length).toFixed(2)) : v.average_score ?? null;
    rows.push({
      key,
      scheme: v.grant_call_code || v.scheme_name || "-",
      year: 2026,
      domain: v.domain === "pkm" ? "pkm" : "research",
      title: v.title || "(Tanpa Judul)",
      leaderName: v.leader_name || "-",
      cluster: "-",
      stage: "proposal",
      r1: v.r1_score ?? null,
      r2: v.r2_score ?? null,
      r3: v.r3_score ?? null,
      avg,
      avg7: avg != null ? Number((avg / 100).toFixed(2)) : null,
      reviews: [],
    });
  }

  for (const h of histSummary) {
    if (h.average_score == null) continue;
    const key = `HIST-${h.domain}-${h.id}:proposal`;
    if (seenKeys.has(key)) continue;
    const avgVal = Number(h.average_score) <= 100 ? Number(((Number(h.average_score) / 100) * 700).toFixed(2)) : Number(h.average_score);
    rows.push({
      key,
      scheme: h.scheme_name || "-",
      year: Number(h.implementation_year || h.proposal_year || 0),
      domain: h.domain === "pkm" ? "pkm" : "research",
      title: h.title || "(Tanpa Judul)",
      leaderName: h.leader_name || "-",
      cluster: "-",
      stage: "proposal",
      r1: null,
      r2: null,
      r3: null,
      avg: avgVal,
      avg7: Number((avgVal / 100).toFixed(2)),
      reviews: [],
    });
  }

  const filtered = rows.filter((r) => {
    if (revState.stageFilter !== "all" && r.stage !== revState.stageFilter) return false;
    if (revState.domainFilter !== "all" && r.domain !== revState.domainFilter) return false;
    if (revState.search.trim()) {
      const q = revState.search.trim().toLowerCase();
      if (!`${r.title} ${r.leaderName} ${r.scheme}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const detailRow = revState.detailKey ? rows.find((r) => r.key === revState.detailKey) : null;
  const stageBadgeText = (st) => (st === "monev" ? "Monev" : st === "semhas" ? "Seminar Hasil" : "Proposal");
  const stageCounts = {
    all: rows.length,
    proposal: rows.filter((r) => r.stage === "proposal").length,
    monev: rows.filter((r) => r.stage === "monev").length,
    semhas: rows.filter((r) => r.stage === "semhas").length,
  };

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${svgIcon("scale")} Rekap Penilaian Reviewer (Skala 700 / 7,00 MIRA)</h2>
          <p class="card-subtitle">Rekapitulasi nilai R1, R2, R3, rata-rata skala 700 dan skala 7,00 pada 3 tahap (Proposal, Monev, Seminar Hasil) serta rincian skor indikator borang.</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-adm-export-reviews-xls">${svgIcon("download")} Ekspor Rekap Penilaian (.xls)</button>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
        ${[
          ["all", `Semua Tahap (${stageCounts.all})`],
          ["proposal", `Proposal (${stageCounts.proposal})`],
          ["monev", `Monev (${stageCounts.monev})`],
          ["semhas", `Seminar Hasil (${stageCounts.semhas})`],
        ]
          .map(
            ([stK, stL]) =>
              `<button type="button" class="btn btn-sm ${revState.stageFilter === stK ? "btn-primary" : "btn-outline"}" data-adm-rev-stage-pill="${stK}">${escHtml(stL)}</button>`
          )
          .join("")}
      </div>

      <div class="grid-3" style="margin-bottom:14px;">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-rev-stage">Tahap Penilaian</label>
          <select class="form-select" id="adm-rev-stage">
            <option value="all" ${revState.stageFilter === "all" ? "selected" : ""}>Semua Tahap</option>
            <option value="proposal" ${revState.stageFilter === "proposal" ? "selected" : ""}>Proposal</option>
            <option value="monev" ${revState.stageFilter === "monev" ? "selected" : ""}>Monev</option>
            <option value="semhas" ${revState.stageFilter === "semhas" ? "selected" : ""}>Seminar Hasil</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-rev-domain">Bidang</label>
          <select class="form-select" id="adm-rev-domain">
            <option value="all" ${revState.domainFilter === "all" ? "selected" : ""}>Semua Bidang</option>
            <option value="research" ${revState.domainFilter === "research" ? "selected" : ""}>Penelitian</option>
            <option value="pkm" ${revState.domainFilter === "pkm" ? "selected" : ""}>PkM</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="adm-rev-search">Cari Judul / Ketua</label>
          <input type="search" class="form-control" id="adm-rev-search" value="${escHtml(revState.search)}" placeholder="Ketik kata kunci..." />
        </div>
      </div>

      <div class="table-wrap" style="max-height:460px;overflow:auto;">
        <table class="mira-table">
          <thead>
            <tr>
              <th>Skema &amp; Tahun</th>
              <th>Judul &amp; Ketua</th>
              <th>Klaster</th>
              <th>Tahap</th>
              <th>Skor R1</th>
              <th>Skor R2</th>
              <th>Skor R3</th>
              <th>Rata-Rata (700 / 7,00)</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${
              filtered.length === 0
                ? `<tr><td colspan="9"><div class="empty-state-box"><p>Belum ada hasil penilaian reviewer yang cocok dengan filter saat ini.</p></div></td></tr>`
                : filtered
                    .slice(0, 80)
                    .map(
                      (r) => `
                  <tr>
                    <td><b>${escHtml(r.scheme)}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(r.year || "-")} &bull; ${r.domain === "pkm" ? "PkM" : "Penelitian"}</div></td>
                    <td>${r.source === "workflow" ? `<div style="margin-bottom:2px;"><span class="badge badge-green">[Siklus Aktif]</span></div>` : ""}<b>${escHtml(r.title)}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(r.leaderName)}</div></td>
                    <td>${escHtml(r.cluster)}</td>
                    <td><span class="badge badge-blue">${escHtml(stageBadgeText(r.stage))}</span></td>
                    <td class="num-col">${escHtml(r.r1 ?? "-")}</td>
                    <td class="num-col">${escHtml(r.r2 ?? "-")}</td>
                    <td class="num-col">${escHtml(r.r3 ?? "-")}</td>
                    <td class="num-col"><b>${r.avg != null ? `${escHtml(r.avg)} / 700` : "-"}</b>${r.avg7 != null ? `<div style="font-size:11.5px;color:var(--text-muted);">${escHtml(Number(r.avg7).toFixed(2).replace(".", ","))} / 7,00</div>` : ""}</td>
                    <td><button type="button" class="btn btn-outline btn-sm" data-adm-rev-detail="${escHtml(r.key)}">${svgIcon("eye")} Lihat Detail</button></td>
                  </tr>`
                    )
                    .join("")
            }
          </tbody>
        </table>
      </div>
    </div>

    ${
      detailRow
        ? `<div class="mira-modal-backdrop" id="adm-rev-detail-backdrop">
             <div class="mira-modal" role="dialog" aria-modal="true" aria-labelledby="adm-rev-detail-title">
               <div class="mira-modal-header">
                 <h3 class="mira-modal-title" id="adm-rev-detail-title">Rincian Penilaian Reviewer (${escHtml(stageBadgeText(detailRow.stage))})</h3>
                 <button type="button" class="mira-modal-close" id="btn-adm-rev-detail-close" aria-label="Tutup dialog">${svgIcon("x")}</button>
               </div>
               <div class="mira-modal-body" style="max-height:70vh;overflow-y:auto;">
                 <p style="margin:0 0 4px;font-weight:700;color:var(--bima-navy);">${escHtml(detailRow.title)}</p>
                 <p style="margin:0 0 12px;font-size:12.5px;color:var(--text-secondary);">Ketua: <b>${escHtml(detailRow.leaderName)}</b> &bull; Rata-rata Skor: <b>${escHtml(detailRow.avg ?? "-")} / 700</b> ${detailRow.avg7 != null ? `(${escHtml(Number(detailRow.avg7).toFixed(2).replace(".", ","))} / 7,00)` : ""}</p>
                 ${
                   detailRow.reviews.length === 0
                     ? `<div class="alert alert-info" style="margin-bottom:0;">Rincian per kriteria belum tercatat untuk usulan ini.</div>`
                     : detailRow.reviews
                         .map(
                           (rv, idx) => `
                       <div class="mira-dossier-box" style="margin-bottom:10px;">
                         <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                           <b>Reviewer ${idx + 1} (${escHtml(rv.reviewer?.name || rv.reviewer_key || "-")})</b>
                           ${(() => {
                             const sVal = Number(rv.bima_score ?? rv.bima_score_700 ?? Math.round(Number(rv.weighted_score_7 || 0) * 100));
                             const s7 = (sVal / 100).toFixed(2).replace(".", ",");
                             const isPropStage = String(detailRow.stage || "proposal").toLowerCase() === "proposal";
                             const recSuffix = isPropStage && (rv.recommendation_label || rv.recommendation)
                               ? ` &bull; ${escHtml(rv.recommendation_label || rv.recommendation)}`
                               : "";
                             return `<span class="badge badge-blue">Skor: ${escHtml(rv.bima_score ?? rv.bima_score_700 ?? "-")} / 700 (${escHtml(s7)} / 7,00)${recSuffix}</span>`;
                           })()}
                         </div>
                         ${
                           Array.isArray(rv.criteria_scores) && rv.criteria_scores.length > 0
                             ? `<ul style="margin:0 0 8px 18px;font-size:12.5px;">
                                  ${rv.criteria_scores.map((cs) => `<li><b>${escHtml(cs.criterion_code)}:</b> ${escHtml(cs.label)} &mdash; Nilai ${escHtml(cs.raw_score)}/7 (Bobot ${escHtml(cs.weight_percent)}%)${cs.note ? ` &bull; <i>Catatan: ${escHtml(cs.note)}</i>` : ""}</li>`).join("")}
                                </ul>`
                             : ""
                         }
                         <div style="font-size:12.5px;color:var(--text-primary);"><b>Komentar:</b> ${escHtml(rv.overall_comment || "Tidak ada komentar.")}</div>
                       </div>`
                         )
                         .join("")
                 }
               </div>
               <div class="mira-modal-footer">
                 <button type="button" class="btn btn-primary btn-sm" id="btn-adm-rev-detail-ok">Tutup</button>
               </div>
             </div>
           </div>`
        : ""
    }
  `;

  const rerender = () => renderAdminReviewsRecap(container, ctx);

  if (state._admEscHandler && typeof document !== "undefined") {
    document.removeEventListener("keydown", state._admEscHandler);
    state._admEscHandler = null;
  }
  if (detailRow && typeof document !== "undefined") {
    state._admEscHandler = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        revState.detailKey = null;
        document.removeEventListener("keydown", state._admEscHandler);
        state._admEscHandler = null;
        rerender();
      }
    };
    document.addEventListener("keydown", state._admEscHandler);
    container.querySelector("#btn-adm-rev-detail-close")?.focus();
  }

  container.querySelectorAll("[data-adm-rev-stage-pill]").forEach((btn) => {
    btn.addEventListener("click", () => {
      revState.stageFilter = btn.getAttribute("data-adm-rev-stage-pill") || "all";
      rerender();
    });
  });
  container.querySelector("#adm-rev-stage")?.addEventListener("change", (e) => {
    revState.stageFilter = e.target.value;
    rerender();
  });
  container.querySelector("#adm-rev-domain")?.addEventListener("change", (e) => {
    revState.domainFilter = e.target.value;
    rerender();
  });
  container.querySelector("#adm-rev-search")?.addEventListener("input", (e) => {
    revState.search = e.target.value;
    rerender();
    const inp = container.querySelector("#adm-rev-search");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });
  container.querySelectorAll("[data-adm-rev-detail]").forEach((btn) => {
    btn.addEventListener("click", () => {
      revState.detailKey = btn.getAttribute("data-adm-rev-detail");
      rerender();
    });
  });
  const closeDetail = () => {
    revState.detailKey = null;
    rerender();
  };
  container.querySelector("#btn-adm-rev-detail-close")?.addEventListener("click", closeDetail);
  container.querySelector("#btn-adm-rev-detail-ok")?.addEventListener("click", closeDetail);
  container.querySelector("#adm-rev-detail-backdrop")?.addEventListener("click", (e) => {
    if (e.target?.id === "adm-rev-detail-backdrop") closeDetail();
  });
  container.querySelector("#btn-adm-export-reviews-xls")?.addEventListener("click", () => {
    downloadExcelXmlTable({
      filename: `Rekap_Penilaian_Reviewer_MIRA_${new Date().toISOString().slice(0, 10)}.xls`,
      sheetName: "Rekap_Penilaian",
      headers: ["Skema", "Tahun", "Bidang", "Judul", "Ketua", "Klaster", "Tahap", "Skor R1", "Skor R2", "Skor R3", "Rata-Rata (700)", "Skala 7"],
      rows: filtered.map((r) => [
        r.scheme,
        String(r.year || "-"),
        r.domain === "pkm" ? "PkM" : "Penelitian",
        r.title,
        r.leaderName,
        r.cluster,
        stageBadgeText(r.stage),
        r.r1 != null ? String(r.r1) : "-",
        r.r2 != null ? String(r.r2) : "-",
        r.r3 != null ? String(r.r3) : "-",
        r.avg != null ? String(r.avg) : "-",
        r.avg7 != null ? String(r.avg7) : "-",
      ]),
    });
    onToast(`Rekap Penilaian (${filtered.length} baris) berhasil diekspor ke Excel (.xls).`);
  });
}

function deliverPrintableHtmlWindowOrDownload(html, fallbackFilename, blockedMsg, onToast) {
  if (typeof globalThis.open === "function") {
    const win = globalThis.open("", "_blank");
    if (win) {
      win.document.open();
      win.document.write(html);
      win.document.close();
      return true;
    }
  }
  if (typeof document !== "undefined" && typeof Blob !== "undefined" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    try {
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fallbackFilename;
      document.body?.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
      if (typeof onToast === "function") {
        onToast(`Dokumen ${fallbackFilename} diunduh (pop-up cetak diblokir peramban).`);
      }
      return true;
    } catch {
      // ignore fallback error
    }
  }
  if (typeof onToast === "function") {
    onToast(blockedMsg, true);
  }
  return false;
}

const A4_PORTRAIT_PRINT_CSS = `
  @page { size: A4 portrait; margin: 15mm 18mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "Times New Roman", Times, serif;
    color: #111827;
    max-width: 210mm;
    margin: 0 auto;
    padding: 12mm 14mm;
    line-height: 1.45;
    font-size: 11.5pt;
    background: #ffffff;
  }
  .kop { text-align: center; border-bottom: 3px double #111827; padding-bottom: 8px; margin-bottom: 14px; }
  .kop h1 { font-size: 13.5pt; margin: 0; letter-spacing: 0.3px; }
  .kop p { font-size: 10pt; margin: 2px 0; }
  .title-block, .center { text-align: center; margin: 12px 0 16px; }
  .title-block h2 { font-size: 13pt; margin: 0; text-decoration: underline; }
  .title-block div { font-size: 11.5pt; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; page-break-inside: avoid; break-inside: avoid; }
  tr, td, th { page-break-inside: avoid; break-inside: avoid; }
  table.meta { margin: 10px 0; }
  table.meta td { padding: 3px 6px; vertical-align: top; font-size: 11.5pt; }
  table.lamp { margin-top: 10px; }
  table.lamp th, table.lamp td { border: 1px solid #334155; padding: 6px 8px; text-align: left; font-size: 10.5pt; }
  table.lamp th { background: #f1f5f9; }
  .ttd { width: 300px; margin-left: auto; margin-top: 22px; font-size: 11.5pt; page-break-inside: avoid; break-inside: avoid; }
  .ttd-grid { display: flex; justify-content: space-between; gap: 24px; margin-top: 26px; font-size: 11.5pt; page-break-inside: avoid; break-inside: avoid; }
  .ttd-box { width: 46%; page-break-inside: avoid; break-inside: avoid; }
  .page-break { page-break-before: always; break-before: page; margin-top: 20px; }
  @media print {
    body { max-width: none; margin: 0; padding: 0; }
    .no-print { display: none !important; }
  }
`;

function resolveOfficialLetterMeta(sub = {}, overrideSched = null) {
  const sched = overrideSched || loadCycleSchedule();
  const periodId = String(sub?.period_id || sched?.period_id || "003").trim();
  const academicYear = String(sub?.academic_year || sched?.academic_year || "2026/2027").trim();
  return { periodId, academicYear };
}

function resolveLeaderIdentityForLetter(sub = {}) {
  const leaderObj = sub?.leader && typeof sub.leader === "object" ? sub.leader : {};
  const idRec = lookupLecturerIdentity(leaderObj) || lookupLecturerIdentity(leaderObj.name || sub?.leader_name || "");
  const name = String(idRec?.display_name || leaderObj.name || sub?.leader_name || "-").trim() || "-";
  const nidn = String(resolvePersonNidnOrNuptk(leaderObj) || idRec?.nidn || idRec?.nuptk || "").trim() || "-";
  const prodi = String(idRec?.prodi || leaderObj.prodi || sub?.prodi || "-").trim() || "-";
  return { name, nidn, prodi };
}

function formatCoLecturersWithId(sub = {}) {
  const list = Array.isArray(sub?.co_lecturers) ? sub.co_lecturers : [];
  if (list.length === 0) return "-";
  const formatted = list
    .map((m) => {
      if (!m || typeof m !== "object") return "";
      const idRec = lookupLecturerIdentity(m) || lookupLecturerIdentity(m.name || "");
      const nm = String(idRec?.display_name || m.name || m.key || "").trim();
      if (!nm) return "";
      const idVal = String(resolvePersonNidnOrNuptk(m) || idRec?.nidn || idRec?.nuptk || "").trim();
      const idTag = idRec?.nidn || m.nidn ? "NIDN" : idRec?.nuptk || m.nuptk ? "NUPTK" : "NIDN";
      return idVal ? `${nm} (${idTag}: ${idVal})` : nm;
    })
    .filter(Boolean);
  return formatted.length > 0 ? formatted.join("; ") : "-";
}

function formatStudentMembersWithNim(sub = {}) {
  const list = Array.isArray(sub?.students) && sub.students.length > 0
    ? sub.students
    : Array.isArray(sub?.student_members)
      ? sub.student_members
      : [];
  if (list.length === 0) return "-";
  const formatted = list
    .map((st) => {
      if (!st || typeof st !== "object") return "";
      const nm = String(st.name || "-").trim();
      const nim = String(st.nim || "").trim();
      return nim ? `${nm} (NIM: ${nim})` : nm;
    })
    .filter(Boolean);
  return formatted.length > 0 ? formatted.join("; ") : "-";
}

function archiveOfficialLetterIfLocal({
  letterType,
  safeId,
  submissionId = "",
  html,
  academicYear = "",
  onToast,
  archiveAsAdmin = false,
}) {
  if (!archiveAsAdmin || typeof globalThis.fetch !== "function") return;
  syncWorkflowToLocalServer("/api/local/archive-official-letter", {
    letter_type: letterType,
    safe_id: safeId,
    submission_id: submissionId,
    academic_year: academicYear,
    html_content: html,
  })
    .then((res) => {
      if (res?.synced && res?.archived && typeof onToast === "function") {
        const gdNote = res.gdrive_queued
          ? " • Sinkronisasi Google Drive diantrekan."
          : res.auto_gdrive_sync
            ? " • Sinkronisasi Google Drive aktif."
            : "";
        onToast(`Arsip surat resmi tersimpan: ${res.archive_path}${gdNote}`);
      }
    })
    .catch(() => {
      // Ignore archive errors in static/offline mode
    });
}

export function openPrintableStPenelitianWindow(sub, onToast, signerNidn = "", opts = {}) {
  const isPkm = String(sub.domain || "").toLowerCase() === "pkm";
  const jenisStr = isPkm ? "Pengabdian kepada Masyarakat" : "Penelitian";
  const leaderInfo = resolveLeaderIdentityForLetter(sub);
  const membersStr = formatCoLecturersWithId(sub);
  const studentsStr = formatStudentMembersWithNim(sub);
  const { periodId, academicYear } = resolveOfficialLetterMeta(sub, opts?.schedule);
  const stNo = sub.st_number || "....../C.3/LP2M/ITB-ASIA/V/2026";
  const stDate = sub.st_date || new Date().toISOString().slice(0, 10);
  const nidnText = resolveKetuaLp2mNidn(signerNidn);
  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Surat Tugas ${escHtml(jenisStr)} — ${escHtml(sub.submission_id)}</title>
<style>${A4_PORTRAIT_PRINT_CSS}</style>
</head>
<body>
  <div class="no-print" style="margin-bottom:14px;font-family:sans-serif;">
    <button type="button" onclick="window.print()" style="padding:8px 14px;font-weight:700;cursor:pointer;">Cetak / Simpan PDF Surat Tugas (A4 Portrait)</button>
  </div>
  <div class="kop">
    <h1>LEMBAGA PENELITIAN DAN PENGABDIAN KEPADA MASYARAKAT (LP2M)</h1>
    <h1>INSTITUT TEKNOLOGI DAN BISNIS ASIA MALANG</h1>
    <p>Jl. Soekarno Hatta No. 1A Malang &bull; Laman: lp2m.asia.ac.id</p>
  </div>
  <div class="title-block">
    <h2>SURAT TUGAS ${isPkm ? "PENGABDIAN KEPADA MASYARAKAT" : "PENELITIAN"}</h2>
    <div>Nomor: <b>${escHtml(stNo)}</b></div>
    <div style="font-size:10.5pt;color:#334155;">ID Periode: ${escHtml(periodId)} &bull; TA ${escHtml(academicYear)}</div>
  </div>
  <p>Yang bertanda tangan di bawah ini:</p>
  <table class="meta">
    <tr><td width="170">Nama</td><td width="16">:</td><td><b>Philip Faster Eka Adipraja, S.Pd., M.Kom., Ph.D</b></td></tr>
    <tr><td>NIDN</td><td>:</td><td>${escHtml(nidnText)}</td></tr>
    <tr><td>Jabatan</td><td>:</td><td>Ketua Lembaga Penelitian dan Pengabdian kepada Masyarakat (LP2M)</td></tr>
  </table>
  <p>Menugaskan kepada Tim Pelaksana Hibah Internal MIRA ITB Asia Malang:</p>
  <table class="meta">
    <tr><td width="210">Ketua Peneliti / Pelaksana</td><td width="16">:</td><td><b>${escHtml(leaderInfo.name)}</b> (NIDN: ${escHtml(leaderInfo.nidn)}, Prodi: ${escHtml(leaderInfo.prodi)})</td></tr>
    <tr><td>Anggota Peneliti / Pelaksana</td><td>:</td><td>${escHtml(membersStr)}</td></tr>
    <tr><td>Judul ${escHtml(jenisStr)}</td><td>:</td><td><b>${escHtml(sub.title || "-")}</b></td></tr>
    <tr><td>Skema &amp; Jenis Hibah</td><td>:</td><td>${escHtml(sub.scheme_name || sub.grant_call_code || "-")} (Internal)</td></tr>
    <tr><td>Sumber Dana</td><td>:</td><td>Internal PT (ITB Asia Malang)</td></tr>
    <tr><td>Anggaran Dana Disetujui</td><td>:</td><td><b>${escHtml(formatIdr(sub.approved_budget_idr || 0))}</b></td></tr>
    <tr><td>Periode Pelaksanaan</td><td>:</td><td>1 Tahun (TA ${escHtml(academicYear)} &bull; ${escHtml(sub.implementation_year || 2026)})</td></tr>
    <tr><td>Mahasiswa Pembantu</td><td>:</td><td>${escHtml(studentsStr)}</td></tr>
  </table>
  <p>Demikian Surat Tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab sesuai ketentuan LP2M ITB Asia Malang.</p>
  <div class="ttd">
    <div>Malang, ${escHtml(stDate)}</div>
    <div>Ketua LP2M ITB Asia Malang,</div>
    <div style="height:64px;"></div>
    <div><b><u>Philip Faster Eka Adipraja, S.Pd., M.Kom., Ph.D</u></b></div>
    <div>NIDN. ${escHtml(nidnText)}</div>
  </div>
</body>
</html>`;

  deliverPrintableHtmlWindowOrDownload(
    html,
    `Surat_Tugas_${sub.submission_id || "MIRA"}.html`,
    "Jendela cetak diblokir peramban; izinkan pop-up untuk mencetak Surat Tugas.",
    onToast
  );
  archiveOfficialLetterIfLocal({
    letterType: "st_hibah",
    safeId: sub.submission_id || "MIRA",
    submissionId: sub.submission_id || "",
    html,
    academicYear,
    onToast,
    archiveAsAdmin: Boolean(opts?.archiveAsAdmin),
  });
}

export function openPrintableSkWindow(sub, onToast, signerNidn = "", opts = {}) {
  const isPkm = String(sub.domain || "").toLowerCase() === "pkm";
  const jenisStr = isPkm ? "Pengabdian kepada Masyarakat" : "Penelitian";
  const leaderInfo = resolveLeaderIdentityForLetter(sub);
  const membersStr = formatCoLecturersWithId(sub);
  const studentsStr = formatStudentMembersWithNim(sub);
  const { periodId, academicYear } = resolveOfficialLetterMeta(sub, opts?.schedule);
  const nidnText = resolveKetuaLp2mNidn(signerNidn);
  const skNo = sub.sk_number || "Belum diterbitkan";
  const skDate = sub.sk_date || new Date().toISOString().slice(0, 10);
  const t1Amt = Number(sub.t1_amount_idr || Math.round(Number(sub.approved_budget_idr || 0) * 0.7));
  const t2Amt = Number(sub.t2_amount_idr || Math.max(0, Number(sub.approved_budget_idr || 0) - t1Amt));
  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>SK Penetapan Hibah — ${escHtml(sub.submission_id)}</title>
<style>${A4_PORTRAIT_PRINT_CSS}</style>
</head>
<body>
  <div class="no-print" style="margin-bottom:14px;font-family:sans-serif;">
    <button type="button" onclick="window.print()" style="padding:8px 14px;font-weight:700;cursor:pointer;">Cetak / Simpan PDF SK Hibah (A4 Portrait)</button>
  </div>
  <div class="kop">
    <h1>LEMBAGA PENELITIAN DAN PENGABDIAN KEPADA MASYARAKAT (LP2M)</h1>
    <h1>INSTITUT TEKNOLOGI DAN BISNIS ASIA MALANG</h1>
    <p>Jl. Soekarno Hatta No. 1A Malang &bull; Laman: lp2m.asia.ac.id</p>
  </div>
  <div class="title-block">
    <h2>SURAT KEPUTUSAN PENETAPAN HIBAH ${isPkm ? "PENGABDIAN KEPADA MASYARAKAT" : "PENELITIAN"} INTERNAL</h2>
    <div>Nomor SK: <b>${escHtml(skNo)}</b></div>
    <div style="font-size:10.5pt;color:#334155;">Kode Usulan: ${escHtml(sub.submission_id)} &bull; ID Periode: ${escHtml(periodId)} &bull; TA ${escHtml(academicYear)}</div>
  </div>
  <p>Ketua LP2M Institut Teknologi dan Bisnis Asia Malang menetapkan penerima pendanaan Hibah Internal MIRA sebagai berikut:</p>
  <table class="lamp">
    <tbody>
      <tr><th width="210">Judul Kegiatan</th><td><b>${escHtml(sub.title || "-")}</b></td></tr>
      <tr><th>Ketua Pengusul</th><td><b>${escHtml(leaderInfo.name)}</b> (NIDN: ${escHtml(leaderInfo.nidn)}, Prodi: ${escHtml(leaderInfo.prodi)})</td></tr>
      <tr><th>Anggota Dosen</th><td>${escHtml(membersStr)}</td></tr>
      <tr><th>Anggota Mahasiswa</th><td>${escHtml(studentsStr)}</td></tr>
      <tr><th>Skema &amp; Bidang</th><td>${escHtml(sub.scheme_name || sub.grant_call_code || "-")} (${escHtml(jenisStr)})</td></tr>
      <tr><th>Nomor SK Hibah</th><td><b>${escHtml(skNo)}</b> (${escHtml(sub.sk_date || "-")})</td></tr>
      <tr><th>Nomor Kontrak Hibah</th><td><b>${escHtml(sub.contract_number || "Belum diterbitkan")}</b></td></tr>
      <tr><th>Nomor Surat Tugas (ST)</th><td><b>${escHtml(sub.st_number || "Belum diterbitkan")}</b> (${escHtml(sub.st_date || "-")})</td></tr>
      <tr><th>Pagu Disetujui WR I</th><td><b>${escHtml(formatIdr(sub.approved_budget_idr || 0))}</b> (Usulan awal: ${escHtml(formatIdr(sub.total_rab_idr || 0))})</td></tr>
      <tr><th>Termin 1 (70%)</th><td>${escHtml(formatIdr(t1Amt))} &mdash; Status: <b>${sub.t1_status === "disbursed" ? "Sudah Cair" : "Menunggu"}</b> ${sub.t1_transfer_date ? `(${escHtml(sub.t1_transfer_date)})` : ""}</td></tr>
      <tr><th>Termin 2 (30%)</th><td>${escHtml(formatIdr(t2Amt))} &mdash; Status: <b>${sub.t2_status === "disbursed" ? "Sudah Cair" : "Menunggu"}</b> ${sub.t2_transfer_date ? `(${escHtml(sub.t2_transfer_date)})` : ""}</td></tr>
    </tbody>
  </table>
  <div class="ttd">
    <div>Ditetapkan di: Malang</div>
    <div>Pada tanggal: ${escHtml(skDate)}</div>
    <div>Ketua LP2M ITB Asia Malang,</div>
    <div style="height:64px;"></div>
    <div><b><u>Philip Faster Eka Adipraja, S.Pd., M.Kom., Ph.D</u></b></div>
    <div>NIDN. ${escHtml(nidnText)}</div>
  </div>
</body>
</html>`;

  deliverPrintableHtmlWindowOrDownload(
    html,
    `SK_Hibah_${sub.submission_id || "MIRA"}.html`,
    "Jendela cetak diblokir peramban; izinkan pop-up untuk mencetak SK/Kontrak.",
    onToast
  );
  archiveOfficialLetterIfLocal({
    letterType: "sk_hibah",
    safeId: sub.submission_id || "MIRA",
    submissionId: sub.submission_id || "",
    html,
    academicYear,
    onToast,
    archiveAsAdmin: Boolean(opts?.archiveAsAdmin),
  });
}

export function openPrintableContractWindow(sub, onToast, signerNidn = "", opts = {}) {
  const isPkm = String(sub.domain || "").toLowerCase() === "pkm";
  const jenisStr = isPkm ? "Pengabdian kepada Masyarakat" : "Penelitian";
  const contractNo = sub.contract_number || "....../K.3/LP2M/ITB-ASIA/V/2026";
  const contractDate = sub.sk_date || sub.st_date || new Date().toISOString().slice(0, 10);
  const appBudget = Number(sub.approved_budget_idr || 0);
  const t1Amt = Number(sub.t1_amount_idr || Math.round(appBudget * 0.7));
  const t2Amt = Number(sub.t2_amount_idr || Math.max(0, appBudget - t1Amt));
  const leaderInfo = resolveLeaderIdentityForLetter(sub);
  const membersStr = formatCoLecturersWithId(sub);
  const studentsStr = formatStudentMembersWithNim(sub);
  const { periodId, academicYear } = resolveOfficialLetterMeta(sub, opts?.schedule);
  const nidnText = resolveKetuaLp2mNidn(signerNidn);
  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Kontrak ${escHtml(jenisStr)} — ${escHtml(sub.submission_id)}</title>
<style>${A4_PORTRAIT_PRINT_CSS}</style>
</head>
<body>
  <div class="no-print" style="margin-bottom:14px;font-family:sans-serif;">
    <button type="button" onclick="window.print()" style="padding:8px 14px;font-weight:700;cursor:pointer;">Cetak / Simpan PDF Kontrak ${escHtml(jenisStr)} (A4 Portrait)</button>
  </div>
  <div class="kop">
    <h1>LEMBAGA PENELITIAN DAN PENGABDIAN KEPADA MASYARAKAT (LP2M)</h1>
    <h1>INSTITUT TEKNOLOGI DAN BISNIS ASIA MALANG</h1>
    <p>Jl. Soekarno Hatta No. 1A Malang &bull; Laman: lp2m.asia.ac.id</p>
  </div>
  <div class="title-block">
    <h2>SURAT PERJANJIAN PELAKSANAAN HIBAH ${isPkm ? "PENGABDIAN KEPADA MASYARAKAT" : "PENELITIAN"} INTERNAL</h2>
    <div>Nomor Kontrak: <b>${escHtml(contractNo)}</b></div>
    <div style="font-size:10.5pt;color:#334155;">Nomor SK Penetapan: ${escHtml(sub.sk_number || "-")} &bull; ID Periode: ${escHtml(periodId)} &bull; TA ${escHtml(academicYear)} &bull; Tanggal: ${escHtml(contractDate)}</div>
  </div>
  <p>Pada hari ini tanggal <b>${escHtml(contractDate)}</b>, bertempat di LP2M Institut Teknologi dan Bisnis Asia Malang, dibuat perjanjian pelaksanaan hibah internal antara:</p>
  <table class="meta">
    <tr><td width="190">PIHAK PERTAMA</td><td width="16">:</td><td><b>Philip Faster Eka Adipraja, S.Pd., M.Kom., Ph.D</b></td></tr>
    <tr><td>Jabatan</td><td>:</td><td>Ketua LP2M ITB Asia Malang</td></tr>
    <tr><td>NIDN</td><td>:</td><td>${escHtml(nidnText)}</td></tr>
    <tr><td>PIHAK KEDUA (Ketua)</td><td>:</td><td><b>${escHtml(leaderInfo.name)}</b></td></tr>
    <tr><td>NIDN</td><td>:</td><td>${escHtml(leaderInfo.nidn)}</td></tr>
    <tr><td>Program Studi</td><td>:</td><td>${escHtml(leaderInfo.prodi)}</td></tr>
    <tr><td>Anggota Tim</td><td>:</td><td>${escHtml(membersStr)}</td></tr>
    <tr><td>Anggota Mahasiswa</td><td>:</td><td>${escHtml(studentsStr)}</td></tr>
    <tr><td>Judul Kegiatan</td><td>:</td><td><b>${escHtml(sub.title || "-")}</b></td></tr>
    <tr><td>Skema &amp; Bidang</td><td>:</td><td>${escHtml(sub.scheme_name || sub.grant_call_code || "-")} (${escHtml(jenisStr)})</td></tr>
    <tr><td>Nilai Kontrak Disetujui</td><td>:</td><td><b>${escHtml(formatIdr(appBudget))}</b></td></tr>
    <tr><td>Mekanisme Pencairan</td><td>:</td><td>Termin I (70%): <b>${escHtml(formatIdr(t1Amt))}</b> &bull; Termin II (30% setelah verifikasi luaran): <b>${escHtml(formatIdr(t2Amt))}</b></td></tr>
    <tr><td>Target Luaran Wajib</td><td>:</td><td>${escHtml(sub.target_output_type || sub.scheme_target_output || "-")}</td></tr>
  </table>
  <p>PIHAK KEDUA berkewajiban melaksanakan kegiatan sesuai proposal yang disetujui, mengisi logbook, mengikuti Monev &amp; Seminar Hasil, serta menyerahkan laporan akhir, SPJ 100%, dan luaran wajib sesuai jadwal siklus LP2M.</p>
  <div class="ttd-grid">
    <div class="ttd-box">
      <div>PIHAK PERTAMA,<br/>Ketua LP2M ITB Asia Malang</div>
      <div style="height:64px;"></div>
      <div><b><u>Philip Faster Eka Adipraja, S.Pd., M.Kom., Ph.D</u></b><br/>NIDN. ${escHtml(nidnText)}</div>
    </div>
    <div class="ttd-box">
      <div>PIHAK KEDUA,<br/>Ketua Pelaksana Hibah</div>
      <div style="height:64px;"></div>
      <div><b><u>${escHtml(leaderInfo.name)}</u></b><br/>NIDN. ${escHtml(leaderInfo.nidn)}</div>
    </div>
  </div>
</body>
</html>`;

  deliverPrintableHtmlWindowOrDownload(
    html,
    `Kontrak_Hibah_${sub.submission_id || "MIRA"}.html`,
    "Jendela cetak diblokir peramban; izinkan pop-up untuk mencetak Kontrak Penelitian.",
    onToast
  );
  archiveOfficialLetterIfLocal({
    letterType: "kontrak_hibah",
    safeId: sub.submission_id || "MIRA",
    submissionId: sub.submission_id || "",
    html,
    academicYear,
    onToast,
    archiveAsAdmin: Boolean(opts?.archiveAsAdmin),
  });
}

export function renderAdminValidationDisbursement(container, ctx) {
  const { authAdapter, catalog, state, onToast } = ctx;
  if (!authAdapter?.isAdmin()) {
    container.innerHTML = renderAdminBlockedCardHtml();
    return;
  }

  const wfSubs = loadWorkflowSubmissions(catalog);
  const decidedSubs = wfSubs.filter((s) => {
    const wf = String(s.workflow_state || "").toLowerCase();
    return wf === "rejected" || ADMIN_FUNDED_STATES.has(wf);
  });

  const valAdmState = (state.adminValDisb = state.adminValDisb || {
    filter: "all",
    search: "",
    editSubId: null,
  });

  const filtered = decidedSubs.filter((s) => {
    const wf = String(s.workflow_state || "").toLowerCase();
    const isFunded = ADMIN_FUNDED_STATES.has(wf);
    const t1Paid = String(s.t1_status || "").toLowerCase() === "disbursed";
    const t2Paid = String(s.t2_status || "").toLowerCase() === "disbursed";
    if (valAdmState.filter === "funded" && !isFunded) return false;
    if (valAdmState.filter === "rejected" && wf !== "rejected") return false;
    if (valAdmState.filter === "unpaid_t1" && (!isFunded || t1Paid)) return false;
    if (valAdmState.filter === "unpaid_t2" && (!isFunded || t2Paid)) return false;
    if (valAdmState.search.trim()) {
      const q = valAdmState.search.trim().toLowerCase();
      if (!`${s.title || ""} ${s.leader?.name || ""} ${s.sk_number || ""} ${s.contract_number || ""}`.toLowerCase().includes(q)) {
        return false;
      }
    }
    return true;
  });

  const editSub = valAdmState.editSubId ? decidedSubs.find((s) => s.submission_id === valAdmState.editSubId) : null;
  const fundedCount = decidedSubs.filter((s) => ADMIN_FUNDED_STATES.has(String(s.workflow_state || "").toLowerCase())).length;
  const rejectedCount = decidedSubs.filter((s) => s.workflow_state === "rejected").length;
  const totalApprovedSum = decidedSubs
    .filter((s) => ADMIN_FUNDED_STATES.has(String(s.workflow_state || "").toLowerCase()))
    .reduce((acc, s) => acc + Math.max(0, Number(s.approved_budget_idr || 0)), 0);

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${svgIcon("shield")} Validasi WR I, SK/Kontrak &amp; Pencairan Termin (70% / 30%)</h2>
          <p class="card-subtitle">Kelola keputusan pendanaan WR I (Didanai &amp; Tidak Didanai beserta alasan), terbitkan No. SK &amp; Kontrak, cetak ringkasan SK, dan catat bukti transfer Termin 1 (70%) &amp; Termin II (30%).</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-adm-export-val-xls">${svgIcon("download")} Ekspor Rekap Pendanaan &amp; Termin (.xls)</button>
      </div>

      <div class="grid-3" style="margin-bottom:16px;">
        <div class="kpi-card green">
          <div class="kpi-label">Usulan Didanai WR I</div>
          <div class="kpi-value">${escHtml(fundedCount)}</div>
          <div class="kpi-sub">Total pagu: ${escHtml(formatIdr(totalApprovedSum))}</div>
        </div>
        <div class="kpi-card warn">
          <div class="kpi-label">Usulan Tidak Didanai WR I</div>
          <div class="kpi-value">${escHtml(rejectedCount)}</div>
          <div class="kpi-sub">Disertai alasan keputusan WR I</div>
        </div>
        <div class="kpi-card gold">
          <div class="kpi-label">Menunggu Pencairan T1 / T2</div>
          <div class="kpi-value">${escHtml(decidedSubs.filter((s) => ADMIN_FUNDED_STATES.has(s.workflow_state) && (s.t1_status !== "disbursed" || s.t2_status !== "disbursed")).length)}</div>
          <div class="kpi-sub">Usulan aktif memerlukan proses termin</div>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px;">
        ${[
          ["all", `Semua Keputusan (${decidedSubs.length})`],
          ["funded", `Didanai (${fundedCount})`],
          ["rejected", `Tidak Didanai (${rejectedCount})`],
          ["unpaid_t1", "Belum Cair T1 (70%)"],
          ["unpaid_t2", "Belum Cair Termin II (30%)"],
        ]
          .map(
            ([fk, fl]) =>
              `<button type="button" class="btn btn-sm ${valAdmState.filter === fk ? "btn-primary" : "btn-outline"}" data-adm-val-filter="${fk}">${escHtml(fl)}</button>`
          )
          .join("")}
        <label class="sr-only" for="adm-val-search">Cari usulan, ketua, atau nomor SK</label>
        <input type="search" class="form-control" style="max-width:280px;margin-left:auto;" id="adm-val-search" value="${escHtml(valAdmState.search)}" placeholder="Cari judul, ketua, atau No. SK..." />
      </div>

      <div class="table-wrap">
        <table class="mira-table">
          <thead>
            <tr>
              <th>Skema &amp; Tahun</th>
              <th>Judul &amp; Ketua</th>
              <th>Keputusan &amp; Alasan WR I</th>
              <th>Pagu Usulan vs Disetujui</th>
              <th>Termin 1 (70%)</th>
              <th>Termin II (30%)</th>
              <th>SK &amp; Kontrak</th>
              <th>Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${
              filtered.length === 0
                ? `<tr><td colspan="8"><div class="empty-state-box"><p>Belum ada keputusan Validasi WR I yang sesuai dengan filter saat ini.</p></div></td></tr>`
                : filtered
                    .map((s) => {
                      const wfState = String(s.workflow_state || "").toLowerCase();
                      const isFunded = ADMIN_FUNDED_STATES.has(wfState);
                      const appBudget = Number(s.approved_budget_idr || 0);
                      const t1Amt = Number(s.t1_amount_idr || Math.round(appBudget * 0.7));
                      const t2Amt = Number(s.t2_amount_idr || Math.max(0, appBudget - t1Amt));
                      const t1Paid = String(s.t1_status || "").toLowerCase() === "disbursed";
                      const t2Paid = String(s.t2_status || "").toLowerCase() === "disbursed";
                      const t2Ready = wfState === "output_verified";
                      return `
                        <tr>
                          <td><b>${escHtml(s.grant_call_code || "-")}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(s.implementation_year || s.proposal_year || 2026)}</div></td>
                          <td><b>${escHtml(s.title || "-")}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(s.leader?.name || "-")}</div></td>
                          <td>
                            <div style="display:flex;gap:4px;flex-wrap:wrap;align-items:center;">
                              <span class="badge ${isFunded ? "badge-green" : "badge-red"}">${isFunded ? "Didanai" : "Tidak Didanai"}</span>
                              ${wfState !== "funded" && wfState !== "rejected" ? `<span class="badge ${wfState === "closed" ? "badge-green" : wfState === "output_verified" ? "badge-blue" : "badge-slate"}">${escHtml(formatAdminWfLabel(wfState))}</span>` : ""}
                            </div>
                            <div style="font-size:12px;color:var(--text-secondary);margin-top:4px;">${escHtml(s.decision_reason || s.decision_notes || "-")}</div>
                          </td>
                          <td>
                            <div style="font-size:12px;color:var(--text-muted);">Usulan: ${escHtml(formatIdr(s.total_rab_idr || 0))}</div>
                            <b>Disetujui: ${escHtml(formatIdr(appBudget))}</b>
                          </td>
                          <td>
                            ${
                              isFunded
                                ? `<div><b>${escHtml(formatIdr(t1Amt))}</b></div>
                                   <span class="badge ${t1Paid ? "badge-green" : "badge-gold"}">${t1Paid ? "Sudah Cair" : "Menunggu"}</span>
                                   <div style="margin-top:4px;">${renderProofCellHtml(s.t1_proof_url, "Bukti T1")}</div>`
                                : "-"
                            }
                          </td>
                          <td>
                            ${
                              isFunded
                                ? `<div><b>${escHtml(formatIdr(t2Amt))}</b></div>
                                   <span class="badge ${t2Paid ? "badge-green" : "badge-slate"}">${t2Paid ? "Sudah Cair" : "Menunggu"}</span>
                                   <div style="margin-top:4px;">${renderProofCellHtml(s.t2_proof_url, "Bukti T2")}</div>`
                                : "-"
                            }
                          </td>
                          <td>
                            ${
                              isFunded
                                ? `<div style="font-size:12px;">SK: <b>${escHtml(s.sk_number || "-")}</b></div>
                                   <div style="font-size:12px;">Kontrak: <b>${escHtml(s.contract_number || "-")}</b></div>
                                   <div style="font-size:12px;">ST: <b>${escHtml(s.st_number || "-")}</b></div>`
                                : "-"
                            }
                          </td>
                          <td>
                            ${
                              isFunded
                                ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">
                                     <button type="button" class="btn btn-primary btn-sm" data-adm-edit-disb="${escHtml(s.submission_id)}">${svgIcon("sliders")} Kelola SK, ST &amp; Termin</button>
                                     ${
                                       !t2Paid
                                         ? t2Ready
                                           ? `<button type="button" class="btn btn-primary btn-sm" data-adm-disburse-t2="${escHtml(s.submission_id)}">${svgIcon("check-circle")} Cairkan Termin II (30%)</button>`
                                           : `<button type="button" class="btn btn-outline btn-sm" data-adm-disburse-t2="${escHtml(s.submission_id)}" disabled aria-disabled="true" title="Menunggu Verifikasi Luaran (Tahap 6)">${svgIcon("lock")} Cairkan Termin II (30%)</button><span class="badge badge-slate" style="align-self:center;">Menunggu Verifikasi Luaran (Tahap 6)</span>`
                                         : `<span class="badge badge-green">Siklus Selesai (Closed)</span>`
                                     }
                                     <button type="button" class="btn btn-outline btn-sm" data-adm-print-sk="${escHtml(s.submission_id)}">${svgIcon("printer")} Cetak SK / Ringkasan</button>
                                     <button type="button" class="btn btn-outline btn-sm" data-adm-print-st="${escHtml(s.submission_id)}">${svgIcon("printer")} Cetak ST Penelitian/PkM</button>
                                     <button type="button" class="btn btn-outline btn-sm" data-adm-print-contract="${escHtml(s.submission_id)}">${svgIcon("printer")} Cetak Kontrak</button>
                                   </div>`
                                : `<span style="font-size:12px;color:var(--text-muted);">Selesai (Tidak Didanai)</span>`
                            }
                          </td>
                        </tr>`;
                    })
                    .join("")
            }
          </tbody>
        </table>
      </div>
    </div>

    ${
      editSub
        ? `<div class="mira-modal-backdrop" id="adm-disb-backdrop">
             <div class="mira-modal" role="dialog" aria-modal="true" aria-labelledby="adm-disb-title">
               <div class="mira-modal-header">
                 <h3 class="mira-modal-title" id="adm-disb-title">Kelola SK, Kontrak &amp; Pencairan Termin</h3>
                 <button type="button" class="mira-modal-close" id="btn-adm-disb-close" aria-label="Tutup dialog">${svgIcon("x")}</button>
               </div>
               <form id="form-adm-disb">
                 <div class="mira-modal-body" style="max-height:72vh;overflow-y:auto;">
                   <p style="margin:0 0 10px;font-weight:700;color:var(--bima-navy);">${escHtml(editSub.title)}</p>
                   <div class="grid-3" style="margin-bottom:12px;">
                     <div class="form-group" style="margin-bottom:0;">
                       <label class="form-label" for="adm-disb-sk">No. SK Hibah</label>
                       <input type="text" class="form-control" id="adm-disb-sk" value="${escHtml(editSub.sk_number || "")}" placeholder="SK-LP2M/2026/..." />
                     </div>
                     <div class="form-group" style="margin-bottom:0;">
                       <label class="form-label" for="adm-disb-contract">No. Kontrak Hibah</label>
                       <input type="text" class="form-control" id="adm-disb-contract" value="${escHtml(editSub.contract_number || "")}" placeholder="KONTRAK-LP2M/2026/..." />
                     </div>
                     <div class="form-group" style="margin-bottom:0;">
                       <label class="form-label" for="adm-disb-sk-date">Tanggal SK / Kontrak</label>
                       <input type="date" class="form-control" id="adm-disb-sk-date" value="${escHtml(editSub.sk_date || "")}" />
                     </div>
                   </div>
                   <div class="grid-3" style="margin-bottom:12px;">
                     <div class="form-group" style="margin-bottom:0;">
                       <label class="form-label" for="adm-disb-st-number">No. Surat Tugas (ST) Penelitian/PkM</label>
                       <input type="text" class="form-control" id="adm-disb-st-number" value="${escHtml(editSub.st_number || "")}" placeholder="0320/C.3/LP2M/ITB-ASIA/V/2026" />
                     </div>
                     <div class="form-group" style="margin-bottom:0;">
                       <label class="form-label" for="adm-disb-st-date">Tanggal Surat Tugas</label>
                       <input type="date" class="form-control" id="adm-disb-st-date" value="${escHtml(editSub.st_date || "")}" />
                     </div>
                     <div class="form-group" style="margin-bottom:0;">
                       <label class="form-label" for="adm-disb-signer-nidn">NIDN Penandatangan ST (Opsional untuk Cetak)</label>
                       <input type="text" class="form-control" id="adm-disb-signer-nidn" value="${escHtml(state.admSignerNidn || "")}" placeholder="Kosongkan atau isi saat cetak" />
                     </div>
                   </div>

                   <div class="mira-dossier-box" style="margin-bottom:10px;">
                     <strong style="display:block;margin-bottom:8px;color:var(--bima-navy);">Termin 1 (70% &mdash; ${escHtml(formatIdr(editSub.t1_amount_idr || Math.round(Number(editSub.approved_budget_idr || 0) * 0.7)))})</strong>
                     <div class="grid-2" style="margin-bottom:8px;">
                       <div class="form-group" style="margin-bottom:0;">
                         <label class="form-label" for="adm-disb-t1-status">Status Termin 1</label>
                         <select class="form-select" id="adm-disb-t1-status">
                           <option value="pending" ${editSub.t1_status !== "disbursed" ? "selected" : ""}>Menunggu</option>
                           <option value="disbursed" ${editSub.t1_status === "disbursed" ? "selected" : ""}>Sudah Cair</option>
                         </select>
                       </div>
                       <div class="form-group" style="margin-bottom:0;">
                         <label class="form-label" for="adm-disb-t1-date">Tanggal Transfer T1</label>
                         <input type="date" class="form-control" id="adm-disb-t1-date" value="${escHtml(editSub.t1_transfer_date || "")}" />
                       </div>
                     </div>
                     <div class="form-group" style="margin-bottom:0;">
                       <label class="form-label" for="adm-disb-t1-proof">Tautan (https://) atau Nama Berkas Bukti Transfer T1</label>
                       <input type="text" class="form-control" id="adm-disb-t1-proof" value="${escHtml(editSub.t1_proof_url || "")}" placeholder="https://drive.google.com/... atau Bukti_Transfer_T1.pdf" />
                     </div>
                   </div>

                   <div class="mira-dossier-box" style="margin-bottom:0;">
                     ${(() => {
                       const editWf = String(editSub.workflow_state || "").toLowerCase();
                       const editT2Allowed = ["output_verified", "disbursed_t2", "closed"].includes(editWf);
                       return `
                     <strong style="display:block;margin-bottom:8px;color:var(--bima-navy);">Termin II (30% &mdash; ${escHtml(formatIdr(editSub.t2_amount_idr || Math.max(0, Number(editSub.approved_budget_idr || 0) - Math.round(Number(editSub.approved_budget_idr || 0) * 0.7))))})</strong>
                     ${!editT2Allowed ? `<div class="alert alert-warning" style="margin-bottom:8px;">Terkunci: Menunggu Verifikasi Luaran (Tahap 6) sebelum Termin II (30%) dapat dicairkan.</div>` : ""}
                     <div class="grid-2" style="margin-bottom:8px;">
                       <div class="form-group" style="margin-bottom:0;">
                         <label class="form-label" for="adm-disb-t2-status">Status Termin II (30%)</label>
                         <select class="form-select" id="adm-disb-t2-status" ${!editT2Allowed ? "disabled aria-disabled=\"true\"" : ""}>
                           <option value="pending" ${editSub.t2_status !== "disbursed" ? "selected" : ""}>Menunggu</option>
                           <option value="disbursed" ${editSub.t2_status === "disbursed" ? "selected" : ""}>Sudah Cair</option>
                         </select>
                       </div>
                       <div class="form-group" style="margin-bottom:0;">
                         <label class="form-label" for="adm-disb-t2-date">Tanggal Transfer T2</label>
                         <input type="date" class="form-control" id="adm-disb-t2-date" value="${escHtml(editSub.t2_transfer_date || "")}" ${!editT2Allowed ? "disabled" : ""} />
                       </div>
                     </div>
                     <div class="form-group" style="margin-bottom:0;">
                       <label class="form-label" for="adm-disb-t2-proof">Tautan (https://) atau Nama Berkas Bukti Transfer T2</label>
                       <input type="text" class="form-control" id="adm-disb-t2-proof" value="${escHtml(editSub.t2_proof_url || "")}" placeholder="https://drive.google.com/... atau Bukti_Transfer_T2.pdf" ${!editT2Allowed ? "disabled" : ""} />
                     </div>`;
                     })()}
                   </div>
                 </div>
                 <div class="mira-modal-footer">
                   <button type="button" class="btn btn-outline btn-sm" id="btn-adm-disb-cancel">Batal</button>
                   <button type="submit" class="btn btn-primary btn-sm">${svgIcon("save")} Simpan SK &amp; Pencairan Termin</button>
                 </div>
               </form>
             </div>
           </div>`
        : ""
    }
  `;

  const rerender = () => renderAdminValidationDisbursement(container, ctx);

  if (state._admEscHandler && typeof document !== "undefined") {
    document.removeEventListener("keydown", state._admEscHandler);
    state._admEscHandler = null;
  }
  if (editSub && typeof document !== "undefined") {
    state._admEscHandler = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        valAdmState.editSubId = null;
        document.removeEventListener("keydown", state._admEscHandler);
        state._admEscHandler = null;
        rerender();
      }
    };
    document.addEventListener("keydown", state._admEscHandler);
    container.querySelector("#adm-disb-sk")?.focus();
  }

  container.querySelectorAll("[data-adm-val-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      valAdmState.filter = btn.getAttribute("data-adm-val-filter") || "all";
      rerender();
    });
  });

  container.querySelector("#adm-val-search")?.addEventListener("input", (e) => {
    valAdmState.search = e.target.value;
    rerender();
    const inp = container.querySelector("#adm-val-search");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });

  container.querySelectorAll("[data-adm-edit-disb]").forEach((btn) => {
    btn.addEventListener("click", () => {
      valAdmState.editSubId = btn.getAttribute("data-adm-edit-disb");
      rerender();
    });
  });

  container.querySelectorAll("[data-adm-disburse-t2]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const sid = btn.getAttribute("data-adm-disburse-t2");
      const target = decidedSubs.find((s) => s.submission_id === sid);
      if (!target) return;
      if (String(target.workflow_state || "").toLowerCase() !== "output_verified") {
        onToast("Termin II (30%) terkunci: Menunggu Verifikasi Luaran (Tahap 6).", true);
        return;
      }
      btn.disabled = true;
      try {
        const todayIso = new Date().toISOString().slice(0, 10);
        const contractData = {
          submission_id: target.submission_id,
          t2_status: "disbursed",
          t2_transfer_date: target.t2_transfer_date || todayIso,
          t2_proof_url: target.t2_proof_url || "",
          workflow_state: "closed",
        };
        applyContractDisbursementToSubmission(target.submission_id, contractData, catalog);
        await syncWorkflowToLocalServer("/api/local/save-disbursement", contractData);
        onToast(`Pencairan Termin II (30%) untuk '${target.title || sid}' berhasil dicatat. Siklus hibah selesai (Closed).`);
        rerender();
      } catch (err) {
        btn.disabled = false;
        onToast(err?.message || "Gagal mencatat pencairan Termin II (30%).", true);
      }
    });
  });

  container.querySelectorAll("[data-adm-print-sk]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sid = btn.getAttribute("data-adm-print-sk");
      const target = decidedSubs.find((s) => s.submission_id === sid);
      if (target) {
        openPrintableSkWindow(target, onToast, state.admSignerNidn || "", {
          archiveAsAdmin: true,
          schedule: loadCycleSchedule(catalog),
        });
      }
    });
  });

  container.querySelectorAll("[data-adm-print-st]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sid = btn.getAttribute("data-adm-print-st");
      const target = decidedSubs.find((s) => s.submission_id === sid);
      if (target) {
        openPrintableStPenelitianWindow(target, onToast, state.admSignerNidn || "", {
          archiveAsAdmin: true,
          schedule: loadCycleSchedule(catalog),
        });
      }
    });
  });

  container.querySelectorAll("[data-adm-print-contract]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sid = btn.getAttribute("data-adm-print-contract");
      const target = decidedSubs.find((s) => s.submission_id === sid);
      if (target) {
        openPrintableContractWindow(target, onToast, state.admSignerNidn || "", {
          archiveAsAdmin: true,
          schedule: loadCycleSchedule(catalog),
        });
      }
    });
  });

  const closeDisbModal = () => {
    valAdmState.editSubId = null;
    rerender();
  };
  container.querySelector("#btn-adm-disb-close")?.addEventListener("click", closeDisbModal);
  container.querySelector("#btn-adm-disb-cancel")?.addEventListener("click", closeDisbModal);
  container.querySelector("#adm-disb-backdrop")?.addEventListener("click", (e) => {
    if (e.target?.id === "adm-disb-backdrop") closeDisbModal();
  });

  container.querySelector("#form-adm-disb")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!editSub) return;
    const t1ProofChk = validateProofInput(container.querySelector("#adm-disb-t1-proof")?.value || "");
    if (!t1ProofChk.ok) {
      onToast(t1ProofChk.error, true);
      return;
    }
    const t2ProofChk = validateProofInput(container.querySelector("#adm-disb-t2-proof")?.value || "");
    if (!t2ProofChk.ok) {
      onToast(t2ProofChk.error, true);
      return;
    }

    const signerNidnVal = container.querySelector("#adm-disb-signer-nidn")?.value?.trim() || "";
    if (signerNidnVal) state.admSignerNidn = signerNidnVal;

    const t2StatusVal = container.querySelector("#adm-disb-t2-status")?.value || "pending";
    const curEditWf = String(editSub.workflow_state || "").toLowerCase();
    if (t2StatusVal === "disbursed" && !["output_verified", "disbursed_t2", "closed"].includes(curEditWf)) {
      onToast("Termin II (30%) terkunci: Menunggu Verifikasi Luaran (Tahap 6) terlebih dahulu.", true);
      return;
    }
    const contractData = {
      submission_id: editSub.submission_id,
      sk_number: container.querySelector("#adm-disb-sk")?.value?.trim() || "",
      contract_number: container.querySelector("#adm-disb-contract")?.value?.trim() || "",
      sk_date: container.querySelector("#adm-disb-sk-date")?.value?.trim() || "",
      st_number: container.querySelector("#adm-disb-st-number")?.value?.trim() || "",
      st_date: container.querySelector("#adm-disb-st-date")?.value?.trim() || "",
      t1_status: container.querySelector("#adm-disb-t1-status")?.value || "pending",
      t1_transfer_date: container.querySelector("#adm-disb-t1-date")?.value?.trim() || "",
      t1_proof_url: t1ProofChk.value,
      t2_status: t2StatusVal,
      t2_transfer_date: container.querySelector("#adm-disb-t2-date")?.value?.trim() || "",
      t2_proof_url: t2ProofChk.value,
      ...(t2StatusVal === "disbursed" && ["output_verified", "disbursed_t2", "closed"].includes(curEditWf)
        ? { workflow_state: "closed" }
        : {}),
    };

    applyContractDisbursementToSubmission(editSub.submission_id, contractData, catalog);
    await syncWorkflowToLocalServer("/api/local/save-disbursement", contractData);
    valAdmState.editSubId = null;
    onToast("Data SK, Kontrak & Pencairan Termin berhasil disimpan dan disinkronkan ke Beranda Dosen.");
    rerender();
  });

  container.querySelector("#btn-adm-export-val-xls")?.addEventListener("click", () => {
    downloadExcelXmlTable({
      filename: `Rekap_Validasi_WRI_Termin_MIRA_${new Date().toISOString().slice(0, 10)}.xls`,
      sheetName: "Validasi_Termin",
      headers: [
        "Kode Usulan",
        "Skema",
        "Tahun",
        "Judul",
        "Ketua",
        "Keputusan WR I",
        "Alasan Keputusan",
        "Pagu Usulan (Rp)",
        "Pagu Disetujui (Rp)",
        "No. SK",
        "No. Kontrak",
        "T1 (70%)",
        "Status T1",
        "Bukti T1",
        "T2 (30%)",
        "Status T2",
        "Bukti T2",
      ],
      rows: filtered.map((s) => {
        const isFunded = ADMIN_FUNDED_STATES.has(String(s.workflow_state || "").toLowerCase());
        const appB = Number(s.approved_budget_idr || 0);
        const t1A = Number(s.t1_amount_idr || Math.round(appB * 0.7));
        const t2A = Number(s.t2_amount_idr || Math.max(0, appB - t1A));
        return [
          s.submission_id,
          s.grant_call_code || "-",
          String(s.implementation_year || s.proposal_year || 2026),
          s.title || "-",
          s.leader?.name || "-",
          isFunded ? "Didanai" : "Tidak Didanai",
          s.decision_reason || s.decision_notes || "-",
          String(Math.round(Number(s.total_rab_idr || 0))),
          String(Math.round(appB)),
          s.sk_number || "-",
          s.contract_number || "-",
          String(isFunded ? t1A : 0),
          isFunded ? (s.t1_status === "disbursed" ? "Sudah Cair" : "Menunggu") : "-",
          s.t1_proof_url || "-",
          String(isFunded ? t2A : 0),
          isFunded ? (s.t2_status === "disbursed" ? "Sudah Cair" : "Menunggu") : "-",
          s.t2_proof_url || "-",
        ];
      }),
    });
    onToast(`Rekap Validasi WR I & Termin (${filtered.length} baris) berhasil diekspor ke Excel (.xls).`);
  });
}

export function openPrintableReviewerSkWindow({
  stageLabel = "Penilaian",
  stageKey = "proposal",
  decree = {},
  reviewersList = [],
  focusAreas = {},
  signerNidn = "",
  periodId = "",
  academicYear = "",
  onToast,
  archiveAsAdmin = false,
} = {}) {
  const skNo = decree?.sk_number || "....../E.1/LP2M/ITB-ASIA/V/2026";
  const skDate = decree?.sk_date || new Date().toISOString().slice(0, 10);
  const sched = loadCycleSchedule();
  const effPeriodId = String(periodId || sched?.period_id || "003").trim();
  const effAcadYear = String(academicYear || sched?.academic_year || "2026/2027").trim();
  const nidnText = resolveKetuaLp2mNidn(signerNidn);
  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>SK Reviewer ${escHtml(stageLabel)} — ${escHtml(skNo)}</title>
<style>${A4_PORTRAIT_PRINT_CSS}</style>
</head>
<body>
  <div class="no-print" style="margin-bottom:14px;font-family:sans-serif;">
    <button type="button" onclick="window.print()" style="padding:8px 14px;font-weight:700;cursor:pointer;">Cetak / Simpan PDF SK Reviewer (2 Halaman A4 Portrait)</button>
  </div>
  <div class="kop">
    <h1>LEMBAGA PENELITIAN DAN PENGABDIAN KEPADA MASYARAKAT (LP2M)</h1>
    <h1>INSTITUT TEKNOLOGI DAN BISNIS ASIA MALANG</h1>
    <p>Jl. Soekarno Hatta No. 1A Malang &bull; Laman: lp2m.asia.ac.id</p>
  </div>
  <div class="center" style="margin-bottom:14px;">
    <b>KEPUTUSAN KETUA LP2M INSTITUT TEKNOLOGI DAN BISNIS ASIA MALANG</b><br/>
    <b>NOMOR: ${escHtml(skNo)}</b><br/>
    <span style="font-size:10.5pt;color:#334155;">ID Periode: <b>${escHtml(effPeriodId)}</b> &bull; Periode TA: <b>${escHtml(effAcadYear)}</b></span><br/>
    <span>TENTANG</span><br/>
    <b>PENETAPAN TIM REVIEWER HIBAH INTERNAL TAHAP ${escHtml(stageLabel.toUpperCase())}</b>
  </div>
  <p><b>Menimbang:</b> Bahwa untuk menjamin mutu pelaksanaan hibah internal penelitian dan pengabdian kepada masyarakat di lingkungan ITB Asia Malang pada Periode TA ${escHtml(effAcadYear)} (ID Periode ${escHtml(effPeriodId)}) tahap ${escHtml(stageLabel)}, perlu ditetapkan Tim Reviewer melalui Surat Keputusan Ketua LP2M.</p>
  <p><b>Mengingat:</b> Statuta ITB Asia Malang, Renstra Penelitian dan PkM ITB Asia Malang 2025–2040, serta Panduan Hibah Internal MIRA LP2M.</p>
  <div class="center" style="margin:10px 0;"><b>MEMUTUSKAN</b></div>
  <p><b>Kesatu:</b> Menetapkan nama-nama dosen sebagaimana tercantum pada Lampiran Surat Keputusan ini sebagai Tim Reviewer Tahap ${escHtml(stageLabel)} Periode TA ${escHtml(effAcadYear)}.</p>
  <p><b>Kedua:</b> Tim Reviewer bertugas melaksanakan penilaian objektif secara daring/luring menggunakan borang resmi MIRA serta menyampaikan catatan konstruktif kepada LP2M.</p>
  <p><b>Ketiga:</b> Keputusan ini berlaku sejak tanggal ditetapkan.</p>
  <div class="ttd">
    <div>Ditetapkan di: Malang</div>
    <div>Pada tanggal: ${escHtml(skDate)}</div>
    <div>Ketua LP2M ITB Asia Malang,</div>
    <div style="height:60px;"></div>
    <div><b><u>Philip Faster Eka Adipraja, S.Pd., M.Kom., Ph.D</u></b></div>
    <div>NIDN. ${escHtml(nidnText)}</div>
  </div>

  <div class="page-break">
    <div style="margin-bottom:10px;">
      <b>LAMPIRAN KEPUTUSAN KETUA LP2M ITB ASIA MALANG</b><br/>
      Nomor: <b>${escHtml(skNo)}</b> &bull; Tanggal: <b>${escHtml(skDate)}</b><br/>
      ID Periode: <b>${escHtml(effPeriodId)}</b> &bull; Periode TA: <b>${escHtml(effAcadYear)}</b> &bull; Daftar Reviewer Tahap ${escHtml(stageLabel)}
    </div>
    <table class="lamp">
      <thead><tr><th width="36">No</th><th>Nama Reviewer</th><th width="130">NIDN / NUPTK</th><th>Program Studi / Fakultas</th><th>Bidang Fokus</th></tr></thead>
      <tbody>
        ${
          reviewersList.length === 0
            ? `<tr><td colspan="5">Belum ada reviewer dipilih pada SK ini.</td></tr>`
            : reviewersList
                .map((r, i) => {
                  const idRec = lookupLecturerIdentity(r);
                  const revId = resolvePersonNidnOrNuptk(r) || idRec?.nidn || idRec?.nuptk || "-";
                  const revProdi = idRec?.prodi || r.prodi || "-";
                  return `<tr>
                    <td>${i + 1}</td>
                    <td><b>${escHtml(idRec?.display_name || r.name)}</b></td>
                    <td>${escHtml(revId)}</td>
                    <td>${escHtml(revProdi)} (${escHtml(r.fakultas || "-")})</td>
                    <td>${escHtml(focusAreas?.[r.key] || r.focus_area || resolveLecturerClusterClient(r))}</td>
                  </tr>`;
                })
                .join("")
        }
      </tbody>
    </table>
  </div>
</body>
</html>`;
  deliverPrintableHtmlWindowOrDownload(
    html,
    `SK_Reviewer_${stageKey}_${effPeriodId}.html`,
    "Jendela cetak diblokir peramban; izinkan pop-up untuk mencetak SK Reviewer.",
    onToast
  );
  archiveOfficialLetterIfLocal({
    letterType: "sk_reviewer",
    safeId: `${stageKey}_${effPeriodId}`,
    html,
    academicYear: effAcadYear,
    onToast,
    archiveAsAdmin,
  });
}

export function openPrintableReviewerStWindow({
  stageLabel = "Penilaian",
  stageKey = "proposal",
  decree = {},
  reviewersList = [],
  focusAreas = {},
  signerNidn = "",
  periodId = "",
  academicYear = "",
  onToast,
  archiveAsAdmin = false,
} = {}) {
  const stNo = decree?.st_number || "....../C.2/LP2M/ITB-ASIA/IV/2026";
  const stDate = decree?.st_date || new Date().toISOString().slice(0, 10);
  const stTime = decree?.activity_time || decree?.st_time || "08.00 WIB - Selesai";
  const stMode = decree?.execution_mode || decree?.st_mode || "Online";
  const stLoc = decree?.scheme_note || decree?.st_location || "Zoom Meeting / Ruang LP2M ITB Asia Malang";
  const sched = loadCycleSchedule();
  const effPeriodId = String(periodId || sched?.period_id || "003").trim();
  const effAcadYear = String(academicYear || sched?.academic_year || "2026/2027").trim();
  const nidnText = resolveKetuaLp2mNidn(signerNidn);
  const html = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>Surat Tugas Reviewer ${escHtml(stageLabel)} — ${escHtml(stNo)}</title>
<style>${A4_PORTRAIT_PRINT_CSS}</style>
</head>
<body>
  <div class="no-print" style="margin-bottom:14px;font-family:sans-serif;">
    <button type="button" onclick="window.print()" style="padding:8px 14px;font-weight:700;cursor:pointer;">Cetak / Simpan PDF Surat Tugas Reviewer (A4 Portrait)</button>
  </div>
  <div class="kop">
    <h1>LEMBAGA PENELITIAN DAN PENGABDIAN KEPADA MASYARAKAT (LP2M)</h1>
    <h1>INSTITUT TEKNOLOGI DAN BISNIS ASIA MALANG</h1>
    <p>Jl. Soekarno Hatta No. 1A Malang &bull; Laman: lp2m.asia.ac.id</p>
  </div>
  <div class="center" style="margin-bottom:14px;">
    <h2 style="margin:0;text-decoration:underline;font-size:13pt;">SURAT TUGAS REVIEWER</h2>
    <div>Nomor: <b>${escHtml(stNo)}</b></div>
    <div style="font-size:10.5pt;color:#334155;">ID Periode: <b>${escHtml(effPeriodId)}</b> &bull; Periode TA: <b>${escHtml(effAcadYear)}</b></div>
  </div>
  <p>Ketua LP2M ITB Asia Malang menugaskan kepada dosen-dosen Reviewer di bawah ini untuk melaksanakan evaluasi/penilaian hibah internal pada:</p>
  <table class="meta">
    <tr><td width="180">ID Periode / TA</td><td width="16">:</td><td><b>${escHtml(effPeriodId)}</b> / TA ${escHtml(effAcadYear)}</td></tr>
    <tr><td>Proses Penilaian</td><td>:</td><td><b>Tahap ${escHtml(stageLabel)}</b></td></tr>
    <tr><td>Tanggal Pelaksanaan</td><td>:</td><td>${escHtml(stDate)}</td></tr>
    <tr><td>Waktu</td><td>:</td><td>${escHtml(stTime)}</td></tr>
    <tr><td>Mode / Tempat</td><td>:</td><td>${escHtml(stMode)} (${escHtml(stLoc)})</td></tr>
  </table>
  <table class="lamp">
    <thead><tr><th width="36">No</th><th>Nama Reviewer</th><th width="130">NIDN / NUPTK</th><th>Program Studi</th><th>Bidang Fokus</th></tr></thead>
    <tbody>
      ${
        reviewersList.length === 0
          ? `<tr><td colspan="5">Belum ada reviewer dipilih.</td></tr>`
          : reviewersList
              .map((r, i) => {
                const idRec = lookupLecturerIdentity(r);
                const revId = resolvePersonNidnOrNuptk(r) || idRec?.nidn || idRec?.nuptk || "-";
                const revProdi = idRec?.prodi || r.prodi || "-";
                return `<tr>
                  <td>${i + 1}</td>
                  <td><b>${escHtml(idRec?.display_name || r.name)}</b></td>
                  <td>${escHtml(revId)}</td>
                  <td>${escHtml(revProdi)}</td>
                  <td>${escHtml(focusAreas?.[r.key] || r.focus_area || resolveLecturerClusterClient(r))}</td>
                </tr>`;
              })
              .join("")
      }
    </tbody>
  </table>
  <p>Demikian Surat Tugas ini diterbitkan untuk dilaksanakan sebaik-baiknya.</p>
  <div class="ttd">
    <div>Malang, ${escHtml(stDate)}</div>
    <div>Ketua LP2M ITB Asia Malang,</div>
    <div style="height:60px;"></div>
    <div><b><u>Philip Faster Eka Adipraja, S.Pd., M.Kom., Ph.D</u></b></div>
    <div>NIDN. ${escHtml(nidnText)}</div>
  </div>
</body>
</html>`;
  deliverPrintableHtmlWindowOrDownload(
    html,
    `ST_Reviewer_${stageKey}_${effPeriodId}.html`,
    "Jendela cetak diblokir peramban; izinkan pop-up untuk mencetak Surat Tugas Reviewer.",
    onToast
  );
  archiveOfficialLetterIfLocal({
    letterType: "st_reviewer",
    safeId: `${stageKey}_${effPeriodId}`,
    html,
    academicYear: effAcadYear,
    onToast,
    archiveAsAdmin,
  });
}

export function renderAdminReviewerManager(container, ctx) {
  const { authAdapter, catalog, state, onToast } = ctx;
  if (!authAdapter?.isAdmin()) {
    container.innerHTML = renderAdminBlockedCardHtml();
    return;
  }

  const lecturersDir = catalog?.lecturers_directory || [];
  const browserOverride = readBrowserRoleOverrides();
  if (!state.adminRoleDraft) {
    state.adminRoleDraft = createInitialRoleDraft(lecturersDir, browserOverride);
  }
  const roleDraft = state.adminRoleDraft;
  if (!state.admDecreesDraft) {
    state.admDecreesDraft = loadReviewerDecrees(catalog);
  }
  const decreesDraft = state.admDecreesDraft;
  if (!decreesDraft.reviewer_focus || typeof decreesDraft.reviewer_focus !== "object") decreesDraft.reviewer_focus = {};
  if (!decreesDraft.processes || typeof decreesDraft.processes !== "object") decreesDraft.processes = {};

  const stageDefs = [
    { key: "proposal", label: "Proposal" },
    { key: "monev", label: "Monev" },
    { key: "semhas", label: "Semhas" },
  ];
  const activeDecStage = state.admReviewerDecStage || "proposal";
  if (!decreesDraft.processes[activeDecStage]) {
    decreesDraft.processes[activeDecStage] = {
      sk_number: "",
      sk_date: "",
      st_number: "",
      st_date: "",
      activity_date_range: "",
      activity_time: "08.00 WIB - Selesai",
      execution_mode: "Online",
      scheme_note: "Zoom Meeting / Ruang LP2M",
      reviewer_keys: [],
    };
  }
  const activeDecree = decreesDraft.processes[activeDecStage];
  const activeStageLabel = stageDefs.find((s) => s.key === activeDecStage)?.label || "Proposal";

  const rmSearch = String(state.admRevMgrSearch || "").trim().toLowerCase();
  const rmOnlyActive = Boolean(state.admRevMgrOnlyActive);
  const filteredLecturers = lecturersDir.filter((l) => {
    const isRev = roleDraft.reviewers.has(l.key);
    if (rmOnlyActive && !isRev) return false;
    if (rmSearch) {
      const hay = `${l.name || ""} ${l.prodi || ""} ${l.fakultas || ""} ${decreesDraft.reviewer_focus[l.key] || ""}`.toLowerCase();
      if (!hay.includes(rmSearch)) return false;
    }
    return true;
  });

  const activeReviewerPool = lecturersDir.filter((l) => roleDraft.reviewers.has(l.key) || l.roles?.is_reviewer);
  const wfSubs = loadWorkflowSubmissions(catalog);
  if (!state.admStagePlotDraft || typeof state.admStagePlotDraft !== "object") {
    state.admStagePlotDraft = {};
  }

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${svgIcon("users")} Kelola Reviewer, SK &amp; Surat Tugas 3 Proses</h2>
          <p class="card-subtitle">Atur Master Daftar Reviewer &amp; Bidang Fokus, SK/ST Reviewer per tahap (Proposal, Monev, Semhas), serta pilih/ganti Reviewer per proses pada tiap usulan.</p>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="btn-rm-save-master">${svgIcon("save")} Simpan Daftar Reviewer &amp; Bidang Fokus</button>
      </div>

      ${
        state.admRevMgrFeedback
          ? `<div class="alert ${state.admRevMgrFeedback.ok ? "alert-success" : "alert-danger"}" role="status">${escHtml(state.admRevMgrFeedback.message)}</div>`
          : ""
      }

      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
        <button type="button" class="btn btn-sm ${!rmOnlyActive ? "btn-primary" : "btn-outline"}" id="btn-rm-filter-all">Semua Dosen (${lecturersDir.length})</button>
        <button type="button" class="btn btn-sm ${rmOnlyActive ? "btn-primary" : "btn-outline"}" id="btn-rm-filter-active">Reviewer Aktif (${roleDraft.reviewers.size})</button>
        <input type="search" class="form-control" style="max-width:300px;margin-left:auto;" id="rev-mgr-search" value="${escHtml(state.admRevMgrSearch || "")}" placeholder="Cari nama, prodi, bidang fokus..." />
      </div>

      <div class="table-wrap" style="max-height:360px;overflow-y:auto;">
        <table class="mira-table">
          <thead>
            <tr>
              <th>Nama Dosen</th>
              <th>Prodi / Klaster</th>
              <th width="145">Status Reviewer</th>
              <th width="290">Bidang Fokus Reviewer</th>
            </tr>
          </thead>
          <tbody>
            ${filteredLecturers
              .map((l) => {
                const isRev = roleDraft.reviewers.has(l.key);
                const focusVal = decreesDraft.reviewer_focus[l.key] ?? "";
                const cluster = resolveLecturerClusterClient(l);
                return `
                  <tr>
                    <td><b>${escHtml(l.name)}</b><div style="font-size:12px;color:var(--text-muted);"><code>${escHtml(l.key)}</code></div></td>
                    <td>${escHtml(l.prodi || "-")} <span class="badge ${cluster === "FTD" ? "badge-blue" : "badge-gold"}">${escHtml(cluster)}</span></td>
                    <td>
                      <label class="adm-role-toggle" for="rm-rev-chk-${escHtml(l.key)}">
                        <input type="checkbox" id="rm-rev-chk-${escHtml(l.key)}" data-rm-toggle-rev="${escHtml(l.key)}" ${isRev ? "checked" : ""} />
                        <span>${isRev ? "Aktif" : "Nonaktif"}</span>
                      </label>
                    </td>
                    <td>
                      <input type="text" class="form-control table-input-md" data-rm-focus="${escHtml(l.key)}" value="${escHtml(focusVal)}" placeholder="misal: Sosial Humaniora / TIK / Akuntansi" aria-label="Bidang fokus ${escHtml(l.name)}" />
                    </td>
                  </tr>`;
              })
              .join("")}
          </tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("printer")} 2. SK Reviewer &amp; Surat Tugas (ST) Reviewer untuk 3 Proses</h3>
          <p class="card-subtitle">Kelola Nomor SK, Nomor ST Reviewer, jadwal pelaksanaan, daftar reviewer penerima SK, serta cetak SK (2 halaman + Lampiran) dan ST Reviewer.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-primary btn-sm" id="btn-rm-save-decree">${svgIcon("save")} Simpan SK &amp; ST (${escHtml(activeStageLabel)})</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-rm-print-sk">${svgIcon("printer")} Cetak SK Reviewer (2 Hal.)</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-rm-print-st">${svgIcon("printer")} Cetak ST Reviewer</button>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
        ${stageDefs
          .map(
            (st) =>
              `<button type="button" class="btn btn-sm ${activeDecStage === st.key ? "btn-primary" : "btn-outline"}" data-rm-decree-stage="${escHtml(st.key)}">Tahap ${escHtml(st.label)}</button>`
          )
          .join("")}
      </div>

      <div class="grid-3" style="margin-bottom:12px;">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="rm-dec-sk-no">Nomor SK Reviewer (${escHtml(activeStageLabel)})</label>
          <input type="text" class="form-control" id="rm-dec-sk-no" value="${escHtml(activeDecree.sk_number || "")}" placeholder="0172/E.1/LP2M/ITB-ASIA/V/2026" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="rm-dec-sk-date">Tanggal SK Reviewer</label>
          <input type="date" class="form-control" id="rm-dec-sk-date" value="${escHtml(activeDecree.sk_date || "")}" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="rm-dec-st-no">Nomor Surat Tugas (ST) Reviewer</label>
          <input type="text" class="form-control" id="rm-dec-st-no" value="${escHtml(activeDecree.st_number || "")}" placeholder="0214/C.2/LP2M/ITB-ASIA/IV/2026" />
        </div>
      </div>

      <div class="grid-4" style="margin-bottom:12px;">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="rm-dec-st-date">Tanggal Pelaksanaan ST</label>
          <input type="date" class="form-control" id="rm-dec-st-date" value="${escHtml(activeDecree.st_date || "")}" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="rm-dec-st-time">Waktu Pelaksanaan</label>
          <input type="text" class="form-control" id="rm-dec-st-time" value="${escHtml(activeDecree.activity_time || "08.00 WIB - Selesai")}" placeholder="08.00 WIB - Selesai" />
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="rm-dec-st-mode">Mode Pelaksanaan</label>
          <select class="form-select" id="rm-dec-st-mode">
            <option value="Online" ${activeDecree.execution_mode === "Online" ? "selected" : ""}>Online</option>
            <option value="Offline" ${activeDecree.execution_mode === "Offline" ? "selected" : ""}>Offline</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="rm-dec-signer-nidn">NIDN Penandatangan (Opsional Cetak)</label>
          <input type="text" class="form-control" id="rm-dec-signer-nidn" value="${escHtml(state.admSignerNidn || "")}" placeholder="Kosongkan / isi saat cetak" />
        </div>
      </div>

      <div class="form-group" style="margin-bottom:12px;">
        <label class="form-label" for="rm-dec-st-loc">Lokasi / Keterangan Pelaksanaan</label>
        <input type="text" class="form-control" id="rm-dec-st-loc" value="${escHtml(activeDecree.scheme_note || "")}" placeholder="Zoom Meeting / Ruang LP2M ITB Asia Malang" />
      </div>

      <div class="mira-dossier-box" style="margin-bottom:0;">
        <div class="mira-section-heading">Daftar Reviewer Termasuk dalam SK &amp; ST Tahap ${escHtml(activeStageLabel)} (${(activeDecree.reviewer_keys || []).length} Dipilih)</div>
        <div class="sdg-chips-grid">
          ${activeReviewerPool
            .map((r) => {
              const checked = (activeDecree.reviewer_keys || []).includes(r.key);
              return `
              <label class="sdg-chip-label ${checked ? "is-checked" : ""}" for="rm-dec-rev-${escHtml(r.key)}">
                <input type="checkbox" id="rm-dec-rev-${escHtml(r.key)}" data-rm-dec-rev="${escHtml(r.key)}" ${checked ? "checked" : ""} />
                <span>${escHtml(r.name)} (${escHtml(decreesDraft.reviewer_focus[r.key] || resolveLecturerClusterClient(r))})</span>
              </label>`;
            })
            .join("")}
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("sliders")} 3. Plotting &amp; Pilih Ulang Reviewer per Proses (Proposal, Monev, Semhas)</h3>
          <p class="card-subtitle">Pilih atau ganti Reviewer secara independen untuk setiap tahap penilaian: Proposal wajib 2 Reviewer (R1 &ne; R2), sedangkan Monev dan Semhas cukup 1 Reviewer.</p>
        </div>
      </div>

      ${
        wfSubs.length === 0
          ? `<div class="empty-state-box"><p>Belum ada usulan aktif pada siklus berjalan untuk plotting reviewer per tahap.</p></div>`
          : `<div class="table-wrap">
              <table class="mira-table">
                <thead>
                  <tr>
                    <th>Usulan &amp; Ketua</th>
                    <th>Reviewer Tahap Proposal (2 Reviewer)</th>
                    <th>Reviewer Tahap Monev (1 Reviewer)</th>
                    <th>Reviewer Tahap Semhas (1 Reviewer)</th>
                    <th width="130">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  ${wfSubs
                    .map((sub) => {
                      const sid = sub.submission_id;
                      if (!state.admStagePlotDraft[sid]) {
                        const globalRev = Array.isArray(sub.assigned_reviewers) ? sub.assigned_reviewers : [];
                        const byStage = sub.assigned_reviewers_by_stage || {};
                        state.admStagePlotDraft[sid] = {
                          proposal: [...(byStage.proposal?.length ? byStage.proposal : globalRev), "", ""].slice(0, 2),
                          monev: [String(byStage.monev?.[0] || globalRev[0] || "")],
                          semhas: [String(byStage.semhas?.[0] || globalRev[0] || "")],
                        };
                      }
                      const sp = state.admStagePlotDraft[sid];
                      const renderStageSelects = (stKey) => {
                        const slots = stKey === "proposal" ? [0, 1] : [0];
                        const arr = sp[stKey] || [];
                        return slots
                          .map((slot) => {
                            const placeholder =
                              stKey === "proposal"
                                ? `-- Reviewer ${slot + 1} --`
                                : `-- Pilih Reviewer ${stKey === "monev" ? "Monev" : "Semhas"} --`;
                            return `
                          <select class="form-select table-input-md" style="margin-bottom:4px;" data-rm-plot-sub="${escHtml(sid)}" data-rm-plot-st="${escHtml(stKey)}" data-rm-plot-slot="${slot}" aria-label="Reviewer ${slot + 1} tahap ${escHtml(stKey)} untuk ${escHtml(sub.title)}">
                            <option value="">${placeholder}</option>
                            ${activeReviewerPool
                              .map((r) => `<option value="${escHtml(r.key)}" ${arr[slot] === r.key ? "selected" : ""}>${escHtml(r.name)}</option>`)
                              .join("")}
                          </select>`;
                          })
                          .join("");
                      };
                      return `
                        <tr class="${state.admReviewerFocusSubId === sid ? "is-active-scheme" : ""}">
                          <td>
                            <b>${escHtml(sub.title || "(Tanpa Judul)")}</b>
                            <div style="font-size:12px;color:var(--text-muted);">${escHtml(sub.leader?.name || "-")} &bull; <code>${escHtml(sub.blind_code || sid)}</code></div>
                          </td>
                          <td>${renderStageSelects("proposal")}</td>
                          <td>${renderStageSelects("monev")}</td>
                          <td>${renderStageSelects("semhas")}</td>
                          <td><button type="button" class="btn btn-primary btn-sm" data-rm-save-plot="${escHtml(sid)}">${svgIcon("save")} Simpan Plotting</button></td>
                        </tr>`;
                    })
                    .join("")}
                </tbody>
              </table>
            </div>`
      }
    </div>
  `;

  const rerender = () => renderAdminReviewerManager(container, ctx);

  container.querySelector("#btn-rm-filter-all")?.addEventListener("click", () => {
    state.admRevMgrOnlyActive = false;
    rerender();
  });
  container.querySelector("#btn-rm-filter-active")?.addEventListener("click", () => {
    state.admRevMgrOnlyActive = true;
    rerender();
  });
  container.querySelector("#rev-mgr-search")?.addEventListener("input", (e) => {
    state.admRevMgrSearch = e.target.value;
    rerender();
    const inp = container.querySelector("#rev-mgr-search");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });
  container.querySelectorAll("[data-rm-toggle-rev]").forEach((chk) => {
    chk.addEventListener("change", (e) => {
      toggleRoleInDraft(roleDraft, chk.getAttribute("data-rm-toggle-rev"), "reviewer", Boolean(e.target.checked));
      rerender();
    });
  });
  container.querySelectorAll("[data-rm-focus]").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      decreesDraft.reviewer_focus[inp.getAttribute("data-rm-focus")] = e.target.value;
    });
  });

  container.querySelector("#btn-rm-save-master")?.addEventListener("click", async () => {
    const rolePayload = buildRoleAssignmentsPayload(roleDraft, lecturersDir);
    saveBrowserRoleOverrides(rolePayload);
    const roleSyncRes = await syncWorkflowToLocalServer("/api/local/save-uat-roles", rolePayload);
    const savedDecrees = saveReviewerDecrees(decreesDraft);
    const syncRes = await syncWorkflowToLocalServer("/api/local/save-reviewer-decrees", savedDecrees);
    roleDraft.dirty = false;
    const syncedRemote = Boolean(roleSyncRes?.synced || syncRes?.synced);
    state.admRevMgrFeedback = {
      ok: true,
      message: `Master Reviewer (${roleDraft.reviewers.size} aktif, ${roleDraft.validators.size} Validator WR I) & Bidang Fokus berhasil disimpan${syncedRemote ? " & disinkronkan ke server lokal" : " pada sesi perangkat ini"}.`,
    };
    onToast("Daftar Reviewer & Bidang Fokus berhasil disimpan!");
    rerender();
  });

  container.querySelectorAll("[data-rm-decree-stage]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.admReviewerDecStage = btn.getAttribute("data-rm-decree-stage") || "proposal";
      rerender();
    });
  });
  container.querySelector("#rm-dec-sk-no")?.addEventListener("input", (e) => {
    activeDecree.sk_number = e.target.value;
  });
  container.querySelector("#rm-dec-sk-date")?.addEventListener("change", (e) => {
    activeDecree.sk_date = e.target.value;
  });
  container.querySelector("#rm-dec-st-no")?.addEventListener("input", (e) => {
    activeDecree.st_number = e.target.value;
  });
  container.querySelector("#rm-dec-st-date")?.addEventListener("change", (e) => {
    activeDecree.st_date = e.target.value;
  });
  container.querySelector("#rm-dec-st-time")?.addEventListener("input", (e) => {
    activeDecree.activity_time = e.target.value;
  });
  container.querySelector("#rm-dec-st-mode")?.addEventListener("change", (e) => {
    activeDecree.execution_mode = e.target.value;
  });
  container.querySelector("#rm-dec-st-loc")?.addEventListener("input", (e) => {
    activeDecree.scheme_note = e.target.value;
  });
  container.querySelector("#rm-dec-signer-nidn")?.addEventListener("input", (e) => {
    state.admSignerNidn = e.target.value;
  });
  container.querySelectorAll("[data-rm-dec-rev]").forEach((chk) => {
    chk.addEventListener("change", (e) => {
      const k = chk.getAttribute("data-rm-dec-rev");
      const list = new Set(activeDecree.reviewer_keys || []);
      if (e.target.checked) list.add(k);
      else list.delete(k);
      activeDecree.reviewer_keys = Array.from(list);
      rerender();
    });
  });

  container.querySelector("#btn-rm-save-decree")?.addEventListener("click", async () => {
    const saved = saveReviewerDecrees(decreesDraft);
    const syncRes = await syncWorkflowToLocalServer("/api/local/save-reviewer-decrees", saved);
    state.admRevMgrFeedback = {
      ok: true,
      message: `SK & Surat Tugas Reviewer Tahap ${activeStageLabel} tersimpan${syncRes?.synced ? " & disinkronkan ke server lokal" : " pada perangkat ini"}.`,
    };
    onToast(`SK & ST Reviewer Tahap ${activeStageLabel} disimpan!`);
    rerender();
  });

  const resolveSelectedDecreeReviewers = () => {
    const keys = activeDecree.reviewer_keys || [];
    if (keys.length > 0) {
      return keys.map((k) => lecturersDir.find((l) => l.key === k)).filter(Boolean);
    }
    return activeReviewerPool;
  };

  container.querySelector("#btn-rm-print-sk")?.addEventListener("click", () => {
    const sched = loadCycleSchedule(catalog);
    openPrintableReviewerSkWindow({
      stageLabel: activeStageLabel,
      stageKey: activeDecStage,
      decree: activeDecree,
      reviewersList: resolveSelectedDecreeReviewers(),
      focusAreas: decreesDraft.reviewer_focus,
      signerNidn: state.admSignerNidn || "",
      periodId: sched.period_id || "003",
      academicYear: sched.academic_year || "2026/2027",
      onToast,
      archiveAsAdmin: true,
    });
  });

  container.querySelector("#btn-rm-print-st")?.addEventListener("click", () => {
    const sched = loadCycleSchedule(catalog);
    openPrintableReviewerStWindow({
      stageLabel: activeStageLabel,
      stageKey: activeDecStage,
      decree: activeDecree,
      reviewersList: resolveSelectedDecreeReviewers(),
      focusAreas: decreesDraft.reviewer_focus,
      signerNidn: state.admSignerNidn || "",
      periodId: sched.period_id || "003",
      academicYear: sched.academic_year || "2026/2027",
      onToast,
      archiveAsAdmin: true,
    });
  });

  container.querySelectorAll("[data-rm-plot-sub]").forEach((sel) => {
    sel.addEventListener("change", (e) => {
      const sid = sel.getAttribute("data-rm-plot-sub");
      const st = sel.getAttribute("data-rm-plot-st");
      const slot = Number(sel.getAttribute("data-rm-plot-slot"));
      if (state.admStagePlotDraft[sid]?.[st]) {
        state.admStagePlotDraft[sid][st][slot] = e.target.value;
      }
    });
  });

  container.querySelectorAll("[data-rm-save-plot]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const sid = btn.getAttribute("data-rm-save-plot");
      const sp = state.admStagePlotDraft[sid];
      if (!sid || !sp) return;
      const targetSub = wfSubs.find((x) => x.submission_id === sid) || {};
      const teamSet = new Set(
        [targetSub.leader?.key, ...(targetSub.co_lecturers || []).map((m) => m?.key)]
          .map((k) => String(k || "").trim())
          .filter(Boolean)
      );
      const stagesToSave = [];
      for (const st of ["proposal", "monev", "semhas"]) {
        const cleanKeys = (sp[st] || []).map((k) => String(k || "").trim()).filter(Boolean);
        if (st !== "proposal" && cleanKeys.length === 0) continue;
        if (st === "proposal" && (cleanKeys.length < 2 || new Set(cleanKeys).size !== cleanKeys.length)) {
          const msg = "Plotting tahap PROPOSAL wajib memilih 2 Reviewer berbeda (R1 ≠ R2).";
          state.admRevMgrFeedback = { ok: false, message: msg };
          onToast(msg, true);
          rerender();
          return;
        }
        const coiKey = cleanKeys.find((k) => teamSet.has(k));
        if (coiKey) {
          const msg = `Conflict of Interest (COI): dosen ${coiKey} adalah anggota tim usulan ${sid} dan dilarang menjadi Reviewer tahap ${st.toUpperCase()}.`;
          state.admRevMgrFeedback = { ok: false, message: msg };
          onToast(msg, true);
          rerender();
          return;
        }
        stagesToSave.push([st, Array.from(new Set(cleanKeys))]);
      }
      for (const [st, cleanKeys] of stagesToSave) {
        applyStageReviewersToSubmission(sid, st, cleanKeys, catalog);
        await syncWorkflowToLocalServer("/api/local/save-stage-reviewers", {
          submission_id: sid,
          stage: st,
          reviewer_keys: cleanKeys,
        });
      }
      state.admRevMgrFeedback = {
        ok: true,
        message: `Plotting Reviewer 3 tahap (Proposal, Monev, Semhas) untuk usulan ${sid} berhasil diperbarui.`,
      };
      onToast(`Plotting Reviewer per proses untuk ${sid} tersimpan!`);
      rerender();
    });
  });
}
