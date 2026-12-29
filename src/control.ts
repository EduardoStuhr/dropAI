// SQLite returns 0/1 for JSON booleans. Inspect the stored type before extraction:
// reject strings, real numbers (including 0.0), absent and ambiguous flags.
const flag = (key: "paused" | "scheduled") =>
  `(json_type(value,'$.${key}') IN ('true','false','integer')
    AND json_extract(value,'$.${key}') IN (0,1))`;
const valid = `CASE WHEN json_valid(value) THEN (
  ${flag("paused")} AND ${flag("scheduled")}
  AND (SELECT count(*) FROM json_each(records.value) WHERE key IN ('paused','scheduled'))=2
) ELSE 0 END`;

// Every SQL-only consumer checks the same flags, including the final reservation.
export const live = `(SELECT CASE WHEN ${valid} THEN json_extract(value,'$.paused')=0 ELSE 0 END
  FROM records WHERE name='control')`;

export const readControl = `SELECT CASE WHEN ${valid} THEN value END AS value FROM records WHERE name='control'`;
export function controlView(raw: string | null) {
  const c = raw && JSON.parse(raw);
  const isFlag = (v: unknown) =>
    v === true || v === false || v === 1 || v === 0;
  if (!isFlag(c?.paused) || !isFlag(c?.scheduled))
    return { paused: true, scheduled: false, level: 1, invalidControl: true };
  return {
    ...c,
    paused: c.paused === true || c.paused === 1,
    scheduled: c.scheduled === true || c.scheduled === 1,
  };
}

// Work from the current row, not a stale JS copy. Only rewrite validated legacy
// flags, then apply the one authorized field as JSON (including level/market).
export const updateControl = `UPDATE records SET value=json_set(
  json_set(value,
    '$.paused',json(CASE json_extract(value,'$.paused') WHEN 1 THEN 'true' ELSE 'false' END),
    '$.scheduled',json(CASE json_extract(value,'$.scheduled') WHEN 1 THEN 'true' ELSE 'false' END)),
  ?,json(?)) WHERE name='control' AND ${valid}`;
