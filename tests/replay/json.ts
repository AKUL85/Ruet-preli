// Exact base-ten comparison keeps large integer responses and decimal/exponent
// spellings comparable without first rounding them to a JavaScript double.
export type Json = null | string | boolean | number | Json[] | ObjectJson;
export interface ObjectJson { [key: string]: Json }
const native = JSON as JSON & { rawJSON(s: string): {rawJSON: string}; isRawJSON(v: unknown): v is {rawJSON: string} };

function decimal(source: string): string {
  const [base, power = "0"] = source.toLowerCase().split("e");
  const [whole, fraction = ""] = base!.replace("-","").split(".");
  const digits = (whole + fraction).replace(/^0+/,"");
  if (!digits) return "0";
  const significant = digits.replace(/0+$/,"");
  const exponent = BigInt(power) - BigInt(fraction.length) + BigInt(digits.length - significant.length);
  return (source.startsWith("-") ? "-" : "") + significant + "e" + exponent;
}
export function parseJson(text: string): Json {
  return JSON.parse(text, (_key, v: unknown, context?: {source?: string}) => {
    if (typeof v !== "number" || !context?.source) return v;
    if (Number.isFinite(v) && decimal(String(v)) === decimal(context.source)) return v;
    return native.rawJSON(context.source);
  }) as Json;
}
export function object(v: unknown): v is ObjectJson {
  return v !== null && typeof v === "object" && !Array.isArray(v) && !native.isRawJSON(v);
}
function numeric(v: Json) {
  if (typeof v === "number") return decimal(String(v));
  if (native.isRawJSON(v)) return decimal(v.rawJSON);
}

export interface Difference {path: string; issue: string; expected?: Json; actual?: Json}
export function differences(expected: Json, actual: Json, path: string): Difference[] {
  if (expected === actual) return [];
  const a = numeric(expected);
  if (a !== undefined && a === numeric(actual)) return [];
  if (Array.isArray(expected) && Array.isArray(actual)) {
    return Array.from({length:Math.max(expected.length,actual.length)}, (_,i) =>
      member(expected[i],actual[i],path+"/"+i)).flat();
  }
  if (object(expected) && object(actual)) {
    const keys = [...new Set([...Object.keys(expected), ...Object.keys(actual)])].sort();
    return keys.flatMap(key => member(Object.hasOwn(expected,key) ? expected[key] : undefined,
      Object.hasOwn(actual,key) ? actual[key] : undefined, path+"/"+key.replaceAll("~","~0").replaceAll("/","~1")));
  }
  return [{path,issue:"different value or type",expected,actual}];
}
export function member(expected: Json | undefined, actual: Json | undefined, path: string): Difference[] {
  if (expected === undefined) return actual === undefined ? [] : [{path,issue:"unexpected field or element",actual}];
  if (actual === undefined) return [{path,issue:"missing field or element",expected}];
  return differences(expected,actual,path);
}
