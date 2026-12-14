const DB_NAME = "nsn_farms_erp_vault";
const STORE_NAME = "encrypted_store";
const VAULT_KEY = "erp_payload_v1";
const PBKDF2_ITERATIONS = 250_000;

export interface EncryptedEnvelope {
  version: 1;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  saltB64: string;
  ivB64: string;
  cipherB64: string;
  updatedAt: string;
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt.buffer as ArrayBuffer,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptPayload(
  plaintext: string,
  passphrase: string,
  iterations = PBKDF2_ITERATIONS
): Promise<EncryptedEnvelope> {
  if (passphrase.length < 8) {
    throw new Error("Passphrase must be at least 8 characters.");
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, iterations);
  const enc = new TextEncoder();
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    key,
    enc.encode(plaintext)
  );
  return {
    version: 1,
    kdf: "PBKDF2-SHA256",
    iterations,
    saltB64: bytesToB64(salt),
    ivB64: bytesToB64(iv),
    cipherB64: bytesToB64(new Uint8Array(cipherBuffer)),
    updatedAt: new Date().toISOString(),
  };
}

export async function decryptPayload(
  envelope: EncryptedEnvelope,
  passphrase: string
): Promise<string> {
  const salt = b64ToBytes(envelope.saltB64);
  const iv = b64ToBytes(envelope.ivB64);
  const cipherBytes = b64ToBytes(envelope.cipherB64);
  const key = await deriveAesKey(passphrase, salt, envelope.iterations || PBKDF2_ITERATIONS);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
    key,
    cipherBytes.buffer as ArrayBuffer
  );
  return new TextDecoder().decode(plainBuffer);
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function hasEncryptedVault(): Promise<boolean> {
  const env = await loadEncryptedVault();
  return env !== null;
}

export async function loadEncryptedVault(): Promise<EncryptedEnvelope | null> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(VAULT_KEY);
    req.onsuccess = () => resolve((req.result as EncryptedEnvelope) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveEncryptedVault(envelope: EncryptedEnvelope): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(envelope, VAULT_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function wipeEncryptedVault(): Promise<void> {
  const db = await openVaultDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(VAULT_KEY);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}
