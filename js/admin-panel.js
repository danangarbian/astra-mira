/**
 * MIRA Web Admin LP2M Panel (#/admin).
 * Strictly accessible ONLY when `authAdapter.isAdmin() === true` (`role === "admin_lp2m"`).
 * Features:
 * 1) Manage Reviewer & Validator role assignments across 84 lecturers
 * 2) 1-Click Rebuild, Local Repo Sync (`astra-mira`), & Confirmed GitHub Push (via local_control_server.py)
 * 3) Apply lecturer PBKDF2 password change token (.json) across MIRA + LYRA + VEGA
 */

import { escHtml, svgIcon } from "./proposal-wizard.js";

const ALLOWED_TOKEN_KINDS = new Set(["mira_password_change_request", "nova_password_change_request"]);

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

export function createInitialRoleDraft(lecturersDirectory = []) {
  const reviewers = new Set();
  const validators = new Set();
  for (const lec of lecturersDirectory || []) {
    if (!lec?.key) continue;
    if (lec.roles?.is_reviewer === true) reviewers.add(lec.key);
    if (lec.roles?.is_validator === true) validators.add(lec.key);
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

export function buildRoleAssignmentsPayload(draft) {
  return {
    schema_version: "1.0",
    assigned_by: "Admin LP2M",
    updated_at: new Date().toISOString(),
    notes: "Daftar resmi key dosen yang ditunjuk Admin LP2M sebagai Reviewer Hibah atau Validator / Desk Eval.",
    reviewers: Array.from(draft?.reviewers || []).sort(),
    validators: Array.from(draft?.validators || []).sort(),
  };
}

export function filterAdminLecturers(lecturersDirectory = [], draft = null, query = "", filterMode = "all") {
  const q = String(query || "").trim().toLowerCase();
  return (lecturersDirectory || []).filter((l) => {
    const isRev = Boolean(draft?.reviewers?.has(l.key));
    const isVal = Boolean(draft?.validators?.has(l.key));
    if (filterMode === "reviewer" && !isRev) return false;
    if (filterMode === "validator" && !isVal) return false;
    if (filterMode === "unassigned" && (isRev || isVal)) return false;
    if (q) {
      const hay = `${l.name || ""} ${l.prodi || ""} ${l.fakultas || ""} ${l.key || ""}`.toLowerCase();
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
  const { authAdapter, catalog, state, onToast, downloadJson, onRefreshCatalog } = ctx;

  if (!authAdapter?.isAdmin()) {
    container.innerHTML = renderAdminBlockedCardHtml();
    return;
  }

  const lecturersDir = catalog?.lecturers_directory || [];
  if (!state.adminRoleDraft) {
    state.adminRoleDraft = createInitialRoleDraft(lecturersDir);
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

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <h2 class="card-title">${svgIcon("sliders")} Panel Admin LP2M — Pusat Kontrol Ekosistem MIRA</h2>
            <span class="badge badge-green">Sesi Resmi Admin LP2M</span>
            ${draft.dirty ? `<span class="badge badge-gold">Perubahan Belum Disimpan</span>` : ""}
          </div>
          <p class="card-subtitle">Kelola penugasan resmi Reviewer &amp; Validator, sinkronisasi 1-klik repo GitHub <code>astra-mira</code>, dan terapkan token ubah sandi dosen.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-adm-refresh-status">${svgIcon("refresh")} Cek Server Lokal</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-adm-dl-roles">${svgIcon("download")} Unduh role_assignments.json</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-adm-save-roles" ${localActive && !jobState.running ? "" : "disabled"}>${svgIcon("save")} Simpan Permanen &amp; Rebuild Cepat</button>
        </div>
      </div>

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
          <div class="kpi-label">Validator Aktif</div>
          <div class="kpi-value" id="adm-kpi-val">${escHtml(totalVal)}</div>
          <div class="kpi-sub">Akses modul Validasi / Evaluasi Meja</div>
        </div>
      </div>

      <h3 style="margin:0 0 10px;font-size:15px;color:var(--bima-navy);">1. Kelola Penugasan Reviewer &amp; Validator (${totalDosen} Dosen)</h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
        <button type="button" class="btn btn-sm ${filterMode === "all" ? "btn-primary" : "btn-outline"}" data-adm-filter="all" aria-pressed="${filterMode === "all" ? "true" : "false"}">Semua (${totalDosen})</button>
        <button type="button" class="btn btn-sm ${filterMode === "reviewer" ? "btn-primary" : "btn-outline"}" data-adm-filter="reviewer" aria-pressed="${filterMode === "reviewer" ? "true" : "false"}">Reviewer (${totalRev})</button>
        <button type="button" class="btn btn-sm ${filterMode === "validator" ? "btn-primary" : "btn-outline"}" data-adm-filter="validator" aria-pressed="${filterMode === "validator" ? "true" : "false"}">Validator (${totalVal})</button>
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
              <th width="180">Validator / Evaluasi Meja</th>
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
                      return `
                        <tr>
                          <td>
                            <b>${escHtml(l.name)}</b>
                            <div style="font-size:12px;color:var(--text-muted);"><code>${escHtml(l.key)}</code>${l.sinta_id ? ` &bull; SINTA ${escHtml(l.sinta_id)}` : ""}</div>
                          </td>
                          <td>${escHtml(l.prodi || "-")}<div style="font-size:12px;color:var(--text-muted);">${escHtml(l.fakultas || "-")}</div></td>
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
          <p class="card-subtitle">Sinkronkan paket <code>SIAP_UPLOAD_GITHUB/1_UNTUK_GITHUB_PAGES_LIVE_WEB/</code> ke folder repositori GitHub lokal dan push dengan konfirmasi eksplisit.</p>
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
          Gunakan tombol <b>Unduh role_assignments.json</b> di atas lalu simpan ke <code>data/role_assignments.json</code>, atau jalankan <b><code>BUKA_MIRA_WEB.bat</code></b> di komputer lokal (<code>http://127.0.0.1:8099</code>) untuk mengaktifkan <b>Simpan Permanen, 1-Klik Rebuild &amp; Sinkronisasi Repo <code>astra-mira</code>, serta Push GitHub</b>.
        </div>`
      }
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("key")} 3. Utilitas Terapkan Token Ubah Kata Sandi Dosen (<code>.json</code>)</h3>
          <p class="card-subtitle">Unggah berkas <code>mira_password_change_*.json</code> atau <code>nova_password_change_*.json</code> dari dosen untuk disinkronkan ke <b>MIRA + LYRA + VEGA</b> (0 kata sandi mentah).</p>
        </div>
      </div>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
        <label class="btn btn-outline btn-sm" for="adm-inp-pwd-token" style="cursor:pointer;">
          ${svgIcon("upload")} Pilih &amp; Terapkan Token Hash (.json)
          <input type="file" accept=".json,application/json" id="adm-inp-pwd-token" class="sr-only" />
        </label>
        <span style="font-size:12.5px;color:var(--text-muted);">
          ${
            localActive
              ? "Server lokal aktif — token akan langsung diterapkan ke MIRA + LYRA + VEGA + paket GitHub."
              : "Mode statis — unggah untuk memvalidasi token dan tampilkan perintah CLI manage_ecosystem_passwords.py."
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
            if (typeof onRefreshCatalog === "function") {
              await onRefreshCatalog();
            }
            draft.dirty = false;
            state.adminFeedback = { ok: true, message: "Rebuild & sinkronisasi MIRA Web selesai dengan sukses." };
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

  container.querySelector("#btn-adm-dl-roles")?.addEventListener("click", () => {
    const payload = buildRoleAssignmentsPayload(draft);
    downloadJson("role_assignments.json", payload);
    onToast("role_assignments.json berhasil diunduh.");
  });

  container.querySelector("#btn-adm-refresh-status")?.addEventListener("click", async () => {
    const res = await fetchLocalApiJson("/api/local/status");
    state.localStatus = res.ok ? res.data : { local_control: false };
    onToast(res.ok ? "Server lokal terhubung." : "Server lokal tidak aktif.", !res.ok);
    rerender();
  });

  container.querySelector("#btn-adm-save-roles")?.addEventListener("click", async () => {
    const payload = buildRoleAssignmentsPayload(draft);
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
    state.adminFeedback = { ok: true, message: "Menyimpan role_assignments.json & menjalankan rebuild cepat..." };
    rerender();
    if (state.localJobState.running) {
      pollJobUntilDone();
    } else if (typeof onRefreshCatalog === "function") {
      await onRefreshCatalog();
      draft.dirty = false;
      rerender();
    }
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
          message: `Token ${file.name} valid (0 plaintext). Jalankan secara lokal: python scripts/manage_ecosystem_passwords.py --apply-request "${file.name}"`,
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