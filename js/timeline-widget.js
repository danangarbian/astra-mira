/**
 * MIRA Web 7-Stage Interactive Progress Timeline Component ("Sekarang di Posisi Mana", Hulu ke Hilir).
 * Compliant with Swiss Academic Editorial design: WCAG 2.1 AA >= 4.5:1, 0 emoji chrome, SVG 16x16 icons,
 * :focus-visible rings, responsive vertical mode <= 768px, and @media (prefers-reduced-motion: reduce).
 */

import { escHtml, svgIcon } from "./proposal-wizard.js";

export const MIRA_TIMELINE_STAGES = [
  {
    num: 1,
    key: "draft",
    label: "Usulan",
    shortLabel: "Usulan",
    actor: "Ketua & Tim Pengusul",
    deliverable: "Pengisian identitas usulan, tim, RAB, dan tautan berkas usulan.",
    states: ["draft", "submitted"],
  },
  {
    num: 2,
    key: "selection",
    label: "Desk Review, Review, & Validasi",
    shortLabel: "Seleksi & Validasi",
    actor: "Admin LP2M, Reviewer & Validator WR I",
    deliverable: "Pemeriksaan kelengkapan LP2M, penilaian Reviewer, dan validasi pendanaan WR I.",
    states: ["desk_eval", "returned_for_revision", "blind_review", "review_completed", "validator_review", "funded"],
  },
  {
    num: 3,
    key: "contracted",
    label: "Kontrak & Transfer Termin 1 (70%)",
    shortLabel: "Kontrak & T1 (70%)",
    actor: "Admin LP2M & Keuangan",
    deliverable: "Penerbitan SK, Surat Tugas, Kontrak, pencairan Termin 1 (70%), dan logbook pelaksanaan.",
    states: ["contracted", "disbursed_t1"],
  },
  {
    num: 4,
    key: "monev",
    label: "Laporan Kemajuan & Monev",
    shortLabel: "Lap. Kemajuan & Monev",
    actor: "Pengusul & Reviewer Monev",
    deliverable: "Unggahan Laporan Kemajuan dan penilaian Monev oleh Reviewer.",
    states: ["monev"],
  },
  {
    num: 5,
    key: "semhas",
    label: "Laporan Akhir & Semhas",
    shortLabel: "Lap. Akhir & Semhas",
    actor: "Pengusul & Reviewer Semhas",
    deliverable: "Unggahan Laporan Akhir dan penilaian Seminar Hasil oleh Reviewer.",
    states: ["semhas", "final_report"],
  },
  {
    num: 6,
    key: "output_verified",
    label: "Luaran",
    shortLabel: "Luaran",
    actor: "Pengusul & Admin LP2M",
    deliverable: "Pemenuhan dan verifikasi luaran wajib sesuai skema hibah.",
    states: ["output_verified"],
  },
  {
    num: 7,
    key: "closed",
    label: "Pencairan Termin II (30%)",
    shortLabel: "Termin II (30%)",
    actor: "Admin LP2M & Keuangan",
    deliverable: "Konfirmasi pencairan Termin II (30%) dan penutupan siklus hibah.",
    states: ["closed", "disbursed_t2"],
  },
];

