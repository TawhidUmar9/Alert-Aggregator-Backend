import { Client } from 'ssh2';
import type { DecryptedSshTarget } from './sshCredentialService';

const CONNECT_TIMEOUT_MS = 15_000;
const COMMAND_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_BYTES = 64_000;

export const executeRemoteAction = async (
  actionCode: string,
  target: DecryptedSshTarget
): Promise<string> => {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    let settled = false;

    const fail = (error: Error) => {
      if (settled) return;
      settled = true;
      try {
        conn.end();
      } catch {
        // ignore close errors during failure cleanup
      }
      reject(error);
    };

    const succeed = (output: string) => {
      if (settled) return;
      settled = true;
      try {
        conn.end();
      } catch {
        // ignore close errors after success
      }
      resolve(output);
    };

    const connectTimer = setTimeout(() => {
      fail(new Error('SSH connection timed out'));
    }, CONNECT_TIMEOUT_MS);

    conn
      .on('ready', () => {
        clearTimeout(connectTimer);

        // Placeholder until a strict action-code allowlist maps to fixed commands.
        const command = `echo "Executing action: ${actionCode}"`;

        conn.exec(command, (err, stream) => {
          if (err) {
            return fail(err);
          }

          let output = '';
          let outputBytes = 0;

          const commandTimer = setTimeout(() => {
            fail(new Error('SSH command timed out'));
          }, COMMAND_TIMEOUT_MS);

          stream
            .on('close', (code: number | null) => {
              clearTimeout(commandTimer);
              if (code !== 0 && code !== null) {
                return fail(new Error(`Remote command exited with code ${code}`));
              }
              succeed(output);
            })
            .on('data', (data: Buffer) => {
              outputBytes += data.length;
              if (outputBytes > MAX_OUTPUT_BYTES) {
                return fail(new Error('Remote command output exceeded size limit'));
              }
              output += data.toString();
            })
            .stderr.on('data', (data: Buffer) => {
              console.error('SSH STDERR:', data.toString());
            });
        });
      })
      .on('error', err => {
        clearTimeout(connectTimer);
        fail(err);
      })
      .connect({
        host: target.host,
        port: target.port,
        username: target.username,
        privateKey: target.privateKey,
        readyTimeout: CONNECT_TIMEOUT_MS
      });
  });
};
