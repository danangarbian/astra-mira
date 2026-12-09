/**
 * MIRA Web 8-Stage Interactive Progress Timeline Component ("Sekarang di Posisi Mana", Hulu ke Hilir).
 * Compliant with outputs/wiggins/DESIGN.md: WCAG 2.1 AA >= 4.5:1, 0 emoji chrome, SVG 16x16 icons,
 * :focus-visible rings, responsive vertical mode <= 768px, and @media (prefers-reduced-motion: reduce).
 */

import { escHtml, svgIcon } from "./proposal-wizard.js";

export const MIRA_TIMELINE_STAGES = [
  {
    num: 1,
    key: "draft",
    label: "Usulan / Draf",
    shortLabel: "Usulan / Draf",
    actor: "Ketua & Tim Pengusul",
    deliverable: "Judul, abstrak, taksonomi 3-tingkat, min. 2 mahasiswa, RAB terstruktur, Cek LYRA Gate, PDF Proposal & Ethical Clearance (bila perlu).",
    states: ["draft", "submitted"],
  },
  {
    num: 2,
    key: "desk_eval",
    label: "Cek Kelengkapan LP2M",
    shortLabel: "Cek Kelengkapan LP2M",
    actor: "Admin LP2M ITB Asia",
    deliverable: "Verifikasi kelengkapan dokumen & Ethical Clearance. Bila kurang, dikembalikan ke Draf dengan tenggat perbaikan 7 hari (1 minggu).",
    states: ["desk_eval", "returned_for_revision"],
  },
  {
    num: 3,
    key: "blind_review",
    label: "Review 2 Reviewer",
    shortLabel: "Review 2 Reviewer",
    actor: "Reviewer 1 & Reviewer 2 (Double-Blind)",
    deliverable: "Plotting klaster (FTD / FEB & Pascasarjana), deklarasi bebas COI, penilaian 5 kriteria MIRA (Passing Grade >= 450), Hard Gate 2/2 selesai.",
    states: ["blind_review"],
  },
  {
    num: 4,
    key: "validation",
    label: "Validasi RAB (WR I)",
    shortLabel: "Validasi RAB (WR I)",
    actor: "Validator (Wakil Rektor I)",
    deliverable: "Evaluasi skor R1/R2 (opsi R3 bila selisih > 100 poin MIRA), rasionalisasi item RAB, penetapan final Didanai atau Tidak Didanai.",
    states: ["review_completed", "rejected"],
  },
  {
    num: 5,
    key: "funded",
    label: "Kontrak & Termin 1 (70%)",
    shortLabel: "Kontrak & T1 (70%)",
    actor: "Admin LP2M & Validator WR I",
    deliverable: "Penerbitan SK/Kontrak Hibah, pencatatan kewajiban luaran, dan persetujuan pencairan Termin 1 (70%).",
    states: ["funded"],
  },
  {
    num: 6,
    key: "monev",
    label: "Monev & Kemajuan",
    shortLabel: "Monev & Kemajuan",
    actor: "Pengusul & Reviewer Monev",
    deliverable: "Unggah Laporan Kemajuan; penilaian Monev 3 kriteria baru (Luaran Wajib 40%, Kesesuaian 30%, Keberlanjutan 30%).",
    states: ["monev"],
  },
  {
    num: 7,
    key: "semhas",
    label: "Seminar Hasil (Semhas)",
    shortLabel: "Seminar Hasil",
    actor: "Pengusul & Reviewer Semhas",
    deliverable: "Unggah materi paparan Seminar Hasil; penilaian Semhas 3 kriteria (Luaran Wajib 40%, Kesesuaian 30%, Keberlanjutan 30%).",
    states: ["semhas"],
  },
  {
    num: 8,
    key: "closure",
    label: "Laporan Akhir & Termin 2 (30%)",
    shortLabel: "Lap. Akhir & T2 (30%)",
    actor: "Pengusul, Admin LP2M & WR I",
    deliverable: "Unggah Laporan Akhir & SPJ, verifikasi luaran wajib (LYRA bebas Discontinued), lalu buka kunci Termin 2 (30%) & Arsip.",
    states: ["final_report", "output_verified", "closed"],
  },
];

export const TIMELINE_DEMO_PRESETS = [
  { state: "draft", label: "1. Draf / Ajukan", completedReviews: 0 },
  { state: "returned_for_revision", label: "2. Perbaikan 7 Hari", completedReviews: 0 },
  { state: "blind_review", label: "3. Review (1/2)", completedReviews: 1 },
  { state: "review_completed", label: "4. Siap Validasi WR I", completedReviews: 2 },
  { state: "rejected", label: "4x. Ditolak WR I", completedReviews: 2 },
  { state: "funded", label: "5. Kontrak & T1 70%", completedReviews: 2 },
  { state: "monev", label: "6. Monev (3 Kriteria)", completedReviews: 2 },
  { state: "semhas", label: "7. Semhas (3 Kriteria)", completedReviews: 2 },
  { state: "output_verified", label: "8. Lap. Akhir & T2 30%", completedReviews: 2 },
];

