/**
 * MIRA Web Unified Reactive Workflow & Schedule Store.
 * Pure ESM, 0 CDN, 0 external dependencies, 0 raw PII.
 */

export const CYCLE_SCHEDULE_STORAGE_KEY = "mira_cycle_schedule_v1";
export const WORKFLOW_SUBMISSIONS_STORAGE_KEY = "mira_workflow_submissions_v1";
export const CYCLE_ARCHIVES_STORAGE_KEY = "mira_cycle_archives_v1";
export const WORKFLOW_SUBMISSIONS_SERVER_AUTH_KEY = "mira_workflow_submissions_server_auth_v1";
export const CUSTOM_RUBRICS_STORAGE_KEY = "mira_custom_rubrics_v1";
export const REVIEWER_DECREES_STORAGE_KEY = "mira_reviewer_decrees_v1";
export const OUTPUT_LINK_SUBMISSIONS_STORAGE_KEY = "mira_output_link_submissions_v1";
export const LAST_UAT_RESET_APPLIED_KEY = "mira_last_uat_reset_applied_v1";

export const UAT_RESET_PRESERVED_KEYS = new Set([
  "mira_astra_session_v1",
  "mira_local_pwd_override_v1",
  "mira_lyra_cache_db_v1",
  LAST_UAT_RESET_APPLIED_KEY,
]);

const KNOWN_UAT_BROWSER_KEYS = [
  WORKFLOW_SUBMISSIONS_STORAGE_KEY,
  WORKFLOW_SUBMISSIONS_SERVER_AUTH_KEY,
  "mira_role_overrides_v1",
  "mira_review_queue_v1",
  "mira_review_results_v1",
  "mira_validator_queue_v1",
  "mira_validator_decisions_v1",
  "mira_external_grants_admin_overlay_v1",
  CUSTOM_RUBRICS_STORAGE_KEY,
  REVIEWER_DECREES_STORAGE_KEY,
  OUTPUT_LINK_SUBMISSIONS_STORAGE_KEY,
  CYCLE_SCHEDULE_STORAGE_KEY,
];

export const EXECUTION_ACTIVE_STATES = new Set([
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

export const SDG_OPTIONS = [
  "SDG 1 - Tanpa Kemiskinan",
  "SDG 2 - Tanpa Kelaparan",
  "SDG 3 - Kehidupan Sehat dan Sejahtera",
  "SDG 4 - Pendidikan Berkualitas",
  "SDG 5 - Kesetaraan Gender",
  "SDG 6 - Air Bersih dan Sanitasi Layak",
  "SDG 7 - Energi Bersih dan Terjangkau",
  "SDG 8 - Pekerjaan Layak dan Pertumbuhan Ekonomi",
  "SDG 9 - Industri, Inovasi, dan Infrastruktur",
  "SDG 10 - Berkurangnya Kesenjangan",
  "SDG 11 - Kota dan Permukiman yang Berkelanjutan",
  "SDG 12 - Konsumsi dan Produksi yang Bertanggung Jawab",
  "SDG 13 - Penanganan Perubahan Iklim",
  "SDG 14 - Ekosistem Lautan",
  "SDG 15 - Ekosistem Daratan",
  "SDG 16 - Perdamaian, Keadilan, dan Kelembagaan yang Tangguh",
  "SDG 17 - Kemitraan untuk Mencapai Tujuan",
];

export const CYCLE_PHASE_META = [
  {
    key: "submission",
    order: 1,
    label: "Penerimaan Usulan",
    shortLabel: "Usulan",
    defaultRangeLabel: "1 Sep – 15 Okt 2026",
  },
  {
    key: "desk_eval",
    order: 2,
    label: "Desk Evaluation LP2M",
    shortLabel: "Desk Eval",
    defaultRangeLabel: "16 – 22 Okt 2026",
  },
  {
    key: "review",
    order: 3,
    label: "Blind Review Substansi",
    shortLabel: "Review",
    defaultRangeLabel: "23 Okt – 5 Nov 2026",
  },
  {
    key: "validation",
    order: 4,
    label: "Validasi RAB & Penetapan WR I",
    shortLabel: "Validasi WR I",
    defaultRangeLabel: "6 – 12 Nov 2026",
  },
  {
    key: "contract_t1",
    order: 5,
    label: "Kontrak & Pencairan Termin 1 (70%)",
    shortLabel: "Kontrak & T1",
    defaultRangeLabel: "13 – 20 Nov 2026",
  },
  {
    key: "execution",
    order: 6,
    label: "Pelaksanaan Hibah & Logbook",
    shortLabel: "Pelaksanaan",
    defaultRangeLabel: "21 Nov 2026 – 31 Jan 2027",
  },
  {
    key: "progress_report",
    order: 7,
    label: "Unggah Laporan Kemajuan",
    shortLabel: "Lap. Kemajuan",
    defaultRangeLabel: "1 – 10 Feb 2027",
  },
  {
    key: "monev",
    order: 8,
    label: "Monitoring & Evaluasi (Monev)",
    shortLabel: "Monev",
    defaultRangeLabel: "11 – 15 Feb 2027",
  },
  {
    key: "semhas",
    order: 9,
    label: "Seminar Hasil (Semhas)",
    shortLabel: "Semhas",
    defaultRangeLabel: "15 Apr – 15 Mei 2027",
  },
  {
    key: "final_report_t2",
    order: 10,
    label: "Laporan Akhir, Luaran & Termin 2 (30%)",
    shortLabel: "Lap. Akhir & T2",
    defaultRangeLabel: "16 Mei – 15 Jun 2027",
  },
];

export const DEFAULT_CYCLE_SCHEDULE = {
  schema_version: "1.0",
  period_id: "003",
  academic_year: "2026/2027",
  period_start: "2026-09-01",
  period_end: "2027-06-15",
  mode: "calendar", // "auto" | "calendar" | "override"
  cycle_status: "auto", // "auto" | "idle" | "submission_open" | "in_progress" | "closed"
  override_phase: "submission",
  output_block_effective_year: 2026,
  updated_at: "2026-09-01T00:00:00Z",
  phases: {
    submission: { start: "2026-09-01", end: "2026-10-15", label: "Penerimaan Usulan" },
    desk_eval: { start: "2026-10-16", end: "2026-10-22", label: "Desk Evaluation LP2M" },
    review: { start: "2026-10-23", end: "2026-11-05", label: "Blind Review Substansi" },
    validation: { start: "2026-11-06", end: "2026-11-12", label: "Validasi RAB & Penetapan WR I" },
    contract_t1: { start: "2026-11-13", end: "2026-11-20", label: "Kontrak & Pencairan Termin 1 (70%)" },
    execution: { start: "2026-11-21", end: "2027-01-31", label: "Pelaksanaan Hibah & Logbook" },
    progress_report: { start: "2027-02-01", end: "2027-02-10", label: "Unggah Laporan Kemajuan" },
    monev: { start: "2027-02-11", end: "2027-02-15", label: "Monitoring & Evaluasi (Monev)" },
    semhas: { start: "2027-04-15", end: "2027-05-15", label: "Seminar Hasil (Semhas)" },
    final_report_t2: { start: "2027-05-16", end: "2027-06-15", label: "Laporan Akhir, Luaran & Termin 2 (30%)" },
  },
};

const FORBIDDEN_PII_KEYS = new Set([
  "nidn",
  "nuptk",
  "nip",
  "nik",
  "no_hp",
  "nomor_wa",
  "no_wa",
  "hp",
  "wa",
  "email_pribadi",
  "primary_email",
  "secondary_email",
  "personal_email",
  "email",
  "phone",
  "password",
  "password_hash",
  "verifier_hash",
  "user_salt",
  "salt",
]);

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
  } catch (err) {
    if (typeof console !== "undefined" && console.warn) {
      console.warn(`[MIRA] Gagal menyimpan '${key}' ke localStorage:`, err?.message || err);
    }
    return false;
  }
}

function parseIsoMs(raw) {
  if (!raw) return 0;
  const t = Date.parse(String(raw));
  return Number.isFinite(t) ? t : 0;
}

function stripPii(val) {
  if (Array.isArray(val)) return val.map(stripPii);
  if (val && typeof val === "object") {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      if (FORBIDDEN_PII_KEYS.has(String(k).toLowerCase())) continue;
      out[k] = stripPii(v);
    }
    return out;
  }
  return val;
}

