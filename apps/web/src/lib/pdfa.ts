import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import { AFRelationship, type PDFDocument, PDFHexString, PDFName, PDFString } from "pdf-lib";

/**
 * Bausteine für PDF/A-3b und ZUGFeRD/Factur-X:
 * eingebettete Schrift (Inter, SIL OFL), sRGB-Farbprofil, XMP-Metadaten und die eingebettete Rechnungs-XML.
 * Die Dateien liegen in apps/web/assets/pdf (siehe README dort).
 */

const cache = new Map<string, Promise<Uint8Array>>();

/** Liest eine Datei aus apps/web/assets/pdf (Arbeitsverzeichnis ist apps/web, auch im Docker-Image). */
function asset(name: string): Promise<Uint8Array> {
  let p = cache.get(name);
  if (!p) {
    p = readFile(path.join(process.cwd(), "assets", "pdf", name)).then((b) => new Uint8Array(b));
    p.catch(() => cache.delete(name));
    cache.set(name, p);
  }
  return p;
}

/** Bettet Inter (normal und halbfett) ein. PDF/A verlangt eingebettete Schriften; die Dateien sind schon verkleinert (README). */
export async function embedInter(pdf: PDFDocument) {
  pdf.registerFontkit(fontkit);
  const [regular, bold] = await Promise.all([asset("Inter-Regular.ttf"), asset("Inter-SemiBold.ttf")]);
  return {
    regular: await pdf.embedFont(regular, { subset: false }),
    bold: await pdf.embedFont(bold, { subset: false }),
  };
}

export type PdfAMeta = {
  title: string;
  author: string;
  subject: string;
  keywords: string[];
};

export type FacturX = {
  /** CII-XML im Profil EN 16931 */
  xml: string;
};

const xmlEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Datum ohne Millisekunden, damit Info-Dictionary und XMP sekundengenau übereinstimmen. */
const isoSeconds = (d: Date) => `${d.toISOString().slice(0, 19)}Z`;

const PRODUCER = "Kleingewerbe OS";

function xmp(meta: PdfAMeta, now: Date, facturX: boolean) {
  const t = isoSeconds(now);
  const fx = facturX
    ? `
  <rdf:Description rdf:about="" xmlns:pdfaExtension="http://www.aiim.org/pdfa/ns/extension/" xmlns:pdfaSchema="http://www.aiim.org/pdfa/ns/schema#" xmlns:pdfaProperty="http://www.aiim.org/pdfa/ns/property#">
   <pdfaExtension:schemas>
    <rdf:Bag>
     <rdf:li rdf:parseType="Resource">
      <pdfaSchema:schema>Factur-X PDFA Extension Schema</pdfaSchema:schema>
      <pdfaSchema:namespaceURI>urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#</pdfaSchema:namespaceURI>
      <pdfaSchema:prefix>fx</pdfaSchema:prefix>
      <pdfaSchema:property>
       <rdf:Seq>
        <rdf:li rdf:parseType="Resource"><pdfaProperty:name>DocumentFileName</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>name of the embedded XML invoice file</pdfaProperty:description></rdf:li>
        <rdf:li rdf:parseType="Resource"><pdfaProperty:name>DocumentType</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>INVOICE</pdfaProperty:description></rdf:li>
        <rdf:li rdf:parseType="Resource"><pdfaProperty:name>Version</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>The actual version of the Factur-X XML schema</pdfaProperty:description></rdf:li>
        <rdf:li rdf:parseType="Resource"><pdfaProperty:name>ConformanceLevel</pdfaProperty:name><pdfaProperty:valueType>Text</pdfaProperty:valueType><pdfaProperty:category>external</pdfaProperty:category><pdfaProperty:description>The conformance level of the embedded Factur-X data</pdfaProperty:description></rdf:li>
       </rdf:Seq>
      </pdfaSchema:property>
     </rdf:li>
    </rdf:Bag>
   </pdfaExtension:schemas>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:fx="urn:factur-x:pdfa:CrossIndustryDocument:invoice:1p0#">
   <fx:DocumentType>INVOICE</fx:DocumentType>
   <fx:DocumentFileName>factur-x.xml</fx:DocumentFileName>
   <fx:Version>1.0</fx:Version>
   <fx:ConformanceLevel>EN 16931</fx:ConformanceLevel>
  </rdf:Description>`
    : "";
  return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
   <pdfaid:part>3</pdfaid:part>
   <pdfaid:conformance>B</pdfaid:conformance>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
   <dc:format>application/pdf</dc:format>
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(meta.title)}</rdf:li></rdf:Alt></dc:title>
   <dc:creator><rdf:Seq><rdf:li>${xmlEsc(meta.author)}</rdf:li></rdf:Seq></dc:creator>
   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">${xmlEsc(meta.subject)}</rdf:li></rdf:Alt></dc:description>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:pdf="http://ns.adobe.com/pdf/1.3/">
   <pdf:Producer>${PRODUCER}</pdf:Producer>
   <pdf:Keywords>${xmlEsc(meta.keywords.join(" "))}</pdf:Keywords>
  </rdf:Description>
  <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
   <xmp:CreatorTool>${PRODUCER}</xmp:CreatorTool>
   <xmp:CreateDate>${t}</xmp:CreateDate>
   <xmp:ModifyDate>${t}</xmp:ModifyDate>
   <xmp:MetadataDate>${t}</xmp:MetadataDate>
  </rdf:Description>${fx}
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}

