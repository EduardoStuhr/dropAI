import type { Row } from "../core.ts";

export class Stop extends Error {}
export function ensure(
  test: unknown,
  reason = "Contrato recusado",
): asserts test {
  if (!test) throw new Stop(reason);
}
export function exact(x: any, keys: string[]) {
  return (
    x &&
    typeof x === "object" &&
    !Array.isArray(x) &&
    Object.keys(x).length === keys.length &&
    keys.every((k) => Object.hasOwn(x, k))
  );
}
export function closed(properties: Row) {
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}
export const select = (items: string[]) => ({ type: "string", enum: items });