function formatDateIdShort(isoDate) {
  const s = String(isoDate || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || "-";
  const months = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
  const [y, m, d] = s.split("-");
  const mIdx = Number(m) - 1;
  return `${Number(d)} ${months[mIdx] || m} ${y}`;
}

function toIsoDateOnly(input) {
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return input.trim();
  }
  const dt = input instanceof Date ? input : new Date(input ?? Date.now());
  if (Number.isNaN(dt.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  if (dt.getUTCHours() === 0 && dt.getUTCMinutes() === 0 && dt.getUTCSeconds() === 0) {
    return dt.toISOString().slice(0, 10);
  }
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function normalizeCycleSchedule(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  const srcPhases = src.phases && typeof src.phases === "object" ? src.phases : {};
  const phases = {};
  for (const meta of CYCLE_PHASE_META) {
    const def = DEFAULT_CYCLE_SCHEDULE.phases[meta.key];
    const ov = srcPhases[meta.key] && typeof srcPhases[meta.key] === "object" ? srcPhases[meta.key] : {};
    phases[meta.key] = {
      start: String(ov.start || def.start).trim(),
      end: String(ov.end || def.end).trim(),
      label: String(ov.label || def.label || meta.label).trim(),
    };
  }
  const rawMode = String(src.mode || "").trim().toLowerCase();
  const mode = rawMode === "override" ? "override" : rawMode === "calendar" ? "calendar" : "auto";
  const rawCycleStatus = String(src.cycle_status || "").trim().toLowerCase();
  const cycleStatus = ["auto", "idle", "submission_open", "in_progress", "closed"].includes(rawCycleStatus)
    ? rawCycleStatus
    : "auto";
  const validKeys = new Set(CYCLE_PHASE_META.map((m) => m.key));
  const overridePhase = validKeys.has(src.override_phase) ? src.override_phase : "submission";
  const rawEff = src.output_block_effective_year;
  let effectiveYear = Number(DEFAULT_CYCLE_SCHEDULE.output_block_effective_year ?? 2026);
  if (rawEff !== undefined && rawEff !== null && String(rawEff).trim() !== "") {
    const parsedEff = Number(rawEff);
    if (Number.isFinite(parsedEff) && parsedEff >= 0) {
      effectiveYear = Math.trunc(parsedEff);
    }
  }
  return {
    schema_version: "1.0",
    period_id: String(src.period_id || DEFAULT_CYCLE_SCHEDULE.period_id).trim(),
    academic_year: String(src.academic_year || DEFAULT_CYCLE_SCHEDULE.academic_year).trim(),
    period_start: String(src.period_start || phases.submission?.start || DEFAULT_CYCLE_SCHEDULE.period_start).trim(),
    period_end: String(src.period_end || phases.final_report_t2?.end || DEFAULT_CYCLE_SCHEDULE.period_end).trim(),
    mode,
    cycle_status: cycleStatus,
    override_phase: overridePhase,
    output_block_effective_year: effectiveYear,
    updated_at: String(src.updated_at || DEFAULT_CYCLE_SCHEDULE.updated_at).trim(),
    phases,
  };
}

export function loadCycleSchedule(catalog = null, storage = globalThis.localStorage) {
  const catRaw = catalog?.cycle_schedule || null;
  const localRaw = readJsonStorage(CYCLE_SCHEDULE_STORAGE_KEY, null, storage);
  if (localRaw && typeof localRaw === "object") {
    if (!catRaw) return normalizeCycleSchedule(localRaw);
    const localMs = parseIsoMs(localRaw.updated_at);
    const catMs = parseIsoMs(catRaw.updated_at);
    return normalizeCycleSchedule(localMs >= catMs ? localRaw : catRaw);
  }
  return normalizeCycleSchedule(catRaw || DEFAULT_CYCLE_SCHEDULE);
}

export function saveCycleSchedule(schedule, storage = globalThis.localStorage) {
  const next = normalizeCycleSchedule({
    ...(schedule && typeof schedule === "object" ? schedule : {}),
    updated_at: new Date().toISOString(),
  });
  writeJsonStorage(CYCLE_SCHEDULE_STORAGE_KEY, next, storage);
  return next;
}

export function resolveActiveScheduleGates(schedule, nowDate = new Date()) {
  const norm = normalizeCycleSchedule(schedule);
  const todayIso = toIsoDateOnly(nowDate);
  const phaseKeys = CYCLE_PHASE_META.map((m) => m.key);
  const idxOf = (key) => phaseKeys.indexOf(key);

  let activePhaseIndex = -1;
  let activePhaseKey = "upcoming";
  let activePhaseLabel = "Belum Dibuka";
  let submissionWindowOpen = false;
  let cycleActive = true;
  let resolvedCycleStatus = "in_progress";

  if (norm.cycle_status === "idle" || norm.cycle_status === "closed") {
    cycleActive = false;
    resolvedCycleStatus = norm.cycle_status;
    submissionWindowOpen = false;
    activePhaseIndex = -1;
    activePhaseKey = norm.cycle_status === "idle" ? "upcoming" : "closed";
    activePhaseLabel = norm.cycle_status === "idle" ? "Belum Dibuka" : "Siklus Ditutup";
  } else if (norm.cycle_status === "submission_open") {
    cycleActive = true;
    resolvedCycleStatus = "submission_open";
    submissionWindowOpen = true;
    activePhaseIndex = 0;
    activePhaseKey = "submission";
    activePhaseLabel = norm.phases.submission?.label || "Penerimaan Usulan";
  } else if (norm.cycle_status === "in_progress") {
    cycleActive = true;
    resolvedCycleStatus = "in_progress";
    submissionWindowOpen = false;
    let matchedIdx = -1;
    for (let i = 1; i < CYCLE_PHASE_META.length; i += 1) {
      const k = CYCLE_PHASE_META[i].key;
      const win = norm.phases[k];
      if (win?.start && win?.end && todayIso >= win.start && todayIso <= win.end) {
        matchedIdx = i;
      }
    }
    const chosenIdx = matchedIdx >= 1 ? matchedIdx : Math.max(1, idxOf(norm.override_phase || "execution"));
    const meta = CYCLE_PHASE_META[chosenIdx] || CYCLE_PHASE_META[1];
    activePhaseIndex = chosenIdx;
    activePhaseKey = meta.key;
    activePhaseLabel = norm.phases[meta.key]?.label || meta.label;
  } else if (norm.mode === "override") {
    const idx = Math.max(0, idxOf(norm.override_phase));
    const meta = CYCLE_PHASE_META[idx];
    activePhaseIndex = idx;
    activePhaseKey = meta.key;
    activePhaseLabel = norm.phases[meta.key]?.label || meta.label;
    submissionWindowOpen = activePhaseKey === "submission";
    cycleActive = true;
    resolvedCycleStatus = submissionWindowOpen ? "submission_open" : "in_progress";
  } else {
    let matchedIdx = -1;
    for (let i = 0; i < CYCLE_PHASE_META.length; i += 1) {
      const k = CYCLE_PHASE_META[i].key;
      const win = norm.phases[k];
      if (win?.start && win?.end && todayIso >= win.start && todayIso <= win.end) {
        matchedIdx = i;
      }
    }

    if (matchedIdx >= 0) {
      const meta = CYCLE_PHASE_META[matchedIdx];
      activePhaseIndex = matchedIdx;
      activePhaseKey = meta.key;
      activePhaseLabel = norm.phases[meta.key]?.label || meta.label;
      const subWin = norm.phases.submission;
      const subInRange = Boolean(subWin?.start && subWin?.end && todayIso >= subWin.start && todayIso <= subWin.end);
      submissionWindowOpen = activePhaseKey === "submission" || subInRange;
      cycleActive = true;
      resolvedCycleStatus = submissionWindowOpen ? "submission_open" : "in_progress";
    } else {
      const firstStart = norm.phases[CYCLE_PHASE_META[0].key]?.start || "";
      const lastMeta = CYCLE_PHASE_META[CYCLE_PHASE_META.length - 1];
      const lastEnd = norm.phases[lastMeta.key]?.end || "";

      if (firstStart && todayIso < firstStart) {
        activePhaseIndex = -1;
        activePhaseKey = "upcoming";
        activePhaseLabel = "Menunggu Pembukaan Siklus";
        cycleActive = false;
        resolvedCycleStatus = "idle";
      } else if (lastEnd && todayIso > lastEnd) {
        activePhaseIndex = CYCLE_PHASE_META.length - 1;
        activePhaseKey = lastMeta.key;
        activePhaseLabel = norm.phases[lastMeta.key]?.label || lastMeta.label;
        cycleActive = false;
        resolvedCycleStatus = "closed";
      } else {
        let lastPassed = 0;
        for (let i = 0; i < CYCLE_PHASE_META.length; i += 1) {
          const k = CYCLE_PHASE_META[i].key;
          const end = norm.phases[k]?.end || "";
          if (end && todayIso > end) {
            lastPassed = i;
          }
        }
        const meta = CYCLE_PHASE_META[lastPassed];
        activePhaseIndex = lastPassed;
        activePhaseKey = meta.key;
        activePhaseLabel = norm.phases[meta.key]?.label || meta.label;
        cycleActive = true;
        resolvedCycleStatus = "in_progress";
      }
    }
  }

  const phaseDates = {};
  for (let i = 0; i < CYCLE_PHASE_META.length; i += 1) {
    const meta = CYCLE_PHASE_META[i];
    const win = norm.phases[meta.key] || {};
    const start = win.start || "";
    const end = win.end || "";
    phaseDates[meta.key] = {
      key: meta.key,
      order: meta.order,
      label: win.label || meta.label,
      shortLabel: meta.shortLabel,
      start,
      end,
      rangeLabel: start && end ? `${formatDateIdShort(start)} – ${formatDateIdShort(end)}` : meta.defaultRangeLabel,
      isCurrent: activePhaseIndex === i,
      isPassed: activePhaseIndex > i,
    };
  }

  const modeLabel =
    norm.cycle_status === "idle"
      ? "Belum Dibuka"
      : norm.cycle_status === "closed"
        ? "Siklus Ditutup"
        : norm.cycle_status === "submission_open"
          ? "Pendaftaran Dibuka"
          : norm.cycle_status === "in_progress"
            ? "Siklus Berjalan"
            : norm.mode === "override"
              ? "Override Admin"
              : "Kalender Otomatis";
  const scheduleSummary = `${modeLabel} (TA ${norm.academic_year}) — Tahap Aktif: ${activePhaseLabel}`;

  return {
    todayIso,
    mode: norm.mode,
    period_id: norm.period_id,
    academic_year: norm.academic_year,
    cycle_status: norm.cycle_status,
    cycleStatus: resolvedCycleStatus,
    cycleActive,
    activePhaseKey,
    activePhaseIndex,
    activePhaseLabel,
    scheduleSummary,
    submissionWindowOpen,
    executionUnlocked: cycleActive && activePhaseIndex >= idxOf("contract_t1"),
    progressReportUnlocked: cycleActive && activePhaseIndex >= idxOf("progress_report"),
    monevUnlocked: cycleActive && activePhaseIndex >= idxOf("monev"),
    semhasUnlocked: cycleActive && activePhaseIndex >= idxOf("semhas"),
    finalReportUnlocked: cycleActive && activePhaseIndex >= idxOf("final_report_t2"),
    phaseDates,
  };
}

function generateBlindCode(submissionId = "") {
  const year = new Date().getFullYear() || 2026;
  const cleaned = String(submissionId || "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
  let suffix = cleaned.slice(-4);
  if (suffix.length < 4) {
    suffix = (suffix + Math.random().toString(36).slice(2, 6).toUpperCase()).slice(0, 4);
  }
  return `MIRA-BLIND-${year}-${suffix}`;
}

function normalizeCoLecturers(list = []) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      const status = String(item.approval_status || "pending").trim().toLowerCase();
      return {
        ...stripPii(item),
        key: String(item.key || item.lecturer_key || "").trim(),
        name: String(item.name || item.display_name || "").trim(),
        approval_status: ["pending", "approved", "rejected"].includes(status) ? status : "pending",
        approval_note: String(item.approval_note || "").trim(),
        approval_at: String(item.approval_at || "").trim(),
      };
    });
}

function computeBimaScoreFromReview(review = {}) {
  if (review.bima_score_700 != null && Number.isFinite(Number(review.bima_score_700))) {
    return Number(Number(review.bima_score_700).toFixed(2));
  }
  if (review.bima_score != null && Number.isFinite(Number(review.bima_score))) {
    return Number(Number(review.bima_score).toFixed(2));
  }
  if (review.weighted_score_7 != null && Number.isFinite(Number(review.weighted_score_7))) {
    return Number((Number(review.weighted_score_7) * 100).toFixed(2));
  }
  if (review.weighted_score_100 != null && Number.isFinite(Number(review.weighted_score_100))) {
    return Number(((Number(review.weighted_score_100) / 100) * 700).toFixed(2));
  }
  if (Array.isArray(review.criteria_scores) && review.criteria_scores.length > 0) {
    let sum7 = 0;
    for (const c of review.criteria_scores) {
      if (c?.weighted_score != null && Number.isFinite(Number(c.weighted_score))) {
        sum7 += Number(c.weighted_score);
      } else {
        const raw = Number(c?.raw_score || 0);
        const w = Number(c?.weight_percent || 0);
        sum7 += raw * (w / 100);
      }
    }
    return Number((sum7 * 100).toFixed(2));
  }
  return 0;
}

function computeStageReviewSummary(reviews = [], stage = "monev") {
  const target = String(stage || "proposal").trim().toLowerCase() || "proposal";
  const byReviewer = new Map();
  let idx = 0;
  for (const r of Array.isArray(reviews) ? reviews : []) {
    if (!r || typeof r !== "object") continue;
    const rStage = String(r.stage || "proposal").trim().toLowerCase() || "proposal";
    if (rStage !== target) continue;
    const rk = String(r.reviewer_key || r.reviewer?.key || r.reviewer_slot || "").trim() || `idx_${idx}`;
    byReviewer.set(rk, computeBimaScoreFromReview(r));
    idx += 1;
  }
  const scores = Array.from(byReviewer.values());
  if (scores.length === 0) return { count: 0, avg: null };
  const avg = Number((scores.reduce((acc, v) => acc + v, 0) / scores.length).toFixed(2));
  return { count: scores.length, avg };
}

export function normalizeWorkflowSubmissionRecord(raw = {}) {
  const unwrapped = raw?.proposal && typeof raw.proposal === "object" ? raw.proposal : raw || {};
  const clean = stripPii(unwrapped);
  const nowIso = new Date().toISOString();
  const domain = String(clean.domain || "research").toLowerCase() === "pkm" ? "pkm" : "research";
  const submissionId = String(
    clean.submission_id || clean.id || `MIRA-SUB-${Date.now().toString(36).toUpperCase()}`
  ).trim();

  let grantCallCode = String(clean.grant_call_code || "").trim();
  if (grantCallCode.toUpperCase().startsWith("NOVA-")) {
    grantCallCode = `MIRA-${grantCallCode.slice(5)}`;
  }
  if (!grantCallCode) {
    grantCallCode = domain === "pkm" ? "MIRA-PKM-2026-1" : "MIRA-RES-2026-1";
  }

  const blindCode = String(clean.blind_code || "").trim() || generateBlindCode(submissionId);
  const coLecturers = normalizeCoLecturers(clean.co_lecturers);
  const reviews = Array.isArray(clean.reviews) ? clean.reviews.map((r) => ({ ...r })) : [];
  const monevSum = computeStageReviewSummary(reviews, "monev");
  const semhasSum = computeStageReviewSummary(reviews, "semhas");

  const contractObj = clean.contract && typeof clean.contract === "object" ? clean.contract : {};
  const skNumber = String(clean.sk_number ?? contractObj.sk_number ?? "").trim();
  const contractNumber = String(clean.contract_number ?? contractObj.contract_number ?? "").trim();
  const skDate = String(clean.sk_date ?? contractObj.sk_date ?? "").trim();
  const stNumber = String(clean.st_number ?? contractObj.st_number ?? "").trim();
  const stDate = String(clean.st_date ?? contractObj.st_date ?? "").trim();
  const t1Status = String(clean.t1_status ?? contractObj.t1_status ?? "pending").trim();
  const t1ProofUrl = String(clean.t1_proof_url ?? contractObj.t1_proof_url ?? "").trim();
  const t1TransferDate = String(clean.t1_transfer_date ?? contractObj.t1_transfer_date ?? "").trim();
  const t2Status = String(clean.t2_status ?? contractObj.t2_status ?? "pending").trim();
  const t2ProofUrl = String(clean.t2_proof_url ?? contractObj.t2_proof_url ?? "").trim();
  const t2TransferDate = String(clean.t2_transfer_date ?? contractObj.t2_transfer_date ?? "").trim();

  const execObj = clean.execution && typeof clean.execution === "object" ? clean.execution : {};
  const logbookUrl = String(clean.logbook_url ?? execObj.logbook_url ?? "").trim();
  const progressReportUrl = String(clean.progress_report_url ?? execObj.progress_report_url ?? "").trim();
  const monevMaterialUrl = String(clean.monev_material_url ?? execObj.monev_material_url ?? "").trim();
  const semhasMaterialUrl = String(clean.semhas_material_url ?? execObj.semhas_material_url ?? "").trim();
  const finalReportUrl = String(clean.final_report_url ?? execObj.final_report_url ?? "").trim();
  const spjUrl = String(clean.spj_url ?? execObj.spj_url ?? "").trim();

  return {
    ...clean,
    submission_id: submissionId,
    blind_code: blindCode,
    domain,
    grant_call_id: Number(clean.grant_call_id || (domain === "pkm" ? 2 : 1)),
    grant_call_code: grantCallCode,
    workflow_state: String(clean.workflow_state || "submitted").trim(),
    co_lecturers: coLecturers,
    assigned_reviewers: Array.isArray(clean.assigned_reviewers) ? clean.assigned_reviewers.filter(Boolean) : [],
    assigned_reviewers_by_stage:
      clean.assigned_reviewers_by_stage && typeof clean.assigned_reviewers_by_stage === "object"
        ? clean.assigned_reviewers_by_stage
        : {},
    reviews,
    r1_score: clean.r1_score ?? null,
    r2_score: clean.r2_score ?? null,
    r3_score: clean.r3_score ?? null,
    average_score: clean.average_score ?? null,
    monev_reviews_count: monevSum.count,
    monev_avg_score: monevSum.avg,
    semhas_reviews_count: semhasSum.count,
    semhas_avg_score: semhasSum.avg,
    sk_number: skNumber,
    contract_number: contractNumber,
    sk_date: skDate,
    st_number: stNumber,
    st_date: stDate,
    t1_status: t1Status,
    t1_proof_url: t1ProofUrl,
    t1_transfer_date: t1TransferDate,
    t2_status: t2Status,
    t2_proof_url: t2ProofUrl,
    t2_transfer_date: t2TransferDate,
    contract: {
      sk_number: skNumber,
      contract_number: contractNumber,
      sk_date: skDate,
      st_number: stNumber,
      st_date: stDate,
      t1_status: t1Status,
      t1_proof_url: t1ProofUrl,
      t1_transfer_date: t1TransferDate,
      t2_status: t2Status,
      t2_proof_url: t2ProofUrl,
      t2_transfer_date: t2TransferDate,
      updated_at: String(contractObj.updated_at || ""),
    },
    logbook_url: logbookUrl,
    progress_report_url: progressReportUrl,
    monev_material_url: monevMaterialUrl,
    semhas_material_url: semhasMaterialUrl,
    final_report_url: finalReportUrl,
    spj_url: spjUrl,
    execution: {
      logbook_url: logbookUrl,
      progress_report_url: progressReportUrl,
      monev_material_url: monevMaterialUrl,
      semhas_material_url: semhasMaterialUrl,
      final_report_url: finalReportUrl,
      spj_url: spjUrl,
      updated_at: String(execObj.updated_at || ""),
    },
    stage_unlocks:
      clean.stage_unlocks && typeof clean.stage_unlocks === "object"
        ? { ...clean.stage_unlocks }
        : {},
    unlock_history: Array.isArray(clean.unlock_history) ? clean.unlock_history : [],
    linked_outputs: Array.isArray(clean.linked_outputs)
      ? clean.linked_outputs.map((o) => (o && typeof o === "object" ? { ...o } : o)).filter(Boolean)
      : [],
    returned_by_admin: Boolean(clean.returned_by_admin),
    return_reason: String(clean.return_reason || "").trim(),
    returned_to_draft_at: String(clean.returned_to_draft_at || "").trim(),
    created_at: String(clean.created_at || clean.submitted_at || nowIso),
    updated_at: String(clean.updated_at || clean.submitted_at || nowIso),
  };
}

export function isWorkflowSubmissionsServerAuthoritative(storage = globalThis.localStorage) {
  if (!storage || typeof storage.getItem !== "function") return false;
  try {
    return String(storage.getItem(WORKFLOW_SUBMISSIONS_SERVER_AUTH_KEY) || "").trim() === "1";
  } catch {
    return false;
  }
}

export function markWorkflowSubmissionsServerAuthoritative(enabled = true, storage = globalThis.localStorage) {
  if (!storage) return false;
  try {
    if (enabled) {
      if (typeof storage.setItem !== "function") return false;
      storage.setItem(WORKFLOW_SUBMISSIONS_SERVER_AUTH_KEY, "1");
    } else if (typeof storage.removeItem === "function") {
      storage.removeItem(WORKFLOW_SUBMISSIONS_SERVER_AUTH_KEY);
    }
    return true;
  } catch {
    return false;
  }
}

export function loadWorkflowSubmissions(catalog = null, storage = globalThis.localStorage) {
  const catList = Array.isArray(catalog?.workflow_submissions) ? catalog.workflow_submissions : [];
  const browserRaw = readJsonStorage(WORKFLOW_SUBMISSIONS_STORAGE_KEY, [], storage);
  const browserList = Array.isArray(browserRaw) ? browserRaw : [];
  const lastResetAt = readLastUatResetApplied(storage);
  const lastResetMs = lastResetAt ? parseIsoMs(lastResetAt) : 0;
  const serverAuthoritative = isWorkflowSubmissionsServerAuthoritative(storage);

  const merged = new Map();
  if (!serverAuthoritative) {
    for (const raw of catList) {
      if (!raw || typeof raw !== "object") continue;
      if (lastResetAt) {
        const rawTs = String(raw.updated_at || raw.submitted_at || raw.created_at || catalog?.generated_at || "").trim();
        const rawMs = rawTs ? parseIsoMs(rawTs) : 0;
        if (!lastResetMs || !rawTs || !rawMs || rawMs <= lastResetMs) {
          continue;
        }
      }
      const norm = normalizeWorkflowSubmissionRecord(raw);
      merged.set(norm.submission_id, norm);
    }
  }
  for (const raw of browserList) {
    if (!raw || typeof raw !== "object") continue;
    const norm = normalizeWorkflowSubmissionRecord(raw);
    const existing = merged.get(norm.submission_id);
    if (!existing) {
      merged.set(norm.submission_id, norm);
    } else {
      const existingMs = parseIsoMs(existing.updated_at);
      const browserMs = parseIsoMs(norm.updated_at);
      merged.set(norm.submission_id, browserMs >= existingMs ? norm : existing);
    }
  }

  return Array.from(merged.values()).sort((a, b) => parseIsoMs(b.updated_at) - parseIsoMs(a.updated_at));
}

export function saveWorkflowSubmissions(list, storage = globalThis.localStorage) {
  const cleanList = (Array.isArray(list) ? list : [])
    .filter((item) => item && typeof item === "object")
    .map((item) => normalizeWorkflowSubmissionRecord(item));
  writeJsonStorage(WORKFLOW_SUBMISSIONS_STORAGE_KEY, cleanList, storage);
  return cleanList;
}

export function upsertWorkflowSubmission(record, catalog = null, storage = globalThis.localStorage) {
  const list = loadWorkflowSubmissions(catalog, storage);
  const rawObj = record?.proposal && typeof record.proposal === "object" ? record.proposal : record || {};
  const nowIso = new Date().toISOString();
  const incomingId = String(rawObj.submission_id || rawObj.id || "").trim();
  const existingIdx = incomingId ? list.findIndex((it) => it.submission_id === incomingId) : -1;
  const existing = existingIdx >= 0 ? list[existingIdx] : {};

  const mergedCo = (() => {
    const incomingCo = Array.isArray(rawObj.co_lecturers) ? rawObj.co_lecturers : existing.co_lecturers || [];
    const prevByKey = new Map(
      (existing.co_lecturers || []).map((c) => [String(c.key || c.name || "").trim(), c])
    );
    return normalizeCoLecturers(
      incomingCo.map((c) => {
        const k = String(c?.key || c?.lecturer_key || c?.name || "").trim();
        const prev = prevByKey.get(k);
        return prev && !c.approval_status ? { ...prev, ...c } : c;
      })
    );
  })();

  const next = normalizeWorkflowSubmissionRecord({
    ...existing,
    ...stripPii(rawObj),
    submission_id: incomingId || existing.submission_id,
    blind_code: rawObj.blind_code || existing.blind_code || undefined,
    co_lecturers: mergedCo,
    created_at: existing.created_at || rawObj.created_at || nowIso,
    updated_at: nowIso,
  });

  if (existingIdx >= 0) {
    list[existingIdx] = next;
  } else {
    list.unshift(next);
  }
  saveWorkflowSubmissions(list, storage);
  return next;
}

function findSubmissionIndex(list, submissionId) {
  const target = String(submissionId || "").trim();
  if (!target) return -1;
  return list.findIndex((it) => it.submission_id === target || it.blind_code === target);
}

export function updateCoLecturerApproval(
  submissionId,
  lecturerKey,
  status,
  note = "",
  catalog = null,
  storage = globalThis.localStorage
) {
  const cleanStatus = String(status || "").trim().toLowerCase();
  if (!["approved", "rejected"].includes(cleanStatus)) {
    throw new Error(`Status persetujuan anggota harus 'approved' atau 'rejected', bukan '${status}'.`);
  }
  const list = loadWorkflowSubmissions(catalog, storage);
  const idx = findSubmissionIndex(list, submissionId);
  if (idx < 0) {
    throw new Error(`Usulan dengan ID '${submissionId}' tidak ditemukan.`);
  }
  const nowIso = new Date().toISOString();
  const sub = list[idx];
  const targetKey = String(lecturerKey || "").trim();
  let matched = false;
  const nextCo = (sub.co_lecturers || []).map((mem) => {
    const mk = String(mem.key || mem.lecturer_key || "").trim();
    if (mk && mk === targetKey) {
      matched = true;
      return {
        ...mem,
        approval_status: cleanStatus,
        approval_note: String(note || "").trim(),
        approval_at: nowIso,
      };
    }
    return mem;
  });
  if (!matched) {
    throw new Error(`Anggota dosen '${lecturerKey}' tidak terdaftar pada usulan '${submissionId}'.`);
  }

  const updated = normalizeWorkflowSubmissionRecord({
    ...sub,
    co_lecturers: nextCo,
    updated_at: nowIso,
  });
  list[idx] = updated;
  saveWorkflowSubmissions(list, storage);
  return updated;
}

export function getUnapprovedCoLecturers(sub) {
  const coList = Array.isArray(sub?.co_lecturers) ? sub.co_lecturers : [];
  return coList.filter((m) => String(m?.approval_status || "pending").trim().toLowerCase() !== "approved");
}

const PRE_REVIEW_RETURNABLE_STATES = new Set([
  "submitted",
  "desk_eval",
  "returned_for_revision",
  "desk_rejected",
  "revision_requested",
  "draft",
]);

const REVIEW_OR_LATER_PROPOSAL_STATES = new Set([
  "under_review",
  "blind_review",
  "desk_eval_passed",
  "review_completed",
  "reviewed",
  "validated",
  "validator_review",
  "revision_required",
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
  "rejected",
]);

export function canReturnProposalToDraft(sub) {
  if (!sub || typeof sub !== "object") {
    return { ok: false, reason: "Usulan tidak ditemukan." };
  }
  const wf = String(sub.workflow_state || "submitted").trim().toLowerCase();
  const reviews = Array.isArray(sub.reviews) ? sub.reviews : [];
  const hasProposalReview = reviews.some((r) => !r?.stage || String(r.stage).trim().toLowerCase() === "proposal");
  const hasValidatorDecision = Boolean(
    sub.validator_decision && (sub.validator_decision.decision_status || sub.validator_decision.action)
  );
  if (hasProposalReview || hasValidatorDecision || REVIEW_OR_LATER_PROPOSAL_STATES.has(wf) || !PRE_REVIEW_RETURNABLE_STATES.has(wf)) {
    return {
      ok: false,
      reason: `Usulan sudah masuk proses Review/seleksi lanjut (${wf || "review"}) sehingga tidak dapat dikembalikan ke draft.`,
    };
  }
  return { ok: true, reason: "" };
}

export function returnProposalToDraft(
  submissionId,
  reason = "",
  actorRole = "admin_lp2m",
  catalog = null,
  storage = globalThis.localStorage
) {
  if (String(actorRole || "").trim().toLowerCase() !== "admin_lp2m") {
    throw new Error("Hanya Admin LP2M yang berwenang mengembalikan usulan ke draft.");
  }
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) {
    throw new Error("Catatan/alasan pengembalian ke draft wajib diisi.");
  }
  const list = loadWorkflowSubmissions(catalog, storage);
  const idx = findSubmissionIndex(list, submissionId);
  if (idx < 0) {
    throw new Error(`Usulan dengan ID '${submissionId}' tidak ditemukan.`);
  }
  const sub = list[idx];
  const gate = canReturnProposalToDraft(sub);
  if (!gate.ok) {
    throw new Error(gate.reason);
  }
  const nowIso = new Date().toISOString();
  const prevHistory = Array.isArray(sub.unlock_history) ? sub.unlock_history : [];
  const updated = normalizeWorkflowSubmissionRecord({
    ...sub,
    workflow_state: "draft",
    returned_by_admin: true,
    return_reason: cleanReason,
    returned_to_draft_at: nowIso,
    revision_due_at: "",
    revision_notes: cleanReason,
    administrative_status: "returned_to_draft",
    administrative_comment: cleanReason,
    desk_eval: {
      ...(sub.desk_eval && typeof sub.desk_eval === "object" ? sub.desk_eval : {}),
      decision: "draft",
      notes: cleanReason,
      returned_at: nowIso,
    },
    unlock_history: [
      ...prevHistory,
      { target: "proposal", action: "return_to_draft", reason: cleanReason, actor_role: "admin_lp2m", at: nowIso },
    ],
    updated_at: nowIso,
  });
  list[idx] = updated;
  saveWorkflowSubmissions(list, storage);
  return updated;
}

