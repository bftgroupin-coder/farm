import "server-only";
import { MongoClient, type Db } from "mongodb";

/**
 * One MongoDB client for the whole server process.
 *
 * The client is created on first use (not at import), so the app still
 * builds without credentials. In development, Next reloads modules on every
 * edit; keeping the client on `globalThis` stops each reload from opening a
 * new connection pool against Atlas.
 */

const g = globalThis as unknown as { __farmMongo?: Promise<MongoClient> };

/**
 * True when a MongoDB connection string is configured. Data modules use
 * MongoDB when it is, and the local JSON store (data/farm.json) when not, so
 * the app still runs as a demo without Atlas credentials. FARM_DATA_DIR
 * always means the local store in that folder (the Playwright tests set it).
 */
export function mongoEnabled(): boolean {
  return Boolean(process.env.MONGODB_URI) && !process.env.FARM_DATA_DIR;
}

function connectionString(): string {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI is not set. Add your MongoDB Atlas connection string to .env.local (see .env.example).",
    );
  }
  return uri;
}

export function getClient(): Promise<MongoClient> {
  g.__farmMongo ??= new MongoClient(connectionString(), {
    appName: "farm-management-system",
    maxPoolSize: 10,
    // Fail in seconds, not half a minute, when Atlas can't be reached.
    serverSelectionTimeoutMS: 10_000,
  })
    .connect()
    .catch((err) => {
      // Let the next request try again instead of caching the failure.
      g.__farmMongo = undefined;
      // Atlas answers with TLS alert 80 when this machine's IP is not on the
      // cluster's Network Access list. Say so instead of a raw OpenSSL error.
      if (/SSL alert number 80|tlsv1 alert internal error/i.test(String(err?.message))) {
        throw new Error(
          "MongoDB Atlas refused the connection: this computer's IP address is not on the cluster's " +
            "Network Access list. In Atlas, open Security → Network Access → Add IP Address → " +
            '"Add current IP address", wait about a minute, then reload.',
          { cause: err },
        );
      }
      throw err;
    });
  return g.__farmMongo;
}

export async function getDb(): Promise<Db> {
  return (await getClient()).db(process.env.MONGODB_DB || "farm");
}

/** For scripts: close the pool so the process can exit. */
export async function closeClient() {
  const client = await g.__farmMongo?.catch(() => undefined);
  g.__farmMongo = undefined;
  await client?.close();
}
