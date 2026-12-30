// Caller still needs the independent D1 Admin session. No request data selects a key server.
export const productionHost = "dropai.transjap-controle.workers.dev";
export interface IdentityBindings {
  PROD_ACCESS_AUTH_ENABLED?: string;
  PROD_ACCESS_TEAM_DOMAIN?: string;
  PROD_ACCESS_AUD?: string;
  PROD_ACCESS_OWNER_SUB?: string;
  PROD_ACCESS_OWNER_EMAIL?: string;
  AGENT_ENV?: string;
  QA_ACCESS_AUTH_ENABLED?: string;
  QA_ACCESS_HOSTNAME?: string;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  ACCESS_OWNER_SUB?: string;
  ACCESS_OWNER_EMAIL?: string;
  REVIEW_OWNER_SHA256?: string;
}

function requireValid(v: unknown): asserts v {
  if (!v) throw new Error("Access denied");
}
const keyId = /^[A-Za-z0-9_-]{1,128}$/;
const team =
  /^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com$/;
const host = /^dropai-qa\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.workers\.dev$/;
const encoder = new TextEncoder();

function decode(segment: string) {
  requireValid(/^[A-Za-z0-9_-]+$/.test(segment));
  const binary = atob(segment.replaceAll("-", "+").replaceAll("_", "/"));
  requireValid(
    btoa(binary)
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/, "") === segment,
  );
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

// JSON.parse validates grammar but silently overwrites duplicate names. Scan only
// complete string tokens and object boundaries, comparing unescaped member names.
function object(bytes: Uint8Array) {
  const text = new TextDecoder("utf-8", {
    fatal: true,
    ignoreBOM: true,
  }).decode(bytes);
  const data = JSON.parse(text);
  requireValid(data && typeof data === "object" && !Array.isArray(data));
  const stack: Set<string>[] = [];
  for (const m of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)) {
    const token = m[0];
    if (token === "{") stack.push(new Set());
    else if (token === "}") stack.pop();
    else if (token.endsWith(":")) {
      const name = JSON.parse(token.slice(0, -1));
      const names = stack.at(-1);
      requireValid(names && !names.has(name));
      names.add(name);
    }
  }
  return data;
}

const algorithm = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
async function readKeys(issuer: string, send: typeof fetch) {
  const response = await send(issuer + "/cdn-cgi/access/certs", {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(3000),
  });
  const max = 65536;
  requireValid(
    response.status === 200 &&
      !response.redirected &&
      response.body &&
      Number(response.headers.get("content-length") || 0) <= max,
  );
  const reader = response.body.getReader(),
    bytes = new Uint8Array(max);
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      requireValid(length + value.byteLength <= max);
      bytes.set(value, length);
      length += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const { keys } = object(bytes.subarray(0, length));
  requireValid(Array.isArray(keys) && keys.length > 0 && keys.length <= 8);
  const result = new Map<string, CryptoKey>();
  for (const key of keys) {
    requireValid(
      typeof key.kid === "string" &&
        keyId.test(key.kid) &&
        !result.has(key.kid) &&
        key.kty === "RSA" &&
        key.alg === "RS256" &&
        key.use === "sig" &&
        typeof key.n === "string" &&
        key.e === "AQAB" &&
        !Object.hasOwn(key, "d"),
    );
    const n = decode(key.n);
    requireValid(n.length >= 256 && n.length <= 512 && n[0] >= 128);
    result.set(
      key.kid,
      await crypto.subtle.importKey(
        "jwk",
        { kty: "RSA", n: key.n, e: key.e, alg: "RS256", use: "sig" },
        algorithm,
        false,
        ["verify"],
      ),
    );
  }
  return result;
}

