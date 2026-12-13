import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(frontendRoot, '..');
const svgPath = path.join(frontendRoot, 'public', 'favicon.svg');
const outDir = path.join(frontendRoot, 'public', 'icons');

const require = createRequire(import.meta.url);
let sharp;
try {
  sharp = require('sharp');
} catch {
  const backendSharp = path.join(repoRoot, 'backend', 'node_modules', 'sharp');
  sharp = require(backendSharp);
}

if (!fs.existsSync(svgPath)) {
  throw new Error(`Missing source logo SVG at ${svgPath}`);
}

fs.mkdirSync(outDir, { recursive: true });
const sourceSvg = fs.readFileSync(svgPath, 'utf8');

// Transparent background white monochrome variant for Android monochrome / notification badges
const monochromeSvg = sourceSvg
  .replace(/<rect width="64" height="64" rx="16" fill="#0D9488"\s*\/>/, '')
  .replace(/stroke="#0D9488"/g, 'stroke="transparent"');

async function generate() {
  const svgBuffer = Buffer.from(sourceSvg, 'utf8');
  const monoBuffer = Buffer.from(monochromeSvg, 'utf8');

  await sharp(svgBuffer, { density: 384 })
    .resize(192, 192)
    .png()
    .toFile(path.join(outDir, 'icon-192.png'));

  await sharp(svgBuffer, { density: 512 })
    .resize(512, 512)
    .png()
    .toFile(path.join(outDir, 'icon-512.png'));

  // Maskable 512x512: solid #0D9488 background with logo centered inside 70% safe zone (358px)
  const innerLogo = await sharp(svgBuffer, { density: 512 })
    .resize(358, 358)
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: 512,
      height: 512,
      channels: 4,
      background: '#0D9488',
    },
  })
    .composite([{ input: innerLogo, gravity: 'center' }])
    .png()
    .toFile(path.join(outDir, 'icon-maskable-512.png'));

  // Monochrome 512x512
  await sharp(monoBuffer, { density: 512 })
    .resize(512, 512)
    .png()
    .toFile(path.join(outDir, 'icon-monochrome-512.png'));

  // iOS Apple Touch Icon (180x180, opaque #0D9488 background)
  const iosInner = await sharp(svgBuffer, { density: 384 })
    .resize(152, 152)
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: 180,
      height: 180,
      channels: 4,
      background: '#0D9488',
    },
  })
    .composite([{ input: iosInner, gravity: 'center' }])
    .png()
    .toFile(path.join(outDir, 'apple-touch-icon.png'));

  console.log('[pwa:icons] Generated 5 PNG icons in frontend/public/icons/ from favicon.svg');
}

generate().catch((err) => {
  console.error('[pwa:icons] Failed:', err);
  process.exit(1);
});
