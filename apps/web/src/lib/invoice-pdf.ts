import { formatEuro } from "@kos/core";
import { degrees, PDFDocument, type PDFFont, type PDFPage, rgb } from "pdf-lib";
import QRCode from "qrcode";
import {
  buyerLines, closingParagraphs, type DocumentInput, documentHeading, documentTitle, epcFor, footerColumns, infoRows, introText,
  quantityText, senderLine, showsVat, sumRows,
} from "./document-text";
import { embedInter, type FacturX, finishPdfA } from "./pdfa";

export type PdfInput = DocumentInput & {
  /** ZUGFeRD: XML im Profil EN 16931, wird als factur-x.xml eingebettet. */
  facturX?: FacturX;
};

const MM = 72 / 25.4;
const A4 = { w: 210 * MM, h: 297 * MM };
const LEFT = 25 * MM;
const RIGHT = A4.w - 20 * MM;
const FOOTER_TOP = 32 * MM;
const BLACK = rgb(0.1, 0.1, 0.1);
const GREY = rgb(0.42, 0.42, 0.42);
const LINE = rgb(0.8, 0.8, 0.8);

/** Zeichnet einen QR-Code als Vektorgrafik (keine Bilder, damit das PDF/A sauber bleibt). */
function drawQr(page: PDFPage, payload: string, x: number, top: number, size: number) {
  const { modules } = QRCode.create(payload, { errorCorrectionLevel: "M" });
  const n = modules.size;
  const quiet = 2;
  const cell = size / (n + 2 * quiet);
  for (let r = 0; r < n; r++) {
    let c = 0;
    while (c < n) {
      if (!modules.get(r, c)) { c++; continue; }
      const start = c;
      while (c < n && modules.get(r, c)) c++;
      page.drawRectangle({ x: x + (start + quiet) * cell, y: top - (r + quiet + 1) * cell, width: (c - start) * cell, height: cell, color: rgb(0, 0, 0) });
    }
  }
}

/**
 * Erstellt das Rechnungs-PDF (DIN 5008, Form B) aus den festgeschriebenen Daten.
 * Festgeschriebene Dokumente werden als PDF/A-3b gespeichert, mit facturX zusätzlich als ZUGFeRD-Rechnung.
 */
