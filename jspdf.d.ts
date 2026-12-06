/**
 * تایپ کتابخانهٔ jsPDF (نسخهٔ ESM عمیق) —
 * چون jspdf برای مسیر 'jspdf/dist/jspdf.es.min.js' فایل تایپ ندارد.
 */
declare module 'jspdf/dist/jspdf.es.min.js' {
  export class jsPDF {
    constructor(options?: { orientation?: string; unit?: string; format?: string | number[] });
    internal: { pageSize: { getWidth(): number; getHeight(): number } };
    addImage(
      imageData: string,
      format: string,
      x: number,
      y: number,
      w: number,
      h: number,
      alias?: string,
      compression?: string,
    ): jsPDF;
    addPage(): jsPDF;
    save(filename: string): void;
    output(type: 'blob'): Blob;
    output(type: 'arraybuffer'): ArrayBuffer;
    output(type?: string): unknown;
  }
  export default jsPDF;
}
