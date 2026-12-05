/**
 * MIRA Web 4-Step BIMA-Style Proposal Wizard (#/usulan).
 * Pure ESM, zero node_modules. Produces schema_version "1.0" / kind "mira_proposal_submission".
 */

import {
  checkJournalQuality,
  fetchLyraReferenceCache,
  getCachedLyraMemory,
  mapLyraToTargetOutputType,
  renderLyraGateResultHtml,
  searchJournalCandidates,
} from "./lyra-gate.js";

export const PROPOSAL_DRAFTS_KEY_PREFIX = "mira_proposal_drafts_v1:";
export const PROPOSAL_SCHEMA_VERSION = "1.0";
export const PROPOSAL_SUBMISSION_KIND = "mira_proposal_submission";

export const RAB_CATEGORIES = [
  "Bahan Habis Pakai & Material Riset",
  "Pengumpulan Data & Survei Lapangan",
  "Analisis Laboratorium / Pengujian",
  "Perjalanan & Transportasi Lapangan",
  "Publikasi Ilmiah & HKI",
  "Pelaporan & Diseminasi Hasil",
];

export const TARGET_OUTPUT_TYPES = [
  "Jurnal Internasional Bereputasi (Scopus Q1)",
  "Jurnal Internasional Bereputasi (Scopus Q2)",
  "Jurnal Internasional Bereputasi (Scopus Q3)",
  "Jurnal Internasional Bereputasi (Scopus Q4)",
  "Jurnal / Prosiding Internasional Terindeks Scopus",
  "Jurnal Nasional Terakreditasi SINTA 1–2",
  "Jurnal Nasional Terakreditasi SINTA 3–4",
  "Jurnal Nasional Terakreditasi SINTA 5–6",
  "Jurnal Internasional / Open Access (DOAJ)",
  "Prosiding Seminar Internasional / Nasional",
  "Hak Kekayaan Intelektual (HKI / Paten Sederhana)",
  "Buku Ajar / Monograf Ber-ISBN",
  "Teknologi Tepat Guna / Produk Terapan Mitra",
];

