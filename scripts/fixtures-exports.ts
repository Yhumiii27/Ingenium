// npm run fixtures:exports — writes the fictitious native exports of the beta (src/server/db/seed/fictitious/exports.ts) into
// tests/fixtures/native-exports/, so that they can be opened and given to the import assistant as files. The test
// src/server/db/seed/fictitious/exports.test.ts checks that the copies match.
import fs from 'node:fs';
import path from 'node:path';
import { FICTITIOUS_FILES } from '@/server/db/seed/fictitious/exports';

const dir = path.join(process.cwd(), 'tests', 'fixtures', 'native-exports');
fs.mkdirSync(dir, { recursive: true });
for (const [name, text] of Object.entries(FICTITIOUS_FILES)) fs.writeFileSync(path.join(dir, name), text);
console.log(`${Object.keys(FICTITIOUS_FILES).length} files written to ${path.relative(process.cwd(), dir)}`);
