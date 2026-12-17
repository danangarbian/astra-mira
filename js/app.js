/**
 * MIRA Web Main Application Controller.
 * Management of Institutional Research & Academic-grants — LP2M ITB Asia Malang.
 * Pure ESM, zero node_modules, XSS-safe DOM rendering.
 */

import {
  openPrintableContractWindow,
  openPrintableSkWindow,
  openPrintableStPenelitianWindow,
  renderAdminExecutionMatrix,
  renderAdminPage,
  renderAdminProposalsHub,
  renderAdminReviewerManager,
  renderAdminReviewsRecap,
  renderAdminValidationDisbursement,
} from "./admin-panel.js";
import { AstraAuthAdapter } from "./auth-adapter.js";
import { renderExternalGrantsPage } from "./external-grants.js";
import {
  checkJournalInLyra,
  fetchLyraReferenceCache,
  getCachedLyraMemory,
  renderLyraGateResultHtml,
} from "./lyra-gate.js";
import {
  addCustomOutputLink,
  loadCustomOutputLinks,
  MANUAL_OUTPUT_STATUSES,
  MANUAL_OUTPUT_TYPES,
  renderOutputLinkerPage,
} from "./output-linker.js";
import { renderPasswordManagerPage } from "./password-manager.js";
import {
  bindCoLecturerInvitationHandlers,
  bindPdfOpenHandlers,
  combineQuotaProposals,
  computeCallQuotaUsage,
  createEmptyProposalDraft,
  escHtml,
  filterTemplatesByDomain,
  formatIdr,
  getLecturerQuotaFromUsage,
  getSubmissionLockInfo,
  isLecturerLeaderOfSubmission,
  isLecturerMemberOfSubmission,
  openPrintableCompilationWindow,
  renderCoLecturerInvitationsCardHtml,
  renderLeaderArrearsAlertHtml,
  renderProposalPage,
  safeHref,
  svgIcon,
} from "./proposal-wizard.js";
import {
  applyEffectiveRolesToLecturer,
  buildPendingReviewerPackages,
  clearBrowserRoleOverrides,
  getRoleAssignedBy,
  isLecturerReviewer,
  isLecturerValidator,
  loadReviewResultsMap,
  renderReviewerPage,
  renderValidatorPage,
  saveBrowserRoleOverrides,
} from "./reviewer-panel.js";
import { bindTimelineWidgetHandlers, renderTimelineWidgetHtml } from "./timeline-widget.js";
import {
  EXECUTION_ACTIVE_STATES,
  applyExecutionProgressToSubmission,
  clearAllUatBrowserData,
  clearLecturerIdentitiesCache,
  collectMatchingLinksForProject,
  fetchLecturerIdentitiesFromLocalServer,
  getLecturerIdentitiesCache,
  isNewerUatResetTimestamp,
  loadCycleArchives,
  loadCycleSchedule,
  loadOutputLinkSubmissions,
  loadWorkflowSubmissions,
  markWorkflowSubmissionsServerAuthoritative,
  readLastUatResetApplied,
  recordUatResetApplied,
  resetInMemoryUatState,
  resolveActiveScheduleGates,
  resolveProjectOutputStatus,
  saveCustomRubrics,
  saveCycleArchives,
  saveCycleSchedule,
  saveOutputLinkSubmissions,
  saveReviewerDecrees,
  saveWorkflowSubmissions,
  syncWorkflowToLocalServer,
  upsertOutputLinkSubmission,
  upsertWorkflowSubmission,
} from "./workflow-store.js";

const EXECUTION_STORAGE_PREFIX = "mira_execution_reports_v1:";
const NOTIF_READ_STORAGE_PREFIX = "mira_notif_read_v1:";

const HASH_TO_MENU = {
  "#/dashboard": "dashboard",
  "#/admin": "admin",
  "#/kelola-reviewer": "kelola_reviewer",
  "#/usulan": "proposal",
  "#/hibah-eksternal": "external",
  "#/tautan-luaran": "linker",
  "#/pelaksanaan": "execution",
  "#/monev": "execution",
  "#/reviewer": "reviewer",
  "#/validator": "validator",
  "#/akun-password": "password",
};

const MENU_TO_HASH = {
  dashboard: "#/dashboard",
  admin: "#/admin",
  kelola_reviewer: "#/kelola-reviewer",
  proposal: "#/usulan",
  external: "#/hibah-eksternal",
  linker: "#/tautan-luaran",
  execution: "#/pelaksanaan",
  reviewer: "#/reviewer",
  validator: "#/validator",
  password: "#/akun-password",
};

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
  dashTimeline: { state: "draft", completedReviews: 0, selectedIdxByDomain: {}, selectedIdxByKey: {}, selectedIdxByMember: {} },
  execTimelineIdx: null,
  notifOpen: false,
  localWorkflowSynced: false,
  lanMode: false,
  rawLecturer: null,
  blindWorkflowSubmissions: null,
  lastHydratedDigest: "",
  scrollToRapor: false,
  _hydrateSeq: 0,
  _lastLocalMutationMs: 0,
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
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="48" fill="#1b3b6f"/><circle cx="48" cy="48" r="44" fill="none" stroke="#c9d8ee" stroke-width="2"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="Plus Jakarta Sans,Segoe UI,Arial,sans-serif" font-weight="600" font-size="30">${safeInit}</text></svg>`;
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

function renderConstellationStripHtml(eco = {}) {
  const astraUrl = safeHref(eco?.astra) || DEFAULT_ECOSYSTEM_URLS.astra;
  const lyraUrl = safeHref(eco?.lyra) || DEFAULT_ECOSYSTEM_URLS.lyra;
  const vegaUrl = safeHref(eco?.vega) || DEFAULT_ECOSYSTEM_URLS.vega;
  const miraUrl = safeHref(eco?.mira) || DEFAULT_ECOSYSTEM_URLS.mira;
  return `
    <div class="constellation-strip">
      <div class="container">
        <nav class="constellation-bar" aria-label="Navigasi Ekosistem ASTRA">
          <span class="constellation-label">Ekosistem ASTRA</span>
          <div class="constellation-links">
            <a class="constellation-link" href="${escHtml(astraUrl)}" target="_blank" rel="noopener noreferrer" title="ASTRA — Akreditasi &amp; IKU">ASTRA</a>
            <a class="constellation-link" href="${escHtml(lyraUrl)}" target="_blank" rel="noopener noreferrer" title="LYRA — Direktori Jurnal &amp; CFP">LYRA</a>
            <a class="constellation-link" href="${escHtml(vegaUrl)}" target="_blank" rel="noopener noreferrer" title="VEGA — Profil Peneliti &amp; Publikasi">VEGA</a>
            <a class="constellation-link is-active" href="${escHtml(miraUrl)}" aria-current="page" title="MIRA — Hibah Riset &amp; PkM (Halaman Aktif)">MIRA</a>
          </div>
        </nav>
      </div>
    </div>
  `;
}

function renderPortalFooterHtml(eco = {}) {
  const astraUrl = safeHref(eco?.astra) || DEFAULT_ECOSYSTEM_URLS.astra;
  const lyraUrl = safeHref(eco?.lyra) || DEFAULT_ECOSYSTEM_URLS.lyra;
  const vegaUrl = safeHref(eco?.vega) || DEFAULT_ECOSYSTEM_URLS.vega;
  const miraUrl = safeHref(eco?.mira) || DEFAULT_ECOSYSTEM_URLS.mira;
  return `
    <footer class="mira-footer">
      <div class="container footer-inner">
        <span>MIRA Portal — LP2M Institut Teknologi dan Bisnis Asia Malang</span>
        <span aria-hidden="true">&bull;</span>
        <span class="footer-links">
          Ekosistem ASTRA:
          <a href="${escHtml(astraUrl)}" target="_blank" rel="noopener noreferrer">ASTRA</a>
          <span aria-hidden="true">&middot;</span>
          <a href="${escHtml(lyraUrl)}" target="_blank" rel="noopener noreferrer">LYRA</a>
          <span aria-hidden="true">&middot;</span>
          <a href="${escHtml(vegaUrl)}" target="_blank" rel="noopener noreferrer">VEGA</a>
          <span aria-hidden="true">&middot;</span>
          <a href="${escHtml(miraUrl)}" aria-current="page">MIRA</a>
        </span>
      </div>
    </footer>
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
  if (appState.localWorkflowSynced && appState.catalog && Array.isArray(appState.catalog.workflow_submissions)) {
    appState.catalog.workflow_submissions = [];
  }
  return appState.catalog;
}

