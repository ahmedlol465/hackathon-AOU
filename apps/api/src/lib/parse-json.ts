/** Accept a JSON object/array embedded in a model's surrounding prose or code fence. */
export function extractJson(text: string): unknown {
  const start = text.search(/[{[]/);
  if (start < 0) throw new SyntaxError("no JSON in model output");
  const close = text[start] === "{" ? "}" : "]";
  const end = text.lastIndexOf(close);
  if (end <= start) throw new SyntaxError("no JSON in model output");
  return JSON.parse(text.slice(start, end + 1));
}
