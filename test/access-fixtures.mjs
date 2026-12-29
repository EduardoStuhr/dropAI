// Synthetic issuer, pins and ephemeral signing keys. No network and no saved keys.
import {
  generateKeyPairSync,
  randomUUID,
  randomBytes,
  sign,
} from "node:crypto";
export function pair() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  const kid = randomUUID();
  const jwk = {
    ...publicKey.export({ format: "jwk" }),
    kid,
    alg: "RS256",
    use: "sig",
  };
  const b64 = (x) =>
    Buffer.from(typeof x === "string" ? x : JSON.stringify(x)).toString(
      "base64url",
    );
  return {
    jwk,
    token(payload, header = { alg: "RS256", kid, typ: "JWT" }) {
      const data = b64(header) + "." + b64(payload);
      return (
        data +
        "." +
        sign("sha256", Buffer.from(data), privateKey).toString("base64url")
      );
    },
  };
}
export function settings() {
  const env = {
    AGENT_ENV: "qa",
    QA_ACCESS_AUTH_ENABLED: "true",
    QA_ACCESS_HOSTNAME: "dropai-qa.synthetic.workers.dev",
    ACCESS_TEAM_DOMAIN: "https://synthetic.cloudflareaccess.com",
    ACCESS_AUD: randomBytes(32).toString("hex"),
    ACCESS_OWNER_SUB: randomUUID(),
    ACCESS_OWNER_EMAIL: "test@example.invalid",
  };
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    aud: [env.ACCESS_AUD],
    iss: env.ACCESS_TEAM_DOMAIN,
    type: "app",
    exp: now + 900,
    sub: env.ACCESS_OWNER_SUB,
    email: env.ACCESS_OWNER_EMAIL,
  };
  return { env, claims, now, origin: "https://" + env.QA_ACCESS_HOSTNAME };
}