export const TIMELINE_DEMO_PRESETS = [
  { state: "draft", label: "1. Usulan", completedReviews: 0 },
  { state: "returned_for_revision", label: "2a. Perbaikan 7 Hari", completedReviews: 0 },
  { state: "blind_review", label: "2b. Review (1/2)", completedReviews: 1 },
  { state: "review_completed", label: "2c. Validasi WR I", completedReviews: 2 },
  { state: "funded", label: "2d. Didanai WR I", completedReviews: 2 },
  { state: "contracted", label: "3. Kontrak & T1 70%", completedReviews: 2 },
  { state: "monev", label: "4. Lap. Kemajuan & Monev", completedReviews: 2 },
  { state: "semhas", label: "5. Lap. Akhir & Semhas", completedReviews: 2 },
  { state: "output_verified", label: "6. Luaran", completedReviews: 2 },
  { state: "disbursed_t2", label: "7. Termin II (30%)", completedReviews: 2 },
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
  else if (
    wf === "desk_eval" ||
    wf === "returned_for_revision" ||
    wf === "blind_review" ||
    wf === "review_completed" ||
    wf === "validator_review" ||
    wf === "funded" ||
    wf === "rejected"
  ) {
    activeIdx = 1;
  } else if (wf === "contracted" || wf === "contract_signed" || wf === "disbursed_t1" || wf === "execution") {
    activeIdx = 2;
  } else if (wf === "progress_report" || wf === "monev") {
    activeIdx = 3;
  } else if (wf === "semhas" || wf === "final_report") {
    activeIdx = 4;
  } else if (wf === "output_verified") {
    activeIdx = 5;
  } else if (wf === "closed" || wf === "disbursed_t2") {
    activeIdx = 6;
  }

  const progressPercent = Math.round((activeIdx / 6) * 100);
  const isReturned = wf === "returned_for_revision";
  const isRejected = wf === "rejected";
  const isClosedDone = wf === "closed" || wf === "disbursed_t2";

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
  "review",
  "contract_t1",
  "monev",
  "semhas",
  "final_report_t2",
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
  if (stageIdx === 1 && map.desk_eval?.rangeLabel && map.validation?.rangeLabel) {
    const startPart = String(map.desk_eval.rangeLabel).split("–")[0]?.trim();
    const endPart = String(map.validation.rangeLabel).split("–")[1]?.trim();
    if (startPart && endPart) return `${startPart} – ${endPart}`;
  }
  if (stageIdx === 3 && map.progress_report?.rangeLabel && entry?.rangeLabel) {
    const startPart = String(map.progress_report.rangeLabel).split("–")[0]?.trim();
    const endPart = String(entry.rangeLabel).split("–")[1]?.trim();
    if (startPart && endPart) return `${startPart} – ${endPart}`;
  }
  if (entry && typeof entry === "object") {
    return String(entry.rangeLabel || "").trim();
  }
  return typeof entry === "string" ? entry.trim() : "";
}

export function resolveCurrentStageStatusDetail(pos) {
  const wf = String(pos?.wf || "draft").toLowerCase();
  if (wf === "draft") return "Usulan masih berupa draf dan belum dikirim ke LP2M.";
  if (wf === "submitted" || wf === "desk_eval") return "Menunggu pemeriksaan kelengkapan oleh LP2M.";
  if (wf === "returned_for_revision") {
    const dueStr = pos?.revisionDueAt ? ` (batas ${pos.revisionDueAt.slice(0, 10)})` : "";
    return `Usulan dikembalikan untuk perbaikan kelengkapan selama 7 hari${dueStr}.`;
  }
  if (wf === "desk_eval_passed" || wf === "blind_review") {
    const revCnt = Math.min(2, Number(pos?.completedReviews || 0));
    return revCnt > 0
      ? `Sedang dalam penilaian Reviewer (${revCnt}/2 selesai).`
      : "Sedang dalam penilaian Reviewer.";
  }
  if (wf === "review_completed" || wf === "validator_review") return "Menunggu validasi pendanaan WR I.";
  if (wf === "funded") return "Usulan ditetapkan didanai; menunggu penerbitan SK, Kontrak, dan Termin 1 (70%).";
  if (wf === "rejected") {
    return pos?.administrativeStatus === "rejected"
      ? "Usulan tidak lolos pemeriksaan kelengkapan oleh LP2M."
      : "Usulan tidak lolos pada validasi pendanaan WR I.";
  }
  if (wf === "contracted" || wf === "contract_signed" || wf === "disbursed_t1" || wf === "execution") {
    return "Tahap Kontrak & Pencairan Termin 1 (70%).";
  }
  if (wf === "progress_report" || wf === "monev") return "Menunggu unggahan Laporan Kemajuan & penilaian Monev.";
  if (wf === "semhas" || wf === "final_report") return "Menunggu unggahan Laporan Akhir & penilaian Semhas.";
  if (wf === "output_verified") return "Tahap pemenuhan & verifikasi Luaran Wajib.";
  if (wf === "disbursed_t2") return "Tahap Pencairan Termin II (30%).";
  if (wf === "closed") return "Seluruh tahapan hibah telah selesai & terverifikasi.";
  return "Proses sedang berjalan.";
}

