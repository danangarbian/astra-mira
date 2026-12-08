/**
 * MIRA Web Admin LP2M Panel (#/admin).
 * Strictly accessible ONLY when `authAdapter.isAdmin() === true` (`role === "admin_lp2m"`).
 * Features:
 * 1) Manage Reviewer & Validator role assignments across 84 lecturers
 * 2) 1-Click Rebuild, Local Repo Sync (`astra-mira`), & Confirmed GitHub Push (via local_control_server.py)
 * 3) Apply lecturer PBKDF2 password change token (.json) across MIRA + LYRA + VEGA
 */

import { escHtml, svgIcon } from "./proposal-wizard.js";
import {
  buildExecutionDocsTemplateExcelXml,
  computeExternalCompletion,
  EXTERNAL_SOURCE_LABELS,
  EXTERNAL_STATUS_LABELS,
  EXTERNAL_VERIFICATION_LABELS,
  GDRIVE_EXTERNAL_ARCHIVE_URL,
  loadAdminExternalOverlay,
  normalizeExternalRecord,
  parseBimaDelimitedText,
  saveAdminExternalOverlay,
} from "./external-grants.js";
import {
  clearBrowserRoleOverrides,
  convertProposalSubmissionToBlindPackage,
  DESK_EVAL_RESULT_KIND,
  loadReviewQueue,
  readBrowserRoleOverrides,
  saveBrowserRoleOverrides,
  saveReviewQueue,
} from "./reviewer-panel.js";

const ALLOWED_TOKEN_KINDS = new Set(["mira_password_change_request", "nova_password_change_request"]);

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

  if ((decision === "returned_for_revision" || decision === "rejected") && !String(notes || "").trim()) {
    throw new Error("Catatan rincian kekurangan / alasan wajib diisi saat mengembalikan ke Draft (7 Hari) atau menolak usulan.");
  }

  // Anti-COI check on plotted reviewers
  const teamKeys = new Set(
    [prop.leader?.key, ...(prop.co_lecturers || []).map((m) => m?.key)]
      .map((k) => String(k || "").trim())
      .filter(Boolean)
  );
  for (const rKey of plotReviewers || []) {
    if (rKey && teamKeys.has(String(rKey).trim())) {
      throw new Error(`Conflict of Interest (COI): dosen ${rKey} termasuk tim pengusul dan dilarang menjadi Reviewer.`);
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
  const resp = await fetch(path, { cache: "no-store", ...opts });
  const text = await resp.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { ok: false, error: text || `HTTP ${resp.status}` };
  }
  return { ok: resp.ok && Boolean(data.ok), status: resp.status, data };
}

