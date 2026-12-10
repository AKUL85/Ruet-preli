import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";
import { Log, LogLevel, Miniflare, type MiniflareOptions } from "miniflare";

const settings = JSON.parse(readFileSync("wrangler.jsonc", "utf8"));
const binding = settings.durable_objects.bindings[0];

async function options(path: string, revision: string): Promise<MiniflareOptions> {
  const bundle = await build({ entryPoints: ["tests/fixtures/audit-worker.ts"], bundle: true,
    external: ["cloudflare:*", "node:*"], platform: "neutral", format: "esm", target: "es2024",
    define: { auditBuild: JSON.stringify(revision) }, write: false });
  return {
    workers: [{ config: {
      name: settings.name, compatibilityDate: settings.compatibility_date,
      compatibilityFlags: settings.compatibility_flags, exports: settings.exports,
      manifest: { mainModule: "audit.mjs", modules: { "audit.mjs": { type: "esm", contents: bundle.outputFiles[0]!.text } } },
      env: { [binding.name]: { type: "durable-object", worker: settings.name, exportName: binding.class_name } },
    } }],
    host: "127.0.0.1", port: 0, cf: false, resourcePersistencePath: path,
    log: new Log(LogLevel.ERROR), handleStructuredLogs() {}, unsafeInspectDurableObjects: true,
  };
}

interface AuditNamespace {
  getByName(session: string): { auditSnapshot(): Promise<{ build: string; sqlCalls: number; databaseBytes: number }> };
}

export async function auditRuntime() {
  const directory = mkdtempSync(join(tmpdir(), "nw-runtime-"));
  const mf = new Miniflare(await options(directory, "A"));
  try {
    let url = await mf.ready;
    return {
      health: (signal?: AbortSignal) => fetch(new URL("/health", url), signal ? {signal} : {}),
      post: (event: unknown, signal?: AbortSignal) => fetch(new URL("/decide", url), {
        method: "POST", body: JSON.stringify(event), ...(signal ? { signal } : {}),
      }),
      async snapshot(id: string) {
        const ns = await mf.getDurableObjectNamespace(binding.name) as unknown as AuditNamespace;
        return ns.getByName(id).auditSnapshot();
      },
      storage: (name: string) => mf.unsafeGetDurableObjectStorage(settings.name, binding.class_name, { name }),
      evict: (name: string) => mf.unsafeEvictDurableObject(settings.name, binding.class_name, { name }),
      async roll() { await mf.setOptions(await options(directory, "B")); url = await mf.ready; },
      async close() { try { await mf.dispose(); } finally { rmSync(directory, { recursive: true, force: true }); } },
    };
  } catch (error) { await mf.dispose(); rmSync(directory, { recursive: true, force: true }); throw error; }
}