export function resolveTimelinePosition({
  workflowState = "draft",
  completedReviews = 0,
  revisionDueAt = "",
  administrativeStatus = "",
} = {}) {
  const wf = String(workflowState || "draft").trim().toLowerCase() || "draft";
  const adminSt = String(administrativeStatus || "").trim().toLowerCase();
  const revDone = Math.max(0, Math.min(3, Number(completedReviews || 0)));

  let activeIdx = 0;
  if (wf === "draft" || wf === "submitted") activeIdx = 0;
  else if (wf === "desk_eval" || wf === "returned_for_revision") activeIdx = 1;
  else if (wf === "blind_review") activeIdx = 2;
  else if (wf === "review_completed" || wf === "rejected") activeIdx = 3;
  else if (wf === "funded") activeIdx = 4;
  else if (wf === "monev") activeIdx = 5;
  else if (wf === "semhas") activeIdx = 6;
  else if (wf === "final_report" || wf === "output_verified" || wf === "closed") activeIdx = 7;

  if (wf === "rejected" && adminSt === "rejected") {
    activeIdx = 1;
  }

  const progressPercent = Math.round((activeIdx / 7) * 100);
  const isReturned = wf === "returned_for_revision";
  const isRejected = wf === "rejected";
  const isClosedDone = wf === "output_verified" || wf === "closed";

  return {
    wf,
    activeIdx,
    progressPercent,
    completedReviews: revDone,
    revisionDueAt: String(revisionDueAt || "").trim(),
    administrativeStatus: adminSt,
    isReturned,
    isRejected,
    isClosedDone,
    currentStage: MIRA_TIMELINE_STAGES[activeIdx] || MIRA_TIMELINE_STAGES[0],
  };
}

const TIMELINE_STAGE_TO_PHASE_KEY = [
  "submission",
  "desk_eval",
  "review",
  "validation",
  "contract_t1",
  "monev",
  "semhas",
  "final_report_t2",
];

function resolveStageDateLabel(stageIdx, scheduleDates) {
  if (!scheduleDates || typeof scheduleDates !== "object") return "";
  const map = scheduleDates.phaseDates && typeof scheduleDates.phaseDates === "object"
    ? scheduleDates.phaseDates
    : scheduleDates;
  const phaseKey = TIMELINE_STAGE_TO_PHASE_KEY[stageIdx];
  if (!phaseKey) return "";
  const entry = map[phaseKey];
  if (stageIdx === 5 && map.progress_report?.rangeLabel && entry?.rangeLabel) {
    const startPart = String(map.progress_report.rangeLabel).split("–")[0]?.trim();
    const endPart = String(entry.rangeLabel).split("–")[1]?.trim();
    if (startPart && endPart) return `${startPart} – ${endPart}`;
  }
  if (entry && typeof entry === "object") {
    return String(entry.rangeLabel || "").trim();
  }
  return typeof entry === "string" ? entry.trim() : "";
}

