/**
 * AstraAuthAdapter — SSO-Ready Authentication Adapter for MIRA Web Portal.
 *
 * Byte-for-byte PBKDF2-SHA256 parity (100,000 iterations) with LYRA & VEGA auth_directory.json (schema 1.1 & 1.0).
 * Supports local browser password override (stored in localStorage as PBKDF2 hashes only, 0 plaintext).
 * SECURITY: Never embeds password hints, raw passwords, NIDN, or NUPTK values in code.
 */

export const DEFAULT_ITERATIONS = 100_000;
export const MIRA_SESSION_STORAGE_KEY = "mira_astra_session_v1";
export const PASSWORD_OVERRIDE_STORAGE_KEY = "mira_local_pwd_override_v1";

const textEncoder = new TextEncoder();

function getSubtleCrypto() {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API (crypto.subtle) tidak tersedia pada konteks browser ini.");
  }
  return subtle;
}

export function randomHexBytes(numBytes = 16) {
  const arr = new Uint8Array(numBytes);
  globalThis.crypto.getRandomValues(arr);
  return bytesToHex(arr.buffer);
}

export function bytesToHex(buffer) {
  const bytes = new Uint8Array(buffer);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export function constantTimeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function pbkdf2Sha256Hex(secretMaterial, saltMaterial, iterations = DEFAULT_ITERATIONS) {
  const subtle = getSubtleCrypto();
  const keyMaterial = await subtle.importKey(
    "raw",
    textEncoder.encode(secretMaterial),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const derivedBits = await subtle.deriveBits(
    {
      name: "PBKDF2",
      salt: textEncoder.encode(saltMaterial),
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return bytesToHex(derivedBits);
}

export async function sha256Hex(inputText) {
  const subtle = getSubtleCrypto();
  const digest = await subtle.digest("SHA-256", textEncoder.encode(String(inputText ?? "")));
  return bytesToHex(digest);
}

export function normalizeAuthIdentifier(username) {
  return String(username ?? "").trim().replace(/[\s-]+/g, "");
}

export async function deriveUserHash(identifier, directorySalt, iterations = DEFAULT_ITERATIONS) {
  return pbkdf2Sha256Hex(normalizeAuthIdentifier(identifier), String(directorySalt), iterations);
}

export async function deriveVerifierHash(
  identifier,
  password,
  directorySalt,
  userSalt,
  iterations = DEFAULT_ITERATIONS
) {
  const cleanId = normalizeAuthIdentifier(identifier);
  return pbkdf2Sha256Hex(`${cleanId}:${password}`, `${directorySalt}:${userSalt}`, iterations);
}

export function readPasswordOverrides(storage = globalThis.localStorage) {
  if (!storage) return {};
  try {
    const raw = storage.getItem(PASSWORD_OVERRIDE_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function getLocalPasswordOverride(entryUserHash, storage = globalThis.localStorage) {
  if (!entryUserHash) return null;
  const all = readPasswordOverrides(storage);
  const item = all[String(entryUserHash).toLowerCase()];
  return item && typeof item === "object" ? item : null;
}

export function saveLocalPasswordOverride(overrideRecord, storage = globalThis.localStorage) {
  if (!storage || !overrideRecord?.entry_user_hash) return false;
  const all = readPasswordOverrides(storage);
  all[String(overrideRecord.entry_user_hash).toLowerCase()] = overrideRecord;
  try {
    storage.setItem(PASSWORD_OVERRIDE_STORAGE_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export function clearLocalPasswordOverride(entryUserHash, storage = globalThis.localStorage) {
  if (!storage || !entryUserHash) return false;
  const all = readPasswordOverrides(storage);
  const key = String(entryUserHash).toLowerCase();
  if (!(key in all)) return false;
  delete all[key];
  try {
    storage.setItem(PASSWORD_OVERRIDE_STORAGE_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}

export async function findDirectoryMatch(directoryPayload, usernameInput) {
  const identifier = normalizeAuthIdentifier(usernameInput);
  if (!identifier) return null;
  if (!directoryPayload || !Array.isArray(directoryPayload.entries) || !directoryPayload.salt) {
    return null;
  }
  const rootSalt = String(directoryPayload.salt);
  const rootIterations = Number(directoryPayload.iterations) || DEFAULT_ITERATIONS;
  const userHashCache = new Map();

  async function getUserHash(salt, iterations) {
    const ck = `${iterations}:${salt}`;
    if (!userHashCache.has(ck)) {
      userHashCache.set(ck, await deriveUserHash(identifier, salt, iterations));
    }
    return userHashCache.get(ck);
  }

  for (const item of directoryPayload.entries) {
    if (!item || typeof item !== "object") continue;
    const itemSalt = String(item.directory_salt || rootSalt);
    const itemIterations = Number(item.iterations || rootIterations) || DEFAULT_ITERATIONS;
    const targetHash = await getUserHash(itemSalt, itemIterations);

    if (typeof item.user_hash === "string" && constantTimeEqualHex(item.user_hash, targetHash)) {
      return { entry: item, cred: item, matched_user_hash: item.user_hash, salt: itemSalt, iterations: itemIterations };
    }
    if (Array.isArray(item.alt_credentials)) {
      const altMatch = item.alt_credentials.find(
        (alt) => alt && typeof alt.user_hash === "string" && constantTimeEqualHex(alt.user_hash, targetHash)
      );
      if (altMatch) {
        return {
          entry: item,
          cred: altMatch,
          matched_user_hash: altMatch.user_hash,
          salt: itemSalt,
          iterations: itemIterations,
        };
      }
    }
  }
  return null;
}

export async function verifyAgainstDirectory(directoryPayload, usernameInput, password, overrideMap = null) {
  const identifier = normalizeAuthIdentifier(usernameInput);
  const pwd = String(password ?? "");
  if (!identifier || !pwd) {
    return { ok: false, error: "NIDN / NUPTK / Username admin_lp2m dan kata sandi wajib diisi." };
  }
  if (!directoryPayload || !Array.isArray(directoryPayload.entries) || !directoryPayload.salt) {
    return { ok: false, error: "Format direktori autentikasi tidak valid." };
  }

  const matched = await findDirectoryMatch(directoryPayload, identifier);
  if (!matched || !matched.cred.user_salt || !matched.cred.verifier_hash) {
    return { ok: false, error: "NIDN / NUPTK / Username admin_lp2m atau kata sandi tidak sesuai." };
  }

  const entryKey = String(matched.entry.user_hash || "").toLowerCase();
  const overrides = overrideMap || readPasswordOverrides();
  const ov = overrides?.[entryKey];

  let effectiveSalt = matched.cred.user_salt;
  let effectiveVerifier = matched.cred.verifier_hash;
  let usingLocalOverride = false;

  if (
    matched.entry.role !== "admin_lp2m" &&
    ov &&
    String(ov.directory_salt || "") === matched.salt &&
    ov.credentials &&
    typeof ov.credentials === "object"
  ) {
    const ovCred = ov.credentials[String(matched.matched_user_hash).toLowerCase()];
    if (ovCred?.user_salt && ovCred?.verifier_hash) {
      effectiveSalt = ovCred.user_salt;
      effectiveVerifier = ovCred.verifier_hash;
      usingLocalOverride = true;
    }
  }

  const candidateVerifier = await deriveVerifierHash(
    identifier,
    pwd,
    matched.salt,
    effectiveSalt,
    matched.iterations
  );
  if (!constantTimeEqualHex(candidateVerifier, effectiveVerifier)) {
    return { ok: false, error: "NIDN / NUPTK / Username admin_lp2m atau kata sandi tidak sesuai." };
  }

  const { entry } = matched;
  return {
    ok: true,
    using_local_override: usingLocalOverride,
    profile: {
      user_hash: entry.user_hash,
      matched_user_hash: matched.matched_user_hash,
      name: entry.name || "Dosen ITB Asia",
      prodi: entry.prodi || "",
      fakultas: entry.fakultas || "",
      role: entry.role || "lecturer",
    },
  };
}

export class AstraAuthAdapter {
  constructor({
    mode = "local_hash",
    directoryUrl = "data/auth_directory.json",
    ssoEndpoint = null,
    storageKey = MIRA_SESSION_STORAGE_KEY,
  } = {}) {
    this.mode = mode;
    this.directoryUrl = directoryUrl;
    this.ssoEndpoint = ssoEndpoint;
    this.storageKey = storageKey;
    this._directoryCache = null;
    this._memorySession = null;
  }

  _readStorage() {
    if (!globalThis.sessionStorage) {
      return this._memorySession;
    }
    try {
      const raw = globalThis.sessionStorage.getItem(this.storageKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return this._memorySession;
    }
  }

  _writeStorage(session) {
    this._memorySession = session;
    try {
      if (session) {
        globalThis.sessionStorage?.setItem(this.storageKey, JSON.stringify(session));
      } else {
        globalThis.sessionStorage?.removeItem(this.storageKey);
      }
    } catch {
      // Fallback to in-memory session when storage is restricted
    }
  }

  getSession() {
    return this._readStorage();
  }

  isAuthenticated() {
    const sess = this.getSession();
    return Boolean(sess && (sess.role === "lecturer" || sess.role === "admin_lp2m") && sess.name && sess.user_hash);
  }

  isAdmin() {
    const sess = this.getSession();
    return Boolean(this.isAuthenticated() && sess?.role === "admin_lp2m");
  }

  invalidateDirectoryCache() {
    this._directoryCache = null;
  }

  async loadDirectory(forceReload = false) {
    if (this._directoryCache && !forceReload) {
      return this._directoryCache;
    }
    const resp = await fetch(this.directoryUrl, { cache: "no-store" });
    if (!resp.ok) {
      throw new Error(`Gagal memuat direktori autentikasi (HTTP ${resp.status}).`);
    }
    this._directoryCache = await resp.json();
    return this._directoryCache;
  }

  async login(usernameNuptk, password, overrideMap = null) {
    if (this.mode === "astra_sso") {
      if (!this.ssoEndpoint) {
        return { ok: false, error: "Endpoint SSO ASTRA belum dikonfigurasi." };
      }
      const resp = await fetch(this.ssoEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "include",
        body: JSON.stringify({ username: normalizeAuthIdentifier(usernameNuptk), password }),
      });
      if (!resp.ok) {
        return { ok: false, error: `Autentikasi SSO ASTRA gagal (HTTP ${resp.status}).` };
      }
      const data = await resp.json();
      const session = {
        user_hash: data.user_hash || "",
        matched_user_hash: data.user_hash || "",
        name: data.name || "Dosen ITB Asia",
        prodi: data.prodi || "",
        fakultas: data.fakultas || "",
        role: data.role || "lecturer",
        mode: "astra_sso",
        using_local_override: false,
        authenticatedAt: new Date().toISOString(),
      };
      this._writeStorage(session);
      return { ok: true, profile: session };
    }

    const directory = await this.loadDirectory();
    const res = await verifyAgainstDirectory(directory, usernameNuptk, password, overrideMap);
    if (!res.ok) return res;
    if (res.profile.role !== "lecturer" && res.profile.role !== "admin_lp2m") {
      return { ok: false, error: "Portal MIRA khusus akun Dosen & Admin LP2M ITB Asia Malang." };
    }

    const session = {
      ...res.profile,
      mode: "local_hash",
      using_local_override: res.using_local_override,
      authenticatedAt: new Date().toISOString(),
    };
    this._writeStorage(session);
    return { ok: true, profile: session };
  }

  logout() {
    this._writeStorage(null);
  }
}