const { spawn, execSync } = require('child_process');
const { resolve, join } = require('path');

const ROOT = resolve(__dirname, '..');

function run(command, args, opts = {}) {
  return new Promise((res, rej) => {
    const proc = spawn(command, args, { stdio: 'inherit', shell: true, ...opts });
    proc.on('close', code => code === 0 ? res() : rej(new Error(`${command} exited ${code}`)));
  });
}

async function dev() {
  console.log('[stickerforge] Building main & preload...');
  await run('npx', ['vite', 'build', '--config', 'vite.main.config.ts'], { cwd: ROOT });
  await run('npx', ['vite', 'build', '--config', 'vite.preload.config.ts'], { cwd: ROOT });

  console.log('[stickerforge] Starting Vite dev server + Electron...');

  // Start Vite dev server for renderer
  const vite = spawn('npx', ['vite', '--config', 'vite.renderer.config.ts'], {
    cwd: ROOT,
    stdio: ['pipe', 'pipe', 'inherit'],
    shell: true,
  });

  // Wait for Vite to be ready, then launch Electron
  vite.stdout.on('data', (data) => {
    const text = data.toString();
    process.stdout.write(text);
    if (text.includes('Local:') || text.includes('localhost')) {
      const electron = spawn('npx', ['electron', '.'], {
        cwd: ROOT,
        stdio: 'inherit',
        shell: true,
        env: { ...process.env, NODE_ENV: 'development', VITE_DEV_SERVER_URL: 'http://localhost:5173' },
      });
      electron.on('close', () => {
        vite.kill();
        process.exit(0);
      });
    }
  });

  vite.on('close', () => process.exit(0));
}

dev().catch(err => { console.error(err); process.exit(1); });
