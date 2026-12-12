import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { parseOdometerText } from "@kos/core";
import { eq } from "@kos/db";
import { receiptAiSettings } from "@kos/db/schema";
import { z } from "zod";
import { db } from "./db";
import { FUEL_LEVELS } from "./handover-labels";
import { isAiModel, kiError, ocrImage, recordUsage } from "./receipt-recognition";
import { open } from "./secret-box";

export type FuelLevel = (typeof FUEL_LEVELS)[number];

/** km-Stand (und mit KI auch Tank- oder Akkustand) aus einem Tachofoto */
export type OdometerReading = { source: "ki" | "text"; km: number | null; fuel: FuelLevel | null; charge: number | null; note?: string };

const KiOdometer = z.object({
  readable: z.boolean(),
  odometer_km: z.number().nullable(),
  fuel_level: z.enum(FUEL_LEVELS).nullable(),
  battery_percent: z.number().nullable(),
});

const SYSTEM = `Du liest das Foto eines Kombiinstruments (Tacho) im Auto ab.
- odometer_km: Gesamtkilometerstand (ODO) als ganze Zahl. Nicht die Tageskilometer (Trip), nicht die Reichweite.
- fuel_level: Tankanzeige auf die nächste Stufe gerundet: Reserve, 1/4, 1/2, 3/4 oder Voll. null bei Elektroautos oder wenn nicht zu sehen.
- battery_percent: Akkustand in Prozent bei Elektroautos, sonst null.
- readable: false, wenn das Foto keinen Tacho zeigt oder der km-Stand nicht sicher zu lesen ist.
Rate nicht: Was nicht sicher zu lesen ist, ist null.`;

const KI_MIME = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export async function recognizeOdometer(content: Buffer, mime: string, ctx: { organizationId: string; min: number | null; max: number | null }): Promise<OdometerReading> {
  let note: string | undefined;
  const [ai] = await db.select().from(receiptAiSettings).where(eq(receiptAiSettings.organizationId, ctx.organizationId));
  if (ai?.enabled && ai.apiKeyEnc && KI_MIME.has(mime) && content.length <= 5 * 1024 * 1024) {
    const r = await askClaude(content, mime, ai.model, open(ai.apiKeyEnc));
    await recordUsage(ctx.organizationId, { ok: "reading" in r, input: r.input, output: r.output, error: "error" in r ? r.error : undefined });
    if ("reading" in r) return r.reading;
    note = `KI-Erkennung ging nicht: ${r.error}`;
  }
  const text = await ocrImage(content, { whitelist: "0123456789.,:kmKM " });
  const km = parseOdometerText(text, { min: ctx.min, max: ctx.max });
  return { source: "text", km, fuel: null, charge: null, ...(note ? { note } : {}) };
}

type KiResult = { reading: OdometerReading; input: number; output: number } | { error: string; input?: number; output?: number };

async function askClaude(content: Buffer, mime: string, model: string, apiKey: string): Promise<KiResult> {
  const client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 1 });
  try {
    const res = await client.messages.parse({
      model: isAiModel(model) ? model : "claude-haiku-5-5",
      max_tokens: 512,
      system: SYSTEM,
      messages: [{
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: mime as "image/jpeg" | "image/png" | "image/webp" | "image/gif", data: content.toString("base64") } },
          { type: "text", text: "Lies den km-Stand und den Tank- oder Akkustand ab." },
        ],
      }],
      output_config: { format: zodOutputFormat(KiOdometer), effort: "low" },
    });
    const usage = { input: res.usage.input_tokens, output: res.usage.output_tokens };
    if (res.stop_reason === "refusal") return { error: "Die KI hat das Foto abgelehnt.", ...usage };
    const r = res.parsed_output;
    if (!r) return { error: "Die Antwort der KI ließ sich nicht lesen.", ...usage };
    const km = r.readable && r.odometer_km != null && Number.isInteger(r.odometer_km) && r.odometer_km >= 0 && r.odometer_km < 10_000_000 ? r.odometer_km : null;
    const charge = r.battery_percent != null && r.battery_percent >= 0 && r.battery_percent <= 100 ? Math.round(r.battery_percent) : null;
    return { reading: { source: "ki", km, fuel: charge != null ? null : r.fuel_level, charge }, ...usage };
  } catch (e) {
    return { error: kiError(e) };
  }
}
