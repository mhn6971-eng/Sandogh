/**
 * خروجی اکسل (.xls) برای گزارش‌ها:
 * جدول‌های HTML با قالب اکسل ساخته می‌شوند (در اکسل و لیبره‌آفیس باز می‌شوند؛
 * اعداد بدون جداکننده تا اکسل آن‌ها را «عدد» بفهمد؛ متن‌ها فارسی/راست‌به‌چپ می‌مانند).
 */

export interface ExcelSheet {
  title: string;
  headers: string[];
  rows: string[][];
}

function cell(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** ساخت محتوای فایل اکسل از یک یا چند جدول (خالص — برای تست) */
export function buildExcelHtml(sheets: ExcelSheet[]): string {
  const tables = sheets
    .map((sheet) => {
      const head = sheet.headers.map((h) => `<th>${cell(h)}</th>`).join('');
      const body = sheet.rows
        .map((row) => `<tr>${row.map((v) => `<td>${cell(v)}</td>`).join('')}</tr>`)
        .join('');
      return `<table dir="rtl"><thead><tr><th colspan="${sheet.headers.length}">${cell(sheet.title)}</th></tr><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
    })
    .join('<br/>');
  return `<html dir="rtl"><head><meta charset="utf-8" /></head><body>${tables}</body></html>`;
}

/** دانلود فایل اکسل (فقط وب) */
export function downloadExcel(filename: string, sheets: ExcelSheet[]): void {
  if (typeof document === 'undefined') return;
  const html = buildExcelHtml(sheets);
  const blob = new Blob(['\uFEFF', html], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
