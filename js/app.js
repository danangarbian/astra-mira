/**
 * MIRA Web Main Application Controller.
 * Management of Institutional Research & Academic-grants — LP2M ITB Asia Malang.
 * Pure ESM, zero node_modules, XSS-safe DOM rendering.
 */

import { renderAdminPage } from "./admin-panel.js";
import { AstraAuthAdapter } from "./auth-adapter.js";
import { loadCustomOutputLinks, renderOutputLinkerPage } from "./output-linker.js";
import { renderPasswordManagerPage } from "./password-manager.js";
import {
  createEmptyProposalDraft,
  escHtml,
  filterTemplatesByDomain,
  formatIdr,
  renderProposalPage,
  safeHref,
} from "./proposal-wizard.js";
import {
  getRoleAssignedBy,
  isLecturerReviewer,
  isLecturerValidator,
  renderReviewerPage,
  renderValidatorPage,
} from "./reviewer-panel.js";

const EXECUTION_STORAGE_PREFIX = "mira_execution_reports_v1:";

const HASH_TO_MENU = {
  "#/dashboard": "dashboard",
  "#/admin": "admin",
  "#/usulan": "proposal",
  "#/tautan-luaran": "linker",
  "#/pelaksanaan": "execution",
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

function showToast(message, isError = false) {
  const box = document.getElementById("mira-toast-container");
  if (!box) return;
  const el = document.createElement("div");
  el.className = `mira-toast ${isError ? "error" : ""}`;
  el.textContent = String(message || "");
  box.appendChild(el);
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

async function loadAuthenticatedLecturer(session) {
  const catalog = await fetchCatalog();
  if (session?.role === "admin_lp2m") {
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
  appState.lecturer = await resp.json();
  appState.catalog = catalog;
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
        <span class="badge badge-gold">Ekosistem ASTRA &bull; Gaya BIMA</span>
      </header>

      <main class="login-center">
        <section class="login-card" aria-label="Login Dosen MIRA">
          <div class="login-card-header">
            <img src="assets/mira-emblem.png" alt="Logo MIRA" width="72" height="72" class="mira-emblem-img" />
            <h1>Masuk Portal Hibah MIRA</h1>
            <p>Management of Institutional Research &amp; Academic-grants<br/>LP2M Institut Teknologi dan Bisnis Asia Malang</p>
            <span class="login-pill">SSO Hash Ekosistem ASTRA (LYRA &bull; VEGA &bull; MIRA)</span>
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
                <button type="button" class="toggle-pwd-btn" id="toggle-login-pwd">Lihat</button>
              </div>
            </div>

            <button type="submit" class="btn btn-primary btn-block" id="btn-login-submit">Masuk ke Portal MIRA &rarr;</button>
          </form>

          <div class="login-help-box">
            Gunakan NIDN, NUPTK, atau username resmi <code>admin_lp2m</code> &amp; kata sandi akun Ekosistem ASTRA (sama dengan LYRA &amp; VEGA).
            Lupa sandi? Hubungi Admin LP2M untuk reset default.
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
        renderLoginScreen(root, res.error || "Login gagal.");
        return;
      }
      await loadAuthenticatedLecturer(res.profile);
      if (authAdapter.isAdmin()) {
        appState.activeMenu = "admin";
        if (globalThis.location) {
          globalThis.location.hash = "#/admin";
        }
      } else {
        const fromHash = resolveMenuFromHash(globalThis.location?.hash || "");
        appState.activeMenu = fromHash || "dashboard";
      }
      renderApp();
    } catch (err) {
      renderLoginScreen(root, err.message || "Terjadi kesalahan saat masuk.");
    }
  });
}

