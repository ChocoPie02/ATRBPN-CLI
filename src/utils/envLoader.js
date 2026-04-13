import fs from "fs/promises";
import path from "path";

export const DEFAULT_ENV = {
  USERNAME: "",
  PASSWORD: "",
  BASE_URL: "https://skb.atrbpn.go.id",
  LOGIN_URL: "https://login.atrbpn.go.id",
  KANTOR_ID: "",
  LOG_LEVEL: "info",
};

function parseEnv(content) {
  const parsed = {};
  const lines = content.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const idx = line.indexOf("=");
    if (idx === -1) {
      continue;
    }

    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim();
    if (key) {
      parsed[key] = value;
    }
  }

  return parsed;
}

function serializeEnv(envObj) {
  const lines = [];
  for (const [key, value] of Object.entries(envObj)) {
    lines.push(`${key}=${value ?? ""}`);
  }
  return `${lines.join("\n")}\n`;
}

export async function ensureEnvFile(envPath = path.join(process.cwd(), ".env")) {
  try {
    await fs.access(envPath);
  } catch {
    const content = serializeEnv(DEFAULT_ENV);
    await fs.writeFile(envPath, content, "utf8");
  }
}

export async function readEnvConfig(envPath = path.join(process.cwd(), ".env")) {
  await ensureEnvFile(envPath);
  const raw = await fs.readFile(envPath, "utf8");
  const parsed = parseEnv(raw);
  return { ...DEFAULT_ENV, ...parsed };
}

export async function upsertEnvValues(values, envPath = path.join(process.cwd(), ".env")) {
  const current = await readEnvConfig(envPath);
  const merged = { ...current, ...values };
  await fs.writeFile(envPath, serializeEnv(merged), "utf8");
  return merged;
}