// Only public keys, scoped to one configured issuer per isolate. Never cache a JWT or verdict.
// A miss can refresh the set for rotation, with a cooldown even on errors.
export function accessVerifier(send: typeof fetch, clock = Date.now) {
  let cache:
    | {
        issuer: string;
        keys: Map<string, CryptoKey>;
        until: number;
        retry: number;
        loading?: Promise<void>;
      }
    | undefined;
  async function lookup(issuer: string, kid: string) {
    const now = clock();
    if (cache?.issuer !== issuer)
      cache = { issuer, keys: new Map(), until: 0, retry: 0 };
    const entry = cache;
    if (now < entry.until && entry.keys.has(kid)) return entry.keys.get(kid)!;
    if (!entry.loading) {
      requireValid(now >= entry.retry);
      entry.retry = now + 10000;
      entry.loading = readKeys(issuer, send)
        .then((keys) => {
          entry.keys = keys;
          entry.until = clock() + 300000;
        })
        .finally(() => {
          entry.loading = undefined;
        });
    }
    await entry.loading;
    const key = entry.keys.get(kid);
    requireValid(key && entry.until > clock());
    return key;
  }
  return async (r: Request, e: IdentityBindings): Promise<boolean> => {
    try {
      const production = e.AGENT_ENV === "production";
      const h = production ? productionHost : e.QA_ACCESS_HOSTNAME;
      const {
        ACCESS_TEAM_DOMAIN: iss,
        ACCESS_AUD: aud,
        ACCESS_OWNER_SUB: sub,
        ACCESS_OWNER_EMAIL: email,
      } = production
        ? {
            ACCESS_TEAM_DOMAIN: e.PROD_ACCESS_TEAM_DOMAIN,
            ACCESS_AUD: e.PROD_ACCESS_AUD,
            ACCESS_OWNER_SUB: e.PROD_ACCESS_OWNER_SUB,
            ACCESS_OWNER_EMAIL: e.PROD_ACCESS_OWNER_EMAIL,
          }
        : e;
      const url = new URL(r.url);
      requireValid(
        (production
          ? e.PROD_ACCESS_AUTH_ENABLED === "true" &&
            !e.QA_ACCESS_HOSTNAME &&
            e.QA_ACCESS_AUTH_ENABLED !== "true"
          : e.AGENT_ENV === "qa" &&
            e.QA_ACCESS_AUTH_ENABLED === "true" &&
            typeof h === "string" &&
            host.test(h)) &&
          url.origin === "https://" + h &&
          typeof iss === "string" &&
          team.test(iss) &&
          typeof aud === "string" &&
          /^[a-f0-9]{64}$/.test(aud) &&
          typeof sub === "string" &&
          keyId.test(sub) &&
          typeof email === "string" &&
          email.length <= 254 &&
          /^[^@\s,]+@[^@\s,]+$/.test(email),
      );
      const raw = r.headers.get("Cf-Access-Jwt-Assertion");
      requireValid(raw && raw.length <= 8192 && !raw.includes(","));
      const parts = raw.split(".");
      requireValid(
        parts.length === 3 &&
          parts[0].length <= 1024 &&
          parts[2].length <= 684 &&
          parts.every((x) => /^[a-zA-Z0-9_-]+$/.test(x)),
      );
      const header = object(decode(parts[0]));
      requireValid(
        header.alg === "RS256" &&
          typeof header.kid === "string" &&
          keyId.test(header.kid) &&
          (header.typ === undefined || header.typ === "JWT") &&
          Object.keys(header).every((k) => ["alg", "kid", "typ"].includes(k)),
      );
      const signature = decode(parts[2]);
      requireValid(signature.length >= 256 && signature.length <= 512);
      const key = await lookup(iss, header.kid);
      requireValid(
        await crypto.subtle.verify(
          algorithm,
          key,
          signature,
          encoder.encode(parts[0] + "." + parts[1]),
        ),
      );
      const c = object(decode(parts[1])),
        now = Math.floor(clock() / 1000);
      return (
        c.iss === iss &&
        Array.isArray(c.aud) &&
        c.aud.length === 1 &&
        c.aud[0] === aud &&
        c.type === "app" &&
        !Object.hasOwn(c, "common_name") &&
        c.sub === sub &&
        c.email === email &&
        (c.email_verified === undefined || c.email_verified === true) &&
        Number.isSafeInteger(c.exp) &&
        c.exp > now &&
        (c.nbf === undefined ||
          (Number.isSafeInteger(c.nbf) && c.nbf <= now)) &&
        (c.iat === undefined || (Number.isSafeInteger(c.iat) && c.iat <= now))
      );
    } catch {
      return false;
    }
  };
}

const verify = accessVerifier(fetch);
export async function identity(r: Request, e: IdentityBindings) {
  if (
    e.AGENT_ENV === "production" ||
    e.PROD_ACCESS_AUTH_ENABLED === "true" ||
    (e.QA_ACCESS_AUTH_ENABLED !== undefined &&
      e.QA_ACCESS_AUTH_ENABLED !== "false")
  ) {
    return (await verify(r, e)) ? "access" : null;
  }
  const pin = e.REVIEW_OWNER_SHA256;
  const cert = r.cf?.tlsClientAuth as
    IncomingRequestCfProperties["tlsClientAuth"] | undefined;
  return pin &&
    /^[a-f0-9]{64}$/i.test(pin) &&
    cert?.certVerified === "SUCCESS" &&
    cert.certRevoked === "0" &&
    cert.certPresented === "1" &&
    cert.certFingerprintSHA256?.toLowerCase() === pin.toLowerCase()
    ? "mtls"
    : "unverified";
}

// Strict UTF-8 JSON object parser. Shares only duplicate-key rejection, no identity state.
export { object as uniqueObject };
