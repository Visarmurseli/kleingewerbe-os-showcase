// Installierte Version: Start.cmd liest den Git-Stand und gibt ihn als Umgebungsvariable an den Container.
const startedAt = new Date();

export type AppVersion = { commit: string | null; date: Date | null; startedAt: Date };

export function appVersion(env: Record<string, string | undefined> = process.env): AppVersion {
  const commit = env.KOS_VERSION?.trim() ?? "";
  const raw = env.KOS_VERSION_DATE?.trim() ?? "";
  const date = raw ? new Date(raw) : null;
  return {
    commit: /^[0-9a-f]{4,40}$/.test(commit) ? commit : null,
    date: date && !Number.isNaN(date.getTime()) ? date : null,
    startedAt,
  };
}
