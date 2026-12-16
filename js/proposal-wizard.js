/**
 * MIRA Web 4-Step Proposal Wizard (#/usulan).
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
import { bindTimelineWidgetHandlers, renderTimelineWidgetHtml } from "./timeline-widget.js";
import {
  SDG_OPTIONS,
  evaluateLeaderOutputArrears,
  loadCycleSchedule,
  loadOutputLinkSubmissions,
  loadWorkflowSubmissions,
  parseScheduleTargetYear,
  resolveActiveScheduleGates,
  resolveProjectOutputStatus,
  syncWorkflowToLocalServer,
  updateCoLecturerApproval,
  upsertWorkflowSubmission,
} from "./workflow-store.js";

export const PROPOSAL_DRAFTS_KEY_PREFIX = "mira_proposal_drafts_v1:";
export const PROPOSAL_SCHEMA_VERSION = "1.0";
export const PROPOSAL_SUBMISSION_KIND = "mira_proposal_submission";

export const MIRA_SCHEME_GROUPS = {
  research: [
    {
      code: "PP",
      name: "Penelitian Pemula (PP)",
      label: "Penelitian Pemula (PP)",
      domain: "research",
      target_output: "Laporan penelitian, jurnal nasional terakreditasi Sinta 5-6",
      max_budget_idr: 2000000,
      default_output_type: "Jurnal Nasional Terakreditasi SINTA 5–6",
    },
    {
      code: "PM",
      name: "Penelitian Madya (PM)",
      label: "Penelitian Madya (PM)",
      domain: "research",
      target_output: "Laporan penelitian, jurnal nasional terakreditasi Sinta 3-4",
      max_budget_idr: 3000000,
      default_output_type: "Jurnal Nasional Terakreditasi SINTA 3–4",
    },
    {
      code: "PPK",
      name: "Penelitian Peningkatan Kompetensi (PPK)",
      label: "Penelitian Peningkatan Kompetensi (PPK)",
      domain: "research",
      target_output: "Laporan penelitian, jurnal nasional terakreditasi Sinta 1-2, Jurnal Internasional Terindeks DOAJ, Jurnal Internasional Bereputasi Scopus/WoS",
      max_budget_idr: 4000000,
      default_output_type: "Jurnal Nasional Terakreditasi SINTA 1–2",
    },
    {
      code: "PKI",
      name: "Penelitian Kolaborasi Internasional (PKI)",
      label: "Penelitian Kolaborasi Internasional (PKI)",
      domain: "research",
      target_output: "Laporan penelitian, Jurnal Internasional Bereputasi Scopus/WoS, MoU/MoA Kolaborasi",
      max_budget_idr: 12500000,
      default_output_type: "Jurnal Internasional Bereputasi (Scopus Q1)",
    },
  ],
  pkm: [
    {
      code: "PKMP",
      name: "Program Kemitraan Masyarakat Pemula (PKMP)",
      label: "Program Kemitraan Masyarakat Pemula (PKMP)",
      domain: "pkm",
      target_output: "Laporan pengabdian",
      max_budget_idr: 1500000,
      default_output_type: "Teknologi Tepat Guna / Produk Terapan Mitra",
    },
    {
      code: "PKM",
      name: "Program Kemitraan Masyarakat (PKM)",
      label: "Program Kemitraan Masyarakat (PKM)",
      domain: "pkm",
      target_output: "Laporan pengabdian, jurnal nasional terakreditasi Sinta 1-6",
      max_budget_idr: 2000000,
      default_output_type: "Jurnal Nasional Terakreditasi SINTA 3–4",
    },
    {
      code: "PKMI",
      name: "PKM Kolaborasi Internasional (PKMI)",
      label: "PKM Kolaborasi Internasional (PKMI)",
      domain: "pkm",
      target_output: "Laporan pengabdian, jurnal internasional pengabdian masyarakat",
      max_budget_idr: 7500000,
      default_output_type: "Jurnal Internasional / Open Access (DOAJ)",
    },
  ],
};

export const STANDARD_INSTITUTIONAL_ROADMAPS = [
  { code: "RM-ITB-ASIA-01", title: "Transformasi Digital, Kecerdasan Buatan & Sistem Informasi Cerdas" },
  { code: "RM-ITB-ASIA-02", title: "Kewirausahaan Inovatif, Penguatan UMKM & Ekonomi Kreatif" },
  { code: "RM-ITB-ASIA-03", title: "Tata Kelola Bisnis, Keuangan Berkelanjutan & Akuntansi Digital" },
  { code: "RM-ITB-ASIA-04", title: "Desain Komunikasi Visual, Industri Kreatif & Budaya Lokal" },
  { code: "RM-ITB-ASIA-05", title: "Pemberdayaan Masyarakat, Desa Digital & Ketahanan Sosial-Ekonomi" },
  { code: "RM-ITB-ASIA-06", title: "Pendidikan Tinggi Adaptif, Literasi Digital & Pengembangan SDM" },
  { code: "RM-ITB-ASIA-07", title: "Teknologi Hijau, Lingkungan & Pembangunan Berkelanjutan (SDGs)" },
];

export function getSchemesForDomain(catalog = null, domain = "research") {
  const dom = String(domain || "research").toLowerCase() === "pkm" ? "pkm" : "research";
  const fromCat = catalog?.scheme_groups?.[dom];
  if (Array.isArray(fromCat) && fromCat.length > 0) return fromCat;
  return MIRA_SCHEME_GROUPS[dom] || [];
}

export function getSchemeByCode(catalog = null, domain = "research", schemeCode = "") {
  const list = getSchemesForDomain(catalog, domain);
  const codeUp = String(schemeCode || "").trim().toUpperCase();
  return list.find((s) => String(s.code || "").toUpperCase() === codeUp) || list[0] || null;
}

export function getInstitutionalRoadmaps(catalog = null) {
  const fromCat = catalog?.institutional_roadmaps;
  if (Array.isArray(fromCat) && fromCat.length > 0) return fromCat;
  return STANDARD_INSTITUTIONAL_ROADMAPS;
}

export function getPartnerDirectory(catalog = null) {
  return Array.isArray(catalog?.partners) ? catalog.partners : [];
}

export const DEFAULT_FACULTY_PRODI_MAP = {
  "Fakultas Teknologi dan Desain": [
    "Teknik Informatika",
    "Sistem Komputer",
    "Desain Komunikasi Visual",
  ],
  "Fakultas Ekonomi dan Bisnis": [
    "Akuntansi",
    "Manajemen",
  ],
  "Magister Manajemen": [
    "Magister Manajemen",
  ],
};

export const PARTNER_LEVEL_OPTIONS = ["Nasional", "Internasional"];
export const PARTNER_TYPE_OPTIONS = [
  "Universitas / Politeknik",
  "Industri / Perusahaan",
  "Instansi Pemerintah",
  "Sekolah",
  "Komunitas / Yayasan / UMKM",
];

export function getFacultyProdiMap(catalog = null) {
  const fromCat = catalog?.faculty_prodi_map;
  if (fromCat && typeof fromCat === "object" && Object.keys(fromCat).length > 0) {
    return fromCat;
  }
  return DEFAULT_FACULTY_PRODI_MAP;
}

export function resolveLecturerFacultyProdi(lecturerProfile = null, catalog = null) {
  const map = getFacultyProdiMap(catalog);
  const rawFac = String(lecturerProfile?.fakultas || "").trim();
  const rawProdi = String(lecturerProfile?.prodi || "").trim();
  const facLow = rawFac.toLowerCase();
  const prodiLow = rawProdi.toLowerCase();

  let faculty = "";
  if (facLow.includes("pascasarjana") || facLow.includes("magister") || prodiLow.includes("magister")) {
    faculty = "Magister Manajemen";
  } else if (
    facLow === "ftd" ||
    facLow.includes("teknologi") ||
    facLow.includes("desain") ||
    prodiLow.includes("informatika") ||
    prodiLow.includes("sistem komputer") ||
    prodiLow.includes("desain")
  ) {
    faculty = "Fakultas Teknologi dan Desain";
  } else if (
    facLow === "feb" ||
    facLow.includes("ekonomi") ||
    facLow.includes("bisnis") ||
    prodiLow.includes("akuntansi") ||
    prodiLow.includes("manajemen")
  ) {
    faculty = "Fakultas Ekonomi dan Bisnis";
  }

  if (!faculty || !Array.isArray(map[faculty])) {
    return { faculty: "", prodi: "" };
  }
  const prodiChoices = map[faculty];
  if (faculty === "Magister Manajemen") {
    return { faculty, prodi: prodiChoices[0] || "Magister Manajemen" };
  }
  const cleanProdi = rawProdi.replace(/\s*\([^)]*\)\s*/g, "").trim().toLowerCase();
  const matchedProdi =
    prodiChoices.find((p) => p.toLowerCase() === cleanProdi) ||
    prodiChoices.find((p) => cleanProdi && p.toLowerCase().includes(cleanProdi)) ||
    "";
  return { faculty, prodi: matchedProdi };
}

export function getScienceTaxonomyList(catalog = null) {
  return Array.isArray(catalog?.science_taxonomy) ? catalog.science_taxonomy : [];
}

export function resolveExcelTaxonomyOptions(catalog = null, selectedRumpun = "", selectedPohon = "") {
  const rows = getScienceTaxonomyList(catalog);
  const rumpunList = Array.from(new Set(rows.map((r) => String(r?.rumpun || "").trim()).filter(Boolean)));
  const pohonList = selectedRumpun
    ? Array.from(
        new Set(
          rows
            .filter((r) => String(r?.rumpun || "").trim() === selectedRumpun)
            .map((r) => String(r?.pohon || "").trim())
            .filter(Boolean)
        )
      )
    : [];
  const cabangList =
    selectedRumpun && selectedPohon
      ? Array.from(
          new Set(
            rows
              .filter(
                (r) =>
                  String(r?.rumpun || "").trim() === selectedRumpun &&
                  String(r?.pohon || "").trim() === selectedPohon
              )
              .map((r) => String(r?.cabang || "").trim())
              .filter(Boolean)
          )
        )
      : [];
  return { rows, rumpunList, pohonList, cabangList };
}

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

const SVG_ICON_PATHS = {
  home: '<path d="M3 9.5L12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  "file-text": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><line x1="8" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="13" y2="15"/>',
  scale: '<line x1="12" y1="3" x2="12" y2="21"/><path d="M5 7h14"/><path d="M3 14l3-7 3 7a3 3 0 0 1-6 0z"/><path d="M15 14l3-7 3 7a3 3 0 0 1-6 0z"/><line x1="8" y1="21" x2="16" y2="21"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="M11 12l9-9"/><path d="M16 7l3 3"/>',
  "log-out": '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
  menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
  printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  "external-link": '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  "check-circle": '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
  "alert-triangle": '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
  beaker: '<path d="M9 3h6"/><path d="M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3"/>',
  globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  bell: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
};

export function svgIcon(name, cls = "ui-icon") {
  const path = SVG_ICON_PATHS[name] || SVG_ICON_PATHS["file-text"];
  return `<svg class="${escHtml(cls)}" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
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

export function safePdfHref(url) {
  const s = String(url ?? "").trim();
  if (!s) return null;
  if (/^\/api\/local\/files\/[a-zA-Z0-9_-]+\.pdf$/i.test(s)) {
    return s;
  }
  if (/^data:application\/pdf;base64,[a-zA-Z0-9+/=]+$/i.test(s)) {
    return s;
  }
  return safeHref(s);
}

export function renderPdfOpenActionHtml(url, label = "Buka PDF", extraCls = "btn btn-outline btn-sm") {
  const safeUrl = safePdfHref(url);
  if (!safeUrl) return "";
  if (safeUrl.toLowerCase().startsWith("data:application/pdf;base64,")) {
    return `<button type="button" class="${escHtml(extraCls)}" data-open-pdf-data="${escHtml(safeUrl)}">${svgIcon("external-link")} ${escHtml(label)}</button>`;
  }
  return `<a class="${escHtml(extraCls)}" href="${escHtml(safeUrl)}" target="_blank" rel="noopener noreferrer">${svgIcon("external-link")} ${escHtml(label)}</a>`;
}

export function bindPdfOpenHandlers(container) {
  if (!container || typeof container.querySelectorAll !== "function") return;
  container.querySelectorAll("[data-open-pdf-data]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const dataUrl = String(btn.getAttribute("data-open-pdf-data") || "").trim();
      const b64 = dataUrl.includes(",") ? dataUrl.split(",", 2)[1] : "";
      if (!b64) return;
      try {
        const binStr = globalThis.atob(b64);
        const bytes = new Uint8Array(binStr.length);
        for (let i = 0; i < binStr.length; i += 1) bytes[i] = binStr.charCodeAt(i);
        const blob = new globalThis.Blob([bytes], { type: "application/pdf" });
        const blobUrl = globalThis.URL.createObjectURL(blob);
        const win = typeof globalThis.open === "function" ? globalThis.open(blobUrl, "_blank") : null;
        if (!win && typeof document !== "undefined") {
          const a = document.createElement("a");
          a.href = blobUrl;
          a.download = "dokumen_mira.pdf";
          document.body?.appendChild(a);
          a.click();
          a.remove();
        }
        setTimeout(() => globalThis.URL?.revokeObjectURL?.(blobUrl), 60000);
      } catch {
        // ignore invalid base64
      }
    });
  });
}

export async function uploadPdfAttachmentFile(file, submissionId = "sub", docType = "proposal") {
  if (!file) throw new Error("Pilih berkas PDF terlebih dahulu.");
  const fname = String(file.name || "").trim();
  const mime = String(file.type || "").trim().toLowerCase();
  if (!fname.toLowerCase().endsWith(".pdf") || (mime && mime !== "application/pdf")) {
    throw new Error("Format berkas tidak valid. Hanya file PDF (.pdf) yang diperbolehkan.");
  }
  if (!file.size || file.size <= 0) {
    throw new Error("Berkas PDF kosong (0 byte).");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("Ukuran berkas PDF maksimal 10 MB.");
  }
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (bytes.length < 5 || bytes[0] !== 0x25 || bytes[1] !== 0x50 || bytes[2] !== 0x44 || bytes[3] !== 0x46 || bytes[4] !== 0x2d) {
    throw new Error("Berkas bukan file PDF yang sah (header %PDF- tidak ditemukan).");
  }
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const b64 = globalThis.btoa(bin);
  const res = await syncWorkflowToLocalServer("/api/local/upload-pdf", {
    submission_id: submissionId || "sub",
    doc_type: docType,
    filename: fname,
    content_base64: b64,
  });
  if (res?.synced && res?.file_url) {
    return { ok: true, url: res.file_url, name: fname, size: file.size };
  }
  if (res?.status && res.status >= 400) {
    throw new Error(res.error || "Server menolak unggahan berkas PDF.");
  }
  if (file.size > 300 * 1024) {
    throw new Error(
      "Mode statis tanpa server lokal membatasi unggahan PDF maksimal 300 KB agar penyimpanan browser tidak penuh. Kompres PDF <= 300 KB atau jalankan server lokal MIRA."
    );
  }
  return { ok: true, url: `data:application/pdf;base64,${b64}`, name: fname, size: file.size };
}

export function formatIdr(val) {
  const n = Math.round(Number(val || 0));
  if (!Number.isFinite(n)) return "Rp0";
  return `Rp${n.toLocaleString("id-ID")}`;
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

function normQuotaName(name) {
  return String(name || "")
    .toLowerCase()
    .replace(/\b(?:prof|dr|ir|drs|dra|h|hj)\.?\s+/g, "")
    .replace(/,\s*(?:s\.[a-z.]+|m\.[a-z.]+|ph\.d|se|mm|mt|m\.kom|s\.kom|s\.e\.|m\.m\.|s\.pd|m\.pd).*$/gi, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveLecturerKeyForQuota(personObj, catalog = null) {
  if (!personObj) return "";
  if (typeof personObj === "string") return personObj.trim();
  if (personObj.key) return String(personObj.key).trim();
  const dir = catalog?.lecturers_directory || [];
  const sid = String(personObj.sinta_id || "").trim();
  if (sid) {
    const bySinta = dir.find((l) => String(l.sinta_id || "").trim() === sid);
    if (bySinta?.key) return String(bySinta.key);
  }
  const nn = normQuotaName(personObj.name || personObj.display_name || "");
  if (nn) {
    const byName = dir.find((l) => normQuotaName(l.name) === nn);
    if (byName?.key) return String(byName.key);
  }
  if (personObj.person_id != null) return `pid:${personObj.person_id}`;
  return "";
}

export function getLecturerQuotaFromUsage(quotaUsage, lecturerKeyOrObj, catalog = null) {
  const key = resolveLecturerKeyForQuota(lecturerKeyOrObj, catalog);
  const rec = (key && quotaUsage?.by_key?.[key]) || { leader: 0, member: 0 };
  const leaderMax = Number(quotaUsage?.leader_max ?? 1);
  const memberMax = Number(quotaUsage?.member_max ?? 2);
  const leaderUsed = Number(rec.leader || 0);
  const memberUsed = Number(rec.member || 0);
  return {
    key,
    leader_used: leaderUsed,
    leader_max: leaderMax,
    member_used: memberUsed,
    member_max: memberMax,
    can_be_leader: leaderMax <= 0 || leaderUsed < leaderMax,
    can_be_member: memberMax <= 0 || memberUsed < memberMax,
  };
}

export function computeCallQuotaUsage(catalog = {}, drafts = [], grantCall = null, excludeDraftId = null) {
  const gc = grantCall || {};
  const gcId = gc.id != null ? Number(gc.id) : null;
  const gcCode = String(gc.code || "").trim();
  const leaderMax = Number(gc.max_leader_proposals ?? 1);
  const memberMax = Number(gc.max_member_proposals ?? 2);

  const byKey = {};
  const addRole = (key, role) => {
    if (!key) return;
    if (!byKey[key]) byKey[key] = { leader: 0, member: 0 };
    byKey[key][role] += 1;
  };

  const catalogUsage = (gcId != null ? catalog?.quota_usage_by_call?.[String(gcId)] : null) || {};
  for (const [k, counts] of Object.entries(catalogUsage)) {
    byKey[k] = {
      leader: Number(counts?.leader || 0),
      member: Number(counts?.member || 0),
    };
  }

  const excludedStates = new Set(["draft", "rejected", "legacy_imported"]);
  for (const d of drafts || []) {
    if (!d) continue;
    if (excludeDraftId && d.submission_id === excludeDraftId) continue;
    const wf = String(d.workflow_state || "draft").trim().toLowerCase();
    if (excludedStates.has(wf)) continue;

    const dCallId = d.grant_call_id != null && d.grant_call_id !== "" ? Number(d.grant_call_id) : null;
    const dCallCode = String(d.grant_call_code || "").trim();
    const matchesCall = gcId != null && dCallId != null ? dCallId === gcId : Boolean(gcCode && dCallCode === gcCode);
    if (!matchesCall) continue;

    const leaderKey = resolveLecturerKeyForQuota(d.leader, catalog);
    addRole(leaderKey, "leader");

    const seenMembers = new Set();
    for (const mem of d.co_lecturers || []) {
      const mKey = resolveLecturerKeyForQuota(mem, catalog);
      if (!mKey || seenMembers.has(mKey)) continue;
      seenMembers.add(mKey);
      addRole(mKey, "member");
    }
  }

  const result = {
    grant_call_id: gcId,
    grant_call_code: gcCode,
    domain: gc.domain || "research",
    leader_max: leaderMax,
    member_max: memberMax,
    by_key: byKey,
  };
  result.forLecturer = (lecturerKeyOrObj) => getLecturerQuotaFromUsage(result, lecturerKeyOrObj, catalog);
  return result;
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
    draft.lyra_autofill_notice = `ISSN (${lyraResult.issn || "-"}) & Target Luaran Wajib ("${mappedOutput}") telah diisi otomatis dari LYRA.`;
  } else {
    draft.lyra_autofill_notice = `ISSN (${lyraResult.issn || "-"}) telah diisi otomatis dari LYRA.`;
  }
  return draft;
}

export function buildSdgList(sdgPrimary, sdgExtra = [], fallbackList = []) {
  const defaultPrimary = SDG_OPTIONS[3] || "SDG 4 - Pendidikan Berkualitas";
  const rawPrimary = String(sdgPrimary || (Array.isArray(fallbackList) && fallbackList[0]) || defaultPrimary).trim();
  const primary = rawPrimary || defaultPrimary;
  const rawExtras = Array.isArray(sdgExtra) && sdgExtra.length > 0
    ? sdgExtra
    : Array.isArray(fallbackList)
      ? fallbackList.slice(1)
      : [];
  const extras = [];
  const seen = new Set([primary]);
  for (const item of rawExtras) {
    const clean = String(item || "").trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    extras.push(clean);
    if (extras.length >= 3) break;
  }
  return [primary, ...extras];
}

export function createEmptyProposalDraft(grantCall = null, lecturerProfile = null, catalog = null) {
  const gc = grantCall || { id: 1, code: "MIRA-RES-2026-1", domain: "research", min_students: 2, max_budget_idr: 12500000 };
  const rawCode = String(gc.code || "").trim();
  const normalizedCode = rawCode.toUpperCase().startsWith("NOVA-") ? `MIRA-${rawCode.slice(5)}` : rawCode || "MIRA-RES-2026-1";
  const domain = String(gc.domain || "research").toLowerCase() === "pkm" ? "pkm" : "research";
  const defaultScheme = getSchemeByCode(catalog, domain, "");
  const nowYear = new Date().getFullYear();
  const defaultSdg = SDG_OPTIONS[3] || "SDG 4 - Pendidikan Berkualitas";
  const defaultUnitBudget = Math.min(Number(defaultScheme?.max_budget_idr || 2000000), 1500000);
  const resolvedFp = resolveLecturerFacultyProdi(lecturerProfile, catalog);
  return {
    submission_id: `prop_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    step: 1,
    grant_call_id: Number(gc.id),
    grant_call_code: normalizedCode,
    domain,
    scheme_code: defaultScheme?.code || (domain === "pkm" ? "PKMP" : "PP"),
    scheme_name: defaultScheme?.name || "",
    scheme_max_budget_idr: Number(defaultScheme?.max_budget_idr || gc.max_budget_idr || 2000000),
    scheme_target_output: defaultScheme?.target_output || "",
    faculty: resolvedFp.faculty,
    prodi: resolvedFp.prodi,
    institutional_roadmap: "",
    institutional_roadmap_custom: "",
    group_roadmap: "",
    group_name: "",
    title: "",
    abstract_text: "",
    keywords: "",
    rumpun_ilmu: "",
    pohon_ilmu: "",
    cabang_ilmu: "",
    science_taxonomy_label: "",
    rumpun_id: "",
    pohon_id: "",
    science_taxonomy_id: "",
    tkt_level: 3,
    sdg_primary: defaultSdg,
    sdg_extra: [],
    sdg_list: [defaultSdg],
    partner_mode: domain === "pkm" ? "catalog" : "none",
    partner_id: "",
    partner_name: "",
    partner_level: "",
    partner_type: "",
    partner_search: "",
    partner_statement_url: "",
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
      { nim: "", name: "", prodi: resolvedFp.prodi || lecturerProfile?.prodi || "" },
      { nim: "", name: "", prodi: resolvedFp.prodi || lecturerProfile?.prodi || "" },
    ],
    rab_items: [
      {
        category: RAB_CATEGORIES[0],
        item_name: "Bahan Penelitian & Pengolahan Data",
        volume: 1,
        unit: "paket",
        unit_price_idr: defaultUnitBudget,
        notes: "",
      },
    ],
    target_output_type: defaultScheme?.default_output_type || TARGET_OUTPUT_TYPES[5],
    target_journal_title: "",
    target_journal_issn: "",
    lyra_result: null,
    lyra_suggestions: [],
    lyra_autofill_notice: "",
    proposal_pdf_url: "",
    proposal_pdf_name: "",
    proposal_pdf_size: 0,
    commitment_pdf_url: "",
    commitment_pdf_name: "",
    commitment_pdf_size: 0,
    requires_ethical_clearance: false,
    ethical_clearance_pdf_url: "",
    ethical_clearance_pdf_name: "",
    ethical_clearance_pdf_size: 0,
    partner_statement_name: "",
    partner_statement_size: 0,
    integrity_confirmed: false,
    workflow_state: "draft",
    revision_due_at: "",
    revision_notes: "",
    _touched: {},
    _submitAttempted: false,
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

