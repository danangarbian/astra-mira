/**
 * MIRA Web True Double-Blind Reviewer & Validator (WR I) Panel.
 * - Reviewer (#/reviewer): Borang Penilaian Skala 1-7 (Skor Tertimbang 700/7) pada Proposal, Monev, Semhas.
 * - Validator WR I (#/validator): Validasi Anonim (Total RAB Disetujui & Keputusan Pendanaan + Riwayat Hibah Eksternal).
 * Strictly gated by official Admin LP2M role assignment (`roles.is_reviewer` / `roles.is_validator`)
 * with optional same-browser Admin preview overrides (`mira_role_overrides_v1`).
 * Pure ESM, zero node_modules, WCAG 2.1 AA compliant.
 */

import { EXTERNAL_SOURCE_LABELS, loadAdminExternalOverlay } from "./external-grants.js";
import {
  bindPdfOpenHandlers,
  computeRabTotal,
  escHtml,
  formatIdr,
  getSchemeByCode,
  renderPdfOpenActionHtml,
  safeHref,
  safePdfHref,
  svgIcon,
} from "./proposal-wizard.js";
import {
  applyReviewToSubmission,
  applyValidatorDecisionToSubmission,
  loadCustomRubrics,
  loadCycleSchedule,
  loadWorkflowSubmissions,
  syncWorkflowToLocalServer,
} from "./workflow-store.js";

export const REVIEW_RESULT_SCHEMA_VERSION = "1.0";
export const REVIEW_RESULT_KIND = "mira_review_result";
export const DESK_EVAL_RESULT_KIND = "mira_desk_eval_result";
export const VALIDATOR_DECISION_KIND = "mira_validator_decision";
export const BLIND_PACKAGE_KIND = "mira_blind_review_package";

export const ROLE_OVERRIDES_STORAGE_KEY = "mira_role_overrides_v1";
export const REVIEW_QUEUE_STORAGE_KEY = "mira_review_queue_v1";
export const REVIEW_RESULTS_STORAGE_KEY = "mira_review_results_v1";
export const VALIDATOR_QUEUE_STORAGE_KEY = "mira_validator_queue_v1";
export const VALIDATOR_DECISIONS_STORAGE_KEY = "mira_validator_decisions_v1";

export const RECOMMENDATION_OPTIONS = [
  { value: "layak", label: "Layak Didanai" },
  { value: "layak_revisi", label: "Layak dengan Revisi Substansi / RAB" },
  { value: "tidak_layak", label: "Tidak Layak Didanai" },
];

export function buildDefaultStageCriteria(domain = "research", stage = "semhas", grantCallId = 1) {
  const isPkm = String(domain || "").toLowerCase() === "pkm";
  const prefix = stage === "monev" ? "MONEV" : "SEMHAS";
  const typeLabel = isPkm ? "pengabdian" : "penelitian";
  const stageText = stage === "monev" ? "Monev" : "Seminar Hasil";
  return [
    {
      id: stage === "monev" ? 801 : 901,
      grant_call_id: Number(grantCallId || (isPkm ? 2 : 1)),
      stage,
      sequence: 1,
      criterion_code: `${prefix}-1`,
      label: "Kemajuan ketercapaian luaran wajib yang dijanjikan",
      description: `Progres dan mutu capaian luaran wajib (${typeLabel}) pada tahap ${stageText} sesuai usulan & verifikasi LYRA.`,
      weight_percent: 40,
      min_score: 1,
      max_score: 7,
    },
    {
      id: stage === "monev" ? 802 : 902,
      grant_call_id: Number(grantCallId || (isPkm ? 2 : 1)),
      stage,
      sequence: 2,
      criterion_code: `${prefix}-2`,
      label: `Kesesuaian ${typeLabel} dengan usulan`,
      description: `Kesesuaian tahapan metode, keterlibatan mahasiswa, serta realisasi anggaran terhadap proposal ${typeLabel} yang disetujui.`,
      weight_percent: 30,
      min_score: 1,
      max_score: 7,
    },
    {
      id: stage === "monev" ? 803 : 903,
      grant_call_id: Number(grantCallId || (isPkm ? 2 : 1)),
      stage,
      sequence: 3,
      criterion_code: `${prefix}-3`,
      label: `Potensi keberlanjutan hasil ${typeLabel}`,
      description: `Nilai pengembangan lanjutan, hilirisasi/adopsi mitra, dan dampak berkelanjutan dari hasil ${typeLabel}.`,
      weight_percent: 30,
      min_score: 1,
      max_score: 7,
    },
  ];
}

export const DEFAULT_MONEV_CRITERIA = buildDefaultStageCriteria("research", "monev", 1);
export const DEFAULT_SEMHAS_CRITERIA = buildDefaultStageCriteria("research", "semhas", 1);

