/**
 * MIRA Web Blind Reviewer & Desk Eval Validator Panel (BIMA Scale 1-7 & Monev 4-Luaran).
 * Strictly gated by official Admin LP2M role assignment (`roles.is_reviewer` / `roles.is_validator`).
 * Pure ESM, zero node_modules.
 */

import { escHtml, formatIdr, safeHref, svgIcon } from "./proposal-wizard.js";

export const REVIEW_RESULT_SCHEMA_VERSION = "1.0";
export const REVIEW_RESULT_KIND = "mira_review_result";
export const DESK_EVAL_RESULT_KIND = "mira_desk_eval_result";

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
    return "Fitur Validasi / Desk Eval tidak aktif. Hanya dosen yang ditunjuk resmi oleh Admin LP2M yang memiliki akses ke modul ini.";
  }
  return "Fitur Penilaian Reviewer tidak aktif. Hanya dosen yang ditunjuk resmi oleh Admin LP2M yang memiliki akses ke modul ini.";
}

export function renderRoleBlockedCardHtml(moduleType = "reviewer") {
  const title =
    moduleType === "validator"
      ? "Akses Validasi / Evaluasi Meja Dikunci"
      : "Akses Penilaian Reviewer Dikunci";
  const iconName = moduleType === "validator" ? "shield" : "scale";
  const msg = getRoleBlockedMessage(moduleType);
  return `
    <div class="card">
      <div class="access-blocked-card" role="alert" data-role-blocked="${escHtml(moduleType)}">
        <h2>${svgIcon(iconName)} ${escHtml(title)}</h2>
        <p>${escHtml(msg)}</p>
        <div style="font-size:12.5px;color:var(--text-secondary);">
          Status penunjukan resmi diatur oleh Admin LP2M melalui sistem ASTRA (<code>database.sqlite</code> / <code>data/role_assignments.json</code>).
        </div>
      </div>
    </div>
  `;
}

export function selectRubricCriteria(rubrics = [], grantCallId = 1, stage = "proposal") {
  return (rubrics || [])
    .filter((r) => Number(r.grant_call_id) === Number(grantCallId) && r.stage === stage)
    .sort((a, b) => Number(a.sequence || 0) - Number(b.sequence || 0));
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

  return {
    total_weight: totalWeight,
    weighted_score_7: Number(weightedScale7.toFixed(2)),
    weighted_score_100: Number(weightedScale100.toFixed(2)),
    recommended_status: weightedScale100 >= 70 ? "Lolos / Layak Didanai" : "Tidak Lolos / Revisi Mayor",
    rows,
  };
}

export function createSimulationReviewPackage(catalog = {}, grantCallId = 1, stage = "proposal") {
  const gc =
    (catalog?.grant_calls || []).find((g) => Number(g.id) === Number(grantCallId)) ||
    (catalog?.grant_calls || [])[0] || {
      id: 1,
      domain: "research",
      title: "Hibah Internal Penelitian Dosen ITB Asia Malang TA 2026/2027",
    };
  return {
    is_simulation: true,
    blind_code: `BLIND-SIM-${gc.domain === "pkm" ? "PKM" : "RES"}-001`,
    grant_call_id: Number(gc.id),
    domain: gc.domain || "research",
    stage,
    title:
      gc.domain === "pkm"
        ? "[Simulasi Blind Review] Pendampingan Digitalisasi Akuntansi UMKM Berbasis Cloud"
        : "[Simulasi Blind Review] Model Prediktif Ketahanan UMKM Melalui Literasi Keuangan Digital",
    abstract_text:
      "Paket simulasi ini memakai rubrik resmi BIMA LP2M ITB Asia Malang untuk menguji penilaian reviewer skala 1-7 dan Monev 4-luaran.",
    total_rab_idr: 6850000,
    target_output: "Jurnal Nasional Terakreditasi SINTA 1–2 & Hak Cipta Modul",
  };
}