export function canEvaluateDeskEval(sub) {
  if (!sub || typeof sub !== "object") {
    return { ok: false, reason: "Usulan tidak ditemukan." };
  }
  const wf = String(sub.workflow_state || "submitted").trim().toLowerCase();
  const reviews = Array.isArray(sub.reviews) ? sub.reviews : [];
  const hasValidatorDecision = Boolean(
    sub.validator_decision && (sub.validator_decision.decision_status || sub.validator_decision.action)
  );
  if (reviews.length > 0 || hasValidatorDecision || REVIEW_OR_LATER_PROPOSAL_STATES.has(wf) || !PRE_REVIEW_RETURNABLE_STATES.has(wf)) {
    return {
      ok: false,
      reason: `Desk Evaluation sudah selesai/terkunci karena usulan berada pada tahap '${wf || "review"}'.`,
    };
  }
  return { ok: true, reason: "" };
}

export function applyDeskEvalToSubmission(
  submissionId,
  deskEvalData = {},
  catalog = null,
  storage = globalThis.localStorage
) {
  const list = loadWorkflowSubmissions(catalog, storage);
  const idx = findSubmissionIndex(list, submissionId || deskEvalData.submission_id);
  if (idx < 0) {
    throw new Error(`Usulan dengan ID '${submissionId}' tidak ditemukan.`);
  }
  const rawDec = String(deskEvalData.decision || deskEvalData.action || "").trim().toLowerCase();
  const decMap = {
    passed: "passed",
    pass: "passed",
    lolos: "passed",
    returned_for_revision: "returned_for_revision",
    returned: "returned_for_revision",
    return: "returned_for_revision",
    draft: "draft",
    return_to_draft: "draft",
    returned_to_draft: "draft",
    rejected: "rejected",
    reject: "rejected",
    tolak: "rejected",
  };
  const decision = decMap[rawDec];
  if (!decision) {
    throw new Error(`Keputusan desk eval tidak valid: '${rawDec}'.`);
  }

  const sub = list[idx];
  const deGate = canEvaluateDeskEval(sub);
  if (!deGate.ok) {
    throw new Error(deGate.reason);
  }

  const nextState =
    decision === "draft"
      ? "draft"
      : decision === "returned_for_revision"
        ? "returned_for_revision"
        : decision === "rejected"
          ? "rejected"
          : "blind_review";

  const rawReviewers =
    deskEvalData.assigned_reviewers ||
    deskEvalData.plot_reviewers ||
    (Array.isArray(deskEvalData.plotted_reviewers)
      ? deskEvalData.plotted_reviewers.map((p) => (typeof p === "string" ? p : p?.reviewer_key)).filter(Boolean)
      : []);
  const rawList = (Array.isArray(rawReviewers) ? rawReviewers : []).map((k) => String(k || "").trim()).filter(Boolean);
  const assignedReviewers = Array.from(new Set(rawList));

  const notes = String(deskEvalData.notes || deskEvalData.revision_notes || deskEvalData.comment || "").trim();

  if (decision === "returned_for_revision" || decision === "draft") {
    const gate = canReturnProposalToDraft(sub);
    if (!gate.ok) {
      throw new Error(gate.reason);
    }
    if (!notes) {
      throw new Error("Catatan/alasan pengembalian ke draft wajib diisi.");
    }
  }

  const teamKeys = new Set(
    [sub.leader?.key, ...(sub.co_lecturers || []).map((m) => m?.key)]
      .map((k) => String(k || "").trim())
      .filter(Boolean)
  );
  const coiKey = assignedReviewers.find((k) => teamKeys.has(k));
  if (coiKey) {
    throw new Error(`Conflict of Interest (COI): dosen ${coiKey} termasuk tim pengusul dan dilarang menjadi Reviewer.`);
  }
  if (decision === "passed") {
    const unapproved = getUnapprovedCoLecturers(sub);
    if (unapproved.length > 0) {
      const totalCo = (sub.co_lecturers || []).length;
      const names = unapproved.map((m) => m.name || m.key).filter(Boolean).join(", ");
      throw new Error(
        `Persetujuan Dosen Anggota belum lengkap: ${unapproved.length} dari ${totalCo} anggota belum menyetujui (${names}). Seluruh anggota wajib menyetujui sebelum lolos Desk Evaluation.`
      );
    }
    if (rawList.length !== assignedReviewers.length) {
      throw new Error("Reviewer yang diplot harus berbeda (R1 ≠ R2 ≠ R3).");
    }
    if (assignedReviewers.length < 2) {
      throw new Error("Minimal 2 Reviewer berbeda (R1 dan R2) wajib dipilih sebelum meloloskan Desk Evaluation.");
    }
  }

  const nowIso = new Date().toISOString();
  const revisionDueAt =
    decision === "returned_for_revision"
      ? String(deskEvalData.revision_due_at || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString())
      : "";
  const checklist = deskEvalData.checklist && typeof deskEvalData.checklist === "object" ? deskEvalData.checklist : {};

  const nextByStage = {
    ...(sub.assigned_reviewers_by_stage || {}),
    ...(assignedReviewers.length > 0 ? { proposal: assignedReviewers } : {}),
  };
  const isReturnAction = decision === "returned_for_revision" || decision === "draft";
  const updated = normalizeWorkflowSubmissionRecord({
    ...sub,
    workflow_state: nextState,
    assigned_reviewers: assignedReviewers.length > 0 ? assignedReviewers : sub.assigned_reviewers,
    assigned_reviewers_by_stage: nextByStage,
    revision_due_at: revisionDueAt,
    revision_notes: isReturnAction ? notes : "",
    returned_by_admin: decision === "draft" ? true : false,
    return_reason: decision === "draft" ? notes : "",
    returned_to_draft_at: decision === "draft" ? nowIso : "",
    administrative_status: decision === "draft" ? "returned_to_draft" : decision,
    administrative_comment: notes,
    desk_eval: {
      decision,
      checklist,
      notes,
      revision_due_at: revisionDueAt,
      assigned_reviewers: assignedReviewers.length > 0 ? assignedReviewers : sub.assigned_reviewers,
      evaluated_at: nowIso,
    },
    updated_at: nowIso,
  });

  list[idx] = updated;
  saveWorkflowSubmissions(list, storage);
  return updated;
}

