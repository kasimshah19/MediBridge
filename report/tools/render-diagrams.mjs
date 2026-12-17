import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPORT_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(REPORT_DIR, '..');
const DIAGRAMS_DIR = path.join(REPORT_DIR, 'diagrams');
const OUT_PNG_DIR = path.join(DIAGRAMS_DIR, 'png');
const OUT_SVG_DIR = path.join(DIAGRAMS_DIR, 'svg');

const require = createRequire(import.meta.url);
const { chromium } = require(path.join(ROOT_DIR, 'e2e/node_modules/playwright'));
const sharp = require(path.join(ROOT_DIR, 'backend/node_modules/sharp'));
const mermaidPkgPath = path.join(REPORT_DIR, 'node_modules/mermaid/dist/mermaid.min.js');

fs.mkdirSync(OUT_PNG_DIR, { recursive: true });
fs.mkdirSync(OUT_SVG_DIR, { recursive: true });

async function main() {
  if (!fs.existsSync(mermaidPkgPath)) {
    throw new Error(`Mermaid bundle missing at ${mermaidPkgPath}. Run npm --prefix report install mermaid`);
  }
  const mermaidScript = fs.readFileSync(mermaidPkgPath, 'utf8');
  const mmdFiles = fs
    .readdirSync(DIAGRAMS_DIR)
    .filter((f) => f.endsWith('.mmd'))
    .sort();

  if (mmdFiles.length === 0) {
    throw new Error(`No .mmd files found in ${DIAGRAMS_DIR}`);
  }

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 2200, height: 1800 },
      deviceScaleFactor: 2,
    });

    await page.setContent(`<!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <style>
            * { box-sizing: border-box; }
            body { margin: 0; padding: 24px; background: #ffffff; font-family: "Segoe UI", Arial, sans-serif; }
            #container { display: inline-block; width: max-content; background: #ffffff; padding: 16px; }
            svg { display: block; height: auto !important; }
          </style>
        </head>
        <body>
          <div id="container"></div>
          <script>${mermaidScript}</script>
          <script>
            mermaid.initialize({
              startOnLoad: false,
              theme: 'base',
              securityLevel: 'loose',
              fontFamily: 'Segoe UI, Arial, sans-serif',
              fontSize: 16,
              themeVariables: {
                background: '#ffffff',
                primaryColor: '#CCFBF1',
                primaryBorderColor: '#0D9488',
                primaryTextColor: '#0F172A',
                secondaryColor: '#E0F2FE',
                secondaryBorderColor: '#0EA5E9',
                tertiaryColor: '#FEF3C7',
                lineColor: '#334155',
                textColor: '#0F172A',
                fontSize: '16px'
              },
              flowchart: { useMaxWidth: false, curve: 'basis', htmlLabels: true, padding: 14, wrappingWidth: 360 },
              sequence: { useMaxWidth: false, actorMargin: 50, messageMargin: 36, mirrorActors: false },
              state: { useMaxWidth: false },
              er: { useMaxWidth: false, layoutDirection: 'TB' }
            });
          </script>
        </body>
      </html>`);

    for (const file of mmdFiles) {
      const name = file.replace(/\.mmd$/, '');
      const src = fs.readFileSync(path.join(DIAGRAMS_DIR, file), 'utf8');

      const svgText = await page.evaluate(async ({ id, diagram }) => {
        const container = document.getElementById('container');
        container.innerHTML = '';
        const { svg } = await window.mermaid.render(id, diagram);
        container.innerHTML = svg;
        const svgEl = container.querySelector('svg');
        if (svgEl) {
          svgEl.style.background = '#ffffff';
          const vb = svgEl.getAttribute('viewBox');
          if (vb) {
            const parts = vb.trim().split(/\s+/).map(Number);
            if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
              const targetW = Math.min(1300, Math.max(720, Math.round(parts[2] * 1.15)));
              const targetH = Math.round((targetW * parts[3]) / parts[2]);
              svgEl.setAttribute('width', String(targetW));
              svgEl.setAttribute('height', String(targetH));
              svgEl.style.maxWidth = 'none';
            }
          }
        }
        return svg;
      }, { id: `mmd_${name.replace(/[^a-zA-Z0-9]/g, '_')}`, diagram: src });

      fs.writeFileSync(path.join(OUT_SVG_DIR, `${name}.svg`), svgText, 'utf8');

      const loc = page.locator('#container svg').first();
      const rawPng = await loc.screenshot({ type: 'png', omitBackground: false });

      // Ensure crisp 200+ DPI metadata cleanly embedded in PNG via sharp
      const outPngPath = path.join(OUT_PNG_DIR, `${name}.png`);
      const meta = await sharp(rawPng).metadata();
      await sharp(rawPng)
        .withMetadata({ density: 240 })
        .png({ compressionLevel: 9 })
        .toFile(outPngPath);

      console.log(`Rendered ${name}.png (${meta.width}x${meta.height}px @ 240 DPI)`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('render-diagrams failed:', err);
  process.exit(1);
});
