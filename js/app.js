/**
 * MIRA Web Main Application Controller.
 * Management of Institutional Research & Academic-grants — LP2M ITB Asia Malang.
 * Pure ESM, zero node_modules, XSS-safe DOM rendering.
 */

import {
  renderAdminExecutionMatrix,
  renderAdminPage,
  renderAdminProposalsHub,
  renderAdminReviewsRecap,
  renderAdminValidationDisbursement,
} from "./admin-panel.js";
import { AstraAuthAdapter } from "./auth-adapter.js";
import { renderExternalGrantsPage } from "./external-grants.js";
import { loadCustomOutputLinks, renderOutputLinkerPage } from "./output-linker.js";
import { renderPasswordManagerPage } from "./password-manager.js";
import {
  bindCoLecturerInvitationHandlers,
  combineQuotaProposals,
  computeCallQuotaUsage,
  createEmptyProposalDraft,
  escHtml,
  filterTemplatesByDomain,
  formatIdr,
  getLecturerQuotaFromUsage,
  getSubmissionLockInfo,
  isLecturerLeaderOfSubmission,
  openPrintableCompilationWindow,
  renderCoLecturerInvitationsCardHtml,
  renderProposalPage,
  safeHref,
  svgIcon,
} from "./proposal-wizard.js";
import {
  applyEffectiveRolesToLecturer,
  clearBrowserRoleOverrides,
  getRoleAssignedBy,
  isLecturerReviewer,
  isLecturerValidator,
  renderReviewerPage,
  renderValidatorPage,
  saveBrowserRoleOverrides,
} from "./reviewer-panel.js";
import { bindTimelineWidgetHandlers, renderTimelineWidgetHtml } from "./timeline-widget.js";
import {
  applyExecutionProgressToSubmission,
  loadCycleSchedule,
  loadWorkflowSubmissions,
  resolveActiveScheduleGates,
  saveCycleSchedule,
  saveWorkflowSubmissions,
  syncWorkflowToLocalServer,
  upsertWorkflowSubmission,
} from "./workflow-store.js";

const EXECUTION_STORAGE_PREFIX = "mira_execution_reports_v1:";

const HASH_TO_MENU = {
  "#/dashboard": "dashboard",
  "#/admin": "admin",
  "#/usulan": "proposal",
  "#/hibah-eksternal": "external",
  "#/tautan-luaran": "linker",
  "#/pelaksanaan": "execution",
  "#/monev": "execution",
  "#/reviewer": "reviewer",
  "#/validator": "validator",
  "#/akun-password": "password",
};

const MENU_TO_HASH = Object.fromEntries(
  Object.entries(HASH_TO_MENU).map(([h, m]) => [m, h])
);

const authAdapter = new AstraAuthAdapter({
  mode: "local_hash",
  directoryUrl: "data/auth_directory.json",
});

const appState = {
  activeMenu: "dashboard",
  catalog: null,
  lecturer: null,
  selectedGrantCallId: 1,
  proposalDraft: null,
  linkerFilter: "all",
  linkerQuery: "",
  linkerShowRecs: false,
  reviewState: null,
  validatorState: null,
  lastPasswordRequest: null,
  sidebarOpen: false,
  dashTimeline: { state: "draft", completedReviews: 0, selectedIdxByDomain: {} },
  execTimelineIdx: null,
  localWorkflowSynced: false,
  lanMode: false,
  rawLecturer: null,
  lastHydratedDigest: "",
};

export function resolveMenuFromHash(hashStr = "") {
  const clean = String(hashStr || "").trim().toLowerCase().split("?")[0];
  return HASH_TO_MENU[clean] || null;
}