export function renderTimelineWidgetHtml({
  idPrefix = "mira-tl",
  workflowState = "draft",
  completedReviews = 0,
  revisionDueAt = "",
  administrativeStatus = "",
  scheduleDates = null,
  title = "Timeline Progres 7-Tahap Siklus Hibah MIRA (Hulu ke Hilir)",
  subtitle = "Klik setiap tahap untuk melihat aktor pelaksana, syarat wajib, dan posisi terkini.",
  selectedStageIdx = null,
  showDemoBar = false,
  compact = false,
  extraBadgesHtml = "",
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
  const currentDetailText = resolveCurrentStageStatusDetail(pos);
  const isViewingDifferentStage = selIdx !== pos.activeIdx;

  const statusPill = pos.isReturned
    ? `<span class="badge badge-gold">Perbaikan 7 Hari${pos.revisionDueAt ? ` (${escHtml(pos.revisionDueAt.slice(0, 10))})` : ""}</span>`
    : pos.isRejected
      ? `<span class="badge badge-red">Ditolak (${pos.administrativeStatus === "rejected" ? "Cek LP2M" : "Validasi WR I"})</span>`
      : pos.wf === "blind_review"
        ? `<span class="badge badge-blue">Review Berjalan: ${Math.min(2, pos.completedReviews)}/2 Selesai</span>`
        : pos.isClosedDone
          ? `<span class="badge badge-green">Siklus Selesai &amp; Termin II Cair</span>`
          : `<span class="badge badge-blue">Posisi: Tahap ${pos.currentStage.num} dari 7</span>`;

  return `
    <section class="mira-tl-card ${compact ? "is-compact" : ""}" data-tl-root="${escHtml(idPrefix)}" aria-label="${escHtml(title)}">
      <div class="mira-tl-header">
        <div>
          <div class="mira-tl-title-row">
            <h3 class="mira-tl-title">${svgIcon("zap")} ${escHtml(title)}</h3>
            ${extraBadgesHtml || ""}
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
            if (idx < pos.activeIdx || (idx === 6 && pos.activeIdx === 6 && pos.isClosedDone)) {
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
              idx === 1 && pos.wf === "blind_review"
                ? `<span class="mira-tl-step-sub">${Math.min(2, pos.completedReviews)}/2 Review</span>`
                : idx === 1 && pos.isReturned
                  ? `<span class="mira-tl-step-sub is-warn">Batas 7 Hari</span>`
                  : idx === 1 && pos.wf === "funded"
                    ? `<span class="mira-tl-step-sub">Didanai WR I</span>`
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
          <strong>Proses sekarang berada di Tahap ${pos.currentStage.num}: ${escHtml(pos.currentStage.label)}</strong>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${selDateLabel ? `<span class="badge badge-slate">${escHtml(selDateLabel)}</span>` : ""}
            <span class="badge badge-blue">Aktor: ${escHtml(selStage.actor)}</span>
          </div>
        </div>
        <p class="mira-tl-detail-body">${escHtml(currentDetailText)}${isViewingDifferentStage ? ` (Meninjau Tahap ${selStage.num}: ${escHtml(selStage.label)} — ${escHtml(selStage.deliverable)})` : ""}</p>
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