export function applyReviewToSubmission(
  submissionId,
  reviewRecord = {},
  catalog = null,
  storage = globalThis.localStorage
) {
  const list = loadWorkflowSubmissions(catalog, storage);
  const idx = findSubmissionIndex(list, submissionId || reviewRecord.submission_id || reviewRecord.blind_code);
  if (idx < 0) {
    throw new Error(`Usulan dengan ID '${submissionId}' tidak ditemukan.`);
  }
  const sub = list[idx];
  const nowIso = new Date().toISOString();
  const stage = String(reviewRecord.stage || "proposal").trim().toLowerCase() || "proposal";
  const reviewerKey = String(
    reviewRecord.reviewer_key || reviewRecord.reviewer?.key || reviewRecord.reviewer_slot || "reviewer_1"
  ).trim();
  const bimaScore = computeBimaScoreFromReview(reviewRecord);
  const weighted7 = Number((bimaScore / 100).toFixed(2));
  const weighted100 = Number(((bimaScore / 700) * 100).toFixed(2));

  const nextReview = {
    ...stripPii(reviewRecord),
    reviewer_key: reviewerKey,
    stage,
    bima_score: bimaScore,
    weighted_score_7: weighted7,
    weighted_score_100: weighted100,
    submitted_at: String(reviewRecord.submitted_at || nowIso),
  };

  const reviews = Array.isArray(sub.reviews) ? [...sub.reviews] : [];
  const revIdx = reviews.findIndex(
    (r) =>
      String(r.reviewer_key || r.reviewer?.key || "").trim() === reviewerKey &&
      String(r.stage || "proposal").toLowerCase() === stage
  );
  if (revIdx >= 0) {
    reviews[revIdx] = { ...reviews[revIdx], ...nextReview };
  } else {
    reviews.push(nextReview);
  }

  let r1 = sub.r1_score ?? null;
  let r2 = sub.r2_score ?? null;
  let r3 = sub.r3_score ?? null;
  let avgScore = sub.average_score ?? null;
  let nextState = sub.workflow_state || "blind_review";
  let completedReviewsCount = Number(sub.completed_reviews_count || 0);

  if (stage === "proposal") {
    const proposalByReviewer = new Map();
    for (const r of reviews) {
      if (String(r.stage || "proposal").toLowerCase() !== "proposal") continue;
      const rk = String(r.reviewer_key || r.reviewer?.key || "").trim() || `idx_${proposalByReviewer.size}`;
      proposalByReviewer.set(rk, computeBimaScoreFromReview(r));
    }
    const distinctScores = Array.from(proposalByReviewer.values());
    completedReviewsCount = distinctScores.length;
    r1 = distinctScores[0] ?? null;
    r2 = distinctScores[1] ?? null;
    r3 = distinctScores[2] ?? null;
    avgScore =
      distinctScores.length > 0
        ? Number((distinctScores.reduce((acc, v) => acc + v, 0) / distinctScores.length).toFixed(2))
        : null;
    if (distinctScores.length >= 2 && ["submitted", "desk_eval", "desk_eval_passed", "blind_review"].includes(nextState)) {
      nextState = "review_completed";
    }
  }

  const monevSum = computeStageReviewSummary(reviews, "monev");
  const semhasSum = computeStageReviewSummary(reviews, "semhas");

  const updated = normalizeWorkflowSubmissionRecord({
    ...sub,
    reviews,
    r1_score: r1,
    r2_score: r2,
    r3_score: r3,
    average_score: avgScore,
    completed_reviews_count: completedReviewsCount,
    monev_reviews_count: monevSum.count,
    monev_avg_score: monevSum.avg,
    semhas_reviews_count: semhasSum.count,
    semhas_avg_score: semhasSum.avg,
    workflow_state: nextState,
    updated_at: nowIso,
  });

  list[idx] = updated;
  saveWorkflowSubmissions(list, storage);
  return updated;
}

export function applyValidatorDecisionToSubmission(
  submissionId,
  decisionData = {},
  catalog = null,
  storage = globalThis.localStorage
) {
  const list = loadWorkflowSubmissions(catalog, storage);
  const idx = findSubmissionIndex(list, submissionId || decisionData.submission_id || decisionData.blind_code);
  if (idx < 0) {
    throw new Error(`Usulan dengan ID '${submissionId}' tidak ditemukan.`);
  }
  const sub = list[idx];
  const nowIso = new Date().toISOString();
  const rawAction = String(decisionData.decision || decisionData.action || "").trim().toLowerCase();
  const isFunded = ["funded", "award", "approved", "didanai"].includes(rawAction);
  const isRejected = ["rejected", "reject", "ditolak"].includes(rawAction);
  if (!isFunded && !isRejected) {
    throw new Error(`Keputusan validator tidak valid: '${rawAction}'.`);
  }

  const approvedBudget = isFunded
    ? Math.max(0, Math.round(Number(decisionData.approved_budget_idr ?? decisionData.approved_total_idr ?? 0)))
    : 0;
  const t1Amount = isFunded ? Math.round(approvedBudget * 0.7) : 0;
  const t2Amount = isFunded ? Math.max(0, approvedBudget - t1Amount) : 0;
  const reason = String(decisionData.reason || decisionData.decision_note || decisionData.note || "").trim();
  const contractNumber = String(decisionData.contract_number ?? sub.contract_number ?? "").trim();
  const rabAdjustments = Array.isArray(decisionData.rab_adjustments || decisionData.rab_items)
    ? decisionData.rab_adjustments || decisionData.rab_items
    : [];

  const nextState = isFunded ? "funded" : "rejected";
  const updated = normalizeWorkflowSubmissionRecord({
    ...sub,
    workflow_state: nextState,
    decision_status: isFunded ? "approved" : "rejected",
    approved_budget_idr: approvedBudget,
    t1_amount_idr: t1Amount,
    t2_amount_idr: t2Amount,
    contract_number: contractNumber,
    decision_reason: reason,
    decision_notes: reason,
    rab_adjustments: rabAdjustments,
    validator_decision: {
      action: isFunded ? "award" : "reject",
      decision_status: nextState,
      approved_budget_idr: approvedBudget,
      t1_amount_idr: t1Amount,
      t2_amount_idr: t2Amount,
      contract_number: contractNumber,
      reason,
      rab_adjustments: rabAdjustments,
      decided_at: nowIso,
    },
    updated_at: nowIso,
  });

  list[idx] = updated;
  saveWorkflowSubmissions(list, storage);
  return updated;
}