export function avatarFallbackDataUri(name) {
  const parts = String(name || "MR")
    .replace(/^(?:prof\.?|dr\.?|ir\.?|drs\.?|dra\.?)\s+/i, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const init =
    parts.length === 0
      ? "MR"
      : parts.length === 1
        ? parts[0].slice(0, 2).toUpperCase()
        : (parts[0][0] + parts[1][0]).toUpperCase();
  const safeInit = init.replace(/[^A-Z0-9]/g, "") || "MR";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="#1e3a8a"/><circle cx="48" cy="48" r="44" fill="none" stroke="#f59e0b" stroke-width="3"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#fef3c7" font-family="Segoe UI,Arial,sans-serif" font-weight="700" font-size="32">${safeInit}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function formatNum(val) {
  const n = Number(val || 0);
  return Number.isFinite(n) ? n.toLocaleString("id-ID") : "0";
}

function formatDateShort(raw) {
  const s = String(raw || "").trim();
  if (!s) return "-";
  return s.slice(0, 10);
}

const DEFAULT_ECOSYSTEM_URLS = {
  astra: "https://danangarbian.github.io/astra-lppm/",
  lyra: "https://danangarbian.github.io/astra-lyra/",
  vega: "https://danangarbian.github.io/astra-vega/",
  mira: "https://danangarbian.github.io/astra-mira/",
};

function renderAppSwitcherHtml(eco = {}, variant = "topbar") {
  const astraUrl = safeHref(eco?.astra) || DEFAULT_ECOSYSTEM_URLS.astra;
  const lyraUrl = safeHref(eco?.lyra) || DEFAULT_ECOSYSTEM_URLS.lyra;
  const vegaUrl = safeHref(eco?.vega) || DEFAULT_ECOSYSTEM_URLS.vega;
  const miraUrl = safeHref(eco?.mira) || DEFAULT_ECOSYSTEM_URLS.mira;
  const cls = variant === "drawer" ? "app-switcher app-switcher-drawer" : "app-switcher topbar-app-switcher";
  return `
    <nav class="${cls}" aria-label="Pengalih Portal Ekosistem ASTRA">
      ${variant === "topbar" ? `<span class="switcher-label">Ekosistem ASTRA:</span>` : ""}
      <a class="switcher-pill" href="${escHtml(astraUrl)}" target="_blank" rel="noopener noreferrer" title="ASTRA — Akreditasi &amp; IKU">ASTRA</a>
      <a class="switcher-pill" href="${escHtml(lyraUrl)}" target="_blank" rel="noopener noreferrer" title="LYRA — Direktori Jurnal &amp; CFP">LYRA</a>
      <a class="switcher-pill" href="${escHtml(vegaUrl)}" target="_blank" rel="noopener noreferrer" title="VEGA — Profil Peneliti &amp; Publikasi">VEGA</a>
      <a class="switcher-pill active" href="${escHtml(miraUrl)}" aria-current="page" title="MIRA — Hibah Riset &amp; PkM (Halaman Aktif)">MIRA</a>
    </nav>
  `;
}

function announceStatus(message) {
  const live = document.getElementById("mira-live-status");
  if (live) {
    live.textContent = "";
    setTimeout(() => {
      live.textContent = String(message || "");
    }, 30);
  }
}

function openConfirmModal({
  title = "Konfirmasi Tindakan",
  message = "Apakah Anda yakin ingin melanjutkan tindakan ini?",
  confirmLabel = "Ya, Lanjutkan",
  cancelLabel = "Batal",
  confirmVariant = "primary",
  triggerEl = null,
  onConfirm = null,
} = {}) {
  const modalRoot = document.getElementById("mira-modal-root");
  if (!modalRoot) {
    if (typeof onConfirm === "function") onConfirm();
    return;
  }

  const prevFocus = triggerEl || document.activeElement;
  const confirmCls = confirmVariant === "danger" ? "btn-danger" : confirmVariant === "gold" ? "btn-gold" : "btn-primary";

  modalRoot.innerHTML = `
    <div class="mira-modal-backdrop" id="mira-modal-backdrop">
      <div class="mira-modal" role="dialog" aria-modal="true" aria-labelledby="mira-modal-title" aria-describedby="mira-modal-desc">
        <div class="mira-modal-header">
          <h2 class="mira-modal-title" id="mira-modal-title">${escHtml(title)}</h2>
          <button type="button" class="mira-modal-close" id="mira-modal-close" aria-label="Tutup dialog">${svgIcon("x")}</button>
        </div>
        <div class="mira-modal-body" id="mira-modal-desc">
          <p style="margin:0;">${escHtml(message)}</p>
        </div>
        <div class="mira-modal-footer">
          <button type="button" class="btn btn-outline" id="mira-modal-cancel">${escHtml(cancelLabel)}</button>
          <button type="button" class="btn ${confirmCls}" id="mira-modal-confirm">${escHtml(confirmLabel)}</button>
        </div>
      </div>
    </div>
  `;

  const backdrop = modalRoot.querySelector("#mira-modal-backdrop");
  const dialog = modalRoot.querySelector(".mira-modal");
  const closeBtn = modalRoot.querySelector("#mira-modal-close");
  const cancelBtn = modalRoot.querySelector("#mira-modal-cancel");
  const confirmBtn = modalRoot.querySelector("#mira-modal-confirm");

  const getFocusable = () =>
    Array.from(
      dialog.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')
    );

  const closeModal = () => {
    document.removeEventListener("keydown", onKeyDown);
    modalRoot.innerHTML = "";
    if (prevFocus && typeof prevFocus.focus === "function") {
      prevFocus.focus();
    }
  };

  const onKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeModal();
      return;
    }
    if (e.key === "Tab") {
      const focusables = getFocusable();
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  document.addEventListener("keydown", onKeyDown);
  backdrop?.addEventListener("click", (e) => {
    if (e.target === backdrop) closeModal();
  });
  closeBtn?.addEventListener("click", closeModal);
  cancelBtn?.addEventListener("click", closeModal);
  confirmBtn?.addEventListener("click", () => {
    const fn = onConfirm;
    closeModal();
    if (typeof fn === "function") fn();
  });

  if (cancelBtn && typeof cancelBtn.focus === "function") {
    cancelBtn.focus();
  }
}

function showToast(message, isError = false) {
  const box = document.getElementById("mira-toast-container");
  if (!box) return;
  const el = document.createElement("div");
  el.className = `mira-toast ${isError ? "error" : ""}`;
  el.setAttribute("role", isError ? "alert" : "status");
  el.textContent = String(message || "");
  box.appendChild(el);
  announceStatus(message);
  setTimeout(() => {
    el.remove();
  }, 4500);
}

function downloadJson(filename, payload) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function loadExecutionReports(userHash) {
  if (!globalThis.localStorage || !userHash) return {};
  try {
    const raw = globalThis.localStorage.getItem(`${EXECUTION_STORAGE_PREFIX}${userHash}`);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveExecutionReports(userHash, data) {
  if (!globalThis.localStorage || !userHash) return;
  try {
    globalThis.localStorage.setItem(`${EXECUTION_STORAGE_PREFIX}${userHash}`, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

async function fetchCatalog(forceReload = false) {
  if (appState.catalog && !forceReload) return appState.catalog;
  const resp = await fetch("data/mira_catalog.json", { cache: "no-store" });
  if (!resp.ok) throw new Error(`Gagal memuat katalog MIRA (HTTP ${resp.status}).`);
  appState.catalog = await resp.json();
  return appState.catalog;
}

async function hydrateWorkflowFromLocalServer(forceRefresh = false) {
  if (typeof globalThis.fetch !== "function") return false;
  try {
    const resp = await globalThis.fetch("/api/local/workflow-state", { cache: "no-store" });
    if (!resp.ok) return false;
    const data = await resp.json().catch(() => null);
    if (!data || data.ok === false) return false;

    appState.localWorkflowSynced = true;
    appState.lanMode = Boolean(data.lan_mode);

    const digest = JSON.stringify({
      s: Array.isArray(data.submissions) ? data.submissions : null,
      sc: data.schedule || null,
      r: "uat_role_overrides" in data ? data.uat_role_overrides : undefined,
    });
    const changed = forceRefresh || digest !== appState.lastHydratedDigest;
    appState.lastHydratedDigest = digest;

    if (Array.isArray(data.submissions)) {
      saveWorkflowSubmissions(data.submissions);
    }
    if (data.schedule && typeof data.schedule === "object") {
      saveCycleSchedule(data.schedule);
    }
    if ("uat_role_overrides" in data) {
      if (
        data.uat_role_overrides &&
        typeof data.uat_role_overrides === "object" &&
        (Array.isArray(data.uat_role_overrides.reviewers) || Array.isArray(data.uat_role_overrides.validators))
      ) {
        saveBrowserRoleOverrides(data.uat_role_overrides);
      } else if (data.uat_role_overrides === null) {
        clearBrowserRoleOverrides();
      }
    }

    let rolesChanged = false;
    if (appState.lecturer && !authAdapter.isAdmin()) {
      const prevRev = isLecturerReviewer(appState.lecturer);
      const prevVal = isLecturerValidator(appState.lecturer);
      const baseLec = appState.rawLecturer || appState.lecturer;
      appState.lecturer = applyEffectiveRolesToLecturer(baseLec);
      const nextRev = isLecturerReviewer(appState.lecturer);
      const nextVal = isLecturerValidator(appState.lecturer);
      rolesChanged = prevRev !== nextRev || prevVal !== nextVal;
    }
    return { ok: true, changed, rolesChanged };
  } catch {
    return false;
  }
}

async function loadAuthenticatedLecturer(session) {
  const catalog = await fetchCatalog();
  if (session?.role === "admin_lp2m") {
    appState.rawLecturer = null;
    appState.lecturer = {
      schema_version: "1.0",
      roles: { is_reviewer: true, is_validator: true, assigned_by: "Admin LP2M" },
      profile: {
        key: "admin_lp2m",
        user_hash: session.user_hash || "",
        person_id: null,
        name: session.name || "Admin LP2M ITB Asia Malang",
        display_name: session.name || "Admin LP2M ITB Asia Malang",
        prodi: session.prodi || "LP2M",
        fakultas: session.fakultas || "ITB Asia Malang",
        jabfung: "Admin LP2M",
        sinta_id: "",
        avatar_url: "",
        roles: { is_reviewer: true, is_validator: true, assigned_by: "Admin LP2M" },
      },
      vega_track_record: { sinta_score_3yr: 0, sinta_score_overall: 0, counts: {}, discontinued_alerts: [] },
      researches: [],
      pkms: [],
      publications: [],
      iprs: [],
      activity_links: [],
      obligations: [],
      disbursements: [],
    };
    appState.catalog = catalog;
    return;
  }
  const dir = catalog.lecturers_directory || [];
  let match = dir.find((l) => l.user_hash && l.user_hash === session.user_hash);
  if (!match && session.name) {
    const sLow = String(session.name).trim().toLowerCase();
    match = dir.find((l) => String(l.name || "").trim().toLowerCase() === sLow);
  }
  if (!match) {
    throw new Error("Profil dosen tidak ditemukan di direktori katalog MIRA.");
  }
  const resp = await fetch(`data/lecturers/${encodeURIComponent(match.key)}.json`, { cache: "no-store" });
  if (!resp.ok) {
    throw new Error(`Gagal memuat data dosen ${match.key} (HTTP ${resp.status}).`);
  }
  const rawLecturer = await resp.json();
  appState.rawLecturer = rawLecturer;
  appState.lecturer = applyEffectiveRolesToLecturer(rawLecturer);
  appState.catalog = catalog;
  appState.reviewState = null;
  appState.validatorState = null;
}

function renderLoginScreen(root, errorMsg = "") {
  root.innerHTML = `
    <div class="login-screen">
      <header class="login-topbar">
        <div class="login-brand-row">
          <img src="assets/mira-emblem.png" alt="MIRA" width="40" height="40" class="mira-emblem-img" />
          <div>
            <div class="login-brand-title">MIRA</div>
            <div class="login-brand-sub">Management of Institutional Research &amp; Academic-grants &bull; LP2M ITB Asia Malang</div>
          </div>
        </div>
        ${renderAppSwitcherHtml(appState.catalog?.ecosystem_links || {}, "topbar")}
      </header>

      <main class="login-center">
        <section class="login-card" aria-label="Masuk Portal Dosen MIRA">
          <div class="login-card-header">
            <img src="assets/mira-emblem.png" alt="Logo MIRA" width="72" height="72" class="mira-emblem-img" />
            <h1>Masuk Portal Hibah MIRA</h1>
            <p>Management of Institutional Research &amp; Academic-grants<br/>LP2M Institut Teknologi dan Bisnis Asia Malang</p>
            <span class="login-pill">Akun Terpadu Ekosistem ASTRA (LYRA &bull; VEGA &bull; MIRA)</span>
          </div>

          ${errorMsg ? `<div class="alert alert-danger" role="alert">${escHtml(errorMsg)}</div>` : ""}

          <form id="mira-login-form">
            <div class="form-group">
              <label class="form-label" for="login-identifier">NIDN / NUPTK / Username Admin LP2M</label>
              <input
                type="text"
                class="form-control"
                id="login-identifier"
                name="identifier"
                autocomplete="username"
                placeholder="NIDN (10 digit), NUPTK (16 digit), atau admin_lp2m"
                required
              />
            </div>

            <div class="form-group">
              <label class="form-label" for="login-password">Kata Sandi</label>
              <div class="input-password-wrap">
                <input
                  type="password"
                  class="form-control"
                  id="login-password"
                  name="password"
                  autocomplete="current-password"
                  placeholder="Masukkan kata sandi akun ASTRA Anda"
                  required
                />
                <button type="button" class="toggle-pwd-btn" id="toggle-login-pwd" aria-label="Tampilkan atau sembunyikan kata sandi">Lihat</button>
              </div>
            </div>

            <button type="submit" class="btn btn-primary btn-block" id="btn-login-submit">Masuk ke Portal MIRA &rarr;</button>
          </form>

          <div class="login-help-box">
            Gunakan NIDN, NUPTK, atau username resmi <code>admin_lp2m</code> serta kata sandi akun Ekosistem ASTRA (terhubung dengan LYRA &amp; VEGA).
            Lupa kata sandi? Hubungi Admin LP2M untuk reset sandi bawaan.
          </div>
        </section>
      </main>
    </div>
  `;

  const toggleBtn = root.querySelector("#toggle-login-pwd");
  const pwdInput = root.querySelector("#login-password");
  toggleBtn?.addEventListener("click", () => {
    if (!pwdInput) return;
    pwdInput.type = pwdInput.type === "password" ? "text" : "password";
    toggleBtn.textContent = pwdInput.type === "password" ? "Lihat" : "Tutup";
  });

  root.querySelector("#mira-login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const idVal = root.querySelector("#login-identifier")?.value || "";
    const pwVal = root.querySelector("#login-password")?.value || "";
    const btn = root.querySelector("#btn-login-submit");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Memverifikasi kredensial...";
    }
    try {
      const res = await authAdapter.login(idVal, pwVal);
      if (!res.ok) {
        renderLoginScreen(root, res.error || "Proses masuk gagal.");
        return;
      }
      await loadAuthenticatedLecturer(res.profile);
      await hydrateWorkflowFromLocalServer();
      if (authAdapter.isAdmin()) {
        appState.activeMenu = "admin";
        if (globalThis.location) {
          globalThis.location.hash = "#/admin";
        }
      } else {
        const fromHash = resolveMenuFromHash(globalThis.location?.hash || "");
        const nextMenu = fromHash && fromHash !== "admin" ? fromHash : "dashboard";
        appState.activeMenu = nextMenu;
        if (globalThis.location && fromHash === "admin") {
          globalThis.location.hash = "#/dashboard";
        }
      }
      renderApp();
    } catch (err) {
      renderLoginScreen(root, err.message || "Terjadi kesalahan saat masuk.");
    }
  });
}

function renderTemplateDomainTable(templates = []) {
  return `
    <div class="table-wrap">
      <table class="mira-table">
        <thead><tr><th>Tahapan</th><th>Nama Berkas Resmi</th><th>Ukuran</th><th>Unduh</th></tr></thead>
        <tbody>
          ${templates
            .map(
              (t) => `
            <tr>
              <td>${escHtml(t.stage_label)}</td>
              <td><b>${escHtml(t.filename)}</b></td>
              <td>${escHtml(Math.round((t.size_bytes || 0) / 1024))} KB</td>
              <td><a class="btn btn-outline btn-sm" href="${escHtml(t.download_url)}" download>${svgIcon("download")} .docx</a></td>
            </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

const EXECUTION_ACTIVE_STATES = new Set([
  "funded",
  "contract_signed",
  "execution",
  "progress_report",
  "monev",
  "semhas",
  "final_report",
  "output_verified",
  "closed",
]);

const EXECUTION_STAGE_RANK = {
  funded: 1,
  contract_signed: 1,
  execution: 2,
  progress_report: 3,
  monev: 4,
  semhas: 5,
  final_report: 6,
  output_verified: 7,
  closed: 8,
};

function renderSubmissionContractStripHtml(sub) {
  if (!sub || !EXECUTION_ACTIVE_STATES.has(String(sub.workflow_state || "").toLowerCase())) return "";
  const t1Amt = Number(sub.t1_amount_idr || Math.round(Number(sub.approved_budget_idr || 0) * 0.7));
  const t2Amt = Number(sub.t2_amount_idr || Math.max(0, Number(sub.approved_budget_idr || 0) - t1Amt));
  const t1Proof = safeHref(sub.t1_proof_url);
  const t2Proof = safeHref(sub.t2_proof_url);
  const t1Done = String(sub.t1_status || "").toLowerCase() === "disbursed";
  const t2Done = String(sub.t2_status || "").toLowerCase() === "disbursed";
  return `
    <div class="mira-dossier-box" style="margin-top:-6px;margin-bottom:16px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <strong style="color:var(--bima-navy);font-size:13px;">Status Kontrak &amp; Pencairan Dana (${escHtml(sub.grant_call_code || "-")})</strong>
        <span class="badge badge-green">Didanai: ${escHtml(formatIdr(sub.approved_budget_idr || 0))}</span>
      </div>
      <div class="mira-meta-grid" style="margin:0;">
        <div class="mira-meta-cell">
          <div class="mira-meta-label">Nomor SK &amp; Kontrak</div>
          <div class="mira-meta-val">SK: ${escHtml(sub.sk_number || "Menunggu LP2M")}<br/>Kontrak: ${escHtml(sub.contract_number || "Menunggu Kontrak")}</div>
        </div>
        <div class="mira-meta-cell">
          <div class="mira-meta-label">Termin 1 (70%)</div>
          <div class="mira-meta-val">${escHtml(formatIdr(t1Amt))} &bull; <span class="badge ${t1Done ? "badge-green" : "badge-gold"}">${t1Done ? "Cair" : "Proses"}</span>${t1Proof ? ` <a href="${escHtml(t1Proof)}" target="_blank" rel="noopener noreferrer">[Bukti]</a>` : ""}</div>
        </div>
        <div class="mira-meta-cell">
          <div class="mira-meta-label">Termin 2 (30%)</div>
          <div class="mira-meta-val">${escHtml(formatIdr(t2Amt))} &bull; <span class="badge ${t2Done ? "badge-green" : "badge-slate"}">${t2Done ? "Cair" : "Menunggu Luaran"}</span>${t2Proof ? ` <a href="${escHtml(t2Proof)}" target="_blank" rel="noopener noreferrer">[Bukti]</a>` : ""}</div>
        </div>
        <div class="mira-meta-cell">
          <div class="mira-meta-label">Aksi Pelaksanaan</div>
          <div class="mira-meta-val"><button type="button" class="btn btn-outline btn-sm" data-dash-goto-exec="${escHtml(sub.submission_id)}">Kelola Pelaksanaan &rarr;</button></div>
        </div>
      </div>
    </div>
  `;
}

export function renderDashboardPage(container, overrideCtx = null) {
  const catalog = overrideCtx?.catalog || appState.catalog;
  const lecturer = overrideCtx?.lecturer || appState.lecturer;
  const onToastFn = overrideCtx?.onToast || showToast;
  const onNavigateFn = overrideCtx?.onNavigate || navigateToMenu;
  const isAdmin = Boolean(overrideCtx?.authAdapter?.isAdmin?.() ?? authAdapter.isAdmin());

  const p = lecturer.profile || {};
  const tr = lecturer.vega_track_record || {};
  const cnt = tr.counts || {};
  const researches = lecturer.researches || [];
  const pkms = lecturer.pkms || [];
  const customLinks = loadCustomOutputLinks(p.user_hash);

  const canReview = isLecturerReviewer(lecturer);
  const canValidate = isLecturerValidator(lecturer);
  const assignedBy = getRoleAssignedBy(lecturer);

  const allActivities = [...researches, ...pkms];
  const linkedActCount = allActivities.filter(
    (a) =>
      (a.linked_publications || []).length > 0 ||
      customLinks.some((cl) => cl.domain === a.domain && Number(cl.project_id) === Number(a.id))
  ).length;
  const unlinkedActCount = Math.max(0, allActivities.length - linkedActCount);
  const discAlerts = tr.discontinued_alerts || [];

  const eco = catalog.ecosystem_links || {};
  const avatarSrc = safeHref(p.avatar_url) || avatarFallbackDataUri(p.display_name || p.name);
  const fallbackUri = avatarFallbackDataUri(p.display_name || p.name);

  const researchTemplates = filterTemplatesByDomain(catalog.templates || [], "research");
  const pkmTemplates = filterTemplatesByDomain(catalog.templates || [], "pkm");
  const quotaProposals = combineQuotaProposals(catalog, p.user_hash);
  const callQuotas = (catalog.grant_calls || []).map((gc) => {
    const usage = computeCallQuotaUsage(catalog, quotaProposals, gc);
    const mine = getLecturerQuotaFromUsage(usage, p, catalog);
    return { gc, mine, domainLabel: gc.domain === "pkm" ? "PkM" : "Penelitian" };
  });
  const quotaByCallId = Object.fromEntries(callQuotas.map((x) => [Number(x.gc.id), x]));

  const allSubs = loadWorkflowSubmissions(catalog);
  const lockInfo = getSubmissionLockInfo(catalog, lecturer, isAdmin);
  const gates = lockInfo.gates;
  const myLeaderSubs = allSubs.filter((s) => isLecturerLeaderOfSubmission(s, lecturer));
  const resSub = myLeaderSubs.find((s) => String(s.domain || "research").toLowerCase() === "research") || null;
  const pkmSub = myLeaderSubs.find((s) => String(s.domain || "").toLowerCase() === "pkm") || null;

  const activeProposalReviewsCount = (sub) =>
    Number(sub?.completed_reviews_count ?? (sub?.reviews || []).filter((r) => !r.stage || String(r.stage).toLowerCase() === "proposal").length);

  const liveTimelines = [];
  if (resSub && pkmSub) {
    liveTimelines.push({
      domKey: "research",
      idPrefix: "dash-tl-res",
      sub: resSub,
      title: `Timeline Hibah Penelitian (${resSub.grant_call_code || "MIRA-RES-2026-1"}) — ${resSub.title || "Usulan Aktif"}`,
    });
    liveTimelines.push({
      domKey: "pkm",
      idPrefix: "dash-tl-pkm",
      sub: pkmSub,
      title: `Timeline Hibah PkM (${pkmSub.grant_call_code || "MIRA-PKM-2026-1"}) — ${pkmSub.title || "Usulan Aktif"}`,
    });
  } else if (resSub || pkmSub) {
    const single = resSub || pkmSub;
    const isPkm = String(single.domain || "").toLowerCase() === "pkm";
    liveTimelines.push({
      domKey: isPkm ? "pkm" : "research",
      idPrefix: "dash-tl-main",
      sub: single,
      title: `${isPkm ? "Timeline Hibah PkM" : "Timeline Hibah Penelitian"} (${single.grant_call_code || (isPkm ? "MIRA-PKM-2026-1" : "MIRA-RES-2026-1")}) — ${single.title || "Usulan Aktif"}`,
    });
  } else {
    liveTimelines.push({
      domKey: "default",
      idPrefix: "dash-tl-main",
      sub: null,
      title: "Posisi & Timeline Progres 8-Tahap Hibah MIRA (Hulu ke Hilir)",
    });
  }

  const coInviteCardHtml = renderCoLecturerInvitationsCardHtml(allSubs, lecturer);
  const activePhaseRange = gates.phaseDates?.[gates.activePhaseKey]?.rangeLabel || "-";
  const submissionRange = gates.phaseDates?.submission?.rangeLabel || "1 Sep – 15 Okt 2026";

  container.innerHTML = `
    <div class="card">
      <div class="profile-hero">
        <img class="profile-avatar" src="${escHtml(avatarSrc)}" alt="${escHtml(p.display_name || p.name)}" id="dash-avatar-img" />
        <div class="profile-info">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
            <div>
              <h2>${escHtml(p.display_name || p.name)}</h2>
              <div class="profile-meta-row">
                <span class="badge badge-blue">${escHtml(p.prodi || "-")} &bull; ${escHtml(p.fakultas || "-")}</span>
                <span class="badge badge-gold">${escHtml(p.jabfung || "Dosen")}</span>
                ${p.pendidikan ? `<span class="badge badge-slate">Pendidikan: ${escHtml(p.pendidikan)}</span>` : ""}
                ${p.sinta_id ? `<span class="badge badge-green">SINTA ID: ${escHtml(p.sinta_id)}</span>` : ""}
                ${canReview ? `<span class="badge badge-green">${svgIcon("scale")} Reviewer &bull; Ditunjuk ${escHtml(assignedBy)}</span>` : ""}
                ${canValidate ? `<span class="badge badge-green">${svgIcon("shield")} Validator &bull; Ditunjuk ${escHtml(assignedBy)}</span>` : ""}
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${safeHref(eco.vega) ? `<a class="btn btn-outline btn-sm" href="${escHtml(eco.vega)}" target="_blank" rel="noopener noreferrer">${svgIcon("external-link")} Portal VEGA</a>` : ""}
              ${safeHref(eco.lyra) ? `<a class="btn btn-outline btn-sm" href="${escHtml(eco.lyra)}" target="_blank" rel="noopener noreferrer">${svgIcon("external-link")} Portal LYRA</a>` : ""}
              ${safeHref(eco.astra) ? `<a class="btn btn-outline btn-sm" href="${escHtml(eco.astra)}" target="_blank" rel="noopener noreferrer">${svgIcon("external-link")} Portal ASTRA</a>` : ""}
            </div>
          </div>

          <div class="vega-metrics-strip">
            <div class="vega-pill">Skor SINTA 3 Tahun: <strong>${escHtml(formatNum(tr.sinta_score_3yr))}</strong></div>
            <div class="vega-pill">Skor SINTA Keseluruhan: <strong>${escHtml(formatNum(tr.sinta_score_overall))}</strong></div>
            <div class="vega-pill">Peringkat Afiliasi (3 Tahun): <strong>#${escHtml(tr.affil_rank_3yr ?? "-")}</strong></div>
            <div class="vega-pill">Dokumen Scopus: <strong>${escHtml(formatNum(cnt.scopus))}</strong> (Indeks-H: <strong>${escHtml(formatNum(tr.h_index_scopus))}</strong>)</div>
            <div class="vega-pill">Dokumen Garuda: <strong>${escHtml(formatNum(cnt.garuda))}</strong></div>
            <div class="vega-pill">Dokumen Google Scholar: <strong>${escHtml(formatNum(cnt.gs))}</strong> (Indeks-H: <strong>${escHtml(formatNum(tr.h_index_gs))}</strong>)</div>
          </div>

          ${
            discAlerts.length > 0
              ? `<div class="alert alert-danger" role="alert" style="margin-top:12px;margin-bottom:0;">
                  <b>Peringatan Audit Jurnal Discontinued (${discAlerts.length} temuan pada rekam jejak VEGA):</b>
                  Hindari pengiriman artikel baru ke jurnal berstatus Scopus Discontinued. Gunakan tombol <b>Cek Mutu di LYRA</b> saat mengajukan usulan.
                </div>`
              : ""
          }
        </div>
      </div>
    </div>

    <div class="alert ${gates.submissionWindowOpen ? "alert-success" : "alert-info"}" role="status" id="dash-schedule-banner" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
      <div>
        <strong>${svgIcon("clipboard")} Jadwal Resmi Siklus Hibah TA ${escHtml(gates.academic_year)}:</strong>
        ${escHtml(gates.scheduleSummary)} (${escHtml(activePhaseRange)})
        <div style="font-size:12px;margin-top:3px;">
          Jendela Penerimaan Usulan (${escHtml(submissionRange)}):
          <b>${gates.submissionWindowOpen ? "DIBUKA" : "DITUTUP"}</b>
        </div>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <span class="badge ${gates.submissionWindowOpen ? "badge-green" : "badge-slate"}">Pengajuan: ${gates.submissionWindowOpen ? "Buka" : "Tutup"}</span>
        <span class="badge ${gates.executionUnlocked ? "badge-blue" : "badge-slate"}">Pelaksanaan: ${gates.executionUnlocked ? "Aktif" : "Menunggu"}</span>
        <span class="badge ${gates.monevUnlocked ? "badge-blue" : "badge-slate"}">Monev: ${gates.monevUnlocked ? "Aktif" : "Terjadwal"}</span>
        <span class="badge ${gates.semhasUnlocked ? "badge-blue" : "badge-slate"}">Semhas: ${gates.semhasUnlocked ? "Aktif" : "Terjadwal"}</span>
      </div>
    </div>

    ${coInviteCardHtml}

    ${liveTimelines
      .map((tl) => {
        const s = tl.sub;
        const wf = s ? String(s.workflow_state || "submitted") : "draft";
        const revCnt = s ? activeProposalReviewsCount(s) : 0;
        const revDue = s?.workflow_state === "returned_for_revision" ? s.revision_due_at || "" : "";
        const admStatus = s?.administrative_status || "";
        const selIdx = appState.dashTimeline?.selectedIdxByDomain?.[tl.domKey] ?? null;
        return `
          ${renderTimelineWidgetHtml({
            idPrefix: tl.idPrefix,
            workflowState: wf,
            completedReviews: revCnt,
            revisionDueAt: revDue,
            administrativeStatus: admStatus,
            scheduleDates: gates.phaseDates,
            selectedStageIdx: selIdx,
            title: tl.title,
            subtitle: s
              ? "Progres langsung tersinkron dengan status pengajuan, review, penetapan WR I, serta jadwal resmi LP2M."
              : "Belum ada usulan aktif dikirim pada siklus ini. Klik setiap tahap untuk melihat jadwal dan ketentuan.",
            showDemoBar: false,
          })}
          ${renderSubmissionContractStripHtml(s)}
        `;
      })
      .join("")}

    ${
      myLeaderSubs.length > 0
        ? `<div class="card">
             <div class="card-header">
               <div>
                 <h3 class="card-title">${svgIcon("file-text")} Usulan Aktif Saya (Ketua Pengusul &mdash; ${myLeaderSubs.length})</h3>
                 <p class="card-subtitle">Cetak kompilasi lengkap usulan beserta status persetujuan anggota dan tautan berkas ke PDF.</p>
               </div>
             </div>
             <div class="table-wrap">
               <table class="mira-table">
                 <thead><tr><th>Judul Usulan</th><th>Skema</th><th>Tahap</th><th>Anggota</th><th>Total RAB</th><th>Aksi</th></tr></thead>
                 <tbody>
                   ${myLeaderSubs
                     .map((s) => {
                       const coCount = (s.co_lecturers || []).length;
                       const coApproved = (s.co_lecturers || []).filter((m) => m.approval_status === "approved").length;
                       return `<tr>
                         <td><b>${escHtml(s.title || "(Tanpa Judul)")}</b></td>
                         <td><span class="badge ${s.domain === "pkm" ? "badge-gold" : "badge-blue"}">${escHtml(s.grant_call_code)}</span></td>
                         <td><span class="badge badge-slate">${escHtml(String(s.workflow_state || "submitted").replace(/_/g, " "))}</span></td>
                         <td>${coCount > 0 ? `${coApproved}/${coCount} Setuju` : "Mandiri"}</td>
                         <td><b>${escHtml(formatIdr(s.approved_budget_idr ?? s.total_rab_idr ?? 0))}</b></td>
                         <td style="display:flex;gap:6px;flex-wrap:wrap;">
                           <button type="button" class="btn btn-outline btn-sm" data-dash-print-sub="${escHtml(s.submission_id)}">${svgIcon("printer")} Cetak / Simpan PDF Kompilasi Usulan</button>
                           <button type="button" class="btn btn-outline btn-sm" data-dash-view-rapor="${escHtml(s.submission_id)}">${svgIcon("eye")} Rapor</button>
                         </td>
                       </tr>`;
                     })
                     .join("")}
                 </tbody>
               </table>
             </div>
           </div>`
        : ""
    }

    <div class="grid-4" style="margin-bottom:18px;">
      <div class="kpi-card"><div class="kpi-label">Penelitian Saya</div><div class="kpi-value">${escHtml(formatNum(researches.length))}</div><div class="kpi-sub">Rekam LP2M (Ketua/Anggota)</div></div>
      <div class="kpi-card gold"><div class="kpi-label">PkM Saya</div><div class="kpi-value">${escHtml(formatNum(pkms.length))}</div><div class="kpi-sub">Pengabdian kepada Masyarakat</div></div>
      <div class="kpi-card green"><div class="kpi-label">Aktivitas Tertaut Luaran</div><div class="kpi-value">${escHtml(formatNum(linkedActCount))}</div><div class="kpi-sub">Dari ${escHtml(formatNum(allActivities.length))} kegiatan</div></div>
      <div class="kpi-card warn"><div class="kpi-label">Belum Tertaut Luaran</div><div class="kpi-value">${escHtml(formatNum(unlinkedActCount))}</div><div class="kpi-sub">Perlu tautan publikasi/HKI</div></div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("file-text")} Gelombang Hibah Aktif (TA 2026/2027)</h3>
          <p class="card-subtitle">Jadwal 8 tahapan pelaksanaan, batas pagu anggaran, serta kuota pengusulan (maks. 1&times; Ketua &amp; 2&times; Anggota per bidang).</p>
        </div>
      </div>
      <div class="quota-strip-card" id="dash-quota-strip" style="margin-bottom:14px;">
        <div class="quota-strip-header">
          <strong>${svgIcon("shield")} Kuota Pengusulan Hibah Anda (Penelitian &amp; PkM Terpisah)</strong>
          <span class="quota-strip-note">Draf belum dikirim &amp; usulan ditolak tidak memotong kuota aktif.</span>
        </div>
        <div class="quota-pills-row">
          ${callQuotas
            .map(
              (item) => `
            <div class="quota-pill ${!item.mine.can_be_leader ? "is-full" : ""}">
              <span><b>${escHtml(item.domainLabel)}:</b> Kuota Anda: Ketua <b>${item.mine.leader_used}/${item.mine.leader_max}</b> &bull; Anggota <b>${item.mine.member_used}/${item.mine.member_max}</b></span>
              ${!item.mine.can_be_leader ? `<span class="badge badge-red">Ketua Penuh</span>` : `<span class="badge badge-green">Tersedia</span>`}
            </div>`
            )
            .join("")}
        </div>
      </div>
      <div class="grid-2">
        ${(catalog.grant_calls || [])
          .map((gc) => {
            const qItem = quotaByCallId[Number(gc.id)];
            const qMine = qItem?.mine || { leader_used: 0, leader_max: gc.max_leader_proposals ?? 1, member_used: 0, member_max: gc.max_member_proposals ?? 2, can_be_leader: true };
            const domKey = String(gc.domain || "research").toLowerCase();
            const domInExec = !isAdmin && myLeaderSubs.some((s) => String(s.domain || "").toLowerCase() === domKey && EXECUTION_ACTIVE_STATES.has(String(s.workflow_state || "").toLowerCase()));
            const gcLocked = !isAdmin && (!gates.submissionWindowOpen || domInExec);
            const statusText = domInExec ? "SIKLUS BERJALAN" : gates.submissionWindowOpen ? "BUKA" : "DITUTUP";
            const statusBadgeCls = domInExec ? "badge-blue" : gates.submissionWindowOpen ? "badge-green" : "badge-slate";
            return `
          <div style="border:1px solid var(--border-subtle);border-radius:var(--radius-md);padding:16px;background:var(--bg-muted);">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <span class="badge ${gc.domain === "pkm" ? "badge-gold" : "badge-blue"}">${escHtml(gc.code)}</span>
                <span class="badge ${statusBadgeCls}">${escHtml(statusText)}</span>
              </div>
              <button type="button" class="btn btn-primary btn-sm" data-apply-gc="${gc.id}" ${gcLocked ? "disabled" : ""}>${svgIcon(gcLocked ? "lock" : "plus")} ${gcLocked ? (domInExec ? "Sedang Berjalan" : "Penerimaan Ditutup") : "Ajukan Usulan"}</button>
            </div>
            <strong style="font-size:15px;color:var(--bima-navy);display:block;margin-bottom:6px;">${escHtml(gc.title)}</strong>
            <div style="font-size:12.5px;margin-bottom:8px;">
              Pagu Maksimal: <b>${escHtml(formatIdr(gc.max_budget_idr))}</b> &bull;
              Min. Mahasiswa: <b>${escHtml(gc.min_students)}</b> &bull;
              Termin: <b>${escHtml(gc.termin_1_percent)}% / ${escHtml(gc.termin_2_percent)}%</b> &bull;
              ${Number(gc.requires_partner) === 1 ? "Wajib Mitra" : "Mitra Opsional"}
            </div>
            <div class="quota-call-inline ${!qMine.can_be_leader ? "is-full" : ""}">
              <span>Kuota Anda: <b>Ketua ${qMine.leader_used}/${qMine.leader_max}</b> &bull; <b>Anggota ${qMine.member_used}/${qMine.member_max}</b></span>
              ${!qMine.can_be_leader ? `<span class="badge badge-red">Kuota Ketua Penuh</span>` : `<span class="badge badge-slate">Maks. ${qMine.leader_max} Ketua &middot; ${qMine.member_max} Anggota</span>`}
            </div>
            <div class="table-wrap">
              <table class="mira-table">
                <tbody>
                  <tr><td>1. Pengajuan</td><td>${escHtml(gates.phaseDates?.submission?.rangeLabel || `${formatDateShort(gc.submission_open_at)} s.d. ${formatDateShort(gc.submission_close_at)}`)}</td></tr>
                  <tr><td>2. Evaluasi Administratif</td><td>${escHtml(gates.phaseDates?.desk_eval?.rangeLabel || formatDateShort(gc.desk_eval_due_on))}</td></tr>
                  <tr><td>3. Penilaian Substansi</td><td>${escHtml(gates.phaseDates?.review?.rangeLabel || formatDateShort(gc.review_due_on))}</td></tr>
                  <tr><td>4. Validasi WR I &amp; Pengumuman</td><td>${escHtml(gates.phaseDates?.validation?.rangeLabel || formatDateShort(gc.announcement_on))}</td></tr>
                  <tr><td>5. Kontrak &amp; T1 (70%)</td><td>${escHtml(gates.phaseDates?.contract_t1?.rangeLabel || formatDateShort(gc.contract_due_on))}</td></tr>
                  <tr><td>6. Monev Kemajuan</td><td>${escHtml(gates.phaseDates?.monev?.rangeLabel || formatDateShort(gc.monev_due_on))}</td></tr>
                  <tr><td>7. Seminar Hasil</td><td>${escHtml(gates.phaseDates?.semhas?.rangeLabel || formatDateShort(gc.semhas_due_on))}</td></tr>
                  <tr><td>8. Lap. Akhir &amp; T2 (30%)</td><td>${escHtml(gates.phaseDates?.final_report_t2?.rangeLabel || `${formatDateShort(gc.final_report_due_on)} / ${formatDateShort(gc.output_due_on)}`)}</td></tr>
                </tbody>
              </table>
            </div>
          </div>`;
          })
          .join("")}
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("folder")} Template Resmi Dokumen Hibah (.docx &mdash; ${(catalog.templates || []).length} Berkas)</h3>
          <p class="card-subtitle">Terpisah rapi antara domain Penelitian (${researchTemplates.length} dokumen) dan Pengabdian kepada Masyarakat / PkM (${pkmTemplates.length} dokumen).</p>
        </div>
      </div>
      <div class="grid-2">
        <section class="template-domain-panel research" aria-label="Template Hibah Penelitian">
          <div class="template-domain-header">
            <h4>Template Hibah Penelitian (${researchTemplates.length} Dokumen)</h4>
            <span class="badge badge-blue">Penelitian</span>
          </div>
          ${renderTemplateDomainTable(researchTemplates)}
        </section>

        <section class="template-domain-panel pkm" aria-label="Template Hibah Pengabdian kepada Masyarakat">
          <div class="template-domain-header">
            <h4>Template Hibah Pengabdian kepada Masyarakat / PkM (${pkmTemplates.length} Dokumen)</h4>
            <span class="badge badge-gold">PkM</span>
          </div>
          ${renderTemplateDomainTable(pkmTemplates)}
        </section>
      </div>
    </div>
  `;

  const imgEl = container.querySelector("#dash-avatar-img");
  if (imgEl) {
    imgEl.addEventListener("error", () => {
      if (imgEl.src !== fallbackUri) imgEl.src = fallbackUri;
    });
  }

  bindCoLecturerInvitationHandlers(
    container,
    { catalog, lecturer, onToast: onToastFn },
    () => renderDashboardPage(container, overrideCtx)
  );

  container.querySelectorAll("[data-dash-print-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sid = btn.getAttribute("data-dash-print-sub");
      const sub = allSubs.find((s) => s.submission_id === sid);
      if (!sub) return;
      const sGc = (catalog.grant_calls || []).find((g) => Number(g.id) === Number(sub.grant_call_id)) || null;
      openPrintableCompilationWindow(sub, sGc, catalog, onToastFn);
    });
  });

  container.querySelectorAll("[data-dash-view-rapor]").forEach((btn) => {
    btn.addEventListener("click", () => {
      appState.selectedRaporSubId = btn.getAttribute("data-dash-view-rapor");
      appState.proposerReportState = null;
      onNavigateFn("proposal");
    });
  });

  container.querySelectorAll("[data-dash-goto-exec]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sid = btn.getAttribute("data-dash-goto-exec");
      if (sid) appState.selectedExecKey = `wf:${sid}`;
      onNavigateFn("execution");
    });
  });

  container.querySelectorAll("[data-apply-gc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const gcId = Number(btn.getAttribute("data-apply-gc"));
      const gc = (catalog.grant_calls || []).find((g) => Number(g.id) === gcId);
      appState.selectedGrantCallId = gcId;
      appState.proposalDraft = createEmptyProposalDraft(gc, lecturer.profile);
      onNavigateFn("proposal");
    });
  });

  for (const tl of liveTimelines) {
    bindTimelineWidgetHandlers(container, {
      idPrefix: tl.idPrefix,
      onSelectStage: (idx) => {
        if (!appState.dashTimeline.selectedIdxByDomain) appState.dashTimeline.selectedIdxByDomain = {};
        appState.dashTimeline.selectedIdxByDomain[tl.domKey] = idx;
        renderDashboardPage(container, overrideCtx);
      },
    });
  }
}

