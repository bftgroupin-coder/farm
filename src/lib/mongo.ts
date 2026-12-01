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
 * the app still runs as a demo without Atlas credentials.
 */
export function mongoEnabled(): boolean {
  return Boolean(process.env.MONGODB_URI);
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
  })
    .connect()
    .catch((err) => {
      // Let the next request try again instead of caching the failure.
      g.__farmMongo = undefined;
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
