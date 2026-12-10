import { decisionBudgetMs, gatewayBudgetMs } from "../sequencing/deadline";
import { errorResponse } from "../api/responses";
import { RequestLog } from "../observability/request";
import { validateEnvelope } from "../validation/event";
import { boundJsonStructure, InputLimit, readBody } from "../validation/request-body";
import { decodeBody } from "../validation/wire-json";
import type { EventEnvelope } from "../types/events";

interface GatewayBindings {
  SESSIONS: {
    getByName(name: string): { decide(event: EventEnvelope, payload: string | undefined, replyBy: number): Promise<Response> };
  };
}

export async function handleRequest(request: Request, env: GatewayBindings): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname !== "/health" && pathname !== "/decide") return new Response(null, { status: 404 });
  const allowed = pathname === "/health" ? "GET" : "POST";
  if (request.method !== allowed) return new Response(null, { status: 405, headers: { Allow: allowed } });

  const start = Date.now();
  const log = new RequestLog();
  if (pathname === "/health") {
    log.stage = "health";
    log.finish(pathname, 200, start);
    return Response.json({ status: "ok" });
  }

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  function fail(status: number, code: string) {
    log.error = code;
    return errorResponse(status, code);
  }
  async function decide() {
    log.stage = "body";
    const wire = await readBody(request, controller.signal);
    boundJsonStructure(wire);
    const decoded = decodeBody(wire);
    log.stage = "envelope";
    const result = validateEnvelope(decoded.input);
    if ("error" in result) return fail(400, result.error);
    log.identify(result.event);
    if (Date.now() >= start + decisionBudgetMs) return fail(504, "GATEWAY_TIMEOUT");
    log.stage = "session";
    const stub = env.SESSIONS.getByName(result.event.session_id);
    const response = await stub.decide(result.event, decoded.payload, start + decisionBudgetMs);
    // Include RPC body transfer in the deadline. Preserve the original JSON bytes,
    // including ledger integers larger than a JavaScript Number.
    const stage = response.headers.get("x-night-stage");
    if (stage === "processing" || stage === "sequencing_wait" || stage === "replay") log.stage = stage;
    const body = await response.text();
    const summary = JSON.parse(body) as { decision?: string; error?: string };
    log.decision = summary.decision ?? null;
    log.error = summary.error ?? null;
    return new Response(body, { status: response.status, headers: { "content-type": "application/json" } });
  }
  try {
    const timeout = new Promise<Response>((resolve) => {
      timer = setTimeout(() => {
        resolve(fail(504, "GATEWAY_TIMEOUT"));
        controller.abort();
      }, gatewayBudgetMs);
    });
    let response: Response;
    try { response = await Promise.race([decide(), timeout]); }
    catch (error) {
      if (error instanceof InputLimit && log.stage === "body") response = fail(413, "PAYLOAD_TOO_LARGE");
      else if (error instanceof SyntaxError && log.stage === "body") response = fail(400, "MALFORMED_JSON");
      else response = fail(500, "INTERNAL_ERROR");
    }
    log.finish(pathname, response.status, start);
    return response;
  } finally { clearTimeout(timer); }
}
