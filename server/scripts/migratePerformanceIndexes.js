import '../config/env.js';
import mongoose from 'mongoose';

export const PERFORMANCE_INDEXES = [
  {
    collection: 'shops',
    name: 'idx_shop_approved_active_rating_name',
    keys: { isApproved: 1, isActive: 1, rating: -1, name: 1 },
  },
  {
    collection: 'products',
    name: 'idx_product_shop_active_avail_created',
    keys: { shop: 1, isActive: 1, isAvailable: 1, createdAt: -1 },
  },
  {
    collection: 'orders',
    name: 'idx_order_shop_created',
    keys: { shop: 1, createdAt: -1 },
  },
  {
    collection: 'orders',
    name: 'idx_order_user_created',
    keys: { user: 1, createdAt: -1 },
  },
  {
    collection: 'notifications',
    name: 'idx_notif_user_created',
    keys: { user: 1, createdAt: -1 },
  },
  {
    collection: 'notifications',
    name: 'idx_notif_user_isread',
    keys: { user: 1, isRead: 1 },
  },
];

const normalizeKeyPattern = (keyObj) =>
  JSON.stringify(Object.entries(keyObj || {}));

export const ensurePerformanceIndexes = async (db) => {
  const results = [];

  for (const spec of PERFORMANCE_INDEXES) {
    const collection = db.collection(spec.collection);
    const existing = await collection.indexes();
    const targetPattern = normalizeKeyPattern(spec.keys);

    const match = existing.find(
      (idx) => idx.name === spec.name || normalizeKeyPattern(idx.key) === targetPattern
    );

    if (match) {
      console.log(
        `[SKIP] ${spec.collection}.${spec.name} already satisfied by existing index "${match.name}"`
      );
      results.push({ ...spec, status: 'skipped', existingName: match.name });
      continue;
    }

    await collection.createIndex(spec.keys, { name: spec.name, background: true });
    console.log(`[CREATED] ${spec.collection}.${spec.name}`);
    results.push({ ...spec, status: 'created' });
  }

  return results;
};

const run = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is not defined in environment.');
  }

  await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
  try {
    console.log('Connected to MongoDB. Running non-destructive performance index migration...');
    await ensurePerformanceIndexes(mongoose.connection.db);
    console.log('Performance index migration completed.');
  } finally {
    await mongoose.disconnect();
  }
};

const isDirectRun =
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());

if (isDirectRun) {
  run().catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
}
