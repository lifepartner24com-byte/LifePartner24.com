import { MongoMemoryReplSet } from "mongodb-memory-server";

let replSet: MongoMemoryReplSet | null = null;

export async function setup(): Promise<void> {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  process.env.LP24_TEST_MONGO_URI = replSet.getUri();
}

export async function teardown(): Promise<void> {
  if (replSet) {
    await replSet.stop();
    replSet = null;
  }
}