export function applyContractDisbursementToSubmission(
  submissionId,
  contractData = {},
  catalog = null,
  storage = globalThis.localStorage
) {
  const list = loadWorkflowSubmissions(catalog, storage);
  const idx = findSubmissionIndex(list, submissionId || contractData.submission_id);
  if (idx < 0) {
    throw new Error(`Usulan dengan ID '${submissionId}' tidak ditemukan.`);
  }
  const sub = list[idx];
  const nowIso = new Date().toISOString();

  const skNumber = String(contractData.sk_number ?? sub.sk_number ?? "").trim();
  const contractNumber = String(contractData.contract_number ?? sub.contract_number ?? "").trim();
  const skDate = String(contractData.sk_date ?? sub.sk_date ?? "").trim();
  const stNumber = String(contractData.st_number ?? sub.st_number ?? "").trim();
  const stDate = String(contractData.st_date ?? sub.st_date ?? "").trim();
  const t1Status = String(contractData.t1_status ?? sub.t1_status ?? "pending").trim();
  const t1ProofUrl = String(contractData.t1_proof_url ?? sub.t1_proof_url ?? "").trim();
  const t1TransferDate = String(contractData.t1_transfer_date ?? sub.t1_transfer_date ?? "").trim();
  const t2Status = String(contractData.t2_status ?? sub.t2_status ?? "pending").trim();
  const t2ProofUrl = String(contractData.t2_proof_url ?? sub.t2_proof_url ?? "").trim();
  const t2TransferDate = String(contractData.t2_transfer_date ?? sub.t2_transfer_date ?? "").trim();

  const curState = String(sub.workflow_state || "funded").toLowerCase();
  const reqWf = String(contractData.workflow_state || "").trim().toLowerCase();
  const wantsT2Disburse =
    (t2Status === "disbursed" && String(sub.t2_status || "").toLowerCase() !== "disbursed") ||
    ["disbursed_t2", "closed"].includes(reqWf);
  if (wantsT2Disburse && !["output_verified", "disbursed_t2", "closed"].includes(curState)) {
    throw new Error(
      `Termin II (30%) terkunci: Menunggu Verifikasi Luaran (Tahap 6 / output_verified). Status saat ini: '${curState}'.`
    );
  }

  let nextState = sub.workflow_state || "funded";
  if (contractData.workflow_state) {
    nextState = String(contractData.workflow_state).trim();
  } else if (t2Status === "disbursed" && ["output_verified", "disbursed_t2", "closed"].includes(curState)) {
    nextState = "closed";
  } else if (t1Status === "disbursed" && ["funded", "contracted", "contract_signed"].includes(curState)) {
    nextState = "disbursed_t1";
  } else if ((skNumber || contractNumber || stNumber) && nextState === "funded") {
    nextState = "contracted";
  }

  const updated = normalizeWorkflowSubmissionRecord({
    ...sub,
    workflow_state: nextState,
    sk_number: skNumber,
    contract_number: contractNumber,
    sk_date: skDate,
    st_number: stNumber,
    st_date: stDate,
    t1_status: t1Status,
    t1_proof_url: t1ProofUrl,
    t1_transfer_date: t1TransferDate,
    t2_status: t2Status,
    t2_proof_url: t2ProofUrl,
    t2_transfer_date: t2TransferDate,
    contract: {
      sk_number: skNumber,
      contract_number: contractNumber,
      sk_date: skDate,
      st_number: stNumber,
      st_date: stDate,
      t1_status: t1Status,
      t1_proof_url: t1ProofUrl,
      t1_transfer_date: t1TransferDate,
      t2_status: t2Status,
      t2_proof_url: t2ProofUrl,
      t2_transfer_date: t2TransferDate,
      updated_at: nowIso,
    },
    updated_at: nowIso,
  });

  list[idx] = updated;
  saveWorkflowSubmissions(list, storage);
  return updated;
}

const EXECUTION_STATE_RANK = {
  funded: 1,
  contracted: 2,
  contract_signed: 2,
  disbursed_t1: 2,
  execution: 2,
  progress_report: 3,
  monev: 4,
  semhas: 5,
  final_report: 6,
  output_verified: 7,
  disbursed_t2: 8,
  closed: 8,
};

export function applyStageReviewersToSubmission(
  submissionId,
  stage = "proposal",
  reviewerKeys = [],
  catalog = null,
  storage = globalThis.localStorage
) {
  const list = loadWorkflowSubmissions(catalog, storage);
  const idx = findSubmissionIndex(list, submissionId);
  if (idx < 0) {
    throw new Error(`Usulan dengan ID '${submissionId}' tidak ditemukan.`);
  }
  const cleanStage = String(stage || "proposal").trim().toLowerCase();
  if (!["proposal", "monev", "semhas"].includes(cleanStage)) {
    throw new Error(`Tahap review tidak valid: '${stage}'.`);
  }
  const rawClean = (Array.isArray(reviewerKeys) ? reviewerKeys : []).map((k) => String(k || "").trim()).filter(Boolean);
  const cleanKeys = Array.from(new Set(rawClean));
  const minRequired = cleanStage === "proposal" ? 2 : 1;
  if (rawClean.length !== cleanKeys.length || cleanKeys.length < minRequired) {
    if (minRequired === 1) {
      throw new Error(`Plotting Reviewer tahap '${cleanStage}' wajib memilih 1 Reviewer.`);
    }
    throw new Error(`Plotting Reviewer tahap '${cleanStage}' wajib memilih minimal 2 Reviewer berbeda (R1 ≠ R2).`);
  }
  const sub = list[idx];
  const teamKeys = new Set(
    [sub.leader?.key, ...(sub.co_lecturers || []).map((m) => m?.key)]
      .map((k) => String(k || "").trim())
      .filter(Boolean)
  );
  const coiKey = cleanKeys.find((k) => teamKeys.has(k));
  if (coiKey) {
    throw new Error(`Conflict of Interest (COI): dosen ${coiKey} termasuk tim pengusul dan dilarang menjadi Reviewer.`);
  }
  const nextByStage = {
    ...(sub.assigned_reviewers_by_stage || {}),
    [cleanStage]: cleanKeys,
  };
  const updated = normalizeWorkflowSubmissionRecord({
    ...sub,
    assigned_reviewers_by_stage: nextByStage,
    assigned_reviewers: cleanStage === "proposal" ? cleanKeys : sub.assigned_reviewers,
    updated_at: new Date().toISOString(),
  });
  list[idx] = updated;
  saveWorkflowSubmissions(list, storage);
  return updated;
}

export function loadCustomRubrics(catalog = null, storage = globalThis.localStorage) {
  const catRaw = catalog?.custom_rubrics || null;
  const localRaw = readJsonStorage(CUSTOM_RUBRICS_STORAGE_KEY, null, storage);
  if (localRaw && typeof localRaw === "object" && localRaw.stages) {
    if (!catRaw || !catRaw.stages) return localRaw;
    return parseIsoMs(localRaw.updated_at) >= parseIsoMs(catRaw.updated_at) ? localRaw : catRaw;
  }
  return catRaw && typeof catRaw === "object" ? catRaw : { schema_version: "1.0", updated_at: "", stages: {} };
}

export function saveCustomRubrics(rubricsObj, storage = globalThis.localStorage) {
  const next = {
    schema_version: "1.0",
    updated_at: new Date().toISOString(),
    stages: stripPii(rubricsObj?.stages && typeof rubricsObj.stages === "object" ? rubricsObj.stages : rubricsObj || {}),
  };
  writeJsonStorage(CUSTOM_RUBRICS_STORAGE_KEY, next, storage);
  return next;
}

export function loadReviewerDecrees(catalog = null, storage = globalThis.localStorage) {
  const fallback = {
    schema_version: "1.0",
    updated_at: "",
    reviewer_focus: {},
    processes: {
      proposal: { sk_number: "", sk_date: "", st_number: "", st_date: "", activity_date_range: "", activity_time: "08.00 WIB - Selesai", execution_mode: "Online", scheme_note: "Penilaian Proposal Hibah Internal", reviewer_keys: [] },
      monev: { sk_number: "", sk_date: "", st_number: "", st_date: "", activity_date_range: "", activity_time: "08.00 WIB - Selesai", execution_mode: "Online", scheme_note: "Monitoring dan Evaluasi (Monev) Hibah Internal", reviewer_keys: [] },
      semhas: { sk_number: "", sk_date: "", st_number: "", st_date: "", activity_date_range: "", activity_time: "08.00 WIB - Selesai", execution_mode: "Online", scheme_note: "Seminar Hasil (Semhas) Hibah Internal", reviewer_keys: [] },
    },
  };
  const catRaw = catalog?.reviewer_decrees || null;
  const localRaw = readJsonStorage(REVIEWER_DECREES_STORAGE_KEY, null, storage);
  let chosen = fallback;
  if (localRaw && typeof localRaw === "object" && localRaw.processes) {
    chosen = catRaw && catRaw.processes && parseIsoMs(catRaw.updated_at) > parseIsoMs(localRaw.updated_at) ? catRaw : localRaw;
  } else if (catRaw && typeof catRaw === "object" && catRaw.processes) {
    chosen = catRaw;
  }
  return {
    schema_version: "1.0",
    updated_at: String(chosen.updated_at || ""),
    reviewer_focus: chosen.reviewer_focus && typeof chosen.reviewer_focus === "object" ? { ...chosen.reviewer_focus } : {},
    processes: {
      proposal: { ...fallback.processes.proposal, ...(chosen.processes?.proposal || {}) },
      monev: { ...fallback.processes.monev, ...(chosen.processes?.monev || {}) },
      semhas: { ...fallback.processes.semhas, ...(chosen.processes?.semhas || {}) },
    },
  };
}

export function saveReviewerDecrees(decreesObj, storage = globalThis.localStorage) {
  const next = stripPii({
    schema_version: "1.0",
    updated_at: new Date().toISOString(),
    reviewer_focus: decreesObj?.reviewer_focus || {},
    processes: decreesObj?.processes || {},
  });
  writeJsonStorage(REVIEWER_DECREES_STORAGE_KEY, next, storage);
  return next;
}

export function canUnlockExecutionStage(sub, stageNum) {
  const st = Number(stageNum);
  if (![3, 4, 5].includes(st)) {
    return { ok: false, reason: `Tahap '${stageNum}' tidak mendukung buka kunci pelaksanaan (hanya Tahap 3, 4, atau 5).` };
  }
  if (!sub || typeof sub !== "object") {
    return { ok: false, reason: "Usulan tidak ditemukan." };
  }
  const wf = String(sub.workflow_state || "").trim().toLowerCase();
  const reviews = Array.isArray(sub.reviews) ? sub.reviews : [];
  const monevCnt = Math.max(
    Number(sub.monev_reviews_count || 0),
    reviews.filter((r) => String(r?.stage || "").trim().toLowerCase() === "monev").length
  );
  const semhasCnt = Math.max(
    Number(sub.semhas_reviews_count || 0),
    reviews.filter((r) => String(r?.stage || "").trim().toLowerCase() === "semhas").length
  );

  const hasDoc =
    st === 3
      ? Boolean(String(sub.logbook_url || sub.execution?.logbook_url || "").trim())
      : st === 4
        ? Boolean(
            String(
              sub.progress_report_url ||
                sub.monev_material_url ||
                sub.execution?.progress_report_url ||
                sub.execution?.monev_material_url ||
                ""
            ).trim()
          )
        : Boolean(
            String(
              sub.final_report_url ||
                sub.semhas_material_url ||
                sub.spj_url ||
                sub.execution?.final_report_url ||
                sub.execution?.semhas_material_url ||
                sub.execution?.spj_url ||
                ""
            ).trim()
          );

  if (!hasDoc) {
    return { ok: false, reason: `Belum ada dokumen tersimpan pada Tahap ${st}.` };
  }

  if (st === 3 || st === 4) {
    if (monevCnt > 0 || semhasCnt > 0 || ["semhas", "final_report", "output_verified", "disbursed_t2", "closed"].includes(wf)) {
      return {
        ok: false,
        reason: `Tahap ${st} tidak dapat dibuka karena penilaian Reviewer Monev sudah masuk atau proses telah berlanjut ke tahap Semhas/akhir.`,
      };
    }
    return { ok: true, reason: "" };
  }

  // st === 5
  if (semhasCnt > 0 || ["output_verified", "disbursed_t2", "closed"].includes(wf)) {
    return {
      ok: false,
      reason: "Tahap 5 tidak dapat dibuka karena penilaian Reviewer Semhas sudah masuk atau Luaran telah diverifikasi/siklus selesai.",
    };
  }
  return { ok: true, reason: "" };
}