function readJsonStorage(key, fallback, storage = globalThis.localStorage) {
  if (!storage || !key) return fallback;
  try {
    const raw = storage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key, value, storage = globalThis.localStorage) {
  if (!storage || !key) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function readBrowserRoleOverrides(storage = globalThis.localStorage) {
  const raw = readJsonStorage(ROLE_OVERRIDES_STORAGE_KEY, null, storage);
  if (!raw || typeof raw !== "object") return null;
  if (!Array.isArray(raw.reviewers) && !Array.isArray(raw.validators)) return null;
  return {
    updated_at: String(raw.updated_at || ""),
    assigned_by: String(raw.assigned_by || "Admin LP2M (Pratinjau Browser)"),
    reviewers: Array.from(new Set((raw.reviewers || []).map((k) => String(k || "").trim()).filter(Boolean))),
    validators: Array.from(new Set((raw.validators || []).map((k) => String(k || "").trim()).filter(Boolean))),
  };
}

export function saveBrowserRoleOverrides(payload, storage = globalThis.localStorage) {
  const clean = {
    schema_version: "1.0",
    updated_at: new Date().toISOString(),
    assigned_by: "Admin LP2M (Pratinjau Browser)",
    reviewers: Array.from(new Set((payload?.reviewers || []).map((k) => String(k || "").trim()).filter(Boolean))).sort(),
    validators: Array.from(new Set((payload?.validators || []).map((k) => String(k || "").trim()).filter(Boolean))).sort(),
  };
  return writeJsonStorage(ROLE_OVERRIDES_STORAGE_KEY, clean, storage) ? clean : null;
}

export function clearBrowserRoleOverrides(storage = globalThis.localStorage) {
  if (!storage) return false;
  try {
    storage.removeItem(ROLE_OVERRIDES_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function applyEffectiveRolesToLecturer(lecturer, storage = globalThis.localStorage) {
  if (!lecturer || typeof lecturer !== "object") return lecturer;
  const key = String(lecturer?.profile?.key || "").trim();
  if (!key || key === "admin_lp2m") return lecturer;
  const ov = readBrowserRoleOverrides(storage);
  if (!ov) return lecturer;

  const isReviewer = ov.reviewers.includes(key);
  const isValidator = ov.validators.includes(key);
  const nextRoles = {
    ...(lecturer.roles || {}),
    is_reviewer: isReviewer,
    is_validator: isValidator,
    assigned_by: ov.assigned_by || "Admin LP2M (Pratinjau Browser)",
    browser_override: true,
  };
  return {
    ...lecturer,
    roles: nextRoles,
    profile: {
      ...(lecturer.profile || {}),
      roles: nextRoles,
    },
  };
}

export function isLecturerReviewer(lecturer) {
  return (lecturer?.roles?.is_reviewer ?? lecturer?.profile?.roles?.is_reviewer) === true;
}

export function isLecturerValidator(lecturer) {
  return (lecturer?.roles?.is_validator ?? lecturer?.profile?.roles?.is_validator) === true;
}

export function getRoleAssignedBy(lecturer) {
  return String(
    lecturer?.roles?.assigned_by || lecturer?.profile?.roles?.assigned_by || "Admin LP2M"
  );
}

export function getRoleBlockedMessage(moduleType = "reviewer") {
  if (moduleType === "validator") {
    return "Fitur Validasi RAB & Pendanaan (WR I) tidak aktif. Hanya pejabat/dosen Validator (WR I) yang ditunjuk resmi oleh Admin LP2M yang memiliki akses ke modul ini.";
  }
  return "Fitur Penilaian Reviewer tidak aktif. Hanya dosen yang ditunjuk resmi oleh Admin LP2M yang memiliki akses ke modul ini.";
}

export function renderRoleBlockedCardHtml(moduleType = "reviewer") {
  const title =
    moduleType === "validator"
      ? "Akses Validasi RAB & Pendanaan (WR I) Dikunci"
      : "Akses Penilaian Reviewer Dikunci";
  const iconName = moduleType === "validator" ? "shield" : "scale";
  const msg = getRoleBlockedMessage(moduleType);
  return `
    <div class="card">
      <div class="access-blocked-card" role="alert" data-role-blocked="${escHtml(moduleType)}">
        <h2>${svgIcon(iconName)} ${escHtml(title)}</h2>
        <p>${escHtml(msg)}</p>
        <div style="font-size:12.5px;color:var(--text-secondary);">
          Status penunjukan resmi diatur oleh Admin LP2M melalui sistem ASTRA.
        </div>
      </div>
    </div>
  `;
}

export function selectRubricCriteria(rubrics = [], grantCallId = 1, stage = "proposal", domain = null) {
  const filtered = (rubrics || [])
    .filter((r) => Number(r.grant_call_id) === Number(grantCallId) && r.stage === stage)
    .sort((a, b) => Number(a.sequence || 0) - Number(b.sequence || 0));
  if (filtered.length > 0) return filtered;
  const dom = domain || (Number(grantCallId) === 2 ? "pkm" : "research");
  if (stage === "monev" || stage === "semhas") {
    return buildDefaultStageCriteria(dom, stage, grantCallId);
  }
  return [];
}

export function getCustomRubricsForStage(catalog = {}, grantCallId = 1, stage = "proposal", domain = null, storage = globalThis.localStorage) {
  const st = String(stage || "proposal").toLowerCase();
  const dom = String(domain || (Number(grantCallId) === 2 ? "pkm" : "research")).toLowerCase();
  const customMap = loadCustomRubrics(catalog, storage);
  const stageMap = customMap?.stages && typeof customMap.stages === "object" ? customMap.stages : customMap;
  const customStageList = stageMap?.[st] || stageMap?.[`${dom}_${st}`];
  if (Array.isArray(customStageList) && customStageList.length > 0) {
    return customStageList
      .map((item, idx) => ({
        ...item,
        id: item.id ?? 1000 + idx + 1,
        grant_call_id: Number(grantCallId || item.grant_call_id || 1),
        stage: st,
        sequence: Number(item.sequence || idx + 1),
        criterion_code: String(item.criterion_code || `${st.toUpperCase()}-${idx + 1}`),
        label: String(item.label || `Indikator ${idx + 1}`),
        description: String(item.description || ""),
        weight_percent: Number(item.weight_percent || 0),
        min_score: Number(item.min_score || 1),
        max_score: Number(item.max_score || 7),
      }))
      .sort((a, b) => Number(a.sequence || 0) - Number(b.sequence || 0));
  }
  return selectRubricCriteria(catalog?.rubrics || [], grantCallId, st, dom);
}

function getScoreOptionLabels(stage, criterionCode) {
  if ((stage === "monev" || stage === "semhas") && (criterionCode === "MONEV-1" || criterionCode === "SEMHAS-1")) {
    return {
      1: "Belum Ada Progres",
      2: "Draf Awal",
      3: "Penyusunan Substansi",
      4: "Finalisasi Naskah / Luaran",
      5: "Submitted / Terdaftar",
      6: "Accepted / LoA / Teruji",
      7: "Published / Tersertifikasi",
    };
  }
  return {
    1: "Buruk",
    2: "Sangat Kurang",
    3: "Kurang",
    4: "Cukup Kurang",
    5: "Cukup",
    6: "Baik",
    7: "Sangat Baik",
  };
}

export function calculateWeightedScores(criteria = [], scoreMap = {}, noteMap = {}) {
  let totalWeight = 0;
  let weightedScale7 = 0;
  let weightedScale100 = 0;
  const rows = [];

  for (const c of criteria || []) {
    const minS = Number(c.min_score || 1);
    const maxS = Number(c.max_score || 7);
    const weight = Number(c.weight_percent || 0);
    const rawVal = Number(scoreMap[c.criterion_code] ?? minS);
    const clamped = Math.min(maxS, Math.max(minS, Number.isFinite(rawVal) ? rawVal : minS));
    const w7 = clamped * (weight / 100);
    const wPoints = clamped * weight;
    const w100 = maxS > 0 ? (clamped / maxS) * weight : 0;

    totalWeight += weight;
    weightedScale7 += w7;
    weightedScale100 += w100;
    rows.push({
      criterion_id: c.id,
      criterion_code: c.criterion_code,
      label: c.label,
      weight_percent: weight,
      raw_score: clamped,
      weighted_score_points: Number(wPoints.toFixed(2)),
      weighted_score_7: Number(w7.toFixed(2)),
      weighted_score_100: Number(w100.toFixed(2)),
      note: String(noteMap?.[c.criterion_code] || "").trim(),
    });
  }

  const bima700 = Number((weightedScale7 * 100).toFixed(2));
  const score7Str = Number(weightedScale7.toFixed(2)).toFixed(2).replace(".", ",");
  return {
    total_weight: totalWeight,
    weighted_score_7: Number(weightedScale7.toFixed(2)),
    weighted_score_100: Number(weightedScale100.toFixed(2)),
    bima_score_700: bima700,
    recommended_status: `Skor Tertimbang ${bima700} / 700 (${score7Str} / 7,00)`,
    rows,
  };
}

function resolveTaxonomyLabel(catalog = {}, taxonomyId = null) {
  if (!taxonomyId) return "-";
  const flat = catalog?.taxonomies?.flat || [];
  const cabang = flat.find((t) => Number(t.id) === Number(taxonomyId));
  if (!cabang) return `Taksonomi #${taxonomyId}`;
  const pohon = cabang.parent_id ? flat.find((t) => Number(t.id) === Number(cabang.parent_id)) : null;
  const rumpun = pohon?.parent_id ? flat.find((t) => Number(t.id) === Number(pohon.parent_id)) : null;
  return [rumpun?.name, pohon?.name, cabang.name].filter(Boolean).join(" -> ");
}

export function createSimulationReviewPackage(catalog = {}, grantCallId = 1, stage = "proposal") {
  const acadYear = loadCycleSchedule(catalog)?.academic_year || "2026/2027";
  const gc =
    (catalog?.grant_calls || []).find((g) => Number(g.id) === Number(grantCallId)) ||
    (catalog?.grant_calls || [])[0] || {
      id: 1,
      code: "MIRA-RES-2026-1",
      domain: "research",
      scheme_name: "Penelitian Dosen Internal",
      max_budget_idr: 7000000,
      title: `Hibah Internal Penelitian Dosen ITB Asia Malang TA ${acadYear}`,
    };
  const rawGcCode = String(gc.code || "").trim();
  const cleanGcCode = rawGcCode.toUpperCase().startsWith("NOVA-")
    ? `MIRA-${rawGcCode.slice(5)}`
    : rawGcCode || (gc.domain === "pkm" ? "MIRA-PKM-2026-1" : "MIRA-RES-2026-1");

  const isPkm = gc.domain === "pkm";
  const rabItems = isPkm
    ? [
        { sequence: 1, category: "Bahan Habis Pakai & Material Riset", item_name: "Modul Pelatihan & Bahan Demo UMKM", volume: 1, unit: "paket", unit_price_idr: 2500000, subtotal_idr: 2500000 },
        { sequence: 2, category: "Perjalanan & Transportasi Lapangan", item_name: "Pendampingan Lapangan Mitra (6 Kunjungan)", volume: 6, unit: "kegiatan", unit_price_idr: 350000, subtotal_idr: 2100000 },
        { sequence: 3, category: "Publikasi Ilmiah & HKI", item_name: "Pendaftaran HKI Modul & Publikasi SINTA", volume: 1, unit: "paket", unit_price_idr: 2000000, subtotal_idr: 2000000 },
      ]
    : [
        { sequence: 1, category: "Pengumpulan Data & Survei Lapangan", item_name: "Survei Lapangan 120 UMKM Malang Raya", volume: 1, unit: "paket", unit_price_idr: 2250000, subtotal_idr: 2250000 },
        { sequence: 2, category: "Analisis Laboratorium / Pengujian", item_name: "Komputasi & Validasi Model Prediktif", volume: 1, unit: "paket", unit_price_idr: 2100000, subtotal_idr: 2100000 },
        { sequence: 3, category: "Publikasi Ilmiah & HKI", item_name: "APC Jurnal Terakreditasi SINTA 2 & HKI", volume: 1, unit: "paket", unit_price_idr: 2500000, subtotal_idr: 2500000 },
      ];
  const totalRab = computeRabTotal(rabItems);

  return {
    schema_version: "1.0",
    kind: BLIND_PACKAGE_KIND,
    is_simulation: true,
    blind_code: `BLIND-SIM-${isPkm ? "PKM" : "RES"}-001`,
    submission_id: `SIM-${isPkm ? "PKM" : "RES"}-001`,
    grant_call_id: Number(gc.id),
    grant_call_code: cleanGcCode,
    scheme_name: gc.scheme_name || (isPkm ? "PkM Kemitraan Internal" : "Penelitian Dosen Internal"),
    domain: gc.domain || "research",
    stage,
    proposal_year: 2026,
    implementation_year: 2027,
    title: isPkm
      ? "[Simulasi Blind Review] Pendampingan Digitalisasi Akuntansi UMKM Berbasis Cloud"
      : "[Simulasi Blind Review] Model Prediktif Ketahanan UMKM Melalui Literasi Keuangan Digital",
    abstract_text: isPkm
      ? "Program PkM ini mendampingi 15 UMKM kuliner di Malang menerapkan pencatatan keuangan berbasis cloud, menyusun SOP kas, dan mengukur efisiensi margin usaha selama 6 bulan bersama 2 mahasiswa pendamping."
      : "Penelitian ini membangun model prediktif ketahanan UMKM berbasis survei 120 pelaku usaha dan metode Random Forest + SHAP untuk memetakan pengaruh literasi keuangan digital terhadap arus kas pasca-pandemi.",
    keywords: isPkm ? "UMKM, akuntansi cloud, pendampingan" : "UMKM, literasi keuangan digital, machine learning",
    science_taxonomy_label: isPkm
      ? "Ekonomi, Bisnis, dan Akuntansi (FEB) -> Akuntansi dan Audit -> Sistem Informasi Akuntansi & Tata Kelola"
      : "Teknologi, Rekayasa, dan Desain (FTD) -> Informatika dan Ilmu Komputer -> Kecerdasan Buatan & Pemrosesan Bahasa Alami",
    tkt_level: 3,
    sdg_primary: "SDG 8 - Pekerjaan Layak dan Pertumbuhan Ekonomi",
    student_count: 2,
    has_partner: isPkm,
    max_budget_idr: Number(gc.max_budget_idr || 7000000),
    rab_items: rabItems,
    total_rab_idr: totalRab,
    target_output_type: "Jurnal Nasional Terakreditasi SINTA 1–2",
    target_journal_title: "International Journal of Cyber and IT Service Management (IJCITSM)",
    target_journal_issn: "2797-1325",
    target_journal_lyra_status: "SINTA S1 (Terverifikasi LYRA)",
    target_journal_discontinued: false,
    proposal_pdf_url: "",
    progress_report_url: "",
    semhas_material_url: "",
    requires_ethical_clearance: false,
    ethical_clearance_pdf_url: "",
    documents: [],
  };
}

export function convertProposalSubmissionToBlindPackage(rawPayload, { blindCode = null, stage = "proposal", catalog = {} } = {}) {
  const isWrapped = Boolean(rawPayload && typeof rawPayload === "object" && rawPayload.proposal);
  const prop = isWrapped ? rawPayload.proposal : rawPayload || {};
  const domain = String(prop.domain || "research").toLowerCase() === "pkm" ? "pkm" : "research";
  const subId = String(prop.submission_id || prop.blind_code || `SUB-${Date.now().toString(36).toUpperCase()}`);
  const gc =
    (catalog?.grant_calls || []).find((g) => Number(g.id) === Number(prop.grant_call_id)) ||
    (catalog?.grant_calls || []).find((g) => g.domain === domain) ||
    {};

  const rabItems = Array.isArray(prop.rab_items)
    ? prop.rab_items.map((it, idx) => {
        const vol = Number(it.volume || 1);
        const unitPrice = Number(it.unit_price_idr || 0);
        const sub = Number(it.subtotal_idr ?? Math.round(vol * unitPrice));
        return {
          sequence: Number(it.sequence || idx + 1),
          category: String(it.category || "Lainnya"),
          item_name: String(it.item_name || `Item #${idx + 1}`),
          volume: vol,
          unit: String(it.unit || "paket"),
          unit_price_idr: unitPrice,
          subtotal_idr: sub,
          notes: String(it.notes || ""),
        };
      })
    : [];
  const totalRab = Number(prop.total_rab_idr || computeRabTotal(rabItems));
  const studentCount = Array.isArray(prop.students)
    ? prop.students.length
    : Number(prop.student_count || 0);

  const generatedCode =
    blindCode ||
    prop.blind_code ||
    `BLIND-${domain === "pkm" ? "PKM" : "RES"}-${subId.replace(/[^a-zA-Z0-9]/g, "").slice(-6).toUpperCase() || "001"}`;

  const rawCode = String(prop.grant_call_code || gc.code || "").trim();
  const cleanCallCode = rawCode.toUpperCase().startsWith("NOVA-")
    ? `MIRA-${rawCode.slice(5)}`
    : rawCode || (domain === "pkm" ? "MIRA-PKM-2026-1" : "MIRA-RES-2026-1");
  const schemeObj = getSchemeByCode(catalog, domain, prop.scheme_code);
  const effectiveMaxBudget = Number(prop.scheme_max_budget_idr || schemeObj?.max_budget_idr || prop.max_budget_idr || gc.max_budget_idr || 2000000);

  const execObj = prop.execution && typeof prop.execution === "object" ? prop.execution : {};

  // Strictly strip leader, co_lecturers, students PII, and commitment_pdf_url (which names the leader)
  return {
    schema_version: "1.0",
    kind: BLIND_PACKAGE_KIND,
    is_simulation: Boolean(prop.is_simulation),
    blind_code: generatedCode,
    submission_id: subId,
    grant_call_id: Number(prop.grant_call_id || gc.id || (domain === "pkm" ? 2 : 1)),
    grant_call_code: cleanCallCode,
    scheme_code: prop.scheme_code || schemeObj?.code || "",
    scheme_name: prop.scheme_name || schemeObj?.label || gc.scheme_name || (domain === "pkm" ? "PkM Kemitraan Internal" : "Penelitian Dosen Internal"),
    scheme_max_budget_idr: effectiveMaxBudget,
    scheme_target_output: prop.scheme_target_output || schemeObj?.target_output || "",
    institutional_roadmap: String(prop.institutional_roadmap || ""),
    group_roadmap: String(prop.group_roadmap || ""),
    group_name: String(prop.group_name || ""),
    domain,
    stage: prop.stage || stage || "proposal",
    proposal_year: Number(prop.proposal_year || new Date().getFullYear()),
    implementation_year: Number(prop.implementation_year || new Date().getFullYear() + 1),
    title: String(prop.title || "(Usulan Tanpa Judul)"),
    abstract_text: String(prop.abstract_text || ""),
    keywords: String(prop.keywords || ""),
    science_taxonomy_id: prop.science_taxonomy_id ?? null,
    science_taxonomy_label:
      prop.science_taxonomy_label ||
      (prop.rumpun_ilmu && prop.pohon_ilmu && prop.cabang_ilmu
        ? `${prop.rumpun_ilmu} -> ${prop.pohon_ilmu} -> ${prop.cabang_ilmu}`
        : resolveTaxonomyLabel(catalog, prop.science_taxonomy_id)),
    tkt_level: prop.tkt_level ?? null,
    sdg_primary: String(prop.sdg_primary || "-"),
    student_count: studentCount,
    has_partner: Boolean(prop.has_partner || String(prop.partner_name || "").trim()),
    max_budget_idr: effectiveMaxBudget,
    rab_items: rabItems,
    total_rab_idr: totalRab,
    target_output_type: String(prop.target_output_type || "-"),
    target_journal_title: String(prop.target_journal_title || "-"),
    target_journal_issn: String(prop.target_journal_issn || "-"),
    target_journal_lyra_status: String(prop.target_journal_lyra_status || "Belum dicek"),
    target_journal_discontinued: Boolean(prop.target_journal_discontinued),
    proposal_pdf_url: safePdfHref(prop.proposal_pdf_url) || "",
    proposal_pdf_name: String(prop.proposal_pdf_name || ""),
    logbook_url: safeHref(prop.logbook_url || execObj.logbook_url) || "",
    progress_report_url: safeHref(prop.progress_report_url || execObj.progress_report_url) || "",
    monev_material_url: safeHref(prop.monev_material_url || execObj.monev_material_url) || "",
    final_report_url: safeHref(prop.final_report_url || execObj.final_report_url) || "",
    semhas_material_url: safeHref(prop.semhas_material_url || execObj.semhas_material_url) || "",
    spj_url: safeHref(prop.spj_url || execObj.spj_url) || "",
    requires_ethical_clearance: Boolean(prop.requires_ethical_clearance),
    ethical_clearance_pdf_url: safePdfHref(prop.ethical_clearance_pdf_url) || "",
    ethical_clearance_pdf_name: String(prop.ethical_clearance_pdf_name || ""),
    documents: Array.isArray(prop.documents)
      ? prop.documents
          .filter((d) => {
            const dtype = String(d?.document_type || "proposal").trim().toLowerCase();
            return (
              safePdfHref(d?.web_url) &&
              !["leader_statement", "commitment_pdf", "commitment", "partner_statement"].includes(dtype)
            );
          })
          .map((d) => ({
            document_type: String(d.document_type || "proposal"),
            title: String(d.title || "Dokumen Usulan"),
            web_url: safePdfHref(d.web_url),
          }))
      : [],
  };
}

export function loadReviewQueue(catalog = {}, storage = globalThis.localStorage) {
  const fromCatalog = (catalog?.review_assignments || []).map((a) => ({ ...a, source: "catalog" }));
  const fromLocal = readJsonStorage(REVIEW_QUEUE_STORAGE_KEY, [], storage);
  const localArr = Array.isArray(fromLocal) ? fromLocal : [];
  const merged = [];
  const seen = new Set();

  for (const item of [...fromCatalog, ...localArr]) {
    if (!item || typeof item !== "object") continue;
    const code = String(item.blind_code || item.submission_id || "").trim();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    merged.push(item);
  }
  return merged;
}

export function saveReviewQueue(queueItems = [], storage = globalThis.localStorage) {
  const clean = (queueItems || []).filter((it) => it && !it.is_simulation && it.source !== "catalog");
  return writeJsonStorage(REVIEW_QUEUE_STORAGE_KEY, clean, storage);
}

export function loadReviewResultsMap(storage = globalThis.localStorage) {
  const raw = readJsonStorage(REVIEW_RESULTS_STORAGE_KEY, {}, storage);
  return raw && typeof raw === "object" ? raw : {};
}

export function saveReviewResultToSession(resultPayload, storage = globalThis.localStorage) {
  const map = loadReviewResultsMap(storage);
  if (resultPayload?.blind_code) {
    map[String(resultPayload.blind_code)] = resultPayload;
    writeJsonStorage(REVIEW_RESULTS_STORAGE_KEY, map, storage);
  }
  return map;
}

export function buildReviewResultPayload(reviewState, lecturerProfile, criteria = []) {
  if (!reviewState?.conflict_declared_clear) {
    throw new Error("Deklarasi Bebas Konflik Kepentingan wajib dicentang sebelum menyimpan hasil penilaian.");
  }
  const calc = calculateWeightedScores(criteria, reviewState.scores || {}, reviewState.criterion_notes || {});
  const stageNorm = String(reviewState.stage || reviewState.pkg?.stage || "proposal").trim().toLowerCase() || "proposal";
  const isProposalStage = stageNorm === "proposal";
  const recVal = isProposalStage
    ? String(reviewState.recommendation || (calc.weighted_score_7 >= 5 ? "layak" : "layak_revisi"))
    : "";
  const recLabel = isProposalStage
    ? (RECOMMENDATION_OPTIONS.find((o) => o.value === recVal)?.label || recVal)
    : "";
  const rKey = String(lecturerProfile?.key || lecturerProfile?.person_id || "").trim();

  return {
    schema_version: REVIEW_RESULT_SCHEMA_VERSION,
    kind: REVIEW_RESULT_KIND,
    exported_at: new Date().toISOString(),
    reviewer_key: rKey,
    reviewer_slot: String(reviewState.reviewer_slot || ""),
    reviewer: {
      key: rKey,
      person_id: lecturerProfile?.person_id ?? null,
      name: lecturerProfile?.display_name || lecturerProfile?.name || "",
    },
    blind_code: reviewState.pkg?.blind_code || "BLIND-001",
    submission_id: reviewState.pkg?.submission_id || "",
    grant_call_id: Number(reviewState.pkg?.grant_call_id || 1),
    domain: reviewState.pkg?.domain || "research",
    stage: stageNorm,
    conflict_declared_clear: true,
    weighted_score_7: calc.weighted_score_7,
    weighted_score_100: calc.weighted_score_100,
    bima_score_700: calc.bima_score_700,
    recommended_status: calc.recommended_status,
    recommendation: recVal,
    recommendation_label: recLabel,
    overall_comment: String(reviewState.comment || "").trim(),
    criteria_scores: calc.rows,
    is_simulation: Boolean(reviewState.pkg?.is_simulation),
  };
}

async function postLocalApi(path, body) {
  try {
    const resp = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!resp.ok) return { ok: false, status: resp.status };
    const data = await resp.json().catch(() => ({}));
    return { ok: Boolean(data.ok), data };
  } catch {
    return { ok: false, offline: true };
  }
}

export function buildPendingReviewerPackages(catalog = {}, lecturer = {}, savedResultsMap = {}, overrideSubs = null) {
  const myKey = String(lecturer?.profile?.key || "").trim();
  const wfSubs = Array.isArray(overrideSubs) ? overrideSubs : loadWorkflowSubmissions(catalog);
  const fromWorkflow = [];

  for (const sub of wfSubs) {
    const wf = String(sub.workflow_state || "").toLowerCase();
    let stage = "";
    if (wf === "blind_review") stage = "proposal";
    else if (wf === "monev" || wf === "progress_report") stage = "monev";
    else if (wf === "semhas" || wf === "final_report") stage = "semhas";
    if (!stage) continue;

    // Anti-COI guard: leader or team member cannot review own proposal
    const leaderKey = String(sub.leader?.key || "").trim();
    const isTeamMember =
      (myKey && leaderKey === myKey) ||
      (sub.co_lecturers || []).some((m) => String(m?.key || m?.lecturer_key || "").trim() === myKey);
    if (isTeamMember) continue;

    // Assignment match per stage (fail-closed: unassigned packages MUST NOT appear to any reviewer;
    // monev/semhas fall back strictly to proposal R1/R2, never to all reviewers)
    const stageAssigned = Array.isArray(sub.assigned_reviewers_by_stage?.[stage])
      ? sub.assigned_reviewers_by_stage[stage].map((k) => String(k || "").trim()).filter(Boolean)
      : [];
    const proposalAssigned = Array.isArray(sub.assigned_reviewers_by_stage?.proposal)
      ? sub.assigned_reviewers_by_stage.proposal.map((k) => String(k || "").trim()).filter(Boolean)
      : [];
    const globalAssigned = Array.isArray(sub.assigned_reviewers)
      ? sub.assigned_reviewers.map((k) => String(k || "").trim()).filter(Boolean)
      : [];
    const fallbackAssigned = proposalAssigned.length > 0 ? proposalAssigned : globalAssigned;
    const assigned = stageAssigned.length > 0 ? stageAssigned : fallbackAssigned;
    if (!myKey || assigned.length === 0 || !assigned.includes(myKey)) continue;

    // Monev dan Semhas cukup 1 reviewer: jika tahap tersebut sudah memiliki >= 1 penilaian, keluarkan dari antrean
    const stageReviews = (sub.reviews || []).filter((r) => String(r?.stage || "proposal").toLowerCase() === stage);
    if ((stage === "monev" || stage === "semhas") && stageReviews.length >= 1) continue;

    // Skip if this reviewer already submitted for this active stage
    const alreadySubmitted = stageReviews.some((r) => {
      const rKey = String(r?.reviewer_key || r?.reviewer?.key || "").trim();
      return rKey === myKey;
    });
    if (alreadySubmitted) continue;

    const pkg = convertProposalSubmissionToBlindPackage(sub, {
      blindCode: sub.blind_code,
      stage,
      catalog,
    });
    pkg._from_workflow = true;
    const slotIdx = assigned.indexOf(myKey);
    pkg._reviewer_slot = slotIdx >= 0 ? `reviewer_${slotIdx + 1}` : "";
    fromWorkflow.push(pkg);
  }

  const queueItems = loadReviewQueue(catalog).filter((it) => !it?.is_simulation && !savedResultsMap[it?.blind_code]);
  const merged = [];
  const seen = new Set();
  for (const item of [...fromWorkflow, ...queueItems]) {
    const code = String(item?.blind_code || item?.submission_id || "").trim();
    if (!code || seen.has(code)) continue;
    seen.add(code);
    merged.push(item);
  }
  return { wfSubs, pendingPackages: merged };
}

function getLockedSchemeLabel(pkg = {}) {
  const isPkm = String(pkg?.domain || "").toLowerCase() === "pkm" || Number(pkg?.grant_call_id) === 2;
  const code = pkg?.scheme_code || (isPkm ? "MIRA-PKM-2026-1" : "MIRA-RES-2026-1");
  const name = pkg?.scheme_name || (isPkm ? "PkM" : "Penelitian");
  return `${code} — ${name}`;
}

function getLockedStageLabel(stage = "proposal", criteriaCount = 0) {
  const st = String(stage || "proposal").toLowerCase();
  const suffix = criteriaCount > 0 ? ` (${criteriaCount} Indikator Borang)` : "";
  if (st === "monev") return `Monev Kemajuan${suffix}`;
  if (st === "semhas") return `Seminar Hasil / Semhas${suffix}`;
  return `Penilaian Proposal${suffix}`;
}

export function renderReviewerPage(container, ctx) {
  const { catalog, lecturer, state, onToast } = ctx;

  // Strict Reviewer Gate
  if (!isLecturerReviewer(lecturer)) {
    container.innerHTML = renderRoleBlockedCardHtml("reviewer");
    return;
  }

  const assignedBy = getRoleAssignedBy(lecturer);
  const savedResultsMap = loadReviewResultsMap();
  const { wfSubs, pendingPackages } = buildPendingReviewerPackages(catalog, lecturer, savedResultsMap, ctx.allSubs || null);

  const isSimMode = Boolean(state.reviewState?.isSimulationActive && state.reviewState?.pkg?.is_simulation);
  const allPackages = isSimMode ? [state.reviewState.pkg, ...pendingPackages] : [...pendingPackages];

  if (!state.reviewState) {
    if (allPackages.length > 0) {
      const initialPkg = allPackages[0];
      state.reviewState = {
        pkg: initialPkg,
        stage: initialPkg.stage || "proposal",
        reviewer_slot: initialPkg._reviewer_slot || "",
        isSimulationActive: Boolean(initialPkg.is_simulation),
        conflict_declared_clear: false,
        scores: {},
        criterion_notes: {},
        recommendation: "layak",
        comment: "",
      };
    } else {
      state.reviewState = {
        pkg: null,
        stage: "proposal",
        reviewer_slot: "",
        isSimulationActive: false,
        conflict_declared_clear: false,
        scores: {},
        criterion_notes: {},
        recommendation: "layak",
        comment: "",
      };
    }
  } else if (state.reviewState.pkg && !state.reviewState.pkg.is_simulation) {
    const stillPending = pendingPackages.find((p) => p.blind_code === state.reviewState.pkg.blind_code);
    if (stillPending) {
      state.reviewState.pkg = stillPending;
      state.reviewState.stage = stillPending.stage || "proposal";
      state.reviewState.reviewer_slot = stillPending._reviewer_slot || state.reviewState.reviewer_slot || "";
    } else if (pendingPackages.length > 0) {
      state.reviewState.pkg = pendingPackages[0];
      state.reviewState.stage = pendingPackages[0].stage || "proposal";
      state.reviewState.reviewer_slot = pendingPackages[0]._reviewer_slot || "";
      state.reviewState.conflict_declared_clear = false;
      state.reviewState.scores = {};
      state.reviewState.criterion_notes = {};
      state.reviewState.recommendation = "layak";
      state.reviewState.comment = "";
    } else {
      state.reviewState.pkg = null;
      state.reviewState.reviewer_slot = "";
      state.reviewState.scores = {};
      state.reviewState.criterion_notes = {};
    }
  } else if (!state.reviewState.pkg && pendingPackages.length > 0 && !isSimMode && !state.reviewState._explicitEmpty) {
    state.reviewState.pkg = pendingPackages[0];
    state.reviewState.stage = pendingPackages[0].stage || "proposal";
    state.reviewState.reviewer_slot = pendingPackages[0]._reviewer_slot || "";
  }

  const rs = state.reviewState;
  if (!rs.criterion_notes || typeof rs.criterion_notes !== "object") rs.criterion_notes = {};
  const activePkg = rs.pkg;
  const activeStage = activePkg ? String(activePkg.stage || rs.stage || "proposal").toLowerCase() : "proposal";
  if (activePkg) rs.stage = activeStage;

  const criteria = activePkg
    ? getCustomRubricsForStage(catalog, activePkg.grant_call_id, activeStage, activePkg.domain)
    : [];
  for (const c of criteria) {
    if (!(c.criterion_code in rs.scores)) {
      rs.scores[c.criterion_code] = 5;
    }
  }
  const calc = calculateWeightedScores(criteria, rs.scores, rs.criterion_notes);
  const score7Str = Number(calc.weighted_score_7 || 0).toFixed(2).replace(".", ",");
  const rabItems = Array.isArray(activePkg?.rab_items) ? activePkg.rab_items : [];
  const totalRab = Number(activePkg?.total_rab_idr || computeRabTotal(rabItems));
  const maxBudget = Number(activePkg?.scheme_max_budget_idr || activePkg?.max_budget_idr || 2000000);
  const lyraDisc =
    Boolean(activePkg?.target_journal_discontinued) ||
    String(activePkg?.target_journal_lyra_status || "").toLowerCase().includes("discontinued");

  const docLinks = [];
  const pushDocLink = (label, rawUrl, primary = false) => {
    const href = safePdfHref(rawUrl) || safeHref(rawUrl);
    if (href && !docLinks.some((x) => x.url === href)) {
      docLinks.push({ label, url: href, primary });
    }
  };
  if (activePkg) {
    if (activeStage === "monev") {
      pushDocLink("Buka Laporan Kemajuan (Dokumen Monev)", activePkg.progress_report_url, true);
      pushDocLink("Buka Materi Paparan Monev", activePkg.monev_material_url, false);
      pushDocLink("Buka Logbook Pelaksanaan", activePkg.logbook_url, false);
      pushDocLink("Buka PDF Proposal", activePkg.proposal_pdf_url, false);
      pushDocLink("Buka PDF Ethical Clearance", activePkg.ethical_clearance_pdf_url, false);
    } else if (activeStage === "semhas") {
      pushDocLink("Buka Laporan Akhir (Dokumen Semhas)", activePkg.final_report_url, true);
      pushDocLink("Buka Materi Seminar Hasil", activePkg.semhas_material_url, false);
      pushDocLink("Buka SPJ Keuangan 100%", activePkg.spj_url, false);
      pushDocLink("Buka Laporan Kemajuan (Monev)", activePkg.progress_report_url, false);
      pushDocLink("Buka Logbook Pelaksanaan", activePkg.logbook_url, false);
      pushDocLink("Buka PDF Proposal", activePkg.proposal_pdf_url, false);
      pushDocLink("Buka PDF Ethical Clearance", activePkg.ethical_clearance_pdf_url, false);
    } else {
      pushDocLink("Buka PDF Proposal", activePkg.proposal_pdf_url, true);
      pushDocLink("Buka PDF Ethical Clearance", activePkg.ethical_clearance_pdf_url, false);
    }
    for (const d of activePkg.documents || []) {
      pushDocLink(d.title || "Dokumen Usulan", d?.web_url, false);
    }
  }

  const completedCount = Object.keys(savedResultsMap).length;
  const stageCounts = {
    proposal: allPackages.filter((p) => (p.stage || "proposal") === "proposal").length,
    monev: allPackages.filter((p) => p.stage === "monev").length,
    semhas: allPackages.filter((p) => p.stage === "semhas").length,
  };
  const customRubricsLoaded = loadCustomRubrics(catalog);
  const customStages = customRubricsLoaded?.stages && typeof customRubricsLoaded.stages === "object" ? customRubricsLoaded.stages : customRubricsLoaded;
  const propCountText = (customStages?.proposal || []).length || 5;
  const monevCountText = (customStages?.monev || []).length || 3;
  const semhasCountText = (customStages?.semhas || []).length || 3;

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <h2 class="card-title">${svgIcon("scale")} Portal Penilaian Reviewer (Borang Double-Blind MIRA)</h2>
            <span class="badge badge-green">${svgIcon("check-circle")} Ditunjuk ${escHtml(assignedBy)}</span>
          </div>
          <p class="card-subtitle">Tinjau konteks, roadmap, target luaran LYRA, serta RAB; lalu isi borang skala 1–7 pada tahap Proposal, Monev, atau Seminar Hasil. Identitas pengusul disamarkan otomatis (double-blind).</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          ${
            pendingPackages.length > 0 && !activePkg
              ? `<button type="button" class="btn btn-primary btn-sm" id="btn-rev-open-next">${svgIcon("clipboard")} Buka Antrean Penilaian (${pendingPackages.length})</button>`
              : ""
          }
          <button type="button" class="btn btn-outline btn-sm" id="btn-sim-review">${svgIcon("beaker")} Muat Sampel Simulasi</button>
        </div>
      </div>

      ${
        state.revSuccessBanner
          ? `<div class="alert alert-success" role="status" id="rev-submit-success-banner" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
               <span><b>${svgIcon("check-circle")} Berhasil Dikirim:</b> ${escHtml(state.revSuccessBanner)}</span>
               <button type="button" class="btn btn-outline btn-sm" id="btn-rev-dismiss-banner">Tutup</button>
             </div>`
          : ""
      }

      <div class="grid-3" style="margin-bottom:16px;">
        <div class="kpi-card">
          <div class="kpi-label">Antrean Penugasan Aktif</div>
          <div class="kpi-value tabular-nums">${escHtml(allPackages.length)}</div>
          <div class="kpi-sub">Proposal: ${stageCounts.proposal} &bull; Monev: ${stageCounts.monev} &bull; Semhas: ${stageCounts.semhas}</div>
        </div>
        <div class="kpi-card green">
          <div class="kpi-label">Selesai Dinilai (Sesi Ini)</div>
          <div class="kpi-value tabular-nums">${escHtml(completedCount)}</div>
          <div class="kpi-sub">Otomatis tersinkron ke Validator WR I &amp; LP2M</div>
        </div>
        <div class="kpi-card gold">
          <div class="kpi-label">Total Skor Tertimbang Aktif</div>
          <div class="kpi-value tabular-nums">${activePkg ? `${escHtml(calc.bima_score_700)} <span style="font-size:13px;color:var(--text-muted);">/ 700</span>` : `0 <span style="font-size:13px;color:var(--text-muted);">/ 700</span>`}</div>
          <div class="kpi-sub">${activePkg ? `Rata-rata tertimbang: ${escHtml(score7Str)} / 7,00` : "0,00 / 7,00 (Tidak ada usulan terbuka)"}</div>
        </div>
      </div>

      ${
        !activePkg
          ? `<div class="empty-state-box" id="rev-all-done-box" style="padding:28px 20px;">
               <div style="display:flex;justify-content:center;margin-bottom:8px;color:var(--ok-green);">${svgIcon("check-circle")}</div>
               <h3 style="margin:0 0 6px;color:var(--bima-navy);">
                 ${pendingPackages.length > 0 ? "Penilaian Proposal Tersimpan — Pilih Tugas Berikutnya" : "Semua Penugasan Penilaian Selesai"}
               </h3>
               <p style="margin:0 0 14px;">
                 ${
                   pendingPackages.length > 0
                     ? `Masih terdapat <b>${pendingPackages.length}</b> usulan dalam antrean Anda. Pilih dari daftar antrean atau klik tombol di bawah untuk mulai menilai.`
                     : "Belum ada paket usulan yang menunggu penilaian Anda saat ini (form direset ke 0). Seluruh nilai yang telah dikirim otomatis diteruskan ke alur Validasi WR I."
                 }
               </p>
               <div style="display:flex;justify-content:center;gap:8px;flex-wrap:wrap;">
                 ${
                   pendingPackages.length > 0
                     ? `<button type="button" class="btn btn-primary btn-sm" id="btn-rev-open-next-empty">${svgIcon("clipboard")} Mulai Nilai Antrean (${pendingPackages.length})</button>`
                     : `<button type="button" class="btn btn-primary btn-sm" id="btn-sim-review-empty">${svgIcon("beaker")} Muat Sampel Simulasi Rubrik MIRA</button>`
                 }
               </div>
             </div>`
          : `
      <div class="mira-split-grid">
        <div>
          <h3 class="mira-section-heading">${svgIcon("clipboard")} Antrean Penugasan (${allPackages.length})</h3>
          <div class="mira-queue-list" role="list">
            ${allPackages
              .map((item) => {
                const isActive = item.blind_code === activePkg.blind_code;
                return `
                <button type="button" class="mira-queue-item ${isActive ? "active" : ""}" data-rev-pick="${escHtml(item.blind_code)}" aria-pressed="${isActive ? "true" : "false"}">
                  <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;align-items:center;">
                    <span class="badge badge-blue">${escHtml(item.blind_code)}</span>
                    ${item.is_simulation ? `<span class="badge badge-gold">Simulasi</span>` : `<span class="badge badge-slate">Menunggu Penilaian</span>`}
                  </div>
                  <div class="mira-queue-item-title">${escHtml(item.title)}</div>
                  <div class="mira-queue-item-meta">
                    ${escHtml(item.domain === "pkm" ? "PkM" : "Penelitian")} &bull; Tahap ${escHtml(String(item.stage || "proposal").toUpperCase())} &bull; ${escHtml(formatIdr(item.total_rab_idr || 0))}
                  </div>
                </button>`;
              })
              .join("")}
          </div>
        </div>

        <div>
          <div class="mira-dossier-box">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
              <div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                  <span class="badge badge-blue">${escHtml(activePkg.blind_code)}</span>
                  <span class="badge ${activePkg.domain === "pkm" ? "badge-gold" : "badge-blue"}">${escHtml(activePkg.domain === "pkm" ? "PkM" : "Penelitian")}</span>
                  ${activePkg.scheme_code ? `<span class="badge badge-slate">${escHtml(activePkg.scheme_code)}</span>` : ""}
                  ${activePkg.is_simulation ? `<span class="badge badge-gold">Sampel Simulasi</span>` : `<span class="badge badge-green">Usulan Nyata (Double-Blind)</span>`}
                </div>
                <h3 style="margin:0;font-size:16px;color:var(--bima-navy);">${escHtml(activePkg.title)}</h3>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${
                  docLinks.length > 0
                    ? docLinks
                        .map((d) =>
                          renderPdfOpenActionHtml(d.url, d.label, d.primary ? "btn-primary btn-sm" : "btn-outline btn-sm")
                        )
                        .join("")
                    : `<span class="badge badge-slate">Belum ada dokumen PDF terlampir</span>`
                }
              </div>
            </div>

            <div class="mira-meta-grid">
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Skema &amp; Tahun</div>
                <div class="mira-meta-val">${escHtml(activePkg.scheme_name || activePkg.grant_call_code || "-")} (${escHtml(activePkg.implementation_year || activePkg.proposal_year || 2026)})</div>
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Taksonomi, Roadmap &amp; TKT</div>
                <div class="mira-meta-val">${escHtml(activePkg.science_taxonomy_label || "-")} &bull; TKT ${escHtml(activePkg.tkt_level ?? "-")}</div>
                ${activePkg.institutional_roadmap ? `<div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">Roadmap: ${escHtml(activePkg.institutional_roadmap)}</div>` : ""}
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Keterlibatan Mahasiswa &amp; Mitra</div>
                <div class="mira-meta-val">${escHtml(activePkg.student_count ?? 0)} Mahasiswa &bull; ${activePkg.has_partner ? "Ada Mitra" : "Tanpa Mitra"}</div>
                <div style="margin-top:4px;font-size:12px;">
                  Ethical Clearance: <b>${activePkg.requires_ethical_clearance ? "Diperlukan" : "N/A (Tidak Diperlukan)"}</b>
                </div>
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Target Luaran &amp; LYRA Gate</div>
                <div class="mira-meta-val">
                  ${escHtml(activePkg.target_output_type || "-")}
                  <div style="margin-top:4px;">
                    <span class="badge ${lyraDisc ? "badge-red" : "badge-green"}">${escHtml(activePkg.target_journal_lyra_status || "Belum dicek")}</span>
                  </div>
                </div>
              </div>
            </div>

            <div style="margin-bottom:12px;">
              <div class="mira-meta-label" style="margin-bottom:4px;">Abstrak &amp; Ringkasan Metodologi</div>
              <p style="margin:0;font-size:13px;color:var(--text-primary);line-height:1.55;">${escHtml(activePkg.abstract_text || "Tidak ada abstrak pada paket ini.")}</p>
              ${
                activePkg.keywords
                  ? `<div style="margin-top:6px;font-size:12px;color:var(--text-muted);"><b>Kata Kunci:</b> ${escHtml(activePkg.keywords)} &bull; <b>Jurnal Target:</b> ${escHtml(activePkg.target_journal_title || "-")} (${escHtml(activePkg.target_journal_issn || "-")})</div>`
                  : ""
              }
            </div>

            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px;">
                <span class="mira-meta-label">Ringkasan Rencana Anggaran Biaya (RAB) Diajukan</span>
                <span class="badge ${totalRab > maxBudget ? "badge-red" : "badge-blue"}">Total: ${escHtml(formatIdr(totalRab))} / Plafon ${escHtml(formatIdr(maxBudget))}</span>
              </div>
              ${
                rabItems.length === 0
                  ? `<div style="font-size:12.5px;color:var(--text-muted);">Rincian item RAB tidak dilampirkan; total usulan: <b>${escHtml(formatIdr(totalRab))}</b>.</div>`
                  : `<div class="table-wrap">
                      <table class="mira-table">
                        <thead><tr><th>Kategori</th><th>Uraian Item</th><th>Volume</th><th style="text-align:right;">Subtotal</th></tr></thead>
                        <tbody>
                          ${rabItems
                            .map(
                              (it) => `<tr>
                                <td>${escHtml(it.category || "-")}</td>
                                <td><b>${escHtml(it.item_name || "-")}</b></td>
                                <td>${escHtml(it.volume ?? 1)} ${escHtml(it.unit || "paket")}</td>
                                <td style="text-align:right;"><b>${escHtml(formatIdr(it.subtotal_idr ?? Number(it.volume || 1) * Number(it.unit_price_idr || 0)))}</b></td>
                              </tr>`
                            )
                            .join("")}
                        </tbody>
                      </table>
                    </div>`
              }
            </div>
          </div>

          <div class="mira-stage-tabs" aria-label="Tahap Penilaian MIRA">
            <div class="mira-stage-tab ${activeStage === "proposal" ? "active" : ""}" data-rev-stage-indicator="proposal">
              <strong>1. Tahap Proposal</strong>
              <span>${escHtml(propCountText)} Indikator Borang (100%)</span>
            </div>
            <div class="mira-stage-tab ${activeStage === "monev" ? "active" : ""}" data-rev-stage-indicator="monev">
              <strong>2. Tahap Monev</strong>
              <span>${escHtml(monevCountText)} Indikator Borang (100%)</span>
            </div>
            <div class="mira-stage-tab ${activeStage === "semhas" ? "active" : ""}" data-rev-stage-indicator="semhas">
              <strong>3. Seminar Hasil (Semhas)</strong>
              <span>${escHtml(semhasCountText)} Indikator Borang (100%)</span>
            </div>
          </div>

          <div class="mira-meta-grid" style="margin-bottom:14px;">
            <div class="mira-meta-cell" id="rev-scheme-locked">
              <div class="mira-meta-label">Skema Rubrik Penilaian (Terkunci Otomatis)</div>
              <div class="mira-meta-val" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span>${svgIcon("lock")} <b>${escHtml(getLockedSchemeLabel(activePkg))}</b></span>
                <span class="badge badge-slate">Otomatis dari Usulan</span>
              </div>
            </div>
            <div class="mira-meta-cell" id="rev-stage-locked">
              <div class="mira-meta-label">Tahap Penilaian Aktif (Terkunci Otomatis)</div>
              <div class="mira-meta-val" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span>${svgIcon("lock")} <b>${escHtml(getLockedStageLabel(activeStage, criteria.length))}</b></span>
                <span class="badge badge-blue">Tahap Aktif</span>
              </div>
            </div>
          </div>

          <div class="mira-coi-box">
            <label for="chk-coi-clear">
              <input type="checkbox" id="chk-coi-clear" ${rs.conflict_declared_clear ? "checked" : ""} style="margin-top:3px;" />
              <span>Deklarasi Bebas Konflik Kepentingan (COI): Saya menyatakan tidak memiliki konflik kepentingan keluarga, pembimbingan, kepenulisan bersama, maupun finansial terhadap usulan berkode <code>${escHtml(activePkg.blind_code)}</code> dan akan menilai secara objektif.</span>
            </label>
          </div>

          <div class="alert alert-info" id="rev-weighted-explanation" style="margin-bottom:12px;">
            <b>Penjelasan Nilai Tertimbang:</b>
            Setiap indikator dinilai pada skala <b>1–7</b>. <b>Nilai Tertimbang = Nilai &times; Bobot (%)</b>.
            Total Skor Tertimbang maksimal <b>700</b> (setara Rata-rata Tertimbang <b>7,00 / 7,00</b>).
          </div>

          <div class="table-wrap" style="margin-bottom:14px;">
            <table class="mira-table mira-borang-table">
              <thead>
                <tr>
                  <th width="42">No</th>
                  <th>Indikator / Pertanyaan Penilaian (${escHtml(activeStage.toUpperCase())})</th>
                  <th width="72">Bobot (%)</th>
                  <th width="250">Nilai (1&ndash;7)</th>
                  <th width="115">Nilai Tertimbang</th>
                  <th width="190">Catatan Indikator</th>
                </tr>
              </thead>
              <tbody>
                ${criteria
                  .map((c, cIdx) => {
                    const rowCalc = calc.rows.find((r) => r.criterion_code === c.criterion_code);
                    const curVal = Number(rs.scores[c.criterion_code] || 5);
                    const scoreLabels = getScoreOptionLabels(activeStage, c.criterion_code);
                    const curNote = String(rs.criterion_notes?.[c.criterion_code] || "");
                    return `
                      <tr>
                        <td class="num-col"><b>${cIdx + 1}</b></td>
                        <td>
                          <div><span class="badge badge-slate" style="margin-right:4px;">${escHtml(c.criterion_code)}</span><b>${escHtml(c.label)}</b></div>
                          <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">${escHtml(c.description || "")}</div>
                        </td>
                        <td class="num-col"><b>${escHtml(c.weight_percent)}%</b></td>
                        <td>
                          <div class="mira-score-pill-group" role="radiogroup" aria-label="Nilai indikator ${escHtml(c.label)} (skala 1 sampai 7)">
                            ${[1, 2, 3, 4, 5, 6, 7]
                              .map(
                                (v) => `<button
                                  type="button"
                                  role="radio"
                                  class="mira-score-pill ${curVal === v ? "is-selected" : ""}"
                                  id="rev-score-${escHtml(c.criterion_code)}-${v}"
                                  data-rev-score-code="${escHtml(c.criterion_code)}"
                                  data-rev-score-val="${v}"
                                  aria-checked="${curVal === v ? "true" : "false"}"
                                  title="${v} — ${escHtml(scoreLabels[v] || "")}"
                                >${v}</button>`
                              )
                              .join("")}
                          </div>
                          <div style="font-size:11.5px;color:var(--text-secondary);margin-top:4px;">
                            Terpilih: <b>${curVal}</b> &mdash; ${escHtml(scoreLabels[curVal] || "")}
                          </div>
                        </td>
                        <td class="num-col">
                          <b>${escHtml(rowCalc?.weighted_score_points ?? 0)}</b>
                          <div style="font-size:11.5px;color:var(--text-muted);">${escHtml(Number(rowCalc?.weighted_score_7 ?? 0).toFixed(2).replace(".", ","))} / 7</div>
                        </td>
                        <td>
                          <textarea
                            class="form-textarea"
                            rows="2"
                            id="rev-note-${escHtml(c.criterion_code)}"
                            aria-label="Catatan indikator ${escHtml(c.label)}"
                            data-rev-crit-note="${escHtml(c.criterion_code)}"
                            placeholder="Catatan indikator..."
                            style="min-height:56px;font-size:12px;"
                          >${escHtml(curNote)}</textarea>
                        </td>
                      </tr>`;
                  })
                  .join("")}
                <tr class="mira-borang-total-row">
                  <td colspan="2" style="text-align:right;"><b>Total Borang Penilaian</b></td>
                  <td class="num-col"><b>${escHtml(calc.total_weight)}%</b></td>
                  <td>Skala Maksimal: <b>700</b> (Rata-rata <b>7,00</b>)</td>
                  <td class="num-col"><b>${escHtml(calc.bima_score_700)} / 700</b><div style="font-size:11.5px;color:var(--text-secondary);">${escHtml(score7Str)} / 7,00</div></td>
                  <td></td>
                </tr>
              </tbody>
            </table>
          </div>

          ${
            activeStage === "proposal"
              ? `<div class="grid-2">
                   <div class="form-group">
                     <label class="form-label" for="rev-recommendation">Rekomendasi Kelayakan Didanai</label>
                     <select class="form-select" id="rev-recommendation">
                       ${RECOMMENDATION_OPTIONS.map(
                         (opt) =>
                           `<option value="${escHtml(opt.value)}" ${rs.recommendation === opt.value ? "selected" : ""}>${escHtml(opt.label)}</option>`
                       ).join("")}
                     </select>
                   </div>
                   <div class="form-group">
                     <label class="form-label" for="rev-comment">Catatan Umum Reviewer (Substansi / Metode / RAB / Luaran)</label>
                     <textarea class="form-textarea" id="rev-comment" rows="3" placeholder="Berikan catatan perbaikan atau alasan kelayakan didanai...">${escHtml(rs.comment)}</textarea>
                   </div>
                 </div>`
              : `<div class="form-group">
                   <label class="form-label" for="rev-comment">${activeStage === "monev" ? "Komentar / Masukan Reviewer Monev (Laporan Kemajuan &amp; Luaran)" : "Komentar / Masukan Reviewer Seminar Hasil (Laporan Akhir &amp; Luaran)"}</label>
                   <textarea class="form-textarea" id="rev-comment" rows="3" placeholder="Berikan komentar, catatan kemajuan, atau masukan perbaikan untuk pengusul...">${escHtml(rs.comment)}</textarea>
                 </div>`
          }

          <div style="display:flex;justify-content:flex-end;align-items:center;gap:10px;flex-wrap:wrap;">
            ${
              !rs.conflict_declared_clear
                ? `<span id="rev-submit-reason" class="mira-disabled-hint">Centang deklarasi Bebas Konflik Kepentingan (COI) di atas untuk mengaktifkan pengiriman penilaian.</span>`
                : ""
            }
            <button type="button" class="btn btn-primary" id="btn-submit-review" ${rs.conflict_declared_clear ? "" : "disabled"}>${svgIcon("send")} Simpan &amp; Kirim Penilaian</button>
          </div>
        </div>
      </div>`
      }
    </div>
  `;

  const rerender = () => renderReviewerPage(container, ctx);
  bindPdfOpenHandlers(container);

  const loadSimulation = () => {
    const simPkg = createSimulationReviewPackage(catalog, 1, "proposal");
    state.reviewState = {
      pkg: simPkg,
      stage: "proposal",
      reviewer_slot: "",
      isSimulationActive: true,
      conflict_declared_clear: false,
      scores: {},
      criterion_notes: {},
      recommendation: "layak",
      comment: "",
      _explicitEmpty: false,
    };
    rerender();
  };

  const openFirstPending = () => {
    if (pendingPackages.length === 0) return;
    const first = pendingPackages[0];
    state.reviewState = {
      pkg: first,
      stage: first.stage || "proposal",
      reviewer_slot: first._reviewer_slot || "",
      isSimulationActive: false,
      conflict_declared_clear: false,
      scores: {},
      criterion_notes: {},
      recommendation: "layak",
      comment: "",
      _explicitEmpty: false,
    };
    rerender();
  };

  container.querySelector("#btn-sim-review")?.addEventListener("click", loadSimulation);
  container.querySelector("#btn-sim-review-empty")?.addEventListener("click", loadSimulation);
  container.querySelector("#btn-rev-open-next")?.addEventListener("click", openFirstPending);
  container.querySelector("#btn-rev-open-next-empty")?.addEventListener("click", openFirstPending);

  container.querySelectorAll("[data-rev-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.getAttribute("data-rev-pick");
      const found = allPackages.find((p) => p.blind_code === code);
      if (found) {
        state.reviewState = {
          pkg: found,
          stage: found.stage || "proposal",
          reviewer_slot: found._reviewer_slot || "",
          isSimulationActive: Boolean(found.is_simulation),
          conflict_declared_clear: false,
          scores: {},
          criterion_notes: {},
          recommendation: "layak",
          comment: "",
          _explicitEmpty: false,
        };
        rerender();
      }
    });
  });

  container.querySelector("#chk-coi-clear")?.addEventListener("change", (e) => {
    rs.conflict_declared_clear = Boolean(e.target.checked);
    rerender();
  });

  container.querySelectorAll("[data-rev-score-code]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.getAttribute("data-rev-score-code");
      const val = Number(btn.getAttribute("data-rev-score-val") || 5);
      if (code) {
        rs.scores[code] = val;
        rerender();
      }
    });
  });

  container.querySelectorAll("[data-rev-crit-note]").forEach((ta) => {
    ta.addEventListener("input", (e) => {
      const code = ta.getAttribute("data-rev-crit-note");
      if (code) rs.criterion_notes[code] = e.target.value;
    });
  });

  container.querySelector("#rev-recommendation")?.addEventListener("change", (e) => {
    rs.recommendation = e.target.value;
  });

  container.querySelector("#rev-comment")?.addEventListener("input", (e) => {
    rs.comment = e.target.value;
  });

  container.querySelector("#btn-submit-review")?.addEventListener("click", async () => {
    if (!activePkg) return;
    try {
      const payload = buildReviewResultPayload(rs, lecturer.profile, criteria);
      saveReviewResultToSession(payload);

      let statusNotice = `Penilaian ${payload.blind_code} tersimpan.`;
      const inWorkflow = wfSubs.some(
        (s) => s.submission_id === activePkg.submission_id || s.blind_code === activePkg.blind_code
      );

      if (!activePkg.is_simulation && inWorkflow) {
        const updatedSub = applyReviewToSubmission(activePkg.submission_id || activePkg.blind_code, payload, catalog);
        await syncWorkflowToLocalServer("/api/local/save-review", payload);
        if (activeStage === "proposal") {
          const revCount = Number(updatedSub?.completed_reviews_count || 0);
          if (revCount >= 2 || updatedSub?.workflow_state === "review_completed") {
            statusNotice = `Penilaian ${payload.blind_code} tersimpan & diteruskan ke Validator WR I (2/2 reviewer selesai).`;
          } else {
            statusNotice = `Penilaian ${payload.blind_code} tersimpan — menunggu Reviewer ke-2.`;
          }
        } else {
          statusNotice = `Penilaian tahap ${activeStage === "monev" ? "Monev" : "Seminar Hasil"} (${payload.blind_code}) tersimpan.`;
        }
      } else if (!activePkg.is_simulation) {
        await syncWorkflowToLocalServer("/api/local/save-review", payload);
        statusNotice = `Penilaian ${payload.blind_code} tersimpan & diteruskan ke arsip LP2M.`;
      } else {
        statusNotice = `Penilaian sampel simulasi (${payload.blind_code}) tersimpan pada sesi ini.`;
      }

      // Reset form completely & auto-load next pending assignment or return to clean 0 empty state
      container.querySelector("#btn-rev-dismiss-banner")?.addEventListener("click", () => {
        state.revSuccessBanner = "";
        rerender();
      });

      const { pendingPackages: remaining } = buildPendingReviewerPackages(catalog, lecturer, loadReviewResultsMap(), ctx.allSubs || null);
      state.revSuccessBanner = statusNotice;
      if (remaining.length > 0) {
        state.reviewState = {
          pkg: remaining[0],
          stage: remaining[0].stage || "proposal",
          reviewer_slot: remaining[0]._reviewer_slot || "",
          isSimulationActive: false,
          conflict_declared_clear: false,
          scores: {},
          criterion_notes: {},
          recommendation: "layak",
          comment: "",
          _explicitEmpty: false,
        };
      } else {
        state.reviewState = {
          pkg: null,
          stage: "proposal",
          reviewer_slot: "",
          isSimulationActive: false,
          conflict_declared_clear: false,
          scores: {},
          criterion_notes: {},
          recommendation: "layak",
          comment: "",
          _explicitEmpty: true,
        };
      }

      onToast(statusNotice);
      ctx.onNotificationsChanged?.();
      rerender();
    } catch (err) {
      onToast(err.message, true);
    }
  });
}

