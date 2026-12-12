import { damageLine, parseDamageMarks, SKETCH, SKETCH_LABELS, SKETCH_VIEWS, sketchShapes, utcToLocal } from "@kos/core";
import { PDFDocument, type PDFFont, type PDFImage, type PDFPage, rgb, StandardFonts } from "pdf-lib";
import { counterpartLabel, kindLabel } from "./handover-labels";
import type { Handover } from "./handovers";
import { formatDate } from "./invoices";

export type HandoverPdfInput = {
  h: Handover;
  /** Der andere Protokollteil (Abholung ↔ Übergabe), für die gefahrenen Kilometer */
  otherKm: number | null;
  seller: { name: string; ownerName: string | null; street: string | null; postalCode: string | null; city: string | null; phone: string | null; email: string | null };
  customer: string;
  job: { date: string; description: string; fromLocation: string | null; toLocation: string | null };
  photos: { name: string; mimeType: string; content: Buffer | null }[];
};

const MM = 72 / 25.4;
const A4 = { w: 210 * MM, h: 297 * MM };
const LEFT = 20 * MM;
const RIGHT = A4.w - 20 * MM;
const BOTTOM = 22 * MM;
const BLACK = rgb(0.1, 0.1, 0.1);
const GREY = rgb(0.42, 0.42, 0.42);
const LINE = rgb(0.8, 0.8, 0.8);

const when = (d: Date) => {
  const l = utcToLocal(d);
  return `${formatDate(l.date)}, ${l.time} Uhr`;
};

