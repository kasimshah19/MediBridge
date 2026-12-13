import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const localesRoot = path.resolve(__dirname, '..', 'src', 'locales');
const enDir = path.join(localesRoot, 'en');
const pseudoDir = path.join(localesRoot, 'en-XA');

const ACCENT_MAP = {
  a: 'à', b: 'ƀ', c: 'ç', d: 'ð', e: 'é', f: 'ƒ', g: 'ĝ', h: 'ĥ', i: 'î', j: 'ĵ',
  k: 'ķ', l: 'ļ', m: 'ɱ', n: 'ñ', o: 'ö', p: 'þ', q: 'q', r: 'ŕ', s: 'š', t: 'ţ',
  u: 'ü', v: 'ṽ', w: 'ŵ', x: 'ẋ', y: 'ý', z: 'ž',
  A: 'À', B: 'Ɓ', C: 'Ç', D: 'Ð', E: 'É', F: 'Ƒ', G: 'Ĝ', H: 'Ĥ', I: 'Î', J: 'Ĵ',
  K: 'Ķ', L: 'Ļ', M: 'M', N: 'Ñ', O: 'Ö', P: 'Þ', Q: 'Q', R: 'Ŕ', S: 'Š', T: 'Ţ',
  U: 'Ü', V: 'Ṽ', W: 'Ŵ', X: 'Ẋ', Y: 'Ý', Z: 'Ž',
};

/**
 * Transforms an English string into pseudo-locale `en-XA`:
 * preserves `{{var}}` placeholders intact, maps ASCII letters to accented glyphs,
 * and pads by ~40% so CSS overflow / truncation regressions become immediately visible.
 */
export function pseudoLocalizeString(input) {
  if (typeof input !== 'string' || !input.trim()) return input;
  // Split around {{var}} tokens so variable names remain untouched for i18next
  const parts = input.split(/(\{\{[^}]+\}\})/g);
  let visibleLen = 0;
  const transformed = parts
    .map((part) => {
      if (part.startsWith('{{') && part.endsWith('}}')) {
        return part;
      }
      visibleLen += part.length;
      return part.replace(/[A-Za-z]/g, (ch) => ACCENT_MAP[ch] || ch);
    })
    .join('');

  const padUnits = Math.max(2, Math.ceil(visibleLen * 0.4));
  const filler = '·'.repeat(Math.min(24, Math.max(2, Math.floor(padUnits / 2))));
  return `[${transformed} ${filler}]`;
}

function transformObject(node) {
  if (typeof node === 'string') return pseudoLocalizeString(node);
  if (Array.isArray(node)) return node.map(transformObject);
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      out[k] = transformObject(v);
    }
    return out;
  }
  return node;
}

fs.mkdirSync(pseudoDir, { recursive: true });
const files = fs.readdirSync(enDir).filter((f) => f.endsWith('.json'));
for (const file of files) {
  const srcJson = JSON.parse(fs.readFileSync(path.join(enDir, file), 'utf8'));
  const pseudoJson = transformObject(srcJson);
  fs.writeFileSync(path.join(pseudoDir, file), `${JSON.stringify(pseudoJson, null, 2)}\n`, 'utf8');
}

console.log(`Generated ${files.length} pseudo-locale (en-XA) files in ${pseudoDir}`);
