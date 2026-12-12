import path from "node:path";
import type { NextConfig } from "next";

// Dateien der Texterkennung (Belegfoto unter Ausgaben, Tachofoto im Übergabeprotokoll)
const OCR_FILES = [
  "./node_modules/@tesseract.js-data/deu/4.0.0_best_int/**",
  "../../node_modules/.pnpm/tesseract.js@*/node_modules/tesseract.js-core/{package.json,index.js,tesseract-core*}",
  "../../node_modules/.pnpm/tesseract.js@*/node_modules/{wasm-feature-detect,regenerator-runtime,is-url,bmp-js,zlibjs,idb-keyval}/**",
  "../../node_modules/.pnpm/tesseract.js@*/node_modules/tesseract.js/src/**",
];

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(import.meta.dirname, "../.."),
  transpilePackages: ["@kos/core", "@kos/db"],
  // Texterkennung startet einen eigenen Worker-Thread aus ihrem Paketordner; gebündelt fände sie ihn nicht.
  serverExternalPackages: ["tesseract.js", "tesseract.js-core"],
  // Die Texterkennung lädt Sprachdaten per Pfad und ihr Worker-Thread seine Pakete erst zur Laufzeit.
  // Die Ablaufverfolgung für das Docker-Image sieht das nicht, deshalb ausdrücklich mitnehmen.
  outputFileTracingIncludes: { "/ausgaben/**": OCR_FILES, "/einsaetze/**": OCR_FILES },
  // Uploads per Server Action: je Datei bis 25 MB, zusammen bis 50 MB (lib/upload-limits.ts), plus Formularfelder.
  experimental: { serverActions: { bodySizeLimit: "55mb" } },
  poweredByHeader: false,
  // Grundschutz für alle Seiten: nicht in fremde Seiten einbetten (Clickjacking), keine MIME-Raterei,
  // keine vollständigen Adressen an fremde Seiten, Kamera nur für die eigene Seite (Belegfotos).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
        ],
      },
    ];
  },
};

export default config;
