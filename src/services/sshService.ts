import { Client } from 'ssh2';

export const executeRemoteAction = async (actionCode: string, targetConfig: any): Promise<string> => {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    
    conn.on('ready', () => {
      const command = `echo "Executing action: ${actionCode}"`; 
      
      conn.exec(command, (err, stream) => {
        if (err) {
          conn.end();
          return reject(err);
        }
        
        let output = '';
        
        stream.on('close', (code: any, signal: any) => {
          conn.end();
          resolve(output);
        }).on('data', (data: any) => {
          output += data.toString();
        }).stderr.on('data', (data: any) => {
          console.error('STDERR: ' + data);
        });
      });
    }).on('error', (err) => {
      reject(err);
    }).connect({
      host: targetConfig.host,
      port: targetConfig.port || 22,
      username: targetConfig.username,
      privateKey: targetConfig.privateKey,
      // password: targetConfig.password
    });
  });
};
