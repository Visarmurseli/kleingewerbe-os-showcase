import type { MetadataRoute } from "next";

/**
 * Damit „Zum Home-Bildschirm“ ein richtiges App-Symbol anlegt, das ohne Adressleiste öffnet und mit „Heute“ startet.
 * Offline geht damit nichts: dafür bräuchte die App HTTPS und einen Service Worker.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Kleingewerbe OS",
    short_name: "Kleingewerbe",
    description: "Kunden, Termine, Rechnungen und Buchhaltung in einer Software",
    lang: "de",
    start_url: "/heute",
    scope: "/",
    display: "standalone",
    background_color: "#f5f5f7",
    theme_color: "#f5f5f7",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Heute", url: "/heute" },
      { name: "Einsatz erfassen", url: "/einsaetze/neu" },
      { name: "Ausgabe erfassen", url: "/ausgaben/neu" },
    ],
  };
}
