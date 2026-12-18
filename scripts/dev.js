import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const children = [
  {
    name: 'api',
    args: ['--watch', 'src/index.js'],
    cwd: path.join(root, 'server'),
  },
  {
    name: 'web',
    args: [path.join(root, 'client/node_modules/vite/bin/vite.js'), '--host', '0.0.0.0'],
    cwd: path.join(root, 'client'),
  },
].map((service) => ({
  ...service,
  process: spawn(process.execPath, service.args, { cwd: service.cwd, stdio: 'inherit', env: process.env }),
}));

let stopping = false;
function stop(signal = 'SIGTERM', exitCode = 0) {
  if (stopping) return;
  stopping = true;
  for (const service of children) {
    if (service.process.exitCode === null && service.process.signalCode === null) service.process.kill(signal);
  }
  process.exitCode = exitCode;
}

for (const service of children) {
  service.process.on('error', (error) => {
    console.error(`[${service.name}] ${error.message}`);
    stop('SIGTERM', 1);
  });
  service.process.on('exit', (code, signal) => {
    if (!stopping) {
      console.error(`[${service.name}] exited (${signal ?? code ?? 'unknown'}); stopping the other service.`);
      stop('SIGTERM', code && code !== 0 ? code : 1);
    }
  });
}

process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