/** Übergabeprotokoll als PDF: Angaben und Unterschriften auf Seite 1, danach die Fotos (vier je Seite). */
export async function renderHandoverPdf(input: HandoverPdfInput): Promise<Uint8Array> {
  const { h, seller } = input;
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  /** Standardschriften kennen nur WinAnsi; alles andere wird ersetzt statt abzustürzen. */
  const clean = (s: string) =>
    [...s.replace(/→/g, "->").replace(/\t/g, " ")].map((c) => (c === "\n" || supported.has(c.codePointAt(0)!) ? c : "?")).join("");
  const title = `Übergabeprotokoll ${kindLabel(h.kind)}`;
  pdf.setTitle(clean([title, h.licensePlate].filter(Boolean).join(" ")));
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
    const parts = [seller.name, [seller.street, [seller.postalCode, seller.city].filter(Boolean).join(" ")].filter(Boolean).join(", "), seller.phone, seller.email];
    text(parts.filter(Boolean).join(" · "), LEFT, 12 * MM, { size: 7, color: GREY });
    text(`Seite ${pages.length}`, RIGHT, 12 * MM, { size: 7, color: GREY, align: "right" });
  };
  const newPage = () => {
    page = pdf.addPage([A4.w, A4.h]);
    pages.push(page);
    footer();
    y = A4.h - 20 * MM;
  };

  // Kopf
  newPage();
  text(seller.name, RIGHT, y, { size: 12, font: bold, align: "right" });
  if (seller.ownerName) text(`Inhaber: ${seller.ownerName}`, RIGHT, y - 13, { size: 8.5, color: GREY, align: "right" });
  text(title, LEFT, y, { size: 16, font: bold });
  y -= 18;
  const route = [input.job.fromLocation, input.job.toLocation].filter(Boolean).join(" → ");
  for (const l of wrap(`Fahrzeugüberführung für ${input.customer}${route ? `, ${route}` : ""}, Auftrag vom ${formatDate(input.job.date)}`, RIGHT - LEFT - 50 * MM, 9.5)) {
    text(l, LEFT, y, { color: GREY });
    y -= 12;
  }
  y -= 10;

  // Angaben als zweispaltige Tabelle
  const labelW = 45 * MM;
  const valueW = RIGHT - LEFT - labelW;
  const driven = h.odometerKm != null && input.otherKm != null
    ? (h.kind === "delivery" ? h.odometerKm - input.otherKm : input.otherKm - h.odometerKm)
    : null;
  const km = (n: number) => `${n.toLocaleString("de-DE")} km`;
  const marks = h.noDamage ? [] : (parseDamageMarks(h.damageMarks) ?? []);
  const rows: [string, string][] = [
    ["Zeitpunkt", when(h.at)],
    ["Ort", h.place ?? "–"],
    ["Fahrzeug", h.vehicle ?? "–"],
    ["Kennzeichen", h.licensePlate ?? "–"],
    ...(h.vin ? [["FIN", h.vin] as [string, string]] : []),
    ["km-Stand", h.odometerKm != null
      ? `${km(h.odometerKm)}${driven != null && driven >= 0 ? ` (${km(driven)} ${h.kind === "delivery" ? "seit der Abholung" : "bis zur Übergabe"})` : ""}`
      : "–"],
    [h.fuel?.startsWith("Akku") ? "Akku" : "Tank", h.fuel?.replace(/^Akku /, "") ?? "–"],
    ...(h.keys != null ? [["Schlüssel", String(h.keys)] as [string, string]] : []),
    ["Beim Fahrzeug", h.items.length ? h.items.join(", ") : "–"],
    ["Schäden", h.noDamage ? "Keine sichtbaren Schäden"
      : [marks.length ? `${marks.length} ${marks.length === 1 ? "Stelle" : "Stellen"} in der Schadensskizze markiert` : null, h.damages].filter(Boolean).join("\n") || "–"],
    ...(h.conditions.length ? [["Sichtprüfung erschwert", h.conditions.join(", ")] as [string, string]] : []),
    ...(h.notes ? [["Bemerkungen", h.notes] as [string, string]] : []),
    ["Fotos", input.photos.length ? `${input.photos.length} im Anhang ab Seite 2` : "keine"],
  ];
  y -= 4;
  page.drawLine({ start: { x: LEFT, y: y + 12 }, end: { x: RIGHT, y: y + 12 }, thickness: 0.7, color: BLACK });
  for (const [k, v] of rows) {
    const ls = wrap(v, valueW, 9.5);
    if (y - ls.length * 12 < BOTTOM) newPage();
    text(k, LEFT, y, { color: GREY });
    ls.forEach((l, i) => text(l, LEFT + labelW, y - i * 12, { font: k === "Schäden" && !h.noDamage ? bold : regular }));
    y -= ls.length * 12 + 8;
    page.drawLine({ start: { x: LEFT, y: y + 10 }, end: { x: RIGHT, y: y + 10 }, thickness: 0.3, color: LINE });
  }

  // Schadensskizze: Zeichnung links, nummerierte Liste rechts daneben
  if (marks.length) {
    const scale = (72 * MM) / SKETCH.width;
    const sw = SKETCH.width * scale;
    const sh = SKETCH.height * scale;
    y -= 10;
    if (y - sh - 16 < BOTTOM) newPage();
    text("Schadensskizze", LEFT, y, { size: 11, font: bold });
    y -= 8;
    const top = y;
    for (const l of SKETCH_LABELS) {
      text(l.text, LEFT + l.x * scale, top - l.y * scale, { size: 6.5, color: GREY, align: l.anchor === "end" ? "right" : "left" });
    }
    for (const v of SKETCH_VIEWS) {
      const shapes = sketchShapes(v.key);
      const at = { x: LEFT + v.dx * scale, y: top - v.dy * scale, scale };
      page.drawSvgPath(shapes.body, { ...at, color: rgb(0.98, 0.98, 0.98), borderColor: GREY, borderWidth: 0.8 });
      for (const d of shapes.details) page.drawSvgPath(d, { ...at, borderColor: GREY, borderWidth: 0.5 });
    }
    for (const [i, m] of marks.entries()) {
      const cx = LEFT + m.x * scale;
      const cy = top - m.y * scale;
      page.drawCircle({ x: cx, y: cy, size: 6.2, color: m.before ? rgb(0.85, 0.47, 0.02) : rgb(0.86, 0.15, 0.15), borderColor: rgb(1, 1, 1), borderWidth: 0.8 });
      const n = String(i + 1);
      page.drawText(n, { x: cx - bold.widthOfTextAtSize(n, 7) / 2, y: cy - 2.4, size: 7, font: bold, color: rgb(1, 1, 1) });
    }
    let lx = LEFT + sw + 8 * MM;
    let ly = top - 6;
    const sketchPage = page;
    for (const [i, m] of marks.entries()) {
      const ls = wrap(damageLine(m, i), RIGHT - lx, 9);
      if (ly - ls.length * 11 < BOTTOM) {
        // Lange Liste: auf der nächsten Seite über die ganze Breite weiter
        newPage();
        lx = LEFT;
        ly = y;
      }
      ls.forEach((l, j) => text(l, lx, ly - j * 11, { size: 9 }));
      ly -= ls.length * 11 + 3;
    }
    y = page === sketchPage ? Math.min(top - sh, ly) - 6 : ly - 6;
  }

  // Unterschriften
  y -= 14;
  const sigH = 22 * MM;
  if (y - sigH - 40 < BOTTOM) newPage();
  text("Unterschriften", LEFT, y, { size: 11, font: bold });
  y -= 14;
  if (h.signedOnPaper) {
    text("Auf einem Papierprotokoll unterschrieben, das Foto davon liegt im Anhang.", LEFT, y);
    y -= 14;
  }
  const colW = (RIGHT - LEFT - 10 * MM) / 2;
  const signatures = [
    { label: counterpartLabel(h.kind), name: h.counterpartName, sig: h.counterpartSignature },
    { label: "Fahrer", name: h.driverName, sig: h.driverSignature },
  ];
  const lineY = y - sigH;
  for (const [i, s] of signatures.entries()) {
    const x = LEFT + i * (colW + 10 * MM);
    if (s.sig) {
      try {
        const img = await pdf.embedPng(Buffer.from(s.sig.replace(/^data:image\/png;base64,/, ""), "base64"));
        const scale = Math.min(colW / img.width, (sigH - 2) / img.height);
        page.drawImage(img, { x, y: lineY + 2, width: img.width * scale, height: img.height * scale });
      } catch {
        text("(Unterschrift nicht lesbar)", x, lineY + 8, { size: 8, color: GREY });
      }
    }
    page.drawLine({ start: { x, y: lineY }, end: { x: x + colW, y: lineY }, thickness: 0.6, color: BLACK });
    text(s.label, x, lineY - 11, { size: 8, color: GREY });
    if (s.name) text(s.name, x, lineY - 22, { size: 9.5 });
  }
  y = lineY - 40;
  const note = `Festgehalten ist der Zustand, der bei einer Sichtprüfung zu erkennen war. Abgeschlossen am ${h.completedAt ? when(h.completedAt) : "–"}.`;
  for (const l of wrap(note, RIGHT - LEFT, 8)) {
    if (y < BOTTOM) newPage();
    text(l, LEFT, y, { size: 8, color: GREY });
    y -= 10;
  }

  // Fotos: vier je Seite, mit Nummer, damit die Schadensangaben auf sie verweisen können
  const cellW = (RIGHT - LEFT - 8 * MM) / 2;
  const cellH = (A4.h - 20 * MM - BOTTOM - 2 * 14 - 8 * MM) / 2;
  for (const [i, p] of input.photos.entries()) {
    const slot = i % 4;
    if (slot === 0) {
      newPage();
      text(i === 0 ? `Fotos zum Protokoll ${kindLabel(h.kind)}` : `Fotos (Fortsetzung)`, LEFT, y, { size: 11, font: bold });
      y -= 8 * MM;
    }
    const col = slot % 2;
    const row = Math.floor(slot / 2);
    const x = LEFT + col * (cellW + 8 * MM);
    const top = y - row * (cellH + 14);
    text(`Foto ${i + 1}`, x, top - 10, { size: 9, font: bold });
    const boxTop = top - 16;
    const boxH = cellH - 16;
    let img: PDFImage | null = null;
    try {
      if (p.content && p.mimeType === "image/jpeg") img = await pdf.embedJpg(p.content);
      else if (p.content && p.mimeType === "image/png") img = await pdf.embedPng(p.content);
    } catch {
      img = null;
    }
    if (img) {
      const scale = Math.min(cellW / img.width, boxH / img.height);
      const w = img.width * scale;
      const hh = img.height * scale;
      page.drawImage(img, { x: x + (cellW - w) / 2, y: boxTop - hh, width: w, height: hh });
    } else {
      page.drawRectangle({ x, y: boxTop - boxH, width: cellW, height: boxH, borderColor: LINE, borderWidth: 0.6 });
      for (const [j, l] of wrap(`${p.name}: Dieses Format lässt sich nicht ins PDF übernehmen. Das Original liegt in der App.`, cellW - 8 * MM, 8.5).entries()) {
        text(l, x + 4 * MM, boxTop - boxH / 2 - j * 11, { size: 8.5, color: GREY });
      }
    }
  }

  return pdf.save();
}