function renderTemplateDomainTable(templates = []) {
  return `
    <div class="table-wrap" style="background:#fff;">
      <table class="mira-table" style="font-size:12.5px;">
        <thead><tr><th>Tahapan</th><th>Nama Berkas Resmi</th><th>Ukuran</th><th>Unduh</th></tr></thead>
        <tbody>
          ${templates
            .map(
              (t) => `
            <tr>
              <td>${escHtml(t.stage_label)}</td>
              <td><b>${escHtml(t.filename)}</b></td>
              <td>${escHtml(Math.round((t.size_bytes || 0) / 1024))} KB</td>
              <td><a class="btn btn-outline btn-sm" href="${escHtml(t.download_url)}" download>⬇ .docx</a></td>
            </tr>`
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderDashboardPage(container) {
  const { catalog, lecturer } = appState;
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
                ${canReview ? `<span class="badge badge-green">⚖️ Reviewer &bull; ✓ Ditunjuk ${escHtml(assignedBy)}</span>` : ""}
                ${canValidate ? `<span class="badge badge-green">🛡️ Validator &bull; ✓ Ditunjuk ${escHtml(assignedBy)}</span>` : ""}
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${safeHref(eco.vega) ? `<a class="btn btn-outline btn-sm" href="${escHtml(eco.vega)}" target="_blank" rel="noopener noreferrer">🌐 Portal VEGA</a>` : ""}
              ${safeHref(eco.lyra) ? `<a class="btn btn-outline btn-sm" href="${escHtml(eco.lyra)}" target="_blank" rel="noopener noreferrer">📚 Portal LYRA</a>` : ""}
              ${safeHref(eco.astra) ? `<a class="btn btn-outline btn-sm" href="${escHtml(eco.astra)}" target="_blank" rel="noopener noreferrer">🏛️ Portal ASTRA</a>` : ""}
            </div>
          </div>

          <div class="vega-metrics-strip">
            <div class="vega-pill">SINTA Score 3Yr: <strong>${escHtml(formatNum(tr.sinta_score_3yr))}</strong></div>
            <div class="vega-pill">SINTA Overall: <strong>${escHtml(formatNum(tr.sinta_score_overall))}</strong></div>
            <div class="vega-pill">Affil Rank (3Yr): <strong>#${escHtml(tr.affil_rank_3yr ?? "-")}</strong></div>
            <div class="vega-pill">Scopus Docs: <strong>${escHtml(formatNum(cnt.scopus))}</strong> (H-Index: <strong>${escHtml(formatNum(tr.h_index_scopus))}</strong>)</div>
            <div class="vega-pill">Garuda Docs: <strong>${escHtml(formatNum(cnt.garuda))}</strong></div>
            <div class="vega-pill">GS Docs: <strong>${escHtml(formatNum(cnt.gs))}</strong> (H-Index: <strong>${escHtml(formatNum(tr.h_index_gs))}</strong>)</div>
          </div>

          ${
            discAlerts.length > 0
              ? `<div class="alert alert-danger" style="margin-top:12px;margin-bottom:0;">
                  <b>⚠️ Peringatan Audit Discontinued (${discAlerts.length} temuan pada rekam jejak VEGA):</b>
                  Hindari pengiriman artikel baru ke jurnal berstatus Scopus Discontinued. Gunakan tombol <b>Cek Mutu di LYRA</b> saat mengajukan usulan.
                </div>`
              : ""
          }
        </div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">Alur Siklus Hibah BIMA — MIRA</h3>
        <span class="badge badge-blue">TA 2026/2027</span>
      </div>
      <div class="stepper">
        <div class="step-box active"><span class="step-num">1</span><span class="step-text"><strong>Pengajuan Usulan</strong><span>Taksonomi, RAB, Cek LYRA</span></span></div>
        <div class="step-box"><span class="step-num">2</span><span class="step-text"><strong>Seleksi &amp; Review</strong><span>Desk Eval + Blind Review 1–7</span></span></div>
        <div class="step-box"><span class="step-num">3</span><span class="step-text"><strong>Pelaksanaan &amp; Luaran</strong><span>Termin 70/30, Monev &amp; Publikasi</span></span></div>
      </div>
    </div>

    <div class="grid-4" style="margin-bottom:18px;">
      <div class="kpi-card"><div class="kpi-label">Penelitian Saya</div><div class="kpi-value">${escHtml(formatNum(researches.length))}</div><div class="kpi-sub">Rekam LP2M (Ketua/Anggota)</div></div>
      <div class="kpi-card gold"><div class="kpi-label">PkM Saya</div><div class="kpi-value">${escHtml(formatNum(pkms.length))}</div><div class="kpi-sub">Pengabdian kepada Masyarakat</div></div>
      <div class="kpi-card green"><div class="kpi-label">Aktivitas Tertaut Luaran</div><div class="kpi-value">${escHtml(formatNum(linkedActCount))}</div><div class="kpi-sub">Dari ${escHtml(formatNum(allActivities.length))} kegiatan</div></div>
      <div class="kpi-card warn"><div class="kpi-label">Belum Tertaut Luaran</div><div class="kpi-value">${escHtml(formatNum(unlinkedActCount))}</div><div class="kpi-sub">Perlu tautan publikasi/HKI</div></div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">📣 Gelombang Hibah Aktif (TA 2026/2027)</h3>
          <p class="card-subtitle">Jadwal 8 tahapan pelaksanaan &amp; batas pagu anggaran internal ITB Asia Malang.</p>
        </div>
      </div>
      <div class="grid-2">
        ${(catalog.grant_calls || [])
          .map(
            (gc) => `
          <div style="border:1px solid var(--border-subtle);border-radius:12px;padding:16px;background:var(--bg-muted);">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;margin-bottom:8px;">
              <div>
                <span class="badge ${gc.domain === "pkm" ? "badge-gold" : "badge-blue"}">${escHtml(gc.code)}</span>
                <span class="badge badge-green">${escHtml(String(gc.status || "open").toUpperCase())}</span>
              </div>
              <button type="button" class="btn btn-primary btn-sm" data-apply-gc="${gc.id}">➕ Ajukan Usulan</button>
            </div>
            <strong style="font-size:15px;color:var(--bima-navy);display:block;margin-bottom:6px;">${escHtml(gc.title)}</strong>
            <div style="font-size:12.5px;margin-bottom:10px;">
              Pagu Maksimal: <b>${escHtml(formatIdr(gc.max_budget_idr))}</b> &bull;
              Min. Mahasiswa: <b>${escHtml(gc.min_students)}</b> &bull;
              Termin: <b>${escHtml(gc.termin_1_percent)}% / ${escHtml(gc.termin_2_percent)}%</b> &bull;
              ${Number(gc.requires_partner) === 1 ? "Wajib Mitra" : "Mitra Opsional"}
            </div>
            <div class="table-wrap" style="background:#fff;">
              <table class="mira-table" style="font-size:12px;">
                <tbody>
                  <tr><td>1. Pengajuan</td><td>${escHtml(formatDateShort(gc.submission_open_at))} s.d. ${escHtml(formatDateShort(gc.submission_close_at))}</td></tr>
                  <tr><td>2. Desk Eval</td><td>${escHtml(formatDateShort(gc.desk_eval_due_on))}</td></tr>
                  <tr><td>3. Review Substansi</td><td>${escHtml(formatDateShort(gc.review_due_on))}</td></tr>
                  <tr><td>4. Pengumuman</td><td>${escHtml(formatDateShort(gc.announcement_on))}</td></tr>
                  <tr><td>5. Kontrak &amp; T1 (70%)</td><td>${escHtml(formatDateShort(gc.contract_due_on))}</td></tr>
                  <tr><td>6. Monev Kemajuan</td><td>${escHtml(formatDateShort(gc.monev_due_on))}</td></tr>
                  <tr><td>7. Seminar Hasil</td><td>${escHtml(formatDateShort(gc.semhas_due_on))}</td></tr>
                  <tr><td>8. Lap. Akhir &amp; Luaran</td><td>${escHtml(formatDateShort(gc.final_report_due_on))} / ${escHtml(formatDateShort(gc.output_due_on))}</td></tr>
                </tbody>
              </table>
            </div>
          </div>`
          )
          .join("")}
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">📄 Template Resmi Dokumen Hibah (.docx &mdash; ${(catalog.templates || []).length} Berkas)</h3>
          <p class="card-subtitle">Terpisah rapi antara domain Penelitian (${researchTemplates.length} dokumen) dan Pengabdian kepada Masyarakat / PkM (${pkmTemplates.length} dokumen).</p>
        </div>
      </div>
      <div class="grid-2">
        <section class="template-domain-panel research" aria-label="Template Hibah Penelitian">
          <div class="template-domain-header">
            <h4>🔬 Template Hibah Penelitian (${researchTemplates.length} Dokumen)</h4>
            <span class="badge badge-blue">Penelitian</span>
          </div>
          ${renderTemplateDomainTable(researchTemplates)}
        </section>

        <section class="template-domain-panel pkm" aria-label="Template Hibah Pengabdian kepada Masyarakat">
          <div class="template-domain-header">
            <h4>🤝 Template Hibah Pengabdian kepada Masyarakat / PkM (${pkmTemplates.length} Dokumen)</h4>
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

  container.querySelectorAll("[data-apply-gc]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const gcId = Number(btn.getAttribute("data-apply-gc"));
      const gc = (catalog.grant_calls || []).find((g) => Number(g.id) === gcId);
      appState.selectedGrantCallId = gcId;
      appState.proposalDraft = createEmptyProposalDraft(gc, lecturer.profile);
      navigateToMenu("proposal");
    });
  });
}

function renderExecutionPage(container) {
  const { catalog, lecturer } = appState;
  const userHash = lecturer.profile.user_hash;
  const savedExec = loadExecutionReports(userHash);
  const allProjects = [
    ...(lecturer.researches || []).map((r) => ({ ...r, _dom: "Penelitian" })),
    ...(lecturer.pkms || []).map((p) => ({ ...p, _dom: "PkM" })),
  ].sort((a, b) => Number(b.implementation_year || b.proposal_year || 0) - Number(a.implementation_year || a.proposal_year || 0));

  const disbursements = lecturer.disbursements || [];
  const selectedKey = appState.selectedExecKey || (allProjects[0] ? `${allProjects[0].domain}:${allProjects[0].id}` : "");
  const currentProj = allProjects.find((p) => `${p.domain}:${p.id}` === selectedKey) || allProjects[0] || null;

  const activeExecDomain = currentProj?.domain || appState.selectedExecDomain || "research";
  const execTemplates = filterTemplatesByDomain(catalog.templates || [], activeExecDomain).filter(
    (t) => t.stage === "monev_progress" || t.stage === "final_report"
  );

  const entry = (selectedKey && savedExec[selectedKey]) || {
    progress_url: "",
    semhas_url: "",
    final_url: "",
    spj_url: "",
    notes: "",
  };

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">📋 Pelaksanaan, Monev &amp; Laporan Termin</h2>
          <p class="card-subtitle">Pantau pencairan termin 70%/30%, progres 6 tahapan, &amp; catat tautan Google Drive laporan.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm no-print" id="btn-print-exec">🖨️ Cetak Rekap</button>
          <button type="button" class="btn btn-primary btn-sm no-print" id="btn-export-exec">📤 Unduh JSON Pelaksanaan</button>
        </div>
      </div>

      <div class="stepper" style="margin-bottom:16px;">
        <div class="step-box done"><span class="step-num">1</span><span class="step-text"><strong>Kontrak T1 70%</strong><span>Surat Tugas &amp; Kontrak</span></span></div>
        <div class="step-box active"><span class="step-num">2</span><span class="step-text"><strong>Lap. Kemajuan &amp; Monev</strong><span>Monev 4-Luaran</span></span></div>
        <div class="step-box"><span class="step-num">3</span><span class="step-text"><strong>Semhas</strong><span>Paparan Hasil</span></span></div>
        <div class="step-box"><span class="step-num">4</span><span class="step-text"><strong>Lap. Akhir &amp; SPJ</strong><span>Substansi &amp; Keuangan</span></span></div>
        <div class="step-box"><span class="step-num">5</span><span class="step-text"><strong>Verifikasi &amp; T2 30%</strong><span>Validasi Luaran Wajib</span></span></div>
        <div class="step-box"><span class="step-num">6</span><span class="step-text"><strong>Selesai</strong><span>Arsip ASTRA &amp; SINTA</span></span></div>
      </div>

      <div style="padding:10px 12px;border:1px solid var(--border-subtle);border-radius:10px;background:var(--bg-muted);margin-bottom:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
          <span style="font-size:12px;font-weight:700;color:var(--bima-navy);">
            ${activeExecDomain === "pkm" ? "🤝 Template Monev & Laporan Akhir (Domain: PkM)" : "🔬 Template Monev & Laporan Akhir (Domain: Penelitian)"}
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
          ${execTemplates.map((t) => `<a class="btn btn-outline btn-sm" href="${escHtml(t.download_url)}" download>⬇ ${escHtml(t.filename)}</a>`).join("")}
        </div>
      </div>

      ${
        currentProj
          ? `
        <div class="form-group">
          <label class="form-label">Pilih Kegiatan Penelitian / PkM (${allProjects.length})</label>
          <select class="form-select" id="exec-proj-select">
            ${allProjects
              .slice(0, 80)
              .map(
                (pr) => `<option value="${escHtml(pr.domain)}:${pr.id}" ${`${pr.domain}:${pr.id}` === selectedKey ? "selected" : ""}>[${escHtml(pr._dom)} ${escHtml(pr.implementation_year || pr.proposal_year || "-")}] ${escHtml(pr.title.slice(0, 100))}</option>`
              )
              .join("")}
          </select>
        </div>

        <div class="grid-2">
          <div class="form-group">
            <label class="form-label">Tautan Google Drive Laporan Kemajuan (Monev)</label>
            <input type="url" class="form-control" id="exec-progress-url" value="${escHtml(entry.progress_url)}" placeholder="https://drive.google.com/..." />
          </div>
          <div class="form-group">
            <label class="form-label">Tautan Google Drive Materi / Bukti Semhas</label>
            <input type="url" class="form-control" id="exec-semhas-url" value="${escHtml(entry.semhas_url)}" placeholder="https://drive.google.com/..." />
          </div>
          <div class="form-group">
            <label class="form-label">Tautan Google Drive Laporan Akhir</label>
            <input type="url" class="form-control" id="exec-final-url" value="${escHtml(entry.final_url)}" placeholder="https://drive.google.com/..." />
          </div>
          <div class="form-group">
            <label class="form-label">Tautan Google Drive SPJ Keuangan (Termin 1 &amp; 2)</label>
            <input type="url" class="form-control" id="exec-spj-url" value="${escHtml(entry.spj_url)}" placeholder="https://drive.google.com/..." />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Catatan Pelaksanaan / Realisasi Luaran</label>
          <textarea class="form-textarea" id="exec-notes" rows="2">${escHtml(entry.notes)}</textarea>
        </div>
        <button type="button" class="btn btn-primary btn-sm no-print" id="btn-save-exec">💾 Simpan Tautan Pelaksanaan</button>

        ${
          (currentProj.proposal_documents || []).length + (currentProj.reportings || []).length + (currentProj.monitorings || []).length > 0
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
          : `<div class="alert alert-info">Belum ada kegiatan Penelitian/PkM tercatat atas nama Anda.</div>`
      }
    </div>

    <div class="card">
      <div class="card-header">
        <h3 class="card-title">💰 Riwayat Pencairan Termin Dana Hibah (${disbursements.length})</h3>
      </div>
      <div class="table-wrap">
        <table class="mira-table">
          <thead><tr><th>Kegiatan</th><th>Tahap</th><th>Nominal</th><th>Tgl Cair</th><th>Status</th></tr></thead>
          <tbody>
            ${
              disbursements.length === 0
                ? `<tr><td colspan="5" style="color:var(--text-muted);">Belum ada catatan pencairan termin di database LP2M.</td></tr>`
                : disbursements
                    .map(
                      (d) => `<tr><td><b>${escHtml(d.project_title)}</b><div style="font-size:11.5px;color:var(--text-muted);">${escHtml(d.project_source_id)}</div></td><td>${escHtml(d.stage_label)}</td><td><b>${escHtml(formatIdr(d.amount))}</b></td><td>${escHtml(d.disbursed_on || d.scheduled_on || "-")}</td><td><span class="badge badge-green">${escHtml(d.status || "recorded")}</span></td></tr>`
                    )
                    .join("")
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  container.querySelectorAll("[data-exec-dom]").forEach((btn) => {
    btn.addEventListener("click", () => {
      appState.selectedExecDomain = btn.getAttribute("data-exec-dom");
      renderExecutionPage(container);
    });
  });

  container.querySelector("#exec-proj-select")?.addEventListener("change", (e) => {
    appState.selectedExecKey = e.target.value;
    renderExecutionPage(container);
  });

  container.querySelector("#btn-save-exec")?.addEventListener("click", () => {
    if (!selectedKey) return;
    const next = {
      progress_url: container.querySelector("#exec-progress-url")?.value?.trim() || "",
      semhas_url: container.querySelector("#exec-semhas-url")?.value?.trim() || "",
      final_url: container.querySelector("#exec-final-url")?.value?.trim() || "",
      spj_url: container.querySelector("#exec-spj-url")?.value?.trim() || "",
      notes: container.querySelector("#exec-notes")?.value?.trim() || "",
      updated_at: new Date().toISOString(),
    };
    for (const [lbl, u] of [
      ["Laporan Kemajuan", next.progress_url],
      ["Materi Semhas", next.semhas_url],
      ["Laporan Akhir", next.final_url],
      ["SPJ Keuangan", next.spj_url],
    ]) {
      if (u && !safeHref(u)) {
        showToast(`URL ${lbl} harus diawali https:// atau http://.`, true);
        return;
      }
    }
    savedExec[selectedKey] = next;
    saveExecutionReports(userHash, savedExec);
    showToast("Tautan laporan pelaksanaan tersimpan di browser.");
  });

  container.querySelector("#btn-print-exec")?.addEventListener("click", () => globalThis.print());

  container.querySelector("#btn-export-exec")?.addEventListener("click", () => {
    downloadJson(`mira_pelaksanaan_${lecturer.profile.key}.json`, {
      schema_version: "1.0",
      kind: "mira_execution_report_bundle",
      exported_at: new Date().toISOString(),
      lecturer: { key: lecturer.profile.key, name: lecturer.profile.display_name },
      reports: loadExecutionReports(userHash),
    });
    showToast("JSON Pelaksanaan berhasil diunduh.");
  });
}

function navigateToMenu(menuId) {
  appState.activeMenu = menuId;
  appState.sidebarOpen = false;
  document.getElementById("mira-sidebar")?.classList.remove("open");
  const targetHash = MENU_TO_HASH[menuId];
  if (targetHash && globalThis.location && globalThis.location.hash !== targetHash) {
    globalThis.location.hash = targetHash;
  }
  renderActiveContent();
}

function renderActiveContent() {
  const mainEl = document.getElementById("mira-main-content");
  const titleEl = document.getElementById("mira-topbar-title");
  if (!mainEl) return;

  document.querySelectorAll("[data-nav-menu]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-nav-menu") === appState.activeMenu);
  });

  const titles = {
    dashboard: "Dashboard Dosen & Gelombang Hibah TA 2026/2027",
    admin: "Panel Admin LP2M — Penugasan Peran & Sync GitHub",
    proposal: "Usulan Hibah Penelitian & PkM (Wizard 4-Langkah BIMA)",
    linker: "Tautan Penelitian / PkM ↔ Publikasi & HKI",
    execution: "Pelaksanaan, Monev & Laporan Termin",
    reviewer: "Penilaian Reviewer (Skala 1–7 BIMA)",
    validator: "Validasi / Desk Eval Proposal",
    password: "Akun & Ganti Kata Sandi Mandiri",
  };
  if (titleEl) {
    titleEl.textContent = titles[appState.activeMenu] || "Portal Hibah MIRA";
  }

  const ctx = {
    authAdapter,
    catalog: appState.catalog,
    lecturer: appState.lecturer,
    state: appState,
    onToast: showToast,
    downloadJson,
    onRefreshCatalog: async () => {
      await fetchCatalog(true);
    },
  };

  if (appState.activeMenu === "dashboard") {
    renderDashboardPage(mainEl);
  } else if (appState.activeMenu === "admin") {
    renderAdminPage(mainEl, ctx);
  } else if (appState.activeMenu === "proposal") {
    renderProposalPage(mainEl, ctx);
  } else if (appState.activeMenu === "linker") {
    renderOutputLinkerPage(mainEl, ctx);
  } else if (appState.activeMenu === "execution") {
    renderExecutionPage(mainEl);
  } else if (appState.activeMenu === "reviewer") {
    renderReviewerPage(mainEl, ctx);
  } else if (appState.activeMenu === "validator") {
    renderValidatorPage(mainEl, ctx);
  } else if (appState.activeMenu === "password") {
    if (authAdapter.isAdmin()) {
      mainEl.innerHTML = `
        <div class="card">
          <div class="card-header">
            <h2 class="card-title">🔑 Akun Admin LP2M</h2>
            <span class="badge badge-green">✓ Sesi Resmi Admin LP2M</span>
          </div>
          <div class="alert alert-info" style="margin-bottom:0;">
            Akun <code>admin_lp2m</code> menggunakan kredensial sinkron dengan <b>VEGA Web</b>.
            Untuk menerapkan berkas token ganti password dosen (<code>.json</code>), gunakan menu <b>🛠️ Panel Admin LP2M</b>.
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

  const menus = [
    { id: "admin", icon: "🛠️", label: "Panel Admin LP2M", visible: isAdmin },
    { id: "dashboard", icon: "🏠", label: "Dashboard", visible: true },
    { id: "proposal", icon: "📝", label: "Usulan Hibah (Riset & PkM)", visible: true },
    { id: "linker", icon: "🔗", label: "Tautan Riset ↔ Publikasi", visible: true },
    { id: "execution", icon: "📋", label: "Pelaksanaan, Monev & Laporan", visible: true },
    { id: "reviewer", icon: "⚖️", label: "Penilaian Reviewer", visible: canReview },
    { id: "validator", icon: "🛡️", label: "Validasi / Desk Eval", visible: canValidate },
    { id: "password", icon: "🔑", label: "Akun & Ganti Password", visible: true },
  ];

  root.innerHTML = `
    <div class="mira-shell">
      <aside class="mira-sidebar ${appState.sidebarOpen ? "open" : ""}" id="mira-sidebar">
        <div class="sidebar-brand">
          <img src="assets/mira-emblem.png" alt="MIRA" width="38" height="38" class="mira-emblem-img" />
          <div class="sidebar-brand-text">
            <strong>MIRA</strong>
            <span>Management of Institutional Research &amp; Academic-grants</span>
          </div>
        </div>

        <div class="sidebar-user-mini">
          <div class="name">${escHtml(p.display_name || p.name)}</div>
          <div class="meta">${escHtml(p.prodi || "-")} &bull; ${escHtml(p.fakultas || "-")}</div>
        </div>

        <nav class="sidebar-nav" aria-label="Menu Utama MIRA">
          ${menus
            .map(
              (m) => `
            <button type="button" class="nav-item ${appState.activeMenu === m.id ? "active" : ""}" data-nav-menu="${m.id}" ${m.visible ? "" : 'hidden aria-hidden="true"'}>
              <span>${m.icon}</span><span>${escHtml(m.label)}</span>
            </button>`
            )
            .join("")}
        </nav>

        <div class="sidebar-footer">
          <div class="ecosystem-mini-links">
            ${safeHref(eco.vega) ? `<a href="${escHtml(eco.vega)}" target="_blank" rel="noopener noreferrer">VEGA</a>` : ""}
            ${safeHref(eco.lyra) ? `<a href="${escHtml(eco.lyra)}" target="_blank" rel="noopener noreferrer">LYRA</a>` : ""}
            ${safeHref(eco.astra) ? `<a href="${escHtml(eco.astra)}" target="_blank" rel="noopener noreferrer">ASTRA</a>` : ""}
          </div>
          <button type="button" class="btn btn-outline btn-sm btn-block" id="btn-mira-logout">🚪 Keluar Akun</button>
        </div>
      </aside>

      <div class="mira-main-wrap">
        <header class="mira-topbar">
          <div class="topbar-left">
            <button type="button" class="mobile-menu-btn" id="btn-mobile-menu">☰ Menu</button>
            <div>
              <div class="topbar-title" id="mira-topbar-title">Dashboard Dosen</div>
              <div class="topbar-sub">LP2M Institut Teknologi dan Bisnis Asia Malang &bull; Terhubung VEGA &amp; LYRA</div>
            </div>
          </div>
          <div class="topbar-right">
            <span class="badge badge-gold">SINTA 3Yr: ${escHtml(formatNum(appState.lecturer.vega_track_record?.sinta_score_3yr))}</span>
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
    appState.sidebarOpen = !appState.sidebarOpen;
    root.querySelector("#mira-sidebar")?.classList.toggle("open", appState.sidebarOpen);
  });

  root.querySelector("#btn-mira-logout")?.addEventListener("click", () => {
    authAdapter.logout();
    appState.lecturer = null;
    appState.proposalDraft = null;
    renderApp();
  });

  const fromHash = resolveMenuFromHash(globalThis.location?.hash || "");
  if (fromHash) {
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
    renderApp();
  } catch (err) {
    authAdapter.logout();
    renderLoginScreen(root, err.message || "Sesi berakhir, silakan masuk kembali.");
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => {
    if (!authAdapter.isAuthenticated() || !appState.lecturer) return;
    const target = resolveMenuFromHash(window.location.hash);
    if (target && target !== appState.activeMenu) {
      appState.activeMenu = target;
      renderActiveContent();
    }
  });
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", boot);
}