async function hydrateWorkflowFromLocalServer(forceRefresh = false) {
  if (typeof globalThis.fetch !== "function") {
    markWorkflowSubmissionsServerAuthoritative(false);
    return false;
  }
  const mySeq = (appState._hydrateSeq = Number(appState._hydrateSeq || 0) + 1);
  const startMutationMs = Number(appState._lastLocalMutationMs || 0);
  try {
    const isAdm = authAdapter.isAuthenticated() && authAdapter.isAdmin();
    const myKey = String(appState.lecturer?.profile?.key || "").trim();
    const curHash = String(globalThis.location?.hash || "").toLowerCase();
    let explicitBlindRole = "";
    let wfUrl = "/api/local/workflow-state?role=guest";
    if (isAdm) {
      explicitBlindRole = "admin";
      wfUrl = "/api/local/workflow-state?role=admin";
    } else if (myKey) {
      explicitBlindRole =
        curHash.startsWith("#/reviewer")
          ? "reviewer"
          : curHash.startsWith("#/validator")
            ? "validator"
            : "lecturer";
      wfUrl = `/api/local/workflow-state?role=${encodeURIComponent(explicitBlindRole)}&viewer_key=${encodeURIComponent(myKey)}`;
    } else {
      explicitBlindRole = "guest";
    }
    const resp = await globalThis.fetch(wfUrl, { cache: "no-store" });
    if (!resp.ok) {
      markWorkflowSubmissionsServerAuthoritative(false);
      return false;
    }
    const data = await resp.json().catch(() => null);
    if (!data || data.ok === false) {
      markWorkflowSubmissionsServerAuthoritative(false);
      return false;
    }

    appState.localWorkflowSynced = true;
    appState.lanMode = Boolean(data.lan_mode);

    let uatResetApplied = false;
    const serverResetAt = String(data.uat_reset_at || "").trim();
    if (isNewerUatResetTimestamp(serverResetAt, readLastUatResetApplied())) {
      clearAllUatBrowserData(globalThis.localStorage, serverResetAt);
      recordUatResetApplied(serverResetAt);
      if (appState.catalog && Array.isArray(appState.catalog.workflow_submissions)) {
        appState.catalog.workflow_submissions = [];
      }
      resetInMemoryUatState(appState);
      uatResetApplied = true;
    }

    // Bug #10 guard: jangan timpa state lokal jika ada mutasi lokal lebih baru saat request berlangsung
    // atau jika sesi masih 'guest' (belum terautentikasi), karena endpoint guest mengembalikan payload blind.
    const mutationOccurredDuringFetch =
      startMutationMs !== Number(appState._lastLocalMutationMs || 0) ||
      (mySeq < Number(appState._hydrateSeq || 0) && !forceRefresh);

    const digest = JSON.stringify({
      s: Array.isArray(data.submissions) ? data.submissions : null,
      ca: Array.isArray(data.cycle_archives) ? data.cycle_archives : null,
      ol: Array.isArray(data.output_link_submissions) ? data.output_link_submissions : null,
      sc: data.schedule || null,
      r: "uat_role_overrides" in data ? data.uat_role_overrides : undefined,
      cr: data.custom_rubrics || null,
      rd: data.reviewer_decrees || null,
      rst: serverResetAt,
    });
    const changed = forceRefresh || uatResetApplied || digest !== appState.lastHydratedDigest;
    appState.lastHydratedDigest = digest;

    if (Array.isArray(data.submissions) && !mutationOccurredDuringFetch && explicitBlindRole !== "guest") {
      if (appState.catalog && Array.isArray(appState.catalog.workflow_submissions)) {
        appState.catalog.workflow_submissions = [];
      }
      markWorkflowSubmissionsServerAuthoritative(true);
      if (explicitBlindRole === "reviewer" || explicitBlindRole === "validator") {
        // Bug #4: Saat berada di #/reviewer atau #/validator, simpan payload blind hanya di memori
        // untuk tampilan Reviewer/Validator; JANGAN timpa leader/co_lecturers atau cache pengusul lokal.
        appState.blindWorkflowSubmissions = data.submissions;
      } else {
        appState.blindWorkflowSubmissions = null;
        saveWorkflowSubmissions(data.submissions);
      }
    }
    if (Array.isArray(data.cycle_archives) && !mutationOccurredDuringFetch && explicitBlindRole !== "guest") {
      saveCycleArchives(data.cycle_archives);
    }
    if (Array.isArray(data.output_link_submissions) && !mutationOccurredDuringFetch) {
      saveOutputLinkSubmissions(data.output_link_submissions);
    }
    if (data.schedule && typeof data.schedule === "object") {
      saveCycleSchedule(data.schedule);
    }
    if (data.custom_rubrics && typeof data.custom_rubrics === "object") {
      saveCustomRubrics(data.custom_rubrics);
    }
    if (data.reviewer_decrees && typeof data.reviewer_decrees === "object") {
      saveReviewerDecrees(data.reviewer_decrees);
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

    if ((isAdm || myKey) && (forceRefresh || !getLecturerIdentitiesCache().loaded)) {
      const sess = authAdapter.getSession?.() || {};
      await fetchLecturerIdentitiesFromLocalServer({
        role: isAdm ? "admin_lp2m" : "lecturer",
        viewerKey: myKey,
        userHash: String(sess?.user_hash || appState.lecturer?.profile?.user_hash || "").trim(),
      });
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
    return { ok: true, changed, rolesChanged, uatResetApplied };
  } catch {
    markWorkflowSubmissionsServerAuthoritative(false);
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
      ${renderConstellationStripHtml(appState.catalog?.ecosystem_links || {})}

      <main class="login-center">
        <section class="login-card" aria-label="Masuk Portal Dosen MIRA">
          <div class="login-card-header">
            <div class="login-logo-wrap">
              <img src="assets/mira-emblem.png" alt="Logo MIRA" width="64" height="64" />
            </div>
            <h1>Masuk Portal Hibah MIRA</h1>
            <p class="login-subtitle">Management of Institutional Research &amp; Academic-grants &middot; LP2M ITB Asia Malang</p>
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

            <button type="submit" class="btn btn-primary btn-block" id="btn-login-submit">Masuk ke Portal MIRA</button>
          </form>

          <p class="login-help-note">
            Masuk dengan NIDN, NUPTK, atau username resmi <code>admin_lp2m</code> dan kata sandi akun Ekosistem ASTRA (terpadu dengan LYRA dan VEGA). Hubungi Admin LP2M bila memerlukan reset kata sandi.
          </p>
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

const EXECUTION_STAGE_RANK = {
  funded: 1,
  contracted: 1,
  contract_signed: 1,
  disbursed_t1: 1,
  execution: 2,
  progress_report: 3,
  monev: 4,
  semhas: 5,
  final_report: 5,
  output_verified: 6,
  disbursed_t2: 7,
  closed: 7,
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
  const outputLinkRecords = loadOutputLinkSubmissions(catalog);

  const canReview = isLecturerReviewer(lecturer);
  const canValidate = isLecturerValidator(lecturer);
  const assignedBy = getRoleAssignedBy(lecturer);

  const allActivities = [...researches, ...pkms];
  const linkedActCount = allActivities.filter(
    (a) =>
      resolveProjectOutputStatus(a, {
        isWorkflow: false,
        customLinks,
        outputLinkRecords,
      }).status === "verified"
  ).length;
  const unlinkedActCount = Math.max(0, allActivities.length - linkedActCount);
  const discAlerts = tr.discontinued_alerts || [];

  const eco = catalog.ecosystem_links || {};
  const avatarSrc = safeHref(p.avatar_url) || avatarFallbackDataUri(p.display_name || p.name);
  const fallbackUri = avatarFallbackDataUri(p.display_name || p.name);

  const researchTemplates = filterTemplatesByDomain(catalog.templates || [], "research");
  const pkmTemplates = filterTemplatesByDomain(catalog.templates || [], "pkm");
  const ethicalTemplates = filterTemplatesByDomain(catalog.templates || [], "ethical_clearance");
  const totalTemplateCount = (catalog.templates || []).length || (researchTemplates.length + pkmTemplates.length + ethicalTemplates.length);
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
  const isLeaderArrearsBlocked = Boolean(lockInfo.leaderOutputBlocked);
  const myLeaderSubs = allSubs.filter((s) => isLecturerLeaderOfSubmission(s, lecturer));
  const myMemberSubs = allSubs.filter(
    (s) =>
      String(s.workflow_state || "").toLowerCase() !== "draft" &&
      !isLecturerLeaderOfSubmission(s, lecturer) &&
      (s.co_lecturers || []).some(
        (m) =>
          isLecturerMemberOfSubmission(m, lecturer) &&
          String(m.approval_status || "").toLowerCase() === "approved"
      )
  );

  const activeProposalReviewsCount = (sub) =>
    Number(sub?.completed_reviews_count ?? (sub?.reviews || []).filter((r) => !r.stage || String(r.stage).toLowerCase() === "proposal").length);

  const combinedInvolvements = [];
  const seenTlIds = new Set();
  for (const s of myLeaderSubs) {
    const sid = String(s.submission_id || "").trim();
    if (sid) seenTlIds.add(sid);
    combinedInvolvements.push({ sub: s, role: "leader" });
  }
  for (const s of myMemberSubs) {
    const sid = String(s.submission_id || "").trim();
    if (sid && seenTlIds.has(sid)) continue;
    if (sid) seenTlIds.add(sid);
    combinedInvolvements.push({ sub: s, role: "member" });
  }

  const liveTimelines = [];
  combinedInvolvements.forEach(({ sub, role }, idx) => {
    const isPkm = String(sub.domain || "").toLowerCase() === "pkm";
    const domLabel = isPkm ? "PkM" : "Penelitian";
    const defaultCallCode = isPkm ? "MIRA-PKM-2026-1" : "MIRA-RES-2026-1";
    const tlKey = String(sub.submission_id || `${isPkm ? "pkm" : "research"}-${idx}`);
    const isLeaderRole = role === "leader";
    const roleBadgesHtml = isLeaderRole
      ? `<span class="badge badge-blue">Ketua Pengusul</span>`
      : `<span class="badge badge-gold">Anggota Tim (Mode Lihat Saja)</span><span class="badge badge-slate">Ketua: ${escHtml(sub.leader?.name || "-")}</span>`;
    liveTimelines.push({
      tlKey,
      domKey: tlKey,
      role,
      idPrefix: `dash-tl-${idx}`,
      sub,
      roleBadgesHtml,
      title: `Timeline Hibah ${domLabel} (${sub.grant_call_code || defaultCallCode}) — ${sub.title || "Usulan Aktif"}`,
      subtitle: isLeaderRole
        ? "Progres tersinkron langsung dengan status pengajuan, review, penetapan WR I, dan jadwal resmi LP2M."
        : `Mode pantau anggota tim (lihat saja) — Ketua Pengusul: ${sub.leader?.name || "-"}. Progres tersinkron langsung dengan status pengajuan, review, penetapan WR I, dan jadwal resmi LP2M.`,
    });
  });

  if (liveTimelines.length === 0) {
    liveTimelines.push({
      tlKey: "default",
      domKey: "default",
      role: "none",
      idPrefix: "dash-tl-main",
      sub: null,
      roleBadgesHtml: "",
      title: "Posisi & Timeline Progres 7-Tahap Hibah MIRA (Hulu ke Hilir)",
      subtitle: "Belum ada usulan aktif dikirim pada siklus ini. Klik setiap tahap untuk melihat jadwal dan ketentuan.",
    });
  }

  const sortedHistoryProjects = [
    ...researches.map((r) => ({ ...r, _domLabel: "Penelitian" })),
    ...pkms.map((pk) => ({ ...pk, _domLabel: "PkM" })),
  ].sort((a, b) => Number(b.implementation_year || b.proposal_year || 0) - Number(a.implementation_year || a.proposal_year || 0));

  const coInviteCardHtml = renderCoLecturerInvitationsCardHtml(allSubs, lecturer);
  const activePhaseRange = gates.phaseDates?.[gates.activePhaseKey]?.rangeLabel || "-";
  const submissionRange = gates.phaseDates?.submission?.rangeLabel || "1 Sep – 15 Okt 2026";

  // Compute Next Action card for Non-Admin Beranda
  const myPendingCoInvitesCount = allSubs.filter((s) =>
    !isLecturerLeaderOfSubmission(s, lecturer) &&
    (s.co_lecturers || []).some(
      (m) => isLecturerMemberOfSubmission(m, lecturer) && String(m.approval_status || "pending").toLowerCase() === "pending"
    )
  ).length;
  const pendingRevCnt = canReview
    ? buildPendingReviewerPackages(catalog, lecturer, loadReviewResultsMap()).pendingPackages.length
    : 0;
  const pendingValCnt = canValidate
    ? allSubs.filter((s) => ["blind_review", "review_completed"].includes(String(s.workflow_state || "").toLowerCase())).length
    : 0;
  const returnedRevSub = myLeaderSubs.find((s) => {
    const wf = String(s.workflow_state || "").toLowerCase();
    return wf === "returned_for_revision" || (wf === "draft" && Boolean(s.returned_by_admin));
  });
  const activeExecSub = myLeaderSubs.find((s) => EXECUTION_ACTIVE_STATES.has(String(s.workflow_state || "").toLowerCase()));

  let nextActionInfo = {
    tone: "info",
    badge: "Santai / Terpantau",
    title: "Tidak ada tugas mendesak saat ini",
    desc: unlinkedActCount > 0
      ? `Anda memiliki ${unlinkedActCount} kegiatan di database LP2M yang dapat ditautkan luarannya kapan saja.`
      : "Seluruh proses usulan dan pelaporan hibah Anda terpantau rapi.",
    ctaLabel: "Lihat Tautan Luaran",
    ctaMenu: "linker",
    ctaSubId: "",
  };
  if (myPendingCoInvitesCount > 0) {
    nextActionInfo = {
      tone: "warn",
      badge: "Perlu Persetujuan Tim",
      title: `${myPendingCoInvitesCount} undangan Anggota Tim menunggu persetujuan Anda`,
      desc: "Setujui atau tinjau undangan tim pengusul di bawah ini agar usulan dapat diproses Desk Evaluation LP2M.",
      ctaLabel: "Tinjau di Usulan",
      ctaMenu: "proposal",
      ctaSubId: "",
    };
  } else if (returnedRevSub) {
    nextActionInfo = {
      tone: "warn",
      badge: "Perlu Perbaikan",
      title: `Usulan "${returnedRevSub.title || returnedRevSub.submission_id}" dikembalikan untuk perbaikan`,
      desc: returnedRevSub.return_reason || returnedRevSub.revision_notes || "Lengkapi catatan Admin LP2M dan kirim ulang melalui Wizard Usulan.",
      ctaLabel: "Perbaiki Usulan Sekarang",
      ctaMenu: "proposal",
      ctaSubId: returnedRevSub.submission_id,
    };
  } else if (pendingRevCnt > 0) {
    nextActionInfo = {
      tone: "primary",
      badge: "Tugas Reviewer",
      title: `${pendingRevCnt} paket penilaian Reviewer menunggu borang Anda`,
      desc: "Laksanakan penilaian objektif (double-blind) pada menu Penilaian Reviewer.",
      ctaLabel: `Buka Penilaian (${pendingRevCnt})`,
      ctaMenu: "reviewer",
      ctaSubId: "",
    };
  } else if (pendingValCnt > 0) {
    nextActionInfo = {
      tone: "primary",
      badge: "Tugas Validator WR I",
      title: `${pendingValCnt} usulan menunggu validasi RAB & pendanaan WR I`,
      desc: "Tetapkan pagu RAB disetujui dan keputusan pendanaan pada menu Validasi WR I.",
      ctaLabel: `Buka Validasi (${pendingValCnt})`,
      ctaMenu: "validator",
      ctaSubId: "",
    };
  } else if (activeExecSub && gates.cycleActive) {
    const aWf = String(activeExecSub.workflow_state || "").toLowerCase();
    const nextHint =
      !activeExecSub.logbook_url
        ? "Unggah Tautan Logbook Pelaksanaan (Tahap 3)"
        : !activeExecSub.progress_report_url
          ? "Unggah Laporan Kemajuan & Materi Monev (Tahap 4)"
          : !activeExecSub.final_report_url
            ? "Unggah Laporan Akhir, SPJ & Materi Semhas (Tahap 5)"
            : aWf !== "output_verified" && aWf !== "closed"
              ? "Tautkan Luaran Wajib Hibah langsung di Tahap 6"
              : "Pantau pencairan Termin II (30%)";
    nextActionInfo = {
      tone: "success",
      badge: "Hibah Aktif Berjalan",
      title: `${nextHint} — ${activeExecSub.title || activeExecSub.submission_id}`,
      desc: "Klik tombol di samping untuk langsung masuk ke kartu Pelaksanaan, Monev & Laporan.",
      ctaLabel: "Lanjutkan Pelaksanaan",
      ctaMenu: "execution",
      ctaSubId: activeExecSub.submission_id,
    };
  } else if (gates.submissionWindowOpen && !isLeaderArrearsBlocked) {
    nextActionInfo = {
      tone: "success",
      badge: "Pendaftaran Dibuka",
      title: `Jendela Usulan Hibah TA ${gates.academic_year} sedang DIBUKA`,
      desc: `Batas pengajuan: ${submissionRange}. Mulai susun usulan Penelitian atau PkM Anda melalui Wizard 4 Langkah.`,
      ctaLabel: "Ajukan Usulan Hibah",
      ctaMenu: "proposal",
      ctaSubId: "",
    };
  }

  const profileMetaLine = [
    p.prodi || "-",
    p.fakultas || "-",
    p.jabfung || "Dosen",
    p.pendidikan ? `Pendidikan ${p.pendidikan}` : "",
    p.sinta_id ? `SINTA ID ${p.sinta_id}` : "",
  ]
    .filter(Boolean)
    .join(" \u00B7 ");

  container.innerHTML = `
    <div class="card">
      <div class="profile-hero">
        <img class="profile-avatar" src="${escHtml(avatarSrc)}" alt="${escHtml(p.display_name || p.name)}" id="dash-avatar-img" />
        <div class="profile-info">
          <h2>${escHtml(p.display_name || p.name)}</h2>
          <p class="profile-meta-line">${escHtml(profileMetaLine)}</p>
          ${
            canReview || canValidate
              ? `<div class="profile-meta-row">
                   ${canReview ? `<span class="badge badge-green">${svgIcon("scale")} Reviewer &bull; Ditunjuk ${escHtml(assignedBy)}</span>` : ""}
                   ${canValidate ? `<span class="badge badge-green">${svgIcon("shield")} Validator &bull; Ditunjuk ${escHtml(assignedBy)}</span>` : ""}
                 </div>`
              : ""
          }

          <div class="hero-stats" aria-label="Ringkasan Kinerja Publikasi VEGA">
            <div class="stat-chip">
              <span class="stat-val">${escHtml(formatNum(tr.sinta_score_3yr))}</span>
              <span class="stat-lbl">Skor SINTA 3Th</span>
            </div>
            <div class="stat-chip">
              <span class="stat-val">${escHtml(formatNum(tr.sinta_score_overall))}</span>
              <span class="stat-lbl">Skor SINTA Total</span>
            </div>
            <div class="stat-chip">
              <span class="stat-val">#${escHtml(tr.affil_rank_3yr ?? "-")}</span>
              <span class="stat-lbl">Peringkat Afiliasi</span>
            </div>
            <div class="stat-chip">
              <span class="stat-val">${escHtml(formatNum(cnt.scopus))}</span>
              <span class="stat-lbl">Scopus</span>
              <span class="stat-sub-inline">(H-${escHtml(formatNum(tr.h_index_scopus))})</span>
            </div>
            <div class="stat-chip">
              <span class="stat-val">${escHtml(formatNum(cnt.garuda))}</span>
              <span class="stat-lbl">Garuda</span>
            </div>
            <div class="stat-chip">
              <span class="stat-val">${escHtml(formatNum(cnt.gs))}</span>
              <span class="stat-lbl">Google Scholar</span>
              <span class="stat-sub-inline">(H-${escHtml(formatNum(tr.h_index_gs))})</span>
            </div>
          </div>

          ${
            discAlerts.length > 0
              ? `<div class="alert alert-danger" role="alert" style="margin-top:14px;margin-bottom:0;">
                  <b>Peringatan Audit Jurnal Discontinued (${discAlerts.length} temuan pada rekam jejak VEGA):</b>
                  Hindari pengiriman artikel baru ke jurnal berstatus Scopus Discontinued. Gunakan tombol <b>Cek Mutu di LYRA</b> saat mengajukan usulan.
                </div>`
              : ""
          }
        </div>
      </div>
    </div>

    ${
      !isAdmin
        ? `<div class="card mira-next-action-card is-${escHtml(nextActionInfo.tone)}" id="dash-next-action-card">
             <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
               <div style="flex:1;min-width:240px;">
                 <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                   <span class="badge ${nextActionInfo.tone === "warn" ? "badge-gold" : nextActionInfo.tone === "success" ? "badge-green" : "badge-blue"}">${escHtml(nextActionInfo.badge)}</span>
                   <span style="font-size:12px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:0.04em;">Aksi / Langkah Berikutnya</span>
                 </div>
                 <h3 style="margin:0 0 4px;font-size:1rem;color:var(--bima-navy);">${escHtml(nextActionInfo.title)}</h3>
                 <p style="margin:0;font-size:0.86rem;color:var(--ink-secondary);">${escHtml(nextActionInfo.desc)}</p>
               </div>
               <button type="button" class="btn btn-primary btn-sm" id="btn-dash-next-action" data-next-menu="${escHtml(nextActionInfo.ctaMenu)}" data-next-sub="${escHtml(nextActionInfo.ctaSubId)}">
                 ${escHtml(nextActionInfo.ctaLabel)} &rarr;
               </button>
             </div>
           </div>`
        : ""
    }

    <div class="alert ${gates.submissionWindowOpen ? "alert-success" : "alert-info"}" role="status" id="dash-schedule-banner" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
      <div>
        <strong>${svgIcon("clipboard")} Jadwal Siklus Hibah TA ${escHtml(gates.academic_year)}:</strong>
        ${escHtml(gates.scheduleSummary)} (${escHtml(activePhaseRange)})
        <div style="font-size:0.8rem;margin-top:3px;">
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

    ${isLeaderArrearsBlocked ? renderLeaderArrearsAlertHtml(lockInfo.outputArrears) : ""}

    ${liveTimelines
      .map((tl) => {
        const s = tl.sub;
        const wf = s ? String(s.workflow_state || "submitted") : "draft";
        const revCnt = s ? activeProposalReviewsCount(s) : 0;
        const revDue = s?.workflow_state === "returned_for_revision" ? s.revision_due_at || "" : "";
        const rawDeskDecision = String(s?.desk_eval?.decision || s?.desk_eval?.status || "").toLowerCase();
        const admStatus = s?.administrative_status || (rawDeskDecision === "rejected" ? "rejected" : "");
        const selIdx =
          appState.dashTimeline?.selectedIdxByKey?.[tl.tlKey] ??
          appState.dashTimeline?.selectedIdxByDomain?.[tl.domKey] ??
          null;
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
            subtitle: tl.subtitle,
            extraBadgesHtml: tl.roleBadgesHtml || "",
            showDemoBar: false,
            compact: false,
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

    <div class="grid-4" style="margin-bottom:20px;">
      <div class="kpi-card"><div class="kpi-label">Penelitian Saya</div><div class="kpi-value">${escHtml(formatNum(researches.length))}</div><div class="kpi-sub">Rekam LP2M (Ketua/Anggota)</div></div>
      <div class="kpi-card gold"><div class="kpi-label">PkM Saya</div><div class="kpi-value">${escHtml(formatNum(pkms.length))}</div><div class="kpi-sub">Pengabdian kepada Masyarakat</div></div>
      <div class="kpi-card green"><div class="kpi-label">Aktivitas Tertaut Luaran</div><div class="kpi-value">${escHtml(formatNum(linkedActCount))}</div><div class="kpi-sub">Dari ${escHtml(formatNum(allActivities.length))} kegiatan</div></div>
      <div class="kpi-card warn"><div class="kpi-label">Belum Tertaut Luaran</div><div class="kpi-value">${escHtml(formatNum(unlinkedActCount))}</div><div class="kpi-sub">Perlu tautan publikasi/HKI</div></div>
    </div>

    <details class="card mira-accordion" id="dash-history-lp2m-card">
      <summary class="mira-accordion-summary">
        <div>
          <h3 class="card-title">${svgIcon("clipboard")} Riwayat Penelitian &amp; PkM Anda di Database LP2M (${sortedHistoryProjects.length})</h3>
          <p class="card-subtitle">Status pemenuhan luaran wajib untuk setiap kegiatan Penelitian &amp; PkM seluruh tahun (klik untuk buka/tutup).</p>
        </div>
        <span class="mira-accordion-chevron badge badge-slate">${sortedHistoryProjects.length} Kegiatan</span>
      </summary>
      <div class="mira-accordion-body">
        <div style="display:flex;justify-content:flex-end;margin-bottom:10px;">
          <button type="button" class="btn btn-primary btn-sm" data-dash-goto-linker="1">${svgIcon("link")} Tautkan Luaran</button>
        </div>
        ${
          sortedHistoryProjects.length === 0
            ? `<div class="empty-state-box"><p>Belum ada riwayat Penelitian atau PkM tercatat di database LP2M untuk akun ini.</p></div>`
            : `<div class="table-wrap" style="max-height:340px;overflow-y:auto;">
                 <table class="mira-table">
                   <thead><tr><th>Tahun</th><th>Bidang</th><th>Judul Kegiatan</th><th>Skema</th><th>Peran</th><th>Status Luaran</th><th>Aksi</th></tr></thead>
                   <tbody>
                     ${sortedHistoryProjects
                       .slice(0, 40)
                       .map((it) => {
                         const outSt = resolveProjectOutputStatus(it, {
                           isWorkflow: false,
                           customLinks,
                           outputLinkRecords,
                         });
                         const badgeHtml =
                           outSt.status === "verified"
                             ? `<span class="badge badge-green">Luaran Tertaut (${outSt.count})</span>`
                             : outSt.status === "pending_verification"
                               ? `<span class="badge badge-blue">Menunggu Verifikasi Luaran</span>`
                               : `<span class="badge badge-red">Belum Ada Luaran</span>`;
                         return `<tr>
                           <td>${escHtml(it.implementation_year || it.proposal_year || "-")}</td>
                           <td><span class="badge ${it._domLabel === "Penelitian" ? "badge-blue" : "badge-gold"}">${escHtml(it._domLabel)}</span></td>
                           <td><b>${escHtml(it.title || "-")}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(it.source_id || "")}</div></td>
                           <td>${escHtml(it.scheme_name || "-")}</td>
                           <td>${escHtml(it.my_role === "leader" ? "Ketua" : "Anggota")}</td>
                           <td>${badgeHtml}</td>
                           <td>${outSt.status !== "verified" ? `<button type="button" class="btn btn-outline btn-sm" data-dash-goto-linker="1">${svgIcon("link")} Tautkan Luaran</button>` : `<span style="font-size:12px;color:var(--text-muted);">Terpenuhi</span>`}</td>
                         </tr>`;
                       })
                       .join("")}
                   </tbody>
                 </table>
               </div>`
        }
      </div>
    </details>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("file-text")} Gelombang Hibah Aktif (TA ${escHtml(gates.academic_year)})</h3>
          <p class="card-subtitle">Jadwal 7 tahapan siklus hibah, pagu anggaran terkelompok per skema, serta kuota pengusulan (maks. 1&times; Ketua &amp; 2&times; Anggota per bidang).</p>
        </div>
      </div>
      <div class="quota-summary-bar" id="dash-quota-strip">
        <span class="quota-summary-title">${svgIcon("shield")} Kuota Pengusulan Anda (Penelitian &amp; PkM Terpisah)</span>
        <div class="quota-summary-items">
          ${callQuotas
            .map(
              (item) => `
            <div class="quota-inline-item">
              <span><strong>${escHtml(item.domainLabel)}:</strong> <span class="quota-inline-counts">Ketua <strong>${item.mine.leader_used}/${item.mine.leader_max}</strong> &middot; Anggota <strong>${item.mine.member_used}/${item.mine.member_max}</strong></span></span>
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
            const gcLocked = !isAdmin && (!gates.submissionWindowOpen || domInExec || isLeaderArrearsBlocked);
            const statusText = domInExec ? "Siklus Berjalan" : isLeaderArrearsBlocked ? "Tunggakan Luaran" : gates.submissionWindowOpen ? "Buka" : "Ditutup";
            const statusBadgeCls = domInExec ? "badge-blue" : isLeaderArrearsBlocked ? "badge-red" : gates.submissionWindowOpen ? "badge-green" : "badge-slate";
            return `
          <div class="grant-call-panel">
            <div class="grant-call-head">
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <span class="badge ${gc.domain === "pkm" ? "badge-gold" : "badge-blue"}">${escHtml(gc.code)}</span>
                <span class="badge ${statusBadgeCls}">${escHtml(statusText)}</span>
              </div>
              <button type="button" class="btn btn-primary btn-sm" data-apply-gc="${gc.id}" ${gcLocked ? "disabled" : ""}>${svgIcon(gcLocked ? "lock" : "plus")} ${gcLocked ? (domInExec ? "Sedang Berjalan" : isLeaderArrearsBlocked ? "Terkunci (Tunggakan Luaran)" : "Penerimaan Ditutup") : "Ajukan Usulan"}</button>
            </div>
            <h4 class="grant-call-title">${escHtml(gc.title)}</h4>
            <div class="grant-call-specs">
              Pagu Maksimal: <b>${escHtml(formatIdr(gc.max_budget_idr))}</b> &middot;
              Min. Mahasiswa: <b>${escHtml(gc.min_students)}</b> &middot;
              Termin: <b>${escHtml(gc.termin_1_percent)}% / ${escHtml(gc.termin_2_percent)}%</b> &middot;
              ${Number(gc.requires_partner) === 1 ? "Wajib Mitra" : "Mitra Opsional"}
            </div>
            <div class="quota-call-inline ${!qMine.can_be_leader ? "is-full" : ""}">
              <span class="quota-inline-counts">Kuota Anda: <b>Ketua ${qMine.leader_used}/${qMine.leader_max}</b> &middot; <b>Anggota ${qMine.member_used}/${qMine.member_max}</b></span>
              ${!qMine.can_be_leader ? `<span class="badge badge-red">Kuota Ketua Penuh</span>` : `<span class="badge badge-slate">Maks. ${qMine.leader_max} Ketua &middot; ${qMine.member_max} Anggota</span>`}
            </div>
            <div class="table-wrap">
              <table class="mira-table">
                <tbody>
                  <tr><td>1. Usulan</td><td>${escHtml(gates.phaseDates?.submission?.rangeLabel || `${formatDateShort(gc.submission_open_at)} s.d. ${formatDateShort(gc.submission_close_at)}`)}</td></tr>
                  <tr><td>2. Desk Review, Review, &amp; Validasi</td><td>${escHtml(gates.phaseDates?.review?.rangeLabel || gates.phaseDates?.validation?.rangeLabel || formatDateShort(gc.review_due_on))}</td></tr>
                  <tr><td>3. Kontrak &amp; Transfer Termin 1 (70%)</td><td>${escHtml(gates.phaseDates?.contract_t1?.rangeLabel || formatDateShort(gc.contract_due_on))}</td></tr>
                  <tr><td>4. Laporan Kemajuan &amp; Monev</td><td>${escHtml(gates.phaseDates?.monev?.rangeLabel || formatDateShort(gc.monev_due_on))}</td></tr>
                  <tr><td>5. Laporan Akhir &amp; Semhas</td><td>${escHtml(gates.phaseDates?.semhas?.rangeLabel || formatDateShort(gc.semhas_due_on))}</td></tr>
                  <tr><td>6. Luaran</td><td>${escHtml(gates.phaseDates?.final_report_t2?.rangeLabel || formatDateShort(gc.output_due_on))}</td></tr>
                  <tr><td>7. Pencairan Termin II (30%)</td><td>${escHtml(gates.phaseDates?.final_report_t2?.rangeLabel || formatDateShort(gc.final_report_due_on))}</td></tr>
                </tbody>
              </table>
            </div>
          </div>`;
          })
          .join("")}
      </div>
    </div>

    <details class="card mira-accordion" id="dash-templates-accordion">
      <summary class="mira-accordion-summary">
        <div>
          <h3 class="card-title">${svgIcon("folder")} Template Resmi Dokumen Hibah (.docx &mdash; ${escHtml(totalTemplateCount)} Berkas)</h3>
          <p class="card-subtitle">Terpisah rapi: Penelitian (${researchTemplates.length} dokumen), PkM (${pkmTemplates.length} dokumen), dan Contoh Ethical Clearance (${ethicalTemplates.length} dokumen).</p>
        </div>
        <span class="mira-accordion-chevron badge badge-blue">${escHtml(totalTemplateCount)} Berkas</span>
      </summary>
      <div class="mira-accordion-body">
        <div class="grid-2" style="margin-bottom:${ethicalTemplates.length > 0 ? "14px" : "0"};">
          <section class="template-domain-panel research" aria-label="Template Hibah Penelitian">
            <div class="template-domain-header">
              <h4>Template Hibah Penelitian (${researchTemplates.length} Dokumen)</h4>
              <span class="badge badge-blue">Penelitian</span>
            </div>
            ${renderTemplateDomainTable(researchTemplates)}
          </section>

          <section class="template-domain-panel pkm" aria-label="Template Hibah Pengabdian kepada Masyarakat">
            <div class="template-domain-header">
              <h4>Template Hibah PkM (${pkmTemplates.length} Dokumen)</h4>
              <span class="badge badge-gold">PkM</span>
            </div>
            ${renderTemplateDomainTable(pkmTemplates)}
          </section>
        </div>
        ${
          ethicalTemplates.length > 0
            ? `<section class="template-domain-panel ethical" aria-label="Contoh Template Ethical Clearance">
                 <div class="template-domain-header">
                   <h4>Contoh Template Ethical Clearance (${ethicalTemplates.length} Dokumen &mdash; Draf Awal)</h4>
                   <span class="badge badge-slate">Ethical Clearance</span>
                 </div>
                 ${renderTemplateDomainTable(ethicalTemplates)}
               </section>`
            : ""
        }
      </div>
    </details>
  `;

  const imgEl = container.querySelector("#dash-avatar-img");
  if (imgEl) {
    imgEl.addEventListener("error", () => {
      if (imgEl.src !== fallbackUri) imgEl.src = fallbackUri;
    });
  }

  container.querySelector("#btn-dash-next-action")?.addEventListener("click", (e) => {
    const targetMenu = e.currentTarget.getAttribute("data-next-menu");
    const targetSubId = e.currentTarget.getAttribute("data-next-sub");
    if (targetSubId && targetMenu === "execution") {
      appState.selectedExecKey = `wf:${targetSubId}`;
    } else if (targetSubId && targetMenu === "proposal") {
      appState.selectedRaporSubId = targetSubId;
    }
    if (targetMenu) onNavigateFn(targetMenu);
  });

  bindCoLecturerInvitationHandlers(
    container,
    {
      catalog,
      lecturer,
      onToast: onToastFn,
      onNavigate: onNavigateFn,
      onNotificationsChanged: overrideCtx?.onNotificationsChanged || refreshTopbarNotifications,
    },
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
      appState.scrollToRapor = true;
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

  container.querySelectorAll("[data-dash-goto-linker], [data-goto-menu='linker']").forEach((btn) => {
    btn.addEventListener("click", () => {
      onNavigateFn("linker");
    });
  });

  container.querySelectorAll("[data-apply-gc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const latestLock = getSubmissionLockInfo(catalog, lecturer, isAdmin);
      if (latestLock.locked || latestLock.leaderOutputBlocked) {
        onToastFn(
          latestLock.leaderOutputBlocked
            ? "Anda sementara tidak dapat mengajukan usulan baru sebagai Ketua hingga luaran penelitian sebelumnya dipenuhi."
            : latestLock.reasonText || "Penerimaan usulan baru sedang terkunci.",
          true
        );
        return;
      }
      const gcId = Number(btn.getAttribute("data-apply-gc"));
      const gc = (catalog.grant_calls || []).find((g) => Number(g.id) === gcId);
      appState.selectedGrantCallId = gcId;
      appState.proposalDraft = createEmptyProposalDraft(gc, lecturer.profile, catalog);
      onNavigateFn("proposal");
    });
  });

  for (const tl of liveTimelines) {
    bindTimelineWidgetHandlers(container, {
      idPrefix: tl.idPrefix,
      onSelectStage: (idx) => {
        if (!appState.dashTimeline.selectedIdxByKey) appState.dashTimeline.selectedIdxByKey = {};
        if (!appState.dashTimeline.selectedIdxByDomain) appState.dashTimeline.selectedIdxByDomain = {};
        appState.dashTimeline.selectedIdxByKey[tl.tlKey] = idx;
        appState.dashTimeline.selectedIdxByDomain[tl.domKey] = idx;
        renderDashboardPage(container, overrideCtx);
      },
    });
  }
  bindPdfOpenHandlers(container);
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
          const scoreVal = Number(rv.bima_score ?? rv.bima_score_700 ?? Math.round(Number(rv.weighted_score_7 || 0) * 100));
          const score7 = (scoreVal / 100).toFixed(2).replace(".", ",");
          return `<div style="padding:6px 0;border-top:1px solid var(--border-subtle);font-size:12.5px;">
            <b>${stageLabel} ${idx + 1}</b> &bull; Skor Tertimbang: <b>${escHtml(scoreVal)} / 700 (${escHtml(score7)} / 7,00)</b>
            ${rv.overall_comment ? `<div style="color:var(--text-secondary);margin-top:2px;">${escHtml(rv.overall_comment)}</div>` : ""}
          </div>`;
        })
        .join("")}
    </div>
  `;
}

function buildMergedDisbursementHistory(lecturer, catalog) {
  const archivedRows = [];
  const archives = loadCycleArchives(catalog);
  for (const batch of archives) {
    const subs = Array.isArray(batch?.submissions) ? batch.submissions : [];
    for (const sub of subs) {
      if (!sub || typeof sub !== "object") continue;
      const isLeader = isLecturerLeaderOfSubmission(sub, lecturer);
      const isMember = (sub.co_lecturers || []).some(
        (m) =>
          isLecturerMemberOfSubmission(m, lecturer) &&
          String(m.approval_status || "approved").toLowerCase() === "approved"
      );
      if (!isLeader && !isMember) continue;
      const periodTag = batch.academic_year || sub.academic_year || "-";
      const approvedBudget = Number(sub.approved_budget_idr || 0);
      const t1Amt = Number(sub.t1_amount_idr || Math.round(approvedBudget * 0.7));
      const t2Amt = Number(sub.t2_amount_idr || Math.max(0, approvedBudget - t1Amt));
      if (String(sub.t1_status || "").toLowerCase() === "disbursed") {
        archivedRows.push({
          project_title: sub.title || "-",
          project_source_id: `${sub.submission_id || "-"} · Arsip TA ${periodTag}`,
          stage_label: "Termin I (70%)",
          amount: t1Amt,
          disbursed_on: sub.t1_transfer_date || "-",
          status: "Sudah Dicairkan",
        });
      }
      if (String(sub.t2_status || "").toLowerCase() === "disbursed") {
        archivedRows.push({
          project_title: sub.title || "-",
          project_source_id: `${sub.submission_id || "-"} · Arsip TA ${periodTag}`,
          stage_label: "Termin II (30%)",
          amount: t2Amt,
          disbursed_on: sub.t2_transfer_date || "-",
          status: "Sudah Dicairkan",
        });
      }
    }
  }
  return [...archivedRows, ...(lecturer?.disbursements || [])];
}

export function renderExecutionPage(container, overrideCtx = null) {
  const catalog = overrideCtx?.catalog || appState.catalog;
  const lecturer = overrideCtx?.lecturer || appState.lecturer;
  const onToastFn = overrideCtx?.onToast || showToast;
  const onNavigateFn = overrideCtx?.onNavigate || navigateToMenu;
  const confirmFn = overrideCtx?.openConfirmModal || openConfirmModal;

  const userHash = lecturer.profile.user_hash;
  const savedExec = loadExecutionReports(userHash);
  const customLinks = loadCustomOutputLinks(userHash);
  const outputLinkRecords = loadOutputLinkSubmissions(catalog);
  const schedule = loadCycleSchedule(catalog);
  const gates = resolveActiveScheduleGates(schedule);
  const cycleActive = Boolean(gates.cycleActive);

  const allSubs = loadWorkflowSubmissions(catalog);
  const fundedWorkflowProjects = allSubs
    .filter((s) => {
      const wf = String(s.workflow_state || "").toLowerCase();
      if (!EXECUTION_ACTIVE_STATES.has(wf)) return false;
      const isLeader = isLecturerLeaderOfSubmission(s, lecturer);
      const isMember = (s.co_lecturers || []).some(
        (m) =>
          isLecturerMemberOfSubmission(m, lecturer) &&
          String(m.approval_status || "approved").toLowerCase() === "approved"
      );
      return isLeader || isMember;
    })
    .map((s) => ({
      ...s,
      _isWorkflow: true,
      _key: `wf:${s.submission_id}`,
      _dom: String(s.domain || "").toLowerCase() === "pkm" ? "PkM" : "Penelitian",
      _year: s.implementation_year || s.proposal_year || 2026,
    }));

  // Bug #5 fix: never auto-select historical DB projects as editable cycle stages when no cycle is running
  const allProjects = cycleActive ? fundedWorkflowProjects : [];
  const disbursements = buildMergedDisbursementHistory(lecturer, catalog);
  const selectedKey = appState.selectedExecKey && allProjects.some((p) => p._key === appState.selectedExecKey)
    ? appState.selectedExecKey
    : allProjects[0]?._key || "";
  const currentProj = allProjects.find((p) => p._key === selectedKey) || null;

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

  const t1Amt = Number(currentProj?.t1_amount_idr || Math.round(Number(currentProj?.approved_budget_idr || 0) * 0.7));
  const t2Amt = Number(currentProj?.t2_amount_idr || Math.max(0, Number(currentProj?.approved_budget_idr || 0) - t1Amt));
  const t1Proof = safeHref(currentProj?.t1_proof_url);
  const t2Proof = safeHref(currentProj?.t2_proof_url);
  const t1Disbursed = String(currentProj?.t1_status || "").toLowerCase() === "disbursed";
  const t2Disbursed = String(currentProj?.t2_status || "").toLowerCase() === "disbursed";

  const isMemberReadOnly = Boolean(
    currentProj &&
      (currentProj._isWorkflow
        ? !isLecturerLeaderOfSubmission(currentProj, lecturer) &&
          (currentProj.co_lecturers || []).some((m) => isLecturerMemberOfSubmission(m, lecturer))
        : String(currentProj.my_role || "").toLowerCase() === "member")
  );

  const contractedOrT1States = new Set([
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
  const postT1States = new Set(["monev", "semhas", "final_report", "output_verified", "disbursed_t2", "closed"]);
  const postMonevStates = new Set(["semhas", "final_report", "output_verified", "disbursed_t2", "closed"]);

  const logbookSavedHref = safeHref(entry.logbook_url);
  const progressSavedHref = safeHref(entry.progress_url);
  const monevSavedHref = safeHref(entry.monev_url);
  const finalSavedHref = safeHref(entry.final_url);
  const spjSavedHref = safeHref(entry.spj_url);
  const semhasSavedHref = safeHref(entry.semhas_url);

  const stageUnlocks =
    currentProj?.stage_unlocks && typeof currentProj.stage_unlocks === "object" ? currentProj.stage_unlocks : {};
  const stage3UnlockInfo = stageUnlocks["3"]?.unlocked ? stageUnlocks["3"] : null;
  const stage4UnlockInfo = stageUnlocks["4"]?.unlocked ? stageUnlocks["4"] : null;
  const stage5UnlockInfo = stageUnlocks["5"]?.unlocked ? stageUnlocks["5"] : null;

  const logbookLocked = Boolean(logbookSavedHref) && !Boolean(stage3UnlockInfo);
  const progressLocked = Boolean(progressSavedHref) && !Boolean(stage4UnlockInfo);
  const finalLocked = Boolean(finalSavedHref) && !Boolean(stage5UnlockInfo);

  const monevReviewsCount = (currentProj?.reviews || []).filter(
    (r) => String(r?.stage || "").toLowerCase() === "monev"
  ).length;
  const monevDone = monevReviewsCount >= 1;

  const semhasReviewsCount = (currentProj?.reviews || []).filter(
    (r) => String(r?.stage || "").toLowerCase() === "semhas"
  ).length;
  const semhasDone = semhasReviewsCount >= 1;

  const outputVerified = execWfState === "output_verified" || execWfState === "disbursed_t2" || execWfState === "closed";

  const stage3Unlocked = Boolean(
    !currentProj?._isWorkflow || t1Disbursed || contractedOrT1States.has(execWfState) || logbookLocked
  );
  const stage4Unlocked = Boolean(
    stage3Unlocked && (logbookLocked || postT1States.has(execWfState) || progressLocked)
  );
  const stage5Unlocked = Boolean(
    stage4Unlocked && ((progressLocked && monevDone) || postMonevStates.has(execWfState) || finalLocked)
  );
  const stage6Unlocked = Boolean(
    stage5Unlocked && ((finalLocked && semhasDone) || outputVerified)
  );
  const stage7Unlocked = Boolean(outputVerified || t2Disbursed);

  const linkedOutputsForProj = currentProj
    ? collectMatchingLinksForProject(currentProj, {
        isWorkflow: Boolean(currentProj._isWorkflow),
        customLinks,
        outputLinkRecords,
      })
    : [];
  const execCatalogItems = [
    ...(lecturer.publications || []).map((pub) => ({
      ...pub,
      _catKey: `pub:${pub.id || pub.title}`,
      _catLabel: `[Publikasi ${pub.year || "-"}] ${pub.title || "-"} (${pub.journal_name || pub.output_type || "-"})`,
      _outputType: pub.output_type || "Artikel Jurnal",
      _venue: pub.journal_name || "",
      _status: pub.status || "Published",
    })),
    ...(lecturer.hki_list || []).map((hk) => ({
      ...hk,
      _catKey: `hki:${hk.id || hk.title}`,
      _catLabel: `[HKI ${hk.year || "-"}] ${hk.title || "-"} (${hk.hki_type || "HKI"})`,
      _outputType: hk.hki_type || "HKI / Paten",
      _venue: hk.registration_number || "DJKI",
      _status: hk.status || "Granted",
    })),
  ];
  const inlineOutputMode = appState.execOutputMode === "manual" ? "manual" : "catalog";

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${svgIcon("clipboard")} Pelaksanaan, Monev, Semhas &amp; Laporan Termin</h2>
          <p class="card-subtitle">Pengelolaan hibah didanai mengikuti Siklus 7 Tahap resmi LP2M TA ${escHtml(gates.academic_year)} (Tahap 3 s.d. Tahap 7).</p>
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
        title: currentProj ? `Posisi Proyek (7 Tahap): ${currentProj.title}` : "Posisi Siklus 7-Tahap Pelaksanaan & Penutupan",
        subtitle: "Tersinkronisasi langsung dengan progres berkas pelaksanaan, hasil Monev/Semhas, luaran, dan pencairan Termin.",
        compact: true,
      })}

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

        ${
          isMemberReadOnly
            ? `<div class="alert alert-info" id="exec-member-readonly-banner" role="status" style="margin-bottom:14px;">
                 <b>Mode Pantau Anggota Tim (Lihat Saja):</b> Anda tercatat sebagai Anggota Tim pada kegiatan ini. Formulir unggahan dan tombol simpan dinonaktifkan; hanya Ketua Pengusul yang berwenang menyimpan pembaruan pelaksanaan.
               </div>`
            : ""
        }

        <div class="exec-stages-stack">
          <!-- Tahap 3: Kontrak & Transfer Termin 1 (70%) -->
          <section class="exec-stage-card ${stage3Unlocked ? "" : "is-locked"}" id="exec-stage-card-3">
            <div class="exec-stage-head">
              <div>
                <span class="badge ${stage3Unlocked ? "badge-green" : "badge-slate"}">${svgIcon(stage3Unlocked ? "check-circle" : "lock")} Tahap 3</span>
                <strong>Kontrak, Transfer Termin 1 (70%) &amp; Logbook</strong>
              </div>
              <span style="font-size:12px;color:var(--text-muted);">${escHtml(gates.phaseDates?.contract_t1?.rangeLabel || "")}</span>
            </div>
            ${
              stage3Unlocked
                ? `<div class="mira-meta-grid" style="margin-top:10px;">
                     <div class="mira-meta-cell"><div class="mira-meta-label">No. SK / Surat Tugas</div><div class="mira-meta-val">SK: ${escHtml(currentProj.sk_number || "-")}<br/>ST: ${escHtml(currentProj.st_number || "-")}</div></div>
                     <div class="mira-meta-cell"><div class="mira-meta-label">No. Kontrak</div><div class="mira-meta-val">${escHtml(currentProj.contract_number || "-")}</div></div>
                     <div class="mira-meta-cell"><div class="mira-meta-label">Nominal Termin 1 (70%)</div><div class="mira-meta-val">${escHtml(formatIdr(t1Amt))}</div></div>
                     <div class="mira-meta-cell"><div class="mira-meta-label">Status &amp; Bukti T1</div><div class="mira-meta-val"><span class="badge ${t1Disbursed ? "badge-green" : "badge-gold"}">${t1Disbursed ? "Sudah Dicairkan" : "Menunggu Pencairan"}</span>${t1Proof ? ` <a href="${escHtml(t1Proof)}" target="_blank" rel="noopener noreferrer">[Bukti Transfer]</a>` : ""}</div></div>
                   </div>
                   ${
                     currentProj._isWorkflow
                       ? `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;" class="no-print">
                            <button type="button" class="btn btn-outline btn-sm" id="btn-exec-dl-sk">${svgIcon("download")} Unduh / Cetak SK</button>
                            <button type="button" class="btn btn-outline btn-sm" id="btn-exec-dl-st">${svgIcon("download")} Unduh / Cetak Surat Tugas (ST)</button>
                            <button type="button" class="btn btn-outline btn-sm" id="btn-exec-dl-contract">${svgIcon("download")} Unduh / Cetak Kontrak</button>
                          </div>`
                       : ""
                   }
                   ${
                     isMemberReadOnly
                       ? `<div style="margin-top:10px;font-size:12.5px;">Logbook Pelaksanaan: ${logbookSavedHref ? `<a href="${escHtml(logbookSavedHref)}" target="_blank" rel="noopener noreferrer">Buka Logbook</a>` : "Belum diunggah oleh Ketua Pengusul."}</div>`
                       : `${
                            stage3UnlockInfo
                              ? `<div class="alert alert-warn" data-exec-unlocked-banner="3" style="margin-top:10px;margin-bottom:8px;">
                                   <b>Tahap 3 Dibuka Kembali oleh Admin LP2M:</b> ${escHtml(stage3UnlockInfo.reason || "Silakan perbarui tautan Logbook lalu simpan ulang.")}
                                 </div>`
                              : ""
                          }<div class="form-group" style="margin-top:10px;margin-bottom:8px;">
                            <label class="form-label" for="exec-logbook-url">Tautan Logbook Pelaksanaan (Google Drive https://) *</label>
                            <div class="mira-url-input-row">
                              <input type="url" class="form-control" id="exec-logbook-url" value="${escHtml(entry.logbook_url)}" placeholder="https://drive.google.com/..." ${logbookLocked ? "disabled readonly" : ""} />
                              <button type="button" class="btn btn-outline btn-sm no-print" data-test-url-btn="exec-logbook-url">${svgIcon("external-link")} Uji Tautan</button>
                            </div>
                          </div>
                          ${
                            logbookLocked
                              ? `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                                   <span class="badge badge-green" data-exec-locked-badge="3">${svgIcon("lock")} Tersimpan &amp; Terkunci</span>
                                   <a href="${escHtml(logbookSavedHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Buka Logbook</a>
                                 </div>`
                              : `<button type="button" class="btn btn-primary btn-sm no-print" data-save-exec-stage="3">${svgIcon("save")} Simpan Kontrak &amp; Logbook</button>`
                          }`
                   }`
                : `<div class="alert alert-warn" style="margin-top:10px;margin-bottom:0;">${svgIcon("lock")} <b>Terkunci:</b> Tahap ini dibuka setelah penetapan SK/Kontrak &amp; aktifnya pencairan Termin 1 (${escHtml(gates.phaseDates?.contract_t1?.rangeLabel || "13 – 20 Nov 2026")}).</div>`
            }
          </section>

          <!-- Tahap 4: Laporan Kemajuan & Monev -->
          <section class="exec-stage-card ${stage4Unlocked ? "" : "is-locked"}" id="exec-stage-card-4">
            <div class="exec-stage-head">
              <div>
                <span class="badge ${stage4Unlocked ? "badge-blue" : "badge-slate"}">${svgIcon(stage4Unlocked ? "check-circle" : "lock")} Tahap 4</span>
                <strong>Laporan Kemajuan &amp; Monev</strong>
              </div>
              <span style="font-size:12px;color:var(--text-muted);">Jadwal: ${escHtml(gates.phaseDates?.monev?.rangeLabel || "1 – 15 Feb 2027")}</span>
            </div>
            ${
              stage4Unlocked
                ? `${
                    isMemberReadOnly
                      ? `<div style="margin-top:10px;font-size:12.5px;display:flex;gap:12px;flex-wrap:wrap;">
                           <span>Laporan Kemajuan: ${progressSavedHref ? `<a href="${escHtml(progressSavedHref)}" target="_blank" rel="noopener noreferrer">Buka Laporan Kemajuan</a>` : "Belum diunggah."}</span>
                           ${monevSavedHref ? `<span>Materi Monev: <a href="${escHtml(monevSavedHref)}" target="_blank" rel="noopener noreferrer">Buka Materi Monev</a></span>` : ""}
                         </div>`
                      : `${
                           stage4UnlockInfo
                             ? `<div class="alert alert-warn" data-exec-unlocked-banner="4" style="margin-top:10px;margin-bottom:8px;">
                                  <b>Tahap 4 Dibuka Kembali oleh Admin LP2M:</b> ${escHtml(stage4UnlockInfo.reason || "Silakan perbarui dokumen Laporan Kemajuan/Monev lalu simpan ulang.")}
                                </div>`
                             : ""
                         }<div class="grid-2" style="margin-top:10px;">
                           <div class="form-group">
                             <label class="form-label" for="exec-progress-url">Tautan Laporan Kemajuan — Dokumen Monev Utama (PDF https://) *</label>
                             <div class="mira-url-input-row">
                               <input type="url" class="form-control" id="exec-progress-url" value="${escHtml(entry.progress_url)}" placeholder="https://drive.google.com/..." ${progressLocked ? "disabled readonly" : ""} />
                               <button type="button" class="btn btn-outline btn-sm no-print" data-test-url-btn="exec-progress-url">${svgIcon("external-link")} Uji</button>
                             </div>
                           </div>
                           <div class="form-group">
                             <label class="form-label" for="exec-monev-url">Tautan Materi Paparan Monev (Opsional https://)</label>
                             <div class="mira-url-input-row">
                               <input type="url" class="form-control" id="exec-monev-url" value="${escHtml(entry.monev_url)}" placeholder="https://drive.google.com/..." ${progressLocked ? "disabled readonly" : ""} />
                               <button type="button" class="btn btn-outline btn-sm no-print" data-test-url-btn="exec-monev-url">${svgIcon("external-link")} Uji</button>
                             </div>
                           </div>
                         </div>
                         ${
                           progressLocked
                             ? `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                                  <span class="badge badge-green" data-exec-locked-badge="4">${svgIcon("lock")} Tersimpan &amp; Terkunci</span>
                                  <a href="${escHtml(progressSavedHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Buka Laporan Kemajuan</a>
                                  ${monevSavedHref ? `<a href="${escHtml(monevSavedHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Buka Materi Monev</a>` : ""}
                                </div>`
                             : `<button type="button" class="btn btn-primary btn-sm no-print" data-save-exec-stage="4">${svgIcon("save")} Simpan Laporan Kemajuan &amp; Monev</button>`
                         }`
                  }
                   ${renderAnonymizedStageReviewsHtml(currentProj.reviews || [], "monev")}`
                : `<div class="alert alert-info" style="margin-top:10px;margin-bottom:0;">${svgIcon("lock")} <b>Terkunci:</b> Simpan tautan Logbook Pelaksanaan pada Tahap 3 terlebih dahulu untuk membuka Laporan Kemajuan &amp; Monev.</div>`
            }
          </section>

          <!-- Tahap 5: Laporan Akhir & Semhas -->
          <section class="exec-stage-card ${stage5Unlocked ? "" : "is-locked"}" id="exec-stage-card-5">
            <div class="exec-stage-head">
              <div>
                <span class="badge ${stage5Unlocked ? "badge-blue" : "badge-slate"}">${svgIcon(stage5Unlocked ? "check-circle" : "lock")} Tahap 5</span>
                <strong>Laporan Akhir &amp; Seminar Hasil (Semhas)</strong>
              </div>
              <span style="font-size:12px;color:var(--text-muted);">Jadwal: ${escHtml(gates.phaseDates?.semhas?.rangeLabel || "15 Apr – 15 Mei 2027")}</span>
            </div>
            ${
              stage5Unlocked
                ? `${
                    isMemberReadOnly
                      ? `<div style="margin-top:10px;font-size:12.5px;display:flex;gap:12px;flex-wrap:wrap;">
                           <span>Laporan Akhir: ${finalSavedHref ? `<a href="${escHtml(finalSavedHref)}" target="_blank" rel="noopener noreferrer">Buka Laporan Akhir</a>` : "Belum diunggah."}</span>
                           ${spjSavedHref ? `<span>SPJ 100%: <a href="${escHtml(spjSavedHref)}" target="_blank" rel="noopener noreferrer">Buka SPJ</a></span>` : ""}
                           ${semhasSavedHref ? `<span>Materi Semhas: <a href="${escHtml(semhasSavedHref)}" target="_blank" rel="noopener noreferrer">Buka Materi Semhas</a></span>` : ""}
                         </div>`
                      : `${
                           stage5UnlockInfo
                             ? `<div class="alert alert-warn" data-exec-unlocked-banner="5" style="margin-top:10px;margin-bottom:8px;">
                                  <b>Tahap 5 Dibuka Kembali oleh Admin LP2M:</b> ${escHtml(stage5UnlockInfo.reason || "Silakan perbarui dokumen Laporan Akhir/SPJ/Semhas lalu simpan ulang.")}
                                </div>`
                             : ""
                         }<div class="grid-3" style="margin-top:10px;">
                           <div class="form-group">
                             <label class="form-label" for="exec-final-url">Tautan Laporan Akhir — Dokumen Semhas Utama (PDF https://) *</label>
                             <div class="mira-url-input-row">
                               <input type="url" class="form-control" id="exec-final-url" value="${escHtml(entry.final_url)}" placeholder="https://drive.google.com/..." ${finalLocked ? "disabled readonly" : ""} />
                               <button type="button" class="btn btn-outline btn-sm no-print" data-test-url-btn="exec-final-url">${svgIcon("external-link")} Uji</button>
                             </div>
                           </div>
                           <div class="form-group">
                             <label class="form-label" for="exec-spj-url">Tautan SPJ Keuangan 100% (https://)</label>
                             <div class="mira-url-input-row">
                               <input type="url" class="form-control" id="exec-spj-url" value="${escHtml(entry.spj_url)}" placeholder="https://drive.google.com/..." ${finalLocked ? "disabled readonly" : ""} />
                               <button type="button" class="btn btn-outline btn-sm no-print" data-test-url-btn="exec-spj-url">${svgIcon("external-link")} Uji</button>
                             </div>
                           </div>
                           <div class="form-group">
                             <label class="form-label" for="exec-semhas-url">Tautan Materi Paparan Semhas (Opsional https://)</label>
                             <div class="mira-url-input-row">
                               <input type="url" class="form-control" id="exec-semhas-url" value="${escHtml(entry.semhas_url)}" placeholder="https://drive.google.com/..." ${finalLocked ? "disabled readonly" : ""} />
                               <button type="button" class="btn btn-outline btn-sm no-print" data-test-url-btn="exec-semhas-url">${svgIcon("external-link")} Uji</button>
                             </div>
                           </div>
                         </div>
                         ${
                           finalLocked
                             ? `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                                  <span class="badge badge-green" data-exec-locked-badge="5">${svgIcon("lock")} Tersimpan &amp; Terkunci</span>
                                  <a href="${escHtml(finalSavedHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Buka Laporan Akhir</a>
                                  ${spjSavedHref ? `<a href="${escHtml(spjSavedHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Buka SPJ</a>` : ""}
                                  ${semhasSavedHref ? `<a href="${escHtml(semhasSavedHref)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Buka Materi Semhas</a>` : ""}
                                </div>`
                             : `<button type="button" class="btn btn-primary btn-sm no-print" data-save-exec-stage="5">${svgIcon("save")} Simpan Laporan Akhir &amp; Semhas</button>`
                         }`
                  }
                   ${renderAnonymizedStageReviewsHtml(currentProj.reviews || [], "semhas")}`
                : `<div class="alert alert-info" style="margin-top:10px;margin-bottom:0;">${svgIcon("lock")} <b>Terkunci:</b> Tahap Laporan Akhir &amp; Semhas dibuka setelah Laporan Kemajuan diunggah dan dinilai oleh Reviewer Monev.</div>`
            }
          </section>

          <!-- Tahap 6: Luaran -->
          <section class="exec-stage-card ${stage6Unlocked ? "" : "is-locked"}" id="exec-stage-card-6">
            <div class="exec-stage-head">
              <div>
                <span class="badge ${outputVerified || linkedOutputsForProj.length > 0 ? "badge-green" : stage6Unlocked ? "badge-gold" : "badge-slate"}">${svgIcon(outputVerified ? "check-circle" : stage6Unlocked ? "link" : "lock")} Tahap 6</span>
                <strong>Luaran Wajib Hibah</strong>
              </div>
              <span style="font-size:12px;color:var(--text-muted);">${escHtml(currentProj.scheme_target_output || currentProj.target_output_type || "Sesuai skema")}</span>
            </div>
            ${
              stage6Unlocked
                ? `<div class="mira-meta-grid" style="margin-top:10px;margin-bottom:10px;">
                     <div class="mira-meta-cell">
                       <div class="mira-meta-label">Status Luaran &amp; Verifikasi LP2M</div>
                       <div class="mira-meta-val">
                         ${
                           outputVerified
                             ? `<span class="badge badge-green">Terverifikasi LP2M</span>`
                             : linkedOutputsForProj.length > 0
                               ? `<span class="badge badge-green">Tertaut (${linkedOutputsForProj.length} luaran)</span>`
                               : `<span class="badge badge-gold">Menunggu Penautan / Verifikasi Luaran</span>`
                         }
                       </div>
                     </div>
                     <div class="mira-meta-cell">
                       <div class="mira-meta-label">Target Luaran Skema</div>
                       <div class="mira-meta-val">${escHtml(currentProj.scheme_target_output || currentProj.target_output_type || "-")}</div>
                     </div>
                     <div class="mira-meta-cell">
                       <div class="mira-meta-label">Tautan Lanjutan</div>
                       <div class="mira-meta-val">${isMemberReadOnly ? `<span style="font-size:12px;color:var(--text-muted);">Dikelola Ketua Pengusul (Read-Only)</span>` : `<button type="button" class="btn btn-outline btn-sm no-print" id="btn-exec-goto-linker">${svgIcon("link")} Buka Tab Tautan Luaran</button>`}</div>
                     </div>
                   </div>

                   <div id="exec-linked-outputs-list" style="margin-top:10px;">
                     <div style="font-size:12.5px;font-weight:700;color:var(--bima-navy);margin-bottom:6px;">
                       Daftar Luaran / Publikasi Tertaut (${linkedOutputsForProj.length})
                     </div>
                     ${
                       linkedOutputsForProj.length === 0
                         ? `<div class="alert alert-info" style="margin-bottom:10px;font-size:12.5px;">Belum ada luaran tertaut untuk kegiatan ini. Tautkan dari daftar publikasi Anda atau isi formulir luaran manual di bawah ini.</div>`
                         : `<div class="table-wrap" style="margin-bottom:10px;">
                              <table class="mira-table">
                                <thead><tr><th>Judul Luaran</th><th>Jenis &amp; Venue</th><th>Tahun</th><th>DOI / Tautan</th><th>Verifikasi Admin</th></tr></thead>
                                <tbody>
                                  ${linkedOutputsForProj
                                    .map((lo) => {
                                      const loTitle = lo.output_title || lo.title || "-";
                                      const loType = lo.output_type || lo.type || "-";
                                      const loVenue = lo.venue || lo.journal_name || lo.issn_isbn || lo.issn_isbn_hki || "";
                                      const loYear = lo.year || lo.publication_year || "-";
                                      const loStatus = lo.pub_status || lo.status || "Tertaut";
                                      const rawUrl = lo.article_url || lo.url || (lo.doi ? `https://doi.org/${String(lo.doi).replace(/^https?:\/\/doi\.org\//i, "")}` : "");
                                      const safeLink = safeHref(rawUrl);
                                      const verStatus = String(lo.verification_status || lo.lp2m_status || "").toLowerCase();
                                      const verBadge =
                                        verStatus === "verified" || outputVerified
                                          ? `<span class="badge badge-green">Terverifikasi LP2M</span>`
                                          : verStatus === "rejected"
                                            ? `<span class="badge badge-red">Ditolak</span>`
                                            : `<span class="badge badge-gold">Menunggu Verifikasi</span>`;
                                      return `<tr>
                                        <td><b>${escHtml(loTitle)}</b><div style="font-size:11.5px;color:var(--text-muted);">${escHtml(loStatus)}</div></td>
                                        <td>${escHtml(loType)}${loVenue ? `<div style="font-size:11.5px;color:var(--text-muted);">${escHtml(loVenue)}</div>` : ""}</td>
                                        <td>${escHtml(loYear)}</td>
                                        <td>${safeLink ? `<a href="${escHtml(safeLink)}" target="_blank" rel="noopener noreferrer">${escHtml(lo.doi || "Buka Tautan")}</a>` : lo.doi ? escHtml(lo.doi) : "-"}</td>
                                        <td>${verBadge}</td>
                                      </tr>`;
                                    })
                                    .join("")}
                                </tbody>
                              </table>
                            </div>`
                     }
                   </div>

                   ${
                     !isMemberReadOnly
                       ? `<div class="exec-inline-output-box no-print" id="exec-inline-output-form" style="margin-top:10px;padding:12px;border:1px solid var(--border-subtle);border-radius:var(--radius-md);background:var(--bg-muted);">
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
                              <strong style="font-size:13px;color:var(--bima-navy);">Tambahkan / Tautkan Luaran Wajib Langsung</strong>
                              <div style="display:flex;gap:6px;">
                                <button type="button" class="btn btn-sm ${inlineOutputMode === "catalog" ? "btn-primary" : "btn-outline"}" data-exec-out-mode="catalog">Pilih dari Profil/Katalog (${execCatalogItems.length})</button>
                                <button type="button" class="btn btn-sm ${inlineOutputMode === "manual" ? "btn-primary" : "btn-outline"}" data-exec-out-mode="manual">Input Luaran Manual + Cek LYRA</button>
                              </div>
                            </div>
                            ${
                              inlineOutputMode === "catalog"
                                ? `${
                                    execCatalogItems.length === 0
                                      ? `<div style="font-size:12.5px;color:var(--text-muted);">Belum ada publikasi/HKI tersinkron di profil Anda. Gunakan mode <b>Input Luaran Manual + Cek LYRA</b> di sebelah kanan.</div>`
                                      : `<div class="grid-2" style="align-items:end;">
                                           <div class="form-group" style="margin-bottom:0;">
                                             <label class="form-label" for="exec-inline-pub-select">Pilih Publikasi / HKI Milik Dosen</label>
                                             <select class="form-select" id="exec-inline-pub-select">
                                               ${execCatalogItems
                                                 .map((it) => `<option value="${escHtml(it._catKey)}">${escHtml(it._catLabel)}</option>`)
                                                 .join("")}
                                             </select>
                                           </div>
                                           <div>
                                             <button type="button" class="btn btn-primary btn-sm" id="btn-exec-inline-link-pub">${svgIcon("link")} Tautkan Luaran Terpilih</button>
                                           </div>
                                         </div>`
                                  }`
                                : `<div class="grid-2">
                                     <div class="form-group">
                                       <label class="form-label" for="exec-inline-out-title">Judul Luaran *</label>
                                       <input type="text" class="form-control" id="exec-inline-out-title" placeholder="Judul artikel / prosiding / buku / HKI" />
                                     </div>
                                     <div class="form-group">
                                       <label class="form-label" for="exec-inline-out-venue">Nama Jurnal / Penerbit / Penyelenggara *</label>
                                       <input type="text" class="form-control" id="exec-inline-out-venue" placeholder="Contoh: Jurnal Teknologi Informasi / IEEE" />
                                     </div>
                                   </div>
                                   <div class="grid-3">
                                     <div class="form-group">
                                       <label class="form-label" for="exec-inline-out-type">Jenis Luaran</label>
                                       <select class="form-select" id="exec-inline-out-type">
                                         ${MANUAL_OUTPUT_TYPES.map((t) => `<option value="${escHtml(t)}">${escHtml(t)}</option>`).join("")}
                                       </select>
                                     </div>
                                     <div class="form-group">
                                       <label class="form-label" for="exec-inline-out-status">Status Publikasi</label>
                                       <select class="form-select" id="exec-inline-out-status">
                                         ${MANUAL_OUTPUT_STATUSES.map((s) => `<option value="${escHtml(s)}">${escHtml(s)}</option>`).join("")}
                                       </select>
                                     </div>
                                     <div class="form-group">
                                       <label class="form-label" for="exec-inline-out-year">Tahun</label>
                                       <input type="number" class="form-control" id="exec-inline-out-year" value="${escHtml(new Date().getFullYear())}" min="2020" max="2035" />
                                     </div>
                                   </div>
                                   <div class="grid-3">
                                     <div class="form-group">
                                       <label class="form-label" for="exec-inline-out-issn">ISSN / ISBN / No. HKI</label>
                                       <input type="text" class="form-control" id="exec-inline-out-issn" placeholder="Contoh: 2549-1234" />
                                     </div>
                                     <div class="form-group">
                                       <label class="form-label" for="exec-inline-out-doi">DOI (Opsional)</label>
                                       <input type="text" class="form-control" id="exec-inline-out-doi" placeholder="10.xxxx/..." />
                                     </div>
                                     <div class="form-group">
                                       <label class="form-label" for="exec-inline-out-url">URL Artikel / Bukti (https://)</label>
                                       <input type="url" class="form-control" id="exec-inline-out-url" placeholder="https://..." />
                                     </div>
                                   </div>
                                   <div id="exec-inline-lyra-result" style="margin-bottom:8px;"></div>
                                   <div style="display:flex;gap:8px;flex-wrap:wrap;">
                                     <button type="button" class="btn btn-outline btn-sm" id="btn-exec-inline-lyra">${svgIcon("shield")} Cek Anti-Discontinued LYRA</button>
                                     <button type="button" class="btn btn-primary btn-sm" id="btn-exec-inline-save-manual">${svgIcon("save")} Simpan &amp; Tautkan Luaran</button>
                                   </div>`
                            }
                          </div>`
                       : ""
                   }`
                : `<div class="alert alert-info" style="margin-top:10px;margin-bottom:0;">${svgIcon("lock")} <b>Terkunci:</b> Tahap Luaran dibuka setelah Laporan Akhir diunggah dan dinilai oleh Reviewer Semhas.</div>`
            }
          </section>

          <!-- Tahap 7: Pencairan Termin II (30%) -->
          <section class="exec-stage-card ${stage7Unlocked ? "" : "is-locked"}">
            <div class="exec-stage-head">
              <div>
                <span class="badge ${t2Disbursed ? "badge-green" : stage7Unlocked ? "badge-blue" : "badge-slate"}">${svgIcon(t2Disbursed ? "check-circle" : stage7Unlocked ? "zap" : "lock")} Tahap 7</span>
                <strong>Pencairan Termin II (30%)</strong>
              </div>
              <span style="font-size:12px;color:var(--text-muted);">Jadwal: ${escHtml(gates.phaseDates?.final_report_t2?.rangeLabel || "16 Mei – 15 Jun 2027")}</span>
            </div>
            <div class="mira-meta-grid" style="margin-top:10px;margin-bottom:0;">
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Nominal Termin II (30%)</div>
                <div class="mira-meta-val">${escHtml(formatIdr(t2Amt))}</div>
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Status &amp; Bukti Transfer Termin II</div>
                <div class="mira-meta-val">
                  <span class="badge ${t2Disbursed ? "badge-green" : outputVerified ? "badge-blue" : stage7Unlocked ? "badge-gold" : "badge-slate"}">${t2Disbursed ? "Sudah Dicairkan" : outputVerified ? "Siap Dicairkan (Luaran Terverifikasi)" : stage7Unlocked ? "Menunggu Verifikasi Luaran & SPJ" : "Menunggu Laporan Akhir / Semhas"}</span>
                  ${t2Proof ? ` <a href="${escHtml(t2Proof)}" target="_blank" rel="noopener noreferrer">[Bukti Transfer T2]</a>` : ""}
                </div>
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Tanggal Cair T2</div>
                <div class="mira-meta-val">${escHtml(currentProj.t2_transfer_date || "-")}</div>
              </div>
            </div>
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
          : `<div class="empty-state-box" id="exec-empty-state">
               <p>${
                 !cycleActive
                   ? "Belum ada siklus pelaksanaan hibah yang berjalan saat ini. Riwayat pencairan termin dana hibah dari siklus sebelumnya tetap dapat Anda pantau di bawah ini (mode baca saja)."
                   : "Anda belum memiliki hibah didanai pada siklus berjalan saat ini. Riwayat pencairan termin dari periode sebelumnya tetap tersedia di bawah ini."
               }</p>
               ${
                 gates.submissionWindowOpen
                   ? `<button type="button" class="btn btn-primary btn-sm" id="btn-exec-goto-proposal">${svgIcon("plus")} Ajukan Usulan Hibah Baru</button>`
                   : ""
               }
             </div>`
      }
    </div>

    <div class="card" id="exec-disbursement-history-card">
      <div class="card-header">
        <h3 class="card-title">Riwayat Pencairan Termin Dana Hibah (${disbursements.length})</h3>
        <span class="badge badge-slate">Hanya Baca</span>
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

  container.querySelectorAll("[data-test-url-btn]").forEach((uBtn) => {
    uBtn.addEventListener("click", () => {
      const targetId = uBtn.getAttribute("data-test-url-btn");
      const inp = targetId ? container.querySelector(`#${targetId}`) : null;
      const rawVal = inp?.value?.trim() || "";
      const validHref = safeHref(rawVal);
      if (!validHref) {
        onToastFn("Isi tautan URL yang valid (diawali https:// atau http://) sebelum menguji.", true);
        return;
      }
      if (typeof globalThis.open === "function") {
        globalThis.open(validHref, "_blank", "noopener,noreferrer");
      }
      onToastFn(`Tautan valid dan dibuka: ${validHref}`);
    });
  });

  container.querySelectorAll("[data-exec-out-mode]").forEach((mBtn) => {
    mBtn.addEventListener("click", () => {
      appState.execOutputMode = mBtn.getAttribute("data-exec-out-mode") === "manual" ? "manual" : "catalog";
      renderExecutionPage(container, overrideCtx);
    });
  });

  const persistInlineOutput = async (outputItem, method = "manual") => {
    if (!currentProj || isMemberReadOnly) return;
    appState._lastLocalMutationMs = Date.now();
    const linkEntry = addCustomOutputLink(userHash, currentProj, outputItem, method);
    const serverRec = {
      link_key: linkEntry.id,
      record_id: linkEntry.id,
      submission_id: currentProj._isWorkflow ? currentProj.submission_id : "",
      project_id: currentProj._isWorkflow ? currentProj.submission_id : currentProj.id,
      project_title: currentProj.title || "",
      domain: currentProj.domain || "research",
      leader_name: currentProj.leader?.name || lecturer.profile?.name || "",
      leader_key: currentProj.leader?.key || lecturer.profile?.key || "",
      output_title: outputItem.title || "",
      output_type: outputItem.output_type || "Artikel Jurnal",
      venue: outputItem.venue || outputItem.journal_name || "",
      year: outputItem.year || new Date().getFullYear(),
      pub_status: outputItem.status || "Published",
      status: outputItem.status || "Published",
      doi: outputItem.doi || "",
      issn_isbn: outputItem.issn_isbn_hki || "",
      issn_isbn_hki: outputItem.issn_isbn_hki || "",
      url: outputItem.url || "",
      article_url: outputItem.url || "",
      verification_status: "pending_verification",
      method,
      saved_at: new Date().toISOString(),
    };
    upsertOutputLinkSubmission(serverRec, catalog);
    if (currentProj._isWorkflow) {
      const prevLinked = Array.isArray(currentProj.linked_outputs) ? currentProj.linked_outputs : [];
      upsertWorkflowSubmission(
        {
          ...currentProj,
          linked_outputs: [
            serverRec,
            ...prevLinked.filter((o) => String(o?.link_key || o?.record_id || "") !== serverRec.link_key),
          ],
        },
        catalog
      );
    }
    try {
      const syncRes = await syncWorkflowToLocalServer("/api/local/save-output-link", {
        record: serverRec,
        link: serverRec,
      });
      if (syncRes?.status && syncRes.status >= 400) {
        onToastFn(syncRes.error || "Luaran tersimpan lokal, namun sinkronisasi ke server gagal.", true);
      } else {
        onToastFn("Luaran wajib berhasil ditautkan dan disinkronkan ke LP2M.");
      }
    } catch {
      onToastFn("Luaran berhasil ditautkan secara lokal (mode offline).");
    }
    renderExecutionPage(container, overrideCtx);
  };

  container.querySelector("#btn-exec-inline-link-pub")?.addEventListener("click", async () => {
    const selVal = container.querySelector("#exec-inline-pub-select")?.value || "";
    const picked = execCatalogItems.find((it) => it._catKey === selVal);
    if (!picked) {
      onToastFn("Pilih salah satu publikasi atau HKI terlebih dahulu.", true);
      return;
    }
    await persistInlineOutput(
      {
        title: picked.title || "-",
        output_type: picked._outputType || "Artikel Jurnal",
        venue: picked._venue || "",
        year: picked.year || new Date().getFullYear(),
        status: picked._status || "Published",
        doi: picked.doi || "",
        issn_isbn_hki: picked.issn || picked.isbn || picked.registration_number || "",
        url: picked.url || "",
      },
      "catalog"
    );
  });

  container.querySelector("#btn-exec-inline-lyra")?.addEventListener("click", async () => {
    const venue = container.querySelector("#exec-inline-out-venue")?.value?.trim() || "";
    const issn = container.querySelector("#exec-inline-out-issn")?.value?.trim() || "";
    const box = container.querySelector("#exec-inline-lyra-result");
    if (!venue && !issn) {
      onToastFn("Isi Nama Jurnal atau ISSN terlebih dahulu untuk memeriksa LYRA.", true);
      return;
    }
    if (!getCachedLyraMemory()) {
      await fetchLyraReferenceCache();
    }
    const res = checkJournalInLyra({ issn, title: venue }, getCachedLyraMemory());
    if (box) {
      box.innerHTML = renderLyraGateResultHtml(res);
    }
  });

  container.querySelector("#btn-exec-inline-save-manual")?.addEventListener("click", async () => {
    const title = container.querySelector("#exec-inline-out-title")?.value?.trim() || "";
    const venue = container.querySelector("#exec-inline-out-venue")?.value?.trim() || "";
    const outputType = container.querySelector("#exec-inline-out-type")?.value || "Artikel Jurnal";
    const pubStatus = container.querySelector("#exec-inline-out-status")?.value || "Published";
    const year = Number(container.querySelector("#exec-inline-out-year")?.value || new Date().getFullYear());
    const issn = container.querySelector("#exec-inline-out-issn")?.value?.trim() || "";
    const doi = container.querySelector("#exec-inline-out-doi")?.value?.trim() || "";
    const rawUrl = container.querySelector("#exec-inline-out-url")?.value?.trim() || "";
    if (!title || !venue) {
      onToastFn("Judul luaran dan nama jurnal/penerbit wajib diisi.", true);
      return;
    }
    if (rawUrl && !safeHref(rawUrl)) {
      onToastFn("URL luaran harus diawali https:// atau http://.", true);
      return;
    }
    if (/jurnal|prosiding/i.test(outputType)) {
      if (!getCachedLyraMemory()) await fetchLyraReferenceCache();
      const lyraRes = checkJournalInLyra({ issn, title: venue }, getCachedLyraMemory());
      if (lyraRes?.blocked) {
        const box = container.querySelector("#exec-inline-lyra-result");
        if (box) box.innerHTML = renderLyraGateResultHtml(lyraRes);
        onToastFn("Jurnal terindikasi Discontinued/Predator di LYRA. Gunakan jurnal terindeks valid.", true);
        return;
      }
    }
    await persistInlineOutput(
      {
        title,
        output_type: outputType,
        venue,
        year,
        status: pubStatus,
        doi,
        issn_isbn_hki: issn,
        url: rawUrl,
      },
      "manual"
    );
  });

  container.querySelectorAll("[data-save-exec-stage]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (!currentProj || isMemberReadOnly) return;
      const stageNum = Number(btn.getAttribute("data-save-exec-stage"));
      const logbookUrl = container.querySelector("#exec-logbook-url")?.value?.trim() ?? entry.logbook_url;
      const progressUrl = container.querySelector("#exec-progress-url")?.value?.trim() ?? entry.progress_url;
      const monevUrl = container.querySelector("#exec-monev-url")?.value?.trim() ?? entry.monev_url;
      const semhasUrl = container.querySelector("#exec-semhas-url")?.value?.trim() ?? entry.semhas_url;
      const finalUrl = container.querySelector("#exec-final-url")?.value?.trim() ?? entry.final_url;
      const spjUrl = container.querySelector("#exec-spj-url")?.value?.trim() ?? entry.spj_url;

      if (stageNum === 3 && logbookLocked) {
        onToastFn("Logbook Pelaksanaan Tahap 3 sudah tersimpan dan terkunci.", true);
        return;
      }
      if (stageNum === 4 && progressLocked) {
        onToastFn("Laporan Kemajuan Tahap 4 sudah tersimpan dan terkunci.", true);
        return;
      }
      if (stageNum === 5 && finalLocked) {
        onToastFn("Laporan Akhir Tahap 5 sudah tersimpan dan terkunci.", true);
        return;
      }

      if (stageNum === 3 && !safeHref(logbookUrl)) {
        onToastFn("Isi tautan Logbook Pelaksanaan (https://...) terlebih dahulu sebelum menyimpan Tahap 3.", true);
        return;
      }
      if (stageNum === 4 && !safeHref(progressUrl)) {
        onToastFn("Isi tautan Laporan Kemajuan — Dokumen Monev Utama (https://...) terlebih dahulu sebelum menyimpan Tahap 4.", true);
        return;
      }
      if (stageNum === 5 && !safeHref(finalUrl)) {
        onToastFn("Isi tautan Laporan Akhir — Dokumen Semhas Utama (https://...) terlebih dahulu sebelum menyimpan Tahap 5.", true);
        return;
      }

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

      confirmFn({
        title: `Simpan & Kunci Tahap ${stageNum}?`,
        message: `Setelah disimpan, tautan dokumen pada Tahap ${stageNum} akan terkunci otomatis. Pastikan URL Google Drive / dokumen sudah benar dan dapat diakses oleh LP2M/Reviewer.`,
        confirmLabel: "Ya, Simpan & Kunci",
        cancelLabel: "Periksa Kembali",
        triggerEl: btn,
        onConfirm: async () => {
          if (currentProj._isWorkflow) {
            btn.disabled = true;
            try {
              appState._lastLocalMutationMs = Date.now();
              const progressData = {
                submission_id: currentProj.submission_id,
                saved_stage: stageNum,
                logbook_url: logbookUrl,
                progress_report_url: progressUrl,
                monev_material_url: monevUrl,
                semhas_material_url: semhasUrl,
                final_report_url: finalUrl,
                spj_url: spjUrl,
              };
              applyExecutionProgressToSubmission(currentProj.submission_id, progressData, catalog);
              const syncRes = await syncWorkflowToLocalServer("/api/local/save-execution-progress", progressData);
              if (syncRes?.status && syncRes.status >= 400) {
                throw new Error(syncRes.error || `Gagal menyinkronkan progres Tahap ${stageNum} ke server (HTTP ${syncRes.status}).`);
              }
              if (syncRes?.synced && syncRes?.submission) {
                upsertWorkflowSubmission(syncRes.submission, catalog);
              }
              onToastFn(`Progres Tahap ${stageNum} berhasil disimpan, dikunci, dan disinkronkan dengan Timeline.`);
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
        },
      });
    });
  });

  container.querySelector("#btn-exec-dl-sk")?.addEventListener("click", () => {
    if (currentProj?._isWorkflow) openPrintableSkWindow(currentProj, onToastFn, "", { schedule });
  });
  container.querySelector("#btn-exec-dl-st")?.addEventListener("click", () => {
    if (currentProj?._isWorkflow) openPrintableStPenelitianWindow(currentProj, onToastFn, "", { schedule });
  });
  container.querySelector("#btn-exec-dl-contract")?.addEventListener("click", () => {
    if (currentProj?._isWorkflow) openPrintableContractWindow(currentProj, onToastFn, "", { schedule });
  });

  container.querySelector("#btn-print-exec")?.addEventListener("click", () => globalThis.print());
}

