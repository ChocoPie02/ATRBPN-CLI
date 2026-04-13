import fs from "fs/promises";
import path from "path";

function resolveSessionPath(fileName = ".session.json") {
  return path.join(process.cwd(), fileName);
}

export async function loadSession(fileName = ".session.json") {
  const filePath = resolveSessionPath(fileName);
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

export async function saveSession(sessionData, fileName = ".session.json") {
  const filePath = resolveSessionPath(fileName);
  const payload = {
    ...sessionData,
    updatedAt: new Date().toISOString(),
  };
  await fs.writeFile(filePath, JSON.stringify(payload, null, 2), "utf8");
}

export async function clearSession(fileName = ".session.json") {
  const filePath = resolveSessionPath(fileName);
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if (error.code !== "ENOENT") {
      throw error;
    }
  }
}
