import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "@playwright/test";

// Load ADMIN_EMAIL / ADMIN_PASSWORD from the project's local .env (never committed) without extra deps.
const envFile = resolve(__dirname, "..", ".env");
if (existsSync(envFile)) {
  for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}

/**
 * End-to-end tests against the REAL running stack: backend on :8000, frontend on :3000, Ollama on :11434.
 * Start them first (scripts/start.ps1 or start.sh). Uses the locally installed Google Chrome.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 180_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  outputDir: "../.playwright-mcp/test-results",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://127.0.0.1:3000",
    channel: "chrome",
    trace: "off",
    screenshot: "only-on-failure",
  },
});