function getNotifStorageKey(lecturer, isAdmin) {
  const uid = isAdmin ? "admin_lp2m" : String(lecturer?.profile?.user_hash || lecturer?.profile?.key || "guest");
  return `${NOTIF_READ_STORAGE_PREFIX}${uid}`;
}

function loadReadNotificationIds(lecturer, isAdmin) {
  if (!globalThis.localStorage) return new Set();
  try {
    const raw = globalThis.localStorage.getItem(getNotifStorageKey(lecturer, isAdmin));
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr.map(String) : []);
  } catch {
    return new Set();
  }
}

function markNotificationIdsRead(lecturer, isAdmin, ids = []) {
  if (!globalThis.localStorage) return;
  try {
    const cur = loadReadNotificationIds(lecturer, isAdmin);
    for (const id of ids) cur.add(String(id));
    globalThis.localStorage.setItem(getNotifStorageKey(lecturer, isAdmin), JSON.stringify(Array.from(cur).slice(-250)));
  } catch {
    // ignore storage errors
  }
}

export function computeNotificationsForUser({ catalog = {}, lecturer = {}, isAdmin = false } = {}) {
  const subs = loadWorkflowSubmissions(catalog);
  const items = [];
  const myKey = String(lecturer?.profile?.key || "").trim();
  const canReview = isAdmin || isLecturerReviewer(lecturer);
  const canValidate = isAdmin || isLecturerValidator(lecturer);

  if (isAdmin) {
    const waitingDesk = subs.filter((s) => ["submitted", "desk_eval", "returned_for_revision"].includes(String(s.workflow_state || "").toLowerCase()));
    if (waitingDesk.length > 0) {
      items.push({
        id: `adm-desk-${waitingDesk.map((s) => s.submission_id).join(",")}`,
        title: `${waitingDesk.length} Usulan Menunggu Desk Eval`,
        detail: `Periksa kelengkapan & plot Reviewer untuk ${waitingDesk[0].title || waitingDesk[0].submission_id}.`,
        menu: "proposal",
        urgent: true,
      });
    }
    const needSkSt = subs.filter((s) => String(s.workflow_state || "").toLowerCase() === "funded" && (!s.sk_number || !s.st_number));
    if (needSkSt.length > 0) {
      items.push({
        id: `adm-skst-${needSkSt.map((s) => s.submission_id).join(",")}`,
        title: `${needSkSt.length} Hibah Didanai Perlu SK / ST / Termin 1`,
        detail: `Lengkapi Nomor SK, Kontrak, Surat Tugas, atau pencairan Termin 1 (70%).`,
        menu: "validator",
        urgent: false,
      });
    }
    const readyT2 = subs.filter((s) => String(s.workflow_state || "").toLowerCase() === "output_verified" && s.t2_status !== "disbursed");
    if (readyT2.length > 0) {
      items.push({
        id: `adm-t2-${readyT2.map((s) => s.submission_id).join(",")}`,
        title: `${readyT2.length} Hibah Siap Pencairan Termin II (30%)`,
        detail: `Laporan akhir & luaran tercatat; cek berkas dan proses pencairan Termin II.`,
        menu: "validator",
        urgent: true,
      });
    }
  } else {
    // Co-lecturer invitations
    for (const s of subs) {
      const pendingInvite = (s.co_lecturers || []).find(
        (m) => String(m?.key || m?.lecturer_key || "").trim() === myKey && String(m?.approval_status || "pending") === "pending"
      );
      if (pendingInvite) {
        items.push({
          id: `invite-${s.submission_id}-${myKey}`,
          title: "Undangan Anggota Tim Pengusul",
          detail: `Anda diundang sebagai anggota pada "${s.title || s.submission_id}" oleh ${s.leader?.name || "Ketua"}.`,
          menu: "proposal",
          urgent: true,
        });
      }
    }

    // Leader/member status notifications
    for (const s of subs) {
      const isMyProp =
        isLecturerLeaderOfSubmission(s, lecturer) ||
        (s.co_lecturers || []).some((m) => String(m?.key || m?.lecturer_key || "").trim() === myKey);
      if (!isMyProp) continue;
      const wf = String(s.workflow_state || "").toLowerCase();
      if (wf === "returned_for_revision" || (wf === "draft" && s.returned_by_admin)) {
        items.push({
          id: `rev-${s.submission_id}-${s.updated_at || wf}`,
          title: wf === "draft" ? "Usulan Dikembalikan ke Draft oleh Admin LP2M" : "Usulan Perlu Perbaikan (Batas 7 Hari)",
          detail: `"${s.title || s.submission_id}": ${s.return_reason || s.revision_notes || "Lengkapi catatan Admin LP2M."}`,
          menu: "proposal",
          urgent: true,
        });
      } else if (["funded", "contracted", "disbursed_t1", "monev", "semhas", "final_report"].includes(wf)) {
        const unlocks = s.stage_unlocks && typeof s.stage_unlocks === "object" ? s.stage_unlocks : {};
        for (const [stKey, info] of Object.entries(unlocks)) {
          if (info?.unlocked) {
            items.push({
              id: `unlock-${s.submission_id}-${stKey}-${info.unlocked_at || ""}`,
              title: `Tahap ${stKey} Dibuka Kembali oleh Admin LP2M`,
              detail: `"${s.title || s.submission_id}": ${info.reason || "Silakan perbarui dokumen pelaksanaan."}`,
              menu: "execution",
              urgent: true,
            });
          }
        }
        if (["funded", "contracted", "disbursed_t1"].includes(wf)) {
          items.push({
            id: `fund-${s.submission_id}-${wf}-${s.t1_status || ""}`,
            title: s.t1_status === "disbursed" ? "Termin 1 (70%) Telah Dicairkan" : "Usulan Ditetapkan Didanai",
            detail: `"${s.title || s.submission_id}" disetujui ${formatIdr(s.approved_budget_idr || 0)}${s.st_number ? ` (ST: ${s.st_number})` : ""}.`,
            menu: "execution",
            urgent: false,
          });
        }
      } else if (wf === "disbursed_t2" || wf === "closed" || s.t2_status === "disbursed") {
        items.push({
          id: `t2-${s.submission_id}-${wf}`,
          title: "Pencairan Termin II (30%) Selesai",
          detail: `Hibah "${s.title || s.submission_id}" telah mencapai tahap akhir pencairan.`,
          menu: "execution",
          urgent: false,
        });
      } else if (wf === "rejected") {
        items.push({
          id: `rej-${s.submission_id}-${wf}`,
          title: "Pembaruan Status Usulan (Ditolak)",
          detail: `"${s.title || s.submission_id}" tidak lolos seleksi. Lihat Rapor Seleksi.`,
          menu: "proposal",
          urgent: false,
        });
      }
    }

    // Reviewer task notifications (100% identical to buildPendingReviewerPackages)
    if (canReview) {
      const { pendingPackages } = buildPendingReviewerPackages(catalog, lecturer, loadReviewResultsMap());
      for (const pkg of pendingPackages) {
        const stage = String(pkg.stage || "proposal").toLowerCase();
        const code = String(pkg.blind_code || pkg.submission_id || "").trim();
        items.push({
          id: `task-rev-${pkg.submission_id || code}-${stage}`,
          title: `Tugas Penilaian Reviewer (${stage.toUpperCase()})`,
          detail: `Paket blind ${code} menunggu borang penilaian Anda.`,
          menu: "reviewer",
          urgent: true,
        });
      }
    }

    // Validator WR I task notifications
    if (canValidate) {
      const readyVal = subs.filter((s) => String(s.workflow_state || "").toLowerCase() === "review_completed");
      if (readyVal.length > 0) {
        items.push({
          id: `task-val-${readyVal.map((s) => s.submission_id).join(",")}`,
          title: `${readyVal.length} Usulan Siap Validasi WR I`,
          detail: `Penilaian 2/2 Reviewer selesai; tetapkan Total RAB & pendanaan.`,
          menu: "validator",
          urgent: true,
        });
      }
    }
  }

  const readIds = loadReadNotificationIds(lecturer, isAdmin);
  return items.map((it) => ({ ...it, unread: !readIds.has(it.id) }));
}

