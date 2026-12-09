/**
 * MIRA Web External Grants Module (#/hibah-eksternal).
 * Accommodates the 5-step BIMA workflow (Monitoring Usulan, PDF Proposal, Review DPPM Ditolak,
 * Pelaksanaan 5-Dokumen, Monev Mandiri) plus Non-BIMA self-reporting (BRIN, Kedaireka, Pemda,
 * Industri, Luar Negeri).
 * Pure ESM, 0 CDN, WCAG 2.1 AA, 0 technical jargon in UI copy.
 */

import { escHtml, formatIdr, safeHref, svgIcon } from "./proposal-wizard.js";
import { downloadExcelXmlTable } from "./workflow-store.js";

export const EXTERNAL_GRANTS_STORAGE_PREFIX = "mira_external_grants_v1:";
export const EXTERNAL_ADMIN_OVERLAY_KEY = "mira_external_grants_admin_overlay_v1";

export const EXTERNAL_SOURCE_LABELS = {
  bima: "BIMA (Kemdiktisaintek)",
  brin: "BRIN (RIIM / Eksternal)",
  kedaireka: "Kedaireka / Matching Fund",
  pemda: "Pemerintah Daerah (Pemda)",
  industri: "Industri / Swasta",
  luar_negeri: "Hibah Luar Negeri / Internasional",
  lainnya: "Hibah Eksternal Lainnya",
};

export const EXTERNAL_STATUS_LABELS = {
  submitted: "Dalam Seleksi",
  funded: "Disetujui / Didanai",
  ongoing: "Sedang Berjalan",
  completed: "Selesai",
  rejected: "Ditolak",
};

export const EXTERNAL_VERIFICATION_LABELS = {
  pending: "Menunggu Verifikasi LP2M",
  verified: "Terverifikasi LP2M",
  needs_update: "Perlu Pembaruan Berkas",
};

export const GDRIVE_EXTERNAL_ARCHIVE_URL =
  "https://drive.google.com/drive/folders/13z7docFmOj_ZXtPjY4JEKKGdIeOVeFjw";

export function validateHttpsDocUrl(rawUrl) {
  const clean = String(rawUrl ?? "").trim();
  if (!clean) return { ok: true, url: "" };
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== "https:") {
      return { ok: false, error: "Demi keamanan, tautan dokumen wajib menggunakan awalan https://." };
    }
    return { ok: true, url: parsed.href };
  } catch {
    return { ok: false, error: "Format tautan dokumen tidak valid." };
  }
}

export function computeExternalCompletion(rec = {}) {
  const items = [
    { key: "proposal_pdf_url", label: "PDF Proposal Disetujui", value: String(rec.proposal_pdf_url || "").trim() },
    { key: "reviewer_notes_execution", label: "Catatan Reviewer Pelaksanaan", value: String(rec.reviewer_notes_execution || "").trim() },
    { key: "progress_report_pdf_url", label: "PDF Laporan Kemajuan", value: String(rec.progress_report_pdf_url || "").trim() },
    { key: "monev_pdf_url", label: "PDF Monev Mandiri", value: String(rec.monev_pdf_url || "").trim() },
    { key: "final_report_pdf_url", label: "PDF Laporan Akhir", value: String(rec.final_report_pdf_url || "").trim() },
  ].map((it) => ({ ...it, filled: it.value.length > 0 }));

  const score = items.filter((it) => it.filled).length;
  return {
    score,
    total: 5,
    percent: Math.round((score / 5) * 100),
    checklist: items,
  };
}

export function normalizeExternalRecord(raw = {}) {
  const src = String(raw.source_type || "bima").toLowerCase();
  const dom = String(raw.domain || "research").toLowerCase() === "pkm" ? "pkm" : "research";
  const st = String(raw.funding_status || "submitted").toLowerCase();
  const ver = String(raw.verification_status || "pending").toLowerCase();
  const base = {
    id: raw.id ?? null,
    external_key: String(raw.external_key || raw.id || `ext_${src}_${Date.now().toString(36)}`),
    source_type: EXTERNAL_SOURCE_LABELS[src] ? src : "lainnya",
    domain: dom,
    fiscal_year: Number(raw.fiscal_year || new Date().getFullYear()),
    scheme_name: String(raw.scheme_name || "").trim(),
    title: String(raw.title || "").trim(),
    leader_key: String(raw.leader_key || "").trim(),
    leader_name: String(raw.leader_name || raw.leader_name_snapshot || "").trim(),
    members: Array.isArray(raw.members) ? raw.members : [],
    funding_status: EXTERNAL_STATUS_LABELS[st] ? st : "submitted",
    proposed_amount: Number(raw.proposed_amount || 0),
    approved_amount: Number(raw.approved_amount || 0),
    contract_number: String(raw.contract_number || "").trim(),
    reviewer_notes_dppm: String(raw.reviewer_notes_dppm || "").trim(),
    reviewer_notes_execution: String(raw.reviewer_notes_execution || "").trim(),
    proposal_pdf_url: String(raw.proposal_pdf_url || "").trim(),
    progress_report_pdf_url: String(raw.progress_report_pdf_url || "").trim(),
    monev_pdf_url: String(raw.monev_pdf_url || "").trim(),
    final_report_pdf_url: String(raw.final_report_pdf_url || "").trim(),
    decree_or_contract_pdf_url: String(raw.decree_or_contract_pdf_url || "").trim(),
    verification_status: EXTERNAL_VERIFICATION_LABELS[ver] ? ver : "pending",
    verified_at: String(raw.verified_at || "").trim(),
  };
  const comp = computeExternalCompletion(base);
  return {
    ...base,
    completion_score: comp.score,
    completion_total: comp.total,
  };
}

