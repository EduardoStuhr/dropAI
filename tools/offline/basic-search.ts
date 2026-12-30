// Contract rehearsal only. Deliberately outside both application bundles.
// No HTTP client, secret, account, mutable input query, clock or model here.
const domain = "example.org";
const query = "ensaio documental sintético";
const day = 86400000;
const maxBytes = 65536;
const valid = (b: unknown) => {
  if (!b) throw Error("Lote de teste recusado");
};

export const basicContract = Object.freeze({
  enabled: false,
  endpoint: "https://api.tavily.com/search",
  method: "POST",
  timeoutMs: 5000,
  maxBytes,
  redirect: "error",
  retry: 0,
  credits: 1,
  body: Object.freeze({
    query,
    topic: "general",
    search_depth: "basic",
    max_results: 5,
    auto_parameters: false,
    include_usage: true,
    include_answer: false,
    include_raw_content: false,
    include_images: false,
    include_domains: Object.freeze([domain]),
    include_domains_mode: "restrict",
  }),
});

// A single-use fixture reader. An indeterminate outcome consumes the slot.
// Real approval, atomic shared quotas and live transport are intentionally absent.
export function fixtureReader(started: number) {
  let consumed = false;
  return (
    receipt: {
      status: number;
      redirected: boolean;
      bytes: Uint8Array;
      finished: number;
    },
    now: number,
  ) => {
    valid(!consumed);
    consumed = true;
    const { status, redirected, bytes, finished } = receipt;
    valid(
      status === 200 &&
        redirected === false &&
        bytes instanceof Uint8Array &&
        bytes.byteLength <= maxBytes &&
        [started, finished, now].every(Number.isSafeInteger) &&
        started > 0 &&
        started <= finished &&
        finished - started < basicContract.timeoutMs &&
        finished <= now &&
        now < started + day,
    );
    let v;
    try {
      v = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    } catch {
      throw Error("Envelope de teste inválido");
    }
    valid(
      v?.query === query &&
        v.usage?.credits === 1 &&
        (v.auto_parameters == null ||
          v.auto_parameters.search_depth === "basic") &&
        v.answer == null &&
        Array.isArray(v.results) &&
        v.results.length <= 5,
    );
    const paths = new Set<string>();
    for (const row of v.results) {
      // Reserved host and finite fixture paths only. Ignore all returned text.
      valid(
        typeof row?.url === "string" &&
          /^https:\/\/example\.org\/fixture\/[a-e]$/.test(row.url) &&
          row.raw_content == null,
      );
      paths.add(row.url);
    }
    const refs = Object.freeze(
      Array.from(paths, (url) =>
        Object.freeze({
          url,
          source: "Tavily Basic · fixture",
          observed: finished,
          expires: started + day,
          verdict: "sem_prova",
        }),
      ),
    );
    return Object.freeze({
      fixture: true,
      approved: false,
      creditsSimulated: 1,
      modelCalls: 0,
      ATLAS: refs,
      MERCURY: refs,
      TITAN: refs,
    });
  };
}