export function unlockExecutionStage(
  submissionId,
  stageNum,
  reason = "",
  actorRole = "admin_lp2m",
  catalog = null,
  storage = globalThis.localStorage
) {
  if (String(actorRole || "").trim().toLowerCase() !== "admin_lp2m") {
    throw new Error("Hanya Admin LP2M yang berwenang membuka kunci tahap pelaksanaan.");
  }
  const st = Number(stageNum);
  const cleanReason = String(reason || "").trim();
  if (!cleanReason) {
    throw new Error("Alasan/catatan buka kunci tahap pelaksanaan wajib diisi.");
  }
  const list = loadWorkflowSubmissions(catalog, storage);
  const idx = findSubmissionIndex(list, submissionId);
  if (idx < 0) {
    throw new Error(`Usulan dengan ID '${submissionId}' tidak ditemukan.`);
  }
  const sub = list[idx];
  const gate = canUnlockExecutionStage(sub, st);
  if (!gate.ok) {
    throw new Error(gate.reason);
  }
  const nowIso = new Date().toISOString();
  const nextUnlocks = {
    ...(sub.stage_unlocks && typeof sub.stage_unlocks === "object" ? sub.stage_unlocks : {}),
    [String(st)]: {
      unlocked: true,
      reason: cleanReason,
      unlocked_by: "admin_lp2m",
      unlocked_at: nowIso,
    },
  };
  const prevHistory = Array.isArray(sub.unlock_history) ? sub.unlock_history : [];
  const updated = normalizeWorkflowSubmissionRecord({
    ...sub,
    stage_unlocks: nextUnlocks,
    unlock_history: [
      ...prevHistory,
      { stage: st, action: "unlock_execution_stage", reason: cleanReason, actor_role: "admin_lp2m", at: nowIso },
    ],
    updated_at: nowIso,
  });
  list[idx] = updated;
  saveWorkflowSubmissions(list, storage);
  return updated;
}

export function applyExecutionProgressToSubmission(
  submissionId,
  progressData = {},
  catalog = null,
  storage = globalThis.localStorage
) {
  const list = loadWorkflowSubmissions(catalog, storage);
  const idx = findSubmissionIndex(list, submissionId || progressData.submission_id);
  if (idx < 0) {
    throw new Error(`Usulan dengan ID '${submissionId}' tidak ditemukan.`);
  }
  const sub = list[idx];
  const nowIso = new Date().toISOString();
  const savedStage = Number(progressData.saved_stage || 0);

  const logbookUrl = String(progressData.logbook_url ?? sub.logbook_url ?? "").trim();
  const progressReportUrl = String(progressData.progress_report_url ?? sub.progress_report_url ?? "").trim();
  const monevMaterialUrl =
    savedStage === 4 && progressData.monev_material_url !== undefined
      ? String(progressData.monev_material_url).trim()
      : String(progressData.monev_material_url ?? sub.monev_material_url ?? "").trim();
  const semhasMaterialUrl =
    savedStage === 5 && progressData.semhas_material_url !== undefined
      ? String(progressData.semhas_material_url).trim()
      : String(progressData.semhas_material_url ?? sub.semhas_material_url ?? "").trim();
  const finalReportUrl = String(progressData.final_report_url ?? sub.final_report_url ?? "").trim();
  const spjUrl =
    savedStage === 5 && progressData.spj_url !== undefined
      ? String(progressData.spj_url).trim()
      : String(progressData.spj_url ?? sub.spj_url ?? "").trim();

  let targetState = sub.workflow_state || "funded";
  const currentRank = EXECUTION_STATE_RANK[targetState] || 0;
  let candidateState = "";
  if (progressData.workflow_state) {
    candidateState = String(progressData.workflow_state).trim();
  } else if (finalReportUrl || spjUrl) {
    candidateState = "final_report";
  } else if (semhasMaterialUrl) {
    candidateState = "semhas";
  } else if (monevMaterialUrl || progressReportUrl) {
    candidateState = "monev";
  }
  if (candidateState) {
    const candRank = EXECUTION_STATE_RANK[candidateState] || 0;
    if (progressData.workflow_state || candRank >= currentRank) {
      targetState = candidateState;
    }
  }

  const nextUnlocks = { ...(sub.stage_unlocks && typeof sub.stage_unlocks === "object" ? sub.stage_unlocks : {}) };
  const relockStages = [];
  if (savedStage === 3 || (savedStage === 0 && progressData.logbook_url && nextUnlocks["3"]?.unlocked)) relockStages.push("3");
  if (savedStage === 4 || (savedStage === 0 && progressData.progress_report_url && nextUnlocks["4"]?.unlocked)) relockStages.push("4");
  if (savedStage === 5 || (savedStage === 0 && progressData.final_report_url && nextUnlocks["5"]?.unlocked)) relockStages.push("5");
  for (const k of relockStages) {
    if (nextUnlocks[k]) {
      nextUnlocks[k] = { ...nextUnlocks[k], unlocked: false, relocked_at: nowIso };
    }
  }

  const updated = normalizeWorkflowSubmissionRecord({
    ...sub,
    workflow_state: targetState,
    logbook_url: logbookUrl,
    progress_report_url: progressReportUrl,
    monev_material_url: monevMaterialUrl,
    semhas_material_url: semhasMaterialUrl,
    final_report_url: finalReportUrl,
    spj_url: spjUrl,
    stage_unlocks: nextUnlocks,
    execution: {
      logbook_url: logbookUrl,
      progress_report_url: progressReportUrl,
      monev_material_url: monevMaterialUrl,
      semhas_material_url: semhasMaterialUrl,
      final_report_url: finalReportUrl,
      spj_url: spjUrl,
      updated_at: nowIso,
    },
    updated_at: nowIso,
  });

  list[idx] = updated;
  saveWorkflowSubmissions(list, storage);
  return updated;
}

export async function syncWorkflowToLocalServer(endpoint, payload = {}) {
  if (typeof globalThis.fetch !== "function") {
    return { synced: false, gdrive_queued: false, reason: "fetch_unavailable" };
  }
  const cleanEp = String(endpoint || "").trim();
  const url = cleanEp.startsWith("/") || cleanEp.startsWith("http") ? cleanEp : `/api/local/${cleanEp}`;
  const headers = { "Content-Type": "application/json" };
  try {
    const rawSess = globalThis.sessionStorage?.getItem("mira_astra_session_v1");
    const parsedSess = rawSess ? JSON.parse(rawSess) : null;
    if (parsedSess?.role) {
      headers["X-Mira-Role"] = String(parsedSess.role);
    }
    if (parsedSess?.key) {
      headers["X-Mira-Viewer-Key"] = String(parsedSess.key);
    }
  } catch {
    // Ignore storage read failure
  }
  if (!headers["X-Mira-Viewer-Key"] && payload?.viewer_key) {
    headers["X-Mira-Viewer-Key"] = String(payload.viewer_key);
  }
  try {
    const res = await globalThis.fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload ?? {}),
    });
    const text = await res.text();
    let parsed = {};
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = {};
    }
    if (!res.ok || parsed?.ok === false) {
      return {
        synced: false,
        gdrive_queued: false,
        status: res.status,
        error: parsed?.error || `HTTP ${res.status}`,
      };
    }
    return {
      ...parsed,
      synced: true,
      gdrive_queued: Boolean(parsed?.gdrive_queued),
    };
  } catch (err) {
    return {
      synced: false,
      gdrive_queued: false,
      reason: "offline_or_static_mode",
      error: String(err?.message || err || ""),
    };
  }
}

export function clearAllUatBrowserData(storage = globalThis.localStorage, resetAtOrOptions = "") {
  if (!storage || typeof storage.removeItem !== "function") {
    return { ok: false, cleared: false, removed_keys: [], reset_at: "" };
  }
  const explicitResetAt =
    typeof resetAtOrOptions === "string"
      ? resetAtOrOptions.trim()
      : String(resetAtOrOptions?.resetAt || "").trim();
  const keysToRemove = new Set();
  if (typeof storage.length === "number" && typeof storage.key === "function") {
    for (let i = 0; i < storage.length; i += 1) {
      const k = String(storage.key(i) || "");
      if (k.startsWith("mira_") && !UAT_RESET_PRESERVED_KEYS.has(k)) {
        keysToRemove.add(k);
      }
    }
  }
  try {
    for (const k of Object.keys(storage)) {
      if (typeof storage[k] === "function") continue;
      if (k.startsWith("mira_") && !UAT_RESET_PRESERVED_KEYS.has(k)) {
        keysToRemove.add(k);
      }
    }
  } catch {
    // Ignore non-enumerable storage proxy
  }
  if (typeof storage.getItem === "function") {
    for (const k of KNOWN_UAT_BROWSER_KEYS) {
      if (!UAT_RESET_PRESERVED_KEYS.has(k) && storage.getItem(k) !== null) {
        keysToRemove.add(k);
      }
    }
  }
  const removed = Array.from(keysToRemove).sort();
  for (const k of removed) {
    try {
      storage.removeItem(k);
    } catch {
      // Ignore individual key removal failures
    }
  }
  const effectiveResetAt = explicitResetAt || new Date().toISOString();
  recordUatResetApplied(effectiveResetAt, storage);
  return { ok: true, cleared: true, removed_keys: removed, reset_at: effectiveResetAt };
}

export function readLastUatResetApplied(storage = globalThis.localStorage) {
  if (!storage || typeof storage.getItem !== "function") return "";
  try {
    return String(storage.getItem(LAST_UAT_RESET_APPLIED_KEY) || "").trim();
  } catch {
    return "";
  }
}

export function recordUatResetApplied(resetAt, storage = globalThis.localStorage) {
  const clean = String(resetAt || "").trim();
  if (!clean || !storage || typeof storage.setItem !== "function") return false;
  try {
    storage.setItem(LAST_UAT_RESET_APPLIED_KEY, clean);
    return true;
  } catch {
    return false;
  }
}

export function isNewerUatResetTimestamp(serverResetAt, lastAppliedAt) {
  const srv = String(serverResetAt || "").trim();
  if (!srv) return false;
  const loc = String(lastAppliedAt || "").trim();
  if (!loc) return true;
  if (srv === loc) return false;
  const srvMs = Date.parse(srv);
  const locMs = Date.parse(loc);
  if (Number.isFinite(srvMs) && Number.isFinite(locMs)) {
    if (srvMs !== locMs) return srvMs > locMs;
    return srv > loc;
  }
  return srv > loc;
}

export function resetInMemoryUatState(state = null) {
  if (!state || typeof state !== "object") return;
  state.proposalDraft = null;
  state.reviewState = null;
  state.validatorState = null;
  state.lastPasswordRequest = null;
  state.dashTimeline = { state: "draft", completedReviews: 0, selectedIdxByDomain: {}, selectedIdxByKey: {}, selectedIdxByMember: {} };
  state.execTimelineIdx = null;
  state.linkerManualOpenFor = null;
  state.linkerManualDrafts = {};
  state.notifOpen = false;
  state.proposerReportState = null;
  state.selectedExecDomain = null;
  state.selectedExecKey = null;
  state.selectedRaporSubId = null;
  state.lastHydratedDigest = "";
  state.adminRoleDraft = null;
  state.admScheduleDraft = null;
  state.admScheduleFeedback = null;
  state.admBorangDraft = null;
  state.admBorangFeedback = null;
  state.admDecreesDraft = null;
  state.admStagePlotDraft = {};
  state.admRevMgrFeedback = null;
  state.admReviewerFocusSubId = null;
  state.adminDeskSubId = null;
  state.adminDeskChecklist = null;
  state.adminDeskError = null;
  state.adminProposalsHub = null;
  state.adminExecMatrix = null;
  state.adminReviewsRecap = null;
  state.adminValDisb = null;
  state.adminTokenFeedback = null;
}

function sanitizeSheetCell(val) {
  const s = String(val ?? "");
  if (s && ["=", "+", "-", "@", "\t", "\r"].includes(s[0])) {
    return `'${s}`;
  }
  return s;
}

