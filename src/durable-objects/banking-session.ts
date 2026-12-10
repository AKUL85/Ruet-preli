import { DurableObject } from "cloudflare:workers";
import { errorResponse, jsonReply, type StoredReply } from "../api/responses";
import { validateFields } from "../schemas/events";
import { SequenceCoordinator } from "../sequencing/coordinator";
import { migrate } from "../storage/schema";
import { SessionStore } from "../storage/session-store";
import type { EventEnvelope } from "../types/events";

export class BankingSession extends DurableObject<Env> {
  private readonly coordinator: SequenceCoordinator;
  private initialized = false;
  private draining = false;
  private armedAt: number | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.coordinator = new SequenceCoordinator(new SessionStore(ctx.storage), (time) => {
      if (this.armedAt === time) return;
      this.armedAt = time;
      ctx.waitUntil(ctx.storage.setAlarm(time).catch(() => {
        if (this.armedAt === time) this.armedAt = undefined;
        throw new Error("Session alarm scheduling failed");
      }));
    }, Date.now, () => this.resume());
  }

  private resume() {
    if (this.draining) return;
    this.draining = true;
    // Give the committing RPC its own response and let workerd advance its
    // I/O clock between drain batches. The original durable alarm remains armed.
    this.ctx.waitUntil(new Promise<void>((resolve, reject) => setTimeout(() => {
      this.draining = false;
      try { this.coordinator.advance(Date.now(), true); resolve(); }
      catch { reject(new Error("Session background drain failed")); }
    }, 0)));
  }

  private initialize() {
    if (this.initialized) return;
    migrate(this.ctx.storage);
    this.initialized = true;
  }

  alarm(): void {
    this.initialize();
    this.armedAt = undefined;
    this.coordinator.advance(Date.now(), true);
  }

  async decide(input: EventEnvelope, exactPayload: string | undefined, replyBy: number): Promise<Response> {
    if (!this.ctx.id.equals(this.env.SESSIONS.idFromName(input.session_id))) {
      throw new Error("Session binding identity mismatch");
    }
    if (!this.initialized && !this.ctx.storage.sql.exec(
      "SELECT 1 FROM sqlite_master WHERE name='session' AND type='table'",
    ).toArray().length) {
      const validated = validateFields(input);
      if ("error" in validated) return errorResponse(400, validated.error);
      if (input.type !== "SESSION_START") return errorResponse(400, "UNKNOWN_SESSION");
    }
    this.initialize();
    let replay = false;
    const result = this.coordinator.submit(input, exactPayload, Date.now(), replyBy, () => { replay = true; });
    if (!("reply" in result)) return jsonReply(result, replay ? "replay" : "processing");
    // Alarms provide recovery. Each live call also wakes the sequencer at its
    // original deadline, independently of alarm delivery or another caller.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wake = new Promise<StoredReply>((resolve, reject) => {
      const tick = () => {
        const now = Date.now();
        if (now < result.wakeAt) {
          timer = setTimeout(tick, result.wakeAt - now);
          return;
        }
        try {
          this.coordinator.advance(now, true);
          resolve(result.reply);
        } catch (error) {
          reject(error);
        }
      };
      tick();
    });
    try {
      return jsonReply(await Promise.race([result.reply, wake]), "sequencing_wait");
    } finally {
      clearTimeout(timer);
    }
  }
}
