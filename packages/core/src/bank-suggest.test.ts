import { describe, expect, it } from "vitest";
import { type Match, type MatchCandidate, matchTransaction, type OpenTransaction, suggestMatches } from "./bank";

/** Die bisherige, einfache Fassung: jeder Umsatz gegen alle Kandidaten. Dient als Maßstab für die schnelle Fassung. */
function suggestNaive(open: OpenTransaction[], candidates: MatchCandidate[]): Map<string, Match> {
  const dayDiff = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;
  const out = new Map<string, Match>();
  const used = new Set<string>();
  const remaining = new Map(candidates.filter((c) => c.kind === "invoice").map((c) => [c.id, c.amountCents]));
  for (const t of [...open].sort((a, b) => a.bookingDate.localeCompare(b.bookingDate))) {
    const pool = candidates
      .filter((c) => !used.has(c.id))
      .filter((c) => c.kind === "invoice" || !c.date || dayDiff(c.date, t.bookingDate) <= 14)
      .map((c) => (c.kind === "invoice" ? { ...c, amountCents: remaining.get(c.id) ?? 0 } : c))
      .filter((c) => c.amountCents > 0);
    const m = matchTransaction({ ...t, purpose: t.purpose ?? "" }, pool);
    if (!m) continue;
    out.set(t.id, m);
    if (m.candidate.kind === "invoice") {
      const left = (remaining.get(m.candidate.id) ?? 0) - Math.abs(t.amountCents);
      remaining.set(m.candidate.id, left);
      if (left <= 0) used.add(m.candidate.id);
    } else used.add(m.candidate.id);
  }
  return out;
}

const tx = (id: string, bookingDate: string, amountCents: number, purpose = "", counterparty: string | null = null): OpenTransaction =>
  ({ id, bookingDate, amountCents, purpose, counterparty, counterpartyIban: null });

describe("Vorschläge für Kontoumsätze", () => {
  it("ordnet einen Eingang der offenen Gutschrift eines Auftraggebers zu", () => {
    const gs: MatchCandidate = { kind: "income", id: "i1", amountCents: 45000, reference: "GS-2026-117", name: "Überführungsdienst Nord GmbH", date: null };
    const s = suggestMatches([tx("a", "2026-12-02", 45000, "Gutschrift GS-2026-117 November", "Ueberfuehrungsdienst Nord GmbH")], [gs]);
    expect(s.get("a")?.candidate.id).toBe("i1");
    expect(s.get("a")?.confidence).toBe("sicher");
    // Abbuchungen passen nie zu Einnahmen
    expect(suggestMatches([tx("b", "2026-12-02", -45000, "GS-2026-117")], [gs]).size).toBe(0);
  });

  it("eingegangene Einnahmen nur innerhalb von 14 Tagen", () => {
    const cash: MatchCandidate = { kind: "income", id: "i2", amountCents: 8000, reference: null, name: "Max Muster", date: "2026-11-01" };
    expect(suggestMatches([tx("a", "2026-11-10", 8000, "Kurierfahrt", "Max Muster")], [cash]).size).toBe(1);
    expect(suggestMatches([tx("a", "2026-12-10", 8000, "Kurierfahrt", "Max Muster")], [cash]).size).toBe(0);
  });

  it("vergibt eine Ausgabe nur einmal, an den ältesten passenden Umsatz", () => {
    const exp: MatchCandidate = { kind: "expense", id: "e1", amountCents: 2990, reference: null, name: "Deutsche Bahn", date: null };
    const s = suggestMatches([tx("b", "2026-12-03", -2990, "", "DB Fernverkehr"), tx("a", "2026-12-01", -2990, "", "DB Fernverkehr")], [exp]);
    expect([...s.keys()]).toEqual(["a"]);
  });

  it("erfasste Zahlungen und bezahlte Ausgaben nur innerhalb von 14 Tagen", () => {
    const pay: MatchCandidate = { kind: "payment", id: "p1", amountCents: 33000, reference: "RE-2026-0001", name: "Autohaus Süd GmbH", date: "2026-11-01" };
    expect(suggestMatches([tx("a", "2026-11-15", 33000)], [pay]).size).toBe(1);
    expect(suggestMatches([tx("a", "2026-11-16", 33000)], [pay]).size).toBe(0);
  });

  it("Teilzahlungen verringern den offenen Rest der Rechnung", () => {
    const inv: MatchCandidate = { kind: "invoice", id: "r1", amountCents: 50000, reference: "RE-2026-0007", name: "Autohaus Süd GmbH" };
    const s = suggestMatches([tx("a", "2026-12-01", 20000, "RE-2026-0007 Teil 1"), tx("b", "2026-12-02", 30000, "RE-2026-0007 Rest")], [inv]);
    expect(s.get("a")?.reasons).toContain("Teilzahlung");
    expect(s.get("b")?.reasons).toContain("Betrag stimmt");
  });

  it("liefert dasselbe wie die einfache Fassung, auch bei vielen Umsätzen", () => {
    // Zufällige, aber feste Daten (mulberry32)
    let seed = 42;
    const rnd = (n: number) => {
      seed = (seed + 0x6d2b79f5) | 0;
      let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return Math.floor((((x ^ (x >>> 14)) >>> 0) / 4294967296) * n);
    };
    const date = () => `2026-${String(1 + rnd(12)).padStart(2, "0")}-${String(1 + rnd(28)).padStart(2, "0")}`;
    const amounts = Array.from({ length: 40 }, (_, i) => 990 + i * 1250);
    const names = ["Autohaus Süd GmbH", "Mobility Leasing GmbH", "Deutsche Bahn", "Telekom Deutschland", null];
    const candidates: MatchCandidate[] = [];
    for (let i = 0; i < 60; i++) candidates.push({ kind: "invoice", id: `r${i}`, amountCents: amounts[rnd(40)]!, reference: `RE-2026-${String(i + 1).padStart(4, "0")}`, name: names[rnd(2)]! });
    for (let i = 0; i < 300; i++) candidates.push({ kind: "payment", id: `p${i}`, amountCents: amounts[rnd(40)]!, reference: `RE-2025-${String(i + 1).padStart(4, "0")}`, name: names[rnd(2)]!, date: date() });
    for (let i = 0; i < 300; i++) candidates.push({ kind: "expense", id: `e${i}`, amountCents: amounts[rnd(40)]!, reference: rnd(3) ? null : `B-${i}`, name: names[2 + rnd(3)] ?? null, date: rnd(4) ? date() : null });
    const open: OpenTransaction[] = [];
    for (let i = 0; i < 800; i++) {
      const incoming = rnd(2) === 0;
      const ref = rnd(3) === 0 ? `RE-2026-${String(1 + rnd(70)).padStart(4, "0")}` : rnd(3) === 0 ? `B-${rnd(300)}` : "";
      open.push(tx(`t${i}`, date(), (incoming ? 1 : -1) * (rnd(5) ? amounts[rnd(40)]! : 1 + rnd(60000)), ref ? `Zahlung ${ref}` : "Kartenzahlung", names[rnd(5)] ?? null));
    }
    const fast = suggestMatches(open, candidates);
    const naive = suggestNaive(open, candidates);
    // Die Daten sollen alle Arten von Treffern enthalten, sonst prüft der Vergleich wenig.
    expect(new Set([...fast.values()].map((m) => m.candidate.kind))).toEqual(new Set(["invoice", "payment", "expense"]));
    expect(fast.size).toBeGreaterThan(20);
    expect([...fast.entries()]).toEqual([...naive.entries()]);
  });
});
