/**
 * MIRA Web True Double-Blind Reviewer & Validator (WR I) Panel.
 * - Reviewer (#/reviewer): Substansi, Konteks, Metodologi, Target Luaran LYRA, RAB, Monev & Semhas.
 * - Validator WR I (#/validator): Validasi RAB, Penyesuaian Pagu, Persetujuan Pendanaan & Termin 70%/30%.
 * Strictly gated by official Admin LP2M role assignment (`roles.is_reviewer` / `roles.is_validator`)
 * with optional same-browser Admin preview overrides (`mira_role_overrides_v1`).
 * Pure ESM, zero node_modules, WCAG 2.1 AA compliant.
 */

import { computeRabTotal, escHtml, formatIdr, safeHref, svgIcon } from "./proposal-wizard.js";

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

export function calculateWeightedScores(criteria = [], scoreMap = {}) {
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
      weighted_score_7: Number(w7.toFixed(2)),
      weighted_score_100: Number(w100.toFixed(2)),
    });
  }

  const bima700 = Number((weightedScale7 * 100).toFixed(2));
  return {
    total_weight: totalWeight,
    weighted_score_7: Number(weightedScale7.toFixed(2)),
    weighted_score_100: Number(weightedScale100.toFixed(2)),
    bima_score_700: bima700,
    recommended_status: bima700 >= 450 ? "Di Atas Passing Grade (>= 450)" : "Di Bawah Passing Grade (< 450)",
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
  const gc =
    (catalog?.grant_calls || []).find((g) => Number(g.id) === Number(grantCallId)) ||
    (catalog?.grant_calls || [])[0] || {
      id: 1,
      code: "NOVA-RES-2026-1",
      domain: "research",
      scheme_name: "Penelitian Dosen Internal",
      max_budget_idr: 7000000,
      title: "Hibah Internal Penelitian Dosen ITB Asia Malang TA 2026/2027",
    };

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
    grant_call_code: gc.code || "NOVA-RES-2026-1",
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

  // Strictly strip leader, co_lecturers, students PII, and commitment_pdf_url (which names the leader)
  return {
    schema_version: "1.0",
    kind: BLIND_PACKAGE_KIND,
    is_simulation: Boolean(prop.is_simulation),
    blind_code: generatedCode,
    submission_id: subId,
    grant_call_id: Number(prop.grant_call_id || gc.id || (domain === "pkm" ? 2 : 1)),
    grant_call_code: prop.grant_call_code || gc.code || (domain === "pkm" ? "NOVA-PKM-2026-1" : "NOVA-RES-2026-1"),
    scheme_name: prop.scheme_name || gc.scheme_name || (domain === "pkm" ? "PkM Kemitraan Internal" : "Penelitian Dosen Internal"),
    domain,
    stage: prop.stage || stage || "proposal",
    proposal_year: Number(prop.proposal_year || new Date().getFullYear()),
    implementation_year: Number(prop.implementation_year || new Date().getFullYear() + 1),
    title: String(prop.title || "(Usulan Tanpa Judul)"),
    abstract_text: String(prop.abstract_text || ""),
    keywords: String(prop.keywords || ""),
    science_taxonomy_id: prop.science_taxonomy_id ?? null,
    science_taxonomy_label: prop.science_taxonomy_label || resolveTaxonomyLabel(catalog, prop.science_taxonomy_id),
    tkt_level: prop.tkt_level ?? null,
    sdg_primary: String(prop.sdg_primary || "-"),
    student_count: studentCount,
    has_partner: Boolean(prop.has_partner || String(prop.partner_name || "").trim()),
    max_budget_idr: Number(prop.max_budget_idr || gc.max_budget_idr || 7000000),
    rab_items: rabItems,
    total_rab_idr: totalRab,
    target_output_type: String(prop.target_output_type || "-"),
    target_journal_title: String(prop.target_journal_title || "-"),
    target_journal_issn: String(prop.target_journal_issn || "-"),
    target_journal_lyra_status: String(prop.target_journal_lyra_status || "Belum dicek"),
    target_journal_discontinued: Boolean(prop.target_journal_discontinued),
    proposal_pdf_url: safeHref(prop.proposal_pdf_url) || "",
    progress_report_url: safeHref(prop.progress_report_url) || "",
    semhas_material_url: safeHref(prop.semhas_material_url) || "",
    requires_ethical_clearance: Boolean(prop.requires_ethical_clearance),
    ethical_clearance_pdf_url: safeHref(prop.ethical_clearance_pdf_url) || "",
    documents: Array.isArray(prop.documents)
      ? prop.documents.filter((d) => safeHref(d?.web_url)).map((d) => ({
          document_type: String(d.document_type || "proposal"),
          title: String(d.title || "Dokumen Usulan"),
          web_url: safeHref(d.web_url),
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
  const calc = calculateWeightedScores(criteria, reviewState.scores || {});
  const recVal = String(reviewState.recommendation || (calc.weighted_score_100 >= 70 ? "layak" : "layak_revisi"));
  const recLabel = RECOMMENDATION_OPTIONS.find((o) => o.value === recVal)?.label || recVal;

  return {
    schema_version: REVIEW_RESULT_SCHEMA_VERSION,
    kind: REVIEW_RESULT_KIND,
    exported_at: new Date().toISOString(),
    reviewer: {
      key: lecturerProfile?.key || "",
      person_id: lecturerProfile?.person_id ?? null,
      name: lecturerProfile?.display_name || lecturerProfile?.name || "",
    },
    blind_code: reviewState.pkg?.blind_code || "BLIND-001",
    submission_id: reviewState.pkg?.submission_id || "",
    grant_call_id: Number(reviewState.pkg?.grant_call_id || 1),
    domain: reviewState.pkg?.domain || "research",
    stage: reviewState.stage || "proposal",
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

export function renderReviewerPage(container, ctx) {
  const { catalog, lecturer, state, onToast, downloadJson } = ctx;

  // Strict Reviewer Gate
  if (!isLecturerReviewer(lecturer)) {
    container.innerHTML = renderRoleBlockedCardHtml("reviewer");
    return;
  }

  const assignedBy = getRoleAssignedBy(lecturer);
  const rubrics = catalog?.rubrics || [];
  const grantCalls = catalog?.grant_calls || [];

  const queueItems = loadReviewQueue(catalog);
  const simPkg = createSimulationReviewPackage(catalog, 1, "proposal");
  const allPackages = queueItems.length > 0 ? [...queueItems, simPkg] : [simPkg];
  const savedResultsMap = loadReviewResultsMap();

  if (!state.reviewState) {
    const initialPkg = allPackages[0];
    state.reviewState = {
      pkg: initialPkg,
      stage: initialPkg.stage || "proposal",
      conflict_declared_clear: false,
      scores: {},
      recommendation: "layak",
      comment: "",
    };
  }

  const rs = state.reviewState;
  const criteria = selectRubricCriteria(rubrics, rs.pkg.grant_call_id, rs.stage);
  for (const c of criteria) {
    if (!(c.criterion_code in rs.scores)) {
      rs.scores[c.criterion_code] = 5;
    }
  }
  const calc = calculateWeightedScores(criteria, rs.scores);
  const rabItems = Array.isArray(rs.pkg.rab_items) ? rs.pkg.rab_items : [];
  const totalRab = Number(rs.pkg.total_rab_idr || computeRabTotal(rabItems));
  const maxBudget = Number(rs.pkg.max_budget_idr || 7000000);
  const lyraDisc =
    Boolean(rs.pkg.target_journal_discontinued) ||
    String(rs.pkg.target_journal_lyra_status || "").toLowerCase().includes("discontinued");

  const docLinks = [];
  if (safeHref(rs.pkg.proposal_pdf_url)) {
    docLinks.push({ label: "Buka PDF Proposal", url: safeHref(rs.pkg.proposal_pdf_url) });
  }
  if (safeHref(rs.pkg.progress_report_url)) {
    docLinks.push({ label: "Buka Laporan Kemajuan (Monev)", url: safeHref(rs.pkg.progress_report_url) });
  }
  if (safeHref(rs.pkg.semhas_material_url)) {
    docLinks.push({ label: "Buka Materi Seminar Hasil", url: safeHref(rs.pkg.semhas_material_url) });
  }
  if (safeHref(rs.pkg.ethical_clearance_pdf_url)) {
    docLinks.push({ label: "Buka PDF Ethical Clearance", url: safeHref(rs.pkg.ethical_clearance_pdf_url) });
  }
  for (const d of rs.pkg.documents || []) {
    if (safeHref(d?.web_url) && !docLinks.some((x) => x.url === safeHref(d.web_url))) {
      docLinks.push({ label: d.title || "Dokumen Usulan", url: safeHref(d.web_url) });
    }
  }

  const completedCount = allPackages.filter((p) => Boolean(savedResultsMap[p.blind_code])).length;
  const stageCounts = {
    proposal: allPackages.filter((p) => (p.stage || "proposal") === "proposal").length,
    monev: allPackages.filter((p) => p.stage === "monev").length,
    semhas: allPackages.filter((p) => p.stage === "semhas").length,
  };

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <h2 class="card-title">${svgIcon("scale")} Portal Penilaian Reviewer (True Double-Blind BIMA)</h2>
            <span class="badge badge-green">${svgIcon("check-circle")} Ditunjuk ${escHtml(assignedBy)}</span>
          </div>
          <p class="card-subtitle">Tinjau konteks, isi substansi, target luaran LYRA, serta kewajaran RAB; lalu nilai pada tahap Proposal, Monev, atau Seminar Hasil. Identitas pengusul otomatis disamarkan (double-blind).</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <label class="btn btn-primary btn-sm" for="inp-load-blind-pkg" style="cursor:pointer;" title="Muat berkas penilaian dari LP2M atau berkas usulan dosen (identitas pengusul otomatis disamarkan)">
            ${svgIcon("upload")} Muat Berkas Penilaian
            <input type="file" accept=".json,application/json" id="inp-load-blind-pkg" class="sr-only" />
          </label>
          <button type="button" class="btn btn-outline btn-sm" id="btn-sim-review">${svgIcon("beaker")} Muat Sampel Simulasi</button>
        </div>
      </div>

      <div class="grid-3" style="margin-bottom:16px;">
        <div class="kpi-card">
          <div class="kpi-label">Antrean Penilaian</div>
          <div class="kpi-value">${escHtml(allPackages.length)}</div>
          <div class="kpi-sub">Proposal: ${stageCounts.proposal} &bull; Monev: ${stageCounts.monev} &bull; Semhas: ${stageCounts.semhas}</div>
        </div>
        <div class="kpi-card green">
          <div class="kpi-label">Selesai Dinilai (Sesi Ini)</div>
          <div class="kpi-value">${escHtml(completedCount)}</div>
          <div class="kpi-sub">Tersimpan sementara &amp; siap dikirim ke LP2M</div>
        </div>
        <div class="kpi-card gold">
          <div class="kpi-label">Nilai Tertimbang Aktif</div>
          <div class="kpi-value">${escHtml(calc.weighted_score_100)} <span style="font-size:13px;color:var(--text-muted);">/ 100 (Skala 7: ${escHtml(calc.weighted_score_7)})</span></div>
          <div class="kpi-sub">${escHtml(calc.recommended_status)}</div>
        </div>
      </div>

      <div class="mira-split-grid">
        <div>
          <h3 class="mira-section-heading">${svgIcon("clipboard")} Daftar Usulan / Penugasan (${allPackages.length})</h3>
          <div class="mira-queue-list" role="list">
            ${allPackages
              .map((item) => {
                const isActive = item.blind_code === rs.pkg.blind_code;
                const saved = savedResultsMap[item.blind_code];
                return `
                <button type="button" class="mira-queue-item ${isActive ? "active" : ""}" data-rev-pick="${escHtml(item.blind_code)}" aria-pressed="${isActive ? "true" : "false"}">
                  <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;align-items:center;">
                    <span class="badge badge-blue">${escHtml(item.blind_code)}</span>
                    ${
                      saved
                        ? `<span class="badge badge-green">Skor ${escHtml(saved.weighted_score_100)}</span>`
                        : item.is_simulation
                          ? `<span class="badge badge-gold">Simulasi</span>`
                          : `<span class="badge badge-slate">Menunggu</span>`
                    }
                  </div>
                  <div class="mira-queue-item-title">${escHtml(item.title)}</div>
                  <div class="mira-queue-item-meta">
                    ${escHtml(String(item.domain || "research").toUpperCase())} &bull; Tahap ${escHtml(String(item.stage || "proposal").toUpperCase())} &bull; ${escHtml(formatIdr(item.total_rab_idr || 0))}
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
                  <span class="badge badge-blue">${escHtml(rs.pkg.blind_code)}</span>
                  <span class="badge ${rs.pkg.domain === "pkm" ? "badge-gold" : "badge-blue"}">${escHtml(rs.pkg.domain === "pkm" ? "PkM" : "Penelitian")}</span>
                  ${rs.pkg.is_simulation ? `<span class="badge badge-gold">Sampel Simulasi</span>` : `<span class="badge badge-green">Usulan Nyata</span>`}
                </div>
                <h3 style="margin:0;font-size:16px;color:var(--bima-navy);">${escHtml(rs.pkg.title)}</h3>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${
                  docLinks.length > 0
                    ? docLinks
                        .map(
                          (d) =>
                            `<a class="btn btn-outline btn-sm" href="${escHtml(d.url)}" target="_blank" rel="noopener noreferrer">${svgIcon("external-link")} ${escHtml(d.label)}</a>`
                        )
                        .join("")
                    : `<span class="badge badge-slate">Belum ada tautan PDF terlampir</span>`
                }
              </div>
            </div>

            <div class="mira-meta-grid">
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Skema &amp; Tahun</div>
                <div class="mira-meta-val">${escHtml(rs.pkg.scheme_name || rs.pkg.grant_call_code || "-")} (${escHtml(rs.pkg.implementation_year || rs.pkg.proposal_year || 2026)})</div>
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Taksonomi &amp; TKT / SDG</div>
                <div class="mira-meta-val">${escHtml(rs.pkg.science_taxonomy_label || "-")} &bull; TKT ${escHtml(rs.pkg.tkt_level ?? "-")}</div>
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Keterlibatan Mahasiswa &amp; Mitra</div>
                <div class="mira-meta-val">${escHtml(rs.pkg.student_count ?? 0)} Mahasiswa &bull; ${rs.pkg.has_partner ? "Ada Mitra" : "Tanpa Mitra"}</div>
                <div style="margin-top:4px;font-size:12px;">
                  Ethical Clearance: <b>${rs.pkg.requires_ethical_clearance ? "Diperlukan" : "N/A (Tidak Diperlukan)"}</b>
                </div>
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Target Luaran &amp; LYRA Gate</div>
                <div class="mira-meta-val">
                  ${escHtml(rs.pkg.target_output_type || "-")}
                  <div style="margin-top:4px;">
                    <span class="badge ${lyraDisc ? "badge-red" : "badge-green"}">${escHtml(rs.pkg.target_journal_lyra_status || "Belum dicek")}</span>
                  </div>
                </div>
              </div>
            </div>

            <div style="margin-bottom:12px;">
              <div class="mira-meta-label" style="margin-bottom:4px;">Abstrak &amp; Ringkasan Metodologi</div>
              <p style="margin:0;font-size:13px;color:var(--text-primary);line-height:1.55;">${escHtml(rs.pkg.abstract_text || "Tidak ada abstrak pada paket ini.")}</p>
              ${
                rs.pkg.keywords
                  ? `<div style="margin-top:6px;font-size:12px;color:var(--text-muted);"><b>Kata Kunci:</b> ${escHtml(rs.pkg.keywords)} &bull; <b>Jurnal Target:</b> ${escHtml(rs.pkg.target_journal_title || "-")} (${escHtml(rs.pkg.target_journal_issn || "-")})</div>`
                  : ""
              }
            </div>

            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;flex-wrap:wrap;gap:6px;">
                <span class="mira-meta-label">Ringkasan Rencana Anggaran Biaya (RAB) Diajukan</span>
                <span class="badge ${totalRab > maxBudget ? "badge-red" : "badge-blue"}">Total: ${escHtml(formatIdr(totalRab))} / Pagu ${escHtml(formatIdr(maxBudget))}</span>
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

          <div class="mira-stage-tabs" role="tablist" aria-label="Pilih Tahap Penilaian Reviewer">
            <button type="button" class="mira-stage-tab ${rs.stage === "proposal" ? "active" : ""}" data-rev-stage-tab="proposal" role="tab" aria-selected="${rs.stage === "proposal" ? "true" : "false"}">
              <strong>1. Tahap Proposal</strong>
              <span>5 Kriteria BIMA (Total 100%)</span>
            </button>
            <button type="button" class="mira-stage-tab ${rs.stage === "monev" ? "active" : ""}" data-rev-stage-tab="monev" role="tab" aria-selected="${rs.stage === "monev" ? "true" : "false"}">
              <strong>2. Tahap Monev</strong>
              <span>3 Kriteria (40% · 30% · 30%)</span>
            </button>
            <button type="button" class="mira-stage-tab ${rs.stage === "semhas" ? "active" : ""}" data-rev-stage-tab="semhas" role="tab" aria-selected="${rs.stage === "semhas" ? "true" : "false"}">
              <strong>3. Seminar Hasil (Semhas)</strong>
              <span>3 Kriteria (40% · 30% · 30%)</span>
            </button>
          </div>

          <div class="grid-2" style="margin-bottom:14px;">
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="rev-grant-call">Skema Rubrik Penilaian</label>
              <select class="form-select" id="rev-grant-call">
                ${grantCalls
                  .map(
                    (g) =>
                      `<option value="${g.id}" ${Number(g.id) === Number(rs.pkg.grant_call_id) ? "selected" : ""}>${escHtml(g.code)} (${escHtml(g.domain === "pkm" ? "PKM" : "PENELITIAN")})</option>`
                  )
                  .join("")}
              </select>
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="rev-stage">Tahap Penilaian Aktif</label>
              <select class="form-select" id="rev-stage">
                <option value="proposal" ${rs.stage === "proposal" ? "selected" : ""}>Proposal (5 Kriteria BIMA)</option>
                <option value="monev" ${rs.stage === "monev" ? "selected" : ""}>Monev (3 Kriteria: 40% / 30% / 30%)</option>
                <option value="semhas" ${rs.stage === "semhas" ? "selected" : ""}>Seminar Hasil / Semhas (3 Kriteria: 40% / 30% / 30%)</option>
              </select>
            </div>
          </div>

          <div class="mira-coi-box">
            <label for="chk-coi-clear">
              <input type="checkbox" id="chk-coi-clear" ${rs.conflict_declared_clear ? "checked" : ""} style="margin-top:3px;" />
              <span>Deklarasi Bebas Konflik Kepentingan (COI): Saya menyatakan tidak memiliki konflik kepentingan keluarga, pembimbingan, kepenulisan bersama, maupun finansial terhadap usulan berkode <code>${escHtml(rs.pkg.blind_code)}</code> dan akan menilai secara objektif.</span>
            </label>
          </div>

          <div class="table-wrap" style="margin-bottom:14px;">
            <table class="mira-table">
              <thead><tr><th>Kode</th><th>Kriteria Penilaian (${escHtml(rs.stage.toUpperCase())})</th><th width="75">Bobot</th><th width="200">Skor (1–7)</th><th width="95">Nilai (100)</th></tr></thead>
              <tbody>
                ${criteria
                  .map((c) => {
                    const rowCalc = calc.rows.find((r) => r.criterion_code === c.criterion_code);
                    const scoreLabels = getScoreOptionLabels(rs.stage, c.criterion_code);
                    return `
                      <tr>
                        <td><span class="badge badge-blue">${escHtml(c.criterion_code)}</span></td>
                        <td><b>${escHtml(c.label)}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(c.description || "")}</div></td>
                        <td><b>${escHtml(c.weight_percent)}%</b></td>
                        <td>
                          <select class="form-select table-input-md" id="rev-score-${escHtml(c.criterion_code)}" aria-label="Skor kriteria ${escHtml(c.label)}" data-rev-score="${escHtml(c.criterion_code)}">
                            ${[1, 2, 3, 4, 5, 6, 7]
                              .map(
                                (v) =>
                                  `<option value="${v}" ${Number(rs.scores[c.criterion_code]) === v ? "selected" : ""}>${v} &mdash; ${escHtml(scoreLabels[v] || "")}</option>`
                              )
                              .join("")}
                          </select>
                        </td>
                        <td><b>${escHtml(rowCalc?.weighted_score_100 ?? 0)}</b></td>
                      </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>

          <div class="grid-2">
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
              <label class="form-label" for="rev-comment">Catatan &amp; Masukan Reviewer (Substansi / Metode / RAB / Luaran)</label>
              <textarea class="form-textarea" id="rev-comment" rows="3" placeholder="Berikan catatan perbaikan atau alasan kelayakan didanai...">${escHtml(rs.comment)}</textarea>
            </div>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;flex-wrap:wrap;">
            <button type="button" class="btn btn-primary" id="btn-export-review" ${rs.conflict_declared_clear ? "" : "disabled"}>${svgIcon("download")} Simpan &amp; Unduh Hasil Penilaian</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const rerender = () => renderReviewerPage(container, ctx);

  container.querySelectorAll("[data-rev-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const code = btn.getAttribute("data-rev-pick");
      const found = allPackages.find((p) => p.blind_code === code);
      if (found) {
        const prev = savedResultsMap[found.blind_code];
        const nextScores = {};
        for (const r of prev?.criteria_scores || []) {
          nextScores[r.criterion_code] = Number(r.raw_score || 5);
        }
        state.reviewState = {
          pkg: found,
          stage: prev?.stage || found.stage || "proposal",
          conflict_declared_clear: false,
          scores: nextScores,
          recommendation: prev?.recommendation || "layak",
          comment: prev?.overall_comment || "",
        };
        rerender();
      }
    });
  });

  container.querySelector("#inp-load-blind-pkg")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const blindPkg =
        parsed?.kind === "mira_proposal_submission" || parsed?.kind === "nova_proposal_submission" || parsed?.proposal
          ? convertProposalSubmissionToBlindPackage(parsed, { catalog })
          : convertProposalSubmissionToBlindPackage({ ...parsed, is_simulation: false }, { blindCode: parsed.blind_code, stage: parsed.stage, catalog });

      const currentQueue = loadReviewQueue(catalog);
      const nextQueue = [blindPkg, ...currentQueue.filter((q) => q.blind_code !== blindPkg.blind_code)];
      saveReviewQueue(nextQueue);

      state.reviewState = {
        pkg: blindPkg,
        stage: blindPkg.stage === "monev" ? "monev" : blindPkg.stage === "semhas" ? "semhas" : "proposal",
        conflict_declared_clear: false,
        scores: {},
        recommendation: "layak",
        comment: "",
      };
      onToast(`Usulan berhasil dimuat ke mode Blind Review (${blindPkg.blind_code}).`);
      rerender();
    } catch (err) {
      onToast(`Gagal membaca berkas penilaian: ${err.message}`, true);
    }
  });

  container.querySelector("#btn-sim-review")?.addEventListener("click", () => {
    state.reviewState = {
      pkg: createSimulationReviewPackage(catalog, rs.pkg.grant_call_id, rs.stage),
      stage: rs.stage,
      conflict_declared_clear: false,
      scores: {},
      recommendation: "layak",
      comment: "",
    };
    rerender();
  });

  container.querySelector("#rev-grant-call")?.addEventListener("change", (e) => {
    const gcId = Number(e.target.value);
    if (rs.pkg.is_simulation) {
      rs.pkg = createSimulationReviewPackage(catalog, gcId, rs.stage);
    } else {
      rs.pkg.grant_call_id = gcId;
    }
    rs.scores = {};
    rerender();
  });

  container.querySelectorAll("[data-rev-stage-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      rs.stage = btn.getAttribute("data-rev-stage-tab") || "proposal";
      rs.pkg.stage = rs.stage;
      rs.scores = {};
      rerender();
    });
  });

  container.querySelector("#rev-stage")?.addEventListener("change", (e) => {
    rs.stage = e.target.value;
    rs.pkg.stage = rs.stage;
    rs.scores = {};
    rerender();
  });

  container.querySelector("#chk-coi-clear")?.addEventListener("change", (e) => {
    rs.conflict_declared_clear = Boolean(e.target.checked);
    rerender();
  });

  container.querySelectorAll("[data-rev-score]").forEach((sel) => {
    sel.addEventListener("change", (e) => {
      rs.scores[sel.getAttribute("data-rev-score")] = Number(e.target.value);
      rerender();
    });
  });

  container.querySelector("#rev-recommendation")?.addEventListener("change", (e) => {
    rs.recommendation = e.target.value;
  });

  container.querySelector("#rev-comment")?.addEventListener("input", (e) => {
    rs.comment = e.target.value;
  });

  container.querySelector("#btn-export-review")?.addEventListener("click", async () => {
    try {
      const payload = buildReviewResultPayload(rs, lecturer.profile, criteria);
      saveReviewResultToSession(payload);
      await postLocalApi("/api/local/save-review", payload);
      downloadJson(`mira_review_result_${payload.blind_code}.json`, payload);
      onToast(`Penilaian ${payload.blind_code} berhasil disimpan dan diunduh.`);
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
  const hasPdf = Boolean(safeHref(prop.proposal_pdf_url));
  const hasCommit = Boolean(safeHref(prop.commitment_pdf_url));
  const hasTax = Boolean(prop.science_taxonomy_id);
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

export function createSimulationValidatorEntry(catalog = {}) {
  const gc = (catalog?.grant_calls || [])[0] || {
    id: 1,
    code: "NOVA-RES-2026-1",
    domain: "research",
    scheme_name: "Penelitian Dosen Internal",
    max_budget_idr: 7000000,
    termin_1_percent: 70,
    termin_2_percent: 30,
  };
  const rabItems = [
    {
      sequence: 1,
      category: "Pengumpulan Data & Survei Lapangan",
      item_name: "Survei Lapangan 120 UMKM Malang Raya",
      volume: 1,
      unit: "paket",
      unit_price_idr: 2250000,
      requested_subtotal_idr: 2250000,
      approved_subtotal_idr: 2250000,
    },
    {
      sequence: 2,
      category: "Analisis Laboratorium / Pengujian",
      item_name: "Komputasi & Validasi Model Prediktif",
      volume: 1,
      unit: "paket",
      unit_price_idr: 2100000,
      requested_subtotal_idr: 2100000,
      approved_subtotal_idr: 2100000,
    },
    {
      sequence: 3,
      category: "Publikasi Ilmiah & HKI",
      item_name: "APC Jurnal Terakreditasi SINTA 2 & HKI",
      volume: 1,
      unit: "paket",
      unit_price_idr: 2500000,
      requested_subtotal_idr: 2500000,
      approved_subtotal_idr: 2500000,
    },
  ];
  const reqTotal = 6850000;
  return {
    is_simulation: true,
    submission_id: "VAL-SIM-2026-001",
    blind_code: "BLIND-SIM-RES-001",
    grant_call_id: Number(gc.id || 1),
    grant_call_code: gc.code || "NOVA-RES-2026-1",
    scheme_name: gc.scheme_name || "Penelitian Dosen Internal",
    domain: gc.domain || "research",
    title: "[Simulasi WR I] Model Prediktif Ketahanan UMKM Melalui Literasi Keuangan Digital",
    leader_name: "Dosen Pengusul (Simulasi)",
    target_output_type: "Jurnal Nasional Terakreditasi SINTA 1–2",
    target_journal_title: "International Journal of Cyber and IT Service Management (IJCITSM)",
    target_journal_lyra_status: "SINTA S1 (Terverifikasi LYRA)",
    target_journal_discontinued: false,
    r1_score: 620,
    r2_score: 588,
    r3_score: null,
    completed_reviews_count: 2,
    passing_score: Number(gc.passing_score || 450),
    average_score: 604,
    reviewer_recommendation: "layak",
    reviewer_recommendations: ["layak", "layak"],
    reviewer_notes: "Metodologi kuat, luaran jelas, komponen RAB wajar.",
    max_budget_idr: Number(gc.max_budget_idr || 7000000),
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
    { id: 1, code: "NOVA-RES-2026-1", max_budget_idr: 7000000, termin_1_percent: 70, termin_2_percent: 30 };

  const rabItems = Array.isArray(prop.rab_items)
    ? prop.rab_items.map((it, idx) => {
        const vol = Number(it.volume || 1);
        const price = Number(it.unit_price_idr || 0);
        const reqSub = Math.round(Number(it.requested_subtotal_idr ?? it.subtotal_idr ?? vol * price));
        const appSub = Math.round(Number(it.approved_subtotal_idr ?? reqSub));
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
  const maxBudget = Number(prop.max_budget_idr || gc.max_budget_idr || 7000000);
  const appTotal = Math.round(
    Number(
      prop.approved_total_idr ??
        (rabItems.length > 0 ? rabItems.reduce((a, b) => a + b.approved_subtotal_idr, 0) : Math.min(reqTotal, maxBudget))
    )
  );
  const t1Pct = Number(prop.termin_1_percent || gc.termin_1_percent || 70);
  const t2Pct = Number(prop.termin_2_percent || gc.termin_2_percent || 30);
  const t1Amt = Math.round(appTotal * (t1Pct / 100));
  const t2Amt = Math.max(0, appTotal - t1Amt);

  const subId = String(prop.submission_id || prop.id || `VAL-${Date.now().toString(36).toUpperCase()}`);
  return {
    is_simulation: Boolean(prop.is_simulation),
    submission_id: subId,
    blind_code: String(prop.blind_code || `BLIND-${subId.slice(-6).toUpperCase()}`),
    grant_call_id: Number(prop.grant_call_id || gc.id || 1),
    grant_call_code: prop.grant_call_code || gc.code || "NOVA-RES-2026-1",
    scheme_name: prop.scheme_name || gc.scheme_name || (domain === "pkm" ? "PkM Kemitraan Internal" : "Penelitian Dosen Internal"),
    domain,
    title: String(prop.title || "(Usulan Tanpa Judul)"),
    leader_name: String(prop.leader?.name || prop.leader_name || "-"),
    target_output_type: String(prop.target_output_type || "-"),
    target_journal_title: String(prop.target_journal_title || "-"),
    target_journal_lyra_status: String(prop.target_journal_lyra_status || "Belum dicek"),
    target_journal_discontinued: Boolean(prop.target_journal_discontinued),
    r1_score: prop.r1_score ?? null,
    r2_score: prop.r2_score ?? null,
    r3_score: prop.r3_score ?? null,
    completed_reviews_count: Number(
      prop.completed_reviews_count ??
        [prop.r1_score, prop.r2_score, prop.r3_score].filter((v) => v != null && Number.isFinite(Number(v))).length
    ),
    passing_score: Number(prop.passing_score || gc.passing_score || 450),
    average_score: prop.average_score ?? null,
    reviewer_recommendation: prop.reviewer_recommendation || "",
    reviewer_recommendations: Array.isArray(prop.reviewer_recommendations) ? prop.reviewer_recommendations : (prop.reviewer_recommendation ? [prop.reviewer_recommendation] : []),
    reviewer_notes: prop.reviewer_notes || "",
    max_budget_idr: maxBudget,
    termin_1_percent: t1Pct,
    termin_2_percent: t2Pct,
    workflow_state: String(prop.workflow_state || "blind_review"),
    contract_number: String(prop.contract_number || ""),
    decision_note: String(prop.decision_note || ""),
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
  const approved =
    items.length > 0
      ? items.reduce((acc, it) => acc + Math.max(0, Math.round(Number(it.approved_subtotal_idr ?? it.requested_subtotal_idr ?? 0))), 0)
      : Math.max(0, Math.round(Number(entry?.approved_total_idr ?? requested)));

  const maxBudget = Number(entry?.max_budget_idr || 7000000);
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
  if (!["final_report", "output_verified", "closed"].includes(state)) {
    return {
      ok: false,
      reason: `TERKUNCI: Termin 2 (30%) hanya dapat disetujui setelah proyek mencapai tahap Laporan Akhir atau Luaran Terverifikasi (saat ini: ${formatWorkflowLabel(state)}).`,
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
  const passingScore = Number(entry?.passing_score || 450);
  const abovePassing = avgBima != null ? avgBima >= passingScore : false;
  const spread = vals.length >= 2 ? Number((Math.max(...vals) - Math.min(...vals)).toFixed(2)) : 0;
  const recs = Array.isArray(entry?.reviewer_recommendations) ? entry.reviewer_recommendations : [];
  const opposingRecs = recs.includes("layak") && recs.includes("tidak_layak");
  const wideSpreadAlert = spread > 100 || opposingRecs;
  const readyForDecision = completedCount >= 2;
  return {
    r1_bima: r1,
    r2_bima: r2,
    r3_bima: r3,
    avg_bima: avgBima,
    passing_score: passingScore,
    above_passing: abovePassing,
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
      throw new Error("Nominal dana disetujui WR I harus lebih besar dari Rp0.");
    }
    if (totals.over_budget) {
      throw new Error(`Nominal disetujui (${formatIdr(totals.approved_total_idr)}) melebihi pagu maksimal (${formatIdr(totals.max_budget_idr)}).`);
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
    budget_adjustments: (entry.rab_items || []).map((it) => ({
      sequence: it.sequence,
      category: it.category,
      item_name: it.item_name,
      requested_subtotal_idr: Number(it.requested_subtotal_idr || 0),
      approved_subtotal_idr: decision === "rejected" ? 0 : Number(it.approved_subtotal_idr ?? it.requested_subtotal_idr ?? 0),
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

export function renderValidatorPage(container, ctx) {
  const { catalog, lecturer, state, onToast, downloadJson, openConfirmModal } = ctx;

  // Strict Validator Gate
  if (!isLecturerValidator(lecturer)) {
    container.innerHTML = renderRoleBlockedCardHtml("validator");
    return;
  }

  const assignedBy = getRoleAssignedBy(lecturer);
  const queueItems = loadValidatorQueue(catalog);
  const simEntry = createSimulationValidatorEntry(catalog);
  const allEntries = queueItems.length > 0 ? [...queueItems, simEntry] : [simEntry];

  if (!state.validatorState || !state.validatorState.selectedId) {
    state.validatorState = {
      selectedId: allEntries[0].submission_id,
      filter: "all",
      entriesById: Object.fromEntries(allEntries.map((e) => [e.submission_id, e])),
    };
  } else {
    for (const e of allEntries) {
      if (!state.validatorState.entriesById[e.submission_id]) {
        state.validatorState.entriesById[e.submission_id] = e;
      }
    }
  }

  const vs = state.validatorState;
  const allList = Object.values(vs.entriesById);
  const valFilter = String(vs.filter || "all");
  const entriesList = allList.filter((it) => {
    const m = computeValidatorScoreMetrics(it);
    if (valFilter === "above_passing") return m.above_passing;
    if (valFilter === "below_passing") return m.avg_bima != null && !m.above_passing;
    if (valFilter === "wide_spread") return m.wide_spread_alert;
    return true;
  });
  const active = vs.entriesById[vs.selectedId] || entriesList[0] || allList[0];
  const activeMetrics = computeValidatorScoreMetrics(active);
  const totals = computeValidatorTotals(active);

  // Sync calculated 70/30 amounts if still pre-award or scheduled
  if (Array.isArray(active.disbursements) && active.disbursements.length >= 2) {
    if (active.disbursements[0].status === "scheduled" || active.disbursements[0].status === "ready") {
      active.disbursements[0].amount = totals.termin_1_amount_idr;
    }
    if (active.disbursements[1].status === "scheduled" || active.disbursements[1].status === "ready") {
      active.disbursements[1].amount = totals.termin_2_amount_idr;
    }
  }

  const lyraDisc =
    Boolean(active.target_journal_discontinued) ||
    String(active.target_journal_lyra_status || "").toLowerCase().includes("discontinued");

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <h2 class="card-title">${svgIcon("shield")} Validasi RAB, Pendanaan &amp; Pencairan Termin (WR I)</h2>
            <span class="badge badge-green">${svgIcon("check-circle")} Ditunjuk ${escHtml(assignedBy)}</span>
          </div>
          <p class="card-subtitle">Validasi kewajaran RAB per item, sesuaikan pagu dana disetujui, tetapkan pendanaan (SK/Kontrak), dan setujui pencairan Termin 70% / 30%. <i>(Desk Eval awal ditangani Admin LP2M.)</i></p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <label class="btn btn-primary btn-sm" for="inp-load-val-prop" style="cursor:pointer;" title="Unggah berkas usulan dosen untuk validasi RAB &amp; pendanaan">
            ${svgIcon("upload")} Unggah Berkas Usulan
            <input type="file" accept=".json,application/json" id="inp-load-val-prop" class="sr-only" />
          </label>
          <label class="btn btn-outline btn-sm" for="inp-load-val-review" style="cursor:pointer;" title="Gabungkan berkas hasil penilaian dari Reviewer 1 / Reviewer 2">
            ${svgIcon("scale")} Muat Hasil Penilaian Reviewer
            <input type="file" accept=".json,application/json" id="inp-load-val-review" class="sr-only" />
          </label>
        </div>
      </div>

      <div class="grid-4" style="margin-bottom:16px;">
        <div class="kpi-card">
          <div class="kpi-label">RAB Diajukan</div>
          <div class="kpi-value" style="font-size:19px;">${escHtml(formatIdr(totals.requested_total_idr))}</div>
          <div class="kpi-sub">Pagu Maks: ${escHtml(formatIdr(totals.max_budget_idr))}</div>
        </div>
        <div class="kpi-card ${totals.over_budget ? "warn" : "green"}">
          <div class="kpi-label">Disetujui WR I</div>
          <div class="kpi-value" style="font-size:19px;">${escHtml(formatIdr(totals.approved_total_idr))}</div>
          <div class="kpi-sub">${totals.over_budget ? "Melebihi pagu skema!" : `Selisih efisiensi: ${formatIdr(totals.efficiency_delta_idr)}`}</div>
        </div>
        <div class="kpi-card gold">
          <div class="kpi-label">Termin 1 (${escHtml(active.termin_1_percent)}%)</div>
          <div class="kpi-value" style="font-size:19px;">${escHtml(formatIdr(totals.termin_1_amount_idr))}</div>
          <div class="kpi-sub">Pasca SK &amp; Kontrak</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Termin 2 (${escHtml(active.termin_2_percent)}%)</div>
          <div class="kpi-value" style="font-size:19px;">${escHtml(formatIdr(totals.termin_2_amount_idr))}</div>
          <div class="kpi-sub">Pasca Lap. Akhir &amp; Luaran</div>
        </div>
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
        ${[
          ["all", `Semua Antrean (${allList.length})`],
          ["above_passing", "Di Atas Passing Grade (>= 450)"],
          ["below_passing", "Di Bawah Passing Grade (< 450)"],
          ["wide_spread", "Selisih Skor Lebar (Opsi R3)"],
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
            ${entriesList
              .map((it) => {
                const isAct = it.submission_id === active.submission_id;
                const itTot = computeValidatorTotals(it);
                const itM = computeValidatorScoreMetrics(it);
                return `
                <button type="button" class="mira-queue-item ${isAct ? "active" : ""}" data-val-pick="${escHtml(it.submission_id)}" aria-pressed="${isAct ? "true" : "false"}">
                  <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;align-items:center;">
                    <span class="badge ${it.workflow_state === "funded" || it.workflow_state === "final_report" || it.workflow_state === "output_verified" ? "badge-green" : it.workflow_state === "rejected" ? "badge-red" : itM.ready_for_decision ? "badge-blue" : "badge-gold"}">${itM.ready_for_decision ? escHtml(formatWorkflowLabel(it.workflow_state)) : `Menunggu R2 (${itM.completed_reviews_count}/2)`}</span>
                    ${itM.avg_bima != null ? `<span class="badge ${itM.above_passing ? "badge-green" : "badge-gold"}">BIMA: ${escHtml(itM.avg_bima)}</span>` : ""}
                  </div>
                  <div class="mira-queue-item-title">${escHtml(it.title)}</div>
                  <div class="mira-queue-item-meta">${escHtml(it.leader_name)} &bull; RAB: ${escHtml(formatIdr(itTot.approved_total_idr))}</div>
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
                  <span class="badge badge-blue">${escHtml(active.submission_id)}</span>
                  <span class="badge ${lyraDisc ? "badge-red" : "badge-green"}">${escHtml(active.target_journal_lyra_status || "Belum dicek")}</span>
                  <span class="badge badge-slate">Status: ${escHtml(formatWorkflowLabel(active.workflow_state))}</span>
                </div>
                <h3 style="margin:0;font-size:16px;color:var(--bima-navy);">${escHtml(active.title)}</h3>
                <div style="font-size:12.5px;color:var(--text-secondary);margin-top:4px;">Ketua: <b>${escHtml(active.leader_name)}</b> &bull; Skema: ${escHtml(active.scheme_name)}</div>
              </div>
            </div>

            <div class="mira-meta-grid">
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Skor BIMA R1 / R2 ${activeMetrics.r3_bima != null ? "/ R3" : ""}</div>
                <div class="mira-meta-val">R1: ${escHtml(activeMetrics.r1_bima ?? "-")} &bull; R2: ${escHtml(activeMetrics.r2_bima ?? "-")}${activeMetrics.r3_bima != null ? ` &bull; R3: ${escHtml(activeMetrics.r3_bima)}` : ""}</div>
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Rata-rata vs Passing Grade (${escHtml(activeMetrics.passing_score)})</div>
                <div class="mira-meta-val">
                  ${escHtml(activeMetrics.avg_bima ?? "-")} / 700
                  ${activeMetrics.avg_bima != null ? `<span class="badge ${activeMetrics.above_passing ? "badge-green" : "badge-gold"}">${activeMetrics.above_passing ? "Di Atas Passing Grade" : "Di Bawah Passing Grade"}</span>` : ""}
                  ${activeMetrics.wide_spread_alert ? `<span class="badge badge-red">Selisih Skor Lebar (Opsi R3)</span>` : ""}
                </div>
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Kelengkapan 2/2 Reviewer</div>
                <div class="mira-meta-val">${escHtml(activeMetrics.completed_reviews_count)}/2 Selesai ${activeMetrics.ready_for_decision ? "(Siap WR I)" : "(Menunggu R2)"}</div>
              </div>
              <div class="mira-meta-cell">
                <div class="mira-meta-label">Target Luaran</div>
                <div class="mira-meta-val">${escHtml(active.target_output_type)}</div>
              </div>
            </div>

            ${
              active.reviewer_notes
                ? `<div class="alert alert-info" style="margin-bottom:0;font-size:12.5px;"><b>Catatan Reviewer:</b> ${escHtml(active.reviewer_notes)}</div>`
                : ""
            }
          </div>

          <h3 class="mira-section-heading">${svgIcon("sliders")} Validasi &amp; Penyesuaian Rincian RAB</h3>
          <div class="table-wrap" style="margin-bottom:14px;">
            <table class="mira-table">
              <thead>
                <tr>
                  <th>Kategori &amp; Uraian Item</th>
                  <th>Vol</th>
                  <th>Usulan Subtotal</th>
                  <th width="180">Disetujui WR I (Rp)</th>
                </tr>
              </thead>
              <tbody>
                ${
                  (active.rab_items || []).length === 0
                    ? `<tr><td colspan="4">
                         <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                           <span>Tidak ada rincian item; sesuaikan total nominal disetujui:</span>
                           <input type="number" min="0" step="50000" class="form-control table-input-md" id="val-total-direct" aria-label="Nominal disetujui WR I (Rp)" value="${escHtml(totals.approved_total_idr)}" />
                         </div>
                       </td></tr>`
                    : (active.rab_items || [])
                        .map(
                          (it, idx) => `
                        <tr>
                          <td><b>${escHtml(it.item_name)}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(it.category)}</div></td>
                          <td>${escHtml(it.volume)} ${escHtml(it.unit)}</td>
                          <td>${escHtml(formatIdr(it.requested_subtotal_idr))}</td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              step="50000"
                              class="form-control table-input-sm"
                              id="val-rab-item-${idx}"
                              aria-label="Nominal disetujui untuk ${escHtml(it.item_name)}"
                              data-val-rab-idx="${idx}"
                              value="${escHtml(it.approved_subtotal_idr ?? it.requested_subtotal_idr)}"
                            />
                          </td>
                        </tr>`
                        )
                        .join("")
                }
              </tbody>
            </table>
          </div>

          ${
            totals.over_budget
              ? `<div class="alert alert-danger" role="alert">Nominal disetujui (${escHtml(formatIdr(totals.approved_total_idr))}) melebihi pagu maksimal skema (${escHtml(formatIdr(totals.max_budget_idr))}). Kurangi item RAB sebelum menyetujui pendanaan.</div>`
              : ""
          }

          <div class="grid-2" style="margin-bottom:12px;">
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="val-contract-number">Nomor SK / Kontrak Hibah (Opsional)</label>
              <input type="text" class="form-control" id="val-contract-number" value="${escHtml(active.contract_number)}" placeholder="Otomatis jika dikosongkan (mis. SK-LP2M/2026/...)" />
            </div>
            <div class="form-group" style="margin-bottom:0;">
              <label class="form-label" for="val-notes">Catatan Keputusan WR I (Wajib bila Tolak)</label>
              <input type="text" class="form-control" id="val-notes" value="${escHtml(active.decision_note)}" placeholder="Catatan persetujuan pagu RAB atau alasan penolakan..." />
            </div>
          </div>

          ${
            !activeMetrics.ready_for_decision
              ? `<div class="alert alert-warn" role="alert" id="val-gate-22-alert"><b>Syarat Kelengkapan 2/2 Reviewer:</b> Usulan baru memiliki <b>${escHtml(activeMetrics.completed_reviews_count)}/2</b> hasil penilaian (Menunggu Reviewer ke-2). Muat hasil penilaian Reviewer ke-2 sebelum penetapan akhir WR I.</div>`
              : ""
          }

          <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end;margin-bottom:18px;">
            <button type="button" class="btn btn-danger btn-sm" id="btn-val-reject-funding" ${!activeMetrics.ready_for_decision || active.workflow_state === "rejected" ? "disabled" : ""}>${svgIcon("x")} Tidak Didanai</button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-val-approve-funding" ${!activeMetrics.ready_for_decision || totals.over_budget || totals.approved_total_idr <= 0 ? "disabled" : ""}>${svgIcon("check-circle")} Didanai (Terbitkan SK &amp; Termin 1)</button>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
            <h3 class="mira-section-heading" style="margin:0;">${svgIcon("zap")} Manajemen Pencairan Termin 70% / 30%</h3>
            <div style="display:flex;align-items:center;gap:8px;">
              <label for="val-stage-sim" style="font-size:12px;font-weight:700;color:var(--text-muted);">Tahap Proyek:</label>
              <select class="form-select" style="width:auto;padding:5px 10px;font-size:12.5px;" id="val-stage-sim">
                ${["blind_review", "funded", "monev", "semhas", "final_report", "output_verified"]
                  .map((st) => `<option value="${st}" ${active.workflow_state === st ? "selected" : ""}>${escHtml(formatWorkflowLabel(st))}</option>`)
                  .join("")}
              </select>
            </div>
          </div>

          <div class="table-wrap" style="margin-bottom:14px;">
            <table class="mira-table">
              <thead><tr><th>Termin &amp; Syarat</th><th>Nominal</th><th>Status</th><th>No. Ref. Transfer</th><th style="text-align:right;">Aksi</th></tr></thead>
              <tbody>
                ${(active.disbursements || [])
                  .map((d, dIdx) => {
                    const gate = canApproveTerminDisbursement(active, d.sequence);
                    const isDone = d.status === "disbursed" || d.status === "approved";
                    return `
                    <tr>
                      <td><b>${escHtml(d.stage_label)}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(d.condition_notes || "")}</div></td>
                      <td><b>${escHtml(formatIdr(d.amount))}</b></td>
                      <td><span class="badge ${isDone ? "badge-green" : gate.ok ? "badge-blue" : "badge-gold"}">${escHtml(formatDisbStatusLabel(d.status))}</span></td>
                      <td>
                        <input
                          type="text"
                          class="form-control table-input-sm"
                          id="val-trf-${dIdx}"
                          aria-label="Nomor referensi transfer ${escHtml(d.stage_label)}"
                          data-val-trf="${dIdx}"
                          value="${escHtml(d.transfer_reference || "")}"
                          placeholder="TRF-2026-..."
                        />
                      </td>
                      <td style="text-align:right;">
                        <button
                          type="button"
                          class="btn btn-sm ${gate.ok ? "btn-primary" : "btn-outline"}"
                          data-val-disb-idx="${dIdx}"
                          ${!gate.ok || isDone ? "disabled" : ""}
                          title="${escHtml(gate.reason || "Setujui pencairan termin")}"
                        >${isDone ? "Disetujui" : "Setujui Cair"}</button>
                      </td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;">
            <button type="button" class="btn btn-outline" id="btn-export-validator-decision">${svgIcon("download")} Simpan &amp; Unduh Keputusan WR I</button>
          </div>
        </div>
      </div>
    </div>
  `;

  const rerender = () => renderValidatorPage(container, ctx);

  const persistEntry = (entry) => {
    vs.entriesById[entry.submission_id] = entry;
    saveValidatorQueue(Object.values(vs.entriesById));
  };

  container.querySelectorAll("[data-val-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      vs.filter = btn.getAttribute("data-val-filter") || "all";
      rerender();
    });
  });

  container.querySelectorAll("[data-val-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      vs.selectedId = btn.getAttribute("data-val-pick");
      rerender();
    });
  });

  container.querySelector("#inp-load-val-prop")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const entry = normalizeValidatorEntry(parsed, catalog);
      vs.entriesById[entry.submission_id] = entry;
      vs.selectedId = entry.submission_id;
      saveValidatorQueue(Object.values(vs.entriesById));
      onToast(`Usulan ${entry.submission_id} dimuat ke antrean Validasi WR I.`);
      rerender();
    } catch (err) {
      onToast(`Gagal membaca berkas usulan: ${err.message}`, true);
    }
  });

  container.querySelector("#inp-load-val-review")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed?.kind !== REVIEW_RESULT_KIND) {
        throw new Error("Berkas bukan hasil penilaian reviewer yang valid.");
      }
      const updated = mergeReviewResultIntoValidatorEntry(active, parsed);
      persistEntry(updated);
      onToast(`Skor Reviewer (${parsed.weighted_score_100}/100) digabungkan ke ${updated.submission_id}.`);
      rerender();
    } catch (err) {
      onToast(`Gagal memuat hasil review: ${err.message}`, true);
    }
  });

  container.querySelectorAll("[data-val-rab-idx]").forEach((inp) => {
    inp.addEventListener("change", (e) => {
      const idx = Number(inp.getAttribute("data-val-rab-idx"));
      if (active.rab_items[idx]) {
        active.rab_items[idx].approved_subtotal_idr = Math.max(0, Math.round(Number(e.target.value || 0)));
        const nextTot = computeValidatorTotals(active);
        active.approved_total_idr = nextTot.approved_total_idr;
        persistEntry(active);
        rerender();
      }
    });
  });

  container.querySelector("#val-total-direct")?.addEventListener("change", (e) => {
    active.approved_total_idr = Math.max(0, Math.round(Number(e.target.value || 0)));
    persistEntry(active);
    rerender();
  });

  container.querySelector("#val-contract-number")?.addEventListener("input", (e) => {
    active.contract_number = e.target.value;
  });

  container.querySelector("#val-notes")?.addEventListener("input", (e) => {
    active.decision_note = e.target.value;
  });

  container.querySelector("#val-stage-sim")?.addEventListener("change", (e) => {
    active.workflow_state = e.target.value;
    persistEntry(active);
    rerender();
  });

  container.querySelectorAll("[data-val-trf]").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      const dIdx = Number(inp.getAttribute("data-val-trf"));
      if (active.disbursements[dIdx]) {
        active.disbursements[dIdx].transfer_reference = e.target.value;
      }
    });
  });

  const executeFundingDecision = async (decision) => {
    try {
      const nextState = decision === "funded" ? "funded" : "rejected";
      active.workflow_state = nextState;
      if (decision === "funded") {
        if (!String(active.contract_number || "").trim()) {
          active.contract_number = `SK-LP2M/${active.domain.toUpperCase()}/2026/${active.submission_id.slice(-4)}`;
        }
        const curTot = computeValidatorTotals(active);
        active.approved_total_idr = curTot.approved_total_idr;
        active.disbursements[0].amount = curTot.termin_1_amount_idr;
        active.disbursements[0].status = "ready";
        active.disbursements[1].amount = curTot.termin_2_amount_idr;
        active.disbursements[1].status = "scheduled";
      }
      const payload = buildValidatorDecisionPayload(active, lecturer.profile, decision);
      persistEntry(active);
      await postLocalApi("/api/local/save-validator-decision", payload);
      downloadJson(`mira_validator_${active.submission_id}.json`, payload);
      onToast(decision === "funded" ? `Pendanaan disetujui (${formatIdr(payload.approved_total_idr)}) & SK diterbitkan.` : "Usulan ditetapkan Ditolak oleh WR I.");
      rerender();
    } catch (err) {
      onToast(err.message, true);
    }
  };

  container.querySelector("#btn-val-approve-funding")?.addEventListener("click", (e) => {
    const curTot = computeValidatorTotals(active);
    if (typeof openConfirmModal === "function") {
      openConfirmModal({
        title: "Konfirmasi Persetujuan Pendanaan (WR I)",
        message: `Tetapkan usulan "${active.title}" sebagai DIDANAI sebesar ${formatIdr(curTot.approved_total_idr)} (Termin 1: ${formatIdr(curTot.termin_1_amount_idr)} / Termin 2: ${formatIdr(curTot.termin_2_amount_idr)})?`,
        confirmLabel: "Ya, Setujui Pendanaan",
        confirmVariant: "primary",
        triggerEl: e.currentTarget,
        onConfirm: () => executeFundingDecision("funded"),
      });
    } else {
      executeFundingDecision("funded");
    }
  });

  container.querySelector("#btn-val-reject-funding")?.addEventListener("click", (e) => {
    if (!String(active.decision_note || "").trim()) {
      onToast("Isi Catatan Keputusan WR I sebagai alasan penolakan terlebih dahulu.", true);
      container.querySelector("#val-notes")?.focus();
      return;
    }
    if (typeof openConfirmModal === "function") {
      openConfirmModal({
        title: "Konfirmasi Penolakan Pendanaan (WR I)",
        message: `Apakah Anda yakin menolak pendanaan usulan "${active.title}"?`,
        confirmLabel: "Ya, Tolak Pendanaan",
        confirmVariant: "danger",
        triggerEl: e.currentTarget,
        onConfirm: () => executeFundingDecision("rejected"),
      });
    } else {
      executeFundingDecision("rejected");
    }
  });

  container.querySelectorAll("[data-val-disb-idx]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      const dIdx = Number(btn.getAttribute("data-val-disb-idx"));
      const d = active.disbursements[dIdx];
      if (!d) return;
      const gate = canApproveTerminDisbursement(active, d.sequence);
      if (!gate.ok) {
        onToast(gate.reason, true);
        return;
      }
      const approveTermin = async () => {
        d.status = String(d.transfer_reference || "").trim() ? "disbursed" : "approved";
        persistEntry(active);
        const payload = buildValidatorDecisionPayload(active, lecturer.profile, "disbursement");
        await postLocalApi("/api/local/save-validator-decision", payload);
        onToast(`${d.stage_label} (${formatIdr(d.amount)}) berhasil disetujui.`);
        rerender();
      };
      if (typeof openConfirmModal === "function") {
        openConfirmModal({
          title: `Konfirmasi Persetujuan ${d.stage_label}`,
          message: `Setujui pencairan ${d.stage_label} sebesar ${formatIdr(d.amount)}?`,
          confirmLabel: "Ya, Setujui Pencairan",
          confirmVariant: "primary",
          triggerEl: e.currentTarget,
          onConfirm: approveTermin,
        });
      } else {
        approveTermin();
      }
    });
  });

  container.querySelector("#btn-export-validator-decision")?.addEventListener("click", async () => {
    try {
      const dec = active.workflow_state === "rejected" ? "rejected" : "funded";
      const payload = buildValidatorDecisionPayload(active, lecturer.profile, dec);
      await postLocalApi("/api/local/save-validator-decision", payload);
      downloadJson(`mira_validator_${active.submission_id}.json`, payload);
      onToast("Berkas Keputusan Validator (WR I) berhasil diunduh.");
    } catch (err) {
      onToast(err.message, true);
    }
  });
}