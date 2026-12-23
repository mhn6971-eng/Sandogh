/**
 * خواندن و نوشتن سادهٔ فایل xlsx (خالص — بدون DOM، قابل تست در Node).
 * فقط مقدارهای ذخیره‌شده خوانده می‌شوند؛ فرمول‌ها اجرا نمی‌شوند و برنامه به اکسل وابسته نیست.
 */

import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate/browser';

export type XlsxValue = string | number | null;

export interface XlsxSheet {
  name: string;
  /** کلید = نشانی خانه مثل «B6» */
  cells: Map<string, XlsxValue>;
  /** خانه‌هایی که خطای فرمول دارند (مثل ‎#REF!‎) */
  errors: { cell: string; error: string }[];
  maxRow: number;
}

/** سقف حجم پس از باز شدن — جلوگیری از فایل فشردهٔ مخرب */
const MAX_UNZIPPED_BYTES = 200_000_000;

function decodeXml(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag);
  return m ? decodeXml(m[1]) : null;
}

/** متن همهٔ برچسب‌های t — بدون راهنمای آوایی (rPh) */
function textOf(xml: string): string {
  const clean = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
  return [...clean.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decodeXml(m[1])).join('');
}

export function readXlsx(bytes: Uint8Array): XlsxSheet[] {
  let total = 0;
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (!/\.(xml|rels)$/.test(f.name)) return false;
      total += f.originalSize;
      if (total > MAX_UNZIPPED_BYTES) throw new Error('حجم فایل بیش از حد مجاز است.');
      return true;
    },
  });
  const read = (path: string) => (files[path] ? strFromU8(files[path]) : '');
  const workbook = read('xl/workbook.xml');
  if (!workbook) throw new Error('این فایل، اکسل معتبر (xlsx) نیست.');

  const targets = new Map<string, string>();
  for (const m of read('xl/_rels/workbook.xml.rels').matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const id = attr(m[1], 'Id');
    const target = attr(m[1], 'Target');
    if (id && target) targets.set(id, target.startsWith('/') ? target.slice(1) : `xl/${target}`);
  }
  const strings = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map((m) => textOf(m[1] ?? ''));

  const sheets: XlsxSheet[] = [];
  for (const m of workbook.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const xml = read(targets.get(attr(m[1], 'r:id') ?? '') ?? '');
    const sheet: XlsxSheet = { name: attr(m[1], 'name') ?? '', cells: new Map(), errors: [], maxRow: 0 };
    for (const c of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(c[1], 'r');
      if (!ref || c[2] === undefined) continue;
      const type = attr(c[1], 't');
      const raw = /<v>([\s\S]*?)<\/v>/.exec(c[2])?.[1];
      let value: XlsxValue = null;
      if (type === 'inlineStr') value = textOf(c[2]);
      else if (raw === undefined) value = null;
      else if (type === 's') value = strings[Number(raw)] ?? '';
      else if (type === 'e') sheet.errors.push({ cell: ref, error: decodeXml(raw) });
      else if (type === 'str') value = decodeXml(raw);
      else value = Number(raw);
      if (value === null || value === '') continue;
      sheet.cells.set(ref, value);
      sheet.maxRow = Math.max(sheet.maxRow, Number(ref.replace(/^[A-Z]+/, '')));
    }
    sheets.push(sheet);
  }
  return sheets;
}

export interface XlsxOutSheet {
  name: string;
  /** سطرها از ردیف ۱؛ null یا '' = خانهٔ خالی */
  rows: XlsxValue[][];
  /** ردیف‌های سرستون (از ۱) — پررنگ */
  headerRows?: number[];
}

function encodeXml(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function columnName(index: number): string {
  let n = index + 1;
  let s = '';
  while (n > 0) {
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** ساخت xlsx راست‌به‌چپ، A4 افقی، با تاریخ چاپ در سربرگ چپ و شمارهٔ صفحه در پابرگ چپ */
export function writeXlsx(sheets: XlsxOutSheet[], printDate: string): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const put = (path: string, xml: string) => {
    files[path] = strToU8(HEAD + xml);
  };
  sheets.forEach((sheet, i) => {
    const bold = new Set([1, ...(sheet.headerRows ?? [])]);
    const width = Math.max(1, ...sheet.rows.map((r) => r.length));
    const rows = sheet.rows
      .map((row, r) => {
        const cells = row
          .map((v, c) => {
            if (v === null || v === '') return '';
            const ref = `${columnName(c)}${r + 1}`;
            if (typeof v === 'number') return `<c r="${ref}" s="${bold.has(r + 1) ? 3 : 2}"><v>${v}</v></c>`;
            return `<c r="${ref}" t="inlineStr"${bold.has(r + 1) ? ' s="1"' : ''}><is><t xml:space="preserve">${encodeXml(v)}</t></is></c>`;
          })
          .join('');
        return cells ? `<row r="${r + 1}">${cells}</row>` : '';
      })
      .join('');
    put(
      `xl/worksheets/sheet${i + 1}.xml`,
      `<worksheet xmlns="${NS}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews>` +
        `<cols><col min="1" max="${width}" width="22" customWidth="1"/></cols><sheetData>${rows}</sheetData>` +
        `<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>` +
        `<headerFooter><oddHeader>&amp;Lتاریخ چاپ: ${encodeXml(printDate)}</oddHeader><oddFooter>&amp;Lصفحه &amp;P از &amp;N</oddFooter></headerFooter></worksheet>`,
    );
  });
  put(
    'xl/workbook.xml',
    `<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${sheets
      .map((s, i) => `<sheet name="${encodeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('')}</sheets></workbook>`,
  );
  put(
    'xl/_rels/workbook.xml.rels',
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join('')}<Relationship Id="rId${sheets.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
  );
  put(
    'xl/styles.xml',
    `<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><name val="Tahoma"/></font></fonts>` +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
      '<xf numFmtId="1" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/></cellXfs></styleSheet>',
  );
  put(
    '_rels/.rels',
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  put(
    '[Content_Types].xml',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
      '</Types>',
  );
  return zipSync(files);
}
