"use client";
import { createContext, type ReactNode, useContext } from "react";
import type { NavCount } from "@/lib/areas";

const Counts = createContext<NavCount[]>([]);

/** Zahlen für Seitenleiste und Reiter (z. B. neue Belege), einmal im App-Layout geladen. */
export function NavCountsProvider({ counts, children }: { counts: NavCount[]; children: ReactNode }) {
  return <Counts value={counts}>{children}</Counts>;
}

export const useNavCounts = () => useContext(Counts);