function renderAnonymizedStageReviewsHtml(reviews = [], stage = "monev") {
  const stageReviews = (reviews || []).filter((r) => String(r?.stage || "").toLowerCase() === stage);
  if (stageReviews.length === 0) {
    return `<div style="font-size:12px;color:var(--text-muted);margin-top:8px;">Belum ada catatan penilaian reviewer untuk tahap ${stage === "monev" ? "Monev" : "Seminar Hasil"}.</div>`;
  }
  const stageLabel = stage === "monev" ? "Reviewer Monev" : "Reviewer Semhas";
  return `
    <div class="mira-dossier-box" style="margin-top:10px;margin-bottom:0;">
      <div class="mira-section-heading">${svgIcon("scale")} Hasil Penilaian ${stage === "monev" ? "Monev" : "Seminar Hasil"} (100% Anonim)</div>
      ${stageReviews
        .map((rv, idx) => {
          const scoreVal = rv.bima_score ?? rv.bima_score_700 ?? Math.round(Number(rv.weighted_score_7 || 0) * 100);
          return `<div style="padding:6px 0;border-top:1px solid var(--border-subtle);font-size:12.5px;">
            <b>${stageLabel} ${idx + 1}</b> &bull; Skor MIRA: <b>${escHtml(scoreVal)}</b>
            ${rv.recommendation_label || rv.recommendation ? `(${escHtml(rv.recommendation_label || rv.recommendation)})` : ""}
            ${rv.overall_comment ? `<div style="color:var(--text-secondary);margin-top:2px;">${escHtml(rv.overall_comment)}</div>` : ""}
          </div>`;
        })
        .join("")}
    </div>
  `;
}