export function evaluateProposalDeskEval(proposalPayload, catalog = {}) {
  const prop = proposalPayload?.proposal || proposalPayload || {};
  const gc =
    (catalog?.grant_calls || []).find((g) => Number(g.id) === Number(prop.grant_call_id)) ||
    (catalog?.grant_calls || [])[0] || {
      max_budget_idr: 7000000,
      min_students: 2,
      requires_partner: 0,
    };

  const rab = Number(prop.total_rab_idr || 0);
  const maxBudget = Number(gc.max_budget_idr || 7000000);
  const stuCount = Array.isArray(prop.students) ? prop.students.length : Number(prop.student_count || 0);
  const minStudents = Number(gc.min_students || 2);
  const lyraDisc =
    Boolean(prop.target_journal_discontinued) ||
    String(prop.target_journal_lyra_status || "").toLowerCase().includes("discontinued");
  const hasPdf = Boolean(safePdfHref(prop.proposal_pdf_url));
  const hasCommit = Boolean(safePdfHref(prop.commitment_pdf_url));
  const hasTax = Boolean(
    prop.science_taxonomy_id ||
      (prop.rumpun_ilmu && prop.pohon_ilmu && prop.cabang_ilmu) ||
      prop.science_taxonomy_label
  );
  const hasPartner = Number(gc.requires_partner) !== 1 || Boolean(String(prop.partner_name || "").trim());

  const checks = [
    { code: "ADM-TITLE", label: "Judul & Abstrak Memenuhi Panjang Minimal", ok: String(prop.title || "").trim().length >= 10 },
    { code: "ADM-TAX", label: "Taksonomi Keilmuan 3-Tingkat Terisi", ok: hasTax },
    { code: "ADM-STU", label: `Keterlibatan Minimal ${minStudents} Mahasiswa`, ok: stuCount >= minStudents },
    { code: "ADM-PARTNER", label: "Kesesuaian Mitra Sasaran Skema", ok: hasPartner },
    { code: "ADM-RAB", label: `Pagu RAB <= ${formatIdr(maxBudget)}`, ok: rab > 0 && rab <= maxBudget },
    { code: "ADM-LYRA", label: "Jurnal Target Tidak Berstatus Scopus DISCONTINUED", ok: !lyraDisc },
    { code: "ADM-DOCS", label: "Kelengkapan Tautan Proposal PDF & Surat Pernyataan", ok: hasPdf && hasCommit },
  ];

  const allPassed = checks.every((c) => c.ok);
  return {
    submission_id: prop.submission_id || "DESK-SIM-001",
    title: prop.title || "(Usulan Tanpa Judul)",
    domain: prop.domain || gc.domain || "research",
    checks,
    eligible_for_review: allPassed,
    status_label: allPassed ? "LOLOS DESK EVAL (Lanjut ke Reviewer)" : "TIDAK LOLOS DESK EVAL / PERLU PERBAIKAN",
  };
}

