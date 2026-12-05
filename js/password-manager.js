/**
 * MIRA Web Self-Service Password Manager (#/akun-password).
 * Zero plaintext passwords stored or exported: computes PBKDF2-SHA256 (100,000 iterations)
 * in-browser via Web Crypto API, persists local hash override, and syncs via Local Control Server
 * or exports a signed structural hash request JSON for manage_ecosystem_passwords.py.
 */

import {
  DEFAULT_ITERATIONS,
  clearLocalPasswordOverride,
  deriveUserHash,
  deriveVerifierHash,
  findDirectoryMatch,
  getLocalPasswordOverride,
  normalizeAuthIdentifier,
  randomHexBytes,
  saveLocalPasswordOverride,
  sha256Hex,
  verifyAgainstDirectory,
} from "./auth-adapter.js";
import { escHtml, svgIcon } from "./proposal-wizard.js";

export const PASSWORD_CHANGE_KIND = "mira_password_change_request";
export const PASSWORD_CHANGE_SCHEMA = "1.0";

export function validateNewPasswordInput(newPassword, confirmPassword, oldPassword = "") {
  const np = String(newPassword ?? "");
  const cp = String(confirmPassword ?? "");
  const op = String(oldPassword ?? "");

  if (np.length < 8) {
    return "Kata sandi baru minimal 8 karakter.";
  }
  for (let i = 0; i < np.length; i += 1) {
    const code = np.charCodeAt(i);
    if (code < 32 || code === 127) {
      return "Kata sandi baru tidak boleh mengandung karakter kontrol.";
    }
  }
  if (np !== cp) {
    return "Konfirmasi kata sandi baru tidak cocok.";
  }
  if (op && np === op) {
    return "Kata sandi baru harus berbeda dari kata sandi lama.";
  }
  return null;
}

export async function computeRequestIntegritySha256(req) {
  const altParts = (req.alt_credentials_updated || [])
    .map((it) => `${it.user_hash || ""}:${it.new_user_salt || ""}:${it.new_verifier_hash || ""}`)
    .sort();
  const canonical = [
    String(req.kind || ""),
    String(req.schema_version || ""),
    String(req.directory_salt || ""),
    String(req.iterations || ""),
    String(req.user_hash || ""),
    String(req.matched_user_hash || req.user_hash || ""),
    String(req.new_user_salt || ""),
    String(req.new_verifier_hash || ""),
    altParts.join(","),
    String(req.created_at || ""),
  ].join("|");
  return sha256Hex(canonical);
}

export async function createPasswordChangeBundle({
  directoryPayload,
  identifier,
  oldPassword,
  newPassword,
  confirmPassword,
  expectedEntryUserHash = null,
  overrideMap = null,
}) {
  const cleanId = normalizeAuthIdentifier(identifier);
  if (!cleanId) {
    throw new Error("NIDN / NUPTK konfirmasi wajib diisi.");
  }
  const pwdErr = validateNewPasswordInput(newPassword, confirmPassword, oldPassword);
  if (pwdErr) {
    throw new Error(pwdErr);
  }

  const verifyRes = await verifyAgainstDirectory(directoryPayload, cleanId, oldPassword, overrideMap);
  if (!verifyRes.ok) {
    throw new Error("NIDN/NUPTK atau kata sandi lama tidak sesuai.");
  }
  if (expectedEntryUserHash && verifyRes.profile.user_hash !== expectedEntryUserHash) {
    throw new Error("NIDN/NUPTK tidak cocok dengan akun dosen yang sedang login.");
  }

  const matched = await findDirectoryMatch(directoryPayload, cleanId);
  if (!matched) {
    throw new Error("Entri kredensial tidak ditemukan pada direktori autentikasi.");
  }

  const iterations = Number(matched.iterations || DEFAULT_ITERATIONS);
  const dirSalt = String(matched.salt);
  const newUserSalt = randomHexBytes(16);
  const newVerifierHash = await deriveVerifierHash(cleanId, newPassword, dirSalt, newUserSalt, iterations);

  const credentialsMap = {
    [String(matched.matched_user_hash).toLowerCase()]: {
      user_salt: newUserSalt,
      verifier_hash: newVerifierHash,
    },
  };
  const altUpdated = [];

  const extraIds = [];
  if (/^\d{10}$/.test(cleanId) && cleanId.startsWith("0")) {
    extraIds.push(cleanId.slice(1));
  } else if (/^\d{9}$/.test(cleanId)) {
    extraIds.push(`0${cleanId}`);
  }

  const entryHashes = new Set([String(matched.entry.user_hash || "").toLowerCase()]);
  for (const a of matched.entry.alt_credentials || []) {
    if (a?.user_hash) entryHashes.add(String(a.user_hash).toLowerCase());
  }

  for (const exId of extraIds) {
    const exHash = (await deriveUserHash(exId, dirSalt, iterations)).toLowerCase();
    if (entryHashes.has(exHash) && exHash !== String(matched.matched_user_hash).toLowerCase()) {
      const exSalt = randomHexBytes(16);
      const exVerifier = await deriveVerifierHash(exId, newPassword, dirSalt, exSalt, iterations);
      credentialsMap[exHash] = { user_salt: exSalt, verifier_hash: exVerifier };
      altUpdated.push({
        user_hash: exHash,
        new_user_salt: exSalt,
        new_verifier_hash: exVerifier,
      });
    }
  }

  const createdAt = new Date().toISOString();
  const requestPayload = {
    kind: PASSWORD_CHANGE_KIND,
    schema_version: PASSWORD_CHANGE_SCHEMA,
    algorithm: "PBKDF2-SHA256",
    iterations,
    directory_salt: dirSalt,
    user_hash: String(matched.entry.user_hash).toLowerCase(),
    matched_user_hash: String(matched.matched_user_hash).toLowerCase(),
    new_user_salt: newUserSalt,
    new_verifier_hash: newVerifierHash,
    alt_credentials_updated: altUpdated,
    created_at: createdAt,
  };
  requestPayload.integrity_sha256 = await computeRequestIntegritySha256(requestPayload);

  const overrideRecord = {
    entry_user_hash: requestPayload.user_hash,
    directory_salt: dirSalt,
    iterations,
    credentials: credentialsMap,
    updated_at: createdAt,
    synced_to_server: false,
  };

  return { requestPayload, overrideRecord };
}