export function renderExecutionPage(container, overrideCtx = null) {
  const catalog = overrideCtx?.catalog || appState.catalog;
  const lecturer = overrideCtx?.lecturer || appState.lecturer;
  const onToastFn = overrideCtx?.onToast || showToast;
  const onNavigateFn = overrideCtx?.onNavigate || navigateToMenu;

  const userHash = lecturer.profile.user_hash;
  const savedExec = loadExecutionReports(userHash);
  const customLinks = loadCustomOutputLinks(userHash);
  const gates = resolveActiveScheduleGates(loadCycleSchedule(catalog));

  const allSubs = loadWorkflowSubmissions(catalog);
  const myKey = String(lecturer.profile?.key || "").trim();
  const fundedWorkflowProjects = allSubs
    .filter((s) => {
      const wf = String(s.workflow_state || "").toLowerCase();
      if (!EXECUTION_ACTIVE_STATES.has(wf)) return false;
      const isLeader = isLecturerLeaderOfSubmission(s, lecturer);
      const isMember = (s.co_lecturers || []).some((m) => String(m.key || "").trim() === myKey);
      return isLeader || isMember;
    })
    .map((s) => ({
      ...s,
      _isWorkflow: true,
      _key: `wf:${s.submission_id}`,
      _dom: String(s.domain || "").toLowerCase() === "pkm" ? "PkM" : "Penelitian",
      _year: s.implementation_year || s.proposal_year || 2026,
    }));

  const historicalProjects = [
    ...(lecturer.researches || []).map((r) => ({ ...r, _isWorkflow: false, _key: `${r.domain}:${r.id}`, _dom: "Penelitian", _year: r.implementation_year || r.proposal_year || 0 })),
    ...(lecturer.pkms || []).map((p) => ({ ...p, _isWorkflow: false, _key: `${p.domain}:${p.id}`, _dom: "PkM", _year: p.implementation_year || p.proposal_year || 0 })),
  ].sort((a, b) => Number(b._year || 0) - Number(a._year || 0));

  const allProjects = [...fundedWorkflowProjects, ...historicalProjects];
  const disbursements = lecturer.disbursements || [];
  const selectedKey = appState.selectedExecKey && allProjects.some((p) => p._key === appState.selectedExecKey)
    ? appState.selectedExecKey
    : allProjects[0]?._key || "";
  const currentProj = allProjects.find((p) => p._key === selectedKey) || null;

  const activeExecDomain = currentProj?.domain || appState.selectedExecDomain || "research";
  const execTemplates = filterTemplatesByDomain(catalog.templates || [], activeExecDomain).filter(
    (t) => t.stage === "monev_progress" || t.stage === "final_report"
  );

  const histEntry = (!currentProj?._isWorkflow && selectedKey && savedExec[selectedKey]) || {
    logbook_url: "",
    progress_url: "",
    monev_url: "",
    semhas_url: "",
    final_url: "",
    spj_url: "",
    notes: "",
  };

  const entry = currentProj?._isWorkflow
    ? {
        logbook_url: currentProj.logbook_url || "",
        progress_url: currentProj.progress_report_url || "",
        monev_url: currentProj.monev_material_url || "",
        semhas_url: currentProj.semhas_material_url || "",
        final_url: currentProj.final_report_url || "",
        spj_url: currentProj.spj_url || "",
        notes: "",
      }
    : histEntry;

  let execWfState = String(currentProj?.workflow_state || "").toLowerCase();
  if (!execWfState || execWfState === "active" || execWfState === "completed") {
    if (entry.final_url && entry.spj_url) execWfState = "output_verified";
    else if (entry.final_url) execWfState = "final_report";
    else if (entry.semhas_url) execWfState = "semhas";
    else if (entry.monev_url || entry.progress_url || (currentProj?.monitorings || []).length > 0) execWfState = "monev";
    else if (disbursements.some((d) => Number(d.sequence) === 2 && d.status === "disbursed")) execWfState = "output_verified";
    else execWfState = "funded";
  }

  const curRank = EXECUTION_STAGE_RANK[execWfState] || 1;
  const stage1Unlocked = Boolean(gates.executionUnlocked || curRank >= 1);
  const stage2Unlocked = Boolean(gates.progressReportUnlocked || curRank >= 3);
  const stage3Unlocked = Boolean(gates.monevUnlocked || curRank >= 4);
  const stage4Unlocked = Boolean(gates.semhasUnlocked || curRank >= 5);
  const stage5Unlocked = Boolean(gates.finalReportUnlocked || curRank >= 6);

  const t1Amt = Number(currentProj?.t1_amount_idr || Math.round(Number(currentProj?.approved_budget_idr || 0) * 0.7));
  const t2Amt = Number(currentProj?.t2_amount_idr || Math.max(0, Number(currentProj?.approved_budget_idr || 0) - t1Amt));
  const t1Proof = safeHref(currentProj?.t1_proof_url);
  const t2Proof = safeHref(currentProj?.t2_proof_url);
  const t1Disbursed = String(currentProj?.t1_status || "").toLowerCase() === "disbursed";
  const t2Disbursed = String(currentProj?.t2_status || "").toLowerCase() === "disbursed";

  const linkedOutputsForProj = currentProj
    ? currentProj._isWorkflow
      ? customLinks.filter((cl) => String(cl.project_title || "").toLowerCase() === String(currentProj.title || "").toLowerCase())
      : [
          ...(currentProj.linked_publications || []),
          ...customLinks.filter((cl) => cl.domain === currentProj.domain && Number(cl.project_id) === Number(currentProj.id)),
        ]
    : [];

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${svgIcon("clipboard")} Pelaksanaan, Monev, Semhas &amp; Laporan Termin</h2>
          <p class="card-subtitle">Pengelolaan hibah didanai dalam 5 tahap progresif sesuai jadwal resmi LP2M TA ${escHtml(gates.academic_year)}.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm no-print" id="btn-print-exec">${svgIcon("printer")} Cetak Rekap</button>
        </div>
      </div>

      ${renderTimelineWidgetHtml({
        idPrefix: "exec-tl",
        workflowState: execWfState,
        completedReviews: 2,
        scheduleDates: gates.phaseDates,
        selectedStageIdx: appState.execTimelineIdx,
        title: currentProj ? `Posisi Proyek: ${currentProj.title}` : "Posisi Siklus Pelaksanaan & Penutupan",
        subtitle: "Tersinkronisasi langsung dengan progres berkas pelaksanaan, hasil Monev/Semhas, dan pencairan Termin.",
        compact: true,
      })}

      <div style="padding:10px 12px;border:1px solid var(--border-subtle);border-radius:var(--radius-md);background:var(--bg-muted);margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <span style="font-size:12.5px;font-weight:700;color:var(--bima-navy);">
            ${activeExecDomain === "pkm" ? "Template Monev & Laporan Akhir (Domain: PkM)" : "Template Monev & Laporan Akhir (Domain: Penelitian)"}
          </span>
          ${
            !currentProj
              ? `<div style="display:flex;gap:6px;">
                  <button type="button" class="btn btn-sm ${activeExecDomain === "research" ? "btn-primary" : "btn-outline"}" data-exec-dom="research">Penelitian</button>
                  <button type="button" class="btn btn-sm ${activeExecDomain === "pkm" ? "btn-primary" : "btn-outline"}" data-exec-dom="pkm">PkM</button>
                </div>`
              : ""
          }
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${execTemplates.map((t) => `<a class="btn btn-outline btn-sm" href="${escHtml(t.download_url)}" download>${svgIcon("download")} ${escHtml(t.filename)}</a>`).join("")}
        </div>
      </div>

      ${
        currentProj
          ? `
        <div class="form-group">
          <label class="form-label" for="exec-proj-select">Pilih Kegiatan Hibah (${allProjects.length})</label>
          <select class="form-select" id="exec-proj-select">
            ${allProjects
              .slice(0, 80)
              .map(
                (pr) => `<option value="${escHtml(pr._key)}" ${pr._key === selectedKey ? "selected" : ""}>${pr._isWorkflow ? "[Aktif Siklus Berjalan] " : ""}[${escHtml(pr._dom)} ${escHtml(pr._year || "-")}] ${escHtml((pr.title || "").slice(0, 95))}</option>`
              )
              .join("")}
          </select>
        </div>

        <div class="exec-stages-stack">
          <!-- Tahap 1 -->
          <section class="exec-stage-card ${stage1Unlocked ? "" : "is-locked"}">
            <div class="exec-stage-head">
              <div>
                <span class="badge ${stage1Unlocked ? "badge-green" : "badge-slate"}">${svgIcon(stage1Unlocked ? "check-circle" : "lock")} Tahap 1</span>
                <strong>Kontrak, Termin 1 (70%) &amp; Logbook Pelaksanaan</strong>
              </div>
              <span style="font-size:12px;color:var(--text-muted);">${escHtml(gates.phaseDates?.contract_t1?.rangeLabel || "")} &bull; ${escHtml(gates.phaseDates?.execution?.rangeLabel || "")}</span>
            </div>
            ${
              stage1Unlocked
                ? `<div class="mira-meta-grid" style="margin-top:10px;">
                     <div class="mira-meta-cell"><div class="mira-meta-label">No. SK Hibah</div><div class="mira-meta-val">${escHtml(currentProj.sk_number || "-")}</div></div>
                     <div class="mira-meta-cell"><div class="mira-meta-label">No. Kontrak</div><div class="mira-meta-val">${escHtml(currentProj.contract_number || "-")}</div></div>
                     <div class="mira-meta-cell"><div class="mira-meta-label">Nominal Termin 1 (70%)</div><div class="mira-meta-val">${escHtml(formatIdr(t1Amt))}</div></div>
                     <div class="mira-meta-cell"><div class="mira-meta-label">Status &amp; Bukti T1</div><div class="mira-meta-val"><span class="badge ${t1Disbursed ? "badge-green" : "badge-gold"}">${t1Disbursed ? "Sudah Dicairkan" : "Menunggu Pencairan"}</span>${t1Proof ? ` <a href="${escHtml(t1Proof)}" target="_blank" rel="noopener noreferrer">[Bukti Transfer]</a>` : ""}</div></div>
                   </div>
                   <div class="form-group" style="margin-top:10px;margin-bottom:8px;">
                     <label class="form-label" for="exec-logbook-url">Tautan Logbook Pelaksanaan (Google Drive https://)</label>
                     <input type="url" class="form-control" id="exec-logbook-url" value="${escHtml(entry.logbook_url)}" placeholder="https://drive.google.com/..." />
                   </div>
                   <button type="button" class="btn btn-primary btn-sm no-print" data-save-exec-stage="1">${svgIcon("save")} Simpan Progres Tahap 1</button>`
                : `<div class="alert alert-warn" style="margin-top:10px;margin-bottom:0;">Tahap ini dibuka setelah penetapan SK/Kontrak dan jadwal pelaksanaan (${escHtml(gates.phaseDates?.contract_t1?.rangeLabel || "13 – 20 Nov 2026")}).</div>`
            }
          </section>

          <!-- Tahap 2 -->
          <section class="exec-stage-card ${stage2Unlocked ? "" : "is-locked"}">
            <div class="exec-stage-head">
              <div>
                <span class="badge ${stage2Unlocked ? "badge-blue" : "badge-slate"}">${svgIcon(stage2Unlocked ? "check-circle" : "lock")} Tahap 2</span>
                <strong>Laporan Kemajuan</strong>
              </div>
              <span style="font-size:12px;color:var(--text-muted);">Jadwal: ${escHtml(gates.phaseDates?.progress_report?.rangeLabel || "1 – 10 Feb 2027")}</span>
            </div>
            ${
              stage2Unlocked
                ? `<div class="form-group" style="margin-top:10px;margin-bottom:8px;">
                     <label class="form-label" for="exec-progress-url">Tautan Google Drive Laporan Kemajuan (PDF https://)</label>
                     <input type="url" class="form-control" id="exec-progress-url" value="${escHtml(entry.progress_url)}" placeholder="https://drive.google.com/..." />
                   </div>
                   <button type="button" class="btn btn-primary btn-sm no-print" data-save-exec-stage="2">${svgIcon("save")} Simpan Laporan Kemajuan</button>`
                : `<div class="alert alert-info" style="margin-top:10px;margin-bottom:0;">${svgIcon("lock")} <b>Terkunci:</b> Unggah Laporan Kemajuan akan dibuka sesuai jadwal pada <b>${escHtml(gates.phaseDates?.progress_report?.rangeLabel || "1 – 10 Feb 2027")}</b>.</div>`
            }
          </section>

          <!-- Tahap 3 -->
          <section class="exec-stage-card ${stage3Unlocked ? "" : "is-locked"}">
            <div class="exec-stage-head">
              <div>
                <span class="badge ${stage3Unlocked ? "badge-blue" : "badge-slate"}">${svgIcon(stage3Unlocked ? "check-circle" : "lock")} Tahap 3</span>
                <strong>Monitoring &amp; Evaluasi (Monev)</strong>
              </div>
              <span style="font-size:12px;color:var(--text-muted);">Jadwal: ${escHtml(gates.phaseDates?.monev?.rangeLabel || "11 – 15 Feb 2027")}</span>
            </div>
            ${
              stage3Unlocked
                ? `<div class="form-group" style="margin-top:10px;margin-bottom:8px;">
                     <label class="form-label" for="exec-monev-url">Tautan Materi Paparan / Berkas Monev (Google Drive https://)</label>
                     <input type="url" class="form-control" id="exec-monev-url" value="${escHtml(entry.monev_url)}" placeholder="https://drive.google.com/..." />
                   </div>
                   <button type="button" class="btn btn-primary btn-sm no-print" data-save-exec-stage="3">${svgIcon("save")} Simpan Materi Monev</button>
                   ${renderAnonymizedStageReviewsHtml(currentProj.reviews || [], "monev")}`
                : `<div class="alert alert-info" style="margin-top:10px;margin-bottom:0;">${svgIcon("lock")} <b>Terkunci:</b> Tahap Monev akan dibuka sesuai jadwal pada <b>${escHtml(gates.phaseDates?.monev?.rangeLabel || "11 – 15 Feb 2027")}</b>.</div>`
            }
          </section>

          <!-- Tahap 4 -->
          <section class="exec-stage-card ${stage4Unlocked ? "" : "is-locked"}">
            <div class="exec-stage-head">
              <div>
                <span class="badge ${stage4Unlocked ? "badge-blue" : "badge-slate"}">${svgIcon(stage4Unlocked ? "check-circle" : "lock")} Tahap 4</span>
                <strong>Seminar Hasil (Semhas)</strong>
              </div>
              <span style="font-size:12px;color:var(--text-muted);">Jadwal: ${escHtml(gates.phaseDates?.semhas?.rangeLabel || "15 Apr – 15 Mei 2027")}</span>
            </div>
            ${
              stage4Unlocked
                ? `<div class="form-group" style="margin-top:10px;margin-bottom:8px;">
                     <label class="form-label" for="exec-semhas-url">Tautan Google Drive Materi / Bukti Seminar Hasil (https://)</label>
                     <input type="url" class="form-control" id="exec-semhas-url" value="${escHtml(entry.semhas_url)}" placeholder="https://drive.google.com/..." />
                   </div>
                   <button type="button" class="btn btn-primary btn-sm no-print" data-save-exec-stage="4">${svgIcon("save")} Simpan Materi Semhas</button>
                   ${renderAnonymizedStageReviewsHtml(currentProj.reviews || [], "semhas")}`
                : `<div class="alert alert-info" style="margin-top:10px;margin-bottom:0;">${svgIcon("lock")} <b>Terkunci:</b> Seminar Hasil akan dibuka sesuai jadwal pada <b>${escHtml(gates.phaseDates?.semhas?.rangeLabel || "15 Apr – 15 Mei 2027")}</b>.</div>`
            }
          </section>

          <!-- Tahap 5 -->
          <section class="exec-stage-card ${stage5Unlocked ? "" : "is-locked"}">
            <div class="exec-stage-head">
              <div>
                <span class="badge ${stage5Unlocked ? "badge-green" : "badge-slate"}">${svgIcon(stage5Unlocked ? "check-circle" : "lock")} Tahap 5</span>
                <strong>Laporan Akhir, SPJ &amp; Termin 2 (30%)</strong>
              </div>
              <span style="font-size:12px;color:var(--text-muted);">Jadwal: ${escHtml(gates.phaseDates?.final_report_t2?.rangeLabel || "16 Mei – 15 Jun 2027")}</span>
            </div>
            ${
              stage5Unlocked
                ? `<div class="grid-2" style="margin-top:10px;">
                     <div class="form-group">
                       <label class="form-label" for="exec-final-url">Tautan Google Drive Laporan Akhir (https://)</label>
                       <input type="url" class="form-control" id="exec-final-url" value="${escHtml(entry.final_url)}" placeholder="https://drive.google.com/..." />
                     </div>
                     <div class="form-group">
                       <label class="form-label" for="exec-spj-url">Tautan Google Drive SPJ Keuangan 100% (https://)</label>
                       <input type="url" class="form-control" id="exec-spj-url" value="${escHtml(entry.spj_url)}" placeholder="https://drive.google.com/..." />
                     </div>
                   </div>
                   <div class="mira-meta-grid" style="margin-top:0;">
                     <div class="mira-meta-cell">
                       <div class="mira-meta-label">Cek Tautan Luaran Wajib</div>
                       <div class="mira-meta-val">
                         ${linkedOutputsForProj.length > 0 ? `<span class="badge badge-green">Tertaut (${linkedOutputsForProj.length})</span>` : `<span class="badge badge-gold">Belum Tertaut</span>`}
                         <button type="button" class="btn btn-outline btn-sm" style="margin-left:6px;" id="btn-exec-goto-linker">Kelola Luaran</button>
                       </div>
                     </div>
                     <div class="mira-meta-cell">
                       <div class="mira-meta-label">Nominal Termin 2 (30%)</div>
                       <div class="mira-meta-val">${escHtml(formatIdr(t2Amt))}</div>
                     </div>
                     <div class="mira-meta-cell">
                       <div class="mira-meta-label">Status &amp; Bukti T2 (30%)</div>
                       <div class="mira-meta-val"><span class="badge ${t2Disbursed ? "badge-green" : "badge-slate"}">${t2Disbursed ? "Sudah Dicairkan" : "Menunggu Verifikasi"}</span>${t2Proof ? ` <a href="${escHtml(t2Proof)}" target="_blank" rel="noopener noreferrer">[Bukti Transfer T2]</a>` : ""}</div>
                     </div>
                   </div>
                   <button type="button" class="btn btn-primary btn-sm no-print" data-save-exec-stage="5">${svgIcon("save")} Simpan Laporan Akhir &amp; SPJ</button>`
                : `<div class="alert alert-info" style="margin-top:10px;margin-bottom:0;">${svgIcon("lock")} <b>Terkunci:</b> Laporan Akhir, SPJ &amp; Termin 2 (30%) akan dibuka sesuai jadwal pada <b>${escHtml(gates.phaseDates?.final_report_t2?.rangeLabel || "16 Mei – 15 Jun 2027")}</b>.</div>`
            }
          </section>
        </div>

        ${
          !currentProj._isWorkflow && (currentProj.proposal_documents || []).length + (currentProj.reportings || []).length + (currentProj.monitorings || []).length > 0
            ? `<div class="alert alert-info" style="margin-top:14px;">
                <b>Dokumen &amp; Riwayat Monev/Pelaporan di Database LP2M:</b>
                <ul style="margin:6px 0 0 18px;">
                  ${(currentProj.proposal_documents || []).map((d) => safeHref(d.web_url) ? `<li>Proposal: <a href="${escHtml(safeHref(d.web_url))}" target="_blank" rel="noopener noreferrer">${escHtml(d.title || "Dokumen Proposal")}</a></li>` : "").join("")}
                  ${(currentProj.monitorings || []).map((m) => `<li>Monev (${escHtml(m.monitored_on || m.stage_label || "-")}): ${escHtml(m.status || "Tercatat")} ${(m.documents || []).map((d) => safeHref(d.web_url) ? `<a href="${escHtml(safeHref(d.web_url))}" target="_blank" rel="noopener noreferrer">[Berkas]</a>` : "").join(" ")}</li>`).join("")}
                  ${(currentProj.reportings || []).map((r) => `<li>Pelaporan (${escHtml(r.reporting_year || r.stage_label || "-")}): ${escHtml(r.status || "Tercatat")} ${(r.documents || []).map((d) => safeHref(d.web_url) ? `<a href="${escHtml(safeHref(d.web_url))}" target="_blank" rel="noopener noreferrer">[Berkas]</a>` : "").join(" ")}</li>`).join("")}
                </ul>
              </div>`
            : ""
        }`
          : `<div class="empty-state-box">
               <p>Belum ada kegiatan Penelitian atau PkM tercatat atas nama Anda pada fase pelaksanaan.</p>
               <button type="button" class="btn btn-primary btn-sm" id="btn-exec-goto-proposal">${svgIcon("plus")} Ajukan Usulan Hibah Baru</button>
             </div>`
      }
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Riwayat Pencairan Termin Dana Hibah (${disbursements.length})</h3>
      </div>
      ${
        disbursements.length === 0
          ? `<div class="empty-state-box">
               <p>Belum ada catatan pencairan termin dana hibah di database LP2M untuk akun Anda.</p>
               <button type="button" class="btn btn-outline btn-sm" id="btn-exec-goto-dash">Lihat Jadwal Gelombang Hibah</button>
             </div>`
          : `<div class="table-wrap">
              <table class="mira-table">
                <thead><tr><th>Kegiatan</th><th>Tahap</th><th>Nominal</th><th>Tgl Cair</th><th>Status</th></tr></thead>
                <tbody>
                  ${disbursements
                    .map(
                      (d) => `<tr><td><b>${escHtml(d.project_title)}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(d.project_source_id)}</div></td><td>${escHtml(d.stage_label)}</td><td><b>${escHtml(formatIdr(d.amount))}</b></td><td>${escHtml(d.disbursed_on || d.scheduled_on || "-")}</td><td><span class="badge badge-green">${escHtml(d.status === "recorded" || !d.status ? "Tercatat" : d.status)}</span></td></tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
      }
    </div>
  `;

  container.querySelector("#btn-exec-goto-proposal")?.addEventListener("click", () => onNavigateFn("proposal"));
  container.querySelector("#btn-exec-goto-dash")?.addEventListener("click", () => onNavigateFn("dashboard"));
  container.querySelector("#btn-exec-goto-linker")?.addEventListener("click", () => onNavigateFn("linker"));

  bindTimelineWidgetHandlers(container, {
    idPrefix: "exec-tl",
    onSelectStage: (idx) => {
      appState.execTimelineIdx = idx;
      renderExecutionPage(container, overrideCtx);
    },
  });

  container.querySelectorAll("[data-exec-dom]").forEach((btn) => {
    btn.addEventListener("click", () => {
      appState.selectedExecDomain = btn.getAttribute("data-exec-dom");
      renderExecutionPage(container, overrideCtx);
    });
  });

  container.querySelector("#exec-proj-select")?.addEventListener("change", (e) => {
    appState.selectedExecKey = e.target.value;
    renderExecutionPage(container, overrideCtx);
  });

  container.querySelectorAll("[data-save-exec-stage]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!currentProj) return;
      const stageNum = Number(btn.getAttribute("data-save-exec-stage"));
      const logbookUrl = container.querySelector("#exec-logbook-url")?.value?.trim() ?? entry.logbook_url;
      const progressUrl = container.querySelector("#exec-progress-url")?.value?.trim() ?? entry.progress_url;
      const monevUrl = container.querySelector("#exec-monev-url")?.value?.trim() ?? entry.monev_url;
      const semhasUrl = container.querySelector("#exec-semhas-url")?.value?.trim() ?? entry.semhas_url;
      const finalUrl = container.querySelector("#exec-final-url")?.value?.trim() ?? entry.final_url;
      const spjUrl = container.querySelector("#exec-spj-url")?.value?.trim() ?? entry.spj_url;

      for (const [lbl, u] of [
        ["Logbook Pelaksanaan", logbookUrl],
        ["Laporan Kemajuan", progressUrl],
        ["Materi Monev", monevUrl],
        ["Materi Seminar Hasil", semhasUrl],
        ["Laporan Akhir", finalUrl],
        ["SPJ Keuangan", spjUrl],
      ]) {
        if (u && !safeHref(u)) {
          onToastFn(`URL ${lbl} harus diawali https:// atau http://.`, true);
          return;
        }
      }

      if (currentProj._isWorkflow) {
        btn.disabled = true;
        try {
          const progressData = {
            submission_id: currentProj.submission_id,
            logbook_url: logbookUrl,
            progress_report_url: progressUrl,
            monev_material_url: monevUrl,
            semhas_material_url: semhasUrl,
            final_report_url: finalUrl,
            spj_url: spjUrl,
          };
          applyExecutionProgressToSubmission(currentProj.submission_id, progressData, catalog);
          const syncRes = await syncWorkflowToLocalServer("/api/local/save-execution-progress", progressData);
          if (syncRes?.synced && syncRes?.submission) {
            upsertWorkflowSubmission(syncRes.submission, catalog);
          }
          onToastFn(`Progres Tahap ${stageNum} berhasil disimpan dan disinkronkan dengan Timeline.`);
          renderExecutionPage(container, overrideCtx);
        } catch (err) {
          btn.disabled = false;
          onToastFn(err.message || "Gagal menyimpan progres pelaksanaan.", true);
        }
      } else {
        savedExec[selectedKey] = {
          logbook_url: logbookUrl,
          progress_url: progressUrl,
          monev_url: monevUrl,
          semhas_url: semhasUrl,
          final_url: finalUrl,
          spj_url: spjUrl,
          notes: histEntry.notes || "",
          updated_at: new Date().toISOString(),
        };
        saveExecutionReports(userHash, savedExec);
        onToastFn(`Tautan pelaksanaan Tahap ${stageNum} berhasil disimpan.`);
        renderExecutionPage(container, overrideCtx);
      }
    });
  });

  container.querySelector("#btn-print-exec")?.addEventListener("click", () => globalThis.print());
}

