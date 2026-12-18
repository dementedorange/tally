// The model writes the sentence, but every figure in it has to come from a tool result in the same turn
// (or the question itself). This catches the classic failure where the model "rounds" or invents a total.

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;

function normalise(raw: string): string {
  const n = Number(raw.replace(/,/g, ""));
  return Number.isFinite(n) ? String(n) : raw;
}

export function numbersIn(text: string): string[] {
  return (text.match(NUMBER) ?? []).map(normalise);
}

export function unbackedNumbers(answer: string, sources: string[]): string[] {
  const known = new Set(sources.flatMap(numbersIn));
  return [...new Set(numbersIn(answer))].filter((n) => !known.has(n));
}