export function buildSidebarMenus({ isAdmin = false, canReview = false, canValidate = false, lockInfo = {} } = {}) {
  const locked = !isAdmin && Boolean(lockInfo?.locked);
  return [
    { id: "admin", icon: "sliders", label: "Panel Admin LP2M", visible: isAdmin },
    { id: "kelola_reviewer", icon: "users", label: "Kelola Reviewer & SK", visible: isAdmin },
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

function syncFromLocalServerAndRefresh(targetMenu, forceRefresh = false) {
  if (!appState.localWorkflowSynced) return;
  hydrateWorkflowFromLocalServer(forceRefresh).then((res) => {
    if (!res || !authAdapter.isAuthenticated() || !appState.lecturer) return;
    if (targetMenu && appState.activeMenu !== targetMenu) return;
    if (res.rolesChanged || res.uatResetApplied) {
      renderApp();
    } else if (res.changed || forceRefresh) {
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
  const prevMenu = appState.activeMenu;
  const wasBlindRoute = prevMenu === "reviewer" || prevMenu === "validator";
  const isBlindRoute = nextMenu === "reviewer" || nextMenu === "validator";
  appState.activeMenu = nextMenu;
  const targetHash = MENU_TO_HASH[nextMenu];
  if (targetHash && globalThis.location && globalThis.location.hash !== targetHash) {
    globalThis.location.hash = targetHash;
  }
  renderActiveContent();
  if (typeof document !== "undefined") {
    const titleEl = document.getElementById("mira-topbar-title");
    if (titleEl && typeof titleEl.scrollIntoView === "function") {
      try {
        titleEl.scrollIntoView({ behavior: "smooth", block: "start" });
      } catch {
        // ignore in headless DOM
      }
    }
  }
  syncFromLocalServerAndRefresh(nextMenu, wasBlindRoute !== isBlindRoute);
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

  const lockInfo = getSubmissionLockInfo(appState.catalog, appState.lecturer, isAdmin);
  const acadYear = lockInfo.gates?.academic_year || "2026/2027";
  const isBlindNonAdmin = !isAdmin && (appState.activeMenu === "reviewer" || appState.activeMenu === "validator");

  const titles = isAdmin
    ? {
        admin: "Panel Admin LP2M — Penugasan, Jadwal 1 Periode, Borang & Sinkronisasi",
        kelola_reviewer: "Kelola Reviewer, SK, Surat Tugas & Plotting per Proses",
        proposal: "Usulan Hibah (Rekap Lintas Tahun & Desk Evaluation LP2M)",
        external: "Hibah Eksternal (Rekap Kampus & Impor BIMA)",
        execution: "Pelaksanaan, Monev & Laporan (Matriks Progres Kampus)",
        reviewer: "Rekap Penilaian Reviewer (Skala 700 / 7,00)",
        validator: "Validasi WR I, SK/ST & Pencairan Termin (70%/30%)",
        linker: "Tautan Riset ↔ Publikasi & HKI",
        password: "Akun & Keamanan Admin LP2M",
      }
    : {
        dashboard: `Beranda Dosen & Gelombang Hibah TA ${acadYear}`,
        admin: "Panel Admin LP2M",
        kelola_reviewer: "Kelola Reviewer & SK",
        proposal: "Usulan Hibah Penelitian & PkM",
        external: "Hibah Eksternal (BIMA · BRIN · Kedaireka · Industri · Luar Negeri)",
        linker: "Tautan Penelitian / PkM ↔ Publikasi & HKI",
        execution: "Pelaksanaan, Monev & Laporan Termin",
        reviewer: "Penilaian Reviewer (Borang Skala 1–7 / 700)",
        validator: "Validasi RAB & Pendanaan (WR I)",
        password: "Akun & Ubah Kata Sandi Mandiri",
      };
  if (titleEl) {
    titleEl.textContent = titles[appState.activeMenu] || "Portal Hibah MIRA";
  }

  const ctx = {
    authAdapter,
    catalog: appState.catalog,
    allSubs:
      isBlindNonAdmin && Array.isArray(appState.blindWorkflowSubmissions)
        ? appState.blindWorkflowSubmissions
        : loadWorkflowSubmissions(appState.catalog),
    lecturer: appState.lecturer,
    state: appState,
    gates: lockInfo.gates,
    submissionLocked: lockInfo.locked,
    onNavigate: navigateToMenu,
    onToast: showToast,
    onNotificationsChanged: refreshTopbarNotifications,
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
  } else if (appState.activeMenu === "kelola_reviewer") {
    renderAdminReviewerManager(mainEl, ctx);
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
            <span class="badge badge-green">Admin LP2M</span>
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

function renderTopbarNotifInnerHtml(notifications = [], isOpen = false) {
  const unreadNotifCount = notifications.filter((n) => n.unread).length;
  return `
    <button
      type="button"
      class="btn btn-outline btn-sm mira-notif-btn"
      id="btn-mira-notifications"
      aria-haspopup="true"
      aria-expanded="${isOpen ? "true" : "false"}"
      aria-label="Notifikasi aktivitas MIRA (${unreadNotifCount} belum dibaca)"
    >
      ${svgIcon("bell")}
      <span>Notifikasi</span>
      ${unreadNotifCount > 0 ? `<span class="mira-notif-badge" id="mira-notif-badge">${escHtml(unreadNotifCount)}</span>` : ""}
    </button>
    <div class="mira-notif-dropdown ${isOpen ? "is-open" : ""}" id="mira-notif-dropdown" role="region" aria-label="Daftar Notifikasi MIRA" ${isOpen ? "" : "hidden"}>
      <div class="mira-notif-head">
        <strong>Notifikasi (${unreadNotifCount} baru)</strong>
        ${
          notifications.length > 0
            ? `<button type="button" class="btn btn-outline btn-sm" id="btn-notif-mark-read">Tandai semua dibaca</button>`
            : ""
        }
      </div>
      <div class="mira-notif-list">
        ${
          notifications.length === 0
            ? `<div class="mira-notif-empty">Tidak ada notifikasi aktif saat ini.</div>`
            : notifications
                .map(
                  (nf) => `
              <button type="button" class="mira-notif-item ${nf.unread ? "is-unread" : ""}" data-notif-id="${escHtml(nf.id)}" data-notif-menu="${escHtml(nf.menu)}">
                <div class="mira-notif-item-title">
                  <span>${escHtml(nf.title)}</span>
                  ${nf.unread ? `<span class="badge badge-blue">Baru</span>` : ""}
                </div>
                <div class="mira-notif-item-detail">${escHtml(nf.detail)}</div>
              </button>`
                )
                .join("")
        }
      </div>
    </div>
  `;
}

function bindTopbarNotifEvents(wrapEl, notifications, isAdmin) {
  if (!wrapEl) return;
  const notifBtn = wrapEl.querySelector("#btn-mira-notifications");
  const notifDrop = wrapEl.querySelector("#mira-notif-dropdown");
  notifBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    appState.notifOpen = !appState.notifOpen;
    if (notifDrop) {
      notifDrop.classList.toggle("is-open", appState.notifOpen);
      if (appState.notifOpen) notifDrop.removeAttribute("hidden");
      else notifDrop.setAttribute("hidden", "");
    }
    notifBtn.setAttribute("aria-expanded", appState.notifOpen ? "true" : "false");
  });
  wrapEl.querySelector("#btn-notif-mark-read")?.addEventListener("click", (e) => {
    e.stopPropagation();
    markNotificationIdsRead(
      appState.lecturer,
      isAdmin,
      notifications.map((n) => n.id)
    );
    appState.notifOpen = false;
    refreshTopbarNotifications();
  });
  wrapEl.querySelectorAll("[data-notif-menu]").forEach((itemBtn) => {
    itemBtn.addEventListener("click", () => {
      const nid = itemBtn.getAttribute("data-notif-id");
      const targetMenu = itemBtn.getAttribute("data-notif-menu");
      if (nid) markNotificationIdsRead(appState.lecturer, isAdmin, [nid]);
      appState.notifOpen = false;
      if (targetMenu) navigateToMenu(targetMenu);
      refreshTopbarNotifications();
    });
  });
}

function refreshTopbarNotifications() {
  if (typeof document === "undefined") return;
  const wrapEl = document.getElementById("mira-notif-wrap");
  if (!wrapEl || !appState.lecturer || !appState.catalog) return;
  const isAdmin = authAdapter.isAdmin();
  const notifications = computeNotificationsForUser({
    catalog: appState.catalog,
    lecturer: appState.lecturer,
    isAdmin,
  });
  wrapEl.innerHTML = renderTopbarNotifInnerHtml(notifications, appState.notifOpen);
  bindTopbarNotifEvents(wrapEl, notifications, isAdmin);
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
  const identityMeta = isAdmin
    ? "Admin LP2M · ITB Asia Malang"
    : `${p.prodi || "-"} · ${p.fakultas || "-"}`;
  const notifications = computeNotificationsForUser({
    catalog: appState.catalog,
    lecturer: appState.lecturer,
    isAdmin,
  });

  root.innerHTML = `
    <div class="mira-app-shell">
      <header class="mira-header">
        ${renderConstellationStripHtml(eco)}

        <div class="masthead-body">
          <div class="container">
            <div class="header-top">
              <div class="brand-wrap">
                <img src="assets/mira-emblem.png" alt="Logo MIRA" class="brand-emblem" width="44" height="44" />
                <div class="brand-text">
                  <h1 class="brand-title">MIRA <span class="brand-tag">Ekosistem ASTRA</span></h1>
                  <p class="brand-sub">Portal Hibah Penelitian &amp; Pengabdian &middot; LP2M ITB Asia Malang</p>
                </div>
              </div>

              <div class="header-controls">
                <div class="lecturer-identity">
                  <strong>${escHtml(p.display_name || p.name)}</strong>
                  <span>${escHtml(identityMeta)}</span>
                </div>
                ${
                  isAdmin
                    ? `<span class="mode-pill mode-pill-emerald">Admin LP2M</span>`
                    : `<span class="mode-pill mode-pill-sapphire">Skor SINTA 3Th: ${escHtml(formatNum(appState.lecturer.vega_track_record?.sinta_score_3yr))}</span>`
                }
                <div class="mira-notif-wrap" id="mira-notif-wrap">
                  ${renderTopbarNotifInnerHtml(notifications, appState.notifOpen)}
                </div>
                ${
                  appState.localWorkflowSynced
                    ? `<button type="button" class="btn btn-outline btn-sm" id="btn-sync-refresh" title="Tarik pembaruan data terbaru dari server lokal/LAN">${svgIcon("refresh")} Segarkan</button>`
                    : ""
                }
                <button type="button" class="btn btn-outline btn-sm" id="btn-mira-logout">${svgIcon("log-out")} Keluar</button>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main class="mira-main">
        <div class="container">
          <nav class="mira-nav-bar" aria-label="Menu Utama Portal MIRA">
            ${menus
              .map(
                (m) => `
              <button type="button" class="mira-nav-tab ${appState.activeMenu === m.id ? "active" : ""} ${m.locked ? "is-locked" : ""}" data-nav-menu="${m.id}" ${m.visible ? "" : 'hidden aria-hidden="true"'}>
                ${svgIcon(m.icon)}<span>${escHtml(m.label)}</span>${m.locked ? `<span class="nav-lock-badge">${escHtml(m.lockBadge || "Ditutup")}</span>` : ""}
              </button>`
              )
              .join("")}
          </nav>

          <div class="mira-page-head">
            <h2 class="mira-page-title" id="mira-topbar-title">Beranda Dosen</h2>
          </div>

          <div class="mira-content" id="mira-main-content"></div>
        </div>
      </main>

      ${renderPortalFooterHtml(eco)}
    </div>
  `;

  root.querySelectorAll("[data-nav-menu]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mId = btn.getAttribute("data-nav-menu");
      appState.notifOpen = false;
      navigateToMenu(mId);
    });
  });

  bindTopbarNotifEvents(root.querySelector("#mira-notif-wrap"), notifications, isAdmin);

  root.querySelector("#btn-sync-refresh")?.addEventListener("click", async () => {
    const btn = root.querySelector("#btn-sync-refresh");
    if (btn) btn.disabled = true;
    try {
      const res = await hydrateWorkflowFromLocalServer(true);
      if (res && res.ok) {
        if (res.rolesChanged || res.uatResetApplied) {
          renderApp();
        } else {
          renderActiveContent();
        }
        showToast(res.uatResetApplied ? "Data sesi UAT telah dibersihkan dan disinkronkan." : "Data terbaru berhasil disinkronkan dari server.");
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
    clearLecturerIdentitiesCache();
    appState.activeMenu = "dashboard";
    appState.rawLecturer = null;
    appState.lecturer = null;
    appState.blindWorkflowSubmissions = null;
    appState.proposalDraft = null;
    appState.reviewState = null;
    appState.validatorState = null;
    appState.adminRoleDraft = null;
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
    if (authAdapter.isAuthenticated()) {
      await loadAuthenticatedLecturer(authAdapter.getSession());
    }
    await hydrateWorkflowFromLocalServer();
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
      const prevMenu = appState.activeMenu;
      const wasBlindRoute = prevMenu === "reviewer" || prevMenu === "validator";
      const isBlindRoute = target === "reviewer" || target === "validator";
      appState.activeMenu = target;
      renderActiveContent();
      if (typeof document !== "undefined") {
        const titleEl = document.getElementById("mira-topbar-title");
        if (titleEl && typeof titleEl.scrollIntoView === "function") {
          try {
            titleEl.scrollIntoView({ behavior: "smooth", block: "start" });
          } catch {
            // ignore in headless DOM
          }
        }
      }
      syncFromLocalServerAndRefresh(target, wasBlindRoute !== isBlindRoute);
    }
  });
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", boot);
}