export function renderAdminPage(container, ctx) {
  const { authAdapter, catalog, state, onToast, downloadJson, onRefreshCatalog, openConfirmModal } = ctx;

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
  const jobState = localStatus?.job || state.localJobState || { running: false, step: "idle" };
  const jobLines = state.localJobLines || [];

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
  const blindPreview = state.adminBlindPreview || null;
  const blindSrcRaw = state.adminBlindSrcRaw || null;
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
  const blindStage = String(state.adminBlindStage || "proposal");
  const srcProp = blindSrcRaw?.proposal || blindSrcRaw || null;
  const propCluster = srcProp ? resolveLecturerClusterClient(lecturersDir.find((d) => d.key === srcProp.leader?.key) || srcProp.leader || {}) : "FTD";
  const reviewerPool = lecturersDir
    .filter((l) => draft.reviewers.has(l.key) || l.roles?.is_reviewer)
    .concat(lecturersDir.filter((l) => !draft.reviewers.has(l.key) && !l.roles?.is_reviewer))
    .map((l) => ({ ...l, _cluster: resolveLecturerClusterClient(l) }))
    .sort((a, b) => Number(b._cluster === propCluster) - Number(a._cluster === propCluster) || a.name.localeCompare(b.name));

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <h2 class="card-title">${svgIcon("sliders")} Panel Admin LP2M — Pusat Kontrol Ekosistem MIRA</h2>
            <span class="badge badge-green">Sesi Resmi Admin LP2M</span>
            ${draft.dirty ? `<span class="badge badge-gold">Perubahan Belum Disimpan</span>` : ""}
            ${browserOverride ? `<span class="badge badge-blue">Pratinjau Browser Aktif</span>` : ""}
          </div>
          <p class="card-subtitle">Kelola penugasan resmi Reviewer &amp; Validator (WR I), buat paket Blind Review untuk Reviewer, sinkronisasi repo GitHub <code>astra-mira</code>, &amp; terapkan token sandi.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-adm-refresh-status">${svgIcon("refresh")} Cek Server Lokal</button>
          <button type="button" class="btn btn-gold btn-sm" id="btn-adm-save-browser">${svgIcon("save")} Simpan Sesi Browser (Pratinjau Perangkat Ini)</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-adm-dl-roles">${svgIcon("download")} Unduh Daftar Penugasan</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-adm-save-roles" ${localActive && !jobState.running ? "" : "disabled"}>${svgIcon("zap")} Simpan Permanen &amp; Rebuild Cepat</button>
        </div>
      </div>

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

      <div class="grid-3" style="margin-bottom:16px;">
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
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("zap")} 2. Pusat Kontrol 1-Klik Sinkronisasi &amp; Push GitHub (<code>astra-mira</code>)</h3>
          <p class="card-subtitle">Sinkronkan pembaruan portal web ke repositori lokal <code>astra-mira</code> dan terbitkan ke GitHub Pages dengan konfirmasi eksplisit.</p>
        </div>
        <span class="badge ${localActive ? "badge-green" : "badge-slate"}">
          ${localActive ? `Server Lokal Aktif (Port ${escHtml(localStatus?.port || 8099)})` : "Mode Web Statis (GitHub Pages)"}
        </span>
      </div>

      ${
        localActive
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
          <h3 class="card-title">${svgIcon("scale")} 3. Cek Kelengkapan Admin LP2M (7 Hari), Ploting Klaster &amp; Paket Blind Review</h3>
          <p class="card-subtitle">Unggah berkas usulan dosen untuk verifikasi kelengkapan administrasi (termasuk Ethical Clearance), kembalikan ke Draf (+7 hari) jika kurang, atau tetapkan 2 Reviewer serumpun &amp; buat paket penilaian anonim.</p>
        </div>
      </div>
      <div style="display:flex;gap:10px;align-items:end;flex-wrap:wrap;margin-bottom:12px;">
        <div class="form-group" style="margin-bottom:0;min-width:210px;">
          <label class="form-label" for="adm-blind-stage">Tahap Review Paket</label>
          <select class="form-select" id="adm-blind-stage">
            <option value="proposal" ${blindStage === "proposal" ? "selected" : ""}>Proposal (5 Kriteria BIMA)</option>
            <option value="monev" ${blindStage === "monev" ? "selected" : ""}>Monev (4 Kriteria Luaran)</option>
            <option value="semhas" ${blindStage === "semhas" ? "selected" : ""}>Seminar Hasil (Semhas)</option>
          </select>
        </div>
        <label class="btn btn-primary btn-sm" for="adm-inp-blind-src" style="cursor:pointer;">
          ${svgIcon("upload")} Unggah Usulan Dosen &amp; Cek Kelengkapan
          <input type="file" accept=".json,application/json" id="adm-inp-blind-src" class="sr-only" />
        </label>
      </div>
      ${
        blindPreview
          ? `<div class="mira-dossier-box" style="margin-bottom:12px;">
               <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
                 <div>
                   <span class="badge badge-blue">${escHtml(blindPreview.blind_code)}</span>
                   <span class="badge badge-slate">Klaster Usulan: ${escHtml(propCluster)}</span>
                   <span class="badge badge-green">Identitas Pengusul Dilucuti pada Paket Blind</span>
                 </div>
               </div>
               <div style="margin-bottom:8px;"><b>${escHtml(blindPreview.title)}</b></div>
               <div class="grid-2" style="margin-bottom:10px;">
                 <label for="adm-chk-prop" style="display:flex;align-items:center;gap:8px;font-size:12.5px;"><input type="checkbox" id="adm-chk-prop" ${deskChecklist.proposal_file_valid ? "checked" : ""} /> Berkas Proposal PDF Valid</label>
                 <label for="adm-chk-stmt" style="display:flex;align-items:center;gap:8px;font-size:12.5px;"><input type="checkbox" id="adm-chk-stmt" ${deskChecklist.commitment_file_valid ? "checked" : ""} /> Surat Pernyataan Ketua Valid</label>
                 <label for="adm-chk-stu" style="display:flex;align-items:center;gap:8px;font-size:12.5px;"><input type="checkbox" id="adm-chk-stu" ${deskChecklist.student_requirement_met ? "checked" : ""} /> Keterlibatan Mahasiswa Terpenuhi</label>
                 ${
                   srcProp?.requires_ethical_clearance
                     ? `<label for="adm-chk-ethical" style="display:flex;align-items:center;gap:8px;font-size:12.5px;"><input type="checkbox" id="adm-chk-ethical" ${deskChecklist.ethical_clearance_valid ? "checked" : ""} /> Ethical Clearance Valid</label>`
                     : `<div style="font-size:12px;color:var(--text-secondary);">Ethical Clearance: <b>N/A (Otomatis — Tidak Diperlukan)</b></div>`
                 }
               </div>
               <div class="grid-3" style="margin-bottom:10px;">
                 <div class="form-group" style="margin-bottom:0;">
                   <label class="form-label" for="adm-plot-r1">Reviewer 1 (Prioritas ${escHtml(propCluster)})</label>
                   <select class="form-select" id="adm-plot-r1">
                     <option value="">-- Pilih Reviewer 1 --</option>
                     ${reviewerPool.map((r) => `<option value="${escHtml(r.key)}" ${deskChecklist.r1_key === r.key ? "selected" : ""}>${escHtml(r.name)} [${escHtml(r._cluster)}] ${r._cluster === propCluster ? "(Sesuai Rumpun)" : "(Lintas Klaster)"}</option>`).join("")}
                   </select>
                 </div>
                 <div class="form-group" style="margin-bottom:0;">
                   <label class="form-label" for="adm-plot-r2">Reviewer 2 (Prioritas ${escHtml(propCluster)})</label>
                   <select class="form-select" id="adm-plot-r2">
                     <option value="">-- Pilih Reviewer 2 --</option>
                     ${reviewerPool.map((r) => `<option value="${escHtml(r.key)}" ${deskChecklist.r2_key === r.key ? "selected" : ""}>${escHtml(r.name)} [${escHtml(r._cluster)}] ${r._cluster === propCluster ? "(Sesuai Rumpun)" : "(Lintas Klaster)"}</option>`).join("")}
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
                 <label class="form-label" for="adm-desk-notes">Catatan Kelengkapan / Kekurangan (Wajib untuk Kembalikan 7 Hari / Tolak)</label>
                 <textarea class="form-textarea" id="adm-desk-notes" rows="2" placeholder="Rincian kekurangan berkas atau catatan verifikator LP2M...">${escHtml(deskChecklist.notes || "")}</textarea>
               </div>
               <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;">
                 <button type="button" class="btn btn-danger btn-sm" id="btn-adm-reject-overdue">${svgIcon("x")} Tolak (Tenggat 7 Hari Terlewat)</button>
                 <button type="button" class="btn btn-danger btn-sm" id="btn-adm-reject-admin">${svgIcon("x")} Tolak Administrasi</button>
                 <button type="button" class="btn btn-gold btn-sm" id="btn-adm-return-7d">${svgIcon("refresh")} Kembalikan ke Draft (7 Hari)</button>
                 <button type="button" class="btn btn-outline btn-sm" id="btn-adm-queue-blind">${svgIcon("plus")} Masukkan ke Antrean Reviewer Lokal</button>
                 <button type="button" class="btn btn-primary btn-sm" id="btn-adm-dl-blind">${svgIcon("download")} Lolos &amp; Unduh Paket Penilaian Anonim</button>
               </div>
             </div>`
          : `<div style="font-size:12.5px;color:var(--text-muted);">Belum ada berkas usulan yang diunggah pada sesi ini.</div>`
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

    ${(() => {
      const catExt = Array.isArray(catalog?.external_grants) ? catalog.external_grants : [];
      const ovExt = loadAdminExternalOverlay();
      const mapExt = new Map();
      for (const item of [...catExt, ...ovExt]) {
        const norm = normalizeExternalRecord(item);
        mapExt.set(norm.external_key, { ...(mapExt.get(norm.external_key) || {}), ...norm });
      }
      const campusExt = Array.from(mapExt.values()).sort((a, b) => Number(b.fiscal_year || 0) - Number(a.fiscal_year || 0));
      const bimaImportMode = String(state.admBimaImportMode || "proposals");
      return `
        <div class="card">
          <div class="card-header">
            <div>
              <h3 class="card-title">${svgIcon("globe")} 5. Impor Excel/CSV BIMA &amp; Rekap Hibah Eksternal Kampus</h3>
              <p class="card-subtitle">Impor ekspor BIMA (<i>Monitoring Usulan</i> &amp; <i>Hasil Review DPPM</i> usulan ditolak), verifikasi laporan hibah Non-BIMA, dan pantau kelengkapan 5 berkas per judul.</p>
            </div>
            <a class="btn btn-outline btn-sm" href="${escHtml(GDRIVE_EXTERNAL_ARCHIVE_URL)}" target="_blank" rel="noopener noreferrer">${svgIcon("folder")} Arsip Google Drive: Hibah Eksternal</a>
          </div>

          <div class="alert alert-info" style="margin-bottom:12px;">
            ${
              localActive
                ? `<b>Server Kontrol Lokal Aktif:</b> Unggah langsung berkas Excel (<code>.xlsx</code> / <code>.xls</code>) atau <code>.csv</code> BIMA untuk pratinjau otomatis dan simpan permanen ke database dalam 1 klik. <b>Urutan wajib:</b> impor <i>1. Monitoring Usulan</i> &rarr; Simpan Permanen terlebih dahulu, lalu <i>2. Hasil Review DPPM</i> &rarr; Simpan Permanen agar catatan penolakan otomatis menempel pada usulan dosen.`
                : `<b>Mode Web Statis:</b> Mendukung pratinjau langsung berkas <code>.csv</code> di browser untuk ketiga mode. Untuk impor berkas Excel (<code>.xlsx</code> / <code>.xls</code>) langsung ke database, jalankan <code>BUKA_MIRA_WEB.bat</code> atau buka Back-Office Laravel (<code>/nova/external-grants</code>).`
            }
          </div>

          <div style="display:flex;gap:10px;align-items:end;flex-wrap:wrap;margin-bottom:12px;">
            <div class="form-group" style="margin-bottom:0;min-width:280px;flex:1 1 280px;">
              <label class="form-label" for="adm-bima-mode">Jenis Berkas Ekspor BIMA</label>
              <select class="form-select" id="adm-bima-mode">
                <option value="proposals" ${bimaImportMode === "proposals" ? "selected" : ""}>1. Monitoring Usulan BIMA (Alur #1 — Didanai &amp; Ditolak)</option>
                <option value="rejected-reviews" ${bimaImportMode === "rejected-reviews" ? "selected" : ""}>2. Hasil Review DPPM (Alur #3 — Catatan Penolakan)</option>
                <option value="execution-docs" ${bimaImportMode === "execution-docs" ? "selected" : ""}>3. Rekap 5 Berkas &amp; Catatan Pelaksanaan (Alur #2, #4, #5)</option>
              </select>
            </div>
            <label class="btn btn-primary btn-sm" for="adm-inp-bima-file" style="cursor:pointer;">
              ${svgIcon("upload")} Unggah &amp; Pratinjau Excel / CSV BIMA
              <input type="file" accept=".xlsx,.xls,.csv" id="adm-inp-bima-file" class="sr-only" />
            </label>
            <button type="button" class="btn btn-gold btn-sm" id="btn-adm-dl-exec-template">
              ${svgIcon("download")} Unduh Template Excel 5 Berkas BIMA (.xls)
            </button>
          </div>

          ${
            state.admBimaPreviewMsg
              ? `<div class="alert ${state.admBimaPreviewOk ? "alert-success" : "alert-danger"}" role="status" style="margin-bottom:12px;">${escHtml(state.admBimaPreviewMsg)}</div>`
              : ""
          }

          ${
            state.admBimaLocalPreview
              ? (() => {
                  const lp = state.admBimaLocalPreview;
                  const s = lp.summary || {};
                  const rows = Array.isArray(s.preview) ? s.preview : [];
                  return `
                    <div class="mira-dossier-box" style="margin-bottom:14px;">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
                        <div>
                          <b>Pratinjau Impor (${escHtml(lp.filename || "-")})</b>
                          <div style="font-size:12px;color:var(--text-secondary);">
                            ${
                              lp.mode === "proposals"
                                ? `Total: ${s.total_rows || 0} baris &bull; Baru: ${s.created_count || 0} &bull; Pembaruan: ${s.updated_count || 0} &bull; Dosen Cocok: ${s.matched_lecturers_count || 0}`
                                : lp.mode === "rejected-reviews"
                                  ? `Cocok: ${s.matched_count || 0} &bull; Diperbarui: ${s.updated_count || 0} &bull; Belum Cocok: ${s.unmatched_count || 0}`
                                  : `Cocok: ${s.matched_count || 0} &bull; Diperbarui: ${s.updated_count || 0} &bull; Belum Cocok: ${s.unmatched_count || 0} &bull; Tautan Tidak Valid: ${s.invalid_url_count || 0}`
                            }
                          </div>
                        </div>
                        ${
                          localActive && lp.content_base64
                            ? `<button type="button" class="btn btn-primary btn-sm" id="btn-adm-bima-apply-local">${svgIcon("zap")} Simpan Permanen ke Database &amp; Rebuild MIRA</button>`
                            : ""
                        }
                      </div>
                      ${
                        rows.length > 0
                          ? `<div class="table-wrap" style="max-height:220px;overflow-y:auto;">
                               <table class="mira-table">
                                 <thead><tr><th>Aksi</th><th>Tahun</th><th>Judul</th><th>Ketua / Rincian</th></tr></thead>
                                 <tbody>
                                   ${rows
                                     .slice(0, 20)
                                     .map(
                                       (pr) => `
                                     <tr>
                                       <td><span class="badge badge-blue">${escHtml(pr.action || "ok")}</span></td>
                                       <td>${escHtml(pr.fiscal_year || "-")}</td>
                                       <td>${escHtml(pr.title || "-")}</td>
                                       <td>${escHtml(pr.leader_name || (Array.isArray(pr.updated_fields) ? pr.updated_fields.join(", ") : "") || pr.note_excerpt || "-")}</td>
                                     </tr>`
                                     )
                                     .join("")}
                                 </tbody>
                               </table>
                             </div>`
                          : ""
                      }
                    </div>`;
                })()
              : ""
          }

          <div class="table-wrap" style="max-height:360px;overflow-y:auto;">
            <table class="mira-table">
              <thead>
                <tr>
                  <th>Sumber &amp; Tahun</th>
                  <th>Judul &amp; Ketua</th>
                  <th>Status</th>
                  <th>Kelengkapan 5 Berkas</th>
                  <th>Verifikasi LP2M</th>
                  <th>Aksi</th>
                </tr>
              </thead>
              <tbody>
                ${
                  campusExt.length === 0
                    ? `<tr><td colspan="6"><div class="empty-state-box"><p>Belum ada data hibah eksternal kampus yang dimuat. Unggah berkas CSV BIMA di atas atau jalankan skrip impor Excel BIMA.</p></div></td></tr>`
                    : campusExt
                        .map((item) => {
                          const comp = computeExternalCompletion(item);
                          return `
                            <tr>
                              <td>
                                <b>${escHtml(EXTERNAL_SOURCE_LABELS[item.source_type] || item.source_type)}</b>
                                <div style="font-size:12px;color:var(--text-muted);">${escHtml(item.fiscal_year)} &bull; ${item.domain === "pkm" ? "PkM" : "Penelitian"}</div>
                              </td>
                              <td>
                                <b>${escHtml(item.title)}</b>
                                <div style="font-size:12px;color:var(--text-muted);">${escHtml(item.leader_name || "-")} &bull; ${escHtml(item.scheme_name || "-")}</div>
                              </td>
                              <td>
                                <div>${escHtml(EXTERNAL_STATUS_LABELS[item.funding_status] || item.funding_status)}</div>
                                ${
                                  item.reviewer_notes_dppm
                                    ? `<span class="badge badge-gold" style="margin-top:4px;">Ada Catatan DPPM</span>`
                                    : ""
                                }
                              </td>
                              <td><b>${comp.score}/5</b></td>
                              <td><span class="badge ${item.verification_status === "verified" ? "badge-green" : item.verification_status === "needs_update" ? "badge-gold" : "badge-slate"}">${escHtml(EXTERNAL_VERIFICATION_LABELS[item.verification_status] || item.verification_status)}</span></td>
                              <td>
                                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                                  ${
                                    item.reviewer_notes_dppm || item.funding_status === "rejected"
                                      ? `<button type="button" class="btn btn-gold btn-sm" data-adm-ext-dppm="${escHtml(item.external_key)}">${svgIcon("eye")} Catatan DPPM</button>`
                                      : ""
                                  }
                                  <button type="button" class="btn btn-primary btn-sm" data-adm-ext-verify="${escHtml(item.external_key)}" data-adm-ext-st="verified">Verifikasi</button>
                                  <button type="button" class="btn btn-outline btn-sm" data-adm-ext-verify="${escHtml(item.external_key)}" data-adm-ext-st="needs_update">Perlu Update</button>
                                </div>
                              </td>
                            </tr>`;
                        })
                        .join("")
                }
              </tbody>
            </table>
          </div>
          ${(() => {
            const activeDppm = state.admExtDppmKey ? campusExt.find((x) => x.external_key === state.admExtDppmKey) : null;
            if (!activeDppm) return "";
            return `
              <div class="mira-modal-backdrop" id="adm-ext-dppm-backdrop">
                <div class="mira-modal" role="dialog" aria-modal="true" aria-labelledby="adm-ext-dppm-title">
                  <div class="mira-modal-header">
                    <h3 class="mira-modal-title" id="adm-ext-dppm-title">Catatan Reviewer DPPM — Usulan BIMA</h3>
                    <button type="button" class="mira-modal-close" id="btn-adm-ext-dppm-close" aria-label="Tutup dialog">${svgIcon("x")}</button>
                  </div>
                  <div class="mira-modal-body">
                    <p style="margin:0 0 4px;font-weight:700;">${escHtml(activeDppm.title)} (${escHtml(activeDppm.fiscal_year)})</p>
                    <p style="margin:0 0 10px;font-size:12.5px;color:var(--text-secondary);">Ketua: <b>${escHtml(activeDppm.leader_name || "-")}</b> &bull; Skema: <b>${escHtml(activeDppm.scheme_name || "-")}</b></p>
                    <div class="alert alert-warn" style="margin-bottom:0;white-space:pre-line;">
                      ${escHtml(activeDppm.reviewer_notes_dppm || "Catatan reviewer DPPM belum tersedia untuk usulan ini. Pastikan berkas Hasil Review DPPM sudah diimpor setelah Monitoring Usulan.")}
                    </div>
                  </div>
                  <div class="mira-modal-footer">
                    <button type="button" class="btn btn-primary btn-sm" id="btn-adm-ext-dppm-ok">Tutup</button>
                  </div>
                </div>
              </div>`;
          })()}
        </div>
      `;
    })()}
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

  const closeAdmDppmModal = () => {
    state.admExtDppmKey = null;
    if (state._admEscHandler && typeof document !== "undefined") {
      document.removeEventListener("keydown", state._admEscHandler);
      state._admEscHandler = null;
    }
    rerender();
  };

  if ((state.showGitPushModal || state.admExtDppmKey) && typeof document !== "undefined") {
    state._admEscHandler = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (state.admExtDppmKey) {
          closeAdmDppmModal();
        } else {
          closePushModal();
        }
      }
    };
    document.addEventListener("keydown", state._admEscHandler);
    if (state.showGitPushModal) {
      container.querySelector("#adm-commit-msg")?.focus();
    } else if (state.admExtDppmKey) {
      container.querySelector("#btn-adm-ext-dppm-close")?.focus();
    }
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

  container.querySelector("#btn-adm-save-browser")?.addEventListener("click", () => {
    const payload = buildRoleAssignmentsPayload(draft, lecturersDir);
    const saved = saveBrowserRoleOverrides(payload);
    if (!saved) {
      onToast("Penyimpanan browser tidak tersedia.", true);
      return;
    }
    draft.dirty = false;
    state.adminFeedback = {
      ok: true,
      message: `Penugasan (${saved.reviewers.length} Reviewer, ${saved.validators.length} Validator) disimpan di sesi browser ini. Saat dosen tersebut login di browser ini, menu Reviewer/Validator langsung aktif.`,
    };
    onToast("Penugasan disimpan pada sesi browser ini!");
    rerender();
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

  container.querySelector("#adm-blind-stage")?.addEventListener("change", (e) => {
    state.adminBlindStage = e.target.value;
    if (state.adminBlindPreview) {
      state.adminBlindPreview.stage = state.adminBlindStage;
    }
  });

  container.querySelector("#adm-inp-blind-src")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const stageVal = container.querySelector("#adm-blind-stage")?.value || state.adminBlindStage || "proposal";
      state.adminBlindSrcRaw = parsed;
      state.adminDeskChecklist = {
        ...deskChecklist,
        ethical_clearance_valid: !Boolean(parsed?.proposal?.requires_ethical_clearance),
      };
      state.adminBlindPreview = convertProposalSubmissionToBlindPackage(parsed, { stage: stageVal, catalog });
      onToast(`Berkas ${state.adminBlindPreview.blind_code} dimuat untuk Cek Kelengkapan & Ploting Reviewer.`);
      rerender();
    } catch (err) {
      onToast(`Gagal membaca berkas usulan: ${err.message}`, true);
    }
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
  });
  container.querySelector("#adm-plot-r2")?.addEventListener("change", (e) => {
    state.adminDeskChecklist.r2_key = e.target.value;
  });
  container.querySelector("#adm-plot-r3")?.addEventListener("change", (e) => {
    state.adminDeskChecklist.r3_key = e.target.value;
  });

  const handleDeskAction = async (decision, defaultNote = "") => {
    try {
      const noteVal = String(state.adminDeskChecklist.notes || defaultNote).trim();
      const decPayload = buildDeskEvalAdminDecision({
        rawProposal: state.adminBlindSrcRaw || state.adminBlindPreview,
        decision,
        checklist: state.adminDeskChecklist,
        notes: noteVal,
        plotReviewers: [state.adminDeskChecklist.r1_key, state.adminDeskChecklist.r2_key, state.adminDeskChecklist.r3_key].filter(Boolean),
        catalog,
      });
      if (localActive) {
        await fetchLocalApiJson("/api/local/save-desk-eval", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(decPayload),
        }).catch(() => {});
      }
      downloadJson(`mira_desk_eval_${decPayload.submission_id}.json`, decPayload);
      onToast(decPayload.status_label);
    } catch (err) {
      onToast(err.message, true);
    }
  };

  container.querySelector("#btn-adm-return-7d")?.addEventListener("click", () => handleDeskAction("returned_for_revision"));
  container.querySelector("#btn-adm-reject-admin")?.addEventListener("click", () => handleDeskAction("rejected"));
  container.querySelector("#btn-adm-reject-overdue")?.addEventListener("click", () =>
    handleDeskAction("rejected", "Ditolak karena tenggat waktu perbaikan administrasi (7 hari) terlewat.")
  );

  container.querySelector("#btn-adm-dl-blind")?.addEventListener("click", async () => {
    if (!state.adminBlindPreview) return;
    try {
      await handleDeskAction("passed");
      downloadJson(`mira_blind_review_${state.adminBlindPreview.blind_code}.json`, state.adminBlindPreview);
      onToast(`Paket ${state.adminBlindPreview.blind_code} lolos kelengkapan & diunduh.`);
    } catch (err) {
      onToast(err.message, true);
    }
  });

  container.querySelector("#btn-adm-queue-blind")?.addEventListener("click", async () => {
    if (!state.adminBlindPreview) return;
    const queue = loadReviewQueue(catalog);
    const nextQueue = [state.adminBlindPreview, ...queue.filter((q) => q.blind_code !== state.adminBlindPreview.blind_code)];
    saveReviewQueue(nextQueue);
    if (localActive) {
      await fetchLocalApiJson("/api/local/save-blind-package", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state.adminBlindPreview),
      }).catch(() => {});
    }
    onToast(`Paket ${state.adminBlindPreview.blind_code} dimasukkan ke Antrean Reviewer lokal.`);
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
      if (!parsed || typeof parsed !== "object" || !ALLOWED_TOKEN_KINDS.has(String(parsed.kind || ""))) {
        throw new Error("Berkas bukan token ubah kata sandi MIRA/NOVA yang valid.");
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

  container.querySelector("#adm-bima-mode")?.addEventListener("change", (e) => {
    state.admBimaImportMode = e.target.value;
  });

  container.querySelector("#btn-adm-dl-exec-template")?.addEventListener("click", () => {
    const overlayMap = new Map();
    for (const it of [...(catalog?.external_grants || []), ...loadAdminExternalOverlay()]) {
      const n = normalizeExternalRecord(it);
      overlayMap.set(n.external_key, n);
    }
    const xml = buildExecutionDocsTemplateExcelXml({ external_grants: Array.from(overlayMap.values()) });
    const blob = new Blob([xml], { type: "application/vnd.ms-excel;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Template_Rekap_5_Berkas_BIMA_${new Date().toISOString().slice(0, 10).replace(/-/g, "")}.xls`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast("Template Excel 5 Berkas BIMA berhasil diunduh.");
  });

  const fileToBase64 = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || "");
        const idx = res.indexOf(",");
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = () => reject(new Error("Gagal membaca isi berkas."));
      reader.readAsDataURL(file);
    });

  container.querySelector("#adm-inp-bima-file")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const mode = container.querySelector("#adm-bima-mode")?.value || state.admBimaImportMode || "proposals";
    const ext = `.${String(file.name.split(".").pop() || "").toLowerCase()}`;

    try {
      if (localActive) {
        const content_base64 = await fileToBase64(file);
        const res = await fetchLocalApiJson("/api/local/import-bima-excel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode, filename: file.name, content_base64, apply: false }),
        });
        if (!res.ok) {
          throw new Error(res.data?.error || "Pratinjau impor Excel BIMA gagal.");
        }
        state.admBimaLocalPreview = {
          mode,
          filename: file.name,
          content_base64,
          summary: res.data.summary || {},
        };
        state.admBimaPreviewOk = true;
        state.admBimaPreviewMsg = `Pratinjau berkas "${file.name}" siap. Klik Simpan Permanen ke Database & Rebuild MIRA untuk menerapkan.`;
        onToast("Pratinjau Excel BIMA siap!");
        rerender();
        return;
      }

      if (ext === ".xlsx" || ext === ".xls") {
        state.admBimaLocalPreview = null;
        state.admBimaPreviewOk = false;
        state.admBimaPreviewMsg =
          "Untuk impor file Excel .xlsx/.xls langsung ke database, jalankan BUKA_MIRA_WEB.bat atau buka Back-Office Laravel (/nova/external-grants).";
        onToast(state.admBimaPreviewMsg, true);
        rerender();
        return;
      }

      const text = await file.text();
      const parsed = parseBimaDelimitedText(text, mode, catalog);
      const currentOverlay = loadAdminExternalOverlay();
      const map = new Map();
      for (const it of [...(catalog?.external_grants || []), ...currentOverlay]) {
        const n = normalizeExternalRecord(it);
        map.set(n.external_key, n);
      }

      let updatedCount = 0;
      const previewRows = [];
      if (mode === "proposals") {
        for (const it of parsed.items) {
          const prev = map.get(it.external_key);
          map.set(it.external_key, normalizeExternalRecord({ ...(prev || {}), ...it }));
          updatedCount += 1;
          previewRows.push({
            action: prev ? "update" : "create",
            fiscal_year: it.fiscal_year,
            title: it.title,
            leader_name: it.leader_name,
          });
        }
      } else if (mode === "rejected-reviews") {
        const normT = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const normL = (s) =>
          String(s || "")
            .toLowerCase()
            .replace(/\b(prof|dr|ir|drs|dra|hj|h|phd|se|st|skom|spd|sh|mm|mkom|mt|msi|mpd|ms|ssos|spsi|ssi|sak)\b\.?/g, "")
            .replace(/[^a-z0-9]/g, "");
        const values = Array.from(map.values()).sort((a, b) => Number(b.fiscal_year || 0) - Number(a.fiscal_year || 0));
        for (const rev of parsed.items) {
          let cands = values.filter(
            (v) => v.source_type === "bima" && normT(v.title) === normT(rev.title) && (!rev.fiscal_year || Number(v.fiscal_year) === Number(rev.fiscal_year))
          );
          if (cands.length === 0 && rev.fiscal_year) {
            cands = values.filter((v) => v.source_type === "bima" && normT(v.title) === normT(rev.title));
          }
          if (cands.length > 1 && rev.leader_name) {
            const byLeader = cands.filter((c) => normL(c.leader_name) === normL(rev.leader_name));
            if (byLeader.length > 0) cands = byLeader;
          }
          const latestYr = cands.length > 0 ? Math.max(...cands.map((c) => Number(c.fiscal_year || 0))) : 0;
          const latestCands = cands.filter((c) => Number(c.fiscal_year || 0) === latestYr);
          const match =
            latestCands.find((c) => c.funding_status === "rejected") ||
            latestCands.find((c) => c.funding_status === "submitted") ||
            latestCands[0] ||
            null;
          if (match) {
            match.reviewer_notes_dppm = rev.reviewer_notes_dppm;
            if (match.funding_status === "submitted") match.funding_status = "rejected";
            map.set(match.external_key, normalizeExternalRecord(match));
            updatedCount += 1;
            previewRows.push({
              action: "attach_note",
              fiscal_year: match.fiscal_year,
              title: match.title,
              note_excerpt: rev.reviewer_notes_dppm.slice(0, 90),
            });
          }
        }
      } else {
        const normT = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const values = Array.from(map.values());
        for (const row of parsed.items) {
          let match = row.external_key ? map.get(row.external_key) : null;
          if (!match && row.title) {
            match = values.find(
              (v) => normT(v.title) === normT(row.title) && (!row.fiscal_year || Number(v.fiscal_year) === Number(row.fiscal_year))
            );
          }
          if (match && Object.keys(row.changes || {}).length > 0) {
            const updated = normalizeExternalRecord({ ...match, ...row.changes });
            map.set(updated.external_key, updated);
            updatedCount += 1;
            previewRows.push({
              action: "update_docs",
              fiscal_year: updated.fiscal_year,
              title: updated.title,
              updated_fields: Object.keys(row.changes),
            });
          }
        }
      }

      saveAdminExternalOverlay(Array.from(map.values()));
      state.admBimaLocalPreview = {
        mode,
        filename: file.name,
        content_base64: "",
        summary: {
          total_rows: parsed.total,
          created_count: updatedCount,
          updated_count: updatedCount,
          matched_count: updatedCount,
          unmatched_count: Math.max(0, parsed.total - updatedCount),
          invalid_url_count: (parsed.invalidUrls || []).length,
          preview: previewRows,
        },
      };
      state.admBimaPreviewOk = true;
      state.admBimaPreviewMsg =
        mode === "proposals"
          ? `Pratinjau CSV Monitoring Usulan BIMA berhasil: ${parsed.total} baris dimuat ke rekap sesi perangkat ini.`
          : mode === "rejected-reviews"
            ? `Pratinjau CSV Hasil Review DPPM berhasil: ${updatedCount} dari ${parsed.total} catatan reviewer ditempelkan.`
            : `Pratinjau CSV Rekap 5 Berkas berhasil: ${updatedCount} judul diperbarui (${(parsed.invalidUrls || []).length} tautan tidak valid dilewati).`;
      onToast(state.admBimaPreviewMsg);
      rerender();
    } catch (err) {
      state.admBimaPreviewOk = false;
      state.admBimaPreviewMsg = `Gagal memproses berkas BIMA: ${err.message}`;
      onToast(state.admBimaPreviewMsg, true);
      rerender();
    }
  });

  container.querySelector("#btn-adm-bima-apply-local")?.addEventListener("click", async () => {
    const lp = state.admBimaLocalPreview;
    if (!lp || !lp.content_base64) return;
    const btn = container.querySelector("#btn-adm-bima-apply-local");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Menyimpan & Rebuild MIRA...";
    }
    try {
      const res = await fetchLocalApiJson("/api/local/import-bima-excel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: lp.mode,
          filename: lp.filename,
          content_base64: lp.content_base64,
          apply: true,
        }),
      });
      if (!res.ok) {
        throw new Error(res.data?.error || "Gagal menyimpan impor BIMA ke database.");
      }
      state.admBimaLocalPreview = { ...lp, content_base64: "", summary: res.data.summary || lp.summary };
      state.admBimaPreviewOk = true;
      state.admBimaPreviewMsg = `Impor "${lp.filename}" berhasil disimpan permanen ke database & paket MIRA diperbarui.`;
      if (typeof onRefreshCatalog === "function") {
        await onRefreshCatalog();
      }
      onToast("Data BIMA tersimpan ke database & MIRA diperbarui!");
      rerender();
    } catch (err) {
      state.admBimaPreviewOk = false;
      state.admBimaPreviewMsg = `Gagal menyimpan permanen: ${err.message}`;
      onToast(state.admBimaPreviewMsg, true);
      rerender();
    }
  });

  container.querySelectorAll("[data-adm-ext-dppm]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.admExtDppmKey = btn.getAttribute("data-adm-ext-dppm");
      rerender();
    });
  });
  container.querySelector("#btn-adm-ext-dppm-close")?.addEventListener("click", closeAdmDppmModal);
  container.querySelector("#btn-adm-ext-dppm-ok")?.addEventListener("click", closeAdmDppmModal);
  container.querySelector("#adm-ext-dppm-backdrop")?.addEventListener("click", (e) => {
    if (e.target?.id === "adm-ext-dppm-backdrop") closeAdmDppmModal();
  });

  container.querySelectorAll("[data-adm-ext-verify]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const extKey = btn.getAttribute("data-adm-ext-verify");
      const nextSt = btn.getAttribute("data-adm-ext-st");
      const overlay = loadAdminExternalOverlay();
      const all = [...(catalog?.external_grants || []), ...overlay];
      const map = new Map(all.map((it) => [normalizeExternalRecord(it).external_key, normalizeExternalRecord(it)]));
      const target = map.get(extKey);
      if (target) {
        target.verification_status = nextSt;
        target.verified_at = new Date().toISOString();
        map.set(extKey, target);
        saveAdminExternalOverlay(Array.from(map.values()));
        onToast(`Status verifikasi diperbarui menjadi ${EXTERNAL_VERIFICATION_LABELS[nextSt] || nextSt}.`);
        rerender();
      }
    });
  });
}