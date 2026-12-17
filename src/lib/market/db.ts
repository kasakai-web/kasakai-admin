import "server-only";
import { MongoClient, type Db } from "mongodb";

/* The scraper's database (kasakai-scraper → its own Atlas cluster), read with a
   READ-ONLY user. Nothing in the viewer writes. MARKET_MONGO_URI is a server-only
   variable (no NEXT_PUBLIC_), and `server-only` makes importing this module from a
   client component a build error, so the connection string cannot reach a browser. */

const cache = globalThis as unknown as { __marketMongo?: Promise<MongoClient> };

export function marketDbConfigured(): boolean {
  return Boolean(process.env.MARKET_MONGO_URI);
}

export async function getMarketDb(): Promise<Db> {
  const uri = process.env.MARKET_MONGO_URI;
  if (!uri) throw new Error("MARKET_MONGO_URI is not set");
  const name = process.env.MARKET_MONGO_DB || "kasakai_scraper";
  // The same rule the scraper enforces: never point this at KasaKai's own data.
  if (!name.includes("scraper")) throw new Error(`refusing database "${name}": not a scraper database`);
  // One client per server process, kept across dev hot-reloads.
  cache.__marketMongo ??= new MongoClient(uri, {
    appName: "kasakai-admin-market",
    maxPoolSize: 5,
    serverSelectionTimeoutMS: 10_000,
  })
    .connect()
    .catch((error: unknown) => {
      cache.__marketMongo = undefined; // let the next request try again
      throw error;
    });
  return (await cache.__marketMongo).db(name);
}