export function validateProposalDraft(draft, grantCall, lyraResultOverride = null, quotaContext = null) {
  const errors = [];
  const warnings = [];
  const fieldErrors = {};
  const stepErrors = { 1: [], 2: [], 3: [], 4: [] };
  const gc = grantCall || {};
  const title = String(draft?.title || "").trim();
  const abs = String(draft?.abstract_text || "").trim();

  const addErr = (step, field, msg) => {
    errors.push(msg);
    if (field && !fieldErrors[field]) fieldErrors[field] = msg;
    if (step && field && !stepErrors[step].includes(field)) stepErrors[step].push(field);
  };

  const isThirdCatalog =
    lyraResultOverride &&
    typeof lyraResultOverride === "object" &&
    ("grant_calls" in lyraResultOverride || "science_taxonomy" in lyraResultOverride || "faculty_prodi_map" in lyraResultOverride);
  const leaderObj = draft?.leader || {};
  const coLecturers = Array.isArray(draft?.co_lecturers) ? draft.co_lecturers : [];
  const catalogRef = quotaContext?.catalog || (isThirdCatalog ? lyraResultOverride : null);
  const leaderTokens = new Set(
    [
      leaderObj?.key ? `key:${String(leaderObj.key).trim()}` : "",
      leaderObj?.person_id != null ? `pid:${leaderObj.person_id}` : "",
      leaderObj?.sinta_id ? `sinta:${String(leaderObj.sinta_id).trim()}` : "",
      normQuotaName(leaderObj?.name) ? `name:${normQuotaName(leaderObj.name)}` : "",
    ].filter(Boolean)
  );

  for (const mem of coLecturers) {
    if (!mem) continue;
    const memTokens = [
      mem?.key ? `key:${String(mem.key).trim()}` : "",
      mem?.person_id != null ? `pid:${mem.person_id}` : "",
      mem?.sinta_id ? `sinta:${String(mem.sinta_id).trim()}` : "",
      normQuotaName(mem?.name) ? `name:${normQuotaName(mem.name)}` : "",
    ].filter(Boolean);
    if (memTokens.some((t) => leaderTokens.has(t))) {
      const overlapName = mem?.name || leaderObj?.name || "Ketua";
      addErr(2, "co_lecturers", `Dosen [${overlapName}] tidak boleh merangkap sebagai Ketua sekaligus Anggota pada usulan yang sama.`);
      break;
    }
  }

  let quotaUsage = null;
  if (quotaContext) {
    if (quotaContext.by_key && quotaContext.leader_max != null) {
      quotaUsage = quotaContext;
    } else if (quotaContext.catalog || quotaContext.drafts) {
      quotaUsage = computeCallQuotaUsage(
        quotaContext.catalog || {},
        quotaContext.drafts || [],
        gc,
        draft?.submission_id || null
      );
    }
  }

  if (quotaUsage) {
    const leaderRef = quotaContext?.lecturer?.profile || leaderObj;
    const leaderQ = getLecturerQuotaFromUsage(quotaUsage, leaderRef, catalogRef);
    const leaderLabel = leaderRef?.display_name || leaderRef?.name || leaderObj?.name || leaderQ.key || "Ketua";
    if (leaderQ.leader_max > 0 && leaderQ.leader_used >= leaderQ.leader_max) {
      addErr(
        1,
        "quota_leader",
        `Kuota Ketua untuk [${leaderLabel}] pada gelombang [${gc.code || "-"}] sudah penuh (${leaderQ.leader_used}/${leaderQ.leader_max} usulan aktif).`
      );
      if (!stepErrors[2].includes("quota_leader")) stepErrors[2].push("quota_leader");
    }

    for (const mem of coLecturers) {
      const memQ = getLecturerQuotaFromUsage(quotaUsage, mem, catalogRef);
      if (memQ.member_max > 0 && memQ.member_used >= memQ.member_max) {
        addErr(
          2,
          "co_lecturers",
          `Kuota Anggota untuk [${mem?.name || memQ.key || "Dosen"}] pada gelombang [${gc.code || "-"}] sudah penuh (${memQ.member_used}/${memQ.member_max} usulan aktif).`
        );
      }
    }
  }

  const effDomain = String(draft?.domain || gc.domain || "research").toLowerCase() === "pkm" ? "pkm" : "research";
  const selectedScheme = getSchemeByCode(catalogRef, effDomain, draft?.scheme_code);
  const effRoadmap =
    draft?.institutional_roadmap === "__OTHER__"
      ? String(draft?.institutional_roadmap_custom || "").trim()
      : String(draft?.institutional_roadmap || "").trim();

  if (!String(draft?.scheme_code || selectedScheme?.code || "").trim()) {
    addErr(1, "scheme_code", "Skema hibah terkelompok wajib dipilih.");
  }
  if (!String(draft?.faculty || "").trim()) {
    addErr(1, "faculty", "Fakultas wajib dipilih.");
  }
  if (!String(draft?.prodi || "").trim()) {
    addErr(1, "prodi", "Program Studi wajib dipilih.");
  }
  if (title.length < 15) addErr(1, "title", "Judul usulan minimal 15 karakter.");
  if (abs.length < 50) addErr(1, "abstract_text", "Ringkasan / abstrak usulan minimal 50 karakter.");
  const hasExcelTax =
    Boolean(String(draft?.rumpun_ilmu || "").trim()) &&
    Boolean(String(draft?.pohon_ilmu || "").trim()) &&
    Boolean(String(draft?.cabang_ilmu || "").trim());
  if (!hasExcelTax && !draft?.science_taxonomy_id) {
    addErr(1, "science_taxonomy_id", "Taksonomi keilmuan 3-tingkat (Rumpun, Pohon, dan Cabang Ilmu) wajib dipilih.");
  }
  if (!String(draft?.keywords || "").trim()) {
    addErr(1, "keywords", "Kata kunci usulan wajib diisi.");
  }
  const tktVal = Number(draft?.tkt_level);
  if (!Number.isFinite(tktVal) || tktVal < 1 || tktVal > 9) {
    addErr(1, "tkt_level", "Target TKT wajib diisi pada skala 1–9.");
  }
  if (!String(draft?.sdg_primary || "").trim()) {
    addErr(1, "sdg_primary", "SDG Utama wajib dipilih.");
  }
  if (!effRoadmap) addErr(1, "institutional_roadmap", "Roadmap Institut ITB Asia Malang wajib dipilih atau diisi.");

  const pMode = String(draft?.partner_mode || (String(draft?.partner_name || "").trim() ? "catalog" : "none")).trim().toLowerCase();
  if (pMode === "custom") {
    if (!String(draft?.partner_name || "").trim()) {
      addErr(1, "partner_name", "Nama Mitra Baru wajib diisi.");
    }
    if (!String(draft?.partner_level || "").trim()) {
      addErr(1, "partner_level", "Tingkat Mitra Baru (Nasional/Internasional) wajib dipilih.");
    }
    if (!String(draft?.partner_type || "").trim()) {
      addErr(1, "partner_type", "Jenis Mitra Baru wajib dipilih.");
    }
    if (!safePdfHref(draft?.partner_statement_url)) {
      addErr(1, "partner_statement_url", "Mitra baru wajib mengunggah file PDF Surat Pernyataan Mitra (.pdf).");
    }
  } else if (Number(gc.requires_partner) === 1 && !String(draft?.partner_name || "").trim()) {
    addErr(1, "partner_name", "Skema PkM mensyaratkan Mitra Sasaran wajib dipilih dari Data KERMA atau ditambahkan.");
  }

  const validStudents = (draft?.students || []).filter(
    (s) => String(s?.nim || "").trim() && String(s?.name || "").trim()
  );
  const minStu = Math.max(2, Number(gc.min_students || 2));
  if (validStudents.length < minStu) {
    addErr(2, "students", `Minimal ${minStu} mahasiswa aktif (NIM & Nama lengkap wajib diisi; baru ${validStudents.length}).`);
  }

  const rabItems = draft?.rab_items || [];
  if (rabItems.length === 0) addErr(3, "rab_items", "RAB wajib memiliki minimal 1 item anggaran.");
  let positiveItemCount = 0;
  for (let i = 0; i < rabItems.length; i += 1) {
    const it = rabItems[i];
    const vol = Number(it?.volume || 0);
    const price = Number(it?.unit_price_idr || 0);
    const sub = Math.round(vol * price);
    if (!String(it?.item_name || "").trim() || vol <= 0 || price <= 0 || sub <= 0) {
      addErr(3, "rab_items", `Item RAB #${i + 1} wajib memiliki uraian, volume > 0, dan harga satuan > Rp0.`);
    } else {
      positiveItemCount += 1;
    }
  }
  const totalRab = computeRabTotal(rabItems);
  const maxBudget = Number(draft?.scheme_max_budget_idr || selectedScheme?.max_budget_idr || gc.max_budget_idr || 0);
  if (totalRab <= 0 || positiveItemCount === 0) {
    addErr(3, "rab_items", "Minimal 1 item RAB dengan subtotal > Rp0 dan total RAB > Rp0.");
  }
  if (maxBudget > 0 && totalRab > maxBudget) {
    addErr(
      3,
      "rab_items",
      `Total RAB (${formatIdr(totalRab)}) melebihi pagu maksimal skema ${selectedScheme?.label || ""} (${formatIdr(maxBudget)}). Kurangi rincian anggaran.`
    );
  }

  if (!String(draft?.target_output_type || "").trim()) {
    addErr(4, "target_output_type", "Target Luaran Wajib harus dipilih.");
  }
  const lyraRes = (!isThirdCatalog && lyraResultOverride) || draft?.lyra_result || null;
  if (!String(draft?.target_journal_title || "").trim()) {
    addErr(4, "lyra", "Nama Jurnal Target Publikasi wajib diisi.");
  } else if (lyraRes?.discontinued || String(lyraRes?.scopus_status || "").toLowerCase() === "discontinued") {
    addErr(4, "lyra", "DISCONTINUED_BLOCK — DIBLOKIR LYRA GATE: Jurnal target berstatus Scopus DISCONTINUED. Pilih jurnal lain yang aktif.");
  } else if (!lyraRes?.checked && String(draft?.target_journal_title || draft?.target_journal_issn || "").trim()) {
    warnings.push("Disarankan menjalankan 'Cek Mutu di LYRA' sebelum mengirim usulan.");
  }

  if (!safePdfHref(draft?.proposal_pdf_url)) {
    addErr(4, "proposal_pdf_url", "Berkas PDF Proposal (.pdf) wajib diunggah.");
  }
  if (!safePdfHref(draft?.commitment_pdf_url)) {
    addErr(4, "commitment_pdf_url", "Berkas PDF Surat Pernyataan Ketua (.pdf) wajib diunggah.");
  }
  if (draft?.requires_ethical_clearance && !safePdfHref(draft?.ethical_clearance_pdf_url)) {
    addErr(4, "ethical_clearance_pdf_url", "Berkas PDF Ethical Clearance (.pdf) wajib diunggah bila checkbox Ethical Clearance dicentang.");
  }
  if (!draft?.integrity_confirmed) {
    addErr(4, "integrity_confirmed", "Checklist pernyataan kesanggupan dan integritas usulan wajib dicentang.");
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    fieldErrors,
    stepErrors,
    total_rab: totalRab,
    max_budget: maxBudget,
    valid_students: validStudents.length,
  };
}

export function validateWizardStep(stepNum, draft, catalogOrOpts = {}, lecturer = null) {
  const step = Number(stepNum || 1);
  const isOptsObj = Boolean(
    catalogOrOpts &&
      typeof catalogOrOpts === "object" &&
      ("currentGc" in catalogOrOpts || "quotaCtx" in catalogOrOpts)
  );
  const catalog = isOptsObj ? catalogOrOpts.catalog || {} : catalogOrOpts || {};
  const explicitGc = isOptsObj ? catalogOrOpts.currentGc || null : null;
  const gc =
    explicitGc ||
    (catalog?.grant_calls || []).find((g) => Number(g.id) === Number(draft?.grant_call_id)) ||
    (catalog?.grant_calls || []).find((g) => String(g.domain || "").toLowerCase() === String(draft?.domain || "").toLowerCase()) ||
    (catalog?.grant_calls || [])[0] || {
      id: draft?.grant_call_id || 1,
      code: draft?.grant_call_code || "MIRA-RES-2026-1",
      domain: draft?.domain || "research",
      min_students: 2,
      requires_partner: String(draft?.domain || "").toLowerCase() === "pkm" ? 1 : 0,
      max_budget_idr: draft?.scheme_max_budget_idr || 2000000,
    };
  const quotaCtx = isOptsObj
    ? catalogOrOpts.quotaCtx || { catalog, lecturer }
    : lecturer && (lecturer.drafts || lecturer.by_key)
      ? lecturer
      : catalog || lecturer
        ? { catalog: catalog || {}, lecturer }
        : null;
  const full = validateProposalDraft(draft, gc, draft?.lyra_result || null, quotaCtx);
  const fields = full.stepErrors?.[step] || [];
  const stepFieldErrors = {};
  const stepMessages = [];
  for (const f of fields) {
    const msg = full.fieldErrors?.[f];
    if (msg) {
      stepFieldErrors[f] = msg;
      if (!stepMessages.includes(msg)) stepMessages.push(msg);
    }
  }
  return {
    ok: fields.length === 0,
    step,
    fields,
    stepErrors: full.stepErrors,
    errors: stepMessages,
    fieldErrors: stepFieldErrors,
    firstInvalidField: fields[0] || "",
    fullValidation: full,
  };
}