export function loadSavedExternalGrants(userHash, storage = globalThis.localStorage) {
  if (!userHash || !storage) return [];
  try {
    const raw = storage.getItem(`${EXTERNAL_GRANTS_STORAGE_PREFIX}${userHash}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(normalizeExternalRecord) : [];
  } catch {
    return [];
  }
}

export function saveLecturerExternalGrants(userHash, items, storage = globalThis.localStorage) {
  if (!userHash || !storage) return;
  try {
    storage.setItem(`${EXTERNAL_GRANTS_STORAGE_PREFIX}${userHash}`, JSON.stringify(items || []));
  } catch {
    // ignore quota errors
  }
}

export function loadAdminExternalOverlay(storage = globalThis.localStorage) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(EXTERNAL_ADMIN_OVERLAY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(normalizeExternalRecord) : [];
  } catch {
    return [];
  }
}

export function saveAdminExternalOverlay(items, storage = globalThis.localStorage) {
  if (!storage) return;
  try {
    storage.setItem(EXTERNAL_ADMIN_OVERLAY_KEY, JSON.stringify(items || []));
  } catch {
    // ignore
  }
}

export function getMergedExternalGrantsForLecturer(
  catalog,
  lecturer,
  userHash,
  storage = globalThis.localStorage,
  options = {}
) {
  const showAllCampus = Boolean(options?.isAdmin);
  const lecKey = String(lecturer?.profile?.key || "").trim();
  const fromLecturer = Array.isArray(lecturer?.external_grants) ? lecturer.external_grants : [];
  const fromCatalog = Array.isArray(catalog?.external_grants)
    ? showAllCampus
      ? catalog.external_grants
      : catalog.external_grants.filter((g) => String(g.leader_key || "") === lecKey)
    : [];
  const fromOverlay = showAllCampus
    ? loadAdminExternalOverlay(storage)
    : loadAdminExternalOverlay(storage).filter(
        (g) => !lecKey || String(g.leader_key || "") === lecKey || String(g.leader_name || "").toLowerCase() === String(lecturer?.profile?.display_name || "").toLowerCase()
      );
  const fromUser = loadSavedExternalGrants(userHash, storage);

  const byKey = new Map();
  for (const item of [...fromCatalog, ...fromLecturer, ...fromOverlay, ...fromUser]) {
    const norm = normalizeExternalRecord(item);
    const existing = byKey.get(norm.external_key);
    if (!existing) {
      byKey.set(norm.external_key, norm);
    } else {
      byKey.set(norm.external_key, {
        ...existing,
        ...norm,
        reviewer_notes_dppm: norm.reviewer_notes_dppm || existing.reviewer_notes_dppm,
        reviewer_notes_execution: norm.reviewer_notes_execution || existing.reviewer_notes_execution,
        proposal_pdf_url: norm.proposal_pdf_url || existing.proposal_pdf_url,
        progress_report_pdf_url: norm.progress_report_pdf_url || existing.progress_report_pdf_url,
        monev_pdf_url: norm.monev_pdf_url || existing.monev_pdf_url,
        final_report_pdf_url: norm.final_report_pdf_url || existing.final_report_pdf_url,
        decree_or_contract_pdf_url: norm.decree_or_contract_pdf_url || existing.decree_or_contract_pdf_url,
      });
    }
  }
  return Array.from(byKey.values()).sort((a, b) => Number(b.fiscal_year || 0) - Number(a.fiscal_year || 0));
}

export function buildExternalGrantReportPayload({ mode = "non_bima_report", record, lecturer }) {
  const norm = normalizeExternalRecord(record);
  const p = lecturer?.profile || {};
  return {
    schema_version: "1.0",
    kind: "mira_external_grant_report",
    mode: mode === "documents_update" ? "documents_update" : "non_bima_report",
    exported_at: new Date().toISOString(),
    lecturer: {
      key: String(p.key || ""),
      name: String(p.display_name || p.name || norm.leader_name || ""),
      sinta_id: String(p.sinta_id || ""),
    },
    record: {
      id: norm.id,
      external_key: norm.external_key,
      source_type: norm.source_type,
      domain: norm.domain,
      fiscal_year: norm.fiscal_year,
      scheme_name: norm.scheme_name,
      title: norm.title,
      leader_name: norm.leader_name || String(p.display_name || p.name || ""),
      members: norm.members,
      funding_status: norm.funding_status,
      proposed_amount: norm.proposed_amount,
      approved_amount: norm.approved_amount,
      contract_number: norm.contract_number,
      reviewer_notes_execution: norm.reviewer_notes_execution,
      proposal_pdf_url: norm.proposal_pdf_url,
      progress_report_pdf_url: norm.progress_report_pdf_url,
      monev_pdf_url: norm.monev_pdf_url,
      final_report_pdf_url: norm.final_report_pdf_url,
      decree_or_contract_pdf_url: norm.decree_or_contract_pdf_url,
    },
  };
}

function normHeaderToken(h) {
  return String(h || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s/]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function parseCsvLine(line, delim) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseCurrencyIdr(raw) {
  if (typeof raw === "number") return Math.max(0, raw);
  const s = String(raw || "").replace(/[^\d.,]/g, "").trim();
  if (!s) return 0;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s)) {
    return Number(s.replace(/\./g, "").replace(",", ".")) || 0;
  }
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) {
    return Number(s.replace(/,/g, "")) || 0;
  }
  if (s.includes(".") && !s.includes(",") && s.split(".").length > 2) {
    return Number(s.replace(/\./g, "")) || 0;
  }
  return Number(s.replace(",", ".")) || 0;
}

function detectCsvDelimiter(lines) {
  let semiScore = 0;
  let commaScore = 0;
  for (const ln of lines.slice(0, 40)) {
    let inQuotes = false;
    let sc = 0;
    let cc = 0;
    for (let i = 0; i < ln.length; i += 1) {
      const ch = ln[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes) {
        if (ch === ";") sc += 1;
        else if (ch === ",") cc += 1;
      }
    }
    if (sc >= 2 || cc >= 2) {
      semiScore += sc;
      commaScore += cc;
    }
  }
  if (semiScore === 0 && commaScore === 0) {
    const first = lines[0] || "";
    return first.split(";").length > first.split(",").length ? ";" : ",";
  }
  return semiScore > commaScore ? ";" : ",";
}

function isMeaningfulBimaCell(val) {
  const s = String(val ?? "").trim();
  return Boolean(s && !["-", "--", "N/A", "NA", "NONE", "NULL"].includes(s.toUpperCase()));
}

function extractDomainHintFromGrid(grid) {
  for (const row of grid.slice(0, 40)) {
    const joined = row.map((c) => String(c || "").trim()).filter(Boolean).join(" ").toLowerCase();
    if (!joined) continue;
    if (joined.includes("report title") || joined.includes("monitoring usulan") || joined.includes("hasil review")) {
      if (joined.includes("pengabdian") || /\bpkm\b/.test(joined)) return "pkm";
      if (joined.includes("penelitian")) return "research";
    }
  }
  return null;
}

function scoreCsvHeaderRow(row, remainingRows, mode) {
  const normCells = row.map(normHeaderToken).filter(Boolean);
  if (normCells.length === 0) return -1000;
  const cellSet = new Set(normCells);
  const hasTitle = normCells.some((nh) =>
    ["judul", "judul usulan", "judul penelitian", "judul pengabdian", "judul kegiatan", "title"].includes(nh)
  );
  const hasExtKey = normCells.some((nh) => ["external key", "external_key", "kode eksternal"].includes(nh));
  const hasLeaderOrId = normCells.some((nh) =>
    [
      "nama ketua", "ketua pengusul", "ketua peneliti", "ketua pelaksana",
      "nama pengusul", "pengusul", "ketua", "leader name",
      "nidn", "nidn ketua", "nidn/nuptk", "nuptk", "id pengusul",
    ].includes(nh)
  );
  const hasDppmComment = normCells.some((nh) =>
    [
      "komentar seleksi", "komentar evaluasi", "catatan reviewer",
      "komentar reviewer", "catatan penilai", "komentar penilai",
      "hasil review", "komentar",
    ].some((mk) => nh.includes(mk))
  );
  const hasExecCol = normCells.some((nh) =>
    [
      "pdf proposal", "catatan reviewer pelaksanaan", "laporan kemajuan",
      "monev", "laporan akhir", "proposal pdf url", "progress report pdf url",
      "monev pdf url", "final report pdf url",
    ].some((ek) => nh.includes(ek))
  );
  if ((cellSet.has("total usulan") || cellSet.has("perguruan tinggi")) && !hasTitle) {
    return -1000;
  }
  if (mode === "proposals") {
    if (!(hasTitle && (hasLeaderOrId || normCells.some((nh) => nh.includes("skema") || nh.includes("status"))))) return 0;
    let sc = hasTitle && hasLeaderOrId ? 100 : 45;
    for (const bk of ["status pendanaan", "tahun pelaksanaan", "nuptk", "nidn", "nama ketua", "nama skema", "dana disetujui", "batch kontrak"]) {
      if (cellSet.has(bk)) sc += 15;
    }
    return sc + (remainingRows > 0 ? 10 : 0);
  }
  if (mode === "rejected-reviews") {
    if (!(hasTitle && (hasDppmComment || hasLeaderOrId))) return 0;
    let sc = hasTitle && hasDppmComment ? 100 : 40;
    for (const nh of normCells) {
      if (["komentar seleksi administrasi 1", "komentar evaluasi dokumen 1", "komentar evaluasi dokumen 2", "catatan reviewer", "komentar reviewer"].some((bk) => nh.includes(bk))) {
        sc += 20;
      }
    }
    return sc + (remainingRows > 0 ? 10 : 0);
  }
  if (mode === "execution-docs") {
    if (!((hasExtKey || hasTitle) && (hasExecCol || hasExtKey))) return 0;
    return (hasExecCol ? 100 : 45) + (remainingRows > 0 ? 10 : 0);
  }
  return normCells.length >= 2 ? 10 : 0;
}

function isNonDataCsvRow(row, normHeaders, titleIdx = -1) {
  const vals = row.map((c) => String(c || "").trim());
  const nonEmpty = vals.filter(Boolean);
  if (nonEmpty.length === 0) return true;
  const joinedLow = nonEmpty.join(" ").toLowerCase();
  if (
    nonEmpty.length <= 3 &&
    ["report title", "monitoring usulan", "perguruan tinggi :", "generate on", "kode verifikasi", "hasil review dppm"].some(
      (p) => joinedLow.startsWith(p) || joinedLow.includes(p)
    )
  ) {
    return true;
  }
  const nonEmptyHdrCnt = normHeaders.filter(Boolean).length;
  const matchesHdr = normHeaders.filter((nh, idx) => nh && normHeaderToken(vals[idx] || "") === nh).length;
  if (nonEmptyHdrCnt > 0 && matchesHdr >= Math.min(3, nonEmptyHdrCnt)) return true;
  const firstTok = nonEmpty[0].toUpperCase();
  const titleTok = titleIdx >= 0 ? String(vals[titleIdx] || "").trim().toUpperCase() : "";
  if (["TOTAL", "JUMLAH", "SUBTOTAL"].includes(firstTok) && (!titleTok || ["TOTAL", "JUMLAH", "-"].includes(titleTok))) {
    return true;
  }
  if (["TOTAL", "JUMLAH"].includes(titleTok)) return true;
  return false;
}

export function parseBimaDelimitedText(rawText, mode = "proposals", catalog = {}) {
  const lines = String(rawText || "")
    .replace(/^\uFEFF/, "")
    .split(/\r\n|\n|\r/)
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error("Berkas CSV kosong atau tidak memiliki baris data.");
  }
  const delim = detectCsvDelimiter(lines);
  const grid = lines.map((l) => parseCsvLine(l, delim));
  const domainHint = extractDomainHintFromGrid(grid);

  let bestScore = -1;
  let headerIdx = 0;
  for (let i = 0; i < Math.min(250, grid.length); i += 1) {
    const sc = scoreCsvHeaderRow(grid[i], grid.length - i - 1, mode);
    if (sc > bestScore) {
      bestScore = sc;
      headerIdx = i;
    }
  }
  const headers = grid[headerIdx].map(normHeaderToken);
  const titleHdrIdx = headers.findIndex((nh) =>
    ["judul", "judul usulan", "judul penelitian", "judul pengabdian", "judul kegiatan", "title"].includes(nh)
  );
  const dataRows = grid.slice(headerIdx + 1).filter((r) => !isNonDataCsvRow(r, headers, titleHdrIdx));

  const usedCols = new Set();
  const findCol = (aliases, excludes = []) => {
    for (const a of aliases) {
      const exact = headers.findIndex((h, idx) => !usedCols.has(idx) && h && !excludes.includes(h) && h === a);
      if (exact >= 0) {
        usedCols.add(exact);
        return exact;
      }
    }
    for (const a of aliases) {
      const part = headers.findIndex((h, idx) => !usedCols.has(idx) && h && !excludes.includes(h) && h.includes(a));
      if (part >= 0) {
        usedCols.add(part);
        return part;
      }
    }
    return -1;
  };

  const dirs = catalog?.lecturers_directory || [];
  const normName = (s) =>
    String(s || "")
      .toLowerCase()
      .replace(
        /\b(prof|dr|ir|drs|dra|hj|h|phd|se|st|skom|ssn|sds|spd|sh|ssos|spsi|ssi|sak|sikom|sm|sstat|sip|sap|mm|mkom|mt|mak|msa|msn|mds|mpd|msi|mh|msc|mba|ma|mpsi|map|mikom|ak|ca|cpa|cra|cpma|bkp|apt|ss|mhkes|skm|mkes|drg|sp|eng|meng|beng|bsc|bba|msak|ms|mtrkom|makt|mhum|msos|mp|si|kom)\b\.?/g,
        ""
      )
      .replace(/[^a-z0-9]/g, "");

  if (mode === "rejected-reviews") {
    const cTitle = findCol(["judul usulan", "judul penelitian", "judul pengabdian", "judul", "title"]);
    const cYear = findCol(["tahun pelaksanaan", "tahun usulan", "tahun", "thn"], ["tahun ke"]);
    const cLeader = findCol(["nama ketua", "ketua pengusul", "nama pengusul", "pengusul", "ketua", "leader name"]);
    const cScore = findCol(["skor penilaian", "nilai akhir", "skor", "nilai", "score"]);
    const cAdmin = findCol(["komentar seleksi administrasi 1", "komentar seleksi administrasi", "seleksi administrasi"]);
    const cEval1 = findCol(["komentar evaluasi dokumen 1", "evaluasi dokumen 1", "komentar reviewer 1"]);
    const cEval2 = findCol(["komentar evaluasi dokumen 2", "evaluasi dokumen 2", "komentar reviewer 2"]);
    const cComment = findCol(["catatan reviewer", "komentar reviewer", "komentar penilai", "catatan penilai", "catatan", "komentar", "rekomendasi", "hasil review"]);
    const hasBima3Cols = cAdmin >= 0 || cEval1 >= 0 || cEval2 >= 0;
    if (cTitle < 0 || (cComment < 0 && !hasBima3Cols)) {
      throw new Error("Kolom wajib Judul dan Catatan Reviewer tidak ditemukan pada berkas Hasil Review DPPM.");
    }
    const items = [];
    for (const r of dataRows) {
      const title = String(r[cTitle] || "").trim();
      if (!title || title.length < 4) continue;
      const score = cScore >= 0 ? String(r[cScore] || "").trim() : "";
      let reviewer_notes_dppm = "";
      if (hasBima3Cols) {
        const adm = cAdmin >= 0 ? String(r[cAdmin] || "").trim() : "";
        const ev1 = cEval1 >= 0 ? String(r[cEval1] || "").trim() : "";
        const ev2 = cEval2 >= 0 ? String(r[cEval2] || "").trim() : "";
        const parts = [];
        if (isMeaningfulBimaCell(score)) parts.push(`[Skor DPPM: ${score}]`);
        if (isMeaningfulBimaCell(adm)) parts.push(`[Seleksi Administrasi] ${adm}`);
        const hasE1 = isMeaningfulBimaCell(ev1);
        const hasE2 = isMeaningfulBimaCell(ev2);
        if (hasE1) parts.push(`[Evaluasi Substansi — Reviewer 1] ${ev1}`);
        if (hasE2) parts.push(`[Evaluasi Substansi — Reviewer 2] ${ev2}`);
        if (!hasE1 && !hasE2 && (parts.length > 0 || ev1 === "-" || ev2 === "-" || adm === "-")) {
          parts.push("(Gugur pada tahap Seleksi Administrasi)");
        }
        reviewer_notes_dppm = parts.join("\n").trim();
      } else {
        const comment = cComment >= 0 ? String(r[cComment] || "").trim() : "";
        if (isMeaningfulBimaCell(comment)) {
          reviewer_notes_dppm = isMeaningfulBimaCell(score) ? `[Skor DPPM: ${score}] ${comment}` : comment;
        }
      }
      if (!reviewer_notes_dppm) continue;
      const yrDigits = cYear >= 0 ? String(r[cYear] || "").replace(/\D/g, "") : "";
      const yrNum = yrDigits ? Number(yrDigits) : null;
      items.push({
        fiscal_year: yrNum && yrNum >= 2000 && yrNum <= 2100 ? yrNum : null,
        title,
        leader_name: cLeader >= 0 ? String(r[cLeader] || "").trim() : "",
        reviewer_notes_dppm,
      });
    }
    return { mode, total: items.length, items };
  }

  if (mode === "execution-docs") {
    const cExtKey = findCol(["external key", "external_key", "kode eksternal", "kode"]);
    const cYear = findCol(["tahun pelaksanaan", "tahun usulan", "tahun", "thn"], ["tahun ke"]);
    const cLeader = findCol(["nama ketua", "ketua pengusul", "ketua", "pengusul"]);
    const cTitle = findCol(["judul usulan", "judul penelitian", "judul pengabdian", "judul", "title"]);
    const cProp = findCol(["tautan pdf proposal disetujui", "pdf proposal disetujui", "pdf proposal", "tautan proposal", "proposal_pdf_url"]);
    const cNotes = findCol(["catatan reviewer pelaksanaan", "catatan pelaksanaan", "reviewer_notes_execution", "catatan reviewer"]);
    const cProg = findCol(["tautan pdf laporan kemajuan", "pdf laporan kemajuan", "laporan kemajuan", "progress_report_pdf_url"]);
    const cMonev = findCol(["tautan pdf monev mandiri", "pdf monev mandiri", "monev mandiri", "monev", "monev_pdf_url"]);
    const cFinal = findCol(["tautan pdf laporan akhir", "pdf laporan akhir", "laporan akhir", "final_report_pdf_url"]);

    if (cExtKey < 0 && cTitle < 0) {
      throw new Error("Kolom kunci external_key atau Judul wajib ada pada berkas Rekap 5 Berkas BIMA.");
    }

    const items = [];
    const invalidUrls = [];
    for (let rIdx = 0; rIdx < dataRows.length; rIdx += 1) {
      const r = dataRows[rIdx];
      const extKey = cExtKey >= 0 ? String(r[cExtKey] || "").trim() : "";
      const title = cTitle >= 0 ? String(r[cTitle] || "").trim() : "";
      if (!extKey && !title) continue;
      const yrRaw = cYear >= 0 ? String(r[cYear] || "").replace(/\D/g, "") : "";
      const fiscal_year = yrRaw ? Number(yrRaw) : null;
      const leader_name = cLeader >= 0 ? String(r[cLeader] || "").trim() : "";

      const docPatch = {};
      const urlCols = [
        ["proposal_pdf_url", cProp],
        ["progress_report_pdf_url", cProg],
        ["monev_pdf_url", cMonev],
        ["final_report_pdf_url", cFinal],
      ];
      for (const [fld, ci] of urlCols) {
        if (ci < 0) continue;
        const val = String(r[ci] || "").trim();
        if (!val || val === "-") continue;
        const chk = validateHttpsDocUrl(val);
        if (!chk.ok) {
          invalidUrls.push({ row: rIdx + headerIdx + 2, field: fld, error: chk.error });
        } else if (chk.url) {
          docPatch[fld] = chk.url;
        }
      }
      if (cNotes >= 0) {
        const noteVal = String(r[cNotes] || "").trim();
        if (noteVal && noteVal !== "-") {
          docPatch.reviewer_notes_execution = noteVal;
        }
      }
      items.push({ external_key: extKey, fiscal_year, leader_name, title, changes: docPatch });
    }
    return { mode, total: items.length, items, invalidUrls };
  }

  const cYear = findCol(["tahun pelaksanaan", "fiscal_year", "tahun usulan", "tahun", "thn", "periode"], ["tahun ke"]);
  const cPropYear = findCol(["tahun usulan"], ["tahun ke"]);
  const cLeader = findCol(["nama ketua", "ketua pengusul", "ketua peneliti", "ketua pelaksana", "nama pengusul", "ketua", "pengusul"]);
  const cTitle = findCol(["judul usulan", "judul penelitian", "judul pengabdian", "judul kegiatan", "judul", "title"]);
  const cScheme = findCol(["nama skema", "skema hibah", "skema", "program"]);
  const cSchemeAbbr = findCol(["singkatan skema", "singkatan"]);
  const cDomain = findCol(["jenis kegiatan", "domain", "kategori", "jenis", "bidang"], ["bidang fokus"]);
  const cStatusPendanaan = findCol(["status pendanaan", "hasil seleksi", "status usulan", "keputusan", "funding_status", "keterangan", "status"], ["status submit", "status approval"]);
  const cStatusApproval = findCol(["status approval", "approval"]);
  const cStatusSubmit = findCol(["status submit", "submit"]);
  const cProposed = findCol(["dana usulan", "usulan dana"]);
  const cApproved = findCol(["dana disetujui", "besaran dana", "dana hibah", "dana"]);
  const cContract = findCol(["nomor kontrak", "no kontrak", "no sk"]);
  const cBatch = findCol(["batch kontrak", "batch"]);
  if (cTitle < 0) {
    throw new Error("Kolom wajib Judul tidak ditemukan pada berkas Monitoring Usulan BIMA.");
  }

  const items = [];
  for (const r of dataRows) {
    const title = String(r[cTitle] || "").trim();
    if (title.length < 4) continue;
    const yrRaw = cYear >= 0 ? String(r[cYear] || "").replace(/\D/g, "") : "";
    const propYrRaw = cPropYear >= 0 ? String(r[cPropYear] || "").replace(/\D/g, "") : "";
    const yrNum = yrRaw ? Number(yrRaw) : 0;
    const propYrNum = propYrRaw ? Number(propYrRaw) : 0;
    const fiscal_year =
      yrNum >= 2000 && yrNum <= 2100
        ? yrNum
        : propYrNum >= 2000 && propYrNum <= 2100
          ? propYrNum
          : new Date().getFullYear();

    const leader_name = cLeader >= 0 ? String(r[cLeader] || "").trim() : "";
    const matchedLec = dirs.find((d) => normName(d.name) === normName(leader_name));
    const rawScheme = cScheme >= 0 ? String(r[cScheme] || "").trim() : "";
    const rawAbbr = cSchemeAbbr >= 0 ? String(r[cSchemeAbbr] || "").trim() : "";
    const scheme_name =
      rawScheme && isMeaningfulBimaCell(rawAbbr) && !rawScheme.toLowerCase().includes(rawAbbr.toLowerCase())
        ? `${rawScheme} (${rawAbbr})`
        : rawScheme || (isMeaningfulBimaCell(rawAbbr) ? rawAbbr : "") || "Hibah BIMA";

    const domHay = `${cDomain >= 0 ? r[cDomain] || "" : ""} ${scheme_name}`.toLowerCase();
    let domain = "research";
    if (
      domHay.includes("pengabdian") ||
      domHay.includes("pemberdayaan") ||
      domHay.includes("kemitraan masyarakat") ||
      domHay.includes("kosabangsa") ||
      /\bpkm\b/.test(domHay)
    ) {
      domain = "pkm";
    } else if (domHay.includes("penelitian") || /\bresearch\b/.test(domHay)) {
      domain = "research";
    } else if (domainHint === "pkm" || domainHint === "research") {
      domain = domainHint;
    }

    const stRaw = (cStatusPendanaan >= 0 ? String(r[cStatusPendanaan] || "") : "").trim().toLowerCase();
    const stApp = (cStatusApproval >= 0 ? String(r[cStatusApproval] || "") : "").trim().toLowerCase();
    const stSub = (cStatusSubmit >= 0 ? String(r[cStatusSubmit] || "") : "").trim().toLowerCase();
    let funding_status = "submitted";
    if (stRaw && !["-", "--", "0", "n/a", "na"].includes(stRaw)) {
      if (stRaw.includes("tidak didanai") || stRaw.includes("tidak lolos") || stRaw.includes("tolak") || stRaw.includes("reject") || stRaw.includes("gagal")) {
        funding_status = "rejected";
      } else if (stRaw.includes("selesai") || stRaw.includes("complete")) {
        funding_status = "completed";
      } else if (stRaw.includes("berjalan") || stRaw.includes("ongoing") || stRaw.includes("pelaksanaan")) {
        funding_status = "ongoing";
      } else if (stRaw.includes("didanai") || stRaw.includes("setuju") || stRaw.includes("lolos") || stRaw.includes("pendanaan")) {
        funding_status = "funded";
      }
    } else if (stSub === "draft" || stApp.includes("belum")) {
      funding_status = "submitted";
    }

    const rawContract = cContract >= 0 ? String(r[cContract] || "").trim() : "";
    const rawBatch = cBatch >= 0 ? String(r[cBatch] || "").trim() : "";
    const contract_number = isMeaningfulBimaCell(rawContract)
      ? rawContract
      : isMeaningfulBimaCell(rawBatch)
        ? rawBatch
        : "";

    items.push(
      normalizeExternalRecord({
        external_key: `ext_bima_${fiscal_year}_${domain}_${normName(title).slice(0, 24)}`,
        source_type: "bima",
        domain,
        fiscal_year,
        scheme_name,
        title,
        leader_key: matchedLec?.key || "",
        leader_name: matchedLec?.name || leader_name,
        funding_status,
        proposed_amount: cProposed >= 0 ? parseCurrencyIdr(r[cProposed]) : 0,
        approved_amount: cApproved >= 0 ? parseCurrencyIdr(r[cApproved]) : 0,
        contract_number,
      })
    );
  }
  return { mode, total: items.length, items };
}

function escapeXmlStr(val) {
  return String(val ?? "")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitizeSheetCell(val) {
  const s = String(val ?? "");
  if (s && ["=", "+", "-", "@", "\t", "\r"].includes(s[0])) {
    return `'${s}`;
  }
  return s;
}

export function buildExecutionDocsTemplateExcelXml(catalog = {}) {
  const headers = [
    "external_key",
    "Tahun",
    "Skema",
    "Ketua",
    "Judul",
    "Tautan PDF Proposal Disetujui",
    "Catatan Reviewer Pelaksanaan",
    "Tautan PDF Laporan Kemajuan",
    "Tautan PDF Monev Mandiri",
    "Tautan PDF Laporan Akhir",
  ];

  const catExt = Array.isArray(catalog?.external_grants) ? catalog.external_grants : [];
  const approved = catExt
    .map(normalizeExternalRecord)
    .filter((r) => r.source_type === "bima" && ["funded", "ongoing", "completed"].includes(r.funding_status));

  const rows = approved.map((r) => [
    r.external_key,
    String(r.fiscal_year || ""),
    r.scheme_name || "",
    r.leader_name || "",
    r.title || "",
    r.proposal_pdf_url || "",
    r.reviewer_notes_execution || "",
    r.progress_report_pdf_url || "",
    r.monev_pdf_url || "",
    r.final_report_pdf_url || "",
  ]);

  if (rows.length === 0) {
    rows.push([
      "ext_bima_2026_contoh_judul",
      "2026",
      "Penelitian Fundamental Reguler",
      "Nama Dosen Ketua",
      "Contoh Judul Proposal BIMA Disetujui (Impor Monitoring Usulan terlebih dahulu agar terisi otomatis)",
      "https://drive.google.com/file/d/.../view",
      "Ringkasan masukan reviewer pelaksanaan dari BIMA",
      "https://drive.google.com/file/d/.../view",
      "https://drive.google.com/file/d/.../view",
      "https://drive.google.com/file/d/.../view",
    ]);
  }

  const xmlCell = (val, styleId = "") => {
    const attr = styleId ? ` ss:StyleID="${styleId}"` : "";
    return `<Cell${attr}><Data ss:Type="String">${escapeXmlStr(sanitizeSheetCell(val))}</Data></Cell>`;
  };
  const headerXml = headers.map((h) => xmlCell(h, "Header")).join("");
  const rowsXml = rows.map((r) => `<Row>${r.map((c) => xmlCell(c)).join("")}</Row>`).join("");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Top" ss:WrapText="1"/></Style><Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1E3A8A" ss:Pattern="Solid"/></Style></Styles><Worksheet ss:Name="Rekap_5_Berkas_BIMA"><Table><Row>${headerXml}</Row>${rowsXml}</Table></Worksheet></Workbook>`;
}

export function renderExternalGrantsPage(container, ctx) {
  const { authAdapter, catalog, lecturer, state, onToast, downloadJson, onRefreshCatalog } = ctx;
  const userHash = authAdapter?.getSession()?.user_hash || lecturer?.profile?.user_hash || "guest";

  const extState = (state.extGrants = state.extGrants || {
    yearFilter: "all",
    statusFilter: "all",
    sourceFilter: "all",
    search: "",
    dppmModalKey: null,
    docsModalKey: null,
    form: {
      source_type: "brin",
      domain: "research",
      fiscal_year: new Date().getFullYear(),
      scheme_name: "",
      title: "",
      members_text: "",
      funding_status: "funded",
      approved_amount: "",
      contract_number: "",
      decree_or_contract_pdf_url: "",
      proposal_pdf_url: "",
      final_report_pdf_url: "",
    },
  });

  const isAdminView = Boolean(authAdapter?.isAdmin?.());
  if (isAdminView && !state.localStatusProbed && typeof globalThis.fetch === "function") {
    state.localStatusProbed = true;
    globalThis.fetch("/api/local/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        state.localStatus = d?.ok ? d : { local_control: false };
        if (state.activeMenu === "external") renderExternalGrantsPage(container, ctx);
      })
      .catch(() => {
        state.localStatus = { local_control: false };
      });
  }
  const localActive = Boolean(state.localStatus?.local_control);
  const bimaImportMode = String(state.admBimaImportMode || "proposals");

  const allRecords = getMergedExternalGrantsForLecturer(catalog, lecturer, userHash, globalThis.localStorage, {
    isAdmin: isAdminView,
  });
  const years = Array.from(new Set(allRecords.map((r) => Number(r.fiscal_year || 0)).filter(Boolean))).sort((a, b) => b - a);
  const filtered = allRecords.filter((r) => {
    if (extState.yearFilter !== "all" && String(r.fiscal_year) !== String(extState.yearFilter)) return false;
    if (extState.statusFilter !== "all" && r.funding_status !== extState.statusFilter) return false;
    if (extState.sourceFilter !== "all" && r.source_type !== extState.sourceFilter) return false;
    if (extState.search.trim()) {
      const q = extState.search.trim().toLowerCase();
      const hay = `${r.title} ${r.scheme_name} ${r.leader_name}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const fundedCnt = allRecords.filter((r) => ["funded", "ongoing", "completed"].includes(r.funding_status)).length;
  const rejectedCnt = allRecords.filter((r) => r.funding_status === "rejected").length;
  const dppmNoteCnt = allRecords.filter((r) => Boolean(String(r.reviewer_notes_dppm || "").trim())).length;
  const nonBimaCnt = allRecords.filter((r) => r.source_type !== "bima").length;
  const totalApprovedAmount = allRecords
    .filter((r) => ["funded", "ongoing", "completed"].includes(r.funding_status))
    .reduce((acc, r) => acc + Math.max(0, Number(r.approved_amount || 0)), 0);

  const dppmRecord = extState.dppmModalKey ? allRecords.find((r) => r.external_key === extState.dppmModalKey) : null;
  const docsRecord = extState.docsModalKey ? allRecords.find((r) => r.external_key === extState.docsModalKey) : null;

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${svgIcon("globe")} ${isAdminView ? "Rekap Hibah Eksternal Kampus &amp; Impor BIMA" : "Modul Hibah Eksternal (BIMA · BRIN · Kedaireka · Industri · Luar Negeri)"}</h2>
          <p class="card-subtitle">${isAdminView ? "Pantau seluruh hibah eksternal dosen lintas tahun, verifikasi kelengkapan 5 berkas pelaksanaan, catatan DPPM, dan impor berkas ekspor BIMA." : "Pantau usulan BIMA (didanai maupun ditolak beserta catatan reviewer DPPM), lengkapi 5 berkas pelaksanaan per judul, dan laporkan hibah Non-BIMA tanpa proses Review/WR I."}</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${isAdminView ? `<button type="button" class="btn btn-primary btn-sm" id="btn-ext-export-xls">${svgIcon("download")} Ekspor Rekap Hibah Eksternal (.xls)</button>` : ""}
          <a class="btn btn-outline btn-sm" href="${escHtml(GDRIVE_EXTERNAL_ARCHIVE_URL)}" target="_blank" rel="noopener noreferrer">${svgIcon("folder")} Arsip Drive Hibah Eksternal</a>
        </div>
      </div>

      ${
        isAdminView
          ? `<div class="grid-4" style="margin-bottom:16px;">
               <div class="kpi-card">
                 <div class="kpi-label">Total Judul Eksternal</div>
                 <div class="kpi-value">${escHtml(allRecords.length)}</div>
                 <div class="kpi-sub">Non-BIMA: ${escHtml(nonBimaCnt)} judul</div>
               </div>
               <div class="kpi-card green">
                 <div class="kpi-label">Disetujui / Didanai</div>
                 <div class="kpi-value">${escHtml(fundedCnt)}</div>
                 <div class="kpi-sub">Total tercatat lintas dosen</div>
               </div>
               <div class="kpi-card gold">
                 <div class="kpi-label">Ditolak + Catatan DPPM</div>
                 <div class="kpi-value">${escHtml(rejectedCnt)}</div>
                 <div class="kpi-sub">${escHtml(dppmNoteCnt)} memiliki catatan DPPM</div>
               </div>
               <div class="kpi-card">
                 <div class="kpi-label">Total Dana Disetujui</div>
                 <div class="kpi-value" style="font-size:18px;">${escHtml(formatIdr(totalApprovedAmount))}</div>
                 <div class="kpi-sub">Akumulasi pendanaan eksternal</div>
               </div>
             </div>`
          : `<div class="grid-3" style="margin-bottom:16px;">
               <div class="kpi-card green">
                 <div class="kpi-label">Hibah Disetujui / Didanai</div>
                 <div class="kpi-value">${escHtml(fundedCnt)}</div>
                 <div class="kpi-sub">Total tercatat atas nama Anda</div>
               </div>
               <div class="kpi-card gold">
                 <div class="kpi-label">Usulan BIMA Ditolak</div>
                 <div class="kpi-value">${escHtml(rejectedCnt)}</div>
                 <div class="kpi-sub">Tersedia catatan reviewer DPPM</div>
               </div>
               <div class="kpi-card">
                 <div class="kpi-label">Hibah Non-BIMA Dilaporkan</div>
                 <div class="kpi-value">${escHtml(nonBimaCnt)}</div>
                 <div class="kpi-sub">BRIN, Kedaireka, Pemda, Industri, LN</div>
               </div>
             </div>`
      }

      <h3 style="margin:0 0 10px;font-size:15px;color:var(--bima-navy);">${isAdminView ? "1. Rekap Hibah Eksternal Kampus (Semua Dosen &amp; Sumber)" : "1. Daftar Hibah Eksternal Saya (BIMA &amp; Non-BIMA)"}</h3>
      <div class="grid-4" style="margin-bottom:14px;">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="ext-filter-year">Filter Tahun</label>
          <select class="form-select" id="ext-filter-year">
            <option value="all">Semua Tahun</option>
            ${years.map((y) => `<option value="${y}" ${String(extState.yearFilter) === String(y) ? "selected" : ""}>${y}</option>`).join("")}
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="ext-filter-status">Status Pendanaan</label>
          <select class="form-select" id="ext-filter-status">
            <option value="all" ${extState.statusFilter === "all" ? "selected" : ""}>Semua Status</option>
            <option value="funded" ${extState.statusFilter === "funded" ? "selected" : ""}>Didanai / Disetujui</option>
            <option value="ongoing" ${extState.statusFilter === "ongoing" ? "selected" : ""}>Sedang Berjalan</option>
            <option value="completed" ${extState.statusFilter === "completed" ? "selected" : ""}>Selesai</option>
            <option value="rejected" ${extState.statusFilter === "rejected" ? "selected" : ""}>Ditolak</option>
            <option value="submitted" ${extState.statusFilter === "submitted" ? "selected" : ""}>Dalam Seleksi</option>
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="ext-filter-source">Sumber Hibah</label>
          <select class="form-select" id="ext-filter-source">
            <option value="all">Semua Sumber</option>
            ${Object.entries(EXTERNAL_SOURCE_LABELS)
              .map(([k, lbl]) => `<option value="${escHtml(k)}" ${extState.sourceFilter === k ? "selected" : ""}>${escHtml(lbl)}</option>`)
              .join("")}
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="ext-filter-search">${isAdminView ? "Cari Judul / Skema / Ketua" : "Cari Judul / Skema"}</label>
          <input type="search" class="form-control" id="ext-filter-search" value="${escHtml(extState.search)}" placeholder="Ketik kata kunci judul atau ketua..." />
        </div>
      </div>

      ${
        filtered.length === 0
          ? `<div class="empty-state-box">
               <p>Belum ada data hibah eksternal yang cocok dengan filter saat ini.${isAdminView ? " Gunakan panel Impor Excel/CSV BIMA di bawah untuk memuat rekap BIMA." : " Anda dapat melaporkan hibah Non-BIMA melalui formulir di bawah atau meminta Admin LP2M mengimpor rekap BIMA tahun berjalan."}</p>
               ${
                 extState.yearFilter !== "all" || extState.statusFilter !== "all" || extState.sourceFilter !== "all" || extState.search
                   ? `<button type="button" class="btn btn-outline btn-sm" id="btn-ext-reset-filter">${svgIcon("refresh")} Reset Filter</button>`
                   : ""
               }
             </div>`
          : isAdminView
            ? `<div class="table-wrap" style="max-height:460px;overflow-y:auto;">
                 <table class="mira-table">
                   <thead>
                     <tr>
                       <th>Sumber &amp; Tahun</th>
                       <th>Judul &amp; Ketua</th>
                       <th>Skema</th>
                       <th style="text-align:right;">Dana Disetujui</th>
                       <th>Status</th>
                       <th>Kelengkapan 5 Berkas</th>
                       <th>Verifikasi LP2M</th>
                       <th>Aksi</th>
                     </tr>
                   </thead>
                   <tbody>
                     ${filtered
                       .map((rec) => {
                         const comp = computeExternalCompletion(rec);
                         const stBadge =
                           rec.funding_status === "rejected"
                             ? "badge-red"
                             : ["funded", "ongoing", "completed"].includes(rec.funding_status)
                               ? "badge-green"
                               : "badge-gold";
                         const verBadge =
                           rec.verification_status === "verified"
                             ? "badge-green"
                             : rec.verification_status === "needs_update"
                               ? "badge-gold"
                               : "badge-slate";
                         return `
                           <tr>
                             <td>
                               <b>${escHtml(EXTERNAL_SOURCE_LABELS[rec.source_type] || rec.source_type)}</b>
                               <div style="font-size:12px;color:var(--text-muted);">${escHtml(rec.fiscal_year)} &bull; ${rec.domain === "pkm" ? "PkM" : "Penelitian"}</div>
                             </td>
                             <td>
                               <b>${escHtml(rec.title)}</b>
                               <div style="font-size:12px;color:var(--text-muted);">Ketua: ${escHtml(rec.leader_name || "-")}</div>
                             </td>
                             <td>${escHtml(rec.scheme_name || "-")}</td>
                             <td style="text-align:right;"><b>${rec.approved_amount > 0 ? escHtml(formatIdr(rec.approved_amount)) : "-"}</b></td>
                             <td>
                               <span class="badge ${stBadge}">${escHtml(EXTERNAL_STATUS_LABELS[rec.funding_status] || rec.funding_status)}</span>
                               ${rec.reviewer_notes_dppm ? `<div style="margin-top:4px;"><span class="badge badge-gold">Ada Catatan DPPM</span></div>` : ""}
                             </td>
                             <td><b>${escHtml(comp.score)}/5</b></td>
                             <td><span class="badge ${verBadge}">${escHtml(EXTERNAL_VERIFICATION_LABELS[rec.verification_status] || rec.verification_status)}</span></td>
                             <td>
                               <div style="display:flex;gap:6px;flex-wrap:wrap;">
                                 ${
                                   rec.reviewer_notes_dppm || rec.funding_status === "rejected"
                                     ? `<button type="button" class="btn btn-gold btn-sm" data-ext-dppm="${escHtml(rec.external_key)}">${svgIcon("eye")} Catatan DPPM</button>`
                                     : ""
                                 }
                                 <button type="button" class="btn btn-outline btn-sm" data-ext-docs="${escHtml(rec.external_key)}">${svgIcon("file-text")} 5 Berkas</button>
                                 <button type="button" class="btn btn-primary btn-sm" data-adm-ext-verify="${escHtml(rec.external_key)}" data-adm-ext-st="verified">Verifikasi</button>
                                 <button type="button" class="btn btn-outline btn-sm" data-adm-ext-verify="${escHtml(rec.external_key)}" data-adm-ext-st="needs_update">Perlu Update</button>
                               </div>
                             </td>
                           </tr>`;
                       })
                       .join("")}
                   </tbody>
                 </table>
               </div>`
            : `<div style="display:flex;flex-direction:column;gap:12px;">
                 ${filtered
                   .map((rec) => {
                     const comp = computeExternalCompletion(rec);
                     const stBadge =
                       rec.funding_status === "rejected"
                         ? "badge-red"
                         : ["funded", "ongoing", "completed"].includes(rec.funding_status)
                           ? "badge-green"
                           : "badge-gold";
                     return `
                       <article class="ext-grant-card" data-ext-key="${escHtml(rec.external_key)}">
                         <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
                           <div>
                             <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px;">
                               <span class="badge badge-blue">${escHtml(EXTERNAL_SOURCE_LABELS[rec.source_type] || rec.source_type)}</span>
                               <span class="badge badge-slate">${rec.domain === "pkm" ? "PkM" : "Penelitian"} &bull; ${escHtml(rec.fiscal_year)}</span>
                               <span class="badge ${stBadge}">${escHtml(EXTERNAL_STATUS_LABELS[rec.funding_status] || rec.funding_status)}</span>
                             </div>
                             <h4 style="margin:0 0 4px;font-size:14.5px;color:var(--bima-navy);">${escHtml(rec.title)}</h4>
                             <div style="font-size:12.5px;color:var(--text-secondary);">
                               Skema: <b>${escHtml(rec.scheme_name || "-")}</b> &bull; Ketua: <b>${escHtml(rec.leader_name || "-")}</b>
                               ${rec.approved_amount > 0 ? ` &bull; Dana: <b>${escHtml(formatIdr(rec.approved_amount))}</b>` : rec.proposed_amount > 0 ? ` &bull; Usulan: <b>${escHtml(formatIdr(rec.proposed_amount))}</b>` : ""}
                               ${rec.contract_number ? ` &bull; Kontrak: <code>${escHtml(rec.contract_number)}</code>` : ""}
                             </div>
                           </div>
                           <div style="display:flex;gap:8px;flex-wrap:wrap;">
                             ${
                               rec.funding_status === "rejected" || rec.reviewer_notes_dppm
                                 ? `<button type="button" class="btn btn-gold btn-sm" data-ext-dppm="${escHtml(rec.external_key)}">${svgIcon("eye")} Lihat Catatan Reviewer DPPM</button>`
                                 : ""
                             }
                             <button type="button" class="btn btn-primary btn-sm" data-ext-docs="${escHtml(rec.external_key)}">${svgIcon("file-text")} Lengkapi 5 Berkas (${comp.score}/5)</button>
                           </div>
                         </div>

                         ${
                           rec.funding_status !== "rejected"
                             ? `<div class="ext-progress-panel">
                                  <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;color:var(--text-secondary);margin-bottom:6px;">
                                    <span>Kelengkapan 5 Berkas Pelaksanaan BIMA</span>
                                    <span>${comp.score}/5 Berkas Lengkap (${comp.percent}%)</span>
                                  </div>
                                  <div class="ext-progress-track" role="progressbar" aria-valuenow="${comp.score}" aria-valuemin="0" aria-valuemax="5">
                                    <div class="ext-progress-fill ${comp.score === 5 ? "is-complete" : ""}" style="width:${comp.percent}%;"></div>
                                  </div>
                                  <div class="ext-checklist-pills">
                                    ${comp.checklist
                                      .map(
                                        (c) => `<span class="ext-chk-pill ${c.filled ? "is-ok" : ""}">${c.filled ? svgIcon("check-circle") : svgIcon("alert-triangle")} <span>${escHtml(c.label)}</span></span>`
                                      )
                                      .join("")}
                                  </div>
                                </div>`
                             : ""
                         }
                       </article>`;
                   })
                   .join("")}
               </div>`
      }
    </div>

    ${
      isAdminView
        ? `<div class="card">
             <div class="card-header">
               <div>
                 <h3 class="card-title">${svgIcon("upload")} 2. Panel Impor Excel / CSV BIMA (3 Mode &amp; Template 5 Berkas)</h3>
                 <p class="card-subtitle">Impor ekspor BIMA (<i>Monitoring Usulan</i> &amp; <i>Hasil Review DPPM</i> usulan ditolak) serta rekap 5 berkas pelaksanaan.</p>
               </div>
             </div>

             <div class="alert alert-info" style="margin-bottom:12px;">
               ${
                 localActive
                   ? `<b>Server Kontrol Lokal Aktif:</b> Unggah langsung berkas Excel (<code>.xlsx</code> / <code>.xls</code>) atau <code>.csv</code> BIMA untuk pratinjau otomatis dan simpan permanen ke database dalam 1 klik. <b>Urutan wajib:</b> impor <i>1. Monitoring Usulan</i> &rarr; Simpan Permanen terlebih dahulu, lalu <i>2. Hasil Review DPPM</i> &rarr; Simpan Permanen.`
                   : `<b>Mode Web Statis:</b> Mendukung pratinjau langsung berkas <code>.csv</code> di browser untuk ketiga mode. Untuk impor berkas Excel (<code>.xlsx</code> / <code>.xls</code>) langsung ke database, jalankan <code>BUKA_MIRA_WEB.bat</code> atau Back-Office LP2M.`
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
                       <div class="mira-dossier-box" style="margin-bottom:0;">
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
           </div>`
        : `<div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("plus")} 2. Formulir Lapor Hibah Eksternal Mandiri (BRIN · Kedaireka · Pemda · Industri · Luar Negeri)</h3>
          <p class="card-subtitle">Laporkan perolehan hibah eksternal selain BIMA secara ringkas dalam satu halaman tanpa melalui proses Review/WR I internal.</p>
        </div>
        <span class="badge badge-teal">Pelaporan Mandiri Non-BIMA</span>
      </div>

      <form id="form-non-bima-grant" novalidate>
        <div class="grid-3" style="margin-bottom:12px;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="nb-source-type">Sumber Dana Eksternal *</label>
            <select class="form-select" id="nb-source-type">
              <option value="brin" ${extState.form.source_type === "brin" ? "selected" : ""}>BRIN (RIIM / Eksternal)</option>
              <option value="kedaireka" ${extState.form.source_type === "kedaireka" ? "selected" : ""}>Kedaireka / Matching Fund</option>
              <option value="pemda" ${extState.form.source_type === "pemda" ? "selected" : ""}>Pemerintah Daerah (Pemda)</option>
              <option value="industri" ${extState.form.source_type === "industri" ? "selected" : ""}>Industri / Swasta</option>
              <option value="luar_negeri" ${extState.form.source_type === "luar_negeri" ? "selected" : ""}>Hibah Luar Negeri / Internasional</option>
              <option value="lainnya" ${extState.form.source_type === "lainnya" ? "selected" : ""}>Hibah Eksternal Lainnya</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="nb-domain">Bidang Kegiatan *</label>
            <select class="form-select" id="nb-domain">
              <option value="research" ${extState.form.domain === "research" ? "selected" : ""}>Penelitian</option>
              <option value="pkm" ${extState.form.domain === "pkm" ? "selected" : ""}>Pengabdian kepada Masyarakat (PkM)</option>
            </select>
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="nb-fiscal-year">Tahun Pelaksanaan *</label>
            <input type="number" min="2000" max="2100" class="form-control" id="nb-fiscal-year" value="${escHtml(extState.form.fiscal_year)}" required />
          </div>
        </div>

        <div class="grid-2" style="margin-bottom:12px;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="nb-scheme-name">Skema / Program Hibah *</label>
            <input type="text" class="form-control" id="nb-scheme-name" value="${escHtml(extState.form.scheme_name)}" placeholder="Contoh: RIIM Kompetisi / Matching Fund / Riset Kerja Sama Industri" required />
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="nb-funding-status">Status Pelaksanaan *</label>
            <select class="form-select" id="nb-funding-status">
              <option value="funded" ${extState.form.funding_status === "funded" ? "selected" : ""}>Disetujui / Didanai</option>
              <option value="ongoing" ${extState.form.funding_status === "ongoing" ? "selected" : ""}>Sedang Berjalan</option>
              <option value="completed" ${extState.form.funding_status === "completed" ? "selected" : ""}>Selesai</option>
              <option value="submitted" ${extState.form.funding_status === "submitted" ? "selected" : ""}>Dalam Seleksi</option>
            </select>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="nb-title">Judul Penelitian / Pengabdian Eksternal *</label>
          <input type="text" class="form-control" id="nb-title" value="${escHtml(extState.form.title)}" placeholder="Tuliskan judul lengkap sesuai kontrak atau SK..." required />
        </div>

        <div class="grid-3" style="margin-bottom:12px;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="nb-members">Anggota Dosen &amp; Mahasiswa (pisahkan ;)</label>
            <input type="text" class="form-control" id="nb-members" value="${escHtml(extState.form.members_text)}" placeholder="Contoh: Dr. Andi Wijaya; Rina (Mahasiswa)" />
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="nb-amount">Nominal Dana Disetujui (Rp)</label>
            <input type="text" class="form-control" id="nb-amount" value="${escHtml(extState.form.approved_amount)}" placeholder="Contoh: 120000000" />
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="nb-contract-number">Nomor Kontrak / SK Penetapan</label>
            <input type="text" class="form-control" id="nb-contract-number" value="${escHtml(extState.form.contract_number)}" placeholder="Contoh: 089/BRIN/2026" />
          </div>
        </div>

        <div class="grid-3" style="margin-bottom:14px;">
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="nb-contract-url">Tautan SK / Kontrak PDF (https://)</label>
            <input type="url" class="form-control" id="nb-contract-url" value="${escHtml(extState.form.decree_or_contract_pdf_url)}" placeholder="https://drive.google.com/..." />
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="nb-proposal-url">Tautan Proposal PDF (https://)</label>
            <input type="url" class="form-control" id="nb-proposal-url" value="${escHtml(extState.form.proposal_pdf_url)}" placeholder="https://drive.google.com/..." />
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="nb-final-url">Tautan Laporan Akhir PDF (https://)</label>
            <input type="url" class="form-control" id="nb-final-url" value="${escHtml(extState.form.final_report_pdf_url)}" placeholder="https://drive.google.com/..." />
          </div>
        </div>

        <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end;">
          <button type="submit" class="btn btn-primary">${svgIcon("save")} Simpan ke Daftar Saya &amp; Kirim ke LP2M</button>
          <button type="button" class="btn btn-gold" id="btn-nb-download-report">${svgIcon("download")} Unduh Berkas Laporan untuk LP2M</button>
        </div>
      </form>
    </div>`
    }

    ${
      dppmRecord
        ? `<div class="mira-modal-backdrop" id="ext-dppm-backdrop">
             <div class="mira-modal" role="dialog" aria-modal="true" aria-labelledby="ext-dppm-title">
               <div class="mira-modal-header">
                 <h3 class="mira-modal-title" id="ext-dppm-title">Catatan Reviewer DPPM — Usulan BIMA</h3>
                 <button type="button" class="mira-modal-close" id="btn-ext-dppm-close" aria-label="Tutup dialog">${svgIcon("x")}</button>
               </div>
               <div class="mira-modal-body">
                 <p style="margin:0 0 8px;font-weight:700;">${escHtml(dppmRecord.title)} (${escHtml(dppmRecord.fiscal_year)})</p>
                 <div class="alert alert-warn" style="margin-bottom:0;white-space:pre-line;">
                   ${escHtml(dppmRecord.reviewer_notes_dppm || "Catatan reviewer DPPM belum tersedia untuk usulan ini.")}
                 </div>
               </div>
               <div class="mira-modal-footer">
                 <button type="button" class="btn btn-primary btn-sm" id="btn-ext-dppm-ok">Tutup</button>
               </div>
             </div>
           </div>`
        : ""
    }

    ${
      docsRecord
        ? `<div class="mira-modal-backdrop" id="ext-docs-backdrop">
             <div class="mira-modal" role="dialog" aria-modal="true" aria-labelledby="ext-docs-title">
               <div class="mira-modal-header">
                 <h3 class="mira-modal-title" id="ext-docs-title">Lengkapi 5 Berkas Pelaksanaan Per Judul</h3>
                 <button type="button" class="mira-modal-close" id="btn-ext-docs-close" aria-label="Tutup dialog">${svgIcon("x")}</button>
               </div>
               <form id="form-ext-five-docs">
                 <div class="mira-modal-body" style="display:flex;flex-direction:column;gap:10px;">
                   <div style="font-size:13px;font-weight:700;color:var(--bima-navy);">${escHtml(docsRecord.title)}</div>
                   <div class="form-group" style="margin-bottom:0;">
                     <label class="form-label" for="ext-doc-proposal">1. Tautan PDF Proposal Disetujui (https://)</label>
                     <input type="url" class="form-control" id="ext-doc-proposal" value="${escHtml(docsRecord.proposal_pdf_url)}" placeholder="https://drive.google.com/..." />
                   </div>
                   <div class="form-group" style="margin-bottom:0;">
                     <label class="form-label" for="ext-doc-exec-notes">2. Catatan Reviewer Pelaksanaan Kegiatan</label>
                     <textarea class="form-textarea" id="ext-doc-exec-notes" rows="2" placeholder="Salin catatan atau masukan reviewer pelaksanaan dari BIMA...">${escHtml(docsRecord.reviewer_notes_execution)}</textarea>
                   </div>
                   <div class="form-group" style="margin-bottom:0;">
                     <label class="form-label" for="ext-doc-progress">3. Tautan PDF Laporan Kemajuan (https://)</label>
                     <input type="url" class="form-control" id="ext-doc-progress" value="${escHtml(docsRecord.progress_report_pdf_url)}" placeholder="https://drive.google.com/..." />
                   </div>
                   <div class="form-group" style="margin-bottom:0;">
                     <label class="form-label" for="ext-doc-monev">4. Tautan PDF Monev Mandiri (https://)</label>
                     <input type="url" class="form-control" id="ext-doc-monev" value="${escHtml(docsRecord.monev_pdf_url)}" placeholder="https://drive.google.com/..." />
                   </div>
                   <div class="form-group" style="margin-bottom:0;">
                     <label class="form-label" for="ext-doc-final">5. Tautan PDF Laporan Akhir (https://)</label>
                     <input type="url" class="form-control" id="ext-doc-final" value="${escHtml(docsRecord.final_report_pdf_url)}" placeholder="https://drive.google.com/..." />
                   </div>
                 </div>
                 <div class="mira-modal-footer">
                   <button type="button" class="btn btn-outline btn-sm" id="btn-ext-docs-cancel">Batal</button>
                   <button type="button" class="btn btn-gold btn-sm" id="btn-ext-docs-download">${svgIcon("download")} Unduh Berkas Laporan</button>
                   <button type="submit" class="btn btn-primary btn-sm">${svgIcon("save")} Simpan 5 Berkas</button>
                 </div>
               </form>
             </div>
           </div>`
        : ""
    }
  `;

  const rerender = () => renderExternalGrantsPage(container, ctx);

  if (state._extEscHandler && typeof document !== "undefined") {
    document.removeEventListener("keydown", state._extEscHandler);
    state._extEscHandler = null;
  }
  if ((dppmRecord || docsRecord) && typeof document !== "undefined") {
    state._extEscHandler = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        extState.dppmModalKey = null;
        extState.docsModalKey = null;
        document.removeEventListener("keydown", state._extEscHandler);
        state._extEscHandler = null;
        rerender();
      }
    };
    document.addEventListener("keydown", state._extEscHandler);
  }

  container.querySelector("#ext-filter-year")?.addEventListener("change", (e) => {
    extState.yearFilter = e.target.value;
    rerender();
  });
  container.querySelector("#ext-filter-status")?.addEventListener("change", (e) => {
    extState.statusFilter = e.target.value;
    rerender();
  });
  container.querySelector("#ext-filter-source")?.addEventListener("change", (e) => {
    extState.sourceFilter = e.target.value;
    rerender();
  });
  container.querySelector("#ext-filter-search")?.addEventListener("input", (e) => {
    extState.search = e.target.value;
    rerender();
    const inp = container.querySelector("#ext-filter-search");
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });
  container.querySelector("#btn-ext-reset-filter")?.addEventListener("click", () => {
    extState.yearFilter = "all";
    extState.statusFilter = "all";
    extState.sourceFilter = "all";
    extState.search = "";
    rerender();
  });

  container.querySelectorAll("[data-ext-dppm]").forEach((btn) => {
    btn.addEventListener("click", () => {
      extState.dppmModalKey = btn.getAttribute("data-ext-dppm");
      rerender();
      container.querySelector("#btn-ext-dppm-close")?.focus();
    });
  });
  container.querySelectorAll("[data-ext-docs]").forEach((btn) => {
    btn.addEventListener("click", () => {
      extState.docsModalKey = btn.getAttribute("data-ext-docs");
      rerender();
      container.querySelector("#ext-doc-proposal")?.focus();
    });
  });

  const closeModals = () => {
    extState.dppmModalKey = null;
    extState.docsModalKey = null;
    rerender();
  };
  container.querySelector("#btn-ext-dppm-close")?.addEventListener("click", closeModals);
  container.querySelector("#btn-ext-dppm-ok")?.addEventListener("click", closeModals);
  container.querySelector("#ext-dppm-backdrop")?.addEventListener("click", (e) => {
    if (e.target?.id === "ext-dppm-backdrop") closeModals();
  });
  container.querySelector("#btn-ext-docs-close")?.addEventListener("click", closeModals);
  container.querySelector("#btn-ext-docs-cancel")?.addEventListener("click", closeModals);
  container.querySelector("#ext-docs-backdrop")?.addEventListener("click", (e) => {
    if (e.target?.id === "ext-docs-backdrop") closeModals();
  });

  const saveDocsFromModal = async (downloadToo = false) => {
    if (!docsRecord) return;
    const vals = {
      proposal_pdf_url: container.querySelector("#ext-doc-proposal")?.value?.trim() || "",
      reviewer_notes_execution: container.querySelector("#ext-doc-exec-notes")?.value?.trim() || "",
      progress_report_pdf_url: container.querySelector("#ext-doc-progress")?.value?.trim() || "",
      monev_pdf_url: container.querySelector("#ext-doc-monev")?.value?.trim() || "",
      final_report_pdf_url: container.querySelector("#ext-doc-final")?.value?.trim() || "",
    };
    for (const urlKey of ["proposal_pdf_url", "progress_report_pdf_url", "monev_pdf_url", "final_report_pdf_url"]) {
      const check = validateHttpsDocUrl(vals[urlKey]);
      if (!check.ok) {
        onToast(check.error, true);
        return;
      }
      vals[urlKey] = check.url;
    }

    const updatedRec = normalizeExternalRecord({ ...docsRecord, ...vals });
    const saved = loadSavedExternalGrants(userHash);
    const nextList = [updatedRec, ...saved.filter((it) => it.external_key !== updatedRec.external_key)];
    saveLecturerExternalGrants(userHash, nextList);

    const reportPayload = buildExternalGrantReportPayload({
      mode: "documents_update",
      record: updatedRec,
      lecturer,
    });

    try {
      const resp = await fetch("/api/local/save-external-grant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ report: reportPayload }),
      });
      if (resp.ok) {
        onToast("5 berkas pelaksanaan tersimpan & disinkronkan ke server lokal LP2M.");
      } else {
        onToast("5 berkas pelaksanaan tersimpan pada sesi perangkat ini.");
      }
    } catch {
      onToast("5 berkas pelaksanaan tersimpan pada sesi perangkat ini.");
    }

    if (downloadToo && typeof downloadJson === "function") {
      downloadJson(`mira_hibah_eksternal_${lecturer.profile.key}.json`, reportPayload);
      onToast("Berkas laporan kelengkapan berhasil diunduh untuk Admin LP2M.");
    }
    extState.docsModalKey = null;
    rerender();
  };

  container.querySelector("#form-ext-five-docs")?.addEventListener("submit", (e) => {
    e.preventDefault();
    saveDocsFromModal(false);
  });
  container.querySelector("#btn-ext-docs-download")?.addEventListener("click", () => {
    saveDocsFromModal(true);
  });

  const syncNonBimaForm = () => {
    extState.form = {
      source_type: container.querySelector("#nb-source-type")?.value || "brin",
      domain: container.querySelector("#nb-domain")?.value || "research",
      fiscal_year: Number(container.querySelector("#nb-fiscal-year")?.value || new Date().getFullYear()),
      scheme_name: container.querySelector("#nb-scheme-name")?.value?.trim() || "",
      funding_status: container.querySelector("#nb-funding-status")?.value || "funded",
      title: container.querySelector("#nb-title")?.value?.trim() || "",
      members_text: container.querySelector("#nb-members")?.value?.trim() || "",
      approved_amount: container.querySelector("#nb-amount")?.value?.trim() || "",
      contract_number: container.querySelector("#nb-contract-number")?.value?.trim() || "",
      decree_or_contract_pdf_url: container.querySelector("#nb-contract-url")?.value?.trim() || "",
      proposal_pdf_url: container.querySelector("#nb-proposal-url")?.value?.trim() || "",
      final_report_pdf_url: container.querySelector("#nb-final-url")?.value?.trim() || "",
    };
  };

  const buildValidatedNonBimaRecord = () => {
    syncNonBimaForm();
    const f = extState.form;
    if (f.title.length < 5) {
      throw new Error("Judul hibah eksternal minimal 5 karakter.");
    }
    if (!f.scheme_name) {
      throw new Error("Nama skema / program hibah wajib diisi.");
    }
    for (const uKey of ["decree_or_contract_pdf_url", "proposal_pdf_url", "final_report_pdf_url"]) {
      const chk = validateHttpsDocUrl(f[uKey]);
      if (!chk.ok) throw new Error(chk.error);
      f[uKey] = chk.url;
    }
    const members = f.members_text
      .split(/[;\r\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((name) => ({ name, role: "member" }));
    const amount = parseCurrencyIdr(f.approved_amount);

    return normalizeExternalRecord({
      external_key: `ext_${f.source_type}_${f.fiscal_year}_${Date.now().toString(36)}`,
      source_type: f.source_type,
      domain: f.domain,
      fiscal_year: f.fiscal_year,
      scheme_name: f.scheme_name,
      title: f.title,
      leader_key: lecturer?.profile?.key || "",
      leader_name: lecturer?.profile?.display_name || lecturer?.profile?.name || "",
      members,
      funding_status: f.funding_status,
      proposed_amount: amount,
      approved_amount: amount,
      contract_number: f.contract_number,
      decree_or_contract_pdf_url: f.decree_or_contract_pdf_url,
      proposal_pdf_url: f.proposal_pdf_url,
      final_report_pdf_url: f.final_report_pdf_url,
      verification_status: "pending",
    });
  };

  const handleNonBimaSave = async (downloadToo = false) => {
    try {
      const rec = buildValidatedNonBimaRecord();
      const saved = loadSavedExternalGrants(userHash);
      saveLecturerExternalGrants(userHash, [rec, ...saved]);
      const reportPayload = buildExternalGrantReportPayload({
        mode: "non_bima_report",
        record: rec,
        lecturer,
      });

      try {
        const resp = await fetch("/api/local/save-external-grant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ report: reportPayload }),
        });
        if (resp.ok) {
          onToast("Laporan hibah Non-BIMA tersimpan & terkirim ke server lokal LP2M.");
        } else {
          onToast("Laporan hibah Non-BIMA tersimpan pada sesi perangkat ini.");
        }
      } catch {
        onToast("Laporan hibah Non-BIMA tersimpan pada sesi perangkat ini.");
      }

      if (downloadToo && typeof downloadJson === "function") {
        downloadJson(`mira_hibah_eksternal_${lecturer.profile.key}.json`, reportPayload);
        onToast("Berkas laporan hibah Non-BIMA berhasil diunduh untuk Admin LP2M.");
      }

      extState.form = {
        ...extState.form,
        scheme_name: "",
        title: "",
        members_text: "",
        approved_amount: "",
        contract_number: "",
        decree_or_contract_pdf_url: "",
        proposal_pdf_url: "",
        final_report_pdf_url: "",
      };
      rerender();
    } catch (err) {
      onToast(err.message, true);
    }
  };

  container.querySelector("#form-non-bima-grant")?.addEventListener("submit", (e) => {
    e.preventDefault();
    handleNonBimaSave(false);
  });
  container.querySelector("#btn-nb-download-report")?.addEventListener("click", () => {
    handleNonBimaSave(true);
  });

  if (isAdminView) {
    container.querySelector("#btn-ext-export-xls")?.addEventListener("click", () => {
      const headers = [
        "Sumber",
        "Tahun",
        "Bidang",
        "Judul",
        "Ketua",
        "Skema",
        "Dana Disetujui (Rp)",
        "Status Pendanaan",
        "Kelengkapan 5 Berkas",
        "Verifikasi LP2M",
        "Nomor Kontrak",
        "Catatan DPPM",
      ];
      const rows = filtered.map((r) => {
        const comp = computeExternalCompletion(r);
        return [
          EXTERNAL_SOURCE_LABELS[r.source_type] || r.source_type,
          String(r.fiscal_year || ""),
          r.domain === "pkm" ? "PkM" : "Penelitian",
          r.title || "",
          r.leader_name || "-",
          r.scheme_name || "-",
          String(Math.round(Number(r.approved_amount || 0))),
          EXTERNAL_STATUS_LABELS[r.funding_status] || r.funding_status,
          `${comp.score}/5`,
          EXTERNAL_VERIFICATION_LABELS[r.verification_status] || r.verification_status,
          r.contract_number || "-",
          r.reviewer_notes_dppm || "-",
        ];
      });
      downloadExcelXmlTable({
        filename: `Rekap_Hibah_Eksternal_MIRA_${new Date().toISOString().slice(0, 10)}.xls`,
        sheetName: "Hibah_Eksternal",
        headers,
        rows,
      });
      onToast(`Rekap Hibah Eksternal (${filtered.length} baris) diekspor ke Excel (.xls).`);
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
          const resp = await fetch("/api/local/import-bima-excel", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ mode, filename: file.name, content_base64, apply: false }),
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data.ok) {
            throw new Error(data?.error || "Pratinjau impor Excel BIMA gagal.");
          }
          state.admBimaLocalPreview = {
            mode,
            filename: file.name,
            content_base64,
            summary: data.summary || {},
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
            "Untuk impor file Excel .xlsx/.xls langsung ke database, jalankan BUKA_MIRA_WEB.bat atau Back-Office LP2M.";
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
        const resp = await fetch("/api/local/import-bima-excel", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode: lp.mode,
            filename: lp.filename,
            content_base64: lp.content_base64,
            apply: true,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.ok) {
          throw new Error(data?.error || "Gagal menyimpan impor BIMA ke database.");
        }
        state.admBimaLocalPreview = { ...lp, content_base64: "", summary: data.summary || lp.summary };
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
  }
}
