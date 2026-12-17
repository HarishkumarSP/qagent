// Masks secrets before anything is logged, emitted or stored. Used by emit() and evidence upload.
const knownSecrets = new Set<string>();

/** Register a runtime secret (e.g. a password read from Vault) so it is masked wherever it appears. */
export function registerSecret(secret: string | null | undefined) {
  if (secret && secret.length >= 3) knownSecrets.add(secret);
}

/** Replaces known secrets only, for text in which addresses and names must stay readable. */
export function maskSecrets(s: string): string {
  let out = s;
  for (const secret of knownSecrets) out = out.split(secret).join("***");
  return out;
}
export const containsSecret = (s: string) => maskSecrets(s) !== s;

const SENSITIVE_KEY = /pass(word)?|secret|token|cookie|authorization|api[-_]?key|^sid$|session/i;
const EMAIL = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
const AUTH_HEADER = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT = /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const COOKIE_PAIR = /\b(sid|session|token|access_token|refresh_token)=([^;\s&]+)/gi;

export function maskString(s: string): string {
  return maskSecrets(s)
    .replace(AUTH_HEADER, "$1 ***")
    .replace(JWT, "***jwt***")
    .replace(COOKIE_PAIR, "$1=***")
    .replace(EMAIL, "$1***@$2");
}

/** Deep-mask any JSON-like value: sensitive keys become "***", strings are scrubbed. */
export function mask<T>(value: T): T {
  return maskValue(value, 0) as T;
}

function maskValue(value: unknown, depth: number): unknown {
  if (depth > 20) return "[depth]";
  if (typeof value === "string") return maskString(value);
  if (Array.isArray(value)) return value.map((v) => maskValue(v, depth + 1));
  if (value instanceof Error) return maskString(value.message);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      // Numbers are counts, for example input_tokens.
      out[k] = SENSITIVE_KEY.test(k) && v != null && v !== "" && typeof v !== "number" ? "***" : maskValue(v, depth + 1);
    }
    return out;
  }
  return value;
}
