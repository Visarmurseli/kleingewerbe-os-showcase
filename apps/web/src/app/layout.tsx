import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Kleingewerbe OS", template: "%s · Kleingewerbe OS" },
  description: "Kunden, Termine, Rechnungen und Buchhaltung in einer Software",
  applicationName: "Kleingewerbe OS",
  // Vom iPhone-Home-Bildschirm aus öffnet die App ohne Safari-Leisten (Symbol: app/apple-icon.png)
  appleWebApp: { capable: true, title: "Kleingewerbe", statusBarStyle: "default" },
  // Ältere iPhones (vor iOS 16.4) lesen nur diese Angabe, nicht das Manifest
  other: { "apple-mobile-web-app-capable": "yes" },
};

// cover: Tab-Leiste und Sheets reichen bis an den unteren Rand und halten mit env(safe-area-inset-*) Abstand zum Home-Balken
export const viewport: Viewport = {
  // Statusleiste auf dem iPhone passend zum Modus (Konzept v3, E1)
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f5f5f7" }, { media: "(prefers-color-scheme: dark)", color: "#111113" }],
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de">
      <body className="min-h-screen bg-canvas pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] text-fg antialiased">{children}</body>
    </html>
  );
}
