// oxlint-disable effecttsgo/node-builtin-import -- this module uses Node APIs outside an Effect runtime
/** Fork-owned — see `.fork/customizations.yaml#no3y-push`. APNs plumbing for the alerts. */
import * as NodeCrypto from "node:crypto";
import * as NodeFS from "node:fs";
import * as NodeHttp2 from "node:http2";
import * as NodePath from "node:path";

import { NO3Y_APPLE_TEAM_ID, NO3Y_BUNDLE_IDENTIFIER } from "../no3yConstants.ts";

type ApnsEnvironment = "production" | "development";

interface PushToken {
  readonly token: string;
  readonly environment: ApnsEnvironment;
  /** The app's bundle ID; tokens registered before topics were sent are production. */
  readonly topic?: string;
  readonly registeredAt: string;
}

/** One JSON file of tokens. `update` reads and writes synchronously, so no write can interleave. */
export interface TokenStore {
  readonly read: () => PushToken[];
  readonly update: (change: (tokens: PushToken[]) => PushToken[]) => void;
}

export function tokenStore(path: string): TokenStore {
  const read = (): PushToken[] => {
    try {
      return (JSON.parse(NodeFS.readFileSync(path, "utf8")) as { devices: PushToken[] }).devices;
    } catch {
      return [];
    }
  };
  return {
    read,
    update: (change) => {
      NodeFS.mkdirSync(NodePath.dirname(path), { recursive: true, mode: 0o700 });
      NodeFS.writeFileSync(path, `${JSON.stringify({ devices: change(read()) }, null, 2)}\n`, {
        mode: 0o600,
      });
    },
  };
}

export function apnsKey(home: string): { readonly keyId: string; readonly pem: string } {
  const file = NodeFS.readdirSync(home).find((name) => /^AuthKey_[A-Z0-9]+\.p8$/u.test(name));
  if (!file) throw new Error(`No AuthKey_<id>.p8 in ${home}`);
  return {
    keyId: file.slice("AuthKey_".length, -".p8".length),
    pem: NodeFS.readFileSync(NodePath.join(home, file), "utf8"),
  };
}

/** Sends alerts to the tokens in `store`, learning each token's APNs environment as it goes. */
export function makeApnsClient(input: {
  readonly home: string;
  readonly log: (message: string) => void;
  readonly store: TokenStore;
}) {
  let cachedJwt: { readonly token: string; readonly issuedAt: number } | null = null;

  const jwt = (): string => {
    const now = Math.floor(Date.now() / 1000);
    // APNs rejects tokens older than an hour and throttles ones refreshed too often.
    if (cachedJwt && now - cachedJwt.issuedAt < 50 * 60) return cachedJwt.token;
    const { keyId, pem } = apnsKey(input.home);
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const unsigned = `${encode({ alg: "ES256", kid: keyId })}.${encode({ iss: NO3Y_APPLE_TEAM_ID, iat: now })}`;
    const signature = NodeCrypto.sign("sha256", Buffer.from(unsigned), {
      key: pem,
      dsaEncoding: "ieee-p1363",
    }).toString("base64url");
    cachedJwt = { token: `${unsigned}.${signature}`, issuedAt: now };
    return cachedJwt.token;
  };

  const send = (
    token: PushToken,
    payload: unknown,
  ): Promise<{ readonly status: number; readonly reason: string | null }> => {
    const host =
      token.environment === "production"
        ? "https://api.push.apple.com"
        : "https://api.sandbox.push.apple.com";
    return new Promise((resolve, reject) => {
      const session = NodeHttp2.connect(host);
      session.on("error", reject);
      const request = session.request({
        ":method": "POST",
        ":path": `/3/device/${token.token}`,
        authorization: `bearer ${jwt()}`,
        "apns-topic": token.topic ?? NO3Y_BUNDLE_IDENTIFIER,
        "apns-push-type": "alert",
        "apns-priority": "10",
        "content-type": "application/json",
      });
      let status = 0;
      let body = "";
      request.on("response", (headers) => {
        status = Number(headers[":status"]);
      });
      request.setEncoding("utf8");
      request.on("data", (chunk: string) => {
        body += chunk;
      });
      request.on("end", () => {
        session.close();
        let reason: string | null = null;
        try {
          reason = body ? ((JSON.parse(body) as { reason?: string }).reason ?? null) : null;
        } catch {
          reason = body;
        }
        resolve({ status, reason });
      });
      request.on("error", (error) => {
        session.close();
        reject(error);
      });
      request.end(JSON.stringify(payload));
    });
  };

  /** Sends one alert, learning the token's APNs environment and dropping it once APNs says it is gone. */
  const deliver = async (token: PushToken, payload: unknown): Promise<void> => {
    const { store } = input;
    try {
      let result = await send(token, payload);
      // TestFlight tokens are production, Xcode-signed builds are sandbox; learn which on first send.
      if (result.status === 400 && result.reason === "BadDeviceToken") {
        const other: ApnsEnvironment =
          token.environment === "production" ? "development" : "production";
        const retried = await send({ ...token, environment: other }, payload);
        if (retried.status === 200) {
          store.update((tokens) =>
            tokens.map((t) => (t.token === token.token ? { ...t, environment: other } : t)),
          );
        }
        result = retried;
      }
      if (result.status === 200) return;
      if (result.status === 410) {
        store.update((tokens) => tokens.filter((t) => t.token !== token.token));
        input.log(`dropped unregistered token ${token.token.slice(0, 8)}…`);
        return;
      }
      input.log(`APNs ${result.status} ${result.reason ?? ""} for ${token.token.slice(0, 8)}…`);
    } catch (error) {
      input.log(`APNs send failed: ${String(error)}`);
    }
  };

  return { deliver };
}