/**
 * Macht aus dem fertig gezeichneten Dokument ein PDF/A-3b und bettet optional die ZUGFeRD-XML ein
 * (Dateiname factur-x.xml, Beziehung „Alternative“, Profil EN 16931).
 * Voraussetzung: Es wurden nur eingebettete Schriften (embedInter) und keine Transparenz verwendet.
 */
export async function finishPdfA(pdf: PDFDocument, meta: PdfAMeta, facturX?: FacturX) {
  const now = new Date(Math.floor(Date.now() / 1000) * 1000);
  pdf.setTitle(meta.title, { showInWindowTitleBar: true });
  pdf.setAuthor(meta.author);
  pdf.setSubject(meta.subject);
  pdf.setKeywords(meta.keywords);
  pdf.setCreator(PRODUCER);
  pdf.setProducer(PRODUCER);
  pdf.setCreationDate(now);
  pdf.setModificationDate(now);

  const ctx = pdf.context;
  const icc = await asset("sRGB_IEC61966_2_1.icc");
  const profile = ctx.register(ctx.flateStream(icc, { N: 3 }));
  const intent = ctx.register(ctx.obj({
    Type: "OutputIntent",
    S: "GTS_PDFA1",
    OutputConditionIdentifier: PDFString.of("sRGB IEC61966-2.1"),
    Info: PDFString.of("sRGB IEC61966-2.1"),
    DestOutputProfile: profile,
  }));
  pdf.catalog.set(PDFName.of("OutputIntents"), ctx.obj([intent]));

  if (facturX) {
    await pdf.attach(new TextEncoder().encode(facturX.xml), "factur-x.xml", {
      mimeType: "text/xml",
      description: "Rechnungsdaten (ZUGFeRD/Factur-X, Profil EN 16931)",
      creationDate: now,
      modificationDate: now,
      afRelationship: AFRelationship.Alternative,
    });
  }

  const metadata = ctx.register(ctx.stream(new TextEncoder().encode(xmp(meta, now, Boolean(facturX))), { Type: "Metadata", Subtype: "XML" }));
  pdf.catalog.set(PDFName.of("Metadata"), metadata);

  // PDF/A verlangt eine Dokument-ID im Trailer.
  const id = PDFHexString.of(createHash("md5").update(`${meta.title}|${now.toISOString()}`).digest("hex"));
  ctx.trailerInfo.ID = ctx.obj([id, id]);
}