export async function renderInvoicePdf(input: PdfInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const { regular, bold } = await embedInter(pdf);
  const supported = new Set(regular.getCharacterSet());
  /** Zeichen, die die Schrift nicht kennt, werden ersetzt statt abzustürzen. */
  const clean = (s: string) =>
    [...s.replace(/→/g, "->").replace(/\t/g, " ")].map((c) => (c === "\n" || supported.has(c.codePointAt(0)!) ? c : "?")).join("");

  const s = input.snapshot;
  const seller = s.seller;
  const title = documentTitle(input);
  const isDunning = Boolean(input.dunning);
  pdf.setTitle(clean(`${title} ${input.number ?? "Entwurf"} ${seller.name}`));
  pdf.setAuthor(clean(seller.ownerName ?? seller.name));
  pdf.setCreator("Kleingewerbe OS");
  pdf.setLanguage("de-DE");

  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;

  const text = (t: string, x: number, yy: number, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; align?: "left" | "right" } = {}) => {
    const size = o.size ?? 9.5;
    const font = o.font ?? regular;
    const str = clean(t);
    const width = font.widthOfTextAtSize(str, size);
    page.drawText(str, { x: o.align === "right" ? x - width : x, y: yy, size, font, color: o.color ?? BLACK });
    return width;
  };
  const wrap = (t: string, width: number, size: number, font = regular) => {
    const out: string[] = [];
    for (const para of clean(t).split("\n")) {
      let line = "";
      for (const word of para.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
        else {
          out.push(line);
          line = word;
        }
      }
      out.push(line);
    }
    return out;
  };

  const footer = () => {
    const size = 7;
    const lh = 9;
    const top = FOOTER_TOP - 4 * MM;
    page.drawLine({ start: { x: LEFT, y: FOOTER_TOP }, end: { x: RIGHT, y: FOOTER_TOP }, thickness: 0.5, color: LINE });
    const col = (RIGHT - LEFT) / 3;
    footerColumns(seller).forEach((lines, i) => {
      lines.forEach((l, j) => text(l, LEFT + i * col, top - j * lh, { size, color: GREY }));
    });
    text(`Seite ${pages.length}`, RIGHT, 10 * MM, { size: 7, color: GREY, align: "right" });
  };
  const watermark = () => {
    if (!input.draft) return;
    page.drawText("ENTWURF", { x: 55 * MM, y: 90 * MM, size: 96, font: bold, color: rgb(0.9, 0.9, 0.9), rotate: degrees(35), opacity: 0.6 });
  };
  const newPage = () => {
    page = pdf.addPage([A4.w, A4.h]);
    pages.push(page);
    watermark();
    footer();
    y = A4.h - 20 * MM;
  };

  // Seite 1: Kopf
  newPage();
  text(seller.name, RIGHT, A4.h - 20 * MM, { size: 16, font: bold, align: "right" });
  if (seller.ownerName) text(`Inhaber: ${seller.ownerName}`, RIGHT, A4.h - 26 * MM, { size: 9, color: GREY, align: "right" });

  // Rücksendeangabe und Empfänger im Anschriftfeld (45 mm von oben)
  text(senderLine(seller), LEFT, A4.h - 50 * MM, { size: 7, color: GREY });
  buyerLines(s.buyer).forEach((l, i) => text(l, LEFT, A4.h - 60 * MM - i * 12, { size: 10 }));

  // Infoblock rechts
  const info = infoRows(input);
  const infoX = 125 * MM;
  info.forEach(([k, v], i) => {
    const yy = A4.h - 50 * MM - i * 13;
    text(k, infoX, yy, { size: 8.5, color: GREY });
    text(v, RIGHT, yy, { size: 8.5, align: "right" });
  });

  y = A4.h - 103 * MM;
  text(documentHeading(input), LEFT, y, { size: 14, font: bold });
  y -= 22;
  for (const l of wrap(introText(input), RIGHT - LEFT, 9.5)) {
    text(l, LEFT, y);
    y -= 13;
  }
  y -= 6;

  // Positionen
  const showVat = showsVat(input);
  const C = {
    pos: LEFT,
    desc: LEFT + 10 * MM,
    qty: LEFT + 112 * MM,
    price: LEFT + 140 * MM,
    total: RIGHT,
  };
  const descWidth = C.qty - C.desc - 22 * MM;
  const header = () => {
    text("Pos.", C.pos, y, { size: 8, font: bold });
    text("Beschreibung", C.desc, y, { size: 8, font: bold });
    text("Menge", C.qty, y, { size: 8, font: bold, align: "right" });
    text("Einzelpreis", C.price, y, { size: 8, font: bold, align: "right" });
    text("Gesamt", C.total, y, { size: 8, font: bold, align: "right" });
    y -= 5;
    page.drawLine({ start: { x: LEFT, y }, end: { x: RIGHT, y }, thickness: 0.7, color: BLACK });
    y -= 13;
  };
  header();
  const bottomLimit = FOOTER_TOP + 12 * MM;

  for (const l of input.lines) {
    const descLines = wrap(l.description, descWidth, 9.5);
    const needed = descLines.length * 12 + 8;
    if (y - needed < bottomLimit) {
      text("Übertrag auf nächste Seite", RIGHT, y, { size: 8, color: GREY, align: "right" });
      newPage();
      header();
    }
    text(String(l.position), C.pos, y);
    descLines.forEach((d, i) => text(d, C.desc, y - i * 12, { font: i === 0 ? regular : regular, color: i === 0 ? BLACK : GREY, size: i === 0 ? 9.5 : 8.5 }));
    text(quantityText(l), C.qty, y, { align: "right" });
    text(formatEuro(l.unitPriceNetCents), C.price, y, { align: "right" });
    text(formatEuro(l.lineNetCents), C.total, y, { align: "right" });
    if (showVat) text(`${l.vatRate} %`, C.total, y - 11, { size: 7, color: GREY, align: "right" });
    y -= Math.max(descLines.length, showVat ? 2 : 1) * 12 + 6;
    page.drawLine({ start: { x: LEFT, y: y + 8 }, end: { x: RIGHT, y: y + 8 }, thickness: 0.3, color: LINE });
  }

  // Bezahl-QR-Code (GiroCode) für Rechnungen und Mahnungen mit IBAN
  const epc = epcFor(input);
  const QR = 26 * MM;

  // Summen
  const sums = sumRows(input);
  if (y - Math.max(sums.length * 15, epc ? QR + 14 : 0) - 60 < bottomLimit) newPage();
  y -= 4;
  const sumTop = y;
  for (const [k, v, strong] of sums) {
    text(k, C.price - 30 * MM, y, { font: strong ? bold : regular, size: strong ? 10.5 : 9.5 });
    text(v, C.total, y, { font: strong ? bold : regular, size: strong ? 10.5 : 9.5, align: "right" });
    y -= 15;
  }
  if (epc) {
    const qrTop = sumTop + 4;
    drawQr(page, epc, LEFT - 2, qrTop, QR);
    text("GiroCode: mit der Banking-App scannen und bezahlen", LEFT, qrTop - QR - 4, { size: 7, color: GREY });
    y = Math.min(y, qrTop - QR - 16);
  }
  y -= 10;

  // Hinweise, Zahlungsaufforderung, Freitext
  const paragraphs = closingParagraphs(input);
  for (const p of paragraphs) {
    const ls = wrap(p, RIGHT - LEFT, 9.5);
    if (y - ls.length * 13 < bottomLimit) newPage();
    for (const l of ls) {
      text(l, LEFT, y);
      y -= 13;
    }
    y -= 5;
  }

  if (!input.draft) {
    const docName = isDunning ? `${title} zu Rechnung ${input.dunning!.invoiceNumber}` : `${title} ${input.number ?? ""}`.trim();
    await finishPdfA(pdf, {
      title: `${docName} ${seller.name}`,
      author: seller.ownerName ?? seller.name,
      subject: `${docName} an ${s.buyer.name}`,
      keywords: [title, input.number ?? "", ...(input.facturX ? ["ZUGFeRD", "Factur-X", "E-Rechnung"] : [])].filter(Boolean),
    }, input.facturX);
  }
  return pdf.save();
}
