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

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_H0 = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

function toUtf8Bytes(input) {
  if (input instanceof Uint8Array) return input;
  return textEncoder.encode(input == null ? "" : String(input));
}

function sha256CompressBlock(state, block, offset, w) {
  for (let i = 0; i < 16; i += 1) {
    const p = offset + i * 4;
    w[i] = ((block[p] << 24) | (block[p + 1] << 16) | (block[p + 2] << 8) | block[p + 3]) >>> 0;
  }
  for (let i = 16; i < 64; i += 1) {
    const x0 = w[i - 15];
    const x1 = w[i - 2];
    const s0 = ((x0 >>> 7) | (x0 << 25)) ^ ((x0 >>> 18) | (x0 << 14)) ^ (x0 >>> 3);
    const s1 = ((x1 >>> 17) | (x1 << 15)) ^ ((x1 >>> 19) | (x1 << 13)) ^ (x1 >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
  }

  let a = state[0];
  let b = state[1];
  let c = state[2];
  let d = state[3];
  let e = state[4];
  let f = state[5];
  let g = state[6];
  let h = state[7];

  for (let i = 0; i < 64; i += 1) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const temp2 = (S0 + maj) >>> 0;

    h = g;
    g = f;
    f = e;
    e = (d + temp1) >>> 0;
    d = c;
    c = b;
    b = a;
    a = (temp1 + temp2) >>> 0;
  }

  state[0] = (state[0] + a) >>> 0;
  state[1] = (state[1] + b) >>> 0;
  state[2] = (state[2] + c) >>> 0;
  state[3] = (state[3] + d) >>> 0;
  state[4] = (state[4] + e) >>> 0;
  state[5] = (state[5] + f) >>> 0;
  state[6] = (state[6] + g) >>> 0;
  state[7] = (state[7] + h) >>> 0;
}

function writeStateBytes(state, out) {
  for (let i = 0; i < 8; i += 1) {
    const v = state[i];
    const p = i * 4;
    out[p] = (v >>> 24) & 0xff;
    out[p + 1] = (v >>> 16) & 0xff;
    out[p + 2] = (v >>> 8) & 0xff;
    out[p + 3] = v & 0xff;
  }
}

function sha256WithState(initState, msgBytes, prefixByteLen, w) {
  const padLen = Math.ceil((msgBytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(padLen);
  buf.set(msgBytes, 0);
  buf[msgBytes.length] = 0x80;
  const totalBits = (prefixByteLen + msgBytes.length) * 8;
  const hi = Math.floor(totalBits / 0x100000000);
  const lo = totalBits >>> 0;
  buf[padLen - 8] = (hi >>> 24) & 0xff;
  buf[padLen - 7] = (hi >>> 16) & 0xff;
  buf[padLen - 6] = (hi >>> 8) & 0xff;
  buf[padLen - 5] = hi & 0xff;
  buf[padLen - 4] = (lo >>> 24) & 0xff;
  buf[padLen - 3] = (lo >>> 16) & 0xff;
  buf[padLen - 2] = (lo >>> 8) & 0xff;
  buf[padLen - 1] = lo & 0xff;

  const state = new Uint32Array(initState);
  for (let off = 0; off < padLen; off += 64) {
    sha256CompressBlock(state, buf, off, w);
  }
  const out = new Uint8Array(32);
  writeStateBytes(state, out);
  return out;
}

function sha256BytesPureJs(input) {
  const msg = toUtf8Bytes(input);
  const w = new Uint32Array(64);
  return sha256WithState(SHA256_H0, msg, 0, w);
}

export function sha256HexPureJs(inputText) {
  return bytesToHex(sha256BytesPureJs(String(inputText ?? "")).buffer);
}

export function pbkdf2Sha256HexPureJs(secretMaterial, saltMaterial, iterations = DEFAULT_ITERATIONS) {
  const keyRaw = toUtf8Bytes(secretMaterial);
  const saltRaw = toUtf8Bytes(saltMaterial);
  const iters = Math.max(1, Math.floor(Number(iterations) || DEFAULT_ITERATIONS));
  const w = new Uint32Array(64);

  const key = keyRaw.length > 64 ? sha256WithState(SHA256_H0, keyRaw, 0, w) : keyRaw;
  const ipad = new Uint8Array(64);
  const opad = new Uint8Array(64);
  for (let i = 0; i < 64; i += 1) {
    const kb = i < key.length ? key[i] : 0;
    ipad[i] = kb ^ 0x36;
    opad[i] = kb ^ 0x5c;
  }

  const ipadState = new Uint32Array(SHA256_H0);
  sha256CompressBlock(ipadState, ipad, 0, w);
  const opadState = new Uint32Array(SHA256_H0);
  sha256CompressBlock(opadState, opad, 0, w);

  const saltPlusBlock = new Uint8Array(saltRaw.length + 4);
  saltPlusBlock.set(saltRaw, 0);
  saltPlusBlock[saltRaw.length + 3] = 1; // INT_32_BE(1) for 32-byte dkLen

  const inner1 = sha256WithState(ipadState, saltPlusBlock, 64, w);
  let u = sha256WithState(opadState, inner1, 64, w);
  const dk = new Uint8Array(u);

  if (iters > 1) {
    const block96 = new Uint8Array(64);
    block96[32] = 0x80;
    block96[62] = 0x03; // (64 + 32) * 8 = 768 = 0x0300
    const st = new Uint32Array(8);
    for (let j = 2; j <= iters; j += 1) {
      block96.set(u, 0);
      st.set(ipadState);
      sha256CompressBlock(st, block96, 0, w);
      writeStateBytes(st, block96);

      st.set(opadState);
      sha256CompressBlock(st, block96, 0, w);
      writeStateBytes(st, u);

      for (let k = 0; k < 32; k += 1) {
        dk[k] ^= u[k];
      }
    }
  }
  return bytesToHex(dk.buffer);
}

export function randomHexBytes(numBytes = 16) {
  const arr = new Uint8Array(numBytes);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(arr);
    return bytesToHex(arr.buffer);
  }
  let seed = Date.now() ^ (typeof performance !== "undefined" ? Math.floor(performance.now() * 1000) : 0);
  for (let i = 0; i < arr.length; i += 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    arr[i] = ((Math.random() * 256) ^ (seed >>> 16)) & 0xff;
  }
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
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return pbkdf2Sha256HexPureJs(secretMaterial, saltMaterial, iterations);
  }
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
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return sha256HexPureJs(inputText);
  }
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