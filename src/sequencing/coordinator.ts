import { errorReply, type StoredReply } from "../api/responses";
import { validateFields } from "../schemas/events";
import { canonicalPayload } from "../sessions/payload";
import { prepareRuleset } from "../sessions/start";
import type { SessionStore } from "../storage/session-store";
import type { EventEnvelope } from "../types/events";
import { decisionBudgetMs, timeoutReply } from "./deadline";
import { payloadHash } from "./digest";

export const maxPendingPerSession = 128;
class DeadlineElapsed extends Error {}

export interface PendingReply {
  reply: Promise<StoredReply>;
  wakeAt: number;
}

// The store and coordinator belong to one DO. No await between a state check
// and its mutation. Only the return channels of live HTTP requests are local.
export class SequenceCoordinator {
  private readonly listeners = new Map<number, PromiseWithResolvers<StoredReply>>();

  constructor(private readonly store: SessionStore, private readonly arm: (time: number) => void,
    private readonly clock?: () => number, private readonly resume?: () => void) {}

  private checkpoint(now: number, replyBy: number) {
    if ((this.clock?.() ?? now) >= replyBy) throw new DeadlineElapsed();
  }

  private subscribe(seq: number, wakeAt: number): PendingReply {
    let listener = this.listeners.get(seq);
    if (!listener) {
      listener = Promise.withResolvers<StoredReply>();
      this.listeners.set(seq, listener);
    }
    return { reply: listener.promise, wakeAt };
  }

  private complete(seq: number, reply: StoredReply) {
    this.listeners.get(seq)?.resolve(reply);
    this.listeners.delete(seq);
  }

  // Called by the durable alarm, live request timers, or admission. A
  // duplicate alarm (or one for an already filled gap) is harmless.
  advance(now: number, background = false): void {
    let expiredAt: number | undefined;
    for (let processed = 0; ; processed++) {
      const first = this.store.firstPending();
      if (!first) return;
      now = this.clock?.() ?? now;
      if (background && processed === 8 && this.resume) {
        this.arm(now);
        this.resume();
        return;
      }
      if (expiredAt !== now) {
        const expired = this.store.expireRequests(now);
        for (const { seq } of expired) this.complete(seq, timeoutReply());
        expiredAt = now;
        if (first.reply_by_ms <= now) continue;
      }
      const state = this.store.session();
      if (!state) throw new Error("Inbox missing session");
      if (first.seq > state.next_seq) {
        const deadline = this.store.nextDeadline();
        if (deadline === null) throw new Error("Inbox missing deadline");
        if (deadline > now) { this.arm(deadline); return; }
      }
      const event = validateFields(JSON.parse(first.payload_json) as EventEnvelope);
      if ("error" in event) throw new Error("Invalid persisted inbox entry");
      try {
        const result = this.store.commit(event.event, first.payload_json, first.payload_hash, state.capacity,
          state.next_seq, () => this.checkpoint(now, first.reply_by_ms), true);
        this.complete(first.seq, result);
      } catch (error) {
        if (!(error instanceof DeadlineElapsed)) throw error;
        this.store.removePending(first.seq);
        this.complete(first.seq, timeoutReply());
      }
    }
  }

  submit(
    input: EventEnvelope, exact: string | undefined, now: number, replyBy = now + decisionBudgetMs, onReplay?: () => void,
  ): StoredReply | PendingReply {
    const payload = exact ?? canonicalPayload(input);
    const hash = payloadHash(payload);
    const stored = this.store.findEvent(input.seq) ?? this.store.findPending(input.seq);
    // A missed alarm may leave an expired HTTP admission on disk. Release
    // that caller in advance() and let this delivery use its own budget.
    if (stored && ("body" in stored || stored.reply_by_ms > now)) {
      if (stored.payload_hash !== hash || stored.payload_json !== payload) return errorReply(409, "PAYLOAD_MISMATCH");
      if ("body" in stored) {
        onReplay?.();
        return { status: stored.status, body: stored.body };
      }
      const waiting = this.subscribe(input.seq, Math.min(stored.expires_ms, stored.reply_by_ms));
      this.advance(now);
      return waiting;
    }

    // An overdue gap is resolved even if delivery of its alarm is delayed.
    this.advance(now);
    const state = this.store.session();
    if (state && input.seq < state.next_seq) return errorReply(409, "STALE_SEQ");
    if ((this.clock?.() ?? now) >= replyBy) return timeoutReply();
    const parsed = validateFields(input);
    if ("error" in parsed) return errorReply(400, parsed.error);
    const event = parsed.event;
    if (event.type === "SESSION_START") {
      const rules = prepareRuleset(event.config.rules);
      try {
        this.store.initialize(input, payload, hash, event.config, rules.activeRules, rules.reply,
          () => this.checkpoint(now, replyBy));
      } catch (error) {
        if (error instanceof DeadlineElapsed) return timeoutReply();
        throw error;
      }
      return rules.reply;
    }
    if (!state) return errorReply(400, "UNKNOWN_SESSION");
    if (event.seq === state.next_seq) {
      let result: StoredReply;
      try {
        result = this.store.commit(event, payload, hash, state.capacity, state.next_seq,
          () => this.checkpoint(now, replyBy));
      } catch (error) {
        if (error instanceof DeadlineElapsed) return timeoutReply();
        throw error;
      }
      if (this.resume) {
        if (this.store.mayHavePending()) this.resume();
      } else this.advance(now);
      return result;
    }
    const error = this.store.validate(event);
    if (error) return errorReply(400, error);
    if (this.store.pendingAtCapacity(maxPendingPerSession)) return errorReply(503, "SESSION_BUSY");
    const expires = Math.min(Number.MAX_SAFE_INTEGER, now + state.gap);
    const wakeAt = Math.min(expires, replyBy);
    // Arm before writing. These writes share one DO storage turn without an
    // intervening await; even an extra wake with an empty inbox is safe.
    this.arm(Math.min(wakeAt, this.store.nextDeadline() ?? wakeAt));
    this.store.enqueue(event.seq, payload, hash, now, expires, replyBy);
    const waiting = this.subscribe(event.seq, wakeAt);
    if (expires <= now) this.advance(now);
    return waiting;
  }
}