export function renderTimelineWidgetHtml({
  idPrefix = "mira-tl",
  workflowState = "draft",
  completedReviews = 0,
  revisionDueAt = "",
  administrativeStatus = "",
  scheduleDates = null,
  title = "Timeline Progres 8-Tahap Siklus Hibah MIRA (Hulu ke Hilir)",
  subtitle = "Klik setiap tahap untuk melihat aktor pelaksana, syarat wajib, dan posisi terkini.",
  selectedStageIdx = null,
  showDemoBar = false,
  compact = false,
} = {}) {
  const pos = resolveTimelinePosition({
    workflowState,
    completedReviews,
    revisionDueAt,
    administrativeStatus,
  });
  const selIdx =
    selectedStageIdx != null && selectedStageIdx >= 0 && selectedStageIdx < MIRA_TIMELINE_STAGES.length
      ? Number(selectedStageIdx)
      : pos.activeIdx;
  const selStage = MIRA_TIMELINE_STAGES[selIdx] || MIRA_TIMELINE_STAGES[0];
  const selDateLabel = resolveStageDateLabel(selIdx, scheduleDates);

  const statusPill = pos.isReturned
    ? `<span class="badge badge-gold">Perbaikan 7 Hari${pos.revisionDueAt ? ` (${escHtml(pos.revisionDueAt.slice(0, 10))})` : ""}</span>`
    : pos.isRejected
      ? `<span class="badge badge-red">Ditolak (${pos.administrativeStatus === "rejected" ? "Cek LP2M" : "Validasi WR I"})</span>`
      : pos.wf === "blind_review"
        ? `<span class="badge badge-blue">Review Berjalan: ${Math.min(2, pos.completedReviews)}/2 Selesai</span>`
        : pos.isClosedDone
          ? `<span class="badge badge-green">Siklus Selesai &amp; Terverifikasi</span>`
          : `<span class="badge badge-blue">Posisi: Tahap ${pos.currentStage.num} dari 8</span>`;

  return `
    <section class="mira-tl-card ${compact ? "is-compact" : ""}" data-tl-root="${escHtml(idPrefix)}" aria-label="${escHtml(title)}">
      <div class="mira-tl-header">
        <div>
          <div class="mira-tl-title-row">
            <h3 class="mira-tl-title">${svgIcon("zap")} ${escHtml(title)}</h3>
            ${statusPill}
          </div>
          ${subtitle ? `<p class="mira-tl-subtitle">${escHtml(subtitle)}</p>` : ""}
        </div>
        ${
          showDemoBar
            ? `<div class="mira-tl-demo-bar" role="group" aria-label="Simulasi Posisi Siklus Hibah">
                 ${TIMELINE_DEMO_PRESETS.map((pr) => {
                   const isSel = pos.wf === pr.state && (pr.state !== "blind_review" || pos.completedReviews === pr.completedReviews);
                   return `<button type="button" class="mira-tl-demo-btn ${isSel ? "active" : ""}" data-tl-demo="${escHtml(idPrefix)}" data-tl-demo-state="${escHtml(pr.state)}" data-tl-demo-rev="${escHtml(pr.completedReviews)}" aria-pressed="${isSel ? "true" : "false"}">${escHtml(pr.label)}</button>`;
                 }).join("")}
               </div>`
            : ""
        }
      </div>

      <div class="mira-tl-track">
        <div class="mira-tl-rail" aria-hidden="true">
          <div class="mira-tl-fill ${pos.isRejected ? "is-rejected" : pos.isReturned ? "is-warn" : ""}" style="width:${pos.progressPercent}%;"></div>
        </div>
        <ol class="mira-tl-steps">
          ${MIRA_TIMELINE_STAGES.map((st, idx) => {
            let stepStatus = "pending";
            if (idx < pos.activeIdx || (idx === 7 && pos.activeIdx === 7 && pos.isClosedDone)) {
              stepStatus = "done";
            } else if (idx === pos.activeIdx) {
              stepStatus = pos.isRejected ? "rejected" : pos.isReturned ? "warn" : "active";
            }
            const isNow = idx === pos.activeIdx;
            const isSelected = idx === selIdx;
            const nodeInner =
              stepStatus === "done"
                ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`
                : stepStatus === "rejected"
                  ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`
                  : `<span>${st.num}</span>`;

            const nowText =
              pos.isRejected && isNow
                ? "Ditolak"
                : pos.isReturned && isNow
                  ? "Perbaikan 7 Hari"
                  : pos.isClosedDone && isNow
                    ? "Selesai"
                    : "Posisi Saat Ini";

            const extraSub =
              idx === 2
                ? `<span class="mira-tl-step-sub">${pos.wf === "blind_review" ? `${Math.min(2, pos.completedReviews)}/2 Selesai` : "R1 & R2 Blind"}</span>`
                : idx === 1 && pos.isReturned
                  ? `<span class="mira-tl-step-sub is-warn">Batas 7 Hari</span>`
                  : "";

            const stageDateLabel = resolveStageDateLabel(idx, scheduleDates);

            return `
              <li class="mira-tl-step" data-tl-status="${stepStatus}">
                <button
                  type="button"
                  class="mira-tl-step-btn ${isSelected ? "is-selected" : ""}"
                  data-tl-pick="${escHtml(idPrefix)}"
                  data-tl-idx="${idx}"
                  aria-current="${isNow ? "step" : "false"}"
                >
                  <span class="mira-tl-node">${nodeInner}</span>
                  <span class="mira-tl-step-meta">
                    ${isNow ? `<span class="mira-tl-now-pill">${escHtml(nowText)}</span>` : ""}
                    <span class="mira-tl-step-label">${escHtml(st.label)}</span>
                    ${stageDateLabel ? `<span class="mira-tl-step-date">${escHtml(stageDateLabel)}</span>` : ""}
                    ${extraSub}
                  </span>
                </button>
              </li>`;
          }).join("")}
        </ol>
      </div>

      <div class="mira-tl-detail" aria-live="polite">
        <div class="mira-tl-detail-head">
          <strong>Tahap ${selStage.num}: ${escHtml(selStage.label)}</strong>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${selDateLabel ? `<span class="badge badge-slate">${escHtml(selDateLabel)}</span>` : ""}
            <span class="badge badge-blue">Aktor: ${escHtml(selStage.actor)}</span>
          </div>
        </div>
        <p class="mira-tl-detail-body">${escHtml(selStage.deliverable)}</p>
      </div>
    </section>
  `;
}

export function bindTimelineWidgetHandlers(container, { idPrefix = "mira-tl", onSelectStage, onDemoState } = {}) {
  container.querySelectorAll(`[data-tl-pick="${idPrefix}"]`).forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.getAttribute("data-tl-idx"));
      if (typeof onSelectStage === "function") onSelectStage(idx);
    });
  });

  container.querySelectorAll(`[data-tl-demo="${idPrefix}"]`).forEach((btn) => {
    btn.addEventListener("click", () => {
      const state = btn.getAttribute("data-tl-demo-state") || "draft";
      const rev = Number(btn.getAttribute("data-tl-demo-rev") || 0);
      if (typeof onDemoState === "function") onDemoState({ state, completedReviews: rev });
    });
  });
}