export async function tryLocalServerSync(requestPayload) {
  try {
    const resp = await fetch("/api/local/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(requestPayload),
    });
    if (!resp.ok) {
      let msg = `HTTP ${resp.status}`;
      try {
        const j = await resp.json();
        if (j?.error) msg = j.error;
      } catch {
        // ignore parse error
      }
      return { synced: false, serverAvailable: resp.status !== 404, error: msg };
    }
    const data = await resp.json();
    return { synced: Boolean(data?.ok), serverAvailable: true, result: data };
  } catch {
    return { synced: false, serverAvailable: false, error: "Server lokal tidak aktif (mode statis GitHub Pages)." };
  }
}

export function renderPasswordManagerPage(container, ctx) {
  const { authAdapter, lecturer, state, onToast, downloadJson, openConfirmModal } = ctx;
  const session = authAdapter.getSession();
  const userHash = session?.user_hash || lecturer?.profile?.user_hash || "";
  const activeOverride = getLocalPasswordOverride(userHash);
  const lastRequest = state.lastPasswordRequest || null;

  container.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${svgIcon("key")} Ubah Kata Sandi Mandiri</h2>
            <p class="card-subtitle">Hash PBKDF2-SHA256 (100.000 iterasi) dihitung langsung di browser Anda &mdash; <b>0 kata sandi mentah disimpan</b>.</p>
          </div>
        </div>

        <form id="mira-pwd-form">
          <div class="form-group">
            <label class="form-label" for="pwd-identifier">Konfirmasi NIDN / NUPTK Anda *</label>
            <input type="text" class="form-control" id="pwd-identifier" autocomplete="username" placeholder="Masukkan NIDN (10 digit) atau NUPTK (16 digit)" required />
          </div>
          <div class="form-group">
            <label class="form-label" for="pwd-old">Kata Sandi Lama *</label>
            <div class="input-password-wrap">
              <input type="password" class="form-control" id="pwd-old" autocomplete="current-password" required />
              <button type="button" class="toggle-pwd-btn" data-toggle-pwd="pwd-old" aria-label="Tampilkan atau sembunyikan kata sandi lama">Lihat</button>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label" for="pwd-new">Kata Sandi Baru (min. 8 karakter) *</label>
            <div class="input-password-wrap">
              <input type="password" class="form-control" id="pwd-new" autocomplete="new-password" minlength="8" required />
              <button type="button" class="toggle-pwd-btn" data-toggle-pwd="pwd-new" aria-label="Tampilkan atau sembunyikan kata sandi baru">Lihat</button>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label" for="pwd-confirm">Konfirmasi Kata Sandi Baru *</label>
            <div class="input-password-wrap">
              <input type="password" class="form-control" id="pwd-confirm" autocomplete="new-password" minlength="8" required />
              <button type="button" class="toggle-pwd-btn" data-toggle-pwd="pwd-confirm" aria-label="Tampilkan atau sembunyikan konfirmasi kata sandi baru">Lihat</button>
            </div>
          </div>
          <button type="submit" class="btn btn-primary btn-block" id="btn-submit-pwd">${svgIcon("lock")} Hitung Hash &amp; Perbarui Kata Sandi</button>
        </form>
      </div>

      <div class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">${svgIcon("refresh")} Status Sinkronisasi Ekosistem (LYRA + VEGA + MIRA)</h2>
            <p class="card-subtitle">Kelola penggantian sandi browser lokal &amp; ekspor token hash untuk Admin LP2M.</p>
          </div>
        </div>

        <div class="alert ${activeOverride ? (activeOverride.synced_to_server ? "alert-success" : "alert-warn") : "alert-info"}" role="status">
          <strong>Status Akun Saat Ini:</strong><br/>
          ${
            activeOverride
              ? activeOverride.synced_to_server
                ? "Kata sandi baru sudah tersinkron ke server lokal (MIRA + LYRA + VEGA)."
                : "Penggantian kata sandi baru aktif di browser ini, namun belum disinkronkan ke berkas server GitHub Pages (LYRA + VEGA + MIRA)."
              : "Menggunakan kata sandi terverifikasi dari server direktori ekosistem ASTRA."
          }
        </div>

        ${
          lastRequest
            ? `<div class="alert alert-info">
                <strong>Token Hash Perubahan Kata Sandi Siap:</strong>
                <div style="font-size:12px;margin-top:4px;">Dibuat: ${escHtml(lastRequest.created_at)} &bull; 0 kata sandi mentah.</div>
                <div style="margin-top:10px;">
                  <button type="button" class="btn btn-gold btn-sm" id="btn-download-pwd-token">${svgIcon("download")} Unduh Token Hash Ubah Kata Sandi (.json)</button>
                </div>
              </div>`
            : `<p style="font-size:12.5px;color:var(--text-secondary);">Jika Anda mengakses MIRA melalui GitHub Pages (statis), setelah mengubah kata sandi pada formulir di samping, unduh berkas token hash <code>.json</code> lalu kirimkan ke Admin LP2M agar disinkronkan ke LYRA, VEGA, dan MIRA.</p>`
        }

        <div style="border-top:1px solid var(--border-subtle);padding-top:14px;margin-top:14px;">
          <button type="button" class="btn btn-outline btn-sm" id="btn-clear-pwd-override" ${activeOverride ? "" : "disabled"}>
            ${svgIcon("refresh")} Kembali ke Sandi Bawaan Server (Hapus Penggantian Lokal)
          </button>
          <div class="alert alert-info" style="margin-top:12px;margin-bottom:0;">
            <b>Lupa kata sandi?</b> Hubungi <b>Admin LP2M ITB Asia Malang</b> untuk melakukan Reset Bawaan lintas ekosistem melalui skrip <code>manage_ecosystem_passwords.py --reset-default</code>.
          </div>
        </div>
      </div>
    </div>
  `;

  const rerender = () => renderPasswordManagerPage(container, ctx);

  container.querySelectorAll("[data-toggle-pwd]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = container.querySelector(`#${btn.getAttribute("data-toggle-pwd")}`);
      if (!target) return;
      target.type = target.type === "password" ? "text" : "password";
      btn.textContent = target.type === "password" ? "Lihat" : "Tutup";
    });
  });

  container.querySelector("#mira-pwd-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = container.querySelector("#btn-submit-pwd");
    const identifier = container.querySelector("#pwd-identifier")?.value || "";
    const oldPassword = container.querySelector("#pwd-old")?.value || "";
    const newPassword = container.querySelector("#pwd-new")?.value || "";
    const confirmPassword = container.querySelector("#pwd-confirm")?.value || "";

    if (btn) {
      btn.disabled = true;
      btn.textContent = "Menghitung PBKDF2-SHA256...";
    }
    try {
      const directory = await authAdapter.loadDirectory(true);
      const { requestPayload, overrideRecord } = await createPasswordChangeBundle({
        directoryPayload: directory,
        identifier,
        oldPassword,
        newPassword,
        confirmPassword,
        expectedEntryUserHash: userHash,
      });

      const syncRes = await tryLocalServerSync(requestPayload);
      overrideRecord.synced_to_server = Boolean(syncRes.synced);
      saveLocalPasswordOverride(overrideRecord);
      state.lastPasswordRequest = requestPayload;

      if (syncRes.synced) {
        authAdapter.invalidateDirectoryCache();
        onToast("Kata sandi berhasil diperbarui & tersinkron ke MIRA + LYRA + VEGA!");
      } else {
        onToast("Kata sandi baru tersimpan di browser. Unduh token hash .json untuk sinkron ke Admin LP2M.");
      }
      rerender();
    } catch (err) {
      onToast(err.message, true);
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = `${svgIcon("lock")} Hitung Hash &amp; Perbarui Kata Sandi`;
      }
    }
  });

  container.querySelector("#btn-download-pwd-token")?.addEventListener("click", () => {
    if (!state.lastPasswordRequest) return;
    downloadJson(`mira_password_change_${lecturer.profile.key}.json`, state.lastPasswordRequest);
    onToast("Token hash ubah kata sandi (.json) berhasil diunduh.");
  });

  container.querySelector("#btn-clear-pwd-override")?.addEventListener("click", (e) => {
    const doClear = () => {
      clearLocalPasswordOverride(userHash);
      state.lastPasswordRequest = null;
      onToast("Penggantian sandi lokal dihapus; akun kembali memakai sandi server.");
      rerender();
    };
    if (typeof openConfirmModal === "function") {
      openConfirmModal({
        title: "Konfirmasi Hapus Penggantian Sandi Lokal",
        message: "Apakah Anda yakin ingin menghapus sandi lokal di browser ini dan kembali menggunakan kata sandi bawaan dari server?",
        confirmLabel: "Ya, Hapus Penggantian Lokal",
        confirmVariant: "danger",
        triggerEl: e.currentTarget,
        onConfirm: doClear,
      });
    } else {
      doClear();
    }
  });
}