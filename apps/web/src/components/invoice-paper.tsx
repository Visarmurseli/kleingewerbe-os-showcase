import { formatEuro } from "@kos/core";
import type { CSSProperties, ReactNode } from "react";
import QRCode from "qrcode";
import {
  buyerLines, closingParagraphs, type DocumentInput, documentHeading, epcFor, footerColumns, infoRows, introText, quantityText,
  senderLine, showsVat, sumRows,
} from "@/lib/document-text";

/*
 * Erste Seite eines Dokuments als HTML, im Layout des PDFs (DIN 5008, Form B, siehe lib/invoice-pdf.ts).
 * Alle Maße in Millimetern relativ zur Breite (210 mm = 100cqw), so passt die Seite in jede Breite.
 * Texte kommen aus lib/document-text.ts, derselben Quelle wie das PDF. Das Papier bleibt immer weiß.
 */

const mm = (n: number) => `calc(var(--mm) * ${n})`;
/** Punkt in Millimeter, wie im PDF (72 pt = 25,4 mm) */
const pt = (n: number) => mm(n * 0.3528);
/** Oberkante eines Texts, dessen Grundlinie im PDF y mm unter dem Seitenrand liegt */
const fromBaseline = (y: number, size: number) => mm(y - size * 0.3528 * 0.8);

const GREY = "#6b6b6b";
const LINE = "#cccccc";

function Text({ y, size, left, right, bold, grey, children }: { y: number; size: number; left?: number; right?: number; bold?: boolean; grey?: boolean; children: ReactNode }) {
  return (
    <span className="absolute whitespace-nowrap leading-none" style={{
      top: fromBaseline(y, size), left: left != null ? mm(left) : undefined, right: right != null ? mm(right) : undefined,
      fontSize: pt(size), fontWeight: bold ? 600 : undefined, color: grey ? GREY : undefined,
    }}>{children}</span>
  );
}

/** GiroCode als SVG, wie im PDF aus einzelnen Rechtecken mit zwei Modulen Ruhezone */
function Qr({ payload }: { payload: string }) {
  const { modules } = QRCode.create(payload, { errorCorrectionLevel: "M" });
  const n = modules.size;
  let d = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (modules.get(r, c)) d += `M${c + 2} ${r + 2}h1v1h-1z`;
  return <svg viewBox={`0 0 ${n + 4} ${n + 4}`} className="block size-full" aria-hidden="true" shapeRendering="crispEdges"><path d={d} fill="#000" /></svg>;
}

export function InvoicePaper({ input, className = "" }: { input: DocumentInput; className?: string }) {
  const s = input.snapshot;
  const seller = s.seller;
  const vat = showsVat(input);
  const epc = epcFor(input);
  // Spalten der Positionen in mm ab dem linken Rand (25 mm): Pos., Beschreibung, Menge, Einzelpreis, Gesamt
  const cols = `${mm(10)} ${mm(80)} ${mm(22)} ${mm(28)} ${mm(25)}`;

  return (
    <div data-paper className={`@container aspect-[210/297] overflow-hidden bg-white text-[#1a1a1a] ${className}`}>
      <div className="relative size-full" style={{ "--mm": "calc(100cqw / 210)", fontSize: pt(9.5) } as CSSProperties}>
        {input.draft && (
          <span aria-hidden="true" className="absolute origin-bottom-left font-semibold leading-none text-[#e6e6e6] opacity-60"
            style={{ left: mm(55), top: fromBaseline(207, 96), fontSize: pt(96), rotate: "-35deg" }}>ENTWURF</span>
        )}

        <Text y={20} size={16} right={20} bold>{seller.name}</Text>
        {seller.ownerName && <Text y={26} size={9} right={20} grey>Inhaber: {seller.ownerName}</Text>}
        <Text y={50} size={7} left={25} grey>{senderLine(seller)}</Text>
        {buyerLines(s.buyer).map((l, i) => <Text key={i} y={60 + i * 12 * 0.3528} size={10} left={25}>{l}</Text>)}
        {infoRows(input).map(([k, v], i) => (
          <div key={k}>
            <Text y={50 + i * 13 * 0.3528} size={8.5} left={125} grey>{k}</Text>
            <Text y={50 + i * 13 * 0.3528} size={8.5} right={20}>{v}</Text>
          </div>
        ))}

        {/* Inhalt ab der Überschrift bis über die Fußzeile; was nicht auf Seite 1 passt, steht im PDF auf Seite 2 */}
        <div className="absolute overflow-hidden" style={{ top: fromBaseline(103, 14), left: mm(25), right: mm(20), bottom: mm(44) }}>
          <p className="font-semibold leading-none" style={{ fontSize: pt(14) }}>{documentHeading(input)}</p>
          <p className="whitespace-pre-line" style={{ marginTop: pt(10), lineHeight: pt(13) }}>{introText(input)}</p>

          <div className="grid items-start" style={{ gridTemplateColumns: cols, marginTop: pt(10), lineHeight: pt(12) }}>
            {["Pos.", "Beschreibung", "Menge", "Einzelpreis", "Gesamt"].map((h, i) => (
              <span key={h} className={`font-semibold ${i >= 2 ? "text-right" : ""}`} style={{ fontSize: pt(8), paddingBottom: pt(4), borderBottom: `${pt(0.7)} solid #1a1a1a` }}>{h}</span>
            ))}
            {input.lines.map((l) => {
              const [first, ...rest] = l.description.split("\n");
              const cell: CSSProperties = { paddingTop: pt(6), paddingBottom: pt(5), borderBottom: `${pt(0.3)} solid ${LINE}` };
              return (
                <div key={l.position} className="contents">
                  <span style={cell}>{l.position}</span>
                  <span style={{ ...cell, paddingRight: mm(4) }}>
                    {first}
                    {rest.map((r, i) => <span key={i} className="block" style={{ fontSize: pt(8.5), color: GREY }}>{r}</span>)}
                  </span>
                  <span className="text-right" style={cell}>{quantityText(l)}</span>
                  <span className="text-right" style={cell}>{formatEuro(l.unitPriceNetCents)}</span>
                  <span className="text-right" style={cell}>
                    {formatEuro(l.lineNetCents)}
                    {vat && <span className="block" style={{ fontSize: pt(7), color: GREY }}>{l.vatRate} %</span>}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex items-start justify-between" style={{ marginTop: pt(10) }}>
            {epc ? (
              <div>
                <div style={{ width: mm(26), height: mm(26), marginLeft: pt(-2) }}><Qr payload={epc} /></div>
                <p style={{ fontSize: pt(7), color: GREY, marginTop: pt(2) }}>GiroCode: mit der Banking-App scannen und bezahlen</p>
              </div>
            ) : <span />}
            <dl className="grid" style={{ width: mm(55), gridTemplateColumns: "1fr auto", rowGap: pt(4) }}>
              {sumRows(input).map(([k, v, strong]) => (
                <div key={k} className="contents" style={{ fontSize: strong ? pt(10.5) : undefined, fontWeight: strong ? 600 : undefined }}>
                  <dt>{k}</dt>
                  <dd className="text-right">{v}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div style={{ marginTop: pt(10), lineHeight: pt(13) }}>
            {closingParagraphs(input).map((p, i) => <p key={i} className="whitespace-pre-line" style={{ marginBottom: pt(5) }}>{p}</p>)}
          </div>
        </div>

        <div className="absolute" style={{ top: mm(265), left: mm(25), right: mm(20), borderTop: `${pt(0.5)} solid ${LINE}` }} />
        <div className="absolute grid grid-cols-3" style={{ top: fromBaseline(269, 7), left: mm(25), right: mm(20), fontSize: pt(7), lineHeight: pt(9), color: GREY }}>
          {footerColumns(seller).map((col, i) => <div key={i}>{col.map((l) => <p key={l} className="truncate">{l}</p>)}</div>)}
        </div>
        <Text y={287} size={7} right={20} grey>Seite 1</Text>
      </div>
    </div>
  );
}
