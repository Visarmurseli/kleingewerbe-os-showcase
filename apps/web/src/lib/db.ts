import { createDb } from "@kos/db";

const globalForDb = globalThis as unknown as { kosDb?: ReturnType<typeof createDb> };

/** Eine Datenbankverbindung pro Prozess (auch bei Hot Reload in der Entwicklung). */
export const db = globalForDb.kosDb ?? createDb();
if (process.env.NODE_ENV !== "production") globalForDb.kosDb = db;
