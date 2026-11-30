import type { Logger } from "./services.js";

function line(level: string, obj: unknown, msg?: string) {
  const base = typeof obj === "object" && obj !== null ? obj : { value: obj };
  return JSON.stringify({ level, time: new Date().toISOString(), msg, ...base });
}

export const consoleLogger: Logger = {
  info: (obj, msg) => console.log(line("info", obj, msg)),
  warn: (obj, msg) => console.warn(line("warn", obj, msg)),
  error: (obj, msg) => console.error(line("error", obj, msg)),
};

export const silentLogger: Logger = { info() {}, warn() {}, error() {} };
