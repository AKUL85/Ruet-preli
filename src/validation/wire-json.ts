import { InputLimit } from "./request-body";
import { canonicalPayload } from "../sessions/payload";

// Compare decimal values before JSON.parse's binary64 rounding can conflate
// two different payloads (including numbers in ignored extension fields).
function decimalIdentity(source: string): string {
  const [mantissa = "", power = "0"] = source.split(/[eE]/);
  const fraction = mantissa.split(".")[1]?.length ?? 0;
  const digits = mantissa.replace(/[-.]/g, "").replace(/^0+/, "");
  if (!digits) return "0";
  const coefficient = digits.replace(/0+$/, "");
  const exponent = BigInt(power) + BigInt(digits.length - coefficient.length - fraction);
  return (mantissa.startsWith("-") ? "-" : "") + coefficient + "e" + exponent;
}

export function decodeBody(text: string): { input: unknown; payload?: string } {
  const native = JSON as JSON & { rawJSON(source: string): object };
  let exceptional = false;
  function parse(preserve: boolean): unknown {
    return JSON.parse(text, (_key, value: unknown, context?: { source?: string }) => {
      if (typeof value !== "number" || !context?.source) return value;
      if (context.source.length > 4096) throw new InputLimit();
      const rendered = String(value);
      if (rendered === context.source) return value;
      const exact = decimalIdentity(context.source);
      if (Number.isFinite(value) && exact === decimalIdentity(rendered)) return value;
      exceptional = true;
      // All declared numeric fields require a safe integer. Preserve the
      // exact value only in the replay key, never pass a rounded integer.
      return preserve ? native.rawJSON(exact) : NaN;
    });
  }
  const input = parse(false);
  return exceptional ? { input, payload: canonicalPayload(parse(true)) } : { input };
}
