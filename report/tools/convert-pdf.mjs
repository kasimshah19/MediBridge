import fs from 'node:fs';
import path from 'node:path';
import { execSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPORT_DIR = path.resolve(__dirname, '..');
const DOCX_PATH = path.join(REPORT_DIR, 'MediBridge_Final_Report.docx');
const PDF_PATH = path.join(REPORT_DIR, 'MediBridge_Final_Report.pdf');
const PS_SCRIPT = path.join(REPORT_DIR, 'build', 'word-export.ps1');

function findSoffice() {
  const candidates = [
    'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
    'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  try {
    const out = execSync('where soffice', { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim();
    if (out) return out.split(/\r?\n/)[0];
  } catch {}
  return null;
}

function main() {
  if (!fs.existsSync(DOCX_PATH)) {
    throw new Error(`Missing DOCX file: ${DOCX_PATH}`);
  }

  fs.mkdirSync(path.dirname(PS_SCRIPT), { recursive: true });

  // Always prefer Word COM on Windows when MS Word is installed because Word natively updates
  // complex custom-style TOC \t "FigureCaption,1" and embedded SEQ/PAGE fields seamlessly,
  // saving updated fields back into the .docx and exporting embedded-font PDF.
  const psContent = `
$ErrorActionPreference = 'Stop'
$docx = '${DOCX_PATH.replace(/'/g, "''")}'
$pdf  = '${PDF_PATH.replace(/'/g, "''")}'
$word = $null
$doc  = $null
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $doc = $word.Documents.Open($docx)
  $doc.Repaginate()
  foreach ($toc in $doc.TablesOfContents) {
    $toc.Update()
    $toc.Range.Font.Size = 8.8
    $toc.Range.ParagraphFormat.SpaceBefore = 0
    $toc.Range.ParagraphFormat.SpaceAfter = 0.4
    $toc.Range.ParagraphFormat.LineSpacingRule = 0
  }
  foreach ($tof in $doc.TablesOfFigures) {
    $tof.Update()
    $tof.Range.Font.Size = 9.0
    $tof.Range.ParagraphFormat.SpaceBefore = 0
    $tof.Range.ParagraphFormat.SpaceAfter = 0.6
    $tof.Range.ParagraphFormat.LineSpacingRule = 0
  }
  $doc.Fields.Update() | Out-Null
  foreach ($sec in $doc.Sections) {
    foreach ($hf in $sec.Headers) { try { $hf.Range.Fields.Update() | Out-Null } catch {} }
    foreach ($hf in $sec.Footers) { try { $hf.Range.Fields.Update() | Out-Null } catch {} }
  }
  $doc.Repaginate()
  foreach ($toc in $doc.TablesOfContents) { $toc.UpdatePageNumbers() }
  foreach ($tof in $doc.TablesOfFigures)  { $tof.UpdatePageNumbers() }
  $doc.Save()
  # wdExportFormatPDF = 17, wdExportOptimizeForPrint = 0, UseISO19005_1 = $true embeds fonts cleanly
  $doc.ExportAsFixedFormat($pdf, 17, $false, 0, 0, 1, 1, 0, $true, $true, 0, $true, $true, $true)
  Write-Output "Word COM exported PDF cleanly: $pdf"
} finally {
  if ($doc -ne $null) { $doc.Close([ref]$false) | Out-Null }
  if ($word -ne $null) { $word.Quit([ref]$false) | Out-Null }
  [System.GC]::Collect()
  [System.GC]::WaitForPendingFinalizers()
}
`;
  fs.writeFileSync(PS_SCRIPT, psContent, 'utf8');

  const res = spawnSync(
    'powershell',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', PS_SCRIPT],
    { encoding: 'utf8', stdio: 'inherit' }
  );

  if (res.status === 0 && fs.existsSync(PDF_PATH)) {
    return;
  }

  const soffice = findSoffice();
  if (soffice) {
    console.log('Falling back to LibreOffice headless conversion:', soffice);
    const lo = spawnSync(soffice, ['--headless', '--convert-to', 'pdf', '--outdir', REPORT_DIR, DOCX_PATH], {
      encoding: 'utf8',
      stdio: 'inherit',
    });
    if (lo.status !== 0) {
      throw new Error(`LibreOffice conversion failed (${lo.status})`);
    }
    return;
  }

  throw new Error('Neither Microsoft Word COM nor LibreOffice soffice succeeded in converting DOCX to PDF.');
}

main();
