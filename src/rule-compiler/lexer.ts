import { CompilationError } from "./types";

export interface Tokens { text: string; strings: string[] }

// Quoted data stays outside the case-folded token stream. Generated string
// references use a character that cannot occur in unquoted English tokens.
export function tokenize(source: string): Tokens {
  const pattern = /\s+|"([^"]*)"|[\p{L}\p{M}]+(?:['’\-][\p{L}\p{M}]+)*|'[\p{L}]+|-?\d+(?:-\d+|\+)?|[.,:;()]|./gsuy;
  const strings: string[] = [], words: string[] = [];
  for (const token of source.matchAll(pattern)) {
    const word = token[0];
    if (!word.trim()) continue;
    if (/^-?\d/.test(word) && word.length > 4096) throw new CompilationError("Numeric token exceeds compiler budget");
    if (words.length >= 2048) throw new CompilationError("Rule exceeds compiler token budget");
    if (token[1] !== undefined) {
      words.push("§" + strings.length);
      strings.push(token[1]);
    } else if (/^[\p{L}'\d-]|^[.,:;()]$/u.test(word) && word !== "-") {
      words.push(word.toLowerCase().replaceAll("’", "'"));
    } else {
      throw new CompilationError("Unexpected unquoted character");
    }
  }
  return { text: words.join(" "), strings };
}
