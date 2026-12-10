export const maxBodyBytes = 1024 * 1024;
export const maxJsonDepth = 96;

export class InputLimit extends Error {}

// Bound the streamed bytes even when Content-Length is missing or understated.
export async function readBody(request: Request, signal: AbortSignal): Promise<string> {
  if (Number(request.headers.get("content-length")) > maxBodyBytes) throw new InputLimit();
  if (!request.body) return "";
  const reader = request.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
  let bytes = 0;
  let result = "";
  try {
    for (;;) {
      signal.throwIfAborted();
      const chunk = await reader.read();
      signal.throwIfAborted();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > maxBodyBytes) { cancel(); throw new InputLimit(); }
      try { result += decoder.decode(chunk.value, { stream: true }); }
      catch { throw new SyntaxError("Invalid UTF-8"); }
    }
    try { return result + decoder.decode(); }
    catch { throw new SyntaxError("Invalid UTF-8"); }
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

// JSON.parse with a numeric reviver and replay canonicalization traverse nested
// objects recursively. Count containers iteratively before either operation.
export function boundJsonStructure(text: string): void {
  let depth = 0, separators = 0, quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{" || c === "[") {
      if (++depth > maxJsonDepth) throw new InputLimit();
    } else if (c === "}" || c === "]") depth--;
    else if (c === "," && ++separators > 32768) throw new InputLimit();
  }
}
