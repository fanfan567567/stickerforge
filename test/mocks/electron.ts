import { tmpdir } from 'os';
import { join } from 'path';
import { mkdirSync } from 'fs';

const userDataDir = join(tmpdir(), 'stickerforge-test-userdata');
mkdirSync(userDataDir, { recursive: true });

export const app = {
  getPath: (_name: string) => userDataDir,
  getVersion: () => '1.1.0-test',
  getName: () => 'StickerForge',
};

export default { app };
