import User from '../models/User.js';
import Installation from '../models/Installation.js';
import Order from '../models/Order.js';
import Delivery from '../models/Delivery.js';

const CACHE_TTL_MS = 5 * 1000; // 5-second cache to prevent excessive DB queries during live polling
const ACTIVE_WINDOW_MINUTES = 15;
const ACTIVE_USERS_LIST_LIMIT = 25;

let cachedOverview = null;
let cachedAtMs = 0;

export const clearUserAnalyticsCache = () => {
  cachedOverview = null;
  cachedAtMs = 0;
};

/**
 * @desc    Get simplified real-time 4-card analytics + recent active users list for Admin Dashboard
 * @route   GET /api/admin/analytics/users
 * @access  Private (Admin only)
 */
export const getUserAnalytics = async (req, res, next) => {
  try {
    const now = new Date();
    const forceRefresh = req.query?.refresh === 'true';

    if (!forceRefresh && cachedOverview && Date.now() - cachedAtMs < CACHE_TTL_MS) {
      return res.status(200).json({ ...cachedOverview, fromCache: true });
    }

    const activeCutoff = new Date(now.getTime() - ACTIVE_WINDOW_MINUTES * 60 * 1000);
    const todayUtcStr = now.toISOString().slice(0, 10);
    const startOfTodayUtc = new Date(`${todayUtcStr}T00:00:00.000Z`);

    const [
      totalAppInstalls,
      activeUsersNow,
      activeUsersList,
      deliveredOrders,
      deliveredOrdersToday,
    ] = await Promise.all([
      Installation.countDocuments(),
      User.countDocuments({
        isActive: true,
        lastActiveAt: { $gte: activeCutoff },
      }),
      User.find({
        isActive: true,
        lastActiveAt: { $gte: activeCutoff },
      })
        .select('name role lastActiveAt')
        .sort({ lastActiveAt: -1 })
        .limit(ACTIVE_USERS_LIST_LIMIT)
        .lean(),
      Order.countDocuments({ orderStatus: 'DELIVERED' }),
      Delivery.countDocuments({
        deliveredAt: { $gte: startOfTodayUtc },
      }),
    ]);

    const payload = {
      success: true,
      fromCache: false,
      updatedAt: now.toISOString(),
      totalAppInstalls,
      appUninstalls: {
        available: false,
        label: 'Uninstall count unavailable',
        reason: 'Browsers and PWAs do not provide a reliable uninstall event.',
      },
      activeUsersNow,
      activeWindowMinutes: ACTIVE_WINDOW_MINUTES,
      activeUsersList: activeUsersList.map((u) => ({
        _id: u._id,
        name: u.name,
        role: u.role,
        lastActiveAt: u.lastActiveAt,
      })),
      deliveredOrders,
      deliveredOrdersToday,
    };

    cachedOverview = payload;
    cachedAtMs = Date.now();

    return res.status(200).json(payload);
  } catch (error) {
    next(error);
  }
};
