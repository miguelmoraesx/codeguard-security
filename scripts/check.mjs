import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { basename, join } from 'node:path';

const directories = ['src', 'public', 'scripts', 'test'];
let count = 0;
for (const directory of directories) {
  for (const file of readdirSync(directory, { recursive: true })) {
    if (!/\.(?:[cm]?js)$/.test(basename(file))) continue;
    const result = spawnSync(process.execPath, ['--check', join(directory, file)], { stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) process.exit(result.status || 1);
    count++;
  }
}
console.log(`Sintaxe aprovada em ${count} arquivos JavaScript.`);
