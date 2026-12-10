import { payloadHash } from "../sequencing/digest";
import type { EventEnvelope } from "../types/events";

export class RequestLog {
  private session: string | null = null;
  private seq: number | null = null;
  private type: string | null = null;
  stage = "ingress";
  decision: string | null = null;
  error: string | null = null;

  identify(event: EventEnvelope) {
    this.session = payloadHash(event.session_id);
    this.seq = event.seq;
    this.type = event.type;
  }

  finish(route: string, status: number, start: number) {
    console.log({
      message: "night_watch_request", route, session_id: this.session, seq: this.seq,
      event_type: this.type, stage: this.stage, decision: this.decision, error_category: this.error,
      status, duration_ms: Date.now() - start,
    });
  }
}
