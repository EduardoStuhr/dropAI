import type { Runtime } from "../agents/runtime.ts";
import { live } from "../control.ts";
import type { Row } from "../core.ts";
import { repo } from "../db.ts";
import { check, exact, uuid } from "../sources/readers.ts";
import { edition as protocol } from "./protocol.ts";
import { edition, guides, hasTopic, voices } from "./service-guides.ts";
import { activityReport } from "./service-report.ts";
const prefix = "qa/service/" + edition + "/";
const reply = (data: Row, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fields = ["id", "edition", "topic", "version", "action", "voice"];
function validate(b: Row) {
  check(
    b.edition === edition &&
      typeof b.id === "string" &&
      uuid.test(b.id) &&
      hasTopic(b.topic) &&
      Number.isSafeInteger(b.version) &&
      b.version >= 0 &&
      b.version < 40 &&
      ((b.action === "save" &&
        b.version < 39 &&
        typeof b.voice === "string" &&
        Object.hasOwn(voices, b.voice)) ||
        (b.action === "archive" && b.voice === null)),
  );
}
function transition(prev: Row | undefined, b: Row) {
  check(
    (prev?.version ?? 0) === b.version &&
      (b.action === "archive"
        ? prev?.action === "save"
        : prev?.voice !== b.voice),
  );
}
export async function service(e: Runtime, b: Row | null, owner: boolean) {
  if (
    !owner ||
    e.AGENT_ENV !== "qa" ||
    e.QA_ACCESS_AUTH_ENABLED !== "true" ||
    e.viewer ||
    e.testTransport
  )
    return reply({ error: "Exclusivo do titular em QA." }, 403);
  const { stmt, limit, get } = repo(e);
  try {
    const now = Date.now();
    if (
      !(await limit(
        "service/" + (b ? "write/" : "read/") + Math.floor(now / 60000),
        b ? 20 : 60,
      ))
    )
      return reply({ error: "Limite por minuto." }, 429);
    if (b) {
      exact(b, fields);
      validate(b);
    }
    const entries = await stmt(
      "SELECT name,value FROM records WHERE name GLOB ? ORDER BY rowid LIMIT 361",
      prefix + "*",
    ).all<Row>();
    check(entries.results.length <= 360);
    const saved: Record<string, Row> = {};
    let replay = false;
    for (const row of entries.results) {
      const x = JSON.parse(row.value);
      exact(x, [...fields, "at", "by"]);
      validate(x);
      check(
        x.by === "owner-access" &&
          row.name === prefix + x.id &&
          Number.isSafeInteger(x.at) &&
          x.at > 0 &&
          x.at <= Date.now() &&
          x.at >= (saved[x.topic]?.at ?? 0),
      );
      transition(saved[x.topic], x);
      saved[x.topic] = { ...x, version: x.version + 1 };
      if (b && x.id === b.id) {
        check(fields.every((k) => x[k] === b[k]));
        replay = true;
      }
    }
    if (b) {
      if (replay) return reply({ replayed: true, transaction: false });
      transition(saved[b.topic], b);
      const at = Date.now();
      check(at >= (saved[b.topic]?.at ?? 0));
      const write = await stmt(
        `INSERT OR IGNORE INTO records(name,value) SELECT ?,?
        WHERE (?='archive' OR (${live} AND (SELECT json_extract(value,'$.scheduled') FROM records WHERE name='control')=0))
        AND (SELECT count(*) FROM records WHERE name GLOB ? AND json_extract(value,'$.topic')=?)=?`,
        prefix + b.id,
        JSON.stringify({ ...b, at, by: "owner-access" }),
        b.action,
        prefix + "*",
        b.topic,
        b.version,
      ).run();
      check(write.meta.changes === 1);
      return reply({ saved: true, transaction: false });
    }
    const [report, steps, control] = await Promise.all([
      activityReport(e, now),
      stmt(
        "SELECT stage,decision,at FROM (SELECT stage,decision,at,row_number() OVER(PARTITION BY stage ORDER BY version DESC) AS n FROM procedure_reviews WHERE edition=?) WHERE n=1 AND at>0 AND at<=?",
        protocol,
        now,
      ).all<Row>(),
      get("control"),
    ]);
    const enabled = new Set(
      report.profiles.filter((p) => p.enabled).map((p) => p.actor),
    );
    return reply({
      edition,
      asOf: now,
      report,
      guides: guides(steps.results, saved, enabled),
      blocked: control?.paused !== false || control?.scheduled !== false,
      consent: null,
      fiscal: null,
      orders: null,
      transaction: false,
      send: false,
      publication: false,
      verdict: "NO-GO",
    });
  } catch {
    return reply(
      { error: "Rascunho indisponível. Confira a versão, a pausa e a sessão." },
      b ? 409 : 503,
    );
  }
}
