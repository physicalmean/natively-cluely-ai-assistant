#!/usr/bin/env node

const http = require('http');
const { spawn } = require('child_process');

const VITE_PORT = 5180;
const VITE_HOST = '127.0.0.1';
const VITE_URL = `http://${VITE_HOST}:${VITE_PORT}`;
const children = new Set();
let shuttingDown = false;

function run(label, command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: process.cwd(),
    env: { ...process.env, ...options.env },
    stdio: 'inherit',
  });
  children.add(child);
  child.on('exit', (code, signal) => {
    children.delete(child);
    if (!shuttingDown && code !== 0) {
      console.error(`[dev-app] ${label} exited with ${signal || code}`);
      shutdown(code || 1);
    }
  });
  return child;
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill('SIGKILL');
  }
  process.exit(code);
}

function waitForServer(url, timeoutMs = 60_000) {
  const startedAt = Date.now();
  return new Promise((resolve, reject) => {
    const poll = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - startedAt > timeoutMs) {
          reject(new Error(`Timed out waiting for ${url}`));
          return;
        }
        setTimeout(poll, 500);
      });
      req.setTimeout(1000, () => req.destroy());
    };
    poll();
  });
}

process.on('SIGINT', () => shutdown(130));
process.on('SIGTERM', () => shutdown(143));

(async () => {
  run('vite', 'pnpm', ['run', 'dev', '--port', String(VITE_PORT), '--strictPort', '--host', VITE_HOST]);
  await waitForServer(VITE_URL);
  run('electron', 'pnpm', ['run', 'electron:dev']);
})().catch((error) => {
  console.error('[dev-app]', error.message || error);
  shutdown(1);
});
