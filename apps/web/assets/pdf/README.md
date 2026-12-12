# Bausteine für PDF/A-3 und ZUGFeRD

Diese Dateien braucht `src/lib/pdfa.ts`, damit Rechnungen als PDF/A-3b mit eingebetteter E-Rechnung (ZUGFeRD/Factur-X) entstehen.
PDF/A verlangt eingebettete Schriften und ein Farbprofil; die Standardschriften (Helvetica) reichen dafür nicht.

| Datei | Herkunft | Lizenz |
| --- | --- | --- |
| `Inter-Regular.ttf`, `Inter-SemiBold.ttf` | Inter von Rasmus Andersson, aus dem npm-Paket `@expo-google-fonts/inter` 0.4.2, auf lateinische Zeichen verkleinert (siehe unten) | SIL Open Font License 1.1, siehe `Inter-OFL.txt` |
| `sRGB_IEC61966_2_1.icc` | sRGB-Farbprofil aus dem npm-Paket `pdfkit` 0.21.0 (`js/data/sRGB_IEC61966_2_1.icc`) | MIT (pdfkit) |

Next.js nimmt den Ordner beim Build automatisch in die Standalone-Ausgabe (und damit ins Docker-Image) auf, weil `pdfa.ts` ihn über `process.cwd()/assets/pdf` liest.

## Schrift verkleinern

Die Schriften sind vorab mit fonttools auf lateinische Zeichen (Deutsch, Westeuropa, Osteuropa, Albanisch, Türkisch) reduziert.
So bleibt jede Rechnung bei rund 60 KB, und pdf-lib muss nicht selbst verkleinern (`subset: true` verliert bei Inter Zeichen).
Zeichen außerhalb dieser Auswahl ersetzt `invoice-pdf.ts` durch „?“.

```sh
pyftsubset Inter-Regular.ttf --output-file=Inter-Regular.ttf \
  --unicodes="U+0020-007E,U+00A0-017F,U+0218-021B,U+2010-2027,U+2030,U+2039-203A,U+20AC,U+2122,U+2190-2193,U+2212" \
  --layout-features="kern" --no-hinting --name-IDs='*' --name-languages='*' --notdef-outline
```

Für `Inter-SemiBold.ttf` genauso.