function normalizePersonLookupName(raw = "") {
  return String(raw || "")
    .toLowerCase()
    .replace(/\b(prof|dr|ir|h|hj|phd|ph\.d|m\.?kom|m\.?pd|m\.?m|m\.?si|m\.?t|m\.?ak|m\.?sc|m\.?ba|s\.?kom|s\.?pd|s\.?e|s\.?t|s\.?sos|s\.?si|s\.?ak|s\.?hum|a\.?md|sh|mh)\b\.?/gi, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function summarizeLeaderExternalGrants(entry = {}, catalog = {}, storage = globalThis.localStorage) {
  const leaderKey = String(entry?._leader_key || entry?.leader_key || "").trim();
  const leaderNorm = String(entry?._leader_norm_name || "").trim();
  if (!leaderKey && !leaderNorm) {
    if (entry?.anon_external_grant_summary && typeof entry.anon_external_grant_summary === "object") {
      return entry.anon_external_grant_summary;
    }
    return {
      count: 0,
      funders: [],
      text: "Ketua Pengusul (Anonim) — Belum ada riwayat hibah eksternal disetujui",
    };
  }
  const allExternal = [
    ...(Array.isArray(catalog?.external_grants) ? catalog.external_grants : []),
    ...loadAdminExternalOverlay(storage),
  ];
  const rejectedOrDraft = new Set(["ditolak", "rejected", "draft", "submitted", "usulan", "dibatalkan", "gagal"]);
  const approvedStates = new Set([
    "didanai",
    "disetujui",
    "dicairkan",
    "selesai",
    "berjalan",
    "lulus",
    "funded",
    "approved",
    "disbursed",
    "completed",
    "active",
    "accepted",
  ]);
  const seenKeys = new Set();
  const funders = [];
  let count = 0;

  for (const rec of allExternal) {
    if (!rec || typeof rec !== "object") continue;
    const recKey = String(rec.leader_key || "").trim();
    const recNorm = normalizePersonLookupName(rec.leader_name || "");
    const matched =
      (leaderKey && recKey && leaderKey === recKey) ||
      (leaderNorm && recNorm && (leaderNorm === recNorm || recNorm.includes(leaderNorm) || leaderNorm.includes(recNorm)));
    if (!matched) continue;

    const fs = String(rec.funding_status || "").trim().toLowerCase();
    const isApproved =
      approvedStates.has(fs) || (!rejectedOrDraft.has(fs) && Number(rec.approved_amount || 0) > 0);
    if (!isApproved) continue;

    const dedup = String(rec.external_key || rec.id || `${rec.title}_${rec.fiscal_year}`);
    if (seenKeys.has(dedup)) continue;
    seenKeys.add(dedup);
    count += 1;

    const srcKey = String(rec.source_type || "").toLowerCase();
    const funderLabel = String(
      rec.funder_label || EXTERNAL_SOURCE_LABELS[srcKey] || rec.source_type?.toUpperCase() || rec.scheme_name || "Eksternal"
    ).trim();
    if (funderLabel && !funders.includes(funderLabel)) {
      funders.push(funderLabel);
    }
  }

  return {
    count,
    funders,
    text:
      count > 0
        ? `Ketua Pengusul (Anonim) — Riwayat Hibah Eksternal: ${count} kali disetujui (${funders.join(", ")})`
        : "Ketua Pengusul (Anonim) — Belum ada riwayat hibah eksternal disetujui",
  };
}

export function createSimulationValidatorEntry(catalog = {}) {
  const gc = (catalog?.grant_calls || [])[0] || {
    id: 1,
    code: "MIRA-RES-2026-1",
    domain: "research",
    scheme_name: "Penelitian Pemula (PP)",
    max_budget_idr: 2000000,
    termin_1_percent: 70,
    termin_2_percent: 30,
  };
  const scheme = getSchemeByCode(catalog, gc.domain || "research", "PP");
  const maxBudget = Number(scheme?.max_budget_idr || 2000000);
  const rawCode = String(gc.code || "").trim();
  const cleanCode = rawCode.toUpperCase().startsWith("NOVA-") ? `MIRA-${rawCode.slice(5)}` : rawCode || "MIRA-RES-2026-1";
  const rabItems = [
    {
      sequence: 1,
      category: "Pengumpulan Data & Survei Lapangan",
      item_name: "Survei Lapangan UMKM Malang Raya",
      volume: 1,
      unit: "paket",
      unit_price_idr: 800000,
      requested_subtotal_idr: 800000,
      approved_subtotal_idr: 800000,
    },
    {
      sequence: 2,
      category: "Analisis Laboratorium / Pengujian",
      item_name: "Komputasi & Validasi Model",
      volume: 1,
      unit: "paket",
      unit_price_idr: 600000,
      requested_subtotal_idr: 600000,
      approved_subtotal_idr: 600000,
    },
    {
      sequence: 3,
      category: "Publikasi Ilmiah & HKI",
      item_name: "APC Jurnal Terakreditasi SINTA 5-6",
      volume: 1,
      unit: "paket",
      unit_price_idr: 500000,
      requested_subtotal_idr: 500000,
      approved_subtotal_idr: 500000,
    },
  ];
  const reqTotal = 1900000;
  return {
    is_simulation: true,
    submission_id: "VAL-SIM-2026-001",
    blind_code: "BLIND-SIM-RES-001",
    grant_call_id: Number(gc.id || 1),
    grant_call_code: cleanCode,
    scheme_code: scheme?.code || "PP",
    scheme_name: scheme?.label || gc.scheme_name || "Penelitian Pemula (PP)",
    scheme_max_budget_idr: maxBudget,
    domain: gc.domain || "research",
    title: "[Simulasi WR I] Model Prediktif Ketahanan UMKM Melalui Literasi Keuangan Digital",
    leader_name: "Ketua Pengusul (Anonim)",
    _leader_key: "",
    _leader_norm_name: "",
    target_output_type: scheme?.target_output || "Laporan penelitian, jurnal nasional terakreditasi Sinta 5-6",
    target_journal_title: "International Journal of Cyber and IT Service Management (IJCITSM)",
    target_journal_lyra_status: "SINTA S1 (Terverifikasi LYRA)",
    target_journal_discontinued: false,
    r1_score: 620,
    r2_score: 588,
    r3_score: null,
    completed_reviews_count: 2,
    average_score: 604,
    reviewer_recommendation: "layak",
    reviewer_recommendations: ["layak", "layak"],
    reviewer_notes: "[Reviewer 1]: Metodologi kuat, luaran jelas. | [Reviewer 2]: Komponen RAB sudah wajar sesuai skema PP.",
    reviews: [
      {
        reviewer_slot: "reviewer_1",
        stage: "proposal",
        bima_score_700: 620,
        weighted_score_7: 6.2,
        recommendation: "layak",
        overall_comment: "Metodologi kuat, luaran jelas.",
        criteria_scores: [
          { criterion_code: "MIRA-1", label: "Kualitas & Kebaruan Perumusan Masalah", weight_percent: 25, raw_score: 6, weighted_score_points: 150, note: "Rumusan masalah tajam." },
          { criterion_code: "MIRA-2", label: "Kesesuaian Metodologi & Pendekatan", weight_percent: 25, raw_score: 7, weighted_score_points: 175, note: "Metode valid." },
        ],
      },
      {
        reviewer_slot: "reviewer_2",
        stage: "proposal",
        bima_score_700: 588,
        weighted_score_7: 5.88,
        recommendation: "layak",
        overall_comment: "Komponen RAB sudah wajar sesuai skema PP.",
        criteria_scores: [
          { criterion_code: "MIRA-1", label: "Kualitas & Kebaruan Perumusan Masalah", weight_percent: 25, raw_score: 6, weighted_score_points: 150, note: "Relevan dengan UMKM." },
          { criterion_code: "MIRA-2", label: "Kesesuaian Metodologi & Pendekatan", weight_percent: 25, raw_score: 6, weighted_score_points: 150, note: "Dapat direplikasi." },
        ],
      },
    ],
    max_budget_idr: maxBudget,
    termin_1_percent: Number(gc.termin_1_percent || 70),
    termin_2_percent: Number(gc.termin_2_percent || 30),
    workflow_state: "review_completed",
    contract_number: "",
    decision_note: "",
    rab_items: rabItems,
    requested_total_idr: reqTotal,
    approved_total_idr: reqTotal,
    disbursements: [
      {
        sequence: 1,
        stage_label: "Termin 1 (70%)",
        amount: Math.round(reqTotal * 0.7),
        status: "scheduled",
        transfer_reference: "",
        condition_notes: "Cair setelah penetapan pendanaan & SK/Kontrak terbit",
      },
      {
        sequence: 2,
        stage_label: "Termin 2 (30%)",
        amount: reqTotal - Math.round(reqTotal * 0.7),
        status: "scheduled",
        transfer_reference: "",
        condition_notes: "Terkunci hingga Laporan Akhir, SPJ & Luaran Wajib terverifikasi",
      },
    ],
  };
}

export function normalizeValidatorEntry(rawPayload, catalog = {}) {
  const prop = rawPayload?.proposal || rawPayload || {};
  const domain = String(prop.domain || "research").toLowerCase() === "pkm" ? "pkm" : "research";
  const gc =
    (catalog?.grant_calls || []).find((g) => Number(g.id) === Number(prop.grant_call_id)) ||
    (catalog?.grant_calls || []).find((g) => g.domain === domain) ||
    { id: 1, code: domain === "pkm" ? "MIRA-PKM-2026-1" : "MIRA-RES-2026-1", max_budget_idr: 12500000, termin_1_percent: 70, termin_2_percent: 30 };

  const schemeObj = getSchemeByCode(catalog, domain, prop.scheme_code);
  const rabAdjustments = Array.isArray(prop.rab_adjustments) ? prop.rab_adjustments : [];
  const rabItems = Array.isArray(prop.rab_items)
    ? prop.rab_items.map((it, idx) => {
        const vol = Number(it.volume || 1);
        const price = Number(it.unit_price_idr || 0);
        const reqSub = Math.round(Number(it.requested_subtotal_idr ?? it.subtotal_idr ?? vol * price));
        const adjMatch = rabAdjustments.find(
          (a) => Number(a?.sequence || 0) === Number(it.sequence || idx + 1) || String(a?.item_name || "") === String(it.item_name || "")
        );
        const appSub = Math.round(Number(it.approved_subtotal_idr ?? adjMatch?.approved_subtotal_idr ?? reqSub));
        return {
          id: it.id ?? null,
          sequence: Number(it.sequence || idx + 1),
          category: String(it.category || "Lainnya"),
          item_name: String(it.item_name || `Item #${idx + 1}`),
          volume: vol,
          unit: String(it.unit || "paket"),
          unit_price_idr: price,
          requested_subtotal_idr: reqSub,
          approved_subtotal_idr: appSub,
        };
      })
    : [];

  const reqTotal = Math.round(
    Number(prop.requested_total_idr ?? prop.total_rab_idr ?? rabItems.reduce((a, b) => a + b.requested_subtotal_idr, 0))
  );
  const maxBudget = Number(prop.scheme_max_budget_idr || schemeObj?.max_budget_idr || prop.max_budget_idr || gc.max_budget_idr || 2000000);
  const rawAppFromSub =
    prop.approved_total_idr ??
    prop.validator_decision?.approved_budget_idr ??
    (["funded", "contracted", "disbursed_t1", "monev", "semhas", "final_report", "output_verified", "disbursed_t2", "closed"].includes(String(prop.workflow_state || "").toLowerCase())
      ? prop.approved_budget_idr
      : undefined);
  const appTotal = Math.round(Number(rawAppFromSub ?? Math.min(reqTotal, maxBudget)));
  const t1Pct = Number(prop.termin_1_percent || gc.termin_1_percent || 70);
  const t2Pct = Number(prop.termin_2_percent || gc.termin_2_percent || 30);
  const t1Amt = Math.round(appTotal * (t1Pct / 100));
  const t2Amt = Math.max(0, appTotal - t1Amt);

  // Extract proposal-stage reviews and compute R1/R2/R3/avg cleanly
  const propReviews = Array.isArray(prop.reviews)
    ? prop.reviews.filter((r) => !r.stage || String(r.stage).toLowerCase() === "proposal")
    : [];
  const revScoreFromObj = (rv) => {
    if (!rv) return null;
    if (rv.bima_score_700 != null && Number.isFinite(Number(rv.bima_score_700))) return Number(Number(rv.bima_score_700).toFixed(2));
    if (rv.weighted_score_7 != null && Number.isFinite(Number(rv.weighted_score_7))) return Number((Number(rv.weighted_score_7) * 100).toFixed(2));
    if (rv.weighted_score_100 != null && Number.isFinite(Number(rv.weighted_score_100))) return Number(((Number(rv.weighted_score_100) / 100) * 700).toFixed(2));
    return null;
  };
  const r1Score = prop.r1_score ?? revScoreFromObj(propReviews[0]);
  const r2Score = prop.r2_score ?? revScoreFromObj(propReviews[1]);
  const r3Score = prop.r3_score ?? revScoreFromObj(propReviews[2]);
  const validScores = [r1Score, r2Score, r3Score].filter((v) => v != null && Number.isFinite(Number(v))).map(Number);
  const avgScore =
    prop.average_score ??
    (validScores.length > 0 ? Number((validScores.reduce((a, b) => a + b, 0) / validScores.length).toFixed(2)) : null);

  const revRecs = Array.isArray(prop.reviewer_recommendations) && prop.reviewer_recommendations.length > 0
    ? prop.reviewer_recommendations
    : propReviews.map((r) => r.recommendation).filter(Boolean);
  const revNotes =
    prop.reviewer_notes ||
    propReviews
      .map((r, i) => (r.overall_comment ? `[Reviewer ${i + 1}]: ${r.overall_comment}` : ""))
      .filter(Boolean)
      .join(" | ");

  const rawCode = String(prop.grant_call_code || gc.code || "").trim();
  const cleanCode = rawCode.toUpperCase().startsWith("NOVA-")
    ? `MIRA-${rawCode.slice(5)}`
    : rawCode || (domain === "pkm" ? "MIRA-PKM-2026-1" : "MIRA-RES-2026-1");

  // Internal leader key/name ONLY for matching external grants (never rendered in Validator UI)
  const rawLeaderName = String(prop.leader?.name || prop.leader_name || "").trim();
  const rawLeaderKey = String(prop.leader?.key || prop.leader_key || "").trim();
  const subId = String(prop.submission_id || prop.id || `VAL-${Date.now().toString(36).toUpperCase()}`);
  return {
    is_simulation: Boolean(prop.is_simulation),
    _from_workflow: Boolean(prop._from_workflow),
    _updated_at: String(prop.updated_at || ""),
    _leader_key: rawLeaderKey,
    _leader_person_id: prop.leader?.person_id ?? prop.leader_person_id ?? null,
    _leader_norm_name: normalizePersonLookupName(rawLeaderName),
    anon_external_grant_summary: prop.anon_external_grant_summary || null,
    submission_id: subId,
    blind_code: String(prop.blind_code || `BLIND-${subId.slice(-6).toUpperCase()}`),
    grant_call_id: Number(prop.grant_call_id || gc.id || 1),
    grant_call_code: cleanCode,
    scheme_code: prop.scheme_code || schemeObj?.code || "",
    scheme_name: prop.scheme_name || schemeObj?.label || gc.scheme_name || (domain === "pkm" ? "PkM Kemitraan Internal" : "Penelitian Dosen Internal"),
    scheme_max_budget_idr: maxBudget,
    domain,
    title: String(prop.title || "(Usulan Tanpa Judul)"),
    leader_name: "Ketua Pengusul (Anonim)",
    target_output_type: String(prop.target_output_type || "-"),
    target_journal_title: String(prop.target_journal_title || "-"),
    target_journal_lyra_status: String(prop.target_journal_lyra_status || "Belum dicek"),
    target_journal_discontinued: Boolean(prop.target_journal_discontinued),
    institutional_roadmap: String(prop.institutional_roadmap || ""),
    partner_name: String(prop.partner_name || ""),
    r1_score: r1Score,
    r2_score: r2Score,
    r3_score: r3Score,
    reviews: propReviews,
    completed_reviews_count: Math.max(
      Number(prop.completed_reviews_count || 0),
      propReviews.length,
      validScores.length
    ),
    average_score: avgScore,
    reviewer_recommendation: prop.reviewer_recommendation || revRecs[0] || "",
    reviewer_recommendations: revRecs,
    reviewer_notes: revNotes,
    max_budget_idr: maxBudget,
    termin_1_percent: t1Pct,
    termin_2_percent: t2Pct,
    workflow_state: String(prop.workflow_state || "blind_review"),
    contract_number: String(prop.contract_number || prop.sk_number || ""),
    decision_note: String(prop.decision_note || prop.decision_reason || prop.decision_notes || ""),
    rab_items: rabItems,
    requested_total_idr: reqTotal,
    approved_total_idr: appTotal,
    disbursements:
      Array.isArray(prop.disbursements) && prop.disbursements.length > 0
        ? prop.disbursements
        : [
            {
              sequence: 1,
              stage_label: `Termin 1 (${t1Pct}%)`,
              amount: t1Amt,
              status: "scheduled",
              transfer_reference: "",
              condition_notes: "Cair setelah penetapan pendanaan & SK/Kontrak terbit",
            },
            {
              sequence: 2,
              stage_label: `Termin 2 (${t2Pct}%)`,
              amount: t2Amt,
              status: "scheduled",
              transfer_reference: "",
              condition_notes: "Terkunci hingga Laporan Akhir, SPJ & Luaran Wajib terverifikasi",
            },
          ],
  };
}

export function computeValidatorTotals(entry) {
  const items = Array.isArray(entry?.rab_items) ? entry.rab_items : [];
  const requested =
    items.length > 0
      ? items.reduce((acc, it) => acc + Math.max(0, Math.round(Number(it.requested_subtotal_idr || 0))), 0)
      : Math.max(0, Math.round(Number(entry?.requested_total_idr || 0)));
  // Validator WR I modifies ONLY total approved RAB directly
  const rawApproved = entry?.approved_total_idr;
  const approved =
    rawApproved != null && Number.isFinite(Number(rawApproved))
      ? Math.max(0, Math.round(Number(rawApproved)))
      : items.length > 0
        ? items.reduce((acc, it) => acc + Math.max(0, Math.round(Number(it.approved_subtotal_idr ?? it.requested_subtotal_idr ?? 0))), 0)
        : requested;

  const maxBudget = Number(entry?.scheme_max_budget_idr || entry?.max_budget_idr || 2000000);
  const t1Pct = Number(entry?.termin_1_percent || 70);
  const t1Amount = Math.round(approved * (t1Pct / 100));
  const t2Amount = Math.max(0, approved - t1Amount);

  return {
    requested_total_idr: requested,
    approved_total_idr: approved,
    efficiency_delta_idr: requested - approved,
    max_budget_idr: maxBudget,
    over_budget: maxBudget > 0 && approved > maxBudget,
    termin_1_amount_idr: t1Amount,
    termin_2_amount_idr: t2Amount,
  };
}

const WORKFLOW_STATE_LABELS = {
  draft: "Draf",
  submitted: "Terkirim",
  desk_eval: "Cek Kelengkapan LP2M",
  returned_for_revision: "Perbaikan (7 Hari)",
  blind_review: "Penilaian Reviewer",
  review_completed: "Siap Validasi WR I",
  funded: "Didanai",
  rejected: "Tidak Didanai",
  monev: "Monev Kemajuan",
  semhas: "Seminar Hasil",
  final_report: "Laporan Akhir",
  output_verified: "Luaran Terverifikasi",
  closed: "Selesai",
};

const DISBURSEMENT_STATUS_LABELS = {
  scheduled: "Terjadwal",
  ready: "Siap Cair",
  approved: "Disetujui",
  disbursed: "Dicairkan",
};

function formatWorkflowLabel(wf) {
  const k = String(wf || "").trim().toLowerCase();
  return WORKFLOW_STATE_LABELS[k] || String(wf || "-");
}

function formatDisbStatusLabel(st) {
  const k = String(st || "").trim().toLowerCase();
  return DISBURSEMENT_STATUS_LABELS[k] || String(st || "-");
}

export function canApproveTerminDisbursement(entry, sequence) {
  const state = String(entry?.workflow_state || "blind_review");
  if (Number(sequence) === 1) {
    if (!["funded", "monev", "semhas", "final_report", "output_verified", "closed"].includes(state)) {
      return { ok: false, reason: "Termin 1 (70%) hanya dapat disetujui setelah proposal ditetapkan Didanai." };
    }
    return { ok: true, reason: "" };
  }
  if (!["output_verified", "disbursed_t2", "closed"].includes(state)) {
    return {
      ok: false,
      reason: `TERKUNCI: Termin 2 (30%) hanya dapat disetujui setelah proyek mencapai tahap Luaran Terverifikasi / output_verified (saat ini: ${formatWorkflowLabel(state)}).`,
    };
  }
  return { ok: true, reason: "" };
}

export function computeValidatorScoreMetrics(entry) {
  const toBima = (val) => {
    if (val == null || val === "") return null;
    const n = Number(val);
    if (!Number.isFinite(n)) return null;
    if (n <= 7) return Number((n * 100).toFixed(2));
    if (n <= 100) return Number(((n / 100) * 700).toFixed(2));
    return Number(n.toFixed(2));
  };
  const r1 = toBima(entry?.r1_score);
  const r2 = toBima(entry?.r2_score);
  const r3 = toBima(entry?.r3_score);
  const vals = [r1, r2, r3].filter((v) => v != null);
  const completedCount = Math.max(Number(entry?.completed_reviews_count || 0), vals.length);
  const avgBima =
    vals.length > 0
      ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2))
      : toBima(entry?.average_score);
  const spread = vals.length >= 2 ? Number((Math.max(...vals) - Math.min(...vals)).toFixed(2)) : 0;
  const recs = Array.isArray(entry?.reviewer_recommendations) ? entry.reviewer_recommendations : [];
  const opposingRecs = recs.includes("layak") && recs.includes("tidak_layak");
  const wideSpreadAlert = spread > 100 || opposingRecs;
  const readyForDecision = completedCount >= 2;
  const toScale7 = (b) => (b != null ? Number((b / 100).toFixed(2)) : null);
  return {
    r1_bima: r1,
    r2_bima: r2,
    r3_bima: r3,
    avg_bima: avgBima,
    r1_7: toScale7(r1),
    r2_7: toScale7(r2),
    r3_7: toScale7(r3),
    avg_7: toScale7(avgBima),
    spread_bima: spread,
    wide_spread_alert: wideSpreadAlert,
    completed_reviews_count: completedCount,
    ready_for_decision: readyForDecision,
  };
}

