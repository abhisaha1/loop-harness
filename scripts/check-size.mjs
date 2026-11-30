import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function check(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) check(path);
    else if (/\.(ts|tsx)$/.test(path)) {
      const lines = readFileSync(path, 'utf8').trimEnd().split('\n').length;
      if (lines > 200) {
        console.error(path + ': ' + lines + ' lines (limit 200)');
        process.exitCode = 1;
      }
    }
  }
}

check('src');
check('packages');