function setSidebarOpen(isOpen, restoreFocus = false) {
  appState.sidebarOpen = Boolean(isOpen);
  const sidebar = document.getElementById("mira-sidebar");
  const scrim = document.getElementById("mira-sidebar-scrim");
  const menuBtn = document.getElementById("btn-mobile-menu");
  const closeBtn = document.getElementById("btn-close-sidebar");

  sidebar?.classList.toggle("open", appState.sidebarOpen);
  scrim?.classList.toggle("open", appState.sidebarOpen);
  if (scrim) {
    scrim.setAttribute("aria-hidden", appState.sidebarOpen ? "false" : "true");
  }
  if (menuBtn) {
    menuBtn.setAttribute("aria-expanded", appState.sidebarOpen ? "true" : "false");
  }
  if (appState.sidebarOpen && closeBtn && typeof closeBtn.focus === "function") {
    closeBtn.focus();
  } else if (!appState.sidebarOpen && restoreFocus && menuBtn && typeof menuBtn.focus === "function") {
    menuBtn.focus();
  }
}

export function buildSidebarMenus({ isAdmin = false, canReview = false, canValidate = false, lockInfo = {} } = {}) {
  const locked = !isAdmin && Boolean(lockInfo?.locked);
  return [
    { id: "admin", icon: "sliders", label: "Panel Admin LP2M", visible: isAdmin },
    { id: "dashboard", icon: "home", label: "Beranda Dosen", visible: !isAdmin },
    {
      id: "proposal",
      icon: locked ? "lock" : "file-text",
      label: isAdmin ? "Usulan Hibah (Rekap & Desk Eval)" : "Usulan Hibah (Riset & PkM)",
      visible: true,
      locked,
      lockBadge: lockInfo?.reasonBadge || "",
    },
    {
      id: "external",
      icon: "globe",
      label: isAdmin ? "Hibah Eksternal (Rekap Kampus)" : "Hibah Eksternal (BIMA / BRIN)",
      visible: true,
    },
    { id: "execution", icon: "clipboard", label: "Pelaksanaan, Monev & Laporan", visible: true },
    { id: "reviewer", icon: "scale", label: isAdmin ? "Rekap Penilaian Reviewer" : "Penilaian Reviewer", visible: canReview },
    {
      id: "validator",
      icon: "shield",
      label: isAdmin ? "Validasi WR I & Pencairan Termin" : "Validasi RAB & Pendanaan (WR I)",
      visible: canValidate,
    },
    { id: "linker", icon: "link", label: "Tautan Riset ↔ Publikasi", visible: true },
    { id: "password", icon: "key", label: isAdmin ? "Akun & Keamanan" : "Akun & Ubah Kata Sandi", visible: true },
  ];
}

