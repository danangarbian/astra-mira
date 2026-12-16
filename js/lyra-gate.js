/**
 * LYRA Live Journal Quality Gate for MIRA Web.
 * Fetches & caches https://danangarbian.github.io/astra-lyra/api/v1/journals/reference-cache.json
 * (with IndexedDB + in-memory caching), provides fast fuzzy/prefix search,
 * maps LYRA rank -> Target Luaran Wajib, and blocks DISCONTINUED journals.
 */

export const LYRA_REFERENCE_CACHE_URL =
  "https://danangarbian.github.io/astra-lyra/api/v1/journals/reference-cache.json";

const IDB_NAME = "mira_lyra_cache_db_v1";
const IDB_STORE = "cache";
const IDB_KEY = "reference_cache";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

let memoryCache = null;
let inflightPromise = null;
const searchIndexMap = new WeakMap();

function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeUrl(url) {
  const s = String(url ?? "").trim();
  if (!s) return null;
  try {
    const parsed = new URL(s);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

export function normalizeIssn(raw) {
  const s = String(raw ?? "").toUpperCase().trim();
  if (!s) return "";
  const m = /([0-9]{4})[-\s]?([0-9]{3}[0-9X])/.exec(s);
  if (!m) return "";
  const code = `${m[1]}-${m[2]}`;
  return code === "0000-0000" ? "" : code;
}

export function normalizeJournalTitle(raw) {
  const s = String(raw ?? "").normalize("NFKC").toLowerCase().trim();
  if (!s) return "";
  return s
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getCachedLyraMemory() {
  return memoryCache;
}

async function readIdbCache() {
  if (typeof indexedDB === "undefined") return null;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(IDB_STORE, "readonly");
          const getReq = tx.objectStore(IDB_STORE).get(IDB_KEY);
          getReq.onsuccess = () => resolve(getReq.result || null);
          getReq.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeIdbCache(payload) {
  if (typeof indexedDB === "undefined") return;
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction(IDB_STORE, "readwrite");
          tx.objectStore(IDB_STORE).put({ savedAt: Date.now(), data: payload }, IDB_KEY);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      };
      req.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function setInjectedLyraCache(cacheData) {
  memoryCache = cacheData;
}

export async function fetchLyraReferenceCache(url = LYRA_REFERENCE_CACHE_URL, forceRefresh = false) {
  if (memoryCache && !forceRefresh) {
    return memoryCache;
  }
  if (!forceRefresh) {
    const idb = await readIdbCache();
    if (idb?.data && Date.now() - Number(idb.savedAt || 0) < CACHE_TTL_MS) {
      memoryCache = idb.data;
      return memoryCache;
    }
  }
  if (inflightPromise && !forceRefresh) {
    return inflightPromise;
  }
  inflightPromise = (async () => {
    const resp = await fetch(url, { cache: "no-store" });
    if (!resp.ok) {
      throw new Error(`Gagal menghubungi LYRA Live (${resp.status}).`);
    }
    const data = await resp.json();
    if (!data || typeof data.by_issn !== "object") {
      throw new Error("Data referensi jurnal LYRA tidak valid.");
    }
    memoryCache = data;
    await writeIdbCache(data);
    return data;
  })();

  try {
    return await inflightPromise;
  } finally {
    inflightPromise = null;
  }
}

function getSearchIndex(cacheData) {
  if (!cacheData || typeof cacheData.by_issn !== "object") return [];
  if (searchIndexMap.has(cacheData)) {
    return searchIndexMap.get(cacheData);
  }
  const rows = [];
  const seenIssn = new Set();
  const seenNormTitle = new Set();
  const byTitle = cacheData.by_title;
  if (byTitle && typeof byTitle === "object") {
    for (const [normTitle, issn] of Object.entries(byTitle)) {
      const rec = cacheData.by_issn[issn];
      if (!rec) continue;
      seenIssn.add(issn);
      seenNormTitle.add(normTitle);
      rows.push({
        normTitle,
        issn,
        rec,
        words: normTitle.split(" ").filter((w) => w.length >= 2),
      });
    }
  }
  for (const [issn, rec] of Object.entries(cacheData.by_issn)) {
    if (seenIssn.has(issn)) continue;
    const nt = normalizeJournalTitle(rec?.t || "");
    if (!nt || seenNormTitle.has(nt)) continue;
    seenNormTitle.add(nt);
    rows.push({
      normTitle: nt,
      issn,
      rec,
      words: nt.split(" ").filter((w) => w.length >= 2),
    });
  }
  searchIndexMap.set(cacheData, rows);
  return rows;
}

function isOneEditOrPrefix(a, b) {
  if (a === b) return true;
  if (b.startsWith(a) && a.length >= 4) return true;
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
    } else {
      edits += 1;
      if (edits > 1) return false;
      if (a.length > b.length) i += 1;
      else if (b.length > a.length) j += 1;
      else {
        i += 1;
        j += 1;
      }
    }
  }
  return true;
}

function buildRecordSummary(issn, rec, matchMethod, extra = {}) {
  const st = String(rec.st || "").trim();
  const q = String(rec.q || "").trim();
  const s = String(rec.s || "").trim();
  const d = String(rec.d || "").trim().toLowerCase();
  const isDiscontinued = st.toLowerCase() === "discontinued";
  const isDoaj = d === "doaj" || d === "diamond" || st.toUpperCase() === "DOAJ";
  const isDiamond = d === "diamond";

  const badges = [];
  if (isDiscontinued) {
    badges.push({ label: "DISCONTINUED_BLOCK", cls: "badge-red" });
    badges.push({ label: "SCOPUS DISCONTINUED", cls: "badge-red" });
  } else if (st.toLowerCase() === "active") {
    badges.push({ label: "Scopus Aktif", cls: "badge-green" });
  } else if (st) {
    badges.push({ label: st, cls: "badge-blue" });
  }

  if (q && /^Q[1-4]$/i.test(q)) {
    badges.push({ label: `Scopus ${q.toUpperCase()}`, cls: q === "Q1" || q === "Q2" ? "badge-green" : "badge-gold" });
  }
  if (s && /^S[1-6]$/i.test(s)) {
    badges.push({ label: `SINTA ${s.toUpperCase()}`, cls: "badge-blue" });
  }
  if (isDoaj) {
    badges.push({ label: "DOAJ", cls: "badge-blue" });
  }
  if (isDiamond) {
    badges.push({ label: "Diamond OA", cls: "badge-gold" });
  }
  if (issn) {
    badges.push({ label: `ISSN ${issn}`, cls: "badge-slate" });
  }

  return {
    matched: true,
    checked: true,
    needs_disambiguation: false,
    match_method: matchMethod,
    issn,
    title: rec.t || "",
    scopus_status: st || "Listed",
    quartile: q,
    sinta_rank: s,
    doaj: isDoaj,
    diamond_oa: isDiamond,
    discontinued: isDiscontinued,
    blocked: isDiscontinued,
    scopus_source_id: String(rec.sid || ""),
    url: safeUrl(rec.url) || "",
    badges,
    candidates: extra.candidates || [],
    message: isDiscontinued
      ? "DISCONTINUED_BLOCK — PERINGATAN KERAS LYRA GATE: Jurnal ini berstatus SCOPUS DISCONTINUED dan DIBLOKIR untuk target luaran usulan hibah!"
      : "Jurnal terverifikasi aktif pada indeks LYRA dan memenuhi syarat target luaran.",
  };
}

export function mapLyraToTargetOutputType(lyraResult) {
  if (!lyraResult || !lyraResult.matched || lyraResult.discontinued) {
    return "";
  }
  const st = String(lyraResult.scopus_status || "").trim().toLowerCase();
  const q = String(lyraResult.quartile || "").trim().toUpperCase();
  const s = String(lyraResult.sinta_rank || "").trim().toUpperCase();

  if (st === "active") {
    if (q === "Q1") return "Jurnal Internasional Bereputasi (Scopus Q1)";
    if (q === "Q2") return "Jurnal Internasional Bereputasi (Scopus Q2)";
    if (q === "Q3") return "Jurnal Internasional Bereputasi (Scopus Q3)";
    if (q === "Q4") return "Jurnal Internasional Bereputasi (Scopus Q4)";
    return "Jurnal / Prosiding Internasional Terindeks Scopus";
  }

  if (s === "S1" || s === "S2") {
    return "Jurnal Nasional Terakreditasi SINTA 1–2";
  }
  if (s === "S3" || s === "S4") {
    return "Jurnal Nasional Terakreditasi SINTA 3–4";
  }
  if (s === "S5" || s === "S6") {
    return "Jurnal Nasional Terakreditasi SINTA 5–6";
  }

  if (lyraResult.doaj || st === "doaj") {
    return "Jurnal Internasional / Open Access (DOAJ)";
  }
  return "";
}

export function searchJournalCandidates(query, cacheData = memoryCache, limit = 8) {
  if (!cacheData || typeof cacheData.by_issn !== "object") return [];
  const raw = String(query ?? "").trim();
  if (!raw) return [];

  const results = [];
  const seenIssn = new Set();

  const qIssn = normalizeIssn(raw);
  if (qIssn && cacheData.by_issn[qIssn]) {
    const rec = cacheData.by_issn[qIssn];
    seenIssn.add(qIssn);
    results.push({
      issn: qIssn,
      title: rec.t || "",
      scopus_status: String(rec.st || "").trim(),
      quartile: String(rec.q || "").trim(),
      sinta_rank: String(rec.s || "").trim(),
      discontinued: String(rec.st || "").trim().toLowerCase() === "discontinued",
      score: 1.0,
      match_type: "issn",
    });
  }

  const nq = normalizeJournalTitle(raw);
  if (nq.length < 2) return results.slice(0, limit);

  const qWords = nq.split(" ").filter((w) => w.length >= 2);
  const index = getSearchIndex(cacheData);
  const scored = [];

  for (let i = 0; i < index.length; i += 1) {
    const item = index[i];
    if (seenIssn.has(item.issn)) continue;
    const nt = item.normTitle;
    let score = 0;
    let matchType = "";

    if (nt === nq) {
      score = 1.0;
      matchType = "exact";
    } else if (nt.startsWith(nq)) {
      score = 0.93 - Math.min(0.10, (nt.length - nq.length) * 0.0015);
      matchType = "prefix";
    } else if (nt.includes(nq)) {
      score = 0.78 + 0.12 * (nq.length / Math.max(1, nt.length));
      matchType = "substring";
    } else if (qWords.length >= 2) {
      let hits = 0;
      for (let wi = 0; wi < qWords.length; wi += 1) {
        const qw = qWords[wi];
        if (item.words.some((tw) => isOneEditOrPrefix(qw, tw))) {
          hits += 1;
        }
      }
      const ratio = hits / qWords.length;
      if (ratio >= 0.65) {
        const unionCount = Math.max(hits, qWords.length + item.words.length - hits);
        const jaccard = unionCount > 0 ? hits / unionCount : 0;
        score = 0.45 + 0.30 * ratio + 0.15 * jaccard;
        matchType = "fuzzy";
      }
    }

    if (score >= 0.45) {
      scored.push({
        issn: item.issn,
        title: item.rec.t || item.normTitle,
        scopus_status: String(item.rec.st || "").trim(),
        quartile: String(item.rec.q || "").trim(),
        sinta_rank: String(item.rec.s || "").trim(),
        discontinued: String(item.rec.st || "").trim().toLowerCase() === "discontinued",
        score: Number(score.toFixed(4)),
        match_type: matchType,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.title.length - b.title.length || a.title.localeCompare(b.title));
  for (const s of scored) {
    if (!seenIssn.has(s.issn)) {
      seenIssn.add(s.issn);
      results.push(s);
      if (results.length >= limit) break;
    }
  }
  return results.slice(0, limit);
}

export function checkJournalQuality({ issn = "", title = "" } = {}, cacheData = memoryCache) {
  const normIssn = normalizeIssn(issn);
  const normTitle = normalizeJournalTitle(title);

  if (!cacheData || typeof cacheData.by_issn !== "object") {
    return {
      matched: false,
      checked: false,
      needs_disambiguation: false,
      issn: normIssn,
      title: String(title || "").trim(),
      scopus_status: "",
      quartile: "",
      sinta_rank: "",
      doaj: false,
      diamond_oa: false,
      discontinued: false,
      blocked: false,
      scopus_source_id: "",
      url: "",
      badges: [],
      candidates: [],
      message: "Data referensi jurnal LYRA belum dimuat.",
    };
  }

  if (normIssn && cacheData.by_issn[normIssn]) {
    return buildRecordSummary(normIssn, cacheData.by_issn[normIssn], "issn");
  }

  if (normTitle && cacheData.by_title) {
    const mappedIssn = cacheData.by_title[normTitle];
    if (mappedIssn && cacheData.by_issn[mappedIssn]) {
      return buildRecordSummary(mappedIssn, cacheData.by_issn[mappedIssn], "title");
    }
  }

  const candidates = normTitle ? searchJournalCandidates(title, cacheData, 8) : [];
  if (candidates.length > 0) {
    const top = candidates[0];
    const second = candidates[1];
    const clearWinner =
      candidates.length === 1 ||
      (top.score >= 0.88 && (!second || top.score - second.score >= 0.08));
    if (clearWinner && cacheData.by_issn[top.issn]) {
      return buildRecordSummary(top.issn, cacheData.by_issn[top.issn], "fuzzy", { candidates });
    }
    return {
      matched: false,
      checked: true,
      needs_disambiguation: true,
      match_method: "candidates",
      issn: normIssn,
      title: String(title || "").trim(),
      scopus_status: "Pilih Kandidat Jurnal LYRA",
      quartile: "",
      sinta_rank: "",
      doaj: false,
      diamond_oa: false,
      discontinued: false,
      blocked: false,
      scopus_source_id: "",
      url: "",
      badges: [{ label: `${candidates.length} Kandidat Ditemukan di LYRA`, cls: "badge-gold" }],
      candidates,
      message: "Ditemukan beberapa kandidat jurnal yang mirip di LYRA. Pilih salah satu dari daftar saran di bawah untuk auto-fill ISSN & Target Luaran Wajib.",
    };
  }

  return {
    matched: false,
    checked: true,
    needs_disambiguation: false,
    match_method: "",
    issn: normIssn,
    title: String(title || "").trim(),
    scopus_status: "Belum Terindeks / Tidak Ditemukan di LYRA",
    quartile: "",
    sinta_rank: "",
    doaj: false,
    diamond_oa: false,
    discontinued: false,
    blocked: false,
    scopus_source_id: "",
    url: "",
    badges: [{ label: "Tidak ditemukan di LYRA (77.838 jurnal)", cls: "badge-slate" }],
    candidates: [],
    message: "Jurnal belum ditemukan di indeks LYRA. Periksa kembali ejaan nama jurnal atau ISSN.",
  };
}

export function checkJournalInLyra(queryOrOpts = {}, cacheData = memoryCache) {
  if (typeof queryOrOpts === "string") {
    return checkJournalQuality({ title: queryOrOpts, issn: queryOrOpts }, cacheData);
  }
  const opts = queryOrOpts && typeof queryOrOpts === "object" ? queryOrOpts : {};
  return checkJournalQuality(
    { issn: opts.issn || "", title: opts.title || opts.venue || "" },
    cacheData
  );
}

export function renderLyraGateResultHtml(result) {
  if (!result || !result.checked) {
    return `<div class="alert alert-info">Ketik <b>Nama Jurnal Target</b> (ISSN boleh kosong) lalu klik <b>Cek Mutu di LYRA</b> untuk mengisi otomatis ISSN &amp; Target Luaran Wajib.</div>`;
  }
  const boxCls = result.discontinued
    ? "alert-danger"
    : result.matched
      ? "alert-success"
      : "alert-warn";
  const badgesHtml = (result.badges || [])
    .map((b) => `<span class="badge ${esc(b.cls)}">${esc(b.label)}</span>`)
    .join(" ");
  const linkHtml = result.url
    ? `<div style="margin-top:6px;"><a href="${esc(result.url)}" target="_blank" rel="noopener noreferrer">Lihat profil resmi jurnal &rarr;</a></div>`
    : "";

  return `
    <div class="alert ${boxCls}" data-lyra-status="${esc(result.scopus_status)}" ${result.discontinued ? 'data-lyra-blocked="DISCONTINUED_BLOCK"' : ""}>
      <div style="font-weight:700;margin-bottom:6px;">${esc(result.title || "Target Jurnal")}</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;">${badgesHtml}</div>
      <div>${esc(result.message)}</div>
      ${linkHtml}
    </div>
  `;
}