export function buildReviewResultPayload(reviewState, lecturerProfile, criteria = []) {
  if (!reviewState?.conflict_declared_clear) {
    throw new Error("Deklarasi Bebas Konflik Kepentingan wajib dicentang sebelum mengekspor hasil penilaian.");
  }
  const calc = calculateWeightedScores(criteria, reviewState.scores || {});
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
    grant_call_id: Number(reviewState.pkg?.grant_call_id || 1),
    domain: reviewState.pkg?.domain || "research",
    stage: reviewState.stage || "proposal",
    conflict_declared_clear: true,
    weighted_score_7: calc.weighted_score_7,
    weighted_score_100: calc.weighted_score_100,
    recommended_status: calc.recommended_status,
    overall_comment: String(reviewState.comment || "").trim(),
    criteria_scores: calc.rows,
    is_simulation: Boolean(reviewState.pkg?.is_simulation),
  };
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

  if (!state.reviewState) {
    state.reviewState = {
      pkg: createSimulationReviewPackage(catalog, 1, "proposal"),
      stage: "proposal",
      conflict_declared_clear: false,
      scores: {},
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

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <h2 class="card-title">${svgIcon("scale")} Penilaian Reviewer (Skala 1–7 BIMA &amp; Monev 4-Luaran)</h2>
            <span class="badge badge-green">✓ Ditunjuk ${escHtml(assignedBy)}</span>
          </div>
          <p class="card-subtitle">Muat paket penilaian anonim (JSON) dari LP2M atau uji rubrik resmi melalui mode simulasi.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <label class="btn btn-outline btn-sm" for="inp-load-blind-pkg" style="cursor:pointer;">
            ${svgIcon("upload")} Muat Paket Penilaian (.json)
            <input type="file" accept=".json,application/json" id="inp-load-blind-pkg" class="sr-only" />
          </label>
          <button type="button" class="btn btn-gold btn-sm" id="btn-sim-review">${svgIcon("beaker")} Mode Simulasi Rubrik BIMA</button>
        </div>
      </div>

      <div class="grid-3" style="margin-bottom:14px;">
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="rev-grant-call">Skema Rubrik</label>
          <select class="form-select" id="rev-grant-call">
            ${grantCalls.map((g) => `<option value="${g.id}" ${Number(g.id) === Number(rs.pkg.grant_call_id) ? "selected" : ""}>${escHtml(g.code)} (${escHtml(g.domain === "pkm" ? "PKM" : "PENELITIAN")})</option>`).join("")}
          </select>
        </div>
        <div class="form-group" style="margin-bottom:0;">
          <label class="form-label" for="rev-stage">Tahap Penilaian</label>
          <select class="form-select" id="rev-stage">
            <option value="proposal" ${rs.stage === "proposal" ? "selected" : ""}>Penilaian Proposal (5 Kriteria BIMA)</option>
            <option value="monev" ${rs.stage === "monev" ? "selected" : ""}>Penilaian Monev (4 Kriteria Luaran)</option>
          </select>
        </div>
        <div class="kpi-card gold" style="padding:10px 14px;">
          <div class="kpi-label">Nilai Tertimbang Otomatis</div>
          <div class="kpi-value" style="font-size:20px;">${escHtml(calc.weighted_score_100)} / 100 <span style="font-size:12px;color:var(--text-muted);">(Skala 7: ${escHtml(calc.weighted_score_7)})</span></div>
          <div class="kpi-sub">${escHtml(calc.recommended_status)}</div>
        </div>
      </div>

      <div class="alert alert-info">
        <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:4px;">
          <span class="badge badge-blue">Kode Anonim: ${escHtml(rs.pkg.blind_code)}</span>
          ${rs.pkg.is_simulation ? `<span class="badge badge-gold">Mode Simulasi</span>` : `<span class="badge badge-green">Paket Resmi LP2M</span>`}
          <span class="badge badge-slate">RAB: ${escHtml(formatIdr(rs.pkg.total_rab_idr || 0))}</span>
        </div>
        <div><b>${escHtml(rs.pkg.title)}</b></div>
        <div style="font-size:12.5px;margin-top:4px;">${escHtml(rs.pkg.abstract_text || "")}</div>
      </div>

      <div style="padding:12px 14px;border:1px solid #f59e0b;background:var(--warn-bg);border-radius:var(--radius-md);margin-bottom:14px;">
        <label for="chk-coi-clear" style="display:flex;align-items:flex-start;gap:10px;cursor:pointer;font-weight:700;color:#78350f;">
          <input type="checkbox" id="chk-coi-clear" ${rs.conflict_declared_clear ? "checked" : ""} style="margin-top:3px;" />
          <span>Deklarasi Bebas Konflik Kepentingan: Saya menyatakan tidak memiliki konflik kepentingan keluarga, kepenulisan bersama, maupun finansial terhadap naskah usulan ini dan akan menilai secara objektif.</span>
        </label>
      </div>

      <div class="table-wrap" style="margin-bottom:14px;">
        <table class="mira-table">
          <thead><tr><th>Kode</th><th>Kriteria Penilaian BIMA</th><th width="80">Bobot</th><th width="180">Skor (1–7)</th><th width="110">Nilai (100)</th></tr></thead>
          <tbody>
            ${criteria
              .map((c) => {
                const rowCalc = calc.rows.find((r) => r.criterion_code === c.criterion_code);
                return `
                  <tr>
                    <td><span class="badge badge-blue">${escHtml(c.criterion_code)}</span></td>
                    <td><b>${escHtml(c.label)}</b><div style="font-size:12px;color:var(--text-muted);">${escHtml(c.description || "")}</div></td>
                    <td><b>${escHtml(c.weight_percent)}%</b></td>
                    <td>
                      <select class="form-select table-input-md" id="rev-score-${escHtml(c.criterion_code)}" aria-label="Skor kriteria ${escHtml(c.label)}" data-rev-score="${escHtml(c.criterion_code)}">
                        ${[1, 2, 3, 4, 5, 6, 7]
                          .map((v) => `<option value="${v}" ${Number(rs.scores[c.criterion_code]) === v ? "selected" : ""}>${v} &mdash; ${v === 7 ? "Sangat Baik Sekali" : v === 6 ? "Baik Sekali" : v === 5 ? "Baik" : v === 4 ? "Cukup" : v === 3 ? "Kurang" : v === 2 ? "Sangat Kurang" : "Buruk"}</option>`)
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

      <div class="form-group">
        <label class="form-label" for="rev-comment">Catatan / Komentar Reviewer</label>
        <textarea class="form-textarea" id="rev-comment" rows="3" placeholder="Berikan masukan konstruktif atas kebaruan, metodologi, RAB, dan luaran...">${escHtml(rs.comment)}</textarea>
      </div>

      <div style="display:flex;justify-content:flex-end;gap:10px;">
        <button type="button" class="btn btn-primary" id="btn-export-review" ${rs.conflict_declared_clear ? "" : "disabled"}>${svgIcon("download")} Unduh JSON Hasil Penilaian untuk LP2M</button>
      </div>
    </div>
  `;

  const rerender = () => renderReviewerPage(container, ctx);

  container.querySelector("#inp-load-blind-pkg")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      state.reviewState = {
        pkg: parsed,
        stage: parsed.stage === "monev" ? "monev" : "proposal",
        conflict_declared_clear: false,
        scores: {},
        comment: "",
      };
      onToast(`Paket blind review ${parsed.blind_code || file.name} berhasil dimuat.`);
      rerender();
    } catch (err) {
      onToast(`Gagal membaca JSON paket review: ${err.message}`, true);
    }
  });

  container.querySelector("#btn-sim-review")?.addEventListener("click", () => {
    state.reviewState = {
      pkg: createSimulationReviewPackage(catalog, rs.pkg.grant_call_id, rs.stage),
      stage: rs.stage,
      conflict_declared_clear: false,
      scores: {},
      comment: "",
    };
    rerender();
  });

  container.querySelector("#rev-grant-call")?.addEventListener("change", (e) => {
    rs.pkg = createSimulationReviewPackage(catalog, Number(e.target.value), rs.stage);
    rs.scores = {};
    rerender();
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

  container.querySelector("#rev-comment")?.addEventListener("input", (e) => {
    rs.comment = e.target.value;
  });

  container.querySelector("#btn-export-review")?.addEventListener("click", () => {
    try {
      const payload = buildReviewResultPayload(rs, lecturer.profile, criteria);
      downloadJson(`mira_hasil_review_${payload.blind_code}.json`, payload);
      onToast("JSON Hasil Penilaian Reviewer berhasil diunduh.");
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
  const stuCount = Array.isArray(prop.students) ? prop.students.length : 0;
  const minStudents = Number(gc.min_students || 2);
  const lyraDisc =
    Boolean(prop.target_journal_discontinued) ||
    String(prop.target_journal_lyra_status || "").toLowerCase() === "discontinued";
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

export function renderValidatorPage(container, ctx) {
  const { catalog, lecturer, state, onToast, downloadJson } = ctx;

  // Strict Validator Gate
  if (!isLecturerValidator(lecturer)) {
    container.innerHTML = renderRoleBlockedCardHtml("validator");
    return;
  }

  const assignedBy = getRoleAssignedBy(lecturer);
  if (!state.validatorState) {
    state.validatorState = {
      proposalPayload: {
        proposal: {
          submission_id: "DESK-SIM-2026-001",
          grant_call_id: 1,
          domain: "research",
          title: "[Simulasi Desk Eval] Optimasi Rantai Pasok UMKM Jawa Timur Berbasis AI",
          science_taxonomy_id: 3,
          students: [
            { nim: "23100001", name: "Mahasiswa Satu" },
            { nim: "23100002", name: "Mahasiswa Dua" },
          ],
          total_rab_idr: 6500000,
          target_journal_title: "Communication in Biomathematical Sciences",
          target_journal_issn: "2549-2896",
          target_journal_lyra_status: "Active",
          target_journal_discontinued: false,
          proposal_pdf_url: "https://drive.google.com/file/d/sim-proposal/view",
          commitment_pdf_url: "https://drive.google.com/file/d/sim-commit/view",
        },
      },
      notes: "",
      decision: "approved",
    };
  }

  const vs = state.validatorState;
  const evalRes = evaluateProposalDeskEval(vs.proposalPayload, catalog);

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
            <h2 class="card-title">${svgIcon("shield")} Validasi Administratif &amp; Evaluasi Meja Proposal</h2>
            <span class="badge badge-green">✓ Ditunjuk ${escHtml(assignedBy)}</span>
          </div>
          <p class="card-subtitle">Verifikasi kelengkapan administratif usulan (<code>mira_proposal_submission</code>) sebelum diteruskan ke tahap Penilaian Reviewer.</p>
        </div>
        <label class="btn btn-outline btn-sm" for="inp-load-desk-prop" style="cursor:pointer;">
          ${svgIcon("upload")} Muat JSON Usulan Dosen (.json)
          <input type="file" accept=".json,application/json" id="inp-load-desk-prop" class="sr-only" />
        </label>
      </div>

      <div class="alert ${evalRes.eligible_for_review ? "alert-success" : "alert-danger"}" role="status">
        <strong>${escHtml(evalRes.status_label)}</strong><br/>
        <span style="font-size:12.5px;">ID Usulan: <b>${escHtml(evalRes.submission_id)}</b> &bull; ${escHtml(evalRes.title)}</span>
      </div>

      <div class="table-wrap" style="margin-bottom:14px;">
        <table class="mira-table">
          <thead><tr><th>Kode</th><th>Kriteria Evaluasi Meja LP2M</th><th>Status</th></tr></thead>
          <tbody>
            ${evalRes.checks
              .map(
                (c) => `
              <tr>
                <td><span class="badge badge-blue">${escHtml(c.code)}</span></td>
                <td>${escHtml(c.label)}</td>
                <td><span class="badge ${c.ok ? "badge-green" : "badge-red"}">${c.ok ? "Memenuhi" : "Tidak Memenuhi"}</span></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>

      <div class="grid-2">
        <div class="form-group">
          <label class="form-label" for="val-decision">Keputusan Verifikator</label>
          <select class="form-select" id="val-decision">
            <option value="approved" ${vs.decision === "approved" ? "selected" : ""}>Lolos Evaluasi Meja — Lanjut Reviewer</option>
            <option value="revision" ${vs.decision === "revision" ? "selected" : ""}>Kembalikan untuk Revisi Administratif</option>
            <option value="rejected" ${vs.decision === "rejected" ? "selected" : ""}>Ditolak Administratif</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label" for="val-notes">Catatan Validator / Verifikator</label>
          <input type="text" class="form-control" id="val-notes" value="${escHtml(vs.notes)}" placeholder="Catatan pemeriksaan dokumen/RAB/jurnal..." />
        </div>
      </div>

      <div style="display:flex;justify-content:flex-end;">
        <button type="button" class="btn btn-primary" id="btn-export-deskeval">${svgIcon("download")} Unduh JSON Hasil Evaluasi Meja</button>
      </div>
    </div>
  `;

  const rerender = () => renderValidatorPage(container, ctx);

  container.querySelector("#inp-load-desk-prop")?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      vs.proposalPayload = parsed;
      onToast(`Usulan ${parsed?.proposal?.submission_id || file.name} berhasil dimuat untuk Desk Eval.`);
      rerender();
    } catch (err) {
      onToast(`Gagal membaca JSON usulan: ${err.message}`, true);
    }
  });

  container.querySelector("#val-decision")?.addEventListener("change", (e) => {
    vs.decision = e.target.value;
  });
  container.querySelector("#val-notes")?.addEventListener("input", (e) => {
    vs.notes = e.target.value;
  });

  container.querySelector("#btn-export-deskeval")?.addEventListener("click", () => {
    const payload = {
      schema_version: "1.0",
      kind: DESK_EVAL_RESULT_KIND,
      exported_at: new Date().toISOString(),
      validator: {
        key: lecturer?.profile?.key || "",
        person_id: lecturer?.profile?.person_id ?? null,
        name: lecturer?.profile?.display_name || lecturer?.profile?.name || "",
      },
      submission_id: evalRes.submission_id,
      decision: vs.decision,
      eligible_for_review: evalRes.eligible_for_review,
      checks: evalRes.checks,
      notes: String(vs.notes || "").trim(),
    };
    downloadJson(`mira_desk_eval_${evalRes.submission_id}.json`, payload);
    onToast("JSON Hasil Validasi / Desk Eval berhasil diunduh.");
  });
}