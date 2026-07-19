import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const NONCE_BYTES = 12;
const DEK_BYTES = 32;

export type EnvelopePayload = {
  kekKeyId: string;
  algorithm: typeof ALGORITHM;
  encryptedDek: string;
  dekNonce: string;
  ciphertext: string;
  ciphertextNonce: string;
};

const requireKek = (): { keyId: string; key: Buffer } => {
  const keyId = process.env.SSH_KEK_KEY_ID || 'local/v1';
  const encoded = process.env.SSH_KEK_BASE64;

  if (!encoded) {
    throw new Error('SSH_KEK_BASE64 must be configured for envelope encryption');
  }

  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32) {
    throw new Error('SSH_KEK_BASE64 must decode to exactly 32 bytes (AES-256)');
  }

  return { keyId, key };
};

const encryptWithKey = (key: Buffer, plaintext: Buffer) => {
  const nonce = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, nonce);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    nonce: nonce.toString('base64'),
    ciphertext: Buffer.concat([encrypted, tag]).toString('base64')
  };
};

const decryptWithKey = (key: Buffer, nonceB64: string, ciphertextB64: string) => {
  const nonce = Buffer.from(nonceB64, 'base64');
  const packed = Buffer.from(ciphertextB64, 'base64');
  const tag = packed.subarray(packed.length - 16);
  const encrypted = packed.subarray(0, packed.length - 16);
  const decipher = createDecipheriv(ALGORITHM, key, nonce);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]);
};

/**
 * Envelope encryption:
 * 1. Generate a unique DEK for this secret.
 * 2. Encrypt the secret with the DEK (AES-256-GCM).
 * 3. Wrap the DEK with the master KEK (from env today; Vault/KMS later).
 */
export const encryptSecret = (plaintext: string): EnvelopePayload => {
  const { keyId, key: kek } = requireKek();
  const dek = randomBytes(DEK_BYTES);

  const dataLayer = encryptWithKey(dek, Buffer.from(plaintext, 'utf8'));
  const wrappedDek = encryptWithKey(kek, dek);

  // Best-effort wipe of the DEK buffer after wrapping.
  dek.fill(0);

  return {
    kekKeyId: keyId,
    algorithm: ALGORITHM,
    encryptedDek: wrappedDek.ciphertext,
    dekNonce: wrappedDek.nonce,
    ciphertext: dataLayer.ciphertext,
    ciphertextNonce: dataLayer.nonce
  };
};

export const decryptSecret = (payload: EnvelopePayload): string => {
  if (payload.algorithm !== ALGORITHM) {
    throw new Error(`Unsupported envelope algorithm: ${payload.algorithm}`);
  }

  const { key: kek } = requireKek();
  const dek = decryptWithKey(kek, payload.dekNonce, payload.encryptedDek);

  try {
    return decryptWithKey(dek, payload.ciphertextNonce, payload.ciphertext).toString('utf8');
  } finally {
    dek.fill(0);
  }
};
