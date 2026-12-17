import path from "node:path";

/** Same port and folders as e2e/server.mjs. */
export const PORT = process.env.E2E_PORT || "3100";
export const E2E_DIR = path.resolve(__dirname, "..", "..", ".e2e", PORT);
export const DATA_DIR = path.join(E2E_DIR, "data");
export const FARM_FILE = path.join(DATA_DIR, "farm.json");
/** A copy of the freshly seeded demo farm, taken once by the setup project. */
export const PRISTINE_FILE = path.join(E2E_DIR, "pristine-farm.json");
/** The owner's signed-in browser state, saved by the setup project. */
export const OWNER_STATE = path.join(E2E_DIR, "owner.json");