function syncFromLocalServerAndRefresh(targetMenu) {
  if (!appState.localWorkflowSynced) return;
  hydrateWorkflowFromLocalServer().then((res) => {
    if (!res || !authAdapter.isAuthenticated() || !appState.lecturer) return;
    if (targetMenu && appState.activeMenu !== targetMenu) return;
    if (res.rolesChanged) {
      renderApp();
    } else if (res.changed) {
      renderActiveContent();
    }
  });
}

function navigateToMenu(menuId) {
  let nextMenu = menuId;
  if (authAdapter.isAdmin() && nextMenu === "dashboard") {
    nextMenu = "admin";
  } else if (!authAdapter.isAdmin() && nextMenu === "admin") {
    nextMenu = "dashboard";
  }
  appState.activeMenu = nextMenu;
  setSidebarOpen(false, false);
  const targetHash = MENU_TO_HASH[nextMenu];
  if (targetHash && globalThis.location && globalThis.location.hash !== targetHash) {
    globalThis.location.hash = targetHash;
  }
  renderActiveContent();
  syncFromLocalServerAndRefresh(nextMenu);
}

function renderActiveContent() {
  const mainEl = document.getElementById("mira-main-content");
  const titleEl = document.getElementById("mira-topbar-title");
  if (!mainEl) return;

  const isAdmin = authAdapter.isAdmin();
  if (isAdmin && appState.activeMenu === "dashboard") {
    appState.activeMenu = "admin";
    if (globalThis.location && globalThis.location.hash !== "#/admin") {
      globalThis.location.hash = "#/admin";
    }
  } else if (!isAdmin && appState.activeMenu === "admin") {
    appState.activeMenu = "dashboard";
    if (globalThis.location && globalThis.location.hash !== "#/dashboard") {
      globalThis.location.hash = "#/dashboard";
    }
  }

  document.querySelectorAll("[data-nav-menu]").forEach((btn) => {
    const isAct = btn.getAttribute("data-nav-menu") === appState.activeMenu;
    btn.classList.toggle("active", isAct);
    if (isAct) btn.setAttribute("aria-current", "page");
    else btn.removeAttribute("aria-current");
  });

  const titles = isAdmin
    ? {
        admin: "Panel Admin LP2M — Penugasan, Jadwal Siklus & Sinkronisasi",
        proposal: "Usulan Hibah (Rekap Lintas Tahun & Desk Evaluation LP2M)",
        external: "Hibah Eksternal (Rekap Kampus & Impor BIMA)",
        execution: "Pelaksanaan, Monev & Laporan (Matriks Progres Kampus)",
        reviewer: "Rekap Penilaian Reviewer (Evaluasi Substansi)",
        validator: "Validasi WR I & Pencairan Termin (SK, Kontrak & 70%/30%)",
        linker: "Tautan Riset ↔ Publikasi & HKI",
        password: "Akun & Keamanan Admin LP2M",
      }
    : {
        dashboard: "Beranda Dosen & Gelombang Hibah TA 2026/2027",
        admin: "Panel Admin LP2M",
        proposal: "Usulan Hibah Penelitian & PkM (Wizard 4-Langkah MIRA)",
        external: "Hibah Eksternal (BIMA · BRIN · Kedaireka · Industri · Luar Negeri)",
        linker: "Tautan Penelitian / PkM ↔ Publikasi & HKI",
        execution: "Pelaksanaan, Monev & Laporan Termin",
        reviewer: "Penilaian Reviewer (Substansi, Konteks, Monev & Semhas)",
        validator: "Validasi RAB & Pendanaan (WR I)",
        password: "Akun & Ubah Kata Sandi Mandiri",
      };
  if (titleEl) {
    titleEl.textContent = titles[appState.activeMenu] || "Portal Hibah MIRA";
  }

  const lockInfo = getSubmissionLockInfo(appState.catalog, appState.lecturer, isAdmin);

  const ctx = {
    authAdapter,
    catalog: appState.catalog,
    lecturer: appState.lecturer,
    state: appState,
    gates: lockInfo.gates,
    submissionLocked: lockInfo.locked,
    onNavigate: navigateToMenu,
    onToast: showToast,
    downloadJson,
    openConfirmModal,
    onRefreshCatalog: async () => {
      await fetchCatalog(true);
    },
  };

  if (appState.activeMenu === "dashboard") {
    renderDashboardPage(mainEl, ctx);
  } else if (appState.activeMenu === "admin") {
    renderAdminPage(mainEl, ctx);
  } else if (appState.activeMenu === "proposal") {
    if (isAdmin) renderAdminProposalsHub(mainEl, ctx);
    else renderProposalPage(mainEl, ctx);
  } else if (appState.activeMenu === "external") {
    renderExternalGrantsPage(mainEl, ctx);
  } else if (appState.activeMenu === "linker") {
    renderOutputLinkerPage(mainEl, ctx);
  } else if (appState.activeMenu === "execution") {
    if (isAdmin) renderAdminExecutionMatrix(mainEl, ctx);
    else renderExecutionPage(mainEl, ctx);
  } else if (appState.activeMenu === "reviewer") {
    if (isAdmin) renderAdminReviewsRecap(mainEl, ctx);
    else renderReviewerPage(mainEl, ctx);
  } else if (appState.activeMenu === "validator") {
    if (isAdmin) renderAdminValidationDisbursement(mainEl, ctx);
    else renderValidatorPage(mainEl, ctx);
  } else if (appState.activeMenu === "password") {
    if (isAdmin) {
      mainEl.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">${svgIcon("key")} Akun &amp; Keamanan Admin LP2M</h2>
            <span class="badge badge-green">Sesi Resmi Admin LP2M</span>
          </div>
          <div class="alert alert-info" style="margin-bottom:0;">
            Akun <code>admin_lp2m</code> menggunakan kredensial sinkron dengan <b>VEGA Web</b>.
            Untuk menerapkan pembaruan kata sandi dosen, gunakan menu <b>Panel Admin LP2M</b>.
          </div>
        </div>`;
    } else {
      renderPasswordManagerPage(mainEl, ctx);
    }
  }
}

function renderApp() {
  const root = document.getElementById("mira-root");
  if (!root) return;

  if (!authAdapter.isAuthenticated() || !appState.lecturer || !appState.catalog) {
    renderLoginScreen(root);
    return;
  }

  const p = appState.lecturer.profile;
  const eco = appState.catalog.ecosystem_links || {};
  const isAdmin = authAdapter.isAdmin();
  const canReview = isAdmin || isLecturerReviewer(appState.lecturer);
  const canValidate = isAdmin || isLecturerValidator(appState.lecturer);
  const lockInfo = getSubmissionLockInfo(appState.catalog, appState.lecturer, isAdmin);

  const menus = buildSidebarMenus({ isAdmin, canReview, canValidate, lockInfo });

  root.innerHTML = `
    <div class="mira-shell">
      <div class="sidebar-scrim ${appState.sidebarOpen ? "open" : ""}" id="mira-sidebar-scrim" aria-hidden="${appState.sidebarOpen ? "false" : "true"}"></div>
      <aside class="mira-sidebar ${appState.sidebarOpen ? "open" : ""}" id="mira-sidebar" aria-label="Navigasi Samping MIRA">
        <div class="sidebar-brand">
          <div class="sidebar-brand-left">
            <img src="assets/mira-emblem.png" alt="MIRA" width="38" height="38" class="mira-emblem-img" />
            <div class="sidebar-brand-text">
              <strong>MIRA</strong>
              <span>Management of Institutional Research &amp; Academic-grants</span>
            </div>
          </div>
          <button type="button" class="sidebar-close-btn" id="btn-close-sidebar" aria-label="Tutup menu navigasi">${svgIcon("x")}</button>
        </div>

        <div class="sidebar-user-mini">
          <div class="name">${escHtml(p.display_name || p.name)}</div>
          <div class="meta">${escHtml(p.prodi || "-")} &bull; ${escHtml(p.fakultas || "-")}</div>
        </div>

        <nav class="sidebar-nav" aria-label="Menu Utama MIRA">
          ${menus
            .map(
              (m) => `
            <button type="button" class="nav-item ${appState.activeMenu === m.id ? "active" : ""} ${m.locked ? "is-locked" : ""}" data-nav-menu="${m.id}" ${m.visible ? "" : 'hidden aria-hidden="true"'}>
              ${svgIcon(m.icon)}<span>${escHtml(m.label)}</span>${m.locked ? `<span class="badge badge-slate nav-lock-badge">${escHtml(m.lockBadge || "Ditutup")}</span>` : ""}
            </button>`
            )
            .join("")}
        </nav>

        <div class="sidebar-footer">
          <div class="sidebar-eco-heading">Ekosistem ASTRA (4 Portal)</div>
          ${renderAppSwitcherHtml(eco, "drawer")}
          <button type="button" class="btn btn-outline btn-sm btn-block" id="btn-mira-logout">${svgIcon("log-out")} Keluar Akun</button>
        </div>
      </aside>

      <div class="mira-main-wrap">
        <header class="mira-topbar">
          <div class="topbar-left">
            <button type="button" class="mobile-menu-btn" id="btn-mobile-menu" aria-expanded="${appState.sidebarOpen ? "true" : "false"}" aria-controls="mira-sidebar" aria-label="Buka menu navigasi">${svgIcon("menu")} Menu</button>
            <div>
              <div class="topbar-title" id="mira-topbar-title">Beranda Dosen</div>
              <div class="topbar-sub">LP2M Institut Teknologi dan Bisnis Asia Malang &bull; Terhubung VEGA &amp; LYRA</div>
            </div>
          </div>
          <div class="topbar-right">
            ${renderAppSwitcherHtml(eco, "topbar")}
            ${
              appState.localWorkflowSynced
                ? `<button type="button" class="btn btn-outline btn-sm" id="btn-sync-refresh" title="Tarik pembaruan data terbaru dari server lokal/LAN">${svgIcon("refresh")} Segarkan</button>`
                : ""
            }
            ${
              isAdmin
                ? `<span class="badge badge-green">Mode Eksekutif LP2M</span>`
                : `<span class="badge badge-gold">Skor SINTA 3Th: ${escHtml(formatNum(appState.lecturer.vega_track_record?.sinta_score_3yr))}</span>`
            }
          </div>
        </header>
        <main class="mira-content" id="mira-main-content"></main>
      </div>
    </div>
  `;

  root.querySelectorAll("[data-nav-menu]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mId = btn.getAttribute("data-nav-menu");
      navigateToMenu(mId);
    });
  });

  root.querySelector("#btn-mobile-menu")?.addEventListener("click", () => {
    setSidebarOpen(!appState.sidebarOpen, false);
  });

  root.querySelector("#btn-close-sidebar")?.addEventListener("click", () => {
    setSidebarOpen(false, true);
  });

  root.querySelector("#mira-sidebar-scrim")?.addEventListener("click", () => {
    setSidebarOpen(false, true);
  });

  root.querySelector("#btn-sync-refresh")?.addEventListener("click", async () => {
    const btn = root.querySelector("#btn-sync-refresh");
    if (btn) btn.disabled = true;
    try {
      const res = await hydrateWorkflowFromLocalServer(true);
      if (res && res.ok) {
        if (res.rolesChanged) {
          renderApp();
        } else {
          renderActiveContent();
        }
        showToast("Data terbaru berhasil disinkronkan dari server.");
      } else {
        showToast("Server lokal/LAN tidak terjangkau.", true);
      }
    } finally {
      const curBtn = root.querySelector("#btn-sync-refresh");
      if (curBtn) curBtn.disabled = false;
    }
  });

  root.querySelector("#btn-mira-logout")?.addEventListener("click", () => {
    authAdapter.logout();
    appState.activeMenu = "dashboard";
    appState.rawLecturer = null;
    appState.lecturer = null;
    appState.proposalDraft = null;
    appState.reviewState = null;
    appState.validatorState = null;
    appState.adminRoleDraft = null;
    setSidebarOpen(false, false);
    if (globalThis.location) {
      globalThis.location.hash = "#/dashboard";
    }
    renderApp();
  });

  const fromHash = resolveMenuFromHash(globalThis.location?.hash || "");
  if (isAdmin && (fromHash === "dashboard" || !fromHash)) {
    appState.activeMenu = "admin";
    if (globalThis.location) {
      globalThis.location.hash = "#/admin";
    }
  } else if (!isAdmin && fromHash === "admin") {
    appState.activeMenu = "dashboard";
    if (globalThis.location) {
      globalThis.location.hash = "#/dashboard";
    }
  } else if (fromHash) {
    appState.activeMenu = fromHash;
  }
  renderActiveContent();
}

async function boot() {
  const root = document.getElementById("mira-root");
  if (!root) return;
  try {
    await hydrateWorkflowFromLocalServer();
    if (authAdapter.isAuthenticated()) {
      await loadAuthenticatedLecturer(authAdapter.getSession());
    }
    renderApp();
  } catch (err) {
    authAdapter.logout();
    renderLoginScreen(root, err.message || "Sesi berakhir, silakan masuk kembali.");
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => {
    if (!authAdapter.isAuthenticated() || !appState.lecturer) return;
    let target = resolveMenuFromHash(window.location.hash);
    if (authAdapter.isAdmin() && target === "dashboard") {
      target = "admin";
      window.location.hash = "#/admin";
    } else if (!authAdapter.isAdmin() && target === "admin") {
      target = "dashboard";
      window.location.hash = "#/dashboard";
    }
    if (target && target !== appState.activeMenu) {
      appState.activeMenu = target;
      renderActiveContent();
      syncFromLocalServerAndRefresh(target);
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && appState.sidebarOpen) {
      const modalOpen = Boolean(document.getElementById("mira-modal-root")?.innerHTML?.trim());
      if (!modalOpen) {
        setSidebarOpen(false, true);
      }
    }
  });
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", boot);
}