export function mergeReviewResultIntoValidatorEntry(entry, reviewResult) {
  if (!entry || !reviewResult) return entry;
  const bimaScore = Number(
    reviewResult.bima_score_700 ??
      (reviewResult.weighted_score_7 != null
        ? Number(reviewResult.weighted_score_7) * 100
        : (Number(reviewResult.weighted_score_100 || 0) / 100) * 700)
  );
  const next = { ...entry };
  if (next.r1_score == null) {
    next.r1_score = Number(bimaScore.toFixed(2));
  } else if (next.r2_score == null) {
    next.r2_score = Number(bimaScore.toFixed(2));
  } else {
    next.r3_score = Number(bimaScore.toFixed(2));
  }
  const recs = Array.isArray(next.reviewer_recommendations) ? [...next.reviewer_recommendations] : [];
  if (reviewResult.recommendation) {
    recs.push(reviewResult.recommendation);
    next.reviewer_recommendation = reviewResult.recommendation;
  }
  next.reviewer_recommendations = recs;
  const m = computeValidatorScoreMetrics({ ...next, completed_reviews_count: undefined });
  next.completed_reviews_count = m.completed_reviews_count;
  next.average_score = m.avg_bima;
  if (m.ready_for_decision && (!next.workflow_state || next.workflow_state === "blind_review")) {
    next.workflow_state = "review_completed";
  }
  if (reviewResult.overall_comment) {
    next.reviewer_notes = [next.reviewer_notes, `[Reviewer #${m.completed_reviews_count}]: ${reviewResult.overall_comment}`]
      .filter(Boolean)
      .join(" | ");
  }
  return next;
}

