import User from '../models/User.js';
import UserDailyActivity from '../models/UserDailyActivity.js';

export const ACTIVITY_THROTTLE_MS = 5 * 60 * 1000; // 5 minutes per user

// In-memory throttle map: userId -> lastTrackedMs
const recentActivityMap = new Map();

// Background polling, heartbeats, and non-user-engagement endpoints to exclude
const EXCLUDED_URL_PREFIXES = [
  '/api/notifications',
  '/api/health',
  '/api/auth/socket-token',
  '/api/auth/logout',
  '/api/analytics',
  '/api/admin/analytics',
];

export const isExcludedFromActivityTracking = (req) => {
  if (!req) return false;
  if (req.method === 'OPTIONS') return true;

  const url = (req.originalUrl || req.url || '').split('?')[0];
  return EXCLUDED_URL_PREFIXES.some((prefix) => url.startsWith(prefix));
};

const pruneThrottleMapIfNeeded = (nowMs) => {
  if (recentActivityMap.size <= 10000) return;
  for (const [key, ts] of recentActivityMap.entries()) {
    if (nowMs - ts >= ACTIVITY_THROTTLE_MS) {
      recentActivityMap.delete(key);
    }
  }
};

export const resetActivityThrottleCache = () => {
  recentActivityMap.clear();
};

/**
 * Record meaningful authenticated user activity with 5-minute deduplication/throttling.
 * Non-blocking when called from middleware unless awaited explicitly.
 */
export const recordMeaningfulActivity = async (user, req = null, now = new Date()) => {
  try {
    if (!user || !user._id || user.isActive === false) return false;
    if (req && isExcludedFromActivityTracking(req)) return false;

    const userIdStr = user._id.toString();
    const nowMs = now.getTime();
    const lastTracked = recentActivityMap.get(userIdStr);

    if (lastTracked && nowMs - lastTracked < ACTIVITY_THROTTLE_MS) {
      return false;
    }

    pruneThrottleMapIfNeeded(nowMs);
    recentActivityMap.set(userIdStr, nowMs);

    const utcDateStr = now.toISOString().slice(0, 10); // YYYY-MM-DD (UTC)
    const createdDateStr = user.createdAt
      ? new Date(user.createdAt).toISOString().slice(0, 10)
      : null;
    const isNewUser = createdDateStr === utcDateStr;
    const throttleCutoff = new Date(nowMs - ACTIVITY_THROTTLE_MS);

    const userUpdateSet = { lastActiveAt: now };
    if (!user.firstActiveAt) {
      userUpdateSet.firstActiveAt = now;
    }

    await Promise.all([
      User.updateOne(
        {
          _id: user._id,
          $or: [{ lastActiveAt: null }, { lastActiveAt: { $lt: throttleCutoff } }],
        },
        { $set: userUpdateSet }
      ),
      UserDailyActivity.updateOne(
        { user: user._id, date: utcDateStr },
        {
          $set: {
            lastActivityAt: now,
            role: user.role || 'STUDENT',
          },
          $inc: { activityCount: 1 },
          $setOnInsert: {
            firstActivityAt: now,
            isNewUser,
          },
        },
        { upsert: true }
      ),
    ]);

    return true;
  } catch (err) {
    // Activity tracking must never break core user requests
    console.error('[ActivityTracker] Failed to record activity:', err.message);
    return false;
  }
};