export function escHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function safeHref(url) {
  const s = String(url ?? "").trim();
  if (!s) return null;
  try {
    const parsed = new URL(s);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

export function formatIdr(val) {
  const n = Math.round(Number(val || 0));
  if (!Number.isFinite(n)) return "Rp 0";
  return `Rp ${n.toLocaleString("id-ID")}`;
}

export function filterTaxonomiesByParent(flatTaxonomies = [], level = "rumpun", parentId = null) {
  return (flatTaxonomies || []).filter((t) => {
    if (!t || t.is_active === false) return false;
    if (t.level !== level) return false;
    if (level === "rumpun") return t.parent_id == null;
    return Number(t.parent_id) === Number(parentId);
  });
}

export function filterTemplatesByDomain(templates = [], domain = "research") {
  const dom = String(domain || "research").toLowerCase();
  return (templates || []).filter((t) => String(t?.domain || "").toLowerCase() === dom);
}

export function computeRabTotal(rabItems = []) {
  return (rabItems || []).reduce((acc, item) => {
    const vol = Number(item?.volume || 0);
    const price = Number(item?.unit_price_idr || 0);
    if (!Number.isFinite(vol) || !Number.isFinite(price) || vol < 0 || price < 0) return acc;
    return acc + Math.round(vol * price);
  }, 0);
}

export function applyLyraResultToProposalDraft(draft, lyraResult) {
  if (!draft) return draft;
  draft.lyra_result = lyraResult || null;
  draft.lyra_suggestions = Array.isArray(lyraResult?.candidates) ? lyraResult.candidates : [];

  if (!lyraResult || !lyraResult.matched) {
    draft.lyra_autofill_notice = "";
    return draft;
  }

  // Always auto-fill ISSN from LYRA (including DISCONTINUED for transparency)
  if (lyraResult.issn) {
    draft.target_journal_issn = lyraResult.issn;
    draft._issnAutoFilled = true;
  }
  if (lyraResult.title) {
    draft.target_journal_title = lyraResult.title;
  }

  if (lyraResult.discontinued) {
    draft.lyra_autofill_notice = "";
    return draft;
  }

  const mappedOutput = mapLyraToTargetOutputType(lyraResult);
  if (mappedOutput) {
    draft.target_output_type = mappedOutput;
    draft.lyra_autofill_notice = `✓ ISSN (${lyraResult.issn || "-"}) & Target Luaran Wajib ("${mappedOutput}") telah diisi otomatis dari LYRA.`;
  } else {
    draft.lyra_autofill_notice = `✓ ISSN (${lyraResult.issn || "-"}) telah diisi otomatis dari LYRA.`;
  }
  return draft;
}

export function createEmptyProposalDraft(grantCall = null, lecturerProfile = null) {
  const gc = grantCall || { id: 1, code: "NOVA-RES-2026-1", domain: "research", min_students: 2, max_budget_idr: 7000000 };
  const nowYear = new Date().getFullYear();
  return {
    submission_id: `prop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    step: 1,
    grant_call_id: Number(gc.id),
    grant_call_code: gc.code || "",
    domain: gc.domain || "research",
    title: "",
    abstract_text: "",
    keywords: "",
    rumpun_id: "",
    pohon_id: "",
    science_taxonomy_id: "",
    tkt_level: 3,
    sdg_primary: "SDG 4 - Pendidikan Berkualitas",
    partner_name: "",
    proposal_year: nowYear,
    implementation_year: nowYear + 1,
    leader: {
      person_id: lecturerProfile?.person_id || null,
      key: lecturerProfile?.key || "",
      user_hash: lecturerProfile?.user_hash || "",
      name: lecturerProfile?.display_name || lecturerProfile?.name || "",
      prodi: lecturerProfile?.prodi || "",
      fakultas: lecturerProfile?.fakultas || "",
      sinta_id: lecturerProfile?.sinta_id || "",
    },
    co_lecturers: [],
    students: [
      { nim: "", name: "", prodi: lecturerProfile?.prodi || "" },
      { nim: "", name: "", prodi: lecturerProfile?.prodi || "" },
    ],
    rab_items: [
      {
        category: RAB_CATEGORIES[0],
        item_name: "Bahan Penelitian & Pengolahan Data",
        volume: 1,
        unit: "paket",
        unit_price_idr: 2500000,
        notes: "",
      },
    ],
    target_output_type: TARGET_OUTPUT_TYPES[5],
    target_journal_title: "",
    target_journal_issn: "",
    lyra_result: null,
    lyra_suggestions: [],
    lyra_autofill_notice: "",
    proposal_pdf_url: "",
    commitment_pdf_url: "",
    updated_at: new Date().toISOString(),
  };
}

export function loadProposalDrafts(userHash, storage = globalThis.localStorage) {
  if (!storage || !userHash) return [];
  try {
    const raw = storage.getItem(`${PROPOSAL_DRAFTS_KEY_PREFIX}${userHash}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveProposalDrafts(userHash, drafts, storage = globalThis.localStorage) {
  if (!storage || !userHash) return false;
  try {
    storage.setItem(`${PROPOSAL_DRAFTS_KEY_PREFIX}${userHash}`, JSON.stringify(drafts));
    return true;
  } catch {
    return false;
  }
}

export function upsertProposalDraft(userHash, draft, storage = globalThis.localStorage) {
  const list = loadProposalDrafts(userHash, storage);
  const next = { ...draft, updated_at: new Date().toISOString() };
  const idx = list.findIndex((d) => d.submission_id === next.submission_id);
  if (idx >= 0) {
    list[idx] = next;
  } else {
    list.unshift(next);
  }
  saveProposalDrafts(userHash, list, storage);
  return list;
}

export function deleteProposalDraft(userHash, submissionId, storage = globalThis.localStorage) {
  const list = loadProposalDrafts(userHash, storage).filter((d) => d.submission_id !== submissionId);
  saveProposalDrafts(userHash, list, storage);
  return list;
}

export function validateProposalDraft(draft, grantCall, lyraResultOverride = null) {
  const errors = [];
  const warnings = [];
  const gc = grantCall || {};
  const title = String(draft?.title || "").trim();
  const abs = String(draft?.abstract_text || "").trim();

  if (title.length < 10) errors.push("Judul usulan minimal 10 karakter.");
  if (abs.length < 20) errors.push("Abstrak usulan minimal 20 karakter.");
  if (!draft?.science_taxonomy_id) errors.push("Taksonomi keilmuan 3-tingkat (hingga Cabang Ilmu) wajib dipilih.");
  if (Number(gc.requires_partner) === 1 && !String(draft?.partner_name || "").trim()) {
    errors.push("Skema PkM mensyaratkan Mitra Sasaran wajib diisi.");
  }

  const validStudents = (draft?.students || []).filter(
    (s) => String(s?.nim || "").trim() && String(s?.name || "").trim()
  );
  const minStu = Number(gc.min_students || 0);
  if (validStudents.length < minStu) {
    errors.push(`Minimal ${minStu} mahasiswa aktif (NIM & Nama lengkap wajib diisi; baru ${validStudents.length}).`);
  }

  const rabItems = draft?.rab_items || [];
  if (rabItems.length === 0) errors.push("RAB wajib memiliki minimal 1 item anggaran.");
  for (let i = 0; i < rabItems.length; i += 1) {
    const it = rabItems[i];
    if (!String(it?.item_name || "").trim() || Number(it?.volume || 0) <= 0 || Number(it?.unit_price_idr || 0) < 0) {
      errors.push(`Item RAB #${i + 1} belum lengkap atau bernilai negatif.`);
    }
  }
  const totalRab = computeRabTotal(rabItems);
  const maxBudget = Number(gc.max_budget_idr || 0);
  if (totalRab <= 0) {
    errors.push("Total RAB harus lebih besar dari Rp 0.");
  }
  if (maxBudget > 0 && totalRab > maxBudget) {
    errors.push(
      `Total RAB (${formatIdr(totalRab)}) melebihi pagu maksimal (${formatIdr(maxBudget)}). Kurangi rincian anggaran.`
    );
  }

  const lyraRes = lyraResultOverride || draft?.lyra_result || null;
  if (lyraRes?.discontinued || String(lyraRes?.scopus_status || "").toLowerCase() === "discontinued") {
    errors.push("⚠️ DISCONTINUED_BLOCK — DIBLOKIR LYRA GATE: Jurnal target berstatus Scopus DISCONTINUED. Pilih jurnal lain yang aktif.");
  } else if (!lyraRes?.checked && String(draft?.target_journal_title || draft?.target_journal_issn || "").trim()) {
    warnings.push("Disarankan menjalankan 'Cek Mutu di LYRA' sebelum ekspor final.");
  }

  if (!safeHref(draft?.proposal_pdf_url)) {
    errors.push("Tautan PDF Proposal (Google Drive / URL https://) wajib valid.");
  }
  if (!safeHref(draft?.commitment_pdf_url)) {
    errors.push("Tautan Surat Pernyataan Ketua (URL https://) wajib valid.");
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    total_rab: totalRab,
    max_budget: maxBudget,
    valid_students: validStudents.length,
  };
}

export function buildProposalSubmissionPayload(draft, grantCall, lecturerProfile = null) {
  const lyra = draft?.lyra_result || {};
  const valid = validateProposalDraft(draft, grantCall, lyra);
  if (!valid.ok) {
    throw new Error(valid.errors.join(" | "));
  }
  const totalRab = computeRabTotal(draft.rab_items);
  return {
    schema_version: PROPOSAL_SCHEMA_VERSION,
    kind: PROPOSAL_SUBMISSION_KIND,
    exported_at: new Date().toISOString(),
    proposal: {
      submission_id: draft.submission_id,
      grant_call_id: Number(grantCall?.id || draft.grant_call_id),
      grant_call_code: grantCall?.code || draft.grant_call_code || "",
      domain: grantCall?.domain || draft.domain || "research",
      title: String(draft.title || "").trim(),
      abstract_text: String(draft.abstract_text || "").trim(),
      keywords: String(draft.keywords || "").trim(),
      science_taxonomy_id: Number(draft.science_taxonomy_id),
      tkt_level: Number(draft.tkt_level || 1),
      sdg_primary: String(draft.sdg_primary || "").trim(),
      partner_name: String(draft.partner_name || "").trim(),
      proposal_year: Number(draft.proposal_year || new Date().getFullYear()),
      implementation_year: Number(draft.implementation_year || new Date().getFullYear() + 1),
      leader: {
        person_id: lecturerProfile?.person_id ?? draft.leader?.person_id ?? null,
        key: lecturerProfile?.key ?? draft.leader?.key ?? "",
        name: lecturerProfile?.display_name || lecturerProfile?.name || draft.leader?.name || "",
        sinta_id: lecturerProfile?.sinta_id || draft.leader?.sinta_id || "",
      },
      co_lecturers: (draft.co_lecturers || []).map((m) => ({
        key: m.key || "",
        name: m.name || "",
        sinta_id: m.sinta_id || "",
      })),
      students: (draft.students || [])
        .filter((s) => String(s?.nim || "").trim() && String(s?.name || "").trim())
        .map((s) => ({
          nim: String(s.nim).trim(),
          name: String(s.name).trim(),
          prodi: String(s.prodi || "").trim(),
        })),
      rab_items: (draft.rab_items || []).map((it, idx) => ({
        sequence: idx + 1,
        category: String(it.category || ""),
        item_name: String(it.item_name || "").trim(),
        volume: Number(it.volume || 0),
        unit: String(it.unit || "paket").trim(),
        unit_price_idr: Math.round(Number(it.unit_price_idr || 0)),
        subtotal_idr: Math.round(Number(it.volume || 0) * Number(it.unit_price_idr || 0)),
        notes: String(it.notes || "").trim(),
      })),
      total_rab_idr: totalRab,
      target_output_type: String(draft.target_output_type || ""),
      target_journal_title: String(draft.target_journal_title || lyra.title || "").trim(),
      target_journal_issn: String(lyra.issn || draft.target_journal_issn || "").trim(),
      target_journal_lyra_status: String(lyra.scopus_status || "").trim(),
      target_journal_discontinued: Boolean(lyra.discontinued),
      proposal_pdf_url: safeHref(draft.proposal_pdf_url) || "",
      commitment_pdf_url: safeHref(draft.commitment_pdf_url) || "",
    },
  };
}

export function buildPrintableProposalHtml(draft, grantCall, catalog = {}) {
  const flatTax = catalog?.taxonomies?.flat || [];
  const taxNode = flatTax.find((t) => Number(t.id) === Number(draft?.science_taxonomy_id));
  const totalRab = computeRabTotal(draft?.rab_items || []);
  const rabRows = (draft?.rab_items || [])
    .map(
      (it, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${escHtml(it.category)}</td>
        <td>${escHtml(it.item_name)}</td>
        <td>${escHtml(it.volume)} ${escHtml(it.unit)}</td>
        <td>${escHtml(formatIdr(it.unit_price_idr))}</td>
        <td><b>${escHtml(formatIdr(Number(it.volume || 0) * Number(it.unit_price_idr || 0)))}</b></td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8" />
    <title>Ringkasan Usulan MIRA — ${escHtml(draft?.title || "Draft")}</title>
    <style>
      body{font-family:Segoe UI,Arial,sans-serif;font-size:12.5px;color:#0f172a;padding:24px;max-width:860px;margin:0 auto;}
      h1{font-size:18px;color:#1e3a8a;margin:0 0 4px;}
      .sub{color:#475569;margin-bottom:16px;border-bottom:2px solid #f59e0b;padding-bottom:8px;}
      table{width:100%;border-collapse:collapse;margin:10px 0 18px;}
      th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;}
      th{background:#f1f5f9;}
      @media print{.no-print{display:none;}}
    </style></head><body>
    <div class="no-print" style="margin-bottom:14px;"><button onclick="window.print()">🖨️ Cetak / Simpan PDF</button></div>
    <h1>RINGKASAN USULAN HIBAH MIRA — LP2M ITB ASIA MALANG</h1>
    <div class="sub">Skema: <b>${escHtml(grantCall?.title || draft?.grant_call_code)}</b> | ID Draft: ${escHtml(draft?.submission_id)}</div>
    <table>
      <tr><th width="220">Judul Usulan</th><td><b>${escHtml(draft?.title)}</b></td></tr>
      <tr><th>Ketua Pengusul</th><td>${escHtml(draft?.leader?.name)} (${escHtml(draft?.leader?.prodi)} &bull; ${escHtml(draft?.leader?.fakultas)})</td></tr>
      <tr><th>Cabang Keilmuan</th><td>${escHtml(taxNode ? `${taxNode.code} — ${taxNode.name}` : "-")}</td></tr>
      <tr><th>TKT / SDG</th><td>TKT ${escHtml(draft?.tkt_level)} &bull; ${escHtml(draft?.sdg_primary)}</td></tr>
      <tr><th>Mitra Sasaran</th><td>${escHtml(draft?.partner_name || "-")}</td></tr>
      <tr><th>Abstrak</th><td>${escHtml(draft?.abstract_text)}</td></tr>
      <tr><th>Target Luaran</th><td>${escHtml(draft?.target_output_type)} ${draft?.target_journal_title ? `(${escHtml(draft.target_journal_title)}${draft?.target_journal_issn ? `, ISSN ${escHtml(draft.target_journal_issn)}` : ""})` : ""}</td></tr>
    </table>
    <h3>Rencana Anggaran Biaya (Total: ${escHtml(formatIdr(totalRab))} / Pagu: ${escHtml(formatIdr(grantCall?.max_budget_idr))})</h3>
    <table><thead><tr><th>No</th><th>Kategori</th><th>Uraian</th><th>Vol</th><th>Harga Satuan</th><th>Subtotal</th></tr></thead><tbody>${rabRows}</tbody></table>
  </body></html>`;
}

function renderSuggestionsHtml(suggestions = []) {
  if (!suggestions || suggestions.length === 0) return "";
  return `
    <div class="lyra-suggestions-dropdown" id="lyra-suggestions-dropdown" role="listbox" aria-label="Saran Jurnal LYRA">
      ${suggestions
        .map(
          (c) => `
        <button type="button" class="lyra-suggestion-item" data-pick-lyra-issn="${escHtml(c.issn)}">
          <span>
            <strong>${escHtml(c.title)}</strong>
            <span style="display:block;font-size:11.5px;color:var(--text-muted);">ISSN: ${escHtml(c.issn)} &bull; ${escHtml(c.scopus_status || "-")}${c.quartile ? ` &bull; ${escHtml(c.quartile)}` : ""}${c.sinta_rank ? ` &bull; SINTA ${escHtml(c.sinta_rank)}` : ""}</span>
          </span>
          <span class="badge ${c.discontinued ? "badge-red" : "badge-blue"}">${c.discontinued ? "DISCONTINUED" : "Pilih &rarr;"}</span>
        </button>`
        )
        .join("")}
    </div>
  `;
}

export function renderProposalPage(container, ctx) {
  const { catalog, lecturer, state, onToast, downloadJson } = ctx;
  const grantCalls = catalog?.grant_calls || [];
  const flatTax = catalog?.taxonomies?.flat || [];
  const lecturersDir = catalog?.lecturers_directory || [];
  const userHash = lecturer?.profile?.user_hash || "";

  if (!state.proposalDraft) {
    const gc = grantCalls.find((g) => Number(g.id) === Number(state.selectedGrantCallId)) || grantCalls[0];
    state.proposalDraft = createEmptyProposalDraft(gc, lecturer.profile);
  }
  const draft = state.proposalDraft;
  const currentGc = grantCalls.find((g) => Number(g.id) === Number(draft.grant_call_id)) || grantCalls[0];
  const activeDomain = currentGc?.domain || draft.domain || "research";
  const domainTemplates = filterTemplatesByDomain(catalog?.templates || [], activeDomain);
  const savedDrafts = loadProposalDrafts(userHash);

  const totalRab = computeRabTotal(draft.rab_items);
  const maxBudget = Number(currentGc?.max_budget_idr || 7000000);
  const pct = maxBudget > 0 ? Math.min(100, Math.round((totalRab / maxBudget) * 100)) : 0;
  const overBudget = totalRab > maxBudget;
  const valRes = validateProposalDraft(draft, currentGc);

  const rumpunList = filterTaxonomiesByParent(flatTax, "rumpun");
  const pohonList = draft.rumpun_id ? filterTaxonomiesByParent(flatTax, "pohon", draft.rumpun_id) : [];
  const cabangList = draft.pohon_id ? filterTaxonomiesByParent(flatTax, "cabang", draft.pohon_id) : [];

  const historyItems = [
    ...(lecturer.researches || []).map((r) => ({ ...r, _dom: "Penelitian" })),
    ...(lecturer.pkms || []).map((p) => ({ ...p, _dom: "PkM" })),
  ].sort((a, b) => Number(b.implementation_year || b.proposal_year || 0) - Number(a.implementation_year || a.proposal_year || 0));

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">📝 Wizard Usulan Hibah Baru (Gaya BIMA Kemdiktisaintek)</h2>
          <p class="card-subtitle">Lengkapi 4 tahapan usulan, cek pagu RAB real-time, &amp; verifikasi mutu jurnal target di LYRA Live.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-new-draft">+ Buat Draft Baru</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-save-draft">💾 Simpan Draft</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-print-proposal">🖨️ Cetak PDF Ringkasan</button>
          <button type="button" class="btn btn-primary btn-sm" id="btn-export-proposal" ${valRes.ok ? "" : "disabled"}>📤 Unduh JSON Usulan untuk LP2M</button>
        </div>
      </div>

      <div style="padding:10px 12px;border:1px solid var(--border-subtle);border-radius:10px;background:var(--bg-muted);margin-bottom:14px;">
        <div style="font-size:12px;font-weight:700;color:var(--bima-navy);margin-bottom:6px;">
          ${activeDomain === "pkm" ? "🤝 Pintasan Template Resmi PkM (5 Dokumen)" : "🔬 Pintasan Template Resmi Penelitian (5 Dokumen)"}
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${domainTemplates
            .map((t) => `<a class="btn btn-outline btn-sm" href="${escHtml(t.download_url)}" download>⬇ ${escHtml(t.filename)}</a>`)
            .join("")}
        </div>
      </div>

      <div class="stepper" style="margin-bottom:18px;">
        ${[
          [1, "Identitas & Taksonomi", "Skema, Judul, 3-Tingkat"],
          [2, "Tim & Mahasiswa", `Min. ${currentGc?.min_students || 2} Mahasiswa`],
          [3, "RAB Terstruktur", `Maks. ${formatIdr(maxBudget)}`],
          [4, "Luaran & LYRA Gate", "Cek Scopus/SINTA/DOAJ"],
        ]
          .map(
            ([num, lbl, sub]) => `
          <button type="button" class="step-box ${draft.step === num ? "active" : draft.step > num ? "done" : ""}" data-wiz-step="${num}" style="cursor:pointer;text-align:left;">
            <span class="step-num">${num}</span>
            <span class="step-text"><strong>${escHtml(lbl)}</strong><span>${escHtml(sub)}</span></span>
          </button>`
          )
          .join("")}
      </div>

      ${
        !valRes.ok
          ? `<div class="alert alert-warn"><b>Checklist Kelayakan Submit (${valRes.errors.length} catatan):</b><ul style="margin:6px 0 0 18px;">${valRes.errors.map((e) => `<li>${escHtml(e)}</li>`).join("")}</ul></div>`
          : `<div class="alert alert-success">✓ Seluruh syarat usulan terpenuhi (termasuk pagu RAB, jumlah mahasiswa, dan LYRA Gate). Siap unduh JSON untuk LP2M!</div>`
      }

      ${
        draft.step === 1
          ? `
        <div class="grid-2">
          <div class="form-group">
            <label class="form-label">Gelombang Hibah (GrantCall)</label>
            <select class="form-select" id="wiz-grant-call">
              ${grantCalls
                .map(
                  (g) => `<option value="${g.id}" ${Number(g.id) === Number(draft.grant_call_id) ? "selected" : ""}>[${escHtml(g.domain.toUpperCase())}] ${escHtml(g.title)} (Pagu ${escHtml(formatIdr(g.max_budget_idr))})</option>`
                )
                .join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Skema &amp; Ketentuan</label>
            <div class="alert alert-info" style="margin:0;padding:8px 12px;">
              Domain: <b>${escHtml(currentGc?.domain === "pkm" ? "Pengabdian (PkM)" : "Penelitian")}</b> &bull;
              Min. Mahasiswa: <b>${escHtml(currentGc?.min_students)}</b> &bull;
              ${Number(currentGc?.requires_partner) === 1 ? "<b>Wajib Mitra Sasaran</b>" : "Mitra Opsional"}
            </div>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Judul Usulan *</label>
          <input type="text" class="form-control" id="wiz-title" value="${escHtml(draft.title)}" placeholder="Masukkan judul penelitian/pengabdian yang jelas dan spesifik..." />
        </div>
        <div class="form-group">
          <label class="form-label">Abstrak Ringkas *</label>
          <textarea class="form-textarea" id="wiz-abstract" rows="3" placeholder="Ringkasan latar belakang, metode, dan target luaran...">${escHtml(draft.abstract_text)}</textarea>
        </div>
        <div class="grid-3">
          <div class="form-group">
            <label class="form-label">Taksonomi 1: Rumpun Ilmu *</label>
            <select class="form-select" id="wiz-rumpun">
              <option value="">-- Pilih Rumpun --</option>
              ${rumpunList.map((r) => `<option value="${r.id}" ${String(r.id) === String(draft.rumpun_id) ? "selected" : ""}>${escHtml(r.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Taksonomi 2: Pohon Ilmu *</label>
            <select class="form-select" id="wiz-pohon" ${!draft.rumpun_id ? "disabled" : ""}>
              <option value="">-- Pilih Pohon --</option>
              ${pohonList.map((p) => `<option value="${p.id}" ${String(p.id) === String(draft.pohon_id) ? "selected" : ""}>${escHtml(p.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">Taksonomi 3: Cabang Ilmu *</label>
            <select class="form-select" id="wiz-cabang" ${!draft.pohon_id ? "disabled" : ""}>
              <option value="">-- Pilih Cabang --</option>
              ${cabangList.map((c) => `<option value="${c.id}" ${String(c.id) === String(draft.science_taxonomy_id) ? "selected" : ""}>${escHtml(c.name)}</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="grid-3">
          <div class="form-group">
            <label class="form-label">Kata Kunci (dipisah koma)</label>
            <input type="text" class="form-control" id="wiz-keywords" value="${escHtml(draft.keywords)}" placeholder="misal: UMKM, literasi digital, NLP" />
          </div>
          <div class="form-group">
            <label class="form-label">Target TKT (1–9)</label>
            <input type="number" min="1" max="9" class="form-control" id="wiz-tkt" value="${escHtml(draft.tkt_level)}" />
          </div>
          <div class="form-group">
            <label class="form-label">SDG Utama</label>
            <input type="text" class="form-control" id="wiz-sdg" value="${escHtml(draft.sdg_primary)}" />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label">Nama Mitra Sasaran ${Number(currentGc?.requires_partner) === 1 ? "*" : "(Opsional)"}</label>
          <input type="text" class="form-control" id="wiz-partner" value="${escHtml(draft.partner_name)}" placeholder="Nama UMKM / Sekolah / Desa / Instansi Mitra" />
        </div>`
          : draft.step === 2
            ? `
        <div class="alert alert-info">
          <b>Ketua Pengusul (Otomatis):</b> ${escHtml(draft.leader.name)} &bull; ${escHtml(draft.leader.prodi)} (${escHtml(draft.leader.fakultas)})
        </div>
        <div class="grid-2">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <strong>Anggota Dosen (Opsional)</strong>
            </div>
            <div style="display:flex;gap:8px;margin-bottom:10px;">
              <select class="form-select" id="wiz-add-lecturer-sel">
                <option value="">-- Pilih Dosen ITB Asia --</option>
                ${lecturersDir
                  .filter((l) => l.key !== lecturer.profile.key)
                  .map((l) => `<option value="${escHtml(l.key)}">${escHtml(l.name)} (${escHtml(l.prodi)})</option>`)
                  .join("")}
              </select>
              <button type="button" class="btn btn-outline btn-sm" id="btn-add-co-lecturer">+ Tambah</button>
            </div>
            <div class="table-wrap">
              <table class="mira-table"><thead><tr><th>Nama Anggota</th><th>Prodi</th><th>Aksi</th></tr></thead><tbody>
                ${
                  draft.co_lecturers.length === 0
                    ? `<tr><td colspan="3" style="color:var(--text-muted);">Belum ada anggota dosen tambahan.</td></tr>`
                    : draft.co_lecturers
                        .map(
                          (m, i) => `<tr><td>${escHtml(m.name)}</td><td>${escHtml(m.prodi)}</td><td><button type="button" class="btn btn-outline btn-sm" data-rm-colec="${i}">Hapus</button></td></tr>`
                        )
                        .join("")
                }
              </tbody></table>
            </div>
          </div>
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
              <strong>Anggota Mahasiswa (Wajib min. ${escHtml(currentGc?.min_students || 2)})</strong>
              <button type="button" class="btn btn-outline btn-sm" id="btn-add-student">+ Tambah Mahasiswa</button>
            </div>
            <div class="table-wrap">
              <table class="mira-table"><thead><tr><th>NIM</th><th>Nama Mahasiswa</th><th>Prodi</th><th></th></tr></thead><tbody>
                ${draft.students
                  .map(
                    (s, i) => `
                  <tr>
                    <td><input type="text" class="form-control" data-stu-nim="${i}" value="${escHtml(s.nim)}" placeholder="NIM" /></td>
                    <td><input type="text" class="form-control" data-stu-name="${i}" value="${escHtml(s.name)}" placeholder="Nama Mahasiswa" /></td>
                    <td><input type="text" class="form-control" data-stu-prodi="${i}" value="${escHtml(s.prodi)}" placeholder="Prodi" /></td>
                    <td><button type="button" class="btn btn-outline btn-sm" data-rm-stu="${i}">&times;</button></td>
                  </tr>`
                  )
                  .join("")}
              </tbody></table>
            </div>
          </div>
        </div>`
            : draft.step === 3
              ? `
        <div class="card" style="background:var(--bg-muted);margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <b>Total Usulan RAB: <span style="color:${overBudget ? "var(--danger-red)" : "var(--bima-navy)"};">${escHtml(formatIdr(totalRab))}</span></b>
              &nbsp;/&nbsp; Pagu Maksimal: <b>${escHtml(formatIdr(maxBudget))}</b> (${pct}%)
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="btn-add-rab">+ Tambah Item RAB</button>
          </div>
          <div class="budget-bar-bg"><div class="budget-bar-fill ${overBudget ? "over" : ""}" style="width:${pct}%"></div></div>
          ${overBudget ? `<div class="alert alert-danger" style="margin:8px 0 0;">⛔ Total RAB melebihi pagu maksimal ${escHtml(formatIdr(maxBudget))}! Tombol unduh JSON diblokir sampai total RAB disesuaikan.</div>` : ""}
        </div>
        <div class="table-wrap">
          <table class="mira-table">
            <thead><tr><th>Kategori</th><th>Uraian Item</th><th width="85">Volume</th><th width="100">Satuan</th><th width="145">Harga Satuan (Rp)</th><th>Subtotal</th><th></th></tr></thead>
            <tbody>
              ${draft.rab_items
                .map(
                  (it, i) => `
                <tr>
                  <td><select class="form-select" data-rab-cat="${i}">${RAB_CATEGORIES.map((c) => `<option value="${escHtml(c)}" ${c === it.category ? "selected" : ""}>${escHtml(c)}</option>`).join("")}</select></td>
                  <td><input type="text" class="form-control" data-rab-name="${i}" value="${escHtml(it.item_name)}" /></td>
                  <td><input type="number" min="1" class="form-control" data-rab-vol="${i}" value="${escHtml(it.volume)}" /></td>
                  <td><input type="text" class="form-control" data-rab-unit="${i}" value="${escHtml(it.unit)}" /></td>
                  <td><input type="number" min="0" step="1000" class="form-control" data-rab-price="${i}" value="${escHtml(it.unit_price_idr)}" /></td>
                  <td><b>${escHtml(formatIdr(Number(it.volume || 0) * Number(it.unit_price_idr || 0)))}</b></td>
                  <td><button type="button" class="btn btn-outline btn-sm" data-rm-rab="${i}">&times;</button></td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>`
              : `
        <div class="grid-2">
          <div class="form-group">
            <label class="form-label">Target Luaran Wajib *</label>
            <select class="form-select" id="wiz-output-type">
              ${TARGET_OUTPUT_TYPES.map((t) => `<option value="${escHtml(t)}" ${t === draft.target_output_type ? "selected" : ""}>${escHtml(t)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">ISSN Jurnal Target (otomatis terisi dari LYRA)</label>
            <input type="text" class="form-control" id="wiz-journal-issn" value="${escHtml(draft.target_journal_issn)}" placeholder="Boleh kosong — otomatis terisi setelah Cek Mutu di LYRA" />
          </div>
        </div>
        <div class="form-group lyra-suggest-wrap">
          <label class="form-label">Nama Jurnal Target Publikasi</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <input type="text" class="form-control" style="flex:1;min-width:240px;" id="wiz-journal-title" value="${escHtml(draft.target_journal_title)}" placeholder="Ketik nama jurnal tujuan (pencarian cepat / fuzzy LYRA)..." autocomplete="off" />
            <button type="button" class="btn btn-gold" id="btn-check-lyra-live">🔍 Cek Mutu di LYRA</button>
          </div>
          <div id="lyra-suggestions-container">${renderSuggestionsHtml(draft.lyra_suggestions)}</div>
        </div>
        ${
          draft.lyra_autofill_notice
            ? `<div class="alert alert-success" id="lyra-autofill-banner">${escHtml(draft.lyra_autofill_notice)}</div>`
            : ""
        }
        <div id="lyra-gate-preview">${renderLyraGateResultHtml(draft.lyra_result)}</div>
        <div class="grid-2">
          <div class="form-group">
            <label class="form-label">Tautan PDF Proposal (Google Drive https://) *</label>
            <input type="url" class="form-control" id="wiz-pdf-url" value="${escHtml(draft.proposal_pdf_url)}" placeholder="https://drive.google.com/file/d/..." />
          </div>
          <div class="form-group">
            <label class="form-label">Tautan PDF Surat Pernyataan Ketua (https://) *</label>
            <input type="url" class="form-control" id="wiz-commit-url" value="${escHtml(draft.commitment_pdf_url)}" placeholder="https://drive.google.com/file/d/..." />
          </div>
        </div>`
      }

      <div style="display:flex;justify-content:space-between;margin-top:16px;">
        <button type="button" class="btn btn-outline" id="btn-wiz-prev" ${draft.step <= 1 ? "disabled" : ""}>&larr; Sebelumnya</button>
        <button type="button" class="btn btn-primary" id="btn-wiz-next" ${draft.step >= 4 ? "disabled" : ""}>Lanjut Langkah ${Math.min(4, draft.step + 1)} &rarr;</button>
      </div>
    </div>

    ${
      savedDrafts.length > 0
        ? `<div class="card"><div class="card-header"><h3 class="card-title">💾 Draft Usulan Tersimpan di Browser (${savedDrafts.length})</h3></div>
           <div class="table-wrap"><table class="mira-table"><thead><tr><th>Judul</th><th>Skema</th><th>Total RAB</th><th>Diperbarui</th><th>Aksi</th></tr></thead><tbody>
           ${savedDrafts
             .map(
               (d) => `<tr><td><b>${escHtml(d.title || "(Tanpa Judul)")}</b></td><td>${escHtml(d.grant_call_code)}</td><td>${escHtml(formatIdr(computeRabTotal(d.rab_items)))}</td><td>${escHtml((d.updated_at || "").slice(0, 16).replace("T", " "))}</td>
               <td style="display:flex;gap:6px;"><button type="button" class="btn btn-outline btn-sm" data-load-draft="${escHtml(d.submission_id)}">Muat</button><button type="button" class="btn btn-outline btn-sm" data-del-draft="${escHtml(d.submission_id)}">Hapus</button></td></tr>`
             )
             .join("")}
           </tbody></table></div></div>`
        : ""
    }

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">📚 Riwayat Penelitian &amp; PkM Anda di Database LP2M (${historyItems.length})</h3>
          <p class="card-subtitle">Data terverifikasi dari LP2M ASTRA (read-only).</p>
        </div>
      </div>
      <div class="table-wrap">
        <table class="mira-table">
          <thead><tr><th>Tahun</th><th>Domain</th><th>Judul Kegiatan</th><th>Skema / Pendana</th><th>Peran</th><th>Status Luaran</th></tr></thead>
          <tbody>
            ${
              historyItems.length === 0
                ? `<tr><td colspan="6" style="color:var(--text-muted);">Belum ada riwayat Penelitian/PkM tercatat atas nama Anda di database LP2M.</td></tr>`
                : historyItems
                    .slice(0, 40)
                    .map(
                      (it) => `<tr>
                        <td>${escHtml(it.implementation_year || it.proposal_year || "-")}</td>
                        <td><span class="badge ${it._dom === "Penelitian" ? "badge-blue" : "badge-gold"}">${escHtml(it._dom)}</span></td>
                        <td><b>${escHtml(it.title)}</b><div style="font-size:11.5px;color:var(--text-muted);">${escHtml(it.source_id)}</div></td>
                        <td>${escHtml(it.scheme_name || "-")}</td>
                        <td>${escHtml(it.my_role === "leader" ? "Ketua" : "Anggota")}</td>
                        <td>${(it.linked_publications || []).length > 0 ? `<span class="badge badge-green">TERTAUT (${it.linked_publications.length})</span>` : `<span class="badge badge-slate">BELUM_ADA_LUARAN</span>`}</td>
                      </tr>`
                    )
                    .join("")
            }
          </tbody>
        </table>
      </div>
    </div>
  `;

  const rerender = () => renderProposalPage(container, ctx);

  container.querySelectorAll("[data-wiz-step]").forEach((btn) => {
    btn.addEventListener("click", () => {
      draft.step = Number(btn.getAttribute("data-wiz-step"));
      rerender();
    });
  });

  container.querySelector("#btn-wiz-prev")?.addEventListener("click", () => {
    if (draft.step > 1) {
      draft.step -= 1;
      rerender();
    }
  });
  container.querySelector("#btn-wiz-next")?.addEventListener("click", () => {
    if (draft.step < 4) {
      draft.step += 1;
      rerender();
    }
  });

  container.querySelector("#btn-new-draft")?.addEventListener("click", () => {
    state.proposalDraft = createEmptyProposalDraft(currentGc, lecturer.profile);
    rerender();
  });

  container.querySelector("#btn-save-draft")?.addEventListener("click", () => {
    upsertProposalDraft(userHash, draft);
    onToast("Draft usulan berhasil disimpan di browser.");
    rerender();
  });

  container.querySelector("#btn-print-proposal")?.addEventListener("click", () => {
    const html = buildPrintableProposalHtml(draft, currentGc, catalog);
    const w = globalThis.open("", "_blank", "width=920,height=720");
    if (w) {
      w.document.open();
      w.document.write(html);
      w.document.close();
    } else {
      onToast("Popup diblokir browser; izinkan popup untuk mencetak ringkasan.", true);
    }
  });

  container.querySelector("#btn-export-proposal")?.addEventListener("click", () => {
    try {
      const payload = buildProposalSubmissionPayload(draft, currentGc, lecturer.profile);
      downloadJson(`mira_usulan_${draft.submission_id}.json`, payload);
      onToast("JSON Usulan berhasil diunduh untuk diimpor LP2M.");
    } catch (err) {
      onToast(err.message, true);
    }
  });

  // Step 1 bindings
  container.querySelector("#wiz-grant-call")?.addEventListener("change", (e) => {
    const gc = grantCalls.find((g) => Number(g.id) === Number(e.target.value));
    if (gc) {
      draft.grant_call_id = Number(gc.id);
      draft.grant_call_code = gc.code;
      draft.domain = gc.domain;
      rerender();
    }
  });
  container.querySelector("#wiz-title")?.addEventListener("input", (e) => {
    draft.title = e.target.value;
  });
  container.querySelector("#wiz-title")?.addEventListener("change", rerender);
  container.querySelector("#wiz-abstract")?.addEventListener("input", (e) => {
    draft.abstract_text = e.target.value;
  });
  container.querySelector("#wiz-abstract")?.addEventListener("change", rerender);
  container.querySelector("#wiz-keywords")?.addEventListener("input", (e) => {
    draft.keywords = e.target.value;
  });
  container.querySelector("#wiz-tkt")?.addEventListener("change", (e) => {
    draft.tkt_level = Number(e.target.value || 1);
  });
  container.querySelector("#wiz-sdg")?.addEventListener("input", (e) => {
    draft.sdg_primary = e.target.value;
  });
  container.querySelector("#wiz-partner")?.addEventListener("input", (e) => {
    draft.partner_name = e.target.value;
  });
  container.querySelector("#wiz-partner")?.addEventListener("change", rerender);
  container.querySelector("#wiz-rumpun")?.addEventListener("change", (e) => {
    draft.rumpun_id = e.target.value;
    draft.pohon_id = "";
    draft.science_taxonomy_id = "";
    rerender();
  });
  container.querySelector("#wiz-pohon")?.addEventListener("change", (e) => {
    draft.pohon_id = e.target.value;
    draft.science_taxonomy_id = "";
    rerender();
  });
  container.querySelector("#wiz-cabang")?.addEventListener("change", (e) => {
    draft.science_taxonomy_id = e.target.value;
    rerender();
  });

  // Step 2 bindings
  container.querySelector("#btn-add-co-lecturer")?.addEventListener("click", () => {
    const sel = container.querySelector("#wiz-add-lecturer-sel");
    const chosen = lecturersDir.find((l) => l.key === sel?.value);
    if (chosen && !draft.co_lecturers.some((m) => m.key === chosen.key)) {
      draft.co_lecturers.push({ key: chosen.key, name: chosen.name, prodi: chosen.prodi, sinta_id: chosen.sinta_id });
      rerender();
    }
  });
  container.querySelectorAll("[data-rm-colec]").forEach((btn) => {
    btn.addEventListener("click", () => {
      draft.co_lecturers.splice(Number(btn.getAttribute("data-rm-colec")), 1);
      rerender();
    });
  });
  container.querySelector("#btn-add-student")?.addEventListener("click", () => {
    draft.students.push({ nim: "", name: "", prodi: lecturer.profile.prodi || "" });
    rerender();
  });
  container.querySelectorAll("[data-stu-nim]").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      draft.students[Number(inp.getAttribute("data-stu-nim"))].nim = e.target.value;
    });
  });
  container.querySelectorAll("[data-stu-name]").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      draft.students[Number(inp.getAttribute("data-stu-name"))].name = e.target.value;
    });
  });
  container.querySelectorAll("[data-stu-prodi]").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      draft.students[Number(inp.getAttribute("data-stu-prodi"))].prodi = e.target.value;
    });
  });
  container.querySelectorAll("[data-rm-stu]").forEach((btn) => {
    btn.addEventListener("click", () => {
      draft.students.splice(Number(btn.getAttribute("data-rm-stu")), 1);
      rerender();
    });
  });

  // Step 3 bindings
  container.querySelector("#btn-add-rab")?.addEventListener("click", () => {
    draft.rab_items.push({ category: RAB_CATEGORIES[0], item_name: "", volume: 1, unit: "paket", unit_price_idr: 0, notes: "" });
    rerender();
  });
  container.querySelectorAll("[data-rab-cat]").forEach((el) => {
    el.addEventListener("change", (e) => {
      draft.rab_items[Number(el.getAttribute("data-rab-cat"))].category = e.target.value;
    });
  });
  container.querySelectorAll("[data-rab-name]").forEach((el) => {
    el.addEventListener("input", (e) => {
      draft.rab_items[Number(el.getAttribute("data-rab-name"))].item_name = e.target.value;
    });
  });
  container.querySelectorAll("[data-rab-vol]").forEach((el) => {
    el.addEventListener("change", (e) => {
      draft.rab_items[Number(el.getAttribute("data-rab-vol"))].volume = Number(e.target.value || 0);
      rerender();
    });
  });
  container.querySelectorAll("[data-rab-unit]").forEach((el) => {
    el.addEventListener("input", (e) => {
      draft.rab_items[Number(el.getAttribute("data-rab-unit"))].unit = e.target.value;
    });
  });
  container.querySelectorAll("[data-rab-price]").forEach((el) => {
    el.addEventListener("change", (e) => {
      draft.rab_items[Number(el.getAttribute("data-rab-price"))].unit_price_idr = Number(e.target.value || 0);
      rerender();
    });
  });
  container.querySelectorAll("[data-rm-rab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      draft.rab_items.splice(Number(btn.getAttribute("data-rm-rab")), 1);
      rerender();
    });
  });

  // Step 4 bindings + LYRA auto-fill & suggestion dropdown
  const bindSuggestionButtons = () => {
    container.querySelectorAll("[data-pick-lyra-issn]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pickedIssn = btn.getAttribute("data-pick-lyra-issn");
        const cache = getCachedLyraMemory() || (await fetchLyraReferenceCache());
        const res = checkJournalQuality({ issn: pickedIssn }, cache);
        applyLyraResultToProposalDraft(draft, res);
        draft.lyra_suggestions = [];
        if (res.discontinued) {
          onToast("⚠️ DISCONTINUED_BLOCK: Jurnal berstatus Scopus DISCONTINUED — diblokir!", true);
        } else if (res.matched) {
          onToast(draft.lyra_autofill_notice || "ISSN & Target Luaran Wajib diisi otomatis dari LYRA!");
        }
        rerender();
      });
    });
  };
  bindSuggestionButtons();

  container.querySelector("#wiz-output-type")?.addEventListener("change", (e) => {
    draft.target_output_type = e.target.value;
  });
  container.querySelector("#wiz-journal-issn")?.addEventListener("input", (e) => {
    draft.target_journal_issn = e.target.value;
    draft._issnAutoFilled = false;
  });
  let suggestTimer = null;
  container.querySelector("#wiz-journal-title")?.addEventListener("input", (e) => {
    draft.target_journal_title = e.target.value;
    if (draft._issnAutoFilled) {
      draft.target_journal_issn = "";
      draft._issnAutoFilled = false;
      draft.lyra_autofill_notice = "";
      const issnEl = container.querySelector("#wiz-journal-issn");
      if (issnEl) issnEl.value = "";
    }
    clearTimeout(suggestTimer);
    suggestTimer = setTimeout(() => {
      const mem = getCachedLyraMemory();
      const box = container.querySelector("#lyra-suggestions-container");
      if (!mem || !box) return;
      const q = String(draft.target_journal_title || "").trim();
      draft.lyra_suggestions = q.length >= 3 ? searchJournalCandidates(q, mem, 6) : [];
      box.innerHTML = renderSuggestionsHtml(draft.lyra_suggestions);
      bindSuggestionButtons();
    }, 180);
  });
  container.querySelector("#wiz-pdf-url")?.addEventListener("input", (e) => {
    draft.proposal_pdf_url = e.target.value;
  });
  container.querySelector("#wiz-pdf-url")?.addEventListener("change", rerender);
  container.querySelector("#wiz-commit-url")?.addEventListener("input", (e) => {
    draft.commitment_pdf_url = e.target.value;
  });
  container.querySelector("#wiz-commit-url")?.addEventListener("change", rerender);
  container.querySelector("#btn-check-lyra-live")?.addEventListener("click", async () => {
    const btn = container.querySelector("#btn-check-lyra-live");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Memeriksa LYRA Live...";
    }
    try {
      const cache = await fetchLyraReferenceCache();
      const res = checkJournalQuality(
        { issn: draft.target_journal_issn, title: draft.target_journal_title },
        cache
      );
      applyLyraResultToProposalDraft(draft, res);
      if (res.discontinued) {
        onToast("⚠️ DISCONTINUED_BLOCK: Jurnal berstatus DISCONTINUED di Scopus — diblokir!", true);
      } else if (res.matched) {
        onToast(draft.lyra_autofill_notice || "Jurnal terverifikasi aktif di LYRA!");
      } else if (res.needs_disambiguation) {
        onToast("Ditemukan beberapa kandidat jurnal di LYRA; pilih salah satu dari daftar saran.");
      } else {
        onToast("Jurnal belum ditemukan pada cache LYRA.", true);
      }
      rerender();
    } catch (err) {
      onToast(err.message, true);
      if (btn) {
        btn.disabled = false;
        btn.textContent = "🔍 Cek Mutu di LYRA";
      }
    }
  });

  // Saved drafts actions
  container.querySelectorAll("[data-load-draft]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const found = savedDrafts.find((d) => d.submission_id === btn.getAttribute("data-load-draft"));
      if (found) {
        state.proposalDraft = structuredClone(found);
        rerender();
      }
    });
  });
  container.querySelectorAll("[data-del-draft]").forEach((btn) => {
    btn.addEventListener("click", () => {
      deleteProposalDraft(userHash, btn.getAttribute("data-del-draft"));
      rerender();
    });
  });
}