function escapeXmlStr(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function buildExcelXmlTable({ sheetName = "Sheet1", headers = [], rows = [] } = {}) {
  const safeSheet = escapeXmlStr(
    String(sheetName || "Sheet1")
      .replace(/[\\/:?*[\]]/g, "_")
      .slice(0, 31) || "Sheet1"
  );
  const xmlCell = (val, styleId = "") => {
    const attr = styleId ? ` ss:StyleID="${styleId}"` : "";
    return `<Cell${attr}><Data ss:Type="String">${escapeXmlStr(sanitizeSheetCell(val))}</Data></Cell>`;
  };
  const headerXml = (headers || []).map((h) => xmlCell(h, "Header")).join("");
  const rowsXml = (rows || [])
    .map((row) => `<Row>${(Array.isArray(row) ? row : []).map((cell) => xmlCell(cell)).join("")}</Row>`)
    .join("");

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<?mso-application progid="Excel.Sheet"?>\n` +
    `<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ` +
    `xmlns:o="urn:schemas-microsoft-com:office:office" ` +
    `xmlns:x="urn:schemas-microsoft-com:office:excel" ` +
    `xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">` +
    `<Styles>` +
    `<Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Top" ss:WrapText="1"/></Style>` +
    `<Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1E3A8A" ss:Pattern="Solid"/></Style>` +
    `</Styles>` +
    `<Worksheet ss:Name="${safeSheet}"><Table>` +
    `<Row>${headerXml}</Row>${rowsXml}` +
    `</Table></Worksheet></Workbook>`
  );
}

export function downloadExcelXmlTable({
  filename = "mira-export.xls",
  sheetName = "Data_MIRA",
  headers = [],
  rows = [],
} = {}) {
  const xml = buildExcelXmlTable({ sheetName, headers, rows });
  const finalName = String(filename || "mira-export.xls").endsWith(".xls")
    ? String(filename || "mira-export.xls")
    : `${filename}.xls`;

  if (
    typeof globalThis.document !== "undefined" &&
    typeof globalThis.Blob !== "undefined" &&
    globalThis.URL?.createObjectURL
  ) {
    const blob = new globalThis.Blob([xml], { type: "application/vnd.ms-excel;charset=utf-8;" });
    const url = globalThis.URL.createObjectURL(blob);
    const a = globalThis.document.createElement("a");
    a.href = url;
    a.download = finalName;
    globalThis.document.body?.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => globalThis.URL.revokeObjectURL(url), 1000);
  }
  return xml;
}

export function loadOutputLinkSubmissions(catalog = null, storage = globalThis.localStorage) {
  const catList = Array.isArray(catalog?.output_link_submissions) ? catalog.output_link_submissions : [];
  const localRaw = readJsonStorage(OUTPUT_LINK_SUBMISSIONS_STORAGE_KEY, [], storage);
  const localList = Array.isArray(localRaw) ? localRaw : [];
  const merged = new Map();
  for (const item of [...catList, ...localList]) {
    if (!item || typeof item !== "object") continue;
    const lk = String(item.link_key || item.record_id || item.id || "").trim();
    if (!lk) continue;
    const normalizedItem = {
      ...item,
      link_key: lk,
      url: String(item.url || item.article_url || "").trim(),
      article_url: String(item.article_url || item.url || "").trim(),
      pub_status: String(item.pub_status || item.status || "Submitted").trim(),
      status: String(item.status || item.pub_status || "Submitted").trim(),
    };
    const prev = merged.get(lk);
    if (!prev) {
      merged.set(lk, normalizedItem);
    } else {
      const prevVerified = String(prev.verification_status || "").toLowerCase() === "verified";
      const curVerified = String(normalizedItem.verification_status || "").toLowerCase() === "verified";
      const prevMs = parseIsoMs(prev.updated_at || prev.verified_at || prev.created_at);
      const curMs = parseIsoMs(normalizedItem.updated_at || normalizedItem.verified_at || normalizedItem.created_at);
      if (curVerified && !prevVerified) merged.set(lk, { ...prev, ...normalizedItem });
      else if (!curVerified && prevVerified) merged.set(lk, { ...normalizedItem, ...prev });
      else merged.set(lk, curMs >= prevMs ? { ...prev, ...normalizedItem } : prev);
    }
  }
  return Array.from(merged.values()).sort(
    (a, b) => parseIsoMs(b.updated_at || b.created_at) - parseIsoMs(a.updated_at || a.created_at)
  );
}

export function loadCycleArchives(catalog = null, storage = globalThis.localStorage) {
  const catList = Array.isArray(catalog?.cycle_archives) ? catalog.cycle_archives : [];
  const localRaw = readJsonStorage(CYCLE_ARCHIVES_STORAGE_KEY, [], storage);
  const localList = Array.isArray(localRaw) ? localRaw : [];
  const byId = new Map();
  for (const b of [...catList, ...localList]) {
    if (!b || typeof b !== "object") continue;
    const bid = String(b.archive_id || `${b.period_id || ""}:${b.archived_at || ""}`).trim();
    if (!bid) continue;
    byId.set(bid, b);
  }
  return Array.from(byId.values()).sort(
    (a, b) => parseIsoMs(b.archived_at) - parseIsoMs(a.archived_at)
  );
}

export function saveCycleArchives(list, storage = globalThis.localStorage) {
  const clean = (Array.isArray(list) ? list : [])
    .filter((b) => b && typeof b === "object")
    .map((b) => stripPii(b));
  writeJsonStorage(CYCLE_ARCHIVES_STORAGE_KEY, clean, storage);
  return clean;
}

const _TITLE_PREFIX_WORDS = new Set([
  "prof", "dr", "ir", "drs", "dra", "hj", "h", "phd", "se", "st", "skom", "ssn", "sds",
  "spd", "sh", "ssos", "spsi", "ssi", "sak", "sikom", "sm", "sstat", "sip", "sap",
  "mm", "mkom", "mt", "mak", "msa", "msn", "mds", "mpd", "msi", "mh", "msc", "mba",
  "ma", "mpsi", "map", "mikom", "ak", "ca", "cpa", "cra", "cpma", "bkp", "apt",
  "ss", "mhkes", "skm", "mkes", "drg", "sp", "eng", "meng", "beng", "bsc", "bba",
  "msak", "ms", "mtrkom", "makt", "mhum", "msos", "mp", "si", "kom",
]);

export function normalizePersonNameClient(raw = "") {
  const s = String(raw || "").replace(/\.\./g, ".").trim();
  if (!s) return "";
  const tokens = s.split(/[\s,;/()]+/);
  const kept = [];
  for (const tok of tokens) {
    const cleanTok = tok.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    if (!cleanTok) continue;
    if (tok.toLowerCase().replace(/\.+$/, "") === "h" && tok.includes(".")) continue;
    if (_TITLE_PREFIX_WORDS.has(cleanTok)) continue;
    if (tok.includes(".") && cleanTok.length <= 5 && (cleanTok.startsWith("s") || cleanTok.startsWith("m"))) continue;
    kept.push(cleanTok);
  }
  return kept.join("");
}

// Memory-only cache of lecturer identities fetched from authenticated local server endpoint.
// NEVER persisted to localStorage or written to repository files.
let _lecturerIdentitiesCache = {
  loaded: false,
  scope: "",
  byKey: {},
  byName: {},
  ketuaLp2m: null,
};

export function clearLecturerIdentitiesCache() {
  _lecturerIdentitiesCache = {
    loaded: false,
    scope: "",
    byKey: {},
    byName: {},
    ketuaLp2m: null,
  };
}

export function getLecturerIdentitiesCache() {
  return _lecturerIdentitiesCache;
}

export function setLecturerIdentitiesCache(payload = {}) {
  const byKey = {};
  const byName = {};
  const srcId = payload?.identities && typeof payload.identities === "object" ? payload.identities : {};
  for (const [k, rec] of Object.entries(srcId)) {
    if (!rec || typeof rec !== "object") continue;
    byKey[k] = rec;
    if (rec.key) byKey[String(rec.key)] = rec;
    if (rec.slug) byKey[String(rec.slug)] = rec;
    for (const nm of [rec.name, rec.display_name]) {
      if (nm) {
        byName[String(nm).toLowerCase()] = rec;
        const nn = normalizePersonNameClient(nm);
        if (nn) byName[nn] = rec;
      }
    }
  }
  const srcByName = payload?.by_name && typeof payload.by_name === "object" ? payload.by_name : {};
  for (const [nk, rec] of Object.entries(srcByName)) {
    if (rec && typeof rec === "object" && !byName[nk]) {
      byName[nk] = rec;
    }
  }
  _lecturerIdentitiesCache = {
    loaded: true,
    scope: String(payload?.scope || ""),
    byKey,
    byName,
    ketuaLp2m: payload?.ketua_lp2m && typeof payload.ketua_lp2m === "object" ? payload.ketua_lp2m : null,
  };
  return _lecturerIdentitiesCache;
}

export async function fetchLecturerIdentitiesFromLocalServer({ role = "", viewerKey = "", userHash = "" } = {}) {
  if (typeof globalThis.fetch !== "function") return null;
  const cleanRole = String(role || "").trim().toLowerCase();
  if (!cleanRole || (cleanRole !== "admin_lp2m" && cleanRole !== "lecturer")) return null;
  const params = new URLSearchParams();
  params.set("role", cleanRole);
  if (viewerKey) params.set("viewer_key", String(viewerKey));
  if (userHash) params.set("user_hash", String(userHash));
  try {
    const resp = await globalThis.fetch(`/api/local/lecturer-identities?${params.toString()}`, {
      cache: "no-store",
      headers: {
        "X-Mira-Role": cleanRole,
        ...(viewerKey ? { "X-Mira-Viewer-Key": String(viewerKey) } : {}),
        ...(userHash ? { "X-Mira-User-Hash": String(userHash) } : {}),
      },
    });
    if (!resp.ok) return null;
    const data = await resp.json().catch(() => null);
    if (!data || data.ok === false) return null;
    return setLecturerIdentitiesCache(data);
  } catch {
    return null;
  }
}

export function lookupLecturerIdentity(keyOrName) {
  if (!keyOrName) return null;
  const raw = typeof keyOrName === "object"
    ? String(keyOrName.key || keyOrName.lecturer_key || keyOrName.slug || keyOrName.name || keyOrName.display_name || "").trim()
    : String(keyOrName).trim();
  if (!raw) return null;
  if (_lecturerIdentitiesCache.byKey[raw]) return _lecturerIdentitiesCache.byKey[raw];
  const low = raw.toLowerCase();
  if (_lecturerIdentitiesCache.byName[low]) return _lecturerIdentitiesCache.byName[low];
  const nn = normalizePersonNameClient(raw);
  if (nn && _lecturerIdentitiesCache.byName[nn]) return _lecturerIdentitiesCache.byName[nn];
  if (typeof keyOrName === "object" && keyOrName.name) {
    const nm = String(keyOrName.name).trim();
    if (_lecturerIdentitiesCache.byName[nm.toLowerCase()]) return _lecturerIdentitiesCache.byName[nm.toLowerCase()];
    const nn2 = normalizePersonNameClient(nm);
    if (nn2 && _lecturerIdentitiesCache.byName[nn2]) return _lecturerIdentitiesCache.byName[nn2];
  }
  return null;
}

export function resolvePersonNidnOrNuptk(personObj, fallback = "") {
  if (personObj && typeof personObj === "object") {
    const direct = String(personObj.nidn || personObj.nuptk || "").trim();
    if (direct) return direct;
  }
  const hit = lookupLecturerIdentity(personObj);
  if (hit) {
    const val = String(hit.nidn || hit.nuptk || "").trim();
    if (val) return val;
  }
  return String(fallback || "").trim();
}

export function resolveKetuaLp2mNidn(overrideNidn = "") {
  const ov = String(overrideNidn || "").trim();
  if (ov) return ov;
  const kObj = _lecturerIdentitiesCache.ketuaLp2m || lookupLecturerIdentity("Philip Faster Eka Adipraja");
  const fromCache = String(kObj?.nidn || kObj?.nuptk || "").trim();
  return fromCache || "....................";
}

export function saveOutputLinkSubmissions(list, storage = globalThis.localStorage) {
  const clean = (Array.isArray(list) ? list : [])
    .filter((item) => item && typeof item === "object" && String(item.link_key || "").trim())
    .map((item) => stripPii(item));
  writeJsonStorage(OUTPUT_LINK_SUBMISSIONS_STORAGE_KEY, clean, storage);
  return clean;
}

export function upsertOutputLinkSubmission(record, catalog = null, storage = globalThis.localStorage) {
  if (!record || typeof record !== "object") return [];
  const lk = String(record.link_key || "").trim();
  if (!lk) return loadOutputLinkSubmissions(catalog, storage);
  const list = loadOutputLinkSubmissions(catalog, storage);
  const idx = list.findIndex((x) => String(x.link_key || "").trim() === lk);
  const nowIso = new Date().toISOString();
  const nextRec = stripPii({
    ...(idx >= 0 ? list[idx] : {}),
    ...record,
    link_key: lk,
    verification_status: String(record.verification_status || list[idx]?.verification_status || "pending_verification"),
    updated_at: String(record.updated_at || nowIso),
  });
  if (idx >= 0) list[idx] = nextRec;
  else list.unshift(nextRec);
  return saveOutputLinkSubmissions(list, storage);
}

export function markOutputLinksVerifiedInStore(
  { submissionId = "", linkKey = "", domain = "", projectId = "", verifiedBy = "admin_lp2m" } = {},
  catalog = null,
  storage = globalThis.localStorage
) {
  const nowIso = new Date().toISOString();
  const subIdClean = String(submissionId || "").trim();
  const linkKeyClean = String(linkKey || "").trim();
  const domClean = String(domain || "").trim().toLowerCase();
  const pidClean = String(projectId || "").trim();

  const matchesTarget = (rec) => {
    if (!rec || typeof rec !== "object") return false;
    if (linkKeyClean && String(rec.link_key || "").trim() === linkKeyClean) return true;
    if (subIdClean && String(rec.submission_id || "").trim() === subIdClean) return true;
    if (domClean && pidClean && String(rec.domain || "").toLowerCase() === domClean && String(rec.project_id || "").trim() === pidClean) {
      return true;
    }
    return false;
  };

  const links = loadOutputLinkSubmissions(catalog, storage);
  let linksChanged = false;
  const nextLinks = links.map((rec) => {
    if (!matchesTarget(rec)) return rec;
    linksChanged = true;
    return {
      ...rec,
      verification_status: "verified",
      verified_at: nowIso,
      verified_by: verifiedBy,
      updated_at: nowIso,
    };
  });
  if (linksChanged) saveOutputLinkSubmissions(nextLinks, storage);

  if (subIdClean) {
    const subs = loadWorkflowSubmissions(catalog, storage);
    const sIdx = subs.findIndex((s) => String(s.submission_id || "").trim() === subIdClean);
    if (sIdx >= 0) {
      const sub = subs[sIdx];
      const nextLinked = (Array.isArray(sub.linked_outputs) ? sub.linked_outputs : []).map((lo) =>
        !linkKeyClean || String(lo.link_key || "").trim() === linkKeyClean
          ? { ...lo, verification_status: "verified", verified_at: nowIso, verified_by: verifiedBy }
          : lo
      );
      const curWf = String(sub.workflow_state || "").toLowerCase();
      const nextWf = ["disbursed_t2", "closed"].includes(curWf) ? curWf : "output_verified";
      subs[sIdx] = normalizeWorkflowSubmissionRecord({
        ...sub,
        workflow_state: nextWf,
        linked_outputs: nextLinked,
        updated_at: nowIso,
      });
      saveWorkflowSubmissions(subs, storage);
    }
  }
  return nextLinks;
}

export function parseScheduleTargetYear(scheduleOrCatalog = null) {
  const sched =
    scheduleOrCatalog && typeof scheduleOrCatalog === "object" && scheduleOrCatalog.phases
      ? scheduleOrCatalog
      : loadCycleSchedule(scheduleOrCatalog);
  const ay = String(sched?.academic_year || "").trim();
  const m = /(20\d{2})/.exec(ay);
  if (m) return Number(m[1]);
  const ps = String(sched?.period_start || "").trim();
  const m2 = /(20\d{2})/.exec(ps);
  if (m2) return Number(m2[1]);
  return new Date().getFullYear() || 2026;
}

const VERIFIED_OUTPUT_WORKFLOW_STATES = new Set(["output_verified", "disbursed_t2", "closed"]);

function matchLecturerIdentity(personObj, lecturer) {
  if (!personObj || !lecturer?.profile) return false;
  const myKey = String(lecturer.profile.key || "").trim();
  const pk = String(personObj.key || personObj.lecturer_key || "").trim();
  if (myKey && pk) return pk === myKey;
  const mySinta = String(lecturer.profile.sinta_id || "").trim();
  const ps = String(personObj.sinta_id || "").trim();
  return Boolean(mySinta && ps && mySinta === ps);
}

function normalizeOutputTitleForMatch(raw = "") {
  return String(raw || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function collectMatchingLinksForProject(proj, { isWorkflow = false, customLinks = [], outputLinkRecords = [] } = {}) {
  const subId = String(proj?.submission_id || (isWorkflow ? proj?.id : "") || "").trim();
  const dom = String(proj?.domain || "research").toLowerCase();
  const pidStr = String(proj?.id ?? "").trim();
  const projNormTitle = normalizeOutputTitleForMatch(proj?.title || "");
  const byKey = new Map();

  const ingest = (item, forceMatch = false) => {
    if (!item || typeof item !== "object") return;
    if (String(item.verification_status || "").toLowerCase() === "rejected") return;
    const itemSubId = String(item.submission_id || "").trim();
    const itemDom = String(item.domain || "research").toLowerCase();
    const itemPid = String(item.project_id ?? "").trim();
    const itemNormTitle = normalizeOutputTitleForMatch(item.project_title || "");
    const titleMatches = Boolean(projNormTitle && itemNormTitle && projNormTitle === itemNormTitle);
    const matches = forceMatch
      ? true
      : isWorkflow
        ? Boolean(
            (subId && (itemSubId === subId || itemPid === subId)) ||
            (pidStr && itemPid === pidStr && itemDom === dom) ||
            titleMatches
          )
        : Boolean(
            (dom === itemDom && pidStr && itemPid === pidStr && (!itemSubId || itemSubId === subId)) ||
            titleMatches
          );
    if (!matches) return;
    const lk = String(item.link_key || item.record_id || item.id || `${itemDom}:${itemPid}:${item.output_key || item.title || byKey.size}`).trim();
    const normalizedItem = {
      ...item,
      link_key: lk,
      url: String(item.url || item.article_url || "").trim(),
      article_url: String(item.article_url || item.url || "").trim(),
      pub_status: String(item.pub_status || item.status || "Submitted").trim(),
      status: String(item.status || item.pub_status || "Submitted").trim(),
    };
    const prev = byKey.get(lk);
    if (!prev) {
      byKey.set(lk, normalizedItem);
    } else {
      const prevVer = String(prev.verification_status || "").toLowerCase() === "verified";
      const curVer = String(normalizedItem.verification_status || "").toLowerCase() === "verified";
      byKey.set(lk, curVer && !prevVer ? { ...prev, ...normalizedItem } : prev);
    }
  };

  if (isWorkflow && Array.isArray(proj?.linked_outputs)) {
    for (const lo of proj.linked_outputs) ingest(lo, true);
  }
  for (const r of Array.isArray(outputLinkRecords) ? outputLinkRecords : []) ingest(r);
  for (const cl of Array.isArray(customLinks) ? customLinks : []) ingest(cl);
  return Array.from(byKey.values());
}

export function resolveProjectOutputStatus(proj, opts = {}) {
  const isWorkflow = Boolean(opts.isWorkflow ?? proj?._isWorkflow);
  const wf = String(proj?.workflow_state || "").trim().toLowerCase();
  const dbPubCount = (proj?.linked_publications || []).length + Number(proj?.linked_iprs_count || 0);
  const matchedLinks = collectMatchingLinksForProject(proj, { ...opts, isWorkflow });
  const verifiedLinks = matchedLinks.filter(
    (l) => String(l.verification_status || "").toLowerCase() === "verified"
  );
  const pendingLinks = matchedLinks.filter(
    (l) => String(l.verification_status || "pending_verification").toLowerCase() !== "verified"
  );

  if (VERIFIED_OUTPUT_WORKFLOW_STATES.has(wf) || dbPubCount > 0 || verifiedLinks.length > 0) {
    return {
      status: "verified",
      count: Math.max(dbPubCount + verifiedLinks.length, VERIFIED_OUTPUT_WORKFLOW_STATES.has(wf) ? 1 : 0),
      verifiedCount: verifiedLinks.length,
      pendingCount: pendingLinks.length,
      links: matchedLinks,
    };
  }
  if (pendingLinks.length > 0) {
    return {
      status: "pending_verification",
      count: pendingLinks.length,
      verifiedCount: 0,
      pendingCount: pendingLinks.length,
      links: matchedLinks,
    };
  }
  return {
    status: "unlinked",
    count: 0,
    verifiedCount: 0,
    pendingCount: 0,
    links: [],
  };
}

export function evaluateLeaderOutputArrears(
  lecturer,
  catalog = null,
  allSubs = null,
  targetYear = null,
  effectiveYear = null,
  customLinks = null,
  outputLinkRecords = null
) {
  const schedule = loadCycleSchedule(catalog);
  const resolvedTargetYear =
    targetYear != null && Number.isFinite(Number(targetYear))
      ? Number(targetYear)
      : parseScheduleTargetYear(schedule);
  const resolvedEffectiveYear =
    effectiveYear != null && Number.isFinite(Number(effectiveYear))
      ? Math.max(0, Math.trunc(Number(effectiveYear)))
      : Number(schedule.output_block_effective_year ?? 2026);

  if (!lecturer?.profile) {
    return {
      targetYear: resolvedTargetYear,
      effectiveYear: resolvedEffectiveYear,
      allUnlinkedProjects: [],
      blockingProjects: [],
      isBlockedAsLeader: false,
    };
  }

  const subsList = Array.isArray(allSubs) ? allSubs : loadWorkflowSubmissions(catalog);
  const userHash = String(lecturer.profile.user_hash || "").trim();
  const resolvedCustomLinks = Array.isArray(customLinks)
    ? customLinks
    : userHash
      ? readJsonStorage(`mira_output_links_v1:${userHash}`, [])
      : [];
  const resolvedOutputRecords = Array.isArray(outputLinkRecords)
    ? outputLinkRecords
    : loadOutputLinkSubmissions(catalog);

  const allUnlinkedProjects = [];
  const seenSourceIds = new Set();

  const cycleArchives = loadCycleArchives(catalog);
  const archivedSubs = cycleArchives.flatMap((b) => (Array.isArray(b?.submissions) ? b.submissions : []));

  for (const s of [...subsList, ...archivedSubs]) {
    if (!s || typeof s !== "object") continue;
    const wf = String(s.workflow_state || "").trim().toLowerCase();
    if (!EXECUTION_ACTIVE_STATES.has(wf)) continue;
    if (!matchLecturerIdentity(s.leader, lecturer)) continue;
    const sid = String(s.submission_id || "").trim();
    if (sid && seenSourceIds.has(`MIRA-PROP-${sid}`)) continue;
    if (sid) seenSourceIds.add(`MIRA-PROP-${sid}`);

    const outInfo = resolveProjectOutputStatus(s, {
      isWorkflow: true,
      customLinks: resolvedCustomLinks,
      outputLinkRecords: resolvedOutputRecords,
    });
    if (outInfo.status !== "verified") {
      const year = Number(s.implementation_year || s.proposal_year || 0);
      allUnlinkedProjects.push({
        source: "workflow",
        submission_id: sid,
        domain: String(s.domain || "research").toLowerCase() === "pkm" ? "pkm" : "research",
        id: sid,
        source_id: s.blind_code || sid,
        title: s.title || "(Tanpa Judul)",
        year,
        scheme_name: s.scheme_name || s.grant_call_code || "-",
        output_status: outInfo.status,
      });
    }
  }

  const histProjects = [
    ...(Array.isArray(lecturer.researches) ? lecturer.researches : []),
    ...(Array.isArray(lecturer.pkms) ? lecturer.pkms : []),
  ];
  for (const p of histProjects) {
    if (!p || typeof p !== "object") continue;
    if (String(p.my_role || "").toLowerCase() !== "leader") continue;
    const wf = String(p.workflow_state || "").trim().toLowerCase();
    const decSt = String(p.decision_status || "").trim().toLowerCase();
    if (wf === "rejected" || decSt === "rejected") continue;
    const srcId = String(p.source_id || "").trim();
    if (srcId && seenSourceIds.has(srcId)) continue;

    const outInfo = resolveProjectOutputStatus(p, {
      isWorkflow: false,
      customLinks: resolvedCustomLinks,
      outputLinkRecords: resolvedOutputRecords,
    });
    if (outInfo.status !== "verified") {
      const year = Number(p.implementation_year || p.proposal_year || 0);
      allUnlinkedProjects.push({
        source: "historical",
        submission_id: "",
        domain: String(p.domain || "research").toLowerCase() === "pkm" ? "pkm" : "research",
        id: p.id,
        source_id: srcId,
        title: p.title || "(Tanpa Judul)",
        year,
        scheme_name: p.scheme_name || "-",
        output_status: outInfo.status,
      });
    }
  }

  allUnlinkedProjects.sort((a, b) => Number(b.year || 0) - Number(a.year || 0));
  const blockingProjects =
    resolvedEffectiveYear > 0
      ? allUnlinkedProjects.filter(
          (p) => Number(p.year || 0) >= resolvedEffectiveYear && Number(p.year || 0) < resolvedTargetYear
        )
      : [];

  return {
    targetYear: resolvedTargetYear,
    effectiveYear: resolvedEffectiveYear,
    allUnlinkedProjects,
    blockingProjects,
    isBlockedAsLeader: blockingProjects.length > 0,
  };
}

