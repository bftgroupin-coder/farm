// Starts a throwaway `next dev` for the Playwright tests.
//
// - Its own port (E2E_PORT, default 3100) and build folder, so it can run next
//   to your normal `npm run dev`.
// - Its own empty data folder (FARM_DATA_DIR), wiped on every start, so the
//   tests always begin from the demo farm and never touch data/farm.json.
//   FARM_DATA_DIR also forces the local store, so MongoDB is never used.
// - No Resend key, so no real emails go out.
import { spawn } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = process.env.E2E_PORT || "3100";
const base = path.join(root, ".e2e", port);
const dataDir = path.join(base, "data");

rmSync(dataDir, { recursive: true, force: true });
mkdirSync(dataDir, { recursive: true });

// Next adds its build folder to the tsconfig it uses. Give it a throwaway one
// so test runs never change the real tsconfig.json.
const tsconfig = path.join(base, "tsconfig.json");
writeFileSync(tsconfig, JSON.stringify({ extends: "../../tsconfig.json" }, null, 2));

const env = {
  ...process.env,
  FARM_DATA_DIR: dataDir,
  FARM_SEED_DEMO: "true",
  FARM_TIMEZONE: "Asia/Kolkata",
  NEXT_DIST_DIR: path.posix.join(".e2e", port, "next"),
  NEXT_TSCONFIG_PATH: path.posix.join(".e2e", port, "tsconfig.json"),
  NEXT_PUBLIC_SITE_URL: `http://localhost:${port}`,
  NEXT_TELEMETRY_DISABLED: "1",
  SESSION_SECRET: "playwright-e2e-session-secret-0123456789",
  // Empty values stop Next from filling these in from .env.local.
  MONGODB_URI: "",
  MONGODB_DB: "",
  RESEND_API_KEY: "",
  MAIL_FROM: "",
  // Bills go to the test data folder, never to the real Cloudinary account.
  CLOUDINARY_URL: "",
  CLOUDINARY_CLOUD_NAME: "",
  CLOUDINARY_API_KEY: "",
  CLOUDINARY_API_SECRET: "",
};

const next = path.join(root, "node_modules", "next", "dist", "bin", "next");
const child = spawn(process.execPath, [next, "dev", "--port", port], { cwd: root, env, stdio: "inherit" });

const stop = () => child.kill();
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.on("exit", stop);
child.on("exit", (code) => process.exit(code ?? 0));