export function buildProposalSubmissionPayload(draft, grantCall, lecturerProfile = null, quotaContext = null) {
  const lyra = draft?.lyra_result || {};
  const valid = validateProposalDraft(draft, grantCall, lyra, quotaContext);
  if (!valid.ok) {
    throw new Error(valid.errors.join(" | "));
  }
  const totalRab = computeRabTotal(draft.rab_items);
  const rawCode = String(grantCall?.code || draft.grant_call_code || "").trim();
  const cleanCode = rawCode.toUpperCase().startsWith("NOVA-") ? `MIRA-${rawCode.slice(5)}` : rawCode;
  const effDomain = String(grantCall?.domain || draft.domain || "research").toLowerCase() === "pkm" ? "pkm" : "research";
  const schemeObj = getSchemeByCode(quotaContext?.catalog, effDomain, draft.scheme_code);
  const effRoadmap =
    draft.institutional_roadmap === "__OTHER__"
      ? String(draft.institutional_roadmap_custom || "").trim()
      : String(draft.institutional_roadmap || "").trim();
  const pMode = String(draft.partner_mode || (String(draft.partner_name || "").trim() ? "catalog" : "none")).trim();
  const sdgList = buildSdgList(draft.sdg_primary, draft.sdg_extra, draft.sdg_list);
  const rumpunIlmu = String(draft.rumpun_ilmu || "").trim();
  const pohonIlmu = String(draft.pohon_ilmu || "").trim();
  const cabangIlmu = String(draft.cabang_ilmu || "").trim();
  const taxLabel =
    String(draft.science_taxonomy_label || "").trim() ||
    (rumpunIlmu && pohonIlmu && cabangIlmu ? `${rumpunIlmu} -> ${pohonIlmu} -> ${cabangIlmu}` : "");
  const partnerCatalogMatch =
    pMode !== "custom" && draft.partner_id
      ? (quotaContext?.catalog?.partners || []).find((p) => String(p.id) === String(draft.partner_id))
      : null;
  const partnerLevel = String(draft.partner_level || partnerCatalogMatch?.tingkat_mitra || partnerCatalogMatch?.source_partner_level || "").trim();
  const partnerType = String(draft.partner_type || partnerCatalogMatch?.jenis_mitra || partnerCatalogMatch?.source_partner_type || "").trim();

  return {
    schema_version: PROPOSAL_SCHEMA_VERSION,
    kind: PROPOSAL_SUBMISSION_KIND,
    exported_at: new Date().toISOString(),
    proposal: {
      submission_id: draft.submission_id,
      grant_call_id: Number(grantCall?.id || draft.grant_call_id),
      grant_call_code: cleanCode,
      domain: effDomain,
      scheme_code: String(draft.scheme_code || schemeObj?.code || ""),
      scheme_name: String(draft.scheme_name || schemeObj?.name || ""),
      scheme_max_budget_idr: Number(draft.scheme_max_budget_idr || schemeObj?.max_budget_idr || grantCall?.max_budget_idr || 0),
      scheme_target_output: String(draft.scheme_target_output || schemeObj?.target_output || ""),
      faculty: String(draft.faculty || lecturerProfile?.fakultas || "").trim(),
      prodi: String(draft.prodi || lecturerProfile?.prodi || "").trim(),
      institutional_roadmap: effRoadmap,
      group_roadmap: String(draft.group_roadmap || "").trim(),
      group_name: String(draft.group_name || "").trim(),
      title: String(draft.title || "").trim(),
      abstract_text: String(draft.abstract_text || "").trim(),
      keywords: String(draft.keywords || "").trim(),
      rumpun_ilmu: rumpunIlmu,
      pohon_ilmu: pohonIlmu,
      cabang_ilmu: cabangIlmu,
      science_taxonomy_label: taxLabel,
      science_taxonomy_id: draft.science_taxonomy_id ? Number(draft.science_taxonomy_id) : null,
      tkt_level: Number(draft.tkt_level || 1),
      sdg_primary: sdgList[0],
      sdg_extra: sdgList.slice(1),
      sdg_list: sdgList,
      partner_mode: pMode,
      partner_id: draft.partner_id && draft.partner_id !== "__CUSTOM__" ? Number(draft.partner_id) : null,
      partner_name: String(draft.partner_name || "").trim(),
      partner_level: partnerLevel,
      partner_type: partnerType,
      partner_statement_url: safePdfHref(draft.partner_statement_url) || "",
      partner_statement_name: String(draft.partner_statement_name || "").trim(),
      partner_statement_size: Number(draft.partner_statement_size || 0),
      proposal_year: Number(draft.proposal_year || new Date().getFullYear()),
      implementation_year: Number(draft.implementation_year || new Date().getFullYear() + 1),
      leader: {
        person_id: lecturerProfile?.person_id ?? draft.leader?.person_id ?? null,
        key: lecturerProfile?.key ?? draft.leader?.key ?? "",
        name: lecturerProfile?.display_name || lecturerProfile?.name || draft.leader?.name || "",
        prodi: String(draft.prodi || lecturerProfile?.prodi || draft.leader?.prodi || "").trim(),
        fakultas: String(draft.faculty || lecturerProfile?.fakultas || draft.leader?.fakultas || "").trim(),
        sinta_id: lecturerProfile?.sinta_id || draft.leader?.sinta_id || "",
      },
      co_lecturers: (draft.co_lecturers || []).map((m) => ({
        key: m.key || "",
        name: m.name || "",
        prodi: m.prodi || "",
        sinta_id: m.sinta_id || "",
        approval_status: m.approval_status || "pending",
        approval_note: m.approval_note || "",
        approval_at: m.approval_at || "",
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
      proposal_pdf_url: safePdfHref(draft.proposal_pdf_url) || "",
      proposal_pdf_name: String(draft.proposal_pdf_name || "").trim(),
      proposal_pdf_size: Number(draft.proposal_pdf_size || 0),
      commitment_pdf_url: safePdfHref(draft.commitment_pdf_url) || "",
      commitment_pdf_name: String(draft.commitment_pdf_name || "").trim(),
      commitment_pdf_size: Number(draft.commitment_pdf_size || 0),
      requires_ethical_clearance: Boolean(draft.requires_ethical_clearance),
      ethical_clearance_pdf_url: safePdfHref(draft.ethical_clearance_pdf_url) || "",
      ethical_clearance_pdf_name: String(draft.ethical_clearance_pdf_name || "").trim(),
      ethical_clearance_pdf_size: Number(draft.ethical_clearance_pdf_size || 0),
      integrity_confirmed: Boolean(draft.integrity_confirmed),
      workflow_state:
        draft.workflow_state === "returned_for_revision" || draft.workflow_state === "draft"
          ? "submitted"
          : draft.workflow_state || "submitted",
      resubmitted_from_revision:
        draft.workflow_state === "returned_for_revision" || Boolean(draft.returned_by_admin),
      returned_by_admin: false,
      return_reason: "",
    },
  };
}

export function computeRevisionStatus(draftOrProposal, nowDate = new Date()) {
  const wf = String(draftOrProposal?.workflow_state || "draft").trim().toLowerCase();
  const dueRaw = String(draftOrProposal?.revision_due_at || "").trim();
  const notes = String(
    draftOrProposal?.return_reason || draftOrProposal?.revision_notes || draftOrProposal?.administrative_comment || ""
  ).trim();
  const isReturnedToDraft =
    wf === "draft" && (Boolean(draftOrProposal?.returned_by_admin) || Boolean(notes));
  if (wf !== "returned_for_revision" && !isReturnedToDraft) {
    return { isReturned: false, isReturnedToDraft: false, isOverdue: false, daysRemaining: null, dueLabel: "", notes };
  }
  if (isReturnedToDraft) {
    return { isReturned: true, isReturnedToDraft: true, isOverdue: false, daysRemaining: null, dueLabel: "", notes };
  }
  if (!dueRaw) {
    return { isReturned: true, isReturnedToDraft: false, isOverdue: false, daysRemaining: 7, dueLabel: "", notes };
  }
  const dueMs = Date.parse(dueRaw);
  if (!Number.isFinite(dueMs)) {
    return { isReturned: true, isReturnedToDraft: false, isOverdue: false, daysRemaining: 7, dueLabel: dueRaw, notes };
  }
  const nowMs = nowDate.getTime();
  const isOverdue = nowMs > dueMs;
  const daysRemaining = isOverdue ? 0 : Math.max(0, Math.ceil((dueMs - nowMs) / (24 * 60 * 60 * 1000)));
  const dueLabel = new Date(dueMs).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
  return { isReturned: true, isReturnedToDraft: false, isOverdue, daysRemaining, dueLabel, notes };
}

export function buildProposerReportCard({
  proposal = null,
  deskEval = null,
  reviews = [],
  validatorDecision = null,
  passingScore = 450,
} = {}) {
  const prop = proposal?.proposal || proposal || {};
  const revStatus = computeRevisionStatus({
    workflow_state: deskEval?.decision === "returned_for_revision" ? "returned_for_revision" : (validatorDecision?.workflow_state || prop.workflow_state || ""),
    revision_due_at: deskEval?.revision_due_at || prop.revision_due_at || "",
    revision_notes: deskEval?.revision_notes || prop.revision_notes || "",
  });

  // Strict 100% Anonymity: strip all real reviewer names, keys, person_ids, user_hashes
  const cleanReviews = (reviews || [])
    .filter((r) => r && (r.weighted_score_7 != null || r.bima_score_700 != null || r.bima_score != null || r.weighted_score_100 != null))
    .map((r, idx) => {
      const bima = Number(
        r.bima_score_700 ??
          r.bima_score ??
          (r.weighted_score_7 != null
            ? Number(r.weighted_score_7) * 100
            : (Number(r.weighted_score_100 || 0) / 100) * 700)
      );
      const score7 = Number(r.weighted_score_7 ?? bima / 100);
      return {
        reviewer_label: `Reviewer ${idx + 1}`,
        blind_code: String(r.blind_code || ""),
        score_7: Number(score7.toFixed(2)),
        bima_score: Number(bima.toFixed(2)),
        recommendation: String(r.recommendation_label || r.recommendation || "-"),
        comment: String(r.overall_comment || "").trim(),
      };
    });

  const avgBima =
    cleanReviews.length > 0
      ? Number((cleanReviews.reduce((a, b) => a + b.bima_score, 0) / cleanReviews.length).toFixed(2))
      : null;

  const reqTotal = Number(prop.total_rab_idr ?? validatorDecision?.requested_total_idr ?? computeRabTotal(prop.rab_items || []));
  const rabComparison = Array.isArray(validatorDecision?.budget_adjustments) && validatorDecision.budget_adjustments.length > 0
    ? validatorDecision.budget_adjustments
    : (prop.rab_items || []).map((it) => ({
        item_name: it.item_name || "-",
        requested_subtotal_idr: Number(it.subtotal_idr ?? (Number(it.volume || 0) * Number(it.unit_price_idr || 0))),
        approved_subtotal_idr: validatorDecision?.decision === "rejected"
          ? 0
          : Number(it.approved_subtotal_idr ?? it.subtotal_idr ?? (Number(it.volume || 0) * Number(it.unit_price_idr || 0))),
      }));

  const avgScore7 =
    cleanReviews.length > 0
      ? Number((cleanReviews.reduce((a, b) => a + b.score_7, 0) / cleanReviews.length).toFixed(2))
      : null;

  const resolvedWf = String(
    validatorDecision?.workflow_state ||
      (deskEval?.decision === "returned_for_revision"
        ? "returned_for_revision"
        : deskEval?.decision === "rejected"
          ? "rejected"
          : prop.workflow_state || "submitted")
  ).toLowerCase();

  const postDeskStates = new Set([
    "desk_eval_passed",
    "blind_review",
    "review_completed",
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
  ]);
  const postReviewStates = new Set([
    "review_completed",
    "validator_review",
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

  const hasValidatorDecision = Boolean(validatorDecision?.decision || prop.decision_status);
  const showReviews = cleanReviews.length > 0 || postDeskStates.has(resolvedWf);
  const showValidator = hasValidatorDecision || postReviewStates.has(resolvedWf);

  return {
    title: String(prop.title || validatorDecision?.title || "Usulan Hibah MIRA"),
    submission_id: String(prop.submission_id || validatorDecision?.submission_id || "-"),
    workflow_state: resolvedWf,
    visibility: {
      desk_eval: true,
      reviews: showReviews,
      validator: showValidator,
    },
    desk_eval: {
      status_label: deskEval?.status_label || prop.administrative_status || (revStatus.isReturned ? "Dikembalikan untuk Perbaikan (7 Hari)" : "Menunggu / Terverifikasi"),
      requires_ethical_clearance: Boolean(prop.requires_ethical_clearance),
      ethical_clearance_valid: deskEval?.checklist?.ethical_clearance_valid ?? (!prop.requires_ethical_clearance || Boolean(prop.ethical_clearance_pdf_url)),
      revision_due_label: revStatus.dueLabel,
      days_remaining: revStatus.daysRemaining,
      is_revision_overdue: revStatus.isOverdue,
      notes: revStatus.notes || String(deskEval?.notes || ""),
    },
    reviews: {
      items: cleanReviews,
      completed_count: cleanReviews.length,
      average_bima_score: avgBima,
      average_score_7: avgScore7,
    },
    validator: {
      decision: String(validatorDecision?.decision || prop.decision_status || ""),
      decision_note: String(validatorDecision?.decision_note || prop.decision_notes || ""),
      contract_number: String(validatorDecision?.contract_number || ""),
      requested_total_idr: reqTotal,
      approved_total_idr: validatorDecision ? Number(validatorDecision.approved_total_idr || 0) : null,
      rab_comparison: rabComparison,
    },
  };
}

export function cloneProposalToNextDraft(sourceProposal, grantCall = null, lecturerProfile = null, catalog = null) {
  const src = sourceProposal?.proposal || sourceProposal || {};
  const fresh = createEmptyProposalDraft(grantCall, lecturerProfile, catalog);
  const sdgList = buildSdgList(src.sdg_primary || fresh.sdg_primary, src.sdg_extra, src.sdg_list);
  return {
    ...fresh,
    faculty: String(src.faculty || fresh.faculty || ""),
    prodi: String(src.prodi || fresh.prodi || ""),
    scheme_code: String(src.scheme_code || fresh.scheme_code || ""),
    scheme_name: String(src.scheme_name || fresh.scheme_name || ""),
    scheme_max_budget_idr: Number(src.scheme_max_budget_idr || fresh.scheme_max_budget_idr || 2000000),
    scheme_target_output: String(src.scheme_target_output || fresh.scheme_target_output || ""),
    institutional_roadmap: String(src.institutional_roadmap || ""),
    group_roadmap: String(src.group_roadmap || ""),
    group_name: String(src.group_name || ""),
    title: src.title ? `${String(src.title).trim()} (Penyempurnaan Periode Berikutnya)` : "",
    abstract_text: String(src.abstract_text || ""),
    keywords: String(src.keywords || ""),
    rumpun_ilmu: String(src.rumpun_ilmu || ""),
    pohon_ilmu: String(src.pohon_ilmu || ""),
    cabang_ilmu: String(src.cabang_ilmu || ""),
    science_taxonomy_label: String(src.science_taxonomy_label || ""),
    science_taxonomy_id: src.science_taxonomy_id ? String(src.science_taxonomy_id) : "",
    tkt_level: Number(src.tkt_level || 3),
    sdg_primary: sdgList[0],
    sdg_extra: sdgList.slice(1),
    sdg_list: sdgList,
    partner_mode: String(src.partner_mode || (src.partner_name ? "catalog" : "none")),
    partner_id: src.partner_id || "",
    partner_name: String(src.partner_name || ""),
    partner_level: String(src.partner_level || ""),
    partner_type: String(src.partner_type || ""),
    partner_statement_url: String(src.partner_statement_url || ""),
    partner_statement_name: String(src.partner_statement_name || ""),
    partner_statement_size: Number(src.partner_statement_size || 0),
    co_lecturers: Array.isArray(src.co_lecturers) ? structuredClone(src.co_lecturers) : [],
    students: Array.isArray(src.students) && src.students.length > 0 ? structuredClone(src.students) : fresh.students,
    rab_items: Array.isArray(src.rab_items) && src.rab_items.length > 0 ? structuredClone(src.rab_items) : fresh.rab_items,
    target_output_type: String(src.target_output_type || fresh.target_output_type),
    target_journal_title: String(src.target_journal_title || ""),
    target_journal_issn: String(src.target_journal_issn || ""),
    requires_ethical_clearance: Boolean(src.requires_ethical_clearance),
    ethical_clearance_pdf_url: String(src.ethical_clearance_pdf_url || ""),
    ethical_clearance_pdf_name: String(src.ethical_clearance_pdf_name || ""),
    ethical_clearance_pdf_size: Number(src.ethical_clearance_pdf_size || 0),
    proposal_pdf_url: String(src.proposal_pdf_url || ""),
    proposal_pdf_name: String(src.proposal_pdf_name || ""),
    proposal_pdf_size: Number(src.proposal_pdf_size || 0),
    commitment_pdf_url: String(src.commitment_pdf_url || ""),
    commitment_pdf_name: String(src.commitment_pdf_name || ""),
    commitment_pdf_size: Number(src.commitment_pdf_size || 0),
  };
}

function resolveTaxonomyHierarchyLabel(flatTax = [], scienceTaxonomyId) {
  const cabang = flatTax.find((t) => Number(t.id) === Number(scienceTaxonomyId));
  if (!cabang) return "-";
  const pohon = cabang.parent_id != null ? flatTax.find((t) => Number(t.id) === Number(cabang.parent_id)) : null;
  const rumpun = pohon?.parent_id != null ? flatTax.find((t) => Number(t.id) === Number(pohon.parent_id)) : null;
  const parts = [rumpun, pohon, cabang].filter(Boolean).map((n) => `${n.code ? `${n.code} ` : ""}${n.name}`);
  return parts.join(" &rarr; ");
}

function resolvePrintableTaxonomyHtml(draft = {}, flatTax = []) {
  const r = String(draft?.rumpun_ilmu || "").trim();
  const p = String(draft?.pohon_ilmu || "").trim();
  const c = String(draft?.cabang_ilmu || "").trim();
  if (r || p || c) {
    return [r, p, c].filter(Boolean).map((x) => escHtml(x)).join(" &rarr; ");
  }
  const lbl = String(draft?.science_taxonomy_label || "").trim();
  if (lbl) {
    return lbl.split(/\s*(?:->|→)\s*/).filter(Boolean).map((x) => escHtml(x)).join(" &rarr; ");
  }
  return resolveTaxonomyHierarchyLabel(flatTax, draft?.science_taxonomy_id);
}

function approvalStatusLabelId(status) {
  const s = String(status || "pending").trim().toLowerCase();
  if (s === "approved") return "Disetujui";
  if (s === "rejected") return "Ditolak";
  return "Menunggu Persetujuan";
}

export function buildPrintableProposalHtml(draftOrSub, grantCall = null, catalog = {}) {
  const draft = draftOrSub?.proposal && typeof draftOrSub.proposal === "object" ? draftOrSub.proposal : draftOrSub || {};
  const gc =
    grantCall ||
    (catalog?.grant_calls || []).find((g) => Number(g.id) === Number(draft.grant_call_id)) ||
    { code: draft.grant_call_code || "MIRA-RES-2026-1", title: draft.grant_call_code || "Hibah Internal MIRA", max_budget_idr: 7000000 };
  const flatTax = catalog?.taxonomies?.flat || [];
  const taxHierarchy = resolvePrintableTaxonomyHtml(draft, flatTax);
  const facultyDisplay = String(draft?.faculty || draft?.leader?.fakultas || "-").trim() || "-";
  const prodiDisplay = String(draft?.prodi || draft?.leader?.prodi || "-").trim() || "-";
  const schemeObj = getSchemeByCode(catalog, draft?.domain || gc?.domain || "research", draft?.scheme_code);
  const schemeDisplay = String(draft?.scheme_name || schemeObj?.label || draft?.scheme_code || gc?.scheme_name || "-").trim();
  const partnerLookup =
    (catalog?.partners || []).find(
      (p) =>
        (draft?.partner_id && String(p.id) === String(draft.partner_id)) ||
        (draft?.partner_name && String(p.name || "").trim().toLowerCase() === String(draft.partner_name || "").trim().toLowerCase())
    ) || null;
  const partnerNameDisplay = String(draft?.partner_name || "").trim();
  const partnerLevelDisplay = String(draft?.partner_level || partnerLookup?.tingkat_mitra || partnerLookup?.source_partner_level || "").trim();
  const partnerTypeDisplay = String(draft?.partner_type || partnerLookup?.jenis_mitra || partnerLookup?.source_partner_type || "").trim();
  const partnerFullDisplay = partnerNameDisplay
    ? `${escHtml(partnerNameDisplay)}${draft?.partner_mode === "custom" ? " (Mitra Baru)" : ""}${partnerLevelDisplay || partnerTypeDisplay ? `<div style="font-size:11.5px;color:#334155;margin-top:2px;">Tingkat: <b>${escHtml(partnerLevelDisplay || "-")}</b> &bull; Jenis: <b>${escHtml(partnerTypeDisplay || "-")}</b></div>` : ""}`
    : "-";
  const sdgList = buildSdgList(draft?.sdg_primary, draft?.sdg_extra, draft?.sdg_list);
  const totalRab = computeRabTotal(draft?.rab_items || []);
  const rabRows = (draft?.rab_items || [])
    .map(
      (it, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${escHtml(it.category)}</td>
        <td>${escHtml(it.item_name)}</td>
        <td>${escHtml(it.volume)} ${escHtml(it.unit || "paket")}</td>
        <td>${escHtml(formatIdr(it.unit_price_idr))}</td>
        <td><b>${escHtml(formatIdr(it.subtotal_idr ?? Number(it.volume || 0) * Number(it.unit_price_idr || 0)))}</b></td>
      </tr>`
    )
    .join("");

  const coRows = (draft?.co_lecturers || [])
    .map(
      (m, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${escHtml(m.name || "-")}</td>
        <td>${escHtml(m.prodi || "-")}</td>
        <td><b>${escHtml(approvalStatusLabelId(m.approval_status))}</b>${m.approval_note ? `<div style="font-size:11px;color:#475569;">Catatan: ${escHtml(m.approval_note)}</div>` : ""}</td>
      </tr>`
    )
    .join("");

  const stuRows = (draft?.students || [])
    .filter((s) => String(s?.nim || "").trim() || String(s?.name || "").trim())
    .map(
      (s, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>${escHtml(s.nim || "-")}</td>
        <td>${escHtml(s.name || "-")}</td>
        <td>${escHtml(s.prodi || "-")}</td>
      </tr>`
    )
    .join("");

  const propPdf = safePdfHref(draft?.proposal_pdf_url);
  const commitPdf = safePdfHref(draft?.commitment_pdf_url);
  const ecPdf = safePdfHref(draft?.ethical_clearance_pdf_url);
  const partnerStmtPdf = safePdfHref(draft?.partner_statement_url);
  const fmtDocCell = (href, nameFallback, missingLabel = "Belum diunggah") => {
    if (!href) return missingLabel;
    const isData = href.startsWith("data:");
    const label = escHtml(nameFallback || (isData ? "Berkas PDF Terlampir" : href));
    return `<a href="${escHtml(href)}" target="_blank" rel="noopener noreferrer"${isData ? ` download="${escHtml(nameFallback || "dokumen.pdf")}"` : ""}>${label}</a>`;
  };
  const effMaxBudget = Number(draft?.scheme_max_budget_idr || schemeObj?.max_budget_idr || gc?.max_budget_idr || 0);
  const effRoadmap =
    draft?.institutional_roadmap === "__OTHER__"
      ? String(draft?.institutional_roadmap_custom || "-")
      : String(draft?.institutional_roadmap || "-");
  const lyraStatusText = draft?.lyra_result?.scopus_status || draft?.target_journal_lyra_status || "-";

  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8" />
    <title>Ringkasan Kompilasi Usulan MIRA — ${escHtml(draft?.title || "Draf")}</title>
    <style>
      body{font-family:"Plus Jakarta Sans","Segoe UI",Arial,sans-serif;font-size:12.5px;color:#0f172a;padding:24px;max-width:900px;margin:0 auto;line-height:1.5;}
      h1{font-size:18px;color:#0f172a;margin:0 0 4px;}
      h3{font-size:14px;color:#1b3b6f;margin:16px 0 6px;border-bottom:1px solid #e2e6ee;padding-bottom:4px;}
      .sub{color:#475569;margin-bottom:14px;border-bottom:1px solid #cbd5e1;padding-bottom:8px;}
      table{width:100%;border-collapse:collapse;margin:8px 0 14px;}
      th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;vertical-align:top;}
      th{background:#f8fafc;color:#0f172a;}
      .print-btn{padding:8px 14px;background:#1b3b6f;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer;}
      .url-txt{word-break:break-all;font-size:11.5px;color:#334155;}
      @media print{.no-print{display:none;}body{padding:0;}}
    </style></head><body>
    <div class="no-print" style="margin-bottom:14px;display:flex;gap:10px;align-items:center;">
      <button type="button" class="print-btn" onclick="window.print()">Cetak / Simpan sebagai PDF</button>
      <span style="font-size:12px;color:#475569;">Pilih tujuan <b>Save as PDF / Simpan sebagai PDF</b> pada dialog cetak browser.</span>
    </div>
    <h1>RINGKASAN USULAN HIBAH MIRA &mdash; KOMPILASI LENGKAP</h1>
    <div class="sub">
      LP2M Institut Teknologi dan Bisnis Asia Malang &bull;
      Skema: <b>${escHtml(gc?.title || draft?.grant_call_code)}</b> (${escHtml(draft?.grant_call_code || gc?.code || "-")}) &bull;
      ID Usulan: <b>${escHtml(draft?.submission_id || "-")}</b>${draft?.blind_code ? ` &bull; Kode Blind: <b>${escHtml(draft.blind_code)}</b>` : ""}
    </div>

    <h3>1. Identitas &amp; Substansi Usulan</h3>
    <table>
      <tr><th width="210">Judul Usulan</th><td><b>${escHtml(draft?.title || "-")}</b></td></tr>
      <tr><th>Fakultas &amp; Program Studi</th><td><b>${escHtml(facultyDisplay)}</b> &bull; Program Studi: <b>${escHtml(prodiDisplay)}</b></td></tr>
      <tr><th>Skema &amp; Plafon</th><td><b>${escHtml(schemeDisplay)}</b> (Plafon Maksimal: ${escHtml(formatIdr(effMaxBudget))})</td></tr>
      <tr><th>Domain &amp; Tahun</th><td>${escHtml(String(draft?.domain || "").toLowerCase() === "pkm" ? "Pengabdian kepada Masyarakat (PkM)" : "Penelitian")} &bull; Usulan ${escHtml(draft?.proposal_year || "-")} / Pelaksanaan ${escHtml(draft?.implementation_year || "-")}</td></tr>
      <tr><th>Roadmap Institut (Wajib)</th><td><b>${escHtml(effRoadmap)}</b></td></tr>
      <tr><th>Kelompok &amp; Roadmap Kelompok</th><td>Nama Kelompok: <b>${escHtml(draft?.group_name || "-")}</b> &bull; Roadmap Kelompok: <b>${escHtml(draft?.group_roadmap || "-")}</b></td></tr>
      <tr><th>Rumpun / Pohon / Cabang Ilmu</th><td>${taxHierarchy}</td></tr>
      <tr><th>TKT &amp; Kata Kunci</th><td>TKT ${escHtml(draft?.tkt_level || "-")} &bull; Kata Kunci: ${escHtml(draft?.keywords || "-")}</td></tr>
      <tr><th>SDG Utama</th><td><b>${escHtml(sdgList[0])}</b></td></tr>
      <tr><th>SDG Tambahan</th><td>${sdgList.length > 1 ? escHtml(sdgList.slice(1).join(" | ")) : "-"}</td></tr>
      <tr><th>Mitra Sasaran</th><td>${partnerFullDisplay}${partnerStmtPdf ? `<div style="font-size:11.5px;margin-top:3px;">Surat Pernyataan Mitra: ${fmtDocCell(partnerStmtPdf, draft?.partner_statement_name || "Surat Pernyataan Mitra.pdf")}</div>` : ""}</td></tr>
      <tr><th>Abstrak Ringkas</th><td>${escHtml(draft?.abstract_text || "-")}</td></tr>
    </table>

    <h3>2. Tim Pengusul &amp; Mahasiswa</h3>
    <table>
      <tr><th width="210">Ketua Pengusul</th><td><b>${escHtml(draft?.leader?.name || "-")}</b> (${escHtml(draft?.leader?.prodi || "-")}${draft?.leader?.fakultas ? ` &bull; ${escHtml(draft.leader.fakultas)}` : ""})</td></tr>
    </table>
    <table>
      <thead><tr><th width="40">No</th><th>Anggota Dosen</th><th>Prodi</th><th>Status Persetujuan</th></tr></thead>
      <tbody>${coRows || '<tr><td colspan="4">Tidak ada anggota dosen tambahan.</td></tr>'}</tbody>
    </table>
    <table>
      <thead><tr><th width="40">No</th><th width="130">NIM</th><th>Nama Mahasiswa</th><th>Program Studi</th></tr></thead>
      <tbody>${stuRows || '<tr><td colspan="4">Belum ada data mahasiswa.</td></tr>'}</tbody>
    </table>

    <h3>3. Rencana Anggaran Biaya (Total: ${escHtml(formatIdr(totalRab))} / Pagu Skema: ${escHtml(formatIdr(effMaxBudget))})</h3>
    <table><thead><tr><th width="40">No</th><th>Kategori</th><th>Uraian</th><th width="90">Vol</th><th width="110">Harga Satuan</th><th width="120">Subtotal</th></tr></thead><tbody>${rabRows || '<tr><td colspan="6">-</td></tr>'}</tbody></table>

    <h3>4. Target Luaran &amp; Verifikasi Mutu Jurnal LYRA</h3>
    <table>
      <tr><th width="210">Target Luaran / Dampak Skema</th><td>${escHtml(draft?.scheme_target_output || "-")}</td></tr>
      <tr><th>Target Luaran Wajib Dipilih</th><td>${escHtml(draft?.target_output_type || "-")}</td></tr>
      <tr><th>Jurnal Target &amp; ISSN</th><td>${escHtml(draft?.target_journal_title || "-")} ${draft?.target_journal_issn ? `(ISSN: ${escHtml(draft.target_journal_issn)})` : ""}</td></tr>
      <tr><th>Status Verifikasi LYRA</th><td>${escHtml(lyraStatusText)}${draft?.target_journal_discontinued ? " (DIBLOKIR — DISCONTINUED)" : ""}</td></tr>
    </table>

    <h3>5. Daftar Berkas PDF yang Diunggah Ketua</h3>
    <table>
      <tr><th width="210">PDF Proposal Usulan</th><td>${fmtDocCell(propPdf, draft?.proposal_pdf_name || "Proposal Usulan.pdf")}</td></tr>
      <tr><th>PDF Surat Pernyataan Ketua</th><td>${fmtDocCell(commitPdf, draft?.commitment_pdf_name || "Surat Pernyataan Ketua.pdf")}</td></tr>
      ${partnerStmtPdf || draft?.partner_mode === "custom" ? `<tr><th>Surat Pernyataan Mitra</th><td>${fmtDocCell(partnerStmtPdf, draft?.partner_statement_name || "Surat Pernyataan Mitra.pdf")}</td></tr>` : ""}
      <tr><th>Ethical Clearance</th><td>${draft?.requires_ethical_clearance ? fmtDocCell(ecPdf, draft?.ethical_clearance_pdf_name || "Ethical Clearance.pdf", "Diperlukan (belum diunggah)") : fmtDocCell(ecPdf, draft?.ethical_clearance_pdf_name || "Ethical Clearance.pdf", "Tidak dipersyaratkan")}</td></tr>
    </table>
  </body></html>`;
}

export function openPrintableCompilationWindow(proposalOrDraft, grantCall = null, catalog = {}, onToast = null) {
  const html = buildPrintableProposalHtml(proposalOrDraft, grantCall, catalog);
  const w = globalThis.open("", "_blank", "width=960,height=740");
  if (w) {
    w.document.open();
    w.document.write(html);
    w.document.close();
    return true;
  }
  if (typeof onToast === "function") {
    onToast("Jendela sembul diblokir browser; izinkan jendela sembul untuk mencetak kompilasi usulan.", true);
  }
  return false;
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
            <span style="display:block;font-size:12px;color:var(--text-muted);">ISSN: ${escHtml(c.issn)} &bull; ${escHtml(c.scopus_status || "-")}${c.quartile ? ` &bull; ${escHtml(c.quartile)}` : ""}${c.sinta_rank ? ` &bull; SINTA ${escHtml(c.sinta_rank)}` : ""}</span>
          </span>
          <span class="badge ${c.discontinued ? "badge-red" : "badge-blue"}">${c.discontinued ? "DISCONTINUED" : "Pilih"}</span>
        </button>`
        )
        .join("")}
    </div>
  `;
}

function markStepTouched(draft, stepNum) {
  if (!draft._touched || typeof draft._touched !== "object") draft._touched = {};
  if (stepNum === 1) {
    draft._touched.scheme_code = true;
    draft._touched.faculty = true;
    draft._touched.prodi = true;
    draft._touched.title = true;
    draft._touched.abstract_text = true;
    draft._touched.institutional_roadmap = true;
    draft._touched.science_taxonomy_id = true;
    draft._touched.keywords = true;
    draft._touched.tkt_level = true;
    draft._touched.sdg_primary = true;
    draft._touched.partner_name = true;
    draft._touched.partner_level = true;
    draft._touched.partner_type = true;
    draft._touched.partner_statement_url = true;
  } else if (stepNum === 2) {
    draft._touched.students = true;
    draft._touched.co_lecturers = true;
  } else if (stepNum === 3) {
    draft._touched.rab_items = true;
  } else if (stepNum === 4) {
    draft._touched.target_output_type = true;
    draft._touched.lyra = true;
    draft._touched.proposal_pdf_url = true;
    draft._touched.commitment_pdf_url = true;
    draft._touched.ethical_clearance_pdf_url = true;
    draft._touched.integrity_confirmed = true;
  }
}

function markAllTouched(draft) {
  markStepTouched(draft, 1);
  markStepTouched(draft, 2);
  markStepTouched(draft, 3);
  markStepTouched(draft, 4);
}

function hasUnsavedWizardInput(draft) {
  if (!draft) return false;
  if (String(draft.title || "").trim() || String(draft.abstract_text || "").trim()) return true;
  if (String(draft.partner_name || "").trim() || String(draft.keywords || "").trim()) return true;
  if (String(draft.proposal_pdf_url || "").trim() || String(draft.commitment_pdf_url || "").trim()) return true;
  if ((draft.students || []).some((s) => String(s?.nim || "").trim() || String(s?.name || "").trim())) return true;
  return false;
}

const EXECUTION_LOCK_STATES = new Set([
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

export function isLecturerMemberOfSubmission(mem, lecturer) {
  if (!mem || !lecturer?.profile) return false;
  const myKey = String(lecturer.profile.key || "").trim();
  const mk = String(mem.key || mem.lecturer_key || "").trim();
  if (myKey && mk) return mk === myKey;
  const mySinta = String(lecturer.profile.sinta_id || "").trim();
  const ms = String(mem.sinta_id || "").trim();
  return Boolean(mySinta && ms && mySinta === ms);
}

export function isLecturerLeaderOfSubmission(sub, lecturer) {
  if (!sub || !lecturer?.profile) return false;
  const myKey = String(lecturer.profile.key || "").trim();
  const lk = String(sub.leader?.key || "").trim();
  if (myKey && lk) return lk === myKey;
  const mySinta = String(lecturer.profile.sinta_id || "").trim();
  const ls = String(sub.leader?.sinta_id || "").trim();
  return Boolean(mySinta && ls && mySinta === ls);
}

export function combineQuotaProposals(catalog = {}, userHash = "") {
  const wfSubs = loadWorkflowSubmissions(catalog);
  const drafts = loadProposalDrafts(userHash);
  const seen = new Set();
  const combined = [];
  for (const item of [...wfSubs, ...drafts]) {
    if (!item || typeof item !== "object") continue;
    const sid = String(item.submission_id || "").trim();
    if (sid) {
      if (seen.has(sid)) continue;
      seen.add(sid);
    }
    combined.push(item);
  }
  return combined;
}

export function renderLeaderArrearsAlertHtml(arrears, { showActionBtn = true } = {}) {
  if (!arrears?.isBlockedAsLeader || !Array.isArray(arrears.blockingProjects) || arrears.blockingProjects.length === 0) {
    return "";
  }
  const itemsHtml = arrears.blockingProjects
    .slice(0, 6)
    .map(
      (bp) =>
        `<li><b>${escHtml(bp.title)}</b> (Tahun ${escHtml(bp.year || "-")}, ${escHtml(bp.domain === "pkm" ? "PkM" : "Penelitian")}) &mdash; <span class="badge ${bp.output_status === "pending_verification" ? "badge-blue" : "badge-red"}">${bp.output_status === "pending_verification" ? "Menunggu Verifikasi Luaran" : "Belum Ada Luaran"}</span></li>`
    )
    .join("");
  return `
    <div class="alert alert-danger" id="leader-output-arrears-alert" role="alert" style="margin-bottom:14px;">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;">
        <div style="flex:1;min-width:260px;">
          <b>${svgIcon("alert-triangle")} Pengajuan Ketua Terkunci (Tunggakan Luaran Penelitian/PkM):</b>
          <p style="margin:6px 0;">Anda sementara tidak dapat mengajukan usulan baru sebagai <b>KETUA</b> hingga luaran penelitian sebelumnya dipenuhi, namun Anda tetap diperbolehkan bergabung sebagai <b>ANGGOTA</b> tim.</p>
          <ul style="margin:4px 0 0 18px;padding:0;font-size:12.5px;">${itemsHtml}</ul>
        </div>
        ${
          showActionBtn
            ? `<button type="button" class="btn btn-primary btn-sm" data-goto-menu="linker">${svgIcon("link")} Tautkan Luaran Sekarang</button>`
            : ""
        }
      </div>
    </div>
  `;
}

export function getSubmissionLockInfo(catalog = {}, lecturer = null, isAdmin = false, nowDate = new Date()) {
  const schedule = loadCycleSchedule(catalog);
  const gates = resolveActiveScheduleGates(schedule, nowDate);
  const allSubs = loadWorkflowSubmissions(catalog);
  const myLeaderSubs = lecturer ? allSubs.filter((s) => isLecturerLeaderOfSubmission(s, lecturer)) : [];
  const domainsAvailable = Array.from(
    new Set((catalog?.grant_calls || []).map((g) => String(g.domain || "research").toLowerCase()).filter(Boolean))
  );
  const allDomainsInExecution =
    domainsAvailable.length > 0 &&
    domainsAvailable.every((dom) =>
      myLeaderSubs.some(
        (s) => String(s.domain || "research").toLowerCase() === dom && EXECUTION_LOCK_STATES.has(String(s.workflow_state || "").toLowerCase())
      )
    );
  const outputArrears = !isAdmin && lecturer
    ? evaluateLeaderOutputArrears(lecturer, catalog, allSubs)
    : { targetYear: parseScheduleTargetYear(schedule), effectiveYear: Number(schedule.output_block_effective_year ?? 2026), allUnlinkedProjects: [], blockingProjects: [], isBlockedAsLeader: false };
  const leaderOutputBlocked = !isAdmin && Boolean(outputArrears.isBlockedAsLeader);
  const locked = !isAdmin && (!gates.submissionWindowOpen || allDomainsInExecution);
  const reasonBadge = allDomainsInExecution ? "Siklus Berjalan" : leaderOutputBlocked && gates.submissionWindowOpen ? "Tunggakan Luaran" : "Ditutup";
  const phaseRange = gates.phaseDates?.[gates.activePhaseKey]?.rangeLabel || "";
  const reasonText = allDomainsInExecution
    ? "Seluruh bidang hibah Anda (Penelitian & PkM) telah memasuki fase pelaksanaan aktif pada siklus berjalan."
    : `Penerimaan usulan baru otomatis terkunci setelah masa pengajuan berakhir sampai Admin LP2M membuka kembali masa usulan siklus berikutnya. Tahap siklus aktif: ${gates.activePhaseLabel}${phaseRange ? ` (${phaseRange})` : ""}.`;
  return {
    gates,
    locked,
    leaderOutputBlocked,
    outputArrears,
    reasonBadge,
    reasonText,
    allDomainsInExecution,
    myLeaderSubs,
  };
}

export function renderCoLecturerInvitationsCardHtml(submissions = [], lecturer = null) {
  if (!lecturer?.profile) return "";
  const invites = (submissions || []).filter(
    (sub) =>
      sub &&
      String(sub.workflow_state || "").toLowerCase() !== "draft" &&
      (sub.co_lecturers || []).some(
        (m) => isLecturerMemberOfSubmission(m, lecturer) && String(m.approval_status || "pending").toLowerCase() === "pending"
      )
  );
  if (invites.length === 0) return "";

  return `
    <section class="card co-invite-section" aria-label="Persetujuan Anggota Tim Pengusul">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("shield")} Persetujuan Anggota Tim Pengusul (${invites.length})</h3>
          <p class="card-subtitle">Tinjau rincian usulan, berkas PDF yang diunggah Ketua, serta RAB sebelum menyetujui atau menolak keanggotaan tim.</p>
        </div>
        <span class="badge badge-gold">${invites.length} Menunggu Persetujuan</span>
      </div>
      <div style="display:flex;flex-direction:column;gap:14px;">
        ${invites
          .map((sub, idx) => {
            const me = (sub.co_lecturers || []).find((m) => isLecturerMemberOfSubmission(m, lecturer)) || {};
            const st = String(me.approval_status || "pending").toLowerCase();
            const statusBadge =
              st === "approved"
                ? `<span class="badge badge-green">Disetujui</span>`
                : st === "rejected"
                  ? `<span class="badge badge-red">Ditolak</span>`
                  : `<span class="badge badge-gold">Menunggu Persetujuan</span>`;
            const totalRab = Number(sub.total_rab_idr ?? computeRabTotal(sub.rab_items || []));
            const propHref = safePdfHref(sub.proposal_pdf_url);
            const commitHref = safePdfHref(sub.commitment_pdf_url);
            const ecHref = safePdfHref(sub.ethical_clearance_pdf_url);
            const noteId = `co-note-${idx}-${escHtml(sub.submission_id)}`;

            return `
              <article class="co-invite-card" data-co-card="${escHtml(sub.submission_id)}">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
                  <div>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:4px;">
                      <span class="badge ${sub.domain === "pkm" ? "badge-gold" : "badge-blue"}">${escHtml(sub.grant_call_code || (sub.domain === "pkm" ? "MIRA-PKM-2026-1" : "MIRA-RES-2026-1"))}</span>
                      ${statusBadge}
                    </div>
                    <h4 style="margin:0;font-size:15px;color:var(--bima-navy);">${escHtml(sub.title || "(Tanpa Judul)")}</h4>
                    <div style="font-size:12.5px;color:var(--text-secondary);margin-top:2px;">
                      Ketua Pengusul: <b>${escHtml(sub.leader?.name || "-")}</b>${sub.leader?.prodi ? ` (${escHtml(sub.leader.prodi)})` : ""}
                    </div>
                  </div>
                  <div style="font-size:13px;font-weight:700;color:var(--bima-navy);">
                    Total RAB: ${escHtml(formatIdr(totalRab))}
                  </div>
                </div>

                <div style="font-size:12.5px;color:var(--text-secondary);margin-bottom:10px;">
                  <b>Abstrak Ringkas:</b> ${escHtml(sub.abstract_text || "-")}
                </div>

                <div style="padding:10px 12px;border-radius:var(--radius-sm);border:1px solid var(--border-subtle);background:var(--bg-muted);margin-bottom:10px;">
                  <div style="font-size:12.5px;font-weight:700;color:var(--bima-navy);margin-bottom:6px;">Daftar Berkas PDF yang Diunggah Ketua</div>
                  <ul style="margin:0 0 0 18px;font-size:12.5px;">
                    <li>PDF Proposal: ${propHref ? renderPdfOpenActionHtml(propHref, sub.proposal_pdf_name || "Buka PDF Proposal", "btn-outline btn-sm") : "Belum tersedia"}</li>
                    <li>Surat Pernyataan Ketua: ${commitHref ? renderPdfOpenActionHtml(commitHref, sub.commitment_pdf_name || "Buka Surat Pernyataan", "btn-outline btn-sm") : "Belum tersedia"}</li>
                    ${
                      sub.requires_ethical_clearance || ecHref
                        ? `<li>Ethical Clearance: ${ecHref ? renderPdfOpenActionHtml(ecHref, sub.ethical_clearance_pdf_name || "Buka Ethical Clearance", "btn-outline btn-sm") : "Diperlukan (belum diunggah)"}</li>`
                        : ""
                    }
                  </ul>
                </div>

                <details style="margin-bottom:10px;">
                  <summary style="cursor:pointer;font-size:12.5px;font-weight:700;color:var(--bima-blue);">Lihat Rincian Pembiayaan (Tabel RAB &bull; ${(sub.rab_items || []).length} item &bull; Total ${escHtml(formatIdr(totalRab))})</summary>
                  <div class="table-wrap" style="margin-top:8px;">
                    <table class="mira-table">
                      <thead><tr><th>No</th><th>Kategori</th><th>Uraian Item</th><th>Volume</th><th>Harga Satuan</th><th>Subtotal</th></tr></thead>
                      <tbody>
                        ${(sub.rab_items || [])
                          .map(
                            (it, rIdx) => `<tr>
                              <td>${rIdx + 1}</td>
                              <td>${escHtml(it.category || "-")}</td>
                              <td>${escHtml(it.item_name || "-")}</td>
                              <td>${escHtml(it.volume || 0)} ${escHtml(it.unit || "paket")}</td>
                              <td>${escHtml(formatIdr(it.unit_price_idr || 0))}</td>
                              <td><b>${escHtml(formatIdr(it.subtotal_idr ?? Number(it.volume || 0) * Number(it.unit_price_idr || 0)))}</b></td>
                            </tr>`
                          )
                          .join("") || '<tr><td colspan="6">Belum ada rincian RAB.</td></tr>'}
                      </tbody>
                    </table>
                  </div>
                </details>

                <div class="form-group" style="margin-bottom:10px;">
                  <label class="form-label" for="${noteId}">Catatan Singkat Anggota (Opsional)</label>
                  <input type="text" class="form-control" id="${noteId}" data-co-note-for="${escHtml(sub.submission_id)}" value="${escHtml(me.approval_note || "")}" placeholder="Tulis catatan konfirmasi atau alasan penolakan (opsional)..." />
                </div>

                <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
                  <button type="button" class="btn btn-primary btn-sm" data-co-action="approved" data-co-sub="${escHtml(sub.submission_id)}" data-co-note-id="${noteId}">${svgIcon("check-circle")} Setujui Bergabung</button>
                  <button type="button" class="btn btn-danger btn-sm" data-co-action="rejected" data-co-sub="${escHtml(sub.submission_id)}" data-co-note-id="${noteId}">${svgIcon("x")} Tolak</button>
                  ${me.approval_at ? `<span style="font-size:12px;color:var(--text-muted);">Terakhir diperbarui: ${escHtml(String(me.approval_at).slice(0, 16).replace("T", " "))}</span>` : ""}
                </div>
              </article>
            `;
          })
          .join("")}
      </div>
    </section>
  `;
}

export function bindCoLecturerInvitationHandlers(container, ctx, onUpdated) {
  const { catalog, lecturer, onToast } = ctx;
  const myKey = String(lecturer?.profile?.key || "").trim();
  container.querySelectorAll("[data-co-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const subId = btn.getAttribute("data-co-sub");
      const status = btn.getAttribute("data-co-action");
      const noteId = btn.getAttribute("data-co-note-id");
      const escapedNoteId = noteId && globalThis.CSS?.escape ? globalThis.CSS.escape(noteId) : noteId;
      const note = escapedNoteId ? container.querySelector(`#${escapedNoteId}`)?.value?.trim() || "" : "";
      if (!subId || !myKey) return;
      btn.disabled = true;
      try {
        updateCoLecturerApproval(subId, myKey, status, note, catalog);
        const syncRes = await syncWorkflowToLocalServer("/api/local/co-lecturer-approval", {
          submission_id: subId,
          lecturer_key: myKey,
          status,
          note,
        });
        if (syncRes?.synced && syncRes?.submission) {
          upsertWorkflowSubmission(syncRes.submission, catalog);
        }
        onToast?.(
          status === "approved"
            ? "Persetujuan bergabung sebagai anggota tim berhasil disimpan."
            : "Penolakan undangan anggota tim berhasil dicatat."
        );
        ctx.onNotificationsChanged?.();
        if (status === "approved" && typeof ctx.onNavigate === "function") {
          ctx.onNavigate("dashboard");
        } else if (typeof onUpdated === "function") {
          onUpdated();
        }
      } catch (err) {
        btn.disabled = false;
        onToast?.(err.message || "Gagal memperbarui status persetujuan anggota.", true);
      }
    });
  });
}

export function renderProposalPage(container, ctx) {
  const { catalog, lecturer, state, onToast, openConfirmModal } = ctx;
  const grantCalls = catalog?.grant_calls || [];
  const flatTax = catalog?.taxonomies?.flat || [];
  const lecturersDir = catalog?.lecturers_directory || [];
  const userHash = lecturer?.profile?.user_hash || "";
  const isAdmin = Boolean(ctx.authAdapter?.isAdmin?.());
  const lockInfo = getSubmissionLockInfo(catalog, lecturer, isAdmin);
  const gates = ctx.gates || lockInfo.gates;
  const isSubmissionLocked = ctx.submissionLocked !== undefined ? Boolean(ctx.submissionLocked) : lockInfo.locked;
  const outputArrears = lockInfo.outputArrears;
  const isLeaderArrearsBlocked = Boolean(lockInfo.leaderOutputBlocked);
  let customLinksForHistory = [];
  if (userHash && globalThis.localStorage) {
    try {
      const rawCl = globalThis.localStorage.getItem(`mira_output_links_v1:${userHash}`);
      const parsedCl = rawCl ? JSON.parse(rawCl) : [];
      customLinksForHistory = Array.isArray(parsedCl) ? parsedCl : [];
    } catch {
      customLinksForHistory = [];
    }
  }
  const outputLinkRecords = loadOutputLinkSubmissions(catalog);

  if (!state.proposalDraft) {
    const gc = grantCalls.find((g) => Number(g.id) === Number(state.selectedGrantCallId)) || grantCalls[0];
    state.proposalDraft = createEmptyProposalDraft(gc, lecturer.profile, catalog);
  }
  const draft = state.proposalDraft;
  if (!draft._touched || typeof draft._touched !== "object") draft._touched = {};
  if (!Array.isArray(draft.sdg_extra)) {
    const list = buildSdgList(draft.sdg_primary, [], draft.sdg_list);
    draft.sdg_primary = list[0];
    draft.sdg_extra = list.slice(1);
    draft.sdg_list = list;
  } else {
    draft.sdg_list = buildSdgList(draft.sdg_primary, draft.sdg_extra, draft.sdg_list);
  }
  const touched = draft._touched;
  const submitAttempted = Boolean(draft._submitAttempted);

  const currentGc = grantCalls.find((g) => Number(g.id) === Number(draft.grant_call_id)) || grantCalls[0];
  const activeDomain = currentGc?.domain || draft.domain || "research";
  const domainSchemes = getSchemesForDomain(catalog, activeDomain);
  const currentScheme = getSchemeByCode(catalog, activeDomain, draft.scheme_code) || domainSchemes[0] || null;
  if (currentScheme && !draft.scheme_code) {
    draft.scheme_code = currentScheme.code;
    draft.scheme_name = currentScheme.label;
    draft.scheme_max_budget_idr = Number(currentScheme.max_budget_idr || 0);
    draft.scheme_target_output = currentScheme.target_output || "";
    if (!draft.target_output_type && currentScheme.default_output_type) {
      draft.target_output_type = currentScheme.default_output_type;
    }
  }
  const roadmapsList = getInstitutionalRoadmaps(catalog);
  const partnersDirectory = getPartnerDirectory(catalog);
  const domainTemplates = filterTemplatesByDomain(catalog?.templates || [], activeDomain);
  const savedDrafts = loadProposalDrafts(userHash);
  const allSubs = loadWorkflowSubmissions(catalog);
  const quotaProposals = combineQuotaProposals(catalog, userHash);

  const mySubmittedList = allSubs.filter(
    (s) =>
      (String(s.workflow_state || "").toLowerCase() !== "draft" ||
        Boolean(s.returned_by_admin || s.return_reason || s.administrative_comment)) &&
      (isLecturerLeaderOfSubmission(s, lecturer) || (s.co_lecturers || []).some((m) => isLecturerMemberOfSubmission(m, lecturer)))
  );

  const totalRab = computeRabTotal(draft.rab_items);
  const maxBudget = Number(currentScheme?.max_budget_idr || draft.scheme_max_budget_idr || currentGc?.max_budget_idr || 2000000);
  const pct = maxBudget > 0 ? Math.min(100, Math.round((totalRab / maxBudget) * 100)) : 0;
  const overBudget = totalRab > maxBudget;
  const quotaUsage = computeCallQuotaUsage(catalog, quotaProposals, currentGc, draft.submission_id);
  const myQuota = getLecturerQuotaFromUsage(quotaUsage, lecturer?.profile || draft.leader, catalog);
  const allCallQuotas = grantCalls.map((gc) => {
    const usage = Number(gc.id) === Number(currentGc?.id)
      ? quotaUsage
      : computeCallQuotaUsage(catalog, quotaProposals, gc, draft.submission_id);
    const mine = getLecturerQuotaFromUsage(usage, lecturer?.profile || draft.leader, catalog);
    return {
      gc,
      domainLabel: gc.domain === "pkm" ? "PkM" : "Penelitian",
      mine,
    };
  });
  const quotaCtx = { catalog, drafts: quotaProposals, lecturer };
  const valRes = validateProposalDraft(draft, currentGc, catalog, quotaCtx);

  const showErr = (fieldKey) => {
    const msg = valRes.fieldErrors?.[fieldKey];
    if (!msg) return "";
    if (submitAttempted || touched[fieldKey]) return msg;
    return "";
  };

  // Show checklist only after submit attempt or when touched fields / hard quota blocks fail
  const visibleErrors = submitAttempted
    ? valRes.errors
    : Object.entries(valRes.fieldErrors || {})
        .filter(([k]) => touched[k] || k === "quota_leader" || k === "co_lecturers" || (k === "rab_items" && overBudget && draft.step === 3) || (k === "lyra" && draft.lyra_result?.discontinued))
        .map(([, msg]) => msg);

  const facultyProdiMap = getFacultyProdiMap(catalog);
  const facultyOptions = Object.keys(facultyProdiMap);
  if (!draft.faculty && lecturer?.profile) {
    const resolved = resolveLecturerFacultyProdi(lecturer.profile, catalog);
    if (resolved.faculty) draft.faculty = resolved.faculty;
    if (resolved.prodi) draft.prodi = resolved.prodi;
  }
  const prodiOptions = draft.faculty && Array.isArray(facultyProdiMap[draft.faculty]) ? facultyProdiMap[draft.faculty] : [];

  const excelTax = resolveExcelTaxonomyOptions(catalog, draft.rumpun_ilmu, draft.pohon_ilmu);
  const useExcelTax = excelTax.rows.length > 0;
  const rumpunList = useExcelTax ? [] : filterTaxonomiesByParent(flatTax, "rumpun");
  const pohonList = useExcelTax ? [] : (draft.rumpun_id ? filterTaxonomiesByParent(flatTax, "pohon", draft.rumpun_id) : []);
  const cabangList = useExcelTax ? [] : (draft.pohon_id ? filterTaxonomiesByParent(flatTax, "cabang", draft.pohon_id) : []);

  const historyItems = [
    ...(lecturer.researches || []).map((r) => ({ ...r, _dom: "Penelitian" })),
    ...(lecturer.pkms || []).map((p) => ({ ...p, _dom: "PkM" })),
  ].sort((a, b) => Number(b.implementation_year || b.proposal_year || 0) - Number(a.implementation_year || a.proposal_year || 0));

  const schemeErr = showErr("scheme_code");
  const facultyErr = showErr("faculty");
  const prodiErr = showErr("prodi");
  const titleErr = showErr("title");
  const absErr = showErr("abstract_text");
  const taxErr = showErr("science_taxonomy_id");
  const keywordsErr = showErr("keywords");
  const tktErr = showErr("tkt_level");
  const sdgErr = showErr("sdg_primary");
  const roadmapErr = showErr("institutional_roadmap");
  const partnerErr = showErr("partner_name");
  const partnerLevelErr = showErr("partner_level");
  const partnerTypeErr = showErr("partner_type");
  const partnerStmtErr = showErr("partner_statement_url");
  const studentsErr = showErr("students");
  const rabErr = (overBudget || touched.rab_items || submitAttempted) ? valRes.fieldErrors?.rab_items || "" : "";
  const outputTypeErr = showErr("target_output_type");
  const lyraErr = showErr("lyra");
  const pdfErr = showErr("proposal_pdf_url");
  const commitErr = showErr("commitment_pdf_url");
  const ethicalErr = showErr("ethical_clearance_pdf_url");
  const integrityErr = showErr("integrity_confirmed");
  const revStatus = computeRevisionStatus(draft);
  const ethicalTpl = (catalog?.templates || []).find((t) => t.domain === "ethical_clearance");

  const activeRaporSubId = state.selectedRaporSubId || mySubmittedList[0]?.submission_id || "";
  const activeRaporSub = mySubmittedList.find((s) => s.submission_id === activeRaporSubId) || mySubmittedList[0] || null;

  const reportData = state.proposerReportState?.proposal
    ? buildProposerReportCard({
        proposal: state.proposerReportState.proposal,
        deskEval: state.proposerReportState.deskEval,
        reviews: state.proposerReportState.reviews || [],
        validatorDecision: state.proposerReportState.validatorDecision,
      })
    : activeRaporSub
      ? buildProposerReportCard({
          proposal: activeRaporSub,
          deskEval: activeRaporSub.desk_eval || null,
          reviews: (activeRaporSub.reviews || []).filter((r) => !r.stage || String(r.stage).toLowerCase() === "proposal"),
          validatorDecision: activeRaporSub.validator_decision
            ? {
                ...activeRaporSub.validator_decision,
                workflow_state: activeRaporSub.workflow_state,
                approved_total_idr: activeRaporSub.approved_budget_idr ?? activeRaporSub.validator_decision.approved_budget_idr,
                decision_note: activeRaporSub.decision_notes || activeRaporSub.validator_decision.reason,
                contract_number: activeRaporSub.contract_number || "",
              }
            : null,
        })
      : null;

  const coInviteCardHtml = renderCoLecturerInvitationsCardHtml(allSubs, lecturer);
  const sdgOptionsMerged = SDG_OPTIONS.includes(draft.sdg_primary)
    ? SDG_OPTIONS
    : [draft.sdg_primary, ...SDG_OPTIONS].filter(Boolean);
  const sdgExtras = Array.isArray(draft.sdg_extra) ? draft.sdg_extra : [];

  const editingReturned = Boolean(
    state.proposalDraft?.submission_id &&
      (String(state.proposalDraft.workflow_state || "").toLowerCase() === "returned_for_revision" ||
        Boolean(state.proposalDraft.returned_by_admin))
  );

  const lockedBannerHtml = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${svgIcon("lock")} Penerimaan Usulan Hibah Baru (${escHtml(lockInfo.reasonBadge)})</h2>
          <p class="card-subtitle">${escHtml(gates.scheduleSummary)}</p>
        </div>
        <span class="badge badge-gold">${svgIcon("lock")} ${escHtml(lockInfo.reasonBadge)}</span>
      </div>
      <div class="alert alert-warn" role="status">
        <b>Pengajuan Usulan Baru Sedang Terkunci:</b> ${escHtml(lockInfo.reasonText)}
        <div style="margin-top:8px;">Anda tetap dapat memantau Rapor Hasil Seleksi, menanggapi undangan anggota tim pengusul, atau melanjutkan aktivitas pada menu aktif di bawah ini:</div>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary btn-sm" data-goto-menu="execution">${svgIcon("clipboard")} Pelaksanaan, Monev &amp; Laporan</button>
        <button type="button" class="btn btn-outline btn-sm" data-goto-menu="external">${svgIcon("globe")} Hibah Eksternal (BIMA / BRIN)</button>
        <button type="button" class="btn btn-outline btn-sm" data-goto-menu="linker">${svgIcon("link")} Tautan Riset &harr; Publikasi</button>
      </div>
    </div>
  `;

  const wizardCardHtml = `
    <div class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">${svgIcon("file-text")} Wizard Usulan Hibah Baru (Standar MIRA)</h2>
          <p class="card-subtitle">Lengkapi 4 tahapan usulan, cek pagu RAB secara langsung, dan verifikasi mutu jurnal target melalui LYRA.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-new-draft">${svgIcon("plus")} Buat Draf Baru</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-save-draft">${svgIcon("save")} Simpan Draf</button>
          <button type="button" class="btn btn-outline btn-sm" id="btn-print-proposal">${svgIcon("printer")} Cetak / Simpan PDF Kompilasi Usulan</button>
        </div>
      </div>

      <div style="padding:10px 12px;border:1px solid var(--border-subtle);border-radius:var(--radius-md);background:var(--bg-muted);margin-bottom:14px;">
        <div style="font-size:12.5px;font-weight:700;color:var(--bima-navy);margin-bottom:6px;display:flex;align-items:center;gap:6px;">
          ${svgIcon("folder")} ${activeDomain === "pkm" ? "Pintasan Template Resmi PkM (5 Dokumen)" : "Pintasan Template Resmi Penelitian (5 Dokumen)"}
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;">
          ${domainTemplates
            .map((t) => `<a class="btn btn-outline btn-sm" href="${escHtml(t.download_url)}" download>${svgIcon("download")} ${escHtml(t.filename)}</a>`)
            .join("")}
        </div>
      </div>

      <div class="quota-strip-card" id="wiz-quota-strip" style="margin-bottom:14px;">
        <div class="quota-strip-header">
          <strong>${svgIcon("shield")} Kuota Pengusulan Anda per Bidang (Maks. 1&times; Ketua &bull; 2&times; Anggota)</strong>
          <span class="quota-strip-note">Terpisah untuk Penelitian &amp; PkM; draf belum dikirim &amp; ditolak tidak memotong kuota.</span>
        </div>
        <div class="quota-pills-row">
          ${allCallQuotas
            .map(
              (item) => `
            <div class="quota-pill ${Number(item.gc.id) === Number(currentGc?.id) ? "is-selected" : ""} ${!item.mine.can_be_leader ? "is-full" : ""}">
              <span><b>${escHtml(item.domainLabel)}</b> (${escHtml(item.gc.code)}): Ketua <b>${item.mine.leader_used}/${item.mine.leader_max}</b> &bull; Anggota <b>${item.mine.member_used}/${item.mine.member_max}</b></span>
              ${!item.mine.can_be_leader ? `<span class="badge badge-red">Ketua Penuh</span>` : `<span class="badge badge-green">Tersedia</span>`}
            </div>`
            )
            .join("")}
        </div>
        ${
          !myQuota.can_be_leader
            ? `<div class="alert alert-danger" role="alert" style="margin:10px 0 0;">
                 <b>Kuota Ketua Penuh (${myQuota.leader_used}/${myQuota.leader_max}) pada ${escHtml(currentGc?.code || "-")}:</b>
                 Anda sudah mencapai batas maksimal sebagai Ketua pada gelombang ini. Ajukan di bidang lain atau bergabung sebagai Anggota di usulan dosen lain.
               </div>`
            : ""
        }
      </div>

      ${renderTimelineWidgetHtml({
        idPrefix: "wiz-tl",
        workflowState: reportData?.workflow_state || draft.workflow_state || "draft",
        completedReviews: reportData?.reviews?.completed_count || 0,
        revisionDueAt: revStatus.isReturned ? draft.revision_due_at : "",
        administrativeStatus: String(reportData?.desk_eval?.status_label || "").toLowerCase().includes("tolak") ? "rejected" : "",
        scheduleDates: gates.phaseDates,
        title: "Posisi Usulan Saat Ini (Siklus 7-Tahap)",
        subtitle: "Klik node tahap untuk melihat aktor, kewajiban, jadwal, dan posisi usulan terpilih.",
        selectedStageIdx: state.wizTimelineIdx ?? null,
        compact: true,
      })}

      <div class="stepper" style="margin-bottom:18px;" role="tablist" aria-label="Tahapan Wizard Usulan">
        ${[
          [1, "Identitas & Skema", "Skema, Roadmap, Mitra"],
          [2, "Tim & Mahasiswa", `Min. ${currentGc?.min_students || 2} Mahasiswa`],
          [3, "RAB Terkelompok", `Maks. ${formatIdr(maxBudget)}`],
          [4, "Luaran & LYRA Gate", "Cek Scopus/SINTA/DOAJ"],
        ]
          .map(
            ([num, lbl, sub]) => `
          <button type="button" class="step-box ${draft.step === num ? "active" : draft.step > num ? "done" : ""}" data-wiz-step="${num}" style="cursor:pointer;text-align:left;" aria-current="${draft.step === num ? "step" : "false"}">
            <span class="step-num">${num}</span>
            <span class="step-text"><strong>${escHtml(lbl)}</strong><span>${escHtml(sub)}</span></span>
          </button>`
          )
          .join("")}
      </div>

      ${
        revStatus.isReturned
          ? `<div class="alert ${revStatus.isOverdue ? "alert-danger" : "alert-warn"}" role="alert" id="wiz-revision-banner">
               <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
                 <b>${
                   revStatus.isReturnedToDraft
                     ? "Usulan Dikembalikan ke Draft oleh Admin LP2M — Silakan Perbaiki & Kirim Ulang"
                     : revStatus.isOverdue
                       ? "Tenggat 7 Hari Perbaikan Terlewat — Menunggu Keputusan Admin LP2M"
                       : "Usulan Dikembalikan ke Draft untuk Perbaikan (Batas 7 Hari)"
                 }</b>
                 <span class="badge ${revStatus.isOverdue ? "badge-red" : "badge-gold"}">
                   ${
                     revStatus.isReturnedToDraft
                       ? "Perlu Perbaikan (Draft)"
                       : revStatus.isOverdue
                         ? `Tenggat Terlewat (${escHtml(revStatus.dueLabel)})`
                         : `Sisa ${revStatus.daysRemaining ?? 0} hari${revStatus.dueLabel ? ` — batas ${escHtml(revStatus.dueLabel)}` : ""}`
                   }
                 </span>
               </div>
               ${revStatus.notes ? `<div><b>Catatan Admin LP2M:</b> ${escHtml(revStatus.notes)}</div>` : ""}
             </div>`
          : ""
      }

      ${
        valRes.ok
          ? `<div class="alert alert-success" role="status">${svgIcon("check-circle")} Seluruh syarat usulan terpenuhi (termasuk pagu RAB skema, roadmap institut, mitra, jumlah mahasiswa, dan LYRA Gate). Usulan siap dikirim ke LP2M.</div>`
          : visibleErrors.length > 0
            ? `<div class="alert alert-warn" role="alert"><b>Checklist Kelayakan Usulan (${visibleErrors.length} catatan perlu dilengkapi):</b><ul style="margin:6px 0 0 18px;">${visibleErrors.map((e) => `<li>${escHtml(e)}</li>`).join("")}</ul></div>`
            : `<div class="alert alert-info">Isi formulir usulan pada setiap langkah. Validasi per kolom akan muncul setelah kolom diisi atau saat Anda menekan tombol <b>Lanjut Langkah</b>.</div>`
      }

      ${
        draft.step === 1
          ? (() => {
              const partnerQuery = String(state._partnerModalSearch ?? draft._partnerSearch ?? "").trim().toLowerCase();
              const partnerLevelFilter = String(state._partnerModalLevel || "Semua").trim();
              const getPartnerLevel = (p) => String(p?.tingkat_mitra || p?.source_partner_level || "Nasional").trim();
              const getPartnerType = (p) => String(p?.jenis_mitra || p?.source_partner_type || p?.organization_type || "Mitra Kerja Sama").trim();
              const filteredPartners = partnersDirectory.filter((p) => {
                const lvl = getPartnerLevel(p);
                if (partnerLevelFilter !== "Semua" && lvl.toLowerCase() !== partnerLevelFilter.toLowerCase()) {
                  return false;
                }
                if (!partnerQuery) return true;
                return (
                  String(p.name || "").toLowerCase().includes(partnerQuery) ||
                  String(p.partner_code || "").toLowerCase().includes(partnerQuery) ||
                  getPartnerType(p).toLowerCase().includes(partnerQuery) ||
                  lvl.toLowerCase().includes(partnerQuery)
                );
              });
              const isCustomPartner = draft.partner_mode === "custom" || draft.partner_id === "__CUSTOM__";
              const selectedRoadmapInList = roadmapsList.some((r) => r.title === draft.institutional_roadmap);
              const isCustomRoadmap = Boolean(draft._customRoadmapMode || (draft.institutional_roadmap && !selectedRoadmapInList));
              const hasPartnerSelected = !isCustomPartner && Boolean(String(draft.partner_name || "").trim());
              return `
        <div class="grid-2">
          <div class="form-group">
            <label class="form-label" for="wiz-grant-call">Gelombang &amp; Domain Hibah *</label>
            <select class="form-select" id="wiz-grant-call">
              ${grantCalls
                .map(
                  (g) => `<option value="${g.id}" ${Number(g.id) === Number(draft.grant_call_id) ? "selected" : ""}>[${escHtml(g.domain === "pkm" ? "PKM" : "PENELITIAN")}] ${escHtml(g.title)} (Maks. ${escHtml(formatIdr(g.max_budget_idr))})</option>`
                )
                .join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="wiz-scheme-code">Skema Hibah Terkelompok *</label>
            <select class="form-select ${schemeErr ? "is-invalid" : ""}" id="wiz-scheme-code" ${schemeErr ? 'aria-invalid="true" aria-describedby="err-wiz-scheme-code"' : ""}>
              ${domainSchemes
                .map(
                  (sc) => `<option value="${escHtml(sc.code)}" ${sc.code === (currentScheme?.code || draft.scheme_code) ? "selected" : ""}>${escHtml(sc.label)} — Maks. ${escHtml(formatIdr(sc.max_budget_idr))}/tahun</option>`
                )
                .join("")}
            </select>
            ${schemeErr ? `<div class="field-error" id="err-wiz-scheme-code" role="alert">${escHtml(schemeErr)}</div>` : ""}
          </div>
        </div>
        <div class="grid-2">
          <div class="form-group">
            <label class="form-label" for="wiz-faculty">Fakultas Pengusul *</label>
            <select class="form-select ${facultyErr ? "is-invalid" : ""}" id="wiz-faculty" ${facultyErr ? 'aria-invalid="true" aria-describedby="err-wiz-faculty"' : ""}>
              <option value="">-- Pilih Fakultas --</option>
              ${facultyOptions.map((fac) => `<option value="${escHtml(fac)}" ${fac === draft.faculty ? "selected" : ""}>${escHtml(fac)}</option>`).join("")}
            </select>
            ${facultyErr ? `<div class="field-error" id="err-wiz-faculty" role="alert">${escHtml(facultyErr)}</div>` : ""}
          </div>
          <div class="form-group">
            <label class="form-label" for="wiz-prodi">Program Studi *</label>
            <select class="form-select ${prodiErr ? "is-invalid" : ""}" id="wiz-prodi" ${!draft.faculty ? "disabled" : ""} ${prodiErr ? 'aria-invalid="true" aria-describedby="err-wiz-prodi"' : ""}>
              <option value="">-- Pilih Program Studi --</option>
              ${prodiOptions.map((pr) => `<option value="${escHtml(pr)}" ${pr === draft.prodi ? "selected" : ""}>${escHtml(pr)}</option>`).join("")}
            </select>
            ${prodiErr ? `<div class="field-error" id="err-wiz-prodi" role="alert">${escHtml(prodiErr)}</div>` : ""}
          </div>
        </div>
        <div class="mira-dossier-box" style="margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <strong>Panduan Skema &amp; Plafon RAB (${activeDomain === "pkm" ? "Pengabdian kepada Masyarakat" : "Penelitian"})</strong>
            <span class="badge ${!myQuota.can_be_leader ? "badge-red" : "badge-blue"}">
              Kuota Anda: Ketua ${myQuota.leader_used}/${myQuota.leader_max} &bull; Anggota ${myQuota.member_used}/${myQuota.member_max}
            </span>
          </div>
          <div class="table-wrap">
            <table class="mira-table mira-scheme-guide-table">
              <thead><tr><th>Kode</th><th>Nama Skema</th><th>${activeDomain === "pkm" ? "Target Dampak" : "Target Luaran Wajib"}</th><th>Dana Maksimal / Tahun</th></tr></thead>
              <tbody>
                ${domainSchemes
                  .map(
                    (sc) => `<tr class="${sc.code === (currentScheme?.code || draft.scheme_code) ? "is-active-scheme" : ""}">
                      <td><span class="badge ${sc.code === (currentScheme?.code || draft.scheme_code) ? "badge-blue" : "badge-slate"}">${escHtml(sc.code)}</span></td>
                      <td><b>${escHtml(sc.name)}</b></td>
                      <td>${escHtml(sc.target_output)}</td>
                      <td class="num-col"><b>${escHtml(formatIdr(sc.max_budget_idr))}</b></td>
                    </tr>`
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
          <div style="font-size:12px;color:var(--text-secondary);margin-top:6px;">
            Min. Mahasiswa: <b>${escHtml(currentGc?.min_students || 2)}</b> &bull;
            ${Number(currentGc?.requires_partner) === 1 ? "<b>Wajib Mitra Sasaran</b>" : "Mitra Opsional"} &bull;
            Plafon RAB Skema Terpilih (<b>${escHtml(currentScheme?.code || "-")}</b>): <b>${escHtml(formatIdr(maxBudget))}</b>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" for="wiz-title">Judul Usulan *</label>
          <input type="text" class="form-control ${titleErr ? "is-invalid" : ""}" id="wiz-title" value="${escHtml(draft.title)}" placeholder="Masukkan judul penelitian/pengabdian yang jelas dan spesifik..." ${titleErr ? 'aria-invalid="true" aria-describedby="err-wiz-title"' : ""} />
          ${titleErr ? `<div class="field-error" id="err-wiz-title" role="alert">${escHtml(titleErr)}</div>` : ""}
        </div>
        <div class="form-group">
          <label class="form-label" for="wiz-abstract">Abstrak Ringkas *</label>
          <textarea class="form-textarea ${absErr ? "is-invalid" : ""}" id="wiz-abstract" rows="3" placeholder="Ringkasan latar belakang, metode, dan target luaran..." ${absErr ? 'aria-invalid="true" aria-describedby="err-wiz-abstract"' : ""}>${escHtml(draft.abstract_text)}</textarea>
          ${absErr ? `<div class="field-error" id="err-wiz-abstract" role="alert">${escHtml(absErr)}</div>` : ""}
        </div>
        <div class="grid-3">
          ${
            useExcelTax
              ? `
          <div class="form-group">
            <label class="form-label" for="wiz-rumpun">Taksonomi 1: Rumpun Ilmu *</label>
            <select class="form-select ${taxErr && !draft.rumpun_ilmu ? "is-invalid" : ""}" id="wiz-rumpun" ${taxErr && !draft.rumpun_ilmu ? 'aria-invalid="true"' : ""}>
              <option value="">-- Pilih Rumpun Ilmu --</option>
              ${excelTax.rumpunList.map((r) => `<option value="${escHtml(r)}" ${r === draft.rumpun_ilmu ? "selected" : ""}>${escHtml(r)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="wiz-pohon">Taksonomi 2: Pohon Ilmu *</label>
            <select class="form-select ${taxErr && draft.rumpun_ilmu && !draft.pohon_ilmu ? "is-invalid" : ""}" id="wiz-pohon" ${!draft.rumpun_ilmu ? "disabled" : ""} ${taxErr && draft.rumpun_ilmu && !draft.pohon_ilmu ? 'aria-invalid="true"' : ""}>
              <option value="">-- Pilih Pohon Ilmu --</option>
              ${excelTax.pohonList.map((p) => `<option value="${escHtml(p)}" ${p === draft.pohon_ilmu ? "selected" : ""}>${escHtml(p)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="wiz-cabang">Taksonomi 3: Cabang Ilmu *</label>
            <select class="form-select ${taxErr ? "is-invalid" : ""}" id="wiz-cabang" ${!draft.pohon_ilmu ? "disabled" : ""} ${taxErr ? 'aria-invalid="true" aria-describedby="err-wiz-cabang"' : ""}>
              <option value="">-- Pilih Cabang Ilmu --</option>
              ${excelTax.cabangList.map((c) => `<option value="${escHtml(c)}" ${c === draft.cabang_ilmu ? "selected" : ""}>${escHtml(c)}</option>`).join("")}
            </select>
            ${taxErr ? `<div class="field-error" id="err-wiz-cabang" role="alert">${escHtml(taxErr)}</div>` : ""}
          </div>`
              : `
          <div class="form-group">
            <label class="form-label" for="wiz-rumpun">Taksonomi 1: Rumpun Ilmu *</label>
            <select class="form-select ${taxErr && !draft.rumpun_id ? "is-invalid" : ""}" id="wiz-rumpun" ${taxErr && !draft.rumpun_id ? 'aria-invalid="true"' : ""}>
              <option value="">-- Pilih Rumpun --</option>
              ${rumpunList.map((r) => `<option value="${r.id}" ${String(r.id) === String(draft.rumpun_id) ? "selected" : ""}>${escHtml(r.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="wiz-pohon">Taksonomi 2: Pohon Ilmu *</label>
            <select class="form-select ${taxErr && draft.rumpun_id && !draft.pohon_id ? "is-invalid" : ""}" id="wiz-pohon" ${!draft.rumpun_id ? "disabled" : ""} ${taxErr && draft.rumpun_id && !draft.pohon_id ? 'aria-invalid="true"' : ""}>
              <option value="">-- Pilih Pohon --</option>
              ${pohonList.map((p) => `<option value="${p.id}" ${String(p.id) === String(draft.pohon_id) ? "selected" : ""}>${escHtml(p.name)}</option>`).join("")}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="wiz-cabang">Taksonomi 3: Cabang Ilmu *</label>
            <select class="form-select ${taxErr ? "is-invalid" : ""}" id="wiz-cabang" ${!draft.pohon_id ? "disabled" : ""} ${taxErr ? 'aria-invalid="true" aria-describedby="err-wiz-cabang"' : ""}>
              <option value="">-- Pilih Cabang --</option>
              ${cabangList.map((c) => `<option value="${c.id}" ${String(c.id) === String(draft.science_taxonomy_id) ? "selected" : ""}>${escHtml(c.name)}</option>`).join("")}
            </select>
            ${taxErr ? `<div class="field-error" id="err-wiz-cabang" role="alert">${escHtml(taxErr)}</div>` : ""}
          </div>`
          }
        </div>
        <div class="mira-dossier-box" style="margin-bottom:14px;">
          <div class="mira-section-heading">Kesesuaian Roadmap Penelitian &amp; Pengabdian ITB Asia Malang</div>
          <div class="grid-3">
            <div class="form-group">
              <label class="form-label" for="wiz-institutional-roadmap">Roadmap Institut (WAJIB) *</label>
              <select class="form-select ${roadmapErr ? "is-invalid" : ""}" id="wiz-institutional-roadmap" ${roadmapErr ? 'aria-invalid="true" aria-describedby="err-wiz-inst-roadmap"' : ""}>
                <option value="">-- Pilih Tema Roadmap Institut --</option>
                ${roadmapsList
                  .map(
                    (rm) => `<option value="${escHtml(rm.title)}" ${!isCustomRoadmap && rm.title === draft.institutional_roadmap ? "selected" : ""}>${escHtml(rm.title)} (${escHtml(rm.period_label || "2025–2040")})</option>`
                  )
                  .join("")}
                <option value="__OTHER__" ${isCustomRoadmap ? "selected" : ""}>Lainnya (Ketik Tema Spesifik)</option>
              </select>
              ${
                isCustomRoadmap
                  ? `<input type="text" class="form-control ${roadmapErr ? "is-invalid" : ""}" id="wiz-institutional-roadmap-custom" style="margin-top:6px;" value="${escHtml(draft.institutional_roadmap)}" placeholder="Tuliskan pilar/tema Roadmap Institut..." />`
                  : ""
              }
              ${roadmapErr ? `<div class="field-error" id="err-wiz-inst-roadmap" role="alert">${escHtml(roadmapErr)}</div>` : ""}
            </div>
            <div class="form-group">
              <label class="form-label" for="wiz-group-name">Nama Kelompok / Research Group (Opsional)</label>
              <input type="text" class="form-control" id="wiz-group-name" value="${escHtml(draft.group_name)}" placeholder="misal: RG Applied AI &amp; Digital UMKM" />
            </div>
            <div class="form-group">
              <label class="form-label" for="wiz-group-roadmap">Roadmap Kelompok (Opsional)</label>
              <input type="text" class="form-control" id="wiz-group-roadmap" value="${escHtml(draft.group_roadmap)}" placeholder="misal: Hilirisasi Model Ekosistem Cerdas 2026" />
            </div>
          </div>
        </div>
        <div class="grid-3">
          <div class="form-group">
            <label class="form-label" for="wiz-keywords">Kata Kunci (dipisah koma) *</label>
            <input type="text" class="form-control ${keywordsErr ? "is-invalid" : ""}" id="wiz-keywords" value="${escHtml(draft.keywords)}" placeholder="misal: UMKM, literasi digital, NLP" ${keywordsErr ? 'aria-invalid="true" aria-describedby="err-wiz-keywords"' : ""} />
            ${keywordsErr ? `<div class="field-error" id="err-wiz-keywords" role="alert">${escHtml(keywordsErr)}</div>` : ""}
          </div>
          <div class="form-group">
            <label class="form-label" for="wiz-tkt">Target TKT (1–9) *</label>
            <input type="number" min="1" max="9" class="form-control ${tktErr ? "is-invalid" : ""}" id="wiz-tkt" value="${escHtml(draft.tkt_level)}" ${tktErr ? 'aria-invalid="true" aria-describedby="err-wiz-tkt"' : ""} />
            ${tktErr ? `<div class="field-error" id="err-wiz-tkt" role="alert">${escHtml(tktErr)}</div>` : ""}
          </div>
          <div class="form-group">
            <label class="form-label" for="wiz-sdg">SDG Utama (1–17) *</label>
            <select class="form-select ${sdgErr ? "is-invalid" : ""}" id="wiz-sdg" ${sdgErr ? 'aria-invalid="true" aria-describedby="err-wiz-sdg"' : ""}>
              ${sdgOptionsMerged
                .map((opt) => `<option value="${escHtml(opt)}" ${opt === draft.sdg_primary ? "selected" : ""}>${escHtml(opt)}</option>`)
                .join("")}
            </select>
            ${sdgErr ? `<div class="field-error" id="err-wiz-sdg" role="alert">${escHtml(sdgErr)}</div>` : ""}
          </div>
        </div>
        <fieldset class="sdg-extra-fieldset">
          <legend class="form-label" style="margin-bottom:6px;">SDG Tambahan (Opsional, maks. 3) &mdash; Terpilih: ${sdgExtras.length}/3</legend>
          <div class="sdg-chips-grid">
            ${SDG_OPTIONS.map((opt, idx) => {
              const isPrimary = opt === draft.sdg_primary;
              const isChecked = !isPrimary && sdgExtras.includes(opt);
              const chipId = `wiz-sdg-extra-${idx}`;
              return `
                <label class="sdg-chip-label ${isChecked ? "is-checked" : ""} ${isPrimary ? "is-primary" : ""}" for="${chipId}">
                  <input type="checkbox" id="${chipId}" data-sdg-extra="${escHtml(opt)}" ${isChecked ? "checked" : ""} ${isPrimary ? "disabled" : ""} />
                  <span>${escHtml(opt)}${isPrimary ? " (Utama)" : ""}</span>
                </label>`;
            }).join("")}
          </div>
        </fieldset>
        <div class="mira-dossier-box" style="margin-top:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <span class="mira-section-heading" style="margin:0;">Mitra Sasaran / Kolaborasi (${partnersDirectory.length} Mitra Terdaftar Data KERMA) ${Number(currentGc?.requires_partner) === 1 ? "*" : "(Opsional)"}</span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">
            <button type="button" class="btn btn-primary btn-sm" id="btn-wiz-open-partner-modal">
              ${svgIcon("search")} Pilih Mitra dari Data KERMA
            </button>
            <button type="button" class="btn ${isCustomPartner ? "btn-gold" : "btn-outline"} btn-sm" id="btn-wiz-partner-custom">
              ${svgIcon("plus")} + Tambah Mitra Baru (belum terdaftar)
            </button>
            ${
              hasPartnerSelected || isCustomPartner
                ? `<button type="button" class="btn btn-outline btn-sm" id="btn-wiz-partner-clear">Hapus Mitra</button>`
                : ""
            }
          </div>
          ${
            hasPartnerSelected
              ? `<div id="wiz-partner-selected-card" style="padding:10px 12px;border:1px solid var(--border-subtle);border-radius:var(--radius-md);background:var(--bg-surface);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                   <div>
                     <div style="font-weight:700;font-size:13.5px;color:var(--bima-navy);">${escHtml(draft.partner_name)}</div>
                     <div style="font-size:12px;color:var(--text-secondary);margin-top:3px;">
                       Tingkat Mitra: <b>${escHtml(draft.partner_level || "Nasional")}</b> &bull;
                       Jenis Mitra: <b>${escHtml(draft.partner_type || "Mitra Kerja Sama")}</b>
                     </div>
                   </div>
                   <div style="display:flex;gap:6px;flex-wrap:wrap;">
                     <button type="button" class="btn btn-outline btn-sm" data-open-partner-modal="1">Ganti Mitra</button>
                   </div>
                 </div>`
              : ""
          }
          ${
            isCustomPartner
              ? `<div class="grid-2" style="margin-top:8px;">
                   <div class="form-group" style="margin-bottom:6px;">
                     <label class="form-label" for="wiz-partner-custom">Nama Mitra Baru *</label>
                     <input type="text" class="form-control ${partnerErr ? "is-invalid" : ""}" id="wiz-partner-custom" value="${escHtml(draft.partner_name)}" placeholder="Tuliskan nama resmi instansi/UMKM/mitra baru..." ${partnerErr ? 'aria-invalid="true" aria-describedby="err-wiz-partner"' : ""} />
                     ${partnerErr ? `<div class="field-error" id="err-wiz-partner" role="alert">${escHtml(partnerErr)}</div>` : ""}
                   </div>
                   <div class="form-group" style="margin-bottom:6px;">
                     <label class="form-label" for="wiz-partner-statement-file">Unggah File PDF Surat Pernyataan Mitra (Hanya PDF .pdf) *</label>
                     <input type="file" accept=".pdf,application/pdf" class="form-control ${partnerStmtErr ? "is-invalid" : ""}" id="wiz-partner-statement-file" ${partnerStmtErr ? 'aria-invalid="true" aria-describedby="err-wiz-partner-stmt"' : ""} />
                     <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px;">
                       ${safePdfHref(draft.partner_statement_url) ? `${renderPdfOpenActionHtml(draft.partner_statement_url, draft.partner_statement_name || "Surat Pernyataan Mitra.pdf", "btn-outline btn-sm")}` : `<span style="font-size:12px;color:var(--text-muted);">Belum ada file PDF diunggah (hanya format .pdf).</span>`}
                     </div>
                     ${partnerStmtErr ? `<div class="field-error" id="err-wiz-partner-stmt" role="alert">${escHtml(partnerStmtErr)}</div>` : ""}
                   </div>
                 </div>
                 <div class="grid-2" style="margin-top:4px;">
                   <div class="form-group" style="margin-bottom:0;">
                     <label class="form-label" for="wiz-partner-level">Tingkat Mitra Baru *</label>
                     <select class="form-select ${partnerLevelErr ? "is-invalid" : ""}" id="wiz-partner-level" ${partnerLevelErr ? 'aria-invalid="true" aria-describedby="err-wiz-partner-level"' : ""}>
                       <option value="">-- Pilih Tingkat Mitra --</option>
                       ${PARTNER_LEVEL_OPTIONS.map((lv) => `<option value="${escHtml(lv)}" ${lv === draft.partner_level ? "selected" : ""}>${escHtml(lv)}</option>`).join("")}
                     </select>
                     ${partnerLevelErr ? `<div class="field-error" id="err-wiz-partner-level" role="alert">${escHtml(partnerLevelErr)}</div>` : ""}
                   </div>
                   <div class="form-group" style="margin-bottom:0;">
                     <label class="form-label" for="wiz-partner-type">Jenis Mitra Baru *</label>
                     <select class="form-select ${partnerTypeErr ? "is-invalid" : ""}" id="wiz-partner-type" ${partnerTypeErr ? 'aria-invalid="true" aria-describedby="err-wiz-partner-type"' : ""}>
                       <option value="">-- Pilih Jenis Mitra --</option>
                       ${PARTNER_TYPE_OPTIONS.map((tp) => `<option value="${escHtml(tp)}" ${tp === draft.partner_type ? "selected" : ""}>${escHtml(tp)}</option>`).join("")}
                     </select>
                     ${partnerTypeErr ? `<div class="field-error" id="err-wiz-partner-type" role="alert">${escHtml(partnerTypeErr)}</div>` : ""}
                   </div>
                 </div>`
              : `${partnerErr ? `<div class="field-error" id="err-wiz-partner" role="alert">${escHtml(partnerErr)}</div>` : ""}
                 ${
                   !hasPartnerSelected
                     ? `<div style="font-size:12px;color:var(--text-secondary);margin-top:4px;">Klik <b>Pilih Mitra dari Data KERMA</b> untuk mencari ${partnersDirectory.length} mitra aktif (Nasional &amp; Internasional), atau klik <b>+ Tambah Mitra Baru</b> bila belum terdaftar (wajib Surat Pernyataan Mitra).</div>`
                     : ""
                 }`
          }
        </div>
        ${
          state._partnerModalOpen
            ? `<div class="mira-modal-backdrop" id="wiz-partner-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="wiz-partner-modal-title">
                 <div class="mira-modal" style="max-width:820px;width:96%;">
                   <div class="mira-modal-header">
                     <h3 id="wiz-partner-modal-title">${svgIcon("globe")} Pilih Mitra Sasaran dari Data KERMA (${filteredPartners.length}/${partnersDirectory.length})</h3>
                     <button type="button" class="btn btn-outline btn-sm" id="btn-close-partner-modal" aria-label="Tutup jendela pemilihan mitra">&times; Tutup</button>
                   </div>
                   <div class="mira-modal-body">
                     <div class="grid-2" style="margin-bottom:10px;">
                       <div class="form-group" style="margin-bottom:0;">
                         <label class="form-label" for="wiz-partner-modal-search">Cari Nama atau Jenis Mitra</label>
                         <input type="text" class="form-control" id="wiz-partner-modal-search" value="${escHtml(state._partnerModalSearch || "")}" placeholder="Ketik nama mitra, instansi, atau jenis mitra..." />
                       </div>
                       <div class="form-group" style="margin-bottom:0;">
                         <label class="form-label" for="wiz-partner-modal-level">Filter Tingkat Mitra</label>
                         <select class="form-select" id="wiz-partner-modal-level">
                           <option value="Semua" ${partnerLevelFilter === "Semua" ? "selected" : ""}>Semua Tingkat (${partnersDirectory.length})</option>
                           <option value="Nasional" ${partnerLevelFilter === "Nasional" ? "selected" : ""}>Nasional</option>
                           <option value="Internasional" ${partnerLevelFilter === "Internasional" ? "selected" : ""}>Internasional</option>
                         </select>
                       </div>
                     </div>
                     <div style="font-size:12px;color:var(--text-secondary);margin-bottom:8px;">Klik salah satu baris mitra di bawah untuk langsung memilihnya ke dalam usulan.</div>
                     <div class="table-wrap" style="max-height:360px;overflow:auto;">
                       <table class="mira-table">
                         <thead>
                           <tr>
                             <th>Nama Mitra</th>
                             <th>Tingkat Mitra</th>
                             <th>Jenis Mitra</th>
                           </tr>
                         </thead>
                         <tbody id="wiz-partner-modal-tbody">
                           ${
                             filteredPartners.length > 0
                               ? filteredPartners
                                   .slice(0, 260)
                                   .map(
                                     (p) => `<tr data-pick-partner-id="${escHtml(p.id)}" tabindex="0" role="button" style="cursor:pointer;" class="${String(draft.partner_id) === String(p.id) && !isCustomPartner ? "is-active-scheme" : ""}">
                                       <td><b>${escHtml(p.name)}</b></td>
                                       <td><span class="badge ${getPartnerLevel(p) === "Internasional" ? "badge-blue" : "badge-slate"}">${escHtml(getPartnerLevel(p))}</span></td>
                                       <td>${escHtml(getPartnerType(p))}</td>
                                     </tr>`
                                   )
                                   .join("")
                               : `<tr><td colspan="3" style="text-align:center;color:var(--text-muted);padding:16px;">Tidak ada mitra yang cocok dengan pencarian Anda.</td></tr>`
                           }
                         </tbody>
                       </table>
                     </div>
                   </div>
                   <div class="mira-modal-footer">
                     <button type="button" class="btn btn-outline btn-sm" id="btn-cancel-partner-modal">Batal</button>
                   </div>
                 </div>
               </div>`
            : ""
        }`;
            })()
          : draft.step === 2
            ? `
        <div class="alert ${!myQuota.can_be_leader ? "alert-danger" : "alert-info"}" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span><b>Ketua Pengusul (Otomatis):</b> ${escHtml(draft.leader.name)} &bull; ${escHtml(draft.leader.prodi)} (${escHtml(draft.leader.fakultas)})</span>
          <span class="badge ${!myQuota.can_be_leader ? "badge-red" : "badge-green"}">
            Kuota Ketua: ${myQuota.leader_used}/${myQuota.leader_max}${!myQuota.can_be_leader ? " — Kuota Penuh" : ""}
          </span>
        </div>
        ${valRes.fieldErrors?.co_lecturers ? `<div class="alert alert-danger" role="alert">${escHtml(valRes.fieldErrors.co_lecturers)}</div>` : ""}
        ${studentsErr ? `<div class="alert alert-danger" role="alert">${escHtml(studentsErr)}</div>` : ""}
        <div class="grid-2">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:6px;flex-wrap:wrap;">
              <strong>Anggota Dosen (Opsional &mdash; Maks. ${quotaUsage.member_max}&times;/dosen)</strong>
              <span class="badge badge-slate">Kuota Anda sbg Anggota: ${myQuota.member_used}/${myQuota.member_max}</span>
            </div>
            <div style="display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
              <label class="sr-only" for="wiz-add-lecturer-sel">Pilih anggota dosen ITB Asia Malang</label>
              <select class="form-select" style="flex:1;min-width:min(100%, 220px);" id="wiz-add-lecturer-sel">
                <option value="">-- Pilih Dosen ITB Asia Malang --</option>
                ${lecturersDir
                  .filter((l) => l.key !== lecturer.profile.key)
                  .map((l) => {
                    const lq = getLecturerQuotaFromUsage(quotaUsage, l.key, catalog);
                    const full = !lq.can_be_member;
                    return `<option value="${escHtml(l.key)}" ${full ? "disabled" : ""}>${escHtml(l.name)} (${escHtml(l.prodi)}) — Anggota ${lq.member_used}/${lq.member_max}${full ? " — Kuota Penuh" : ""}</option>`;
                  })
                  .join("")}
              </select>
              <button type="button" class="btn btn-outline btn-sm" id="btn-add-co-lecturer">${svgIcon("plus")} Tambah</button>
            </div>
            <div class="table-wrap">
              <table class="mira-table"><thead><tr><th>Nama Anggota</th><th>Prodi &amp; Kuota</th><th>Aksi</th></tr></thead><tbody>
                ${
                  draft.co_lecturers.length === 0
                    ? `<tr><td colspan="3" style="color:var(--text-muted);">Belum ada anggota dosen tambahan.</td></tr>`
                    : draft.co_lecturers
                        .map((m, i) => {
                          const mq = getLecturerQuotaFromUsage(quotaUsage, m, catalog);
                          return `<tr><td>${escHtml(m.name)}</td><td>${escHtml(m.prodi || "-")} <span class="badge ${mq.can_be_member ? "badge-slate" : "badge-red"}">Anggota ${mq.member_used}/${mq.member_max}${mq.can_be_member ? "" : " — Kuota Penuh"}</span></td><td><button type="button" class="btn btn-outline btn-sm" data-rm-colec="${i}">Hapus</button></td></tr>`;
                        })
                        .join("")
                }
              </tbody></table>
            </div>
          </div>
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;flex-wrap:wrap;gap:8px;">
              <strong>Anggota Mahasiswa (Wajib min. ${escHtml(currentGc?.min_students || 2)})</strong>
              <button type="button" class="btn btn-outline btn-sm" id="btn-add-student">${svgIcon("plus")} Tambah Mahasiswa</button>
            </div>
            <div class="table-wrap">
              <table class="mira-table"><thead><tr><th>NIM</th><th>Nama Mahasiswa</th><th>Prodi</th><th>Aksi</th></tr></thead><tbody>
                ${draft.students
                  .map(
                    (s, i) => `
                  <tr>
                    <td><input type="text" id="stu-nim-${i}" aria-label="NIM Mahasiswa ${i + 1}" class="form-control table-input-sm ${studentsErr && !String(s.nim || "").trim() ? "is-invalid" : ""}" ${studentsErr && !String(s.nim || "").trim() ? 'aria-invalid="true"' : ""} data-stu-nim="${i}" value="${escHtml(s.nim)}" placeholder="NIM" /></td>
                    <td><input type="text" id="stu-name-${i}" aria-label="Nama Mahasiswa ${i + 1}" class="form-control table-input-md ${studentsErr && !String(s.name || "").trim() ? "is-invalid" : ""}" ${studentsErr && !String(s.name || "").trim() ? 'aria-invalid="true"' : ""} data-stu-name="${i}" value="${escHtml(s.name)}" placeholder="Nama Mahasiswa" /></td>
                    <td><input type="text" id="stu-prodi-${i}" aria-label="Program Studi Mahasiswa ${i + 1}" class="form-control table-input-sm" data-stu-prodi="${i}" value="${escHtml(s.prodi)}" placeholder="Prodi" /></td>
                    <td><button type="button" class="btn btn-outline btn-sm" data-rm-stu="${i}" aria-label="Hapus baris mahasiswa ${i + 1}">&times;</button></td>
                  </tr>`
                  )
                  .join("")}
              </tbody></table>
            </div>
          </div>
        </div>`
            : draft.step === 3
              ? `
        <div class="mira-dossier-box" style="margin-bottom:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div>
              <b>Panduan Total RAB Terkelompok &mdash; ${escHtml(currentScheme?.label || currentGc?.title || "-")}</b>
              <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">
                ${activeDomain === "pkm" ? "Target Dampak Wajib" : "Target Luaran Wajib"}: <b>${escHtml(currentScheme?.target_output || draft.scheme_target_output || "-")}</b>
              </div>
            </div>
            <span class="badge badge-blue">Plafon Maksimal: ${escHtml(formatIdr(maxBudget))} / tahun</span>
          </div>
        </div>
        <div class="card" style="background:var(--bg-muted);margin-bottom:14px;">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <b>Total Usulan RAB: <span style="color:${overBudget ? "var(--danger-red)" : "var(--bima-navy)"};">${escHtml(formatIdr(totalRab))}</span></b>
              &nbsp;/&nbsp; Plafon Skema (${escHtml(currentScheme?.code || "-")}): <b>${escHtml(formatIdr(maxBudget))}</b> (${pct}%)
            </div>
            <button type="button" class="btn btn-outline btn-sm" id="btn-add-rab">${svgIcon("plus")} Tambah Item RAB</button>
          </div>
          <div class="budget-bar-bg"><div class="budget-bar-fill ${overBudget ? "over" : ""}" style="width:${pct}%"></div></div>
          ${overBudget ? `<div class="alert alert-danger" role="alert" style="margin:8px 0 0;">Total RAB melebihi plafon maksimal skema <b>${escHtml(currentScheme?.code || "-")}</b> (${escHtml(formatIdr(maxBudget))}). Pengiriman usulan ditahan sampai total RAB disesuaikan.</div>` : ""}
          ${!overBudget && rabErr ? `<div class="field-error" role="alert">${escHtml(rabErr)}</div>` : ""}
        </div>
        <div class="table-wrap">
          <table class="mira-table">
            <thead><tr><th>Kategori</th><th>Uraian Item</th><th width="95">Volume</th><th width="110">Satuan</th><th width="150">Harga Satuan (Rp)</th><th>Subtotal</th><th>Aksi</th></tr></thead>
            <tbody>
              ${draft.rab_items
                .map(
                  (it, i) => `
                <tr>
                  <td><select id="rab-cat-${i}" aria-label="Kategori item RAB ${i + 1}" class="form-select table-input-md" data-rab-cat="${i}">${RAB_CATEGORIES.map((c) => `<option value="${escHtml(c)}" ${c === it.category ? "selected" : ""}>${escHtml(c)}</option>`).join("")}</select></td>
                  <td><input type="text" id="rab-name-${i}" aria-label="Uraian item RAB ${i + 1}" class="form-control table-input-md ${rabErr && !String(it.item_name || "").trim() ? "is-invalid" : ""}" ${rabErr && !String(it.item_name || "").trim() ? 'aria-invalid="true"' : ""} data-rab-name="${i}" value="${escHtml(it.item_name)}" /></td>
                  <td><input type="number" min="1" id="rab-vol-${i}" aria-label="Volume item RAB ${i + 1}" class="form-control table-input-sm" data-rab-vol="${i}" value="${escHtml(it.volume)}" /></td>
                  <td><input type="text" id="rab-unit-${i}" aria-label="Satuan item RAB ${i + 1}" class="form-control table-input-sm" data-rab-unit="${i}" value="${escHtml(it.unit)}" /></td>
                  <td><input type="number" min="0" step="1000" id="rab-price-${i}" aria-label="Harga satuan item RAB ${i + 1}" class="form-control table-input-sm" data-rab-price="${i}" value="${escHtml(it.unit_price_idr)}" /></td>
                  <td><b>${escHtml(formatIdr(Number(it.volume || 0) * Number(it.unit_price_idr || 0)))}</b></td>
                  <td><button type="button" class="btn btn-outline btn-sm" data-rm-rab="${i}" aria-label="Hapus item RAB ${i + 1}">&times;</button></td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>`
              : `
        <div class="alert alert-info" style="margin-bottom:12px;">
          <b>Target Luaran / Dampak Skema Terpilih (${escHtml(currentScheme?.label || currentGc?.title || "-")}):</b>
          ${escHtml(currentScheme?.target_output || draft.scheme_target_output || "Sesuai ketentuan LP2M ITB Asia Malang.")}
        </div>
        <div class="grid-2">
          <div class="form-group">
            <label class="form-label" for="wiz-output-type">Target Luaran Wajib *</label>
            <select class="form-select ${outputTypeErr ? "is-invalid" : ""}" id="wiz-output-type" ${outputTypeErr ? 'aria-invalid="true" aria-describedby="err-wiz-output-type"' : ""}>
              ${TARGET_OUTPUT_TYPES.map((t) => `<option value="${escHtml(t)}" ${t === draft.target_output_type ? "selected" : ""}>${escHtml(t)}</option>`).join("")}
            </select>
            ${outputTypeErr ? `<div class="field-error" id="err-wiz-output-type" role="alert">${escHtml(outputTypeErr)}</div>` : ""}
          </div>
          <div class="form-group">
            <label class="form-label" for="wiz-journal-issn">ISSN Jurnal Target (otomatis terisi dari LYRA)</label>
            <input type="text" class="form-control" id="wiz-journal-issn" value="${escHtml(draft.target_journal_issn)}" placeholder="Boleh kosong — otomatis terisi setelah Cek Mutu di LYRA" />
          </div>
        </div>
        <div class="form-group lyra-suggest-wrap">
          <label class="form-label" for="wiz-journal-title">Nama Jurnal Target Publikasi *</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <input type="text" class="form-control ${lyraErr ? "is-invalid" : ""}" style="flex:1;min-width:min(100%, 240px);" id="wiz-journal-title" value="${escHtml(draft.target_journal_title)}" placeholder="Ketik nama jurnal tujuan (pencarian cepat / fuzzy LYRA)..." autocomplete="off" ${lyraErr ? 'aria-invalid="true" aria-describedby="err-wiz-journal-title"' : ""} />
            <button type="button" class="btn btn-gold" id="btn-check-lyra-live">${svgIcon("search")} Cek Mutu di LYRA</button>
          </div>
          ${lyraErr ? `<div class="field-error" id="err-wiz-journal-title" role="alert">${escHtml(lyraErr)}</div>` : ""}
          <div id="lyra-suggestions-container">${renderSuggestionsHtml(draft.lyra_suggestions)}</div>
        </div>
        ${
          draft.lyra_autofill_notice
            ? `<div class="alert alert-success" id="lyra-autofill-banner" role="status">${escHtml(draft.lyra_autofill_notice)}</div>`
            : ""
        }
        <div id="lyra-gate-preview">${renderLyraGateResultHtml(draft.lyra_result)}</div>
        <div class="grid-2">
          <div class="form-group">
            <label class="form-label" for="wiz-pdf-file">Unggah File PDF Proposal (Hanya PDF .pdf) *</label>
            <input type="file" accept=".pdf,application/pdf" class="form-control ${pdfErr ? "is-invalid" : ""}" id="wiz-pdf-file" ${pdfErr ? 'aria-invalid="true" aria-describedby="err-wiz-pdf-url"' : ""} />
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px;">
              ${safePdfHref(draft.proposal_pdf_url) ? renderPdfOpenActionHtml(draft.proposal_pdf_url, draft.proposal_pdf_name || "Proposal Usulan.pdf", "btn-outline btn-sm") : `<span style="font-size:12px;color:var(--text-muted);">Belum ada file PDF proposal diunggah (hanya format .pdf).</span>`}
            </div>
            ${pdfErr ? `<div class="field-error" id="err-wiz-pdf-url" role="alert">${escHtml(pdfErr)}</div>` : ""}
          </div>
          <div class="form-group">
            <label class="form-label" for="wiz-commit-file">Unggah File PDF Surat Pernyataan Ketua (Hanya PDF .pdf) *</label>
            <input type="file" accept=".pdf,application/pdf" class="form-control ${commitErr ? "is-invalid" : ""}" id="wiz-commit-file" ${commitErr ? 'aria-invalid="true" aria-describedby="err-wiz-commit-url"' : ""} />
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px;">
              ${safePdfHref(draft.commitment_pdf_url) ? renderPdfOpenActionHtml(draft.commitment_pdf_url, draft.commitment_pdf_name || "Surat Pernyataan Ketua.pdf", "btn-outline btn-sm") : `<span style="font-size:12px;color:var(--text-muted);">Belum ada file PDF surat pernyataan diunggah (hanya format .pdf).</span>`}
            </div>
            ${commitErr ? `<div class="field-error" id="err-wiz-commit-url" role="alert">${escHtml(commitErr)}</div>` : ""}
          </div>
        </div>
        <div class="mira-dossier-box" style="margin-top:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
            <label for="wiz-req-ethical" style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:13px;cursor:pointer;">
              <input type="checkbox" id="wiz-req-ethical" ${draft.requires_ethical_clearance ? "checked" : ""} />
              <span>Usulan ini memerlukan <em>Ethical Clearance</em> / Kelaikan Etik</span>
            </label>
            ${
              ethicalTpl
                ? `<a class="btn btn-outline btn-sm" href="${escHtml(ethicalTpl.download_url)}" download>${svgIcon("download")} Contoh Template Ethical Clearance (.docx) — CONTOH / DRAF AWAL</a>`
                : `<a class="btn btn-outline btn-sm" href="downloads/CONTOH_TEMPLATE_ETHICAL_CLEARANCE_LP2M_ITB_ASIA.docx" download>${svgIcon("download")} Contoh Template Ethical Clearance (.docx) — CONTOH / DRAF AWAL</a>`
            }
          </div>
          <div style="font-size:12px;color:var(--text-secondary);margin-bottom:8px;">
            Centang bila riset/PkM melibatkan subjek manusia, wawancara/survei responden, atau data sensitif mitra. Berkas template bertanda <b>CONTOH / DRAF AWAL — Menunggu Template Resmi LP2M</b>.
          </div>
          <div class="form-group" style="margin-bottom:0;">
            <label class="form-label" for="wiz-ethical-file">Unggah File PDF Ethical Clearance (Hanya PDF .pdf) ${draft.requires_ethical_clearance ? "*" : "(Opsional)"}</label>
            <input type="file" accept=".pdf,application/pdf" class="form-control ${ethicalErr ? "is-invalid" : ""}" id="wiz-ethical-file" ${ethicalErr ? 'aria-invalid="true" aria-describedby="err-wiz-ethical-url"' : ""} />
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:6px;">
              ${safePdfHref(draft.ethical_clearance_pdf_url) ? renderPdfOpenActionHtml(draft.ethical_clearance_pdf_url, draft.ethical_clearance_pdf_name || "Ethical Clearance.pdf", "btn-outline btn-sm") : `<span style="font-size:12px;color:var(--text-muted);">Belum ada file PDF Ethical Clearance diunggah (hanya format .pdf).</span>`}
            </div>
            ${ethicalErr ? `<div class="field-error" id="err-wiz-ethical-url" role="alert">${escHtml(ethicalErr)}</div>` : ""}
          </div>
        </div>
        <div class="mira-dossier-box" style="margin-top:12px;">
          <label for="wiz-integrity-confirm" style="display:flex;align-items:flex-start;gap:8px;font-size:13px;font-weight:600;cursor:pointer;">
            <input type="checkbox" id="wiz-integrity-confirm" ${draft.integrity_confirmed ? "checked" : ""} style="margin-top:3px;" ${integrityErr ? 'aria-invalid="true" aria-describedby="err-wiz-integrity"' : ""} />
            <span>Saya menyatakan seluruh data usulan, anggota tim, RAB, mitra, dan berkas PDF unggahan adalah benar serta bebas dari duplikasi/plagiarisme sesuai ketentuan LP2M ITB Asia Malang. *</span>
          </label>
          ${integrityErr ? `<div class="field-error" id="err-wiz-integrity" role="alert">${escHtml(integrityErr)}</div>` : ""}
        </div>`
      }

      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-top:16px;padding-top:14px;border-top:1px solid var(--border-subtle);">
        <button type="button" class="btn btn-outline" id="btn-wiz-prev" ${draft.step <= 1 ? "disabled" : ""}>&larr; Sebelumnya</button>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          ${
            draft.step === 4
              ? `<button type="button" class="btn btn-outline" id="btn-print-compilation">${svgIcon("printer")} Cetak / Simpan PDF Kompilasi Usulan</button>
                 <button type="button" class="btn btn-primary" id="btn-submit-proposal" ${revStatus.isOverdue || (isLeaderArrearsBlocked && !editingReturned) ? "disabled" : ""}>${svgIcon("send")} ${revStatus.isReturned ? (revStatus.isOverdue ? "Tenggat 7 Hari Terlewat (Terkunci)" : "Kirim Perbaikan Usulan ke LP2M") : isLeaderArrearsBlocked ? "Terkunci (Tunggakan Luaran Ketua)" : "Kirim Usulan ke LP2M"}</button>`
              : `<button type="button" class="btn btn-primary" id="btn-wiz-next">Lanjut Langkah ${Math.min(4, draft.step + 1)} &rarr;</button>`
          }
        </div>
      </div>
    </div>
  `;

  container.innerHTML = `
    ${coInviteCardHtml}
    ${!editingReturned && isLeaderArrearsBlocked ? renderLeaderArrearsAlertHtml(outputArrears) : ""}
    ${isSubmissionLocked && !editingReturned ? lockedBannerHtml : wizardCardHtml}

    ${
      mySubmittedList.length > 0
        ? `<div class="card">
             <div class="card-header">
               <div>
                 <h3 class="card-title">${svgIcon("send")} Daftar Usulan Terkirim &amp; Dikembalikan Saya (${mySubmittedList.length})</h3>
                 <p class="card-subtitle">Usulan aktif pada siklus berjalan yang Anda ajukan sebagai Ketua atau Anggota Tim.</p>
               </div>
             </div>
             <div class="table-wrap">
               <table class="mira-table">
                 <thead><tr><th>Judul Usulan</th><th>Skema &amp; Peran</th><th>Status Siklus</th><th>Total RAB</th><th>Aksi</th></tr></thead>
                 <tbody>
                   ${mySubmittedList
                     .map((s) => {
                       const isLeader = isLecturerLeaderOfSubmission(s, lecturer);
                       const wf = String(s.workflow_state || "submitted").toLowerCase();
                       const canReopenInWizard = isLeader && (wf === "draft" || wf === "returned_for_revision");
                       const stBadge =
                         wf === "rejected"
                           ? `<span class="badge badge-red">Ditolak</span>`
                           : wf === "draft"
                             ? `<span class="badge badge-gold">Draft (Dikembalikan Admin)</span>`
                             : wf === "returned_for_revision"
                               ? `<span class="badge badge-gold">Perbaikan 7 Hari</span>`
                               : EXECUTION_LOCK_STATES.has(wf)
                                 ? `<span class="badge badge-green">Didanai (${escHtml(wf.replace(/_/g, " "))})</span>`
                                 : `<span class="badge badge-blue">${escHtml(wf.replace(/_/g, " "))}</span>`;
                       return `<tr>
                         <td><b>${escHtml(s.title || "(Tanpa Judul)")}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(s.submission_id)}</div>${(wf === "draft" || wf === "returned_for_revision") && (s.return_reason || s.revision_notes || s.administrative_comment) ? `<div style="font-size:11.5px;color:var(--bima-gold);margin-top:2px;">Catatan Admin: ${escHtml(s.return_reason || s.revision_notes || s.administrative_comment)}</div>` : ""}</td>
                         <td><span class="badge badge-slate">${escHtml(s.grant_call_code)}</span> <span class="badge ${isLeader ? "badge-blue" : "badge-gold"}">${isLeader ? "Ketua" : "Anggota"}</span></td>
                         <td>${stBadge}</td>
                         <td><b>${escHtml(formatIdr(s.total_rab_idr ?? computeRabTotal(s.rab_items || [])))}</b></td>
                         <td style="display:flex;gap:6px;flex-wrap:wrap;">
                           ${canReopenInWizard ? `<button type="button" class="btn btn-primary btn-sm" data-edit-sub-id="${escHtml(s.submission_id)}">${svgIcon("edit")} Buka &amp; Edit di Wizard</button>` : ""}
                           <button type="button" class="btn btn-outline btn-sm" data-print-sub-id="${escHtml(s.submission_id)}">${svgIcon("printer")} Cetak / Simpan PDF Kompilasi Usulan</button>
                           <button type="button" class="btn btn-outline btn-sm" data-view-rapor-id="${escHtml(s.submission_id)}">${svgIcon("eye")} Rapor Seleksi</button>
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

    <div class="card" id="rapor-hasil-seleksi-section" tabindex="-1">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("clipboard")} Rapor Hasil Seleksi &amp; Umpan Balik Usulan</h3>
          <p class="card-subtitle">Transparansi 3 tahap: Cek Kelengkapan Admin LP2M (7 hari), Skor &amp; Komentar Substansi <b>100% Anonim</b> (Reviewer 1 / Reviewer 2), serta Validasi RAB WR I.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          ${
            mySubmittedList.length > 1
              ? `<label class="sr-only" for="rapor-sub-select">Pilih usulan untuk melihat rapor seleksi</label>
                 <select class="form-select" id="rapor-sub-select" style="width:auto;max-width:300px;">
                   ${mySubmittedList.map((s) => `<option value="${escHtml(s.submission_id)}" ${s.submission_id === activeRaporSubId ? "selected" : ""}>${escHtml(s.grant_call_code)} — ${escHtml((s.title || "").slice(0, 40))}</option>`).join("")}
                 </select>`
              : ""
          }
          ${
            reportData?.workflow_state === "rejected" && !isSubmissionLocked
              ? `<button type="button" class="btn btn-gold btn-sm" id="btn-clone-rejected-draft">${svgIcon("plus")} Salin ke Draf Gelombang Berikutnya</button>`
              : ""
          }
        </div>
      </div>
      ${
        reportData
          ? (() => {
              const showReviews = Boolean(reportData.visibility?.reviews);
              const showValidator = Boolean(reportData.visibility?.validator);
              const visibleBlocks = 1 + (showReviews ? 1 : 0) + (showValidator ? 1 : 0);
              const gridCls = visibleBlocks >= 3 ? "grid-3" : visibleBlocks === 2 ? "grid-2" : "";
              return `<div class="${gridCls}" style="margin-bottom:12px;">
               <div class="mira-dossier-box">
                 <div class="mira-section-heading">Tahap 1 &bull; Cek Kelengkapan Admin LP2M</div>
                 <div style="font-size:12.5px;"><b>${escHtml(reportData.desk_eval.status_label)}</b></div>
                 <div style="font-size:12px;color:var(--text-secondary);margin-top:4px;">
                   Ethical Clearance: ${reportData.desk_eval.requires_ethical_clearance ? (reportData.desk_eval.ethical_clearance_valid ? "Diperlukan &amp; Valid" : "Diperlukan (Belum Valid)") : "N/A"}
                 </div>
                 ${reportData.desk_eval.revision_due_label ? `<div style="font-size:12px;margin-top:4px;">Tenggat 7 Hari: <b>${escHtml(reportData.desk_eval.revision_due_label)}</b></div>` : ""}
                 ${reportData.desk_eval.notes ? `<div style="font-size:12px;margin-top:4px;">Catatan: ${escHtml(reportData.desk_eval.notes)}</div>` : ""}
               </div>
               ${
                 showReviews
                   ? `<div class="mira-dossier-box" id="rapor-tahap-reviews">
                        <div class="mira-section-heading">Tahap 2 &bull; Penilaian Substansi (100% Anonim)</div>
                        ${
                          reportData.reviews.items.length > 0
                            ? `<div style="font-size:12px;margin-bottom:6px;">
                                 Rata-rata Skor Tertimbang: <b>${escHtml(reportData.reviews.average_bima_score)} / 700</b>
                                 (${escHtml(Number(reportData.reviews.average_score_7 ?? (Number(reportData.reviews.average_bima_score || 0) / 100)).toFixed(2).replace(".", ","))} / 7,00)
                               </div>
                               ${reportData.reviews.items
                                 .map(
                                   (rv) => `<div style="padding:6px 0;border-top:1px solid var(--border-subtle);font-size:12px;">
                                     <b>${escHtml(rv.reviewer_label)}</b> &bull; Skor: <b>${escHtml(rv.bima_score)} / 700</b> (${escHtml(Number(rv.score_7 ?? (Number(rv.bima_score || 0) / 100)).toFixed(2).replace(".", ","))} / 7,00) &bull; ${escHtml(rv.recommendation)}
                                     ${rv.comment ? `<div style="color:var(--text-secondary);margin-top:2px;">${escHtml(rv.comment)}</div>` : ""}
                                   </div>`
                                 )
                                 .join("")}`
                            : `<div style="font-size:12px;color:var(--text-muted);">Penilaian substansi oleh Reviewer sedang berlangsung (identitas Reviewer tetap 100% anonim).</div>`
                        }
                      </div>`
                   : ""
               }
               ${
                 showValidator
                   ? `<div class="mira-dossier-box" id="rapor-tahap-validator">
                        <div class="mira-section-heading">Tahap 3 &bull; Keputusan &amp; RAB WR I</div>
                        <div style="font-size:12.5px;">Keputusan: <b>${escHtml(reportData.validator.decision || "Menunggu WR I")}</b></div>
                        <div style="font-size:12px;margin-top:4px;">RAB Diajukan: <b>${escHtml(formatIdr(reportData.validator.requested_total_idr))}</b></div>
                        <div style="font-size:12px;">RAB Disetujui WR I: <b>${reportData.validator.approved_total_idr != null ? escHtml(formatIdr(reportData.validator.approved_total_idr)) : "-"}</b></div>
                        ${reportData.validator.decision_note ? `<div style="font-size:12px;margin-top:4px;">Catatan WR I: ${escHtml(reportData.validator.decision_note)}</div>` : ""}
                      </div>`
                   : ""
               }
             </div>
             ${
               !showReviews || !showValidator
                 ? `<div style="font-size:12px;color:var(--text-muted);margin-bottom:8px;">
                      Rapor keluar bertahap per tahap: ${!showReviews ? "Penilaian Substansi Reviewer 1/2 muncul setelah lolos Cek Kelengkapan Admin LP2M" : "Keputusan &amp; Validasi RAB WR I muncul setelah penilaian Reviewer selesai"}.
                    </div>`
                 : ""
             }`;
            })()
          : `<div style="font-size:12.5px;color:var(--text-muted);">Belum ada usulan terkirim pada siklus berjalan untuk menampilkan Rapor Hasil Seleksi (identitas Reviewer tetap tersembunyi 100%).</div>`
      }
    </div>

    ${
      !isSubmissionLocked && savedDrafts.length > 0
        ? `<div class="card"><div class="card-header"><h3 class="card-title">${svgIcon("save")} Draf Usulan Tersimpan (${savedDrafts.length})</h3></div>
           <div class="table-wrap"><table class="mira-table"><thead><tr><th>Judul</th><th>Skema</th><th>Status</th><th>Total RAB</th><th>Diperbarui</th><th>Aksi</th></tr></thead><tbody>
           ${savedDrafts
             .map((d) => {
               const dwf = String(d.workflow_state || "draft").toLowerCase();
               const statusBadge =
                 dwf === "submitted"
                   ? `<span class="badge badge-blue">Terkirim (Aktif)</span>`
                   : dwf === "rejected"
                     ? `<span class="badge badge-red">Ditolak</span>`
                     : dwf === "returned_for_revision"
                       ? `<span class="badge badge-gold">Revisi 7 Hari</span>`
                       : `<span class="badge badge-slate">Draf</span>`;
               return `<tr><td><b>${escHtml(d.title || "(Tanpa Judul)")}</b></td><td>${escHtml(d.grant_call_code)}</td><td>${statusBadge}</td><td>${escHtml(formatIdr(computeRabTotal(d.rab_items)))}</td><td>${escHtml((d.updated_at || "").slice(0, 16).replace("T", " "))}</td>
               <td style="display:flex;gap:6px;flex-wrap:wrap;"><button type="button" class="btn btn-outline btn-sm" data-load-draft="${escHtml(d.submission_id)}">Muat</button><button type="button" class="btn btn-danger btn-sm" data-del-draft="${escHtml(d.submission_id)}">${svgIcon("trash")} Hapus</button></td></tr>`;
             })
             .join("")}
           </tbody></table></div></div>`
        : ""
    }

    <div class="card">
      <div class="card-header">
        <div>
          <h3 class="card-title">${svgIcon("clipboard")} Riwayat Penelitian &amp; PkM Anda di Database LP2M (${historyItems.length})</h3>
          <p class="card-subtitle">Data terverifikasi dari LP2M ASTRA (baca-saja) beserta status pemenuhan luaran.</p>
        </div>
        <button type="button" class="btn btn-outline btn-sm" data-goto-menu="linker">${svgIcon("link")} Tautkan Luaran</button>
      </div>
      ${
        historyItems.length === 0
          ? `<div class="empty-state-box">
               <p>Belum ada riwayat Penelitian atau PkM tercatat atas nama Anda di database LP2M.</p>
               ${!isSubmissionLocked ? `<button type="button" class="btn btn-primary btn-sm" id="btn-focus-wiz-title">Mulai Isi Usulan Baru</button>` : ""}
             </div>`
          : `<div class="table-wrap">
              <table class="mira-table">
                <thead><tr><th>Tahun</th><th>Domain</th><th>Judul Kegiatan</th><th>Skema / Pendana</th><th>Peran</th><th>Status Luaran</th></tr></thead>
                <tbody>
                  ${historyItems
                    .slice(0, 40)
                    .map((it) => {
                      const outSt = resolveProjectOutputStatus(it, {
                        isWorkflow: false,
                        customLinks: customLinksForHistory,
                        outputLinkRecords,
                      });
                      const outBadge =
                        outSt.status === "verified"
                          ? `<span class="badge badge-green">Luaran Tertaut (${outSt.count})</span>`
                          : outSt.status === "pending_verification"
                            ? `<span class="badge badge-blue">Menunggu Verifikasi Luaran</span>`
                            : `<span class="badge badge-red">Belum Ada Luaran</span>`;
                      return `<tr>
                        <td>${escHtml(it.implementation_year || it.proposal_year || "-")}</td>
                        <td><span class="badge ${it._dom === "Penelitian" ? "badge-blue" : "badge-gold"}">${escHtml(it._dom)}</span></td>
                        <td><b>${escHtml(it.title)}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(it.source_id)}</div></td>
                        <td>${escHtml(it.scheme_name || "-")}</td>
                        <td>${escHtml(it.my_role === "leader" ? "Ketua" : "Anggota")}</td>
                        <td>${outBadge}</td>
                      </tr>`;
                    })
                    .join("")}
                </tbody>
              </table>
            </div>`
      }
    </div>
  `;

  const rerender = (focusId = null) => {
    renderProposalPage(container, ctx);
    if (focusId) {
      const target = container.querySelector(`#${focusId}`);
      if (target && typeof target.focus === "function") {
        target.focus();
      }
    }
  };

  bindPdfOpenHandlers(container);
  bindCoLecturerInvitationHandlers(container, ctx, () => rerender());

  if (state.scrollToRapor) {
    state.scrollToRapor = false;
    setTimeout(() => {
      const raporSec = container.querySelector("#rapor-hasil-seleksi-section");
      if (raporSec) {
        if (typeof raporSec.scrollIntoView === "function") {
          raporSec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        if (typeof raporSec.focus === "function") {
          raporSec.focus({ preventScroll: true });
        }
      }
    }, 0);
  }

  container.querySelectorAll("[data-goto-menu]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const menuId = btn.getAttribute("data-goto-menu");
      if (menuId && typeof ctx.onNavigate === "function") ctx.onNavigate(menuId);
    });
  });

  container.querySelectorAll("[data-print-sub-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sid = btn.getAttribute("data-print-sub-id");
      const sub = allSubs.find((s) => s.submission_id === sid);
      if (!sub) return;
      const sGc = grantCalls.find((g) => Number(g.id) === Number(sub.grant_call_id)) || currentGc;
      openPrintableCompilationWindow(sub, sGc, catalog, onToast);
    });
  });

  container.querySelectorAll("[data-view-rapor-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.selectedRaporSubId = btn.getAttribute("data-view-rapor-id");
      state.proposerReportState = null;
      state.scrollToRapor = true;
      rerender();
    });
  });

  container.querySelector("#rapor-sub-select")?.addEventListener("change", (e) => {
    state.selectedRaporSubId = e.target.value;
    state.proposerReportState = null;
    rerender("rapor-sub-select");
  });

  container.querySelectorAll("[data-edit-sub-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sid = btn.getAttribute("data-edit-sub-id");
      const sub = allSubs.find((s) => s.submission_id === sid);
      if (!sub) return;
      const cloned = structuredClone(sub);
      const sdgList = buildSdgList(cloned.sdg_primary, cloned.sdg_extra, cloned.sdg_list);
      state.proposalDraft = {
        ...createEmptyProposalDraft(
          grantCalls.find((g) => Number(g.id) === Number(cloned.grant_call_id)) || currentGc,
          lecturer.profile,
          catalog
        ),
        ...cloned,
        step: 1,
        sdg_primary: sdgList[0],
        sdg_extra: sdgList.slice(1),
        sdg_list: sdgList,
        faculty: cloned.faculty || cloned.leader?.fakultas || lecturer?.profile?.fakultas || "",
        prodi: cloned.prodi || cloned.leader?.prodi || lecturer?.profile?.prodi || "",
        integrity_confirmed: Boolean(cloned.integrity_confirmed),
        _touched: {},
        _submitAttempted: false,
      };
      onToast(`Usulan "${sub.title || sub.submission_id}" dibuka di Wizard untuk diperbaiki dan dikirim ulang.`);
      rerender("wiz-title");
    });
  });

  if (isSubmissionLocked && !editingReturned) {
    return;
  }

  const focusFirstErrorOnStep = (stepNum, vRes) => {
    const firstField = vRes.stepErrors?.[stepNum]?.[0];
    const mapId = {
      scheme_code: "wiz-scheme-code",
      faculty: "wiz-faculty",
      prodi: "wiz-prodi",
      title: "wiz-title",
      abstract_text: "wiz-abstract",
      science_taxonomy_id: useExcelTax
        ? !draft.rumpun_ilmu
          ? "wiz-rumpun"
          : !draft.pohon_ilmu
            ? "wiz-pohon"
            : "wiz-cabang"
        : !draft.rumpun_id
          ? "wiz-rumpun"
          : !draft.pohon_id
            ? "wiz-pohon"
            : "wiz-cabang",
      keywords: "wiz-keywords",
      tkt_level: "wiz-tkt",
      sdg_primary: "wiz-sdg",
      institutional_roadmap: container.querySelector("#wiz-institutional-roadmap-custom")
        ? "wiz-institutional-roadmap-custom"
        : "wiz-institutional-roadmap",
      partner_name: draft.partner_mode === "custom" ? "wiz-partner-custom" : "btn-wiz-open-partner-modal",
      partner_level: "wiz-partner-level",
      partner_type: "wiz-partner-type",
      partner_statement_url: "wiz-partner-statement-file",
      students: "stu-nim-0",
      rab_items: "rab-name-0",
      target_output_type: "wiz-output-type",
      lyra: "wiz-journal-title",
      proposal_pdf_url: "wiz-pdf-file",
      commitment_pdf_url: "wiz-commit-file",
      ethical_clearance_pdf_url: "wiz-ethical-file",
      integrity_confirmed: "wiz-integrity-confirm",
    };
    const el = firstField ? container.querySelector(`#${mapId[firstField]}`) : null;
    if (el && typeof el.focus === "function") el.focus();
  };

  container.querySelectorAll("[data-wiz-step]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetStep = Number(btn.getAttribute("data-wiz-step"));
      if (!Number.isFinite(targetStep) || targetStep === draft.step) return;
      if (targetStep > draft.step) {
        for (let s = draft.step; s < targetStep; s += 1) {
          markStepTouched(draft, s);
          const stepRes = validateWizardStep(s, draft, { currentGc, catalog, quotaCtx });
          if (!stepRes.ok) {
            draft.step = s;
            rerender();
            focusFirstErrorOnStep(s, stepRes);
            onToast(stepRes.errors[0] || `Lengkapi seluruh isian wajib pada Langkah ${s} sebelum melanjutkan.`, true);
            return;
          }
        }
      }
      draft.step = targetStep;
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
      markStepTouched(draft, draft.step);
      const stepCheck = validateWizardStep(draft.step, draft, { currentGc, catalog, quotaCtx });
      if (!stepCheck.ok) {
        rerender();
        focusFirstErrorOnStep(draft.step, stepCheck);
        onToast(stepCheck.errors[0] || `Lengkapi isian wajib pada Langkah ${draft.step} sebelum melanjutkan.`, true);
        return;
      }
      draft.step += 1;
      rerender();
    }
  });

  container.querySelector("#btn-new-draft")?.addEventListener("click", (e) => {
    const doReset = () => {
      state.proposalDraft = createEmptyProposalDraft(currentGc, lecturer.profile, catalog);
      onToast("Draf baru siap diisi.");
      rerender("wiz-title");
    };
    if (hasUnsavedWizardInput(draft) && typeof openConfirmModal === "function") {
      openConfirmModal({
        title: "Konfirmasi Buat Draf Baru",
        message: "Formulir usulan saat ini memiliki isian yang belum dikirim. Apakah Anda yakin ingin mengosongkan formulir dan membuat draf baru?",
        confirmLabel: "Ya, Buat Draf Baru",
        confirmVariant: "primary",
        triggerEl: e.currentTarget,
        onConfirm: doReset,
      });
    } else {
      doReset();
    }
  });

  container.querySelector("#btn-save-draft")?.addEventListener("click", () => {
    upsertProposalDraft(userHash, draft);
    onToast("Draf usulan berhasil disimpan di perangkat Anda.");
    rerender();
  });

  const handlePrintWizard = () => {
    openPrintableCompilationWindow(draft, currentGc, catalog, onToast);
  };
  container.querySelector("#btn-print-proposal")?.addEventListener("click", handlePrintWizard);
  container.querySelector("#btn-print-compilation")?.addEventListener("click", handlePrintWizard);

  container.querySelector("#btn-submit-proposal")?.addEventListener("click", async () => {
    if (isSubmissionLocked && !editingReturned) {
      onToast("Penerimaan usulan baru sedang terkunci pada tahap siklus berjalan.", true);
      return;
    }
    if (isLeaderArrearsBlocked && !editingReturned) {
      onToast("Anda sementara tidak dapat mengajukan usulan baru sebagai Ketua hingga luaran penelitian sebelumnya dipenuhi.", true);
      return;
    }
    draft._submitAttempted = true;
    markAllTouched(draft);
    const check = validateProposalDraft(draft, currentGc, catalog, quotaCtx);
    if (!check.ok) {
      const firstBadStep = [1, 2, 3, 4].find((s) => (check.stepErrors?.[s] || []).length > 0) || draft.step;
      draft.step = firstBadStep;
      rerender();
      focusFirstErrorOnStep(firstBadStep, check);
      onToast(check.errors[0] || "Lengkapi seluruh persyaratan usulan sebelum mengirim usulan.", true);
      return;
    }
    const submitBtn = container.querySelector("#btn-submit-proposal");
    if (submitBtn) submitBtn.disabled = true;
    try {
      const payload = buildProposalSubmissionPayload(draft, currentGc, lecturer.profile, { ...quotaCtx, catalog });
      const submissionRecord = {
        ...payload.proposal,
        workflow_state: "submitted",
        returned_by_admin: false,
        return_reason: "",
        revision_due_at: "",
        revision_notes: "",
        submitted_at: new Date().toISOString(),
      };
      upsertWorkflowSubmission(submissionRecord, catalog);
      const syncRes = await syncWorkflowToLocalServer("/api/local/submit-proposal", { proposal: submissionRecord });
      if (syncRes?.synced && syncRes?.submission) {
        upsertWorkflowSubmission(syncRes.submission, catalog);
      }
      deleteProposalDraft(userHash, draft.submission_id);
      state.proposalDraft = createEmptyProposalDraft(currentGc, lecturer.profile, catalog);
      ctx.onNotificationsChanged?.();
      onToast("Usulan berhasil dikirim ke Admin LP2M! Pantau progres pada Timeline Beranda Dosen.");
      if (typeof ctx.onNavigate === "function") {
        ctx.onNavigate("dashboard");
      } else if (globalThis.location) {
        globalThis.location.hash = "#/dashboard";
      }
    } catch (err) {
      if (submitBtn) submitBtn.disabled = false;
      onToast(err.message || "Gagal mengirim usulan.", true);
    }
  });

  container.querySelector("#btn-focus-wiz-title")?.addEventListener("click", () => {
    draft.step = 1;
    rerender("wiz-title");
  });

  // Step 1 bindings (touch on blur so typing & tabbing remain smooth)
  container.querySelector("#wiz-grant-call")?.addEventListener("change", (e) => {
    const gc = grantCalls.find((g) => Number(g.id) === Number(e.target.value));
    if (gc) {
      draft.grant_call_id = Number(gc.id);
      draft.grant_call_code = gc.code;
      draft.domain = gc.domain;
      const nextSchemes = getSchemesForDomain(catalog, gc.domain);
      const defScheme = nextSchemes[0];
      if (defScheme) {
        draft.scheme_code = defScheme.code;
        draft.scheme_name = defScheme.label;
        draft.scheme_max_budget_idr = Number(defScheme.max_budget_idr || 0);
        draft.scheme_target_output = defScheme.target_output || "";
        if (defScheme.default_output_type) draft.target_output_type = defScheme.default_output_type;
      }
      rerender("wiz-grant-call");
    }
  });
  container.querySelector("#wiz-scheme-code")?.addEventListener("change", (e) => {
    const sc = getSchemeByCode(catalog, activeDomain, e.target.value);
    if (sc) {
      draft._touched.scheme_code = true;
      draft.scheme_code = sc.code;
      draft.scheme_name = sc.label;
      draft.scheme_max_budget_idr = Number(sc.max_budget_idr || 0);
      draft.scheme_target_output = sc.target_output || "";
      if (sc.default_output_type) draft.target_output_type = sc.default_output_type;
      rerender("wiz-scheme-code");
    }
  });
  container.querySelector("#wiz-institutional-roadmap")?.addEventListener("change", (e) => {
    draft._touched.institutional_roadmap = true;
    if (e.target.value === "__OTHER__") {
      draft._customRoadmapMode = true;
      draft.institutional_roadmap = "";
      rerender("wiz-institutional-roadmap-custom");
    } else {
      draft._customRoadmapMode = false;
      draft.institutional_roadmap = e.target.value;
      rerender("wiz-institutional-roadmap");
    }
  });
  container.querySelector("#wiz-institutional-roadmap-custom")?.addEventListener("input", (e) => {
    draft._touched.institutional_roadmap = true;
    draft.institutional_roadmap = e.target.value;
  });
  container.querySelector("#wiz-group-name")?.addEventListener("input", (e) => {
    draft.group_name = e.target.value;
  });
  container.querySelector("#wiz-group-roadmap")?.addEventListener("input", (e) => {
    draft.group_roadmap = e.target.value;
  });
  container.querySelector("#wiz-title")?.addEventListener("input", (e) => {
    draft.title = e.target.value;
  });
  container.querySelector("#wiz-title")?.addEventListener("blur", () => {
    draft._touched.title = true;
    const msg = validateProposalDraft(draft, currentGc).fieldErrors?.title;
    const inp = container.querySelector("#wiz-title");
    if (inp) {
      inp.classList.toggle("is-invalid", Boolean(msg));
      if (msg) {
        inp.setAttribute("aria-invalid", "true");
        inp.setAttribute("aria-describedby", "err-wiz-title");
      } else {
        inp.removeAttribute("aria-invalid");
        inp.removeAttribute("aria-describedby");
      }
      let errEl = container.querySelector("#err-wiz-title");
      if (msg && !errEl) {
        errEl = document.createElement("div");
        errEl.id = "err-wiz-title";
        errEl.className = "field-error";
        errEl.setAttribute("role", "alert");
        inp.insertAdjacentElement("afterend", errEl);
      }
      if (errEl) {
        if (msg) errEl.textContent = msg;
        else errEl.remove();
      }
    }
  });
  container.querySelector("#wiz-abstract")?.addEventListener("input", (e) => {
    draft.abstract_text = e.target.value;
  });
  container.querySelector("#wiz-abstract")?.addEventListener("blur", () => {
    draft._touched.abstract_text = true;
    const msg = validateProposalDraft(draft, currentGc).fieldErrors?.abstract_text;
    const inp = container.querySelector("#wiz-abstract");
    if (inp) {
      inp.classList.toggle("is-invalid", Boolean(msg));
      if (msg) {
        inp.setAttribute("aria-invalid", "true");
        inp.setAttribute("aria-describedby", "err-wiz-abstract");
      } else {
        inp.removeAttribute("aria-invalid");
        inp.removeAttribute("aria-describedby");
      }
      let errEl = container.querySelector("#err-wiz-abstract");
      if (msg && !errEl) {
        errEl = document.createElement("div");
        errEl.id = "err-wiz-abstract";
        errEl.className = "field-error";
        errEl.setAttribute("role", "alert");
        inp.insertAdjacentElement("afterend", errEl);
      }
      if (errEl) {
        if (msg) errEl.textContent = msg;
        else errEl.remove();
      }
    }
  });
  container.querySelector("#wiz-faculty")?.addEventListener("change", (e) => {
    draft._touched.faculty = true;
    draft.faculty = e.target.value;
    const validProdis = facultyProdiMap[draft.faculty] || [];
    if (!validProdis.includes(draft.prodi)) {
      draft.prodi = validProdis.length === 1 ? validProdis[0] : "";
    }
    rerender("wiz-prodi");
  });
  container.querySelector("#wiz-prodi")?.addEventListener("change", (e) => {
    draft._touched.prodi = true;
    draft.prodi = e.target.value;
    rerender("wiz-prodi");
  });
  container.querySelector("#wiz-keywords")?.addEventListener("input", (e) => {
    draft.keywords = e.target.value;
  });
  container.querySelector("#wiz-keywords")?.addEventListener("blur", () => {
    draft._touched.keywords = true;
    const msg = validateProposalDraft(draft, currentGc, catalog, quotaCtx).fieldErrors?.keywords;
    const inp = container.querySelector("#wiz-keywords");
    if (inp) {
      inp.classList.toggle("is-invalid", Boolean(msg));
      if (msg) {
        inp.setAttribute("aria-invalid", "true");
        inp.setAttribute("aria-describedby", "err-wiz-keywords");
      } else {
        inp.removeAttribute("aria-invalid");
        inp.removeAttribute("aria-describedby");
      }
      let errEl = container.querySelector("#err-wiz-keywords");
      if (msg && !errEl) {
        errEl = document.createElement("div");
        errEl.id = "err-wiz-keywords";
        errEl.className = "field-error";
        errEl.setAttribute("role", "alert");
        inp.insertAdjacentElement("afterend", errEl);
      }
      if (errEl) {
        if (msg) errEl.textContent = msg;
        else errEl.remove();
      }
    }
  });
  container.querySelector("#wiz-tkt")?.addEventListener("change", (e) => {
    draft._touched.tkt_level = true;
    draft.tkt_level = Number(e.target.value || 1);
  });
  container.querySelector("#wiz-sdg")?.addEventListener("change", (e) => {
    draft._touched.sdg_primary = true;
    draft.sdg_primary = e.target.value;
    draft.sdg_extra = (draft.sdg_extra || []).filter((x) => x !== draft.sdg_primary);
    draft.sdg_list = buildSdgList(draft.sdg_primary, draft.sdg_extra);
    rerender("wiz-sdg");
  });
  container.querySelectorAll("[data-sdg-extra]").forEach((cb) => {
    cb.addEventListener("change", (e) => {
      const val = cb.getAttribute("data-sdg-extra") || "";
      const extras = Array.isArray(draft.sdg_extra) ? [...draft.sdg_extra] : [];
      if (e.target.checked) {
        if (val === draft.sdg_primary) {
          e.target.checked = false;
          return;
        }
        if (extras.length >= 3) {
          e.target.checked = false;
          onToast("Maksimal 3 SDG tambahan dapat dipilih.", true);
          return;
        }
        if (!extras.includes(val)) extras.push(val);
      } else {
        const idx = extras.indexOf(val);
        if (idx >= 0) extras.splice(idx, 1);
      }
      draft.sdg_extra = extras;
      draft.sdg_list = buildSdgList(draft.sdg_primary, extras);
      rerender(cb.id);
    });
  });

  const openPartnerModal = () => {
    state._partnerModalOpen = true;
    if (state._partnerModalSearch === undefined) state._partnerModalSearch = "";
    if (!state._partnerModalLevel) state._partnerModalLevel = "Semua";
    rerender("wiz-partner-modal-search");
  };
  container.querySelector("#btn-wiz-open-partner-modal")?.addEventListener("click", openPartnerModal);
  container.querySelectorAll("[data-open-partner-modal]").forEach((btn) => {
    btn.addEventListener("click", openPartnerModal);
  });
  container.querySelector("#btn-wiz-partner-custom")?.addEventListener("click", () => {
    draft._touched.partner_name = true;
    draft.partner_mode = "custom";
    draft.partner_id = "__CUSTOM__";
    if (partnersDirectory.some((p) => p.name === draft.partner_name)) {
      draft.partner_name = "";
    }
    if (!draft.partner_level) draft.partner_level = "Nasional";
    rerender("wiz-partner-custom");
  });
  container.querySelector("#btn-wiz-partner-clear")?.addEventListener("click", () => {
    draft.partner_mode = "catalog";
    draft.partner_id = "";
    draft.partner_name = "";
    draft.partner_level = "";
    draft.partner_type = "";
    draft.partner_statement_url = "";
    rerender("btn-wiz-open-partner-modal");
  });
  container.querySelector("#wiz-partner-custom")?.addEventListener("input", (e) => {
    draft._touched.partner_name = true;
    draft.partner_mode = "custom";
    draft.partner_id = "__CUSTOM__";
    draft.partner_name = e.target.value;
  });
  container.querySelector("#wiz-partner-level")?.addEventListener("change", (e) => {
    draft._touched.partner_level = true;
    draft.partner_level = e.target.value;
  });
  container.querySelector("#wiz-partner-type")?.addEventListener("change", (e) => {
    draft._touched.partner_type = true;
    draft.partner_type = e.target.value;
  });
  container.querySelector("#wiz-partner-statement-file")?.addEventListener("change", async (e) => {
    const file = e.target?.files?.[0] || null;
    if (!file) return;
    draft._touched.partner_statement_url = true;
    try {
      const up = await uploadPdfAttachmentFile(file, draft.submission_id, "partner_statement");
      draft.partner_statement_url = up.url;
      draft.partner_statement_name = up.name;
      draft.partner_statement_size = up.size;
      onToast(`PDF Surat Pernyataan Mitra "${up.name}" berhasil diunggah.`);
      rerender("wiz-partner-statement-file");
    } catch (err) {
      e.target.value = "";
      onToast(err?.message || "Gagal mengunggah PDF Surat Pernyataan Mitra.", true);
      rerender("wiz-partner-statement-file");
    }
  });

  const pickPartnerFromCatalog = (pid) => {
    const picked = partnersDirectory.find((p) => String(p.id) === String(pid));
    if (!picked) return;
    draft._touched.partner_name = true;
    draft._touched.partner_level = true;
    draft._touched.partner_type = true;
    draft.partner_mode = "catalog";
    draft.partner_id = String(picked.id);
    draft.partner_name = picked.name || "";
    draft.partner_level = picked.tingkat_mitra || picked.source_partner_level || "Nasional";
    draft.partner_type = picked.jenis_mitra || picked.source_partner_type || picked.organization_type || "Mitra Kerja Sama";
    draft.partner_statement_url = "";
    state._partnerModalOpen = false;
    rerender("btn-wiz-open-partner-modal");
  };
  const bindPartnerModalRows = () => {
    container.querySelectorAll("[data-pick-partner-id]").forEach((row) => {
      row.addEventListener("click", () => {
        pickPartnerFromCatalog(row.getAttribute("data-pick-partner-id"));
      });
      row.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          pickPartnerFromCatalog(row.getAttribute("data-pick-partner-id"));
        }
      });
    });
  };
  bindPartnerModalRows();
  const refreshPartnerModalTable = () => {
    const tbody = container.querySelector("#wiz-partner-modal-tbody");
    const titleEl = container.querySelector("#wiz-partner-modal-title");
    if (!tbody) return;
    const q = String(state._partnerModalSearch || "").trim().toLowerCase();
    const lvlFilter = String(state._partnerModalLevel || "Semua").trim();
    const getLvl = (p) => String(p?.tingkat_mitra || p?.source_partner_level || "Nasional").trim();
    const getTyp = (p) => String(p?.jenis_mitra || p?.source_partner_type || p?.organization_type || "Mitra Kerja Sama").trim();
    const filtered = partnersDirectory.filter((p) => {
      const lv = getLvl(p);
      if (lvlFilter !== "Semua" && lv.toLowerCase() !== lvlFilter.toLowerCase()) return false;
      if (!q) return true;
      return (
        String(p.name || "").toLowerCase().includes(q) ||
        String(p.partner_code || "").toLowerCase().includes(q) ||
        getTyp(p).toLowerCase().includes(q) ||
        lv.toLowerCase().includes(q)
      );
    });
    if (titleEl) {
      titleEl.innerHTML = `${svgIcon("globe")} Pilih Mitra Sasaran dari Data KERMA (${filtered.length}/${partnersDirectory.length})`;
    }
    tbody.innerHTML =
      filtered.length > 0
        ? filtered
            .slice(0, 260)
            .map(
              (p) => `<tr data-pick-partner-id="${escHtml(p.id)}" tabindex="0" role="button" style="cursor:pointer;" class="${String(draft.partner_id) === String(p.id) && draft.partner_mode !== "custom" ? "is-active-scheme" : ""}">
                <td><b>${escHtml(p.name)}</b></td>
                <td><span class="badge ${getLvl(p) === "Internasional" ? "badge-blue" : "badge-slate"}">${escHtml(getLvl(p))}</span></td>
                <td>${escHtml(getTyp(p))}</td>
              </tr>`
            )
            .join("")
        : `<tr><td colspan="3" style="text-align:center;color:var(--text-muted);padding:16px;">Tidak ada mitra yang cocok dengan pencarian Anda.</td></tr>`;
    bindPartnerModalRows();
  };
  container.querySelector("#wiz-partner-modal-search")?.addEventListener("input", (e) => {
    state._partnerModalSearch = e.target.value;
    refreshPartnerModalTable();
  });
  container.querySelector("#wiz-partner-modal-level")?.addEventListener("change", (e) => {
    state._partnerModalLevel = e.target.value;
    refreshPartnerModalTable();
  });
  const closePartnerModal = () => {
    state._partnerModalOpen = false;
    rerender("btn-wiz-open-partner-modal");
  };
  container.querySelector("#btn-close-partner-modal")?.addEventListener("click", closePartnerModal);
  container.querySelector("#btn-cancel-partner-modal")?.addEventListener("click", closePartnerModal);
  container.querySelector("#wiz-partner-modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closePartnerModal();
  });

  if (useExcelTax) {
    container.querySelector("#wiz-rumpun")?.addEventListener("change", (e) => {
      draft._touched.science_taxonomy_id = true;
      draft.rumpun_ilmu = e.target.value;
      draft.pohon_ilmu = "";
      draft.cabang_ilmu = "";
      draft.science_taxonomy_label = "";
      rerender("wiz-pohon");
    });
    container.querySelector("#wiz-pohon")?.addEventListener("change", (e) => {
      draft._touched.science_taxonomy_id = true;
      draft.pohon_ilmu = e.target.value;
      draft.cabang_ilmu = "";
      draft.science_taxonomy_label = "";
      rerender("wiz-cabang");
    });
    container.querySelector("#wiz-cabang")?.addEventListener("change", (e) => {
      draft._touched.science_taxonomy_id = true;
      draft.cabang_ilmu = e.target.value;
      draft.science_taxonomy_label =
        draft.rumpun_ilmu && draft.pohon_ilmu && draft.cabang_ilmu
          ? `${draft.rumpun_ilmu} / ${draft.pohon_ilmu} / ${draft.cabang_ilmu}`
          : "";
      rerender("wiz-cabang");
    });
  } else {
    container.querySelector("#wiz-rumpun")?.addEventListener("change", (e) => {
      draft.rumpun_id = e.target.value;
      draft.pohon_id = "";
      draft.science_taxonomy_id = "";
      rerender("wiz-pohon");
    });
    container.querySelector("#wiz-pohon")?.addEventListener("change", (e) => {
      draft.pohon_id = e.target.value;
      draft.science_taxonomy_id = "";
      rerender("wiz-cabang");
    });
    container.querySelector("#wiz-cabang")?.addEventListener("change", (e) => {
      draft._touched.science_taxonomy_id = true;
      draft.science_taxonomy_id = e.target.value;
      rerender("wiz-cabang");
    });
  }

  // Step 2 bindings
  container.querySelector("#btn-add-co-lecturer")?.addEventListener("click", () => {
    const sel = container.querySelector("#wiz-add-lecturer-sel");
    const chosen = lecturersDir.find((l) => l.key === sel?.value);
    if (!chosen) return;
    if (chosen.key === lecturer.profile.key || chosen.key === draft.leader?.key) {
      onToast(`Dosen [${chosen.name}] tidak boleh merangkap sebagai Ketua sekaligus Anggota pada usulan yang sama.`, true);
      return;
    }
    const chosenQ = getLecturerQuotaFromUsage(quotaUsage, chosen.key, catalog);
    if (chosenQ.member_max > 0 && !chosenQ.can_be_member) {
      onToast(`Kuota Anggota untuk [${chosen.name}] pada gelombang [${currentGc?.code || "-"}] sudah penuh (${chosenQ.member_used}/${chosenQ.member_max}).`, true);
      return;
    }
    if (!draft.co_lecturers.some((m) => m.key === chosen.key)) {
      draft.co_lecturers.push({ key: chosen.key, name: chosen.name, prodi: chosen.prodi, sinta_id: chosen.sinta_id });
      rerender("wiz-add-lecturer-sel");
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
    rerender(`stu-nim-${draft.students.length - 1}`);
  });
  container.querySelectorAll("[data-stu-nim]").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      draft.students[Number(inp.getAttribute("data-stu-nim"))].nim = e.target.value;
    });
    inp.addEventListener("blur", () => {
      draft._touched.students = true;
    });
  });
  container.querySelectorAll("[data-stu-name]").forEach((inp) => {
    inp.addEventListener("input", (e) => {
      draft.students[Number(inp.getAttribute("data-stu-name"))].name = e.target.value;
    });
    inp.addEventListener("blur", () => {
      draft._touched.students = true;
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
    rerender(`rab-name-${draft.rab_items.length - 1}`);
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
    el.addEventListener("blur", () => {
      draft._touched.rab_items = true;
    });
  });
  container.querySelectorAll("[data-rab-vol]").forEach((el) => {
    el.addEventListener("change", (e) => {
      draft._touched.rab_items = true;
      draft.rab_items[Number(el.getAttribute("data-rab-vol"))].volume = Number(e.target.value || 0);
      rerender(el.id);
    });
  });
  container.querySelectorAll("[data-rab-unit]").forEach((el) => {
    el.addEventListener("input", (e) => {
      draft.rab_items[Number(el.getAttribute("data-rab-unit"))].unit = e.target.value;
    });
  });
  container.querySelectorAll("[data-rab-price]").forEach((el) => {
    el.addEventListener("change", (e) => {
      draft._touched.rab_items = true;
      draft.rab_items[Number(el.getAttribute("data-rab-price"))].unit_price_idr = Number(e.target.value || 0);
      rerender(el.id);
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
        draft._touched.lyra = true;
        if (res.discontinued) {
          onToast("DISCONTINUED_BLOCK: Jurnal berstatus Scopus DISCONTINUED — diblokir!", true);
        } else if (res.matched) {
          onToast(draft.lyra_autofill_notice || "ISSN & Target Luaran Wajib diisi otomatis dari LYRA!");
        }
        rerender("wiz-journal-title");
      });
    });
  };
  bindSuggestionButtons();

  container.querySelector("#wiz-output-type")?.addEventListener("change", (e) => {
    draft._touched.target_output_type = true;
    draft.target_output_type = e.target.value;
    rerender("wiz-output-type");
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
  container.querySelector("#wiz-journal-title")?.addEventListener("blur", () => {
    draft._touched.lyra = true;
    const msg = validateProposalDraft(draft, currentGc, catalog, quotaCtx).fieldErrors?.lyra;
    const inp = container.querySelector("#wiz-journal-title");
    if (inp) {
      inp.classList.toggle("is-invalid", Boolean(msg));
      if (msg) inp.setAttribute("aria-invalid", "true");
      else inp.removeAttribute("aria-invalid");
    }
  });
  container.querySelector("#wiz-pdf-file")?.addEventListener("change", async (e) => {
    const file = e.target?.files?.[0] || null;
    if (!file) return;
    draft._touched.proposal_pdf_url = true;
    try {
      const up = await uploadPdfAttachmentFile(file, draft.submission_id, "proposal_pdf");
      draft.proposal_pdf_url = up.url;
      draft.proposal_pdf_name = up.name;
      draft.proposal_pdf_size = up.size;
      onToast(`PDF Proposal "${up.name}" berhasil diunggah.`);
      rerender("wiz-pdf-file");
    } catch (err) {
      e.target.value = "";
      onToast(err?.message || "Gagal mengunggah PDF Proposal.", true);
      rerender("wiz-pdf-file");
    }
  });
  container.querySelector("#wiz-commit-file")?.addEventListener("change", async (e) => {
    const file = e.target?.files?.[0] || null;
    if (!file) return;
    draft._touched.commitment_pdf_url = true;
    try {
      const up = await uploadPdfAttachmentFile(file, draft.submission_id, "commitment_pdf");
      draft.commitment_pdf_url = up.url;
      draft.commitment_pdf_name = up.name;
      draft.commitment_pdf_size = up.size;
      onToast(`PDF Surat Pernyataan Ketua "${up.name}" berhasil diunggah.`);
      rerender("wiz-commit-file");
    } catch (err) {
      e.target.value = "";
      onToast(err?.message || "Gagal mengunggah PDF Surat Pernyataan Ketua.", true);
      rerender("wiz-commit-file");
    }
  });
  container.querySelector("#wiz-req-ethical")?.addEventListener("change", (e) => {
    draft.requires_ethical_clearance = Boolean(e.target.checked);
    draft._touched.ethical_clearance_pdf_url = true;
    rerender("wiz-req-ethical");
  });
  container.querySelector("#wiz-ethical-file")?.addEventListener("change", async (e) => {
    const file = e.target?.files?.[0] || null;
    if (!file) return;
    draft._touched.ethical_clearance_pdf_url = true;
    try {
      const up = await uploadPdfAttachmentFile(file, draft.submission_id, "ethical_clearance");
      draft.ethical_clearance_pdf_url = up.url;
      draft.ethical_clearance_pdf_name = up.name;
      draft.ethical_clearance_pdf_size = up.size;
      onToast(`PDF Ethical Clearance "${up.name}" berhasil diunggah.`);
      rerender("wiz-ethical-file");
    } catch (err) {
      e.target.value = "";
      onToast(err?.message || "Gagal mengunggah PDF Ethical Clearance.", true);
      rerender("wiz-ethical-file");
    }
  });
  container.querySelector("#wiz-integrity-confirm")?.addEventListener("change", (e) => {
    draft._touched.integrity_confirmed = true;
    draft.integrity_confirmed = Boolean(e.target.checked);
    rerender("wiz-integrity-confirm");
  });
  container.querySelector("#btn-clone-rejected-draft")?.addEventListener("click", () => {
    const src = state.proposerReportState?.proposal || activeRaporSub;
    if (!src) return;
    state.proposalDraft = cloneProposalToNextDraft(src, currentGc, lecturer.profile, catalog);
    onToast("Usulan disalin menjadi draf baru untuk periode berikutnya.");
    rerender("wiz-title");
  });

  bindTimelineWidgetHandlers(container, {
    idPrefix: "wiz-tl",
    onSelectStage: (idx) => {
      state.wizTimelineIdx = idx;
      rerender();
    },
  });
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
      draft._touched.lyra = true;
      if (res.discontinued) {
        onToast("DISCONTINUED_BLOCK: Jurnal berstatus DISCONTINUED di Scopus — diblokir!", true);
      } else if (res.matched) {
        onToast(draft.lyra_autofill_notice || "Jurnal terverifikasi aktif di LYRA!");
      } else if (res.needs_disambiguation) {
        onToast("Ditemukan beberapa kandidat jurnal di LYRA; pilih salah satu dari daftar saran.");
      } else {
        onToast("Jurnal belum ditemukan pada direktori LYRA.", true);
      }
      rerender("btn-check-lyra-live");
    } catch (err) {
      onToast(err.message, true);
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `${svgIcon("search")} Cek Mutu di LYRA`;
      }
    }
  });

  // Saved drafts actions (Protected Delete with In-App Confirmation Modal!)
  container.querySelectorAll("[data-load-draft]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const found = savedDrafts.find((d) => d.submission_id === btn.getAttribute("data-load-draft"));
      if (found) {
        state.proposalDraft = structuredClone(found);
        if (!state.proposalDraft._touched) state.proposalDraft._touched = {};
        onToast(`Draf "${found.title || "(Tanpa Judul)"}" dimuat.`);
        rerender();
      }
    });
  });
  container.querySelectorAll("[data-del-draft]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const delId = btn.getAttribute("data-del-draft");
      const targetDraft = savedDrafts.find((d) => d.submission_id === delId);
      const labelTitle = targetDraft?.title || "(Tanpa Judul)";
      const doDelete = () => {
        deleteProposalDraft(userHash, delId);
        onToast(`Draf "${labelTitle}" berhasil dihapus.`);
        rerender();
      };
      if (typeof openConfirmModal === "function") {
        openConfirmModal({
          title: "Konfirmasi Hapus Draf Usulan",
          message: `Apakah Anda yakin ingin menghapus draf "${labelTitle}" secara permanen dari perangkat ini? Tindakan ini tidak dapat dibatalkan.`,
          confirmLabel: "Ya, Hapus Draf",
          confirmVariant: "danger",
          triggerEl: btn,
          onConfirm: doDelete,
        });
      }
    });
  });
}