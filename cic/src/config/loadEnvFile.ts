import { statSync } from "node:fs";
import { resolve } from "node:path";
import { ConfigError } from "./index";

/**
 * Load `.env` from the current working directory into process.env.
 *
 * - Fails when the file is missing, so a misplaced start never runs on defaults.
 * - Variables already present in the real environment win over the file.
 * - `SKIP_ENV_FILE=true` skips the file; docker compose sets it because it injects
 *   the same variables through `env_file`.
 */
export function loadEnvFile(
  env: NodeJS.ProcessEnv = process.env,
  path: string = resolve(process.cwd(), ".env"),
): void {
  if (env.SKIP_ENV_FILE === "true") return;

  let isFile = false;
  try {
    isFile = statSync(path).isFile();
  } catch {
    /* handled below */
  }
  if (!isFile) {
    throw new ConfigError(`Missing .env file at ${path}. Create it with: cp .env.template .env`);
  }

  try {
    process.loadEnvFile(path);
  } catch {
    throw new ConfigError(`Cannot read .env file at ${path}`);
  }
}
