// Masks evidence files and uploads them to the private "evidence" bucket (US-06).
// Text evidence is masked. Pixels (screenshots, video) show the page as it was.
import { readFileSync } from "node:fs";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { db } from "./db";
import { maskString } from "./mask";

const SECRET_NAME = /pass(word)?|secret|token|cookie|authorization|api[-_]?key|^sid$|session/i;
const PERSONAL_NAME = /^(first_?name|last_?name|full_?name|student_?name|phone|mobile|dob|date_of_birth|address)$/i;
const PERSON_SIBLING = /^(student_?id|employee_?id|patient_?id|person_?id|grade|dob|phone|last_?name)$/i;

/** Deep-masks parsed JSON, including HAR {name, value} pairs and JSON or CSV held inside strings. */
export function maskStructured(v: unknown): unknown {
  if (typeof v === "string") return maskText(v);
  if (Array.isArray(v)) return v.map(maskStructured);
  if (!v || typeof v !== "object") return v;
  const o = v as Record<string, unknown>;
  const isSecretPair = typeof o.name === "string" && "value" in o && SECRET_NAME.test(o.name);
  const isPerson = Object.keys(o).some((k) => PERSON_SIBLING.test(k));
  return Object.fromEntries(
    Object.entries(o).map(([k, val]) => {
      if (isSecretPair && k === "value") return [k, "***"];
      // HAR/trace cookie lists: keep the cookie names, hide the values
      if (/^cookies$/i.test(k) && Array.isArray(val)) return [k, val.map((c) => ({ ...(c as object), value: "***" }))];
      const hide = SECRET_NAME.test(k) || PERSONAL_NAME.test(k) || (isPerson && k === "name");
      return [k, hide && (typeof val === "string" || typeof val === "number") ? "***" : maskStructured(val)];
    }),
  );
}

export function maskText(text: string): string {
  const t = text.trim();
  if (t.startsWith("{") || t.startsWith("[")) {
    try {
      return JSON.stringify(maskStructured(JSON.parse(t)));
    } catch {
      /* not JSON */
    }
  }
  return maskString(maskCsvNames(text));
}

/** A CSV with a name column next to other columns is treated as a list of people. */
function maskCsvNames(text: string): string {
  const lines = text.split("\n");
  const header = lines[0].trim().toLowerCase().split(",");
  const col = header.indexOf("name");
  if (header.length < 2 || col < 0 || lines.length < 2) return text;
  return lines
    .map((l, i) => {
      const cells = l.split(",");
      if (i === 0 || cells.length <= col) return l;
      cells[col] = "***";
      return cells.join(",");
    })
    .join("\n");
}

/** JSON Lines (trace files) are masked line by line, a HAR as a HAR, anything else as one text. */
function maskFileText(name: string, text: string): string {
  if (/^\s*\{\s*"log"\s*:/.test(text)) return maskHar(text);
  if (/\.(trace|network|stacks)$/.test(name)) return text.split("\n").map((l) => (l ? maskText(l) : l)).join("\n");
  return maskText(text);
}

interface Har {
  log: { entries: { response: { content: { mimeType?: string; text?: string } } }[] };
}

/** Masked HAR text. Only JSON bodies are kept: HTML pages are large and full of personal data. */
export function maskHar(raw: string): string {
  const har = JSON.parse(raw) as Har;
  for (const e of har.log.entries) if (!/json/i.test(e.response.content.mimeType ?? "")) delete e.response.content.text;
  return JSON.stringify(maskStructured(har), null, 1);
}

function maskTrace(zip: Uint8Array): Uint8Array {
  const files = unzipSync(zip);
  for (const [name, bytes] of Object.entries(files)) {
    // Decide by content: Playwright stores attachments without a file extension.
    if (!bytes.subarray(0, 8000).includes(0)) files[name] = strToU8(maskFileText(name, strFromU8(bytes)));
  }
  return zipSync(files);
}

export type EvidenceKey = "screenshot" | "video" | "trace" | "har" | "console" | "api";
const FILES: Record<EvidenceKey, { file: string; type: string }> = {
  screenshot: { file: "screenshot.png", type: "image/png" },
  video: { file: "video.webm", type: "video/webm" },
  trace: { file: "trace.zip", type: "application/zip" },
  har: { file: "network.har.json", type: "application/json" },
  console: { file: "console.json", type: "application/json" },
  api: { file: "api-calls.json", type: "application/json" },
};

function maskFile(key: EvidenceKey, raw: Buffer): Buffer {
  if (key === "trace") return Buffer.from(maskTrace(raw));
  if (key === "har") return Buffer.from(maskHar(raw.toString("utf8")));
  if (key === "console" || key === "api") return Buffer.from(maskText(raw.toString("utf8")));
  return raw;
}

/** Masks one file, uploads it and returns its path inside the bucket. */
export async function uploadEvidence(key: EvidenceKey, localPath: string, runId: string, resultId: string): Promise<string> {
  const body = maskFile(key, readFileSync(localPath));
  const storagePath = `${runId}/${resultId}/${FILES[key].file}`;
  const { error } = await db.storage.from("evidence").upload(storagePath, body, { contentType: FILES[key].type, upsert: true });
  if (error) throw new Error(`upload ${key}: ${error.message}`);
  return storagePath;
}
