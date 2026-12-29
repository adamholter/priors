import { setImmediate } from "node:timers/promises";

/** How many rows are written before other requests get a turn: about a millisecond's work. */
const ROWS = 250;

/** `JSON.stringify(value)` in pieces, each array at the top level or one below split by rows. The pieces join to the same text. */
export function* jsonPieces(value: Record<string, unknown>, depth = 1): Generator<string> {
  let sep = "{";
  for (const [key, v] of Object.entries(value)) {
    // What JSON.stringify leaves out of an object.
    if (v === undefined || typeof v === "function" || typeof v === "symbol") continue;
    const name = `${sep}${JSON.stringify(key)}:`;
    sep = ",";
    if (Array.isArray(v) && v.length > ROWS) {
      yield `${name}[`;
      for (let i = 0; i < v.length; i += ROWS) yield (i ? "," : "") + JSON.stringify(v.slice(i, i + ROWS)).slice(1, -1);
      yield "]";
    } else if (depth > 0 && v && typeof v === "object" && !Array.isArray(v) && !("toJSON" in v)) {
      yield name;
      yield* jsonPieces(v as Record<string, unknown>, depth - 1);
    } else yield name + JSON.stringify(v);
  }
  yield sep === "{" ? "{}" : "}";
}

/**
 * A large JSON answer written as the reader takes it. Encoding the whole dataset at once (23 MB) stopped every other request on the
 * server for about 0.16 s each time; here they go in between, and the text is never in memory whole.
 */
export function jsonStream(value: Record<string, unknown>): ReadableStream<Uint8Array> {
  const pieces = jsonPieces(value),
    encoder = new TextEncoder();
  return new ReadableStream({
    async pull(controller) {
      await setImmediate();
      const { done, value: text } = pieces.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(text));
    },
    cancel() {
      pieces.return(undefined);
    },
  });
}
