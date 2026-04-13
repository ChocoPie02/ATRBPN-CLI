import chalk from "chalk";

const SERVICE_TAG = "[ SKB Berkas ]";

function toStringValue(value) {
  if (value === undefined || value === null || value === "") {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

const logger = {
  log(level, message, value = "") {
    const now = new Date().toLocaleString();
    const levelUpper = String(level || "info").toUpperCase();

    const levelColors = {
      INFO: chalk.cyanBright,
      WARN: chalk.yellow,
      ERROR: chalk.red,
      SUCCESS: chalk.green,
      DEBUG: chalk.magenta,
    };

    const color = levelColors[levelUpper] || chalk.white;
    const base = `${chalk.cyanBright(SERVICE_TAG)} ${chalk.gray(`[ ${now} ]`)} ${color(`[ ${levelUpper} ]`)} ${message}`;

    const valueText = toStringValue(value);
    if (!valueText) {
      console.log(base);
      return;
    }

    if (levelUpper === "ERROR") {
      console.log(`${base} ${chalk.red(valueText)}`);
    } else if (levelUpper === "WARN") {
      console.log(`${base} ${chalk.yellow(valueText)}`);
    } else {
      console.log(`${base} ${chalk.green(valueText)}`);
    }
  },

  info(message, value = "") {
    logger.log("INFO", message, value);
  },

  warn(message, value = "") {
    logger.log("WARN", message, value);
  },

  error(message, value = "") {
    logger.log("ERROR", message, value);
  },

  success(message, value = "") {
    logger.log("SUCCESS", message, value);
  },

  debug(message, value = "") {
    logger.log("DEBUG", message, value);
  },
};

export default logger;
