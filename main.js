import fs from "fs/promises";
import path from "path";
import Menu from "./src/menu.js";
import log from "./src/utils/logger.js";
import banner from "./src/utils/banner.js";

async function loadConfig() {
  const configPath = path.join(process.cwd(), "config.json");
  const raw = await fs.readFile(configPath, "utf8");
  return JSON.parse(raw);
}

async function run() {
  try {
    console.log(banner);
    const config = await loadConfig();
    const menu = new Menu(config);
    await menu.start();
  } catch (error) {
    log.error("Fatal error:", error.message || String(error));
    process.exitCode = 1;
  }
}

run();