export function buildValidatorDecisionPayload(entry, validatorProfile, decision = "funded") {
  const totals = computeValidatorTotals(entry);
  if (decision === "funded") {
    if (totals.approved_total_idr <= 0) {
      throw new Error("Total RAB disetujui WR I harus lebih besar dari Rp0.");
    }
    if (totals.over_budget) {
      throw new Error(`Total RAB disetujui (${formatIdr(totals.approved_total_idr)}) melebihi plafon maksimal skema (${formatIdr(totals.max_budget_idr)}).`);
    }
  } else if (decision === "rejected" && !String(entry?.decision_note || "").trim()) {
    throw new Error("Catatan alasan penolakan wajib diisi sebelum menolak pendanaan.");
  }

  return {
    schema_version: "1.0",
    kind: VALIDATOR_DECISION_KIND,
    exported_at: new Date().toISOString(),
    validator: {
      key: validatorProfile?.key || "",
      person_id: validatorProfile?.person_id ?? null,
      name: validatorProfile?.display_name || validatorProfile?.name || "",
      role_label: "Validator (WR I)",
    },
    submission_id: entry.submission_id,
    blind_code: entry.blind_code || "",
    domain: entry.domain || "research",
    grant_call_id: Number(entry.grant_call_id || 1),
    decision,
    workflow_state: entry.workflow_state || (decision === "funded" ? "funded" : "rejected"),
    contract_number: String(entry.contract_number || "").trim(),
    decision_note: String(entry.decision_note || "").trim(),
    requested_total_idr: totals.requested_total_idr,
    approved_total_idr: decision === "rejected" ? 0 : totals.approved_total_idr,
    reason: String(entry.decision_note || "").trim(),
    budget_adjustments: (entry.rab_items || []).map((it) => ({
      sequence: it.sequence,
      category: it.category,
      item_name: it.item_name,
      requested_subtotal_idr: Number(it.requested_subtotal_idr || 0),
      approved_subtotal_idr: Number(it.requested_subtotal_idr || 0),
    })),
    rab_adjustments: (entry.rab_items || []).map((it) => ({
      sequence: it.sequence,
      category: it.category,
      item_name: it.item_name,
      requested_subtotal_idr: Number(it.requested_subtotal_idr || 0),
      approved_subtotal_idr: Number(it.requested_subtotal_idr || 0),
    })),
    disbursements: (entry.disbursements || []).map((d) => ({
      sequence: d.sequence,
      stage_label: d.stage_label,
      amount: Number(d.amount || 0),
      status: d.status || "scheduled",
      transfer_reference: String(d.transfer_reference || "").trim(),
    })),
    is_simulation: Boolean(entry.is_simulation),
  };
}

export function loadValidatorQueue(catalog = {}, storage = globalThis.localStorage) {
  const fromCatalog = (catalog?.validator_queue || []).map((item) => normalizeValidatorEntry({ ...item, source: "catalog" }, catalog));
  const fromLocal = readJsonStorage(VALIDATOR_QUEUE_STORAGE_KEY, [], storage);
  const localArr = Array.isArray(fromLocal) ? fromLocal.map((item) => normalizeValidatorEntry(item, catalog)) : [];
  const merged = [];
  const seen = new Set();

  for (const item of [...fromCatalog, ...localArr]) {
    const id = String(item.submission_id || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    merged.push(item);
  }
  return merged;
}

export function saveValidatorQueue(queueItems = [], storage = globalThis.localStorage) {
  const clean = (queueItems || []).filter((it) => it && !it.is_simulation);
  return writeJsonStorage(VALIDATOR_QUEUE_STORAGE_KEY, clean, storage);
}

const VALIDATOR_ELIGIBLE_STATES = new Set([
  "blind_review",
  "review_completed",
  "funded",
  "contracted",
  "disbursed_t1",
  "monev",
  "semhas",
  "final_report",
  "output_verified",
  "disbursed_t2",
  "closed",
  "rejected",
]);

const VALIDATOR_FUNDED_STATES = new Set([
  "funded",
  "contracted",
  "disbursed_t1",
  "monev",
  "semhas",
  "final_report",
  "output_verified",
  "disbursed_t2",
  "closed",
]);

const fmtBima7 = (b) => (b != null ? `${b} / 700 (${Number(b / 100).toFixed(2).replace(".", ",")} / 7,00)` : "-");

export function renderValidatorPage(container, ctx) {
  const { catalog, lecturer, state, onToast, openConfirmModal } = ctx;

  // Strict Validator Gate
  if (!isLecturerValidator(lecturer)) {
    container.innerHTML = renderRoleBlockedCardHtml("validator");
    return;
  }

  const assignedBy = getRoleAssignedBy(lecturer);
  const wfSubs = Array.isArray(ctx.allSubs) ? ctx.allSubs : loadWorkflowSubmissions(catalog);
  const fromWorkflow = wfSubs
    .filter((s) => VALIDATOR_ELIGIBLE_STATES.has(String(s.workflow_state || "").toLowerCase()))
    .map((s) => normalizeValidatorEntry({ ...s, _from_workflow: true }, catalog));

  const legacyQueue = loadValidatorQueue(catalog);
  const realMerged = [];
  const seenIds = new Set();
  for (const item of [...fromWorkflow, ...legacyQueue]) {
    if (!item || item.is_simulation) continue;
    const id = String(item.submission_id || "").trim();
    if (!id || seenIds.has(id)) continue;
    seenIds.add(id);
    realMerged.push(item);
  }

  const simEntry = createSimulationValidatorEntry(catalog);
  const allEntries = realMerged.length > 0 ? realMerged : [simEntry];

  if (!state.validatorState) {
    const firstPending = allEntries.find((e) => ["blind_review", "review_completed"].includes(String(e.workflow_state || "").toLowerCase()));
    state.validatorState = {
      selectedId: (firstPending || allEntries[0])?.submission_id || "",
      filter: "all",
      _clearedEmpty: false,
      entriesById: Object.fromEntries(allEntries.map((e) => [e.submission_id, e])),
    };
  } else {
    const nextMap = {};
    for (const e of allEntries) {
      const prev = state.validatorState.entriesById?.[e.submission_id];
      if (prev && prev._updated_at === e._updated_at && !e._from_workflow) {
        nextMap[e.submission_id] = prev;
      } else if (prev && prev._from_workflow && prev._updated_at === e._updated_at && prev.workflow_state === e.workflow_state) {
        nextMap[e.submission_id] = prev;
      } else {
        nextMap[e.submission_id] = e;
      }
    }
    state.validatorState.entriesById = nextMap;
    if (state.validatorState.selectedId && !nextMap[state.validatorState.selectedId]) {
      state.validatorState.selectedId = "";
    }
    if (!state.validatorState._clearedEmpty && !state.validatorState.selectedId && allEntries.length > 0) {
      state.validatorState.selectedId = allEntries[0].submission_id;
    }
  }

  const vs = state.validatorState;
  const allList = Object.values(vs.entriesById);
  const pendingDecisionList = allList.filter((it) => ["blind_review", "review_completed"].includes(String(it.workflow_state || "").toLowerCase()));
  const fundedList = allList.filter((it) => VALIDATOR_FUNDED_STATES.has(String(it.workflow_state || "").toLowerCase()));
  const rejectedList = allList.filter((it) => String(it.workflow_state || "").toLowerCase() === "rejected");
  const valFilter = String(vs.filter || "all");
  const entriesList = allList.filter((it) => {
    const wf = String(it.workflow_state || "").toLowerCase();
    if (valFilter === "pending") return ["blind_review", "review_completed"].includes(wf);
    if (valFilter === "funded") return VALIDATOR_FUNDED_STATES.has(wf);
    if (valFilter === "rejected") return wf === "rejected";
    return true;
  });
  const active = vs.selectedId ? vs.entriesById[vs.selectedId] || null : null;
  const activeMetrics = active ? computeValidatorScoreMetrics(active) : null;
  const totals = active ? computeValidatorTotals(active) : { requested_total_idr: 0, approved_total_idr: 0, efficiency_delta_idr: 0, max_budget_idr: 0, over_budget: false };
  const extHistory = active ? summarizeLeaderExternalGrants(active, catalog) : null;

  const lyraDisc = active
    ? Boolean(active.target_journal_discontinued) ||
      String(active.target_journal_lyra_status || "").toLowerCase().includes("discontinued")
    : false;

  const activeReviewsList = active
    ? (Array.isArray(active.reviews) && active.reviews.length > 0
        ? active.reviews
        : [
            activeMetrics?.r1_bima != null ? { reviewer_slot: "reviewer_1", bima_score_700: activeMetrics.r1_bima, weighted_score_7: activeMetrics.r1_7, recommendation: active.reviewer_recommendations?.[0] || "-", overall_comment: "", criteria_scores: [] } : null,
            activeMetrics?.r2_bima != null ? { reviewer_slot: "reviewer_2", bima_score_700: activeMetrics.r2_bima, weighted_score_7: activeMetrics.r2_7, recommendation: active.reviewer_recommendations?.[1] || "-", overall_comment: "", criteria_scores: [] } : null,
            activeMetrics?.r3_bima != null ? { reviewer_slot: "reviewer_3", bima_score_700: activeMetrics.r3_bima, weighted_score_7: activeMetrics.r3_7, recommendation: active.reviewer_recommendations?.[2] || "-", overall_comment: "", criteria_scores: [] } : null,
          ].filter(Boolean))
    : [];

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <h2 class="card-title">${svgIcon("shield")} Validasi RAB &amp; Keputusan Pendanaan (WR I)</h2>
            <span class="badge badge-green">${svgIcon("check-circle")} Ditunjuk ${escHtml(assignedBy)}</span>
          </div>
          <p class="card-subtitle">Validasi anonim hasil penilaian 2/2 Reviewer (skala 700 / 7), riwayat hibah eksternal ketua pengusul, penyesuaian Total RAB disetujui, dan penetapan Didanai / Ditolak.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <span class="badge ${pendingDecisionList.length > 0 ? "badge-blue" : "badge-green"}">Menunggu Validasi: ${escHtml(pendingDecisionList.length)}</span>
        </div>
      </div>

      ${
        state.valSuccessBanner
          ? `<div class="alert alert-success" role="status" id="val-submit-success-banner" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
               <span><b>${svgIcon("check-circle")} Keputusan WR I Tersimpan:</b> ${escHtml(state.valSuccessBanner)}</span>
               <button type="button" class="btn btn-outline btn-sm" id="btn-val-dismiss-banner">Tutup</button>
             </div>`
          : ""
      }

      ${
        realMerged.length > 0 && pendingDecisionList.length === 0
          ? `<div class="alert alert-success" role="status" id="val-all-done-banner">
               <b>Semua Penugasan Validasi WR I Selesai:</b> Seluruh usulan pada antrean telah mendapatkan keputusan penetapan pendanaan.
             </div>`
          : ""
      }

      ${
        state.revSuccessBanner
          ? `<div class="alert alert-success" role="status" id="rev-submit-success-banner" style="margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
               <span><b>${svgIcon("check-circle")} Berhasil Dikirim:</b> ${escHtml(state.revSuccessBanner)}</span>
               <button type="button" class="btn btn-outline btn-sm" id="btn-rev-dismiss-banner">Tutup</button>
             </div>`
          : ""
      }

      <div class="grid-3" style="margin-bottom:16px;">
        <div class="kpi-card">
          <div class="kpi-label">RAB Diajukan</div>
          <div class="kpi-value tabular-nums" style="font-size:19px;">${active ? escHtml(formatIdr(totals.requested_total_idr)) : "Rp0"}</div>
          <div class="kpi-sub">${active ? `Plafon Skema (${escHtml(active.scheme_code || "-")}): ${escHtml(formatIdr(totals.max_budget_idr))}` : "Pilih usulan dari antrean"}</div>
        </div>
        <div class="kpi-card ${totals.over_budget ? "warn" : "green"}" id="val-kpi-approved-card">
          <div class="kpi-label">Total RAB Disetujui WR I</div>
          <div class="kpi-value tabular-nums" id="val-kpi-approved" style="font-size:19px;">${active ? escHtml(formatIdr(totals.approved_total_idr)) : "Rp0"}</div>
          <div class="kpi-sub" id="val-kpi-delta">${active ? (totals.over_budget ? "Melebihi plafon skema!" : `Selisih efisiensi: ${formatIdr(totals.efficiency_delta_idr)}`) : "Belum ada usulan dipilih"}</div>
        </div>
        <div class="kpi-card gold">
          <div class="kpi-label">Rata-rata Nilai Reviewer</div>
          <div class="kpi-value tabular-nums" style="font-size:19px;">${active && activeMetrics?.avg_bima != null ? `${escHtml(activeMetrics.avg_bima)} / 700` : "-"}</div>
          <div class="kpi-sub">${active && activeMetrics?.avg_7 != null ? `Skala 7: ${escHtml(Number(activeMetrics.avg_7).toFixed(2).replace(".", ","))} / 7,00` : "Menunggu hasil review"}</div>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
        ${[
          ["all", `Semua (${allList.length})`],
          ["pending", `Menunggu Validasi (${pendingDecisionList.length})`],
          ["funded", `Didanai (${fundedList.length})`],
          ["rejected", `Ditolak (${rejectedList.length})`],
        ]
          .map(
            ([fk, fl]) =>
              `<button type="button" class="btn btn-sm ${valFilter === fk ? "btn-primary" : "btn-outline"}" data-val-filter="${fk}">${escHtml(fl)}</button>`
          )
          .join("")}
      </div>

      <div class="mira-split-grid">
        <div>
          <h3 class="mira-section-heading">${svgIcon("clipboard")} Antrean Validasi WR I (${entriesList.length})</h3>
          <div class="mira-queue-list">
            ${
              entriesList.length === 0
                ? `<div class="empty-state-box"><p>Tidak ada usulan yang cocok dengan filter aktif.</p></div>`
                : entriesList
                    .map((it) => {
                      const isAct = active && it.submission_id === active.submission_id;
                      const itTot = computeValidatorTotals(it);
                      const itM = computeValidatorScoreMetrics(it);
                      const isFunded = VALIDATOR_FUNDED_STATES.has(String(it.workflow_state || "").toLowerCase());
                      return `
                <button type="button" class="mira-queue-item ${isAct ? "active" : ""}" data-val-pick="${escHtml(it.submission_id)}" aria-pressed="${isAct ? "true" : "false"}">
                  <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;align-items:center;">
                    <span class="badge ${isFunded ? "badge-green" : it.workflow_state === "rejected" ? "badge-red" : itM.ready_for_decision ? "badge-blue" : "badge-gold"}">${itM.ready_for_decision ? escHtml(formatWorkflowLabel(it.workflow_state)) : `Menunggu R2 (${itM.completed_reviews_count}/2)`}</span>
                    ${itM.avg_bima != null ? `<span class="badge badge-slate">${escHtml(itM.avg_bima)} / 700</span>` : ""}
                  </div>
                  <div class="mira-queue-item-title">${escHtml(it.title)}</div>
                  <div class="mira-queue-item-meta">Ketua Pengusul (Anonim) &bull; RAB: ${escHtml(formatIdr(itTot.approved_total_idr))}</div>
                </button>`;
                    })
                    .join("")
            }
          </div>
        </div>

        <div>
          ${
            !active
              ? `<div class="empty-state-box" id="val-empty-selection-box" style="padding:28px 20px;">
                   <h3 style="margin:0 0 6px;color:var(--bima-navy);">Belum Ada Usulan Dipilih</h3>
                   <p style="margin:0;">Pilih usulan dari antrean validasi WR I di sebelah kiri untuk meninjau hasil review lengkap, riwayat hibah eksternal ketua (anonim), dan menetapkan Total RAB.</p>
                 </div>`
              : `
          <div class="mira-dossier-box">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;flex-wrap:wrap;">
              <div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                  <span class="badge badge-blue">${escHtml(active.blind_code || active.submission_id)}</span>
                  ${active.scheme_code ? `<span class="badge badge-slate">${escHtml(active.scheme_code)}</span>` : ""}
                  <span class="badge ${lyraDisc ? "badge-red" : "badge-green"}">${escHtml(active.target_journal_lyra_status || "Belum dicek")}</span>
                  <span class="badge badge-slate">Status: ${escHtml(formatWorkflowLabel(active.workflow_state))}</span>
                </div>
                <h3 style="margin:0;font-size:16px;color:var(--bima-navy);">${escHtml(active.title)}</h3>
                <div id="val-anon-leader-ext" style="font-size:12.5px;color:var(--text-secondary);margin-top:6px;">
                  <b>${escHtml(extHistory?.text || "Ketua Pengusul (Anonim) — Belum ada riwayat hibah eksternal disetujui")}</b>
                </div>
                <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">
                  Skema: <b>${escHtml(active.scheme_name)}</b> (Plafon ${escHtml(formatIdr(totals.max_budget_idr))})
                  ${active.institutional_roadmap ? ` &bull; Roadmap: ${escHtml(active.institutional_roadmap)}` : ""}
                </div>
              </div>
            </div>

            <div class="mira-meta-grid" style="margin-top:10px;">
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Skor Reviewer 1 (R1)</div>
                <div class="mira-meta-val tabular-nums">${escHtml(fmtBima7(activeMetrics.r1_bima))}</div>
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Skor Reviewer 2 (R2)</div>
                <div class="mira-meta-val tabular-nums">${escHtml(fmtBima7(activeMetrics.r2_bima))}${activeMetrics.r3_bima != null ? `<div style="font-size:11.5px;margin-top:2px;">R3: ${escHtml(fmtBima7(activeMetrics.r3_bima))}</div>` : ""}</div>
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Rata-rata Skor Reviewer</div>
                <div class="mira-meta-val tabular-nums">
                  ${escHtml(fmtBima7(activeMetrics.avg_bima))}
                  ${activeMetrics.wide_spread_alert ? `<span class="badge badge-red" style="margin-left:4px;">Selisih Skor Lebar</span>` : ""}
                </div>
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Kelengkapan Reviewer &amp; Luaran</div>
                <div class="mira-meta-val">${escHtml(activeMetrics.completed_reviews_count)}/2 Selesai &bull; ${escHtml(active.target_output_type)}</div>
              </div>
            </div>

            <div style="margin-top:12px;">
              <div class="mira-meta-label" style="margin-bottom:6px;">Hasil Penilaian Reviewer Lengkap (Anonim)</div>
              ${
                activeReviewsList.length === 0
                  ? `<div style="font-size:12.5px;color:var(--text-muted);">Belum ada rincian borang reviewer masuk.</div>`
                  : activeReviewsList
                      .map((rv, rvIdx) => {
                        const rvBima = rv.bima_score_700 ?? (rv.weighted_score_7 != null ? Number((Number(rv.weighted_score_7) * 100).toFixed(2)) : null);
                        const critRows = Array.isArray(rv.criteria_scores) ? rv.criteria_scores : [];
                        return `
                      <div class="mira-dossier-box" style="margin-bottom:8px;padding:10px 12px;background:var(--bg-canvas);">
                        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px;">
                          <b>Reviewer ${rvIdx + 1} (Anonim)</b>
                          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
                            <span class="badge badge-blue">${escHtml(fmtBima7(rvBima))}</span>
                            <span class="badge badge-slate">Rekomendasi: ${escHtml(rv.recommendation_label || rv.recommendation || "-")}</span>
                          </div>
                        </div>
                        ${
                          critRows.length > 0
                            ? `<div class="table-wrap" style="margin-bottom:6px;">
                                <table class="mira-table">
                                  <thead><tr><th>Indikator</th><th width="65">Bobot</th><th width="60">Nilai</th><th width="95">Tertimbang</th><th>Catatan Indikator</th></tr></thead>
                                  <tbody>
                                    ${critRows
                                      .map(
                                        (cr) => `<tr>
                                          <td><b>${escHtml(cr.label || cr.criterion_code)}</b></td>
                                          <td class="num-col">${escHtml(cr.weight_percent)}%</td>
                                          <td class="num-col"><b>${escHtml(cr.raw_score)}/7</b></td>
                                          <td class="num-col">${escHtml(cr.weighted_score_points ?? Number((Number(cr.raw_score || 0) * Number(cr.weight_percent || 0)).toFixed(2)))}</td>
                                          <td>${escHtml(cr.note || "-")}</td>
                                        </tr>`
                                      )
                                      .join("")}
                                  </tbody>
                                </table>
                              </div>`
                            : ""
                        }
                        <div style="font-size:12px;color:var(--text-secondary);">
                          <b>Catatan Umum Reviewer ${rvIdx + 1}:</b> ${escHtml(rv.overall_comment || "-")}
                        </div>
                      </div>`;
                      })
                      .join("")
              }
            </div>
          </div>

          <h3 class="mira-section-heading">${svgIcon("sliders")} Rincian RAB Usulan (Baca-Saja) &amp; Penetapan Total RAB WR I</h3>
          <div class="table-wrap" style="margin-bottom:12px;">
            <table class="mira-table">
              <thead>
                <tr>
                  <th>Kategori &amp; Uraian Item (Referensi Pengusul)</th>
                  <th width="110">Vol</th>
                  <th width="160" style="text-align:right;">Usulan Subtotal (Rp)</th>
                </tr>
              </thead>
              <tbody>
                ${
                  (active.rab_items || []).length === 0
                    ? `<tr><td colspan="3" style="color:var(--text-muted);">Tidak ada rincian item RAB terlampir. Total usulan pengusul: <b>${escHtml(formatIdr(totals.requested_total_idr))}</b>.</td></tr>`
                    : (active.rab_items || [])
                        .map(
                          (it) => `
                        <tr>
                          <td><b>${escHtml(it.item_name)}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(it.category)}</div></td>
                          <td>${escHtml(it.volume)} ${escHtml(it.unit)}</td>
                          <td class="num-col"><b>${escHtml(formatIdr(it.requested_subtotal_idr))}</b></td>
                        </tr>`
                        )
                        .join("")
                }
              </tbody>
            </table>
          </div>

          <div class="mira-dossier-box" style="margin-bottom:12px;">
            <div class="grid-2" style="align-items:end;">
              <div class="form-group" style="margin-bottom:0;">
                <label class="form-label" for="val-total-direct">Total RAB Disetujui WR I (Rp) * &mdash; Maks. Plafon Skema ${escHtml(formatIdr(totals.max_budget_idr))}</label>
                <input
                  type="number"
                  min="0"
                  max="${escHtml(totals.max_budget_idr)}"
                  step="50000"
                  class="form-control"
                  id="val-total-direct"
                  aria-label="Total RAB Disetujui WR I (Rp)"
                  value="${escHtml(totals.approved_total_idr)}"
                />
              </div>
              <div style="font-size:12.5px;color:var(--text-secondary);">
                Total Diajukan Pengusul: <b>${escHtml(formatIdr(totals.requested_total_idr))}</b><br/>
                Selisih Penyesuaian: <b id="val-eff-delta">${escHtml(formatIdr(totals.efficiency_delta_idr))}</b><br/>
                Termin 1 (70%): <b id="val-t1-preview">${escHtml(formatIdr(totals.termin_1_amount_idr || Math.round(Number(totals.approved_total_idr || 0) * 0.7)))}</b> &bull;
                Termin 2 (30%): <b id="val-t2-preview">${escHtml(formatIdr(totals.termin_2_amount_idr || Math.max(0, Number(totals.approved_total_idr || 0) - Math.round(Number(totals.approved_total_idr || 0) * 0.7))))}</b>
              </div>
            </div>
          </div>

          <div id="val-overbudget-wrap">
            ${
              totals.over_budget
                ? `<div class="alert alert-danger" role="alert">Total RAB disetujui (${escHtml(formatIdr(totals.approved_total_idr))}) melebihi plafon maksimal skema (${escHtml(formatIdr(totals.max_budget_idr))}). Kurangi Total RAB sebelum menyetujui pendanaan.</div>`
                : ""
            }
          </div>

          <div class="grid-2" style="margin-bottom:12px;">
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="val-contract-number">Nomor SK Pendanaan (Opsional)</label>
              <input type="text" class="form-control" id="val-contract-number" value="${escHtml(active.contract_number)}" placeholder="Diisi WR I atau Admin LP2M (mis. SK-LP2M/2026/...)" />
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="val-notes">Catatan Keputusan WR I (Wajib bila Tolak)</label>
              <input type="text" class="form-control" id="val-notes" value="${escHtml(active.decision_note)}" placeholder="Catatan penyesuaian Total RAB atau alasan penolakan..." />
            </div>
          </div>

          ${
            !activeMetrics.ready_for_decision
              ? `<div class="alert alert-warn" role="alert" id="val-gate-22-alert"><b>Syarat Kelengkapan 2/2 Reviewer:</b> Usulan baru memiliki <b>${escHtml(activeMetrics.completed_reviews_count)}/2</b> hasil penilaian (Menunggu Reviewer ke-2). Penetapan akhir WR I terkunci hingga 2/2 reviewer selesai menilai.</div>`
              : ""
          }

          <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end;align-items:center;margin-bottom:8px;">
            <span id="val-submit-reason" class="mira-disabled-hint">${
              !activeMetrics.ready_for_decision
                ? `Menunggu 2/2 Reviewer selesai menilai (${activeMetrics.completed_reviews_count}/2 saat ini).`
                : totals.over_budget
                  ? `Total RAB disetujui melebihi plafon maksimal skema (${formatIdr(totals.max_budget_idr)}).`
                  : totals.approved_total_idr <= 0
                    ? "Total RAB disetujui harus lebih dari Rp0 untuk menyetujui pendanaan."
                    : ""
            }</span>
            <button type="button" class="btn btn-danger btn-sm" id="btn-val-reject-funding" ${!activeMetrics.ready_for_decision || active.workflow_state === "rejected" ? "disabled" : ""}>${svgIcon("x")} Tolak Usulan</button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-val-approve-funding" ${!activeMetrics.ready_for_decision || totals.over_budget || totals.approved_total_idr <= 0 ? "disabled" : ""}>${svgIcon("check-circle")} Setujui Didanai</button>
          </div>
          `
          }
        </div>
      </div>
    </div>
  `;

  const rerender = () => renderValidatorPage(container, ctx);

  const persistEntry = (entry) => {
    vs.entriesById[entry.submission_id] = entry;
    if (!entry._from_workflow && !entry.is_simulation) {
      saveValidatorQueue(Object.values(vs.entriesById).filter((e) => !e._from_workflow && !e.is_simulation));
    }
  };

  container.querySelectorAll("[data-val-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      vs.filter = btn.getAttribute("data-val-filter") || "all";
      rerender();
    });
  });

  container.querySelectorAll("[data-val-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      vs.selectedId = btn.getAttribute("data-val-pick") || "";
      vs._clearedEmpty = false;
      rerender();
    });
  });

  const updateValidatorBudgetPreviewInPlace = (rawVal) => {
    if (!active) return;
    active.approved_total_idr = Math.max(0, Math.round(Number(rawVal || 0)));
    persistEntry(active);
    const curTot = computeValidatorTotals(active);
    const effEl = container.querySelector("#val-eff-delta");
    const t1El = container.querySelector("#val-t1-preview");
    const t2El = container.querySelector("#val-t2-preview");
    const kpiAppEl = container.querySelector("#val-kpi-approved");
    const kpiDeltaEl = container.querySelector("#val-kpi-delta");
    const kpiCardEl = container.querySelector("#val-kpi-approved-card");
    const obWrap = container.querySelector("#val-overbudget-wrap");
    const approveBtn = container.querySelector("#btn-val-approve-funding");
    const reasonEl = container.querySelector("#val-submit-reason");
    if (effEl) effEl.textContent = formatIdr(curTot.efficiency_delta_idr);
    if (t1El) t1El.textContent = formatIdr(curTot.termin_1_amount_idr);
    if (t2El) t2El.textContent = formatIdr(curTot.termin_2_amount_idr);
    if (kpiAppEl) kpiAppEl.textContent = formatIdr(curTot.approved_total_idr);
    if (kpiDeltaEl) {
      kpiDeltaEl.textContent = curTot.over_budget
        ? "Melebihi plafon skema!"
        : `Selisih efisiensi: ${formatIdr(curTot.efficiency_delta_idr)}`;
    }
    if (kpiCardEl) {
      kpiCardEl.classList.toggle("warn", Boolean(curTot.over_budget));
      kpiCardEl.classList.toggle("green", !curTot.over_budget);
    }
    if (obWrap) {
      obWrap.innerHTML = curTot.over_budget
        ? `<div class="alert alert-danger" role="alert">Total RAB disetujui (${escHtml(formatIdr(curTot.approved_total_idr))}) melebihi plafon maksimal skema (${escHtml(formatIdr(curTot.max_budget_idr))}). Kurangi Total RAB sebelum menyetujui pendanaan.</div>`
        : "";
    }
    const canApprove = Boolean(activeMetrics?.ready_for_decision && !curTot.over_budget && curTot.approved_total_idr > 0);
    if (approveBtn) approveBtn.disabled = !canApprove;
    if (reasonEl) {
      reasonEl.textContent = !activeMetrics?.ready_for_decision
        ? `Menunggu 2/2 Reviewer selesai menilai (${activeMetrics?.completed_reviews_count || 0}/2 saat ini).`
        : curTot.over_budget
          ? `Total RAB disetujui melebihi plafon maksimal skema (${formatIdr(curTot.max_budget_idr)}).`
          : curTot.approved_total_idr <= 0
            ? "Total RAB disetujui harus lebih dari Rp0 untuk menyetujui pendanaan."
            : "";
    }
  };

  container.querySelector("#btn-val-dismiss-banner")?.addEventListener("click", () => {
    state.valSuccessBanner = "";
    rerender();
  });

  container.querySelector("#val-total-direct")?.addEventListener("input", (e) => {
    updateValidatorBudgetPreviewInPlace(e.target.value);
  });

  container.querySelector("#val-total-direct")?.addEventListener("change", (e) => {
    updateValidatorBudgetPreviewInPlace(e.target.value);
  });

  container.querySelector("#val-contract-number")?.addEventListener("input", (e) => {
    if (active) active.contract_number = e.target.value;
  });

  container.querySelector("#val-notes")?.addEventListener("input", (e) => {
    if (active) active.decision_note = e.target.value;
  });

  const executeFundingDecision = async (decision) => {
    if (!active) return;
    try {
      const nextState = decision === "funded" ? "funded" : "rejected";
      active.workflow_state = nextState;
      const curTot = computeValidatorTotals(active);
      if (decision === "funded") {
        active.approved_total_idr = curTot.approved_total_idr;
        if (Array.isArray(active.disbursements) && active.disbursements.length >= 2) {
          active.disbursements[0].amount = curTot.termin_1_amount_idr;
          active.disbursements[0].status = "ready";
          active.disbursements[1].amount = curTot.termin_2_amount_idr;
          active.disbursements[1].status = "scheduled";
        }
      }
      const payload = buildValidatorDecisionPayload(active, lecturer.profile, decision);
      const inWorkflow = wfSubs.some((s) => s.submission_id === active.submission_id || s.blind_code === active.blind_code);
      if (!active.is_simulation && inWorkflow) {
        applyValidatorDecisionToSubmission(
          active.submission_id,
          {
            decision: nextState,
            approved_budget_idr: decision === "funded" ? curTot.approved_total_idr : 0,
            contract_number: active.contract_number,
            decision_note: active.decision_note,
            reason: active.decision_note,
            rab_adjustments: payload.budget_adjustments,
          },
          catalog
        );
      } else {
        persistEntry(active);
      }
      await syncWorkflowToLocalServer("/api/local/save-validator-decision", payload);

      const decidedId = active.submission_id;
      const nextPending = Object.values(vs.entriesById).find(
        (it) => it.submission_id !== decidedId && ["blind_review", "review_completed"].includes(String(it.workflow_state || "").toLowerCase())
      );
      vs.selectedId = nextPending ? nextPending.submission_id : "";
      vs._clearedEmpty = !nextPending;

      const msgText =
        decision === "funded"
          ? `Usulan ditetapkan DIDANAI (${formatIdr(payload.approved_total_idr)}) — Timeline Dosen & Rekap Admin LP2M langsung diperbarui.`
          : "Usulan ditetapkan DITOLAK oleh WR I — status langsung diperbarui.";
      state.valSuccessBanner = msgText;
      onToast(msgText);
      rerender();
    } catch (err) {
      onToast(err.message, true);
    }
  };

  container.querySelector("#btn-val-approve-funding")?.addEventListener("click", (e) => {
    if (!active) return;
    const curTot = computeValidatorTotals(active);
    if (typeof openConfirmModal === "function") {
      openConfirmModal({
        title: "Konfirmasi Persetujuan Pendanaan (WR I)",
        message: `Tetapkan usulan "${active.title}" sebagai DIDANAI dengan Total RAB sebesar ${formatIdr(curTot.approved_total_idr)}?`,
        confirmLabel: "Ya, Setujui Didanai",
        confirmVariant: "primary",
        triggerEl: e.currentTarget,
        onConfirm: () => executeFundingDecision("funded"),
      });
    } else {
      executeFundingDecision("funded");
    }
  });

  container.querySelector("#btn-val-reject-funding")?.addEventListener("click", (e) => {
    if (!active) return;
    if (!String(active.decision_note || "").trim()) {
      onToast("Isi Catatan Keputusan WR I sebagai alasan penolakan terlebih dahulu.", true);
      container.querySelector("#val-notes")?.focus();
      return;
    }
    if (typeof openConfirmModal === "function") {
      openConfirmModal({
        title: "Konfirmasi Penolakan Pendanaan (WR I)",
        message: `Apakah Anda yakin menolak pendanaan usulan "${active.title}"?`,
        confirmLabel: "Ya, Tolak Usulan",
        confirmVariant: "danger",
        triggerEl: e.currentTarget,
        onConfirm: () => executeFundingDecision("rejected"),
      });
    } else {
      executeFundingDecision("rejected");
    }
  });
}