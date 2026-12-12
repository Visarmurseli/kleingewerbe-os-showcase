import { type IncomingEInvoice, parseEInvoice } from "@kos/core";
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString } from "pdf-lib";

const XML_NAMES = /^(factur-x|zugferd-invoice|ZUGFeRD-invoice|xrechnung)\.xml$/i;

/** Holt die eingebettete XML-Datei aus einem ZUGFeRD-/Factur-X-PDF. */
export async function extractEmbeddedXml(bytes: Uint8Array): Promise<string | null> {
  let pdf: PDFDocument;
  try {
    pdf = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true });
  } catch {
    return null;
  }
  const found: { name: string; xml: string }[] = [];
  const walk = (node: PDFDict | undefined, depth = 0) => {
    if (!node || depth > 10) return;
    const names = node.lookupMaybe(PDFName.of("Names"), PDFArray);
    if (names) {
      for (let i = 0; i + 1 < names.size(); i += 2) {
        const key = names.lookup(i);
        const name = key instanceof PDFString || key instanceof PDFHexString ? key.decodeText() : "";
        const spec = names.lookupMaybe(i + 1, PDFDict);
        const ef = spec?.lookupMaybe(PDFName.of("EF"), PDFDict);
        const stream = ef?.lookup(PDFName.of("F"));
        if (stream instanceof PDFRawStream && name.toLowerCase().endsWith(".xml")) {
          const data = decodePDFRawStream(stream).decode();
          found.push({ name, xml: new TextDecoder("utf-8").decode(data) });
        }
      }
    }
    const kids = node.lookupMaybe(PDFName.of("Kids"), PDFArray);
    if (kids) for (let i = 0; i < kids.size(); i++) walk(kids.lookupMaybe(i, PDFDict), depth + 1);
  };
  const namesDict = pdf.catalog.lookupMaybe(PDFName.of("Names"), PDFDict);
  walk(namesDict?.lookupMaybe(PDFName.of("EmbeddedFiles"), PDFDict));
  return (found.find((f) => XML_NAMES.test(f.name)) ?? found[0])?.xml ?? null;
}

/** Erkennt eine E-Rechnung in einer XML- oder PDF-Datei. Liefert null, wenn keine enthalten ist. */
export async function readEInvoice(content: Uint8Array, mimeType: string): Promise<{ data: IncomingEInvoice; source: "xml" | "pdf" } | { error: string } | null> {
  let xml: string | null = null;
  let source: "xml" | "pdf" = "xml";
  if (mimeType.includes("xml")) xml = new TextDecoder("utf-8").decode(content);
  else if (mimeType === "application/pdf") {
    xml = await extractEmbeddedXml(content);
    source = "pdf";
    if (!xml) return null;
  } else return null;
  try {
    return { data: parseEInvoice(xml), source };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "E-Rechnung konnte nicht gelesen werden." };
  }
}
