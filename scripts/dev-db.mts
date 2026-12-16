/**
 * Starts a local MongoDB using mongodb-memory-server (no installation needed).
 *   npm run db
 * Keeps running on mongodb://127.0.0.1:27017/bechedaw until you stop it.
 */
import { MongoMemoryServer } from "mongodb-memory-server";

const mongod = await MongoMemoryServer.create({
  instance: { ip: "127.0.0.1", port: 27017, dbName: "bechedaw" },
  binary: { version: "7.0.14" },
});

console.log(`🧪 Local MongoDB ready at ${mongod.getUri()}`);
console.log("   Press Ctrl+C to stop.");

process.on("SIGINT", async () => {
  await mongod.stop();
  process.exit(0);
});
