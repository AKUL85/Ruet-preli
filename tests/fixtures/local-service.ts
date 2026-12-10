import { globSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { unstable_dev } from "wrangler";

export function launchLocal(directory: string) {
  return unstable_dev("src/index.ts", {
    config: "wrangler.jsonc", local: true, persist: true, persistTo: directory,
    ip: "127.0.0.1", port: 0, inspectorPort: 0, logLevel: "error",
    experimental: { disableExperimentalWarning: true, disableDevRegistry: true },
  });
}

export function findSessionFile(directory: string, session: string): string | undefined {
  for (const path of globSync("**/*.sqlite", { cwd: directory })) {
    const file = join(directory, path);
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE name='session'").get()
        && db.prepare("SELECT 1 FROM session WHERE session_id=?").get(session)) return file;
    } finally { db.close(); }
  }
}

export async function localService() {
  const directory = mkdtempSync(join(tmpdir(),"night-watch-qa-"));
  try {
    let worker = await launchLocal(directory);
    return {
      directory,
      post: (wire: string, signal?: AbortSignal) => worker.fetch("/decide", {
        method:"POST", headers:{"content-type":"application/json"}, body:wire, ...(signal ? {signal} : {}),
      }),
      async restart() { await worker.stop(); worker = await launchLocal(directory); },
      async close() { try { await worker.stop(); } finally { rmSync(directory,{recursive:true,force:true}); } },
    };
  } catch (error) { rmSync(directory,{recursive:true,force:true}); throw error; }
}
