import { z } from 'zod';
import { supabase } from '../config/supabase';
import { decryptSecret, encryptSecret } from './envelopeEncryption';

const SshTargetSchema = z.object({
  host: z.string().trim().min(1).max(255),
  port: z.number().int().min(1).max(65535).default(22),
  username: z.string().trim().min(1).max(128),
  privateKey: z.string().min(1).max(32_768)
});

export type DecryptedSshTarget = {
  host: string;
  port: number;
  username: string;
  privateKey: string;
};

export const upsertEncryptedSshCredentials = async (
  projectId: string,
  target: z.input<typeof SshTargetSchema>
) => {
  const parsed = SshTargetSchema.parse(target);
  const envelope = encryptSecret(parsed.privateKey);

  const { error } = await supabase.from('project_ssh_credentials').upsert(
    {
      project_id: projectId,
      host: parsed.host,
      port: parsed.port,
      username: parsed.username,
      kek_key_id: envelope.kekKeyId,
      algorithm: envelope.algorithm,
      encrypted_dek: envelope.encryptedDek,
      dek_nonce: envelope.dekNonce,
      ciphertext: envelope.ciphertext,
      ciphertext_nonce: envelope.ciphertextNonce,
      updated_at: new Date().toISOString()
    },
    { onConflict: 'project_id' }
  );

  if (error) {
    throw new Error(`Failed to store encrypted SSH credentials: ${error.message}`);
  }
};

export const loadDecryptedSshTargetForUser = async (
  userId: string,
  projectId: string
): Promise<DecryptedSshTarget> => {
  const { data: project, error: projectError } = await supabase
    .from('projects')
    .select('id')
    .eq('id', projectId)
    .eq('user_id', userId)
    .maybeSingle();

  if (projectError) {
    throw new Error(`Failed to authorize project: ${projectError.message}`);
  }

  if (!project) {
    throw Object.assign(new Error('Project not found'), { status: 404 });
  }

  const { data: credentials, error: credentialsError } = await supabase
    .from('project_ssh_credentials')
    .select(
      'host, port, username, kek_key_id, algorithm, encrypted_dek, dek_nonce, ciphertext, ciphertext_nonce'
    )
    .eq('project_id', projectId)
    .maybeSingle();

  if (credentialsError) {
    throw new Error(`Failed to load SSH credentials: ${credentialsError.message}`);
  }

  if (!credentials) {
    throw Object.assign(new Error('SSH credentials are not configured for this project'), {
      status: 404
    });
  }

  const privateKey = decryptSecret({
    kekKeyId: credentials.kek_key_id,
    algorithm: credentials.algorithm as 'aes-256-gcm',
    encryptedDek: credentials.encrypted_dek,
    dekNonce: credentials.dek_nonce,
    ciphertext: credentials.ciphertext,
    ciphertextNonce: credentials.ciphertext_nonce
  });

  return {
    host: credentials.host,
    port: credentials.port,
    username: credentials.username,
    privateKey
  };
};
