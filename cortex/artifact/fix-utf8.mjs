// claude.ai rejects a literal U+FFFD in published HTML; library strings use it, so write it as an escape.
import { readFileSync, writeFileSync } from 'node:fs';
const p = new URL('./dist/index.html', import.meta.url);
const s = readFileSync(p, 'utf8');
writeFileSync(p, s.replaceAll('�', '\\uFFFD'));
