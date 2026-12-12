import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

const handler = toNextJsHandler(auth);

/**
 * Better Auth zählt Anmeldeversuche je IP-Adresse aus X-Forwarded-For. Ohne vorgeschalteten Proxy übernimmt Next.js
 * einen mitgeschickten Kopf unverändert, ein Angreifer könnte sich also bei jedem Versuch als neue Adresse ausgeben.
 * Deshalb verwirft die App die Köpfe, außer KOS_TRUST_PROXY=1 sagt, dass ein eigener Proxy (Caddy auf dem Server)
 * sie setzt. Ohne Adresse teilen sich alle Geräte einen Zähler je Anmeldeweg (Sicherheitskonzept H1).
 */
function withoutClientIpHeaders(req: Request): Request {
  if (process.env.KOS_TRUST_PROXY === "1") return req;
  if (!req.headers.has("x-forwarded-for") && !req.headers.has("x-real-ip")) return req;
  const headers = new Headers(req.headers);
  headers.delete("x-forwarded-for");
  headers.delete("x-real-ip");
  return new Request(req, { headers });
}

export const GET = (req: Request) => handler.GET(withoutClientIpHeaders(req));
export const POST = (req: Request) => handler.POST(withoutClientIpHeaders(req));
