import Installation from '../models/Installation.js';
import User from '../models/User.js';
import UserDailyActivity from '../models/UserDailyActivity.js';
import DeletedAccount from '../models/DeletedAccount.js';

const ANALYTICS_CACHE_TTL_MS = 60 * 1000; // 60 seconds
const analyticsCache = new Map();

export const clearAnalyticsCache = () => {
  analyticsCache.clear();
};

const toUtcDateStr = (date) => date.toISOString().slice(0, 10);

const addUtcDays = (dateStr, days) => {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return toUtcDateStr(d);
};

const buildUtcDateRange = (startStr, endStr) => {
  const dates = [];
  let cursor = startStr;
  while (cursor <= endStr) {
    dates.push(cursor);
    cursor = addUtcDays(cursor, 1);
  }
  return dates;
};

const VALID_ROLES = new Set(['STUDENT', 'SHOPKEEPER', 'DELIVERY_BOY', 'ADMIN']);

/**
 * @desc    Register or update PWA app installation with unique installationId
 * @route   POST /api/analytics/install
 * @access  Public (Optional authenticated user)
 */
export const registerInstallation = async (req, res, next) => {
  try {
    const { installationId, platform } = req.body;

    if (!installationId || typeof installationId !== 'string' || !installationId.trim()) {
      return res.status(400).json({ success: false, message: 'Valid installationId is required' });
    }

    const cleanInstallationId = installationId.trim();
    const validPlatforms = ['android', 'ios', 'desktop', 'mobile', 'unknown'];
    const cleanPlatform = validPlatforms.includes(platform?.toLowerCase()) ? platform.toLowerCase() : 'unknown';

    const userId = req.user?._id || null;
    const now = new Date();

    const existing = await Installation.findOne({ installationId: cleanInstallationId });
    const isNew = !existing;

    // Atomic upsert: Update existing record or create new unique installation record
    const installation = await Installation.findOneAndUpdate(
      { installationId: cleanInstallationId },
      {
        $set: {
          platform: cleanPlatform,
          lastSeenAt: now,
          ...(userId && { user: userId }),
        },
        $setOnInsert: {
          installedAt: now,
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      }
    );

    return res.status(200).json({
      success: true,
      message: isNew ? 'App installation registered successfully' : 'App installation updated',
      installationId: installation.installationId,
      isNew,
    });
  } catch (error) {
    // Handle potential index race condition smoothly
    if (error.code === 11000) {
      try {
        const existing = await Installation.findOne({ installationId: req.body.installationId?.trim() });
        return res.status(200).json({
          success: true,
          message: 'App installation already registered',
          installationId: existing?.installationId,
          isNew: false,
        });
      } catch (findErr) {
        return next(findErr);
      }
    }
    next(error);
  }
};

/**
 * @desc    Get PWA installation metrics for Admin Dashboard
 * @route   GET /api/analytics/installations OR GET /api/admin/analytics/installations
 * @access  Private (Admin only)
 */
export const getInstallationAnalytics = async (req, res, next) => {
  try {
    const totalInstalls = await Installation.countDocuments();

    // Platform breakdown stats
    const breakdown = {
      android: await Installation.countDocuments({ platform: 'android' }),
      ios: await Installation.countDocuments({ platform: 'ios' }),
      mobile: await Installation.countDocuments({ platform: 'mobile' }),
      desktop: await Installation.countDocuments({ platform: 'desktop' }),
      unknown: await Installation.countDocuments({ platform: 'unknown' }),
    };

    return res.status(200).json({
      success: true,
      totalInstalls,
      breakdown,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get comprehensive User Activity, Retention & Trend Analytics for Admin Dashboard
 * @route   GET /api/admin/analytics/users
 * @access  Private (Admin only)
 */
export const getUserAnalytics = async (req, res, next) => {
  try {
    const now = new Date();
    const todayStr = toUtcDateStr(now);

    const rawEnd = typeof req.query.endDate === 'string' ? req.query.endDate.trim() : '';
    const rawStart = typeof req.query.startDate === 'string' ? req.query.startDate.trim() : '';
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

    const endDate = dateRegex.test(rawEnd) && rawEnd <= todayStr ? rawEnd : todayStr;
    const defaultStart = addUtcDays(endDate, -29);
    let startDate = dateRegex.test(rawStart) && rawStart <= endDate ? rawStart : defaultStart;

    // Cap range to 180 days to keep response fast and bounded
    const minAllowedStart = addUtcDays(endDate, -179);
    if (startDate < minAllowedStart) {
      startDate = minAllowedStart;
    }

    const rawRole = typeof req.query.role === 'string' ? req.query.role.trim().toUpperCase() : 'ALL';
    const roleFilter = VALID_ROLES.has(rawRole) ? rawRole : 'ALL';
    const bypassCache = req.query.refresh === 'true';

    const cacheKey = `${startDate}:${endDate}:${roleFilter}`;
    const cached = analyticsCache.get(cacheKey);
    if (!bypassCache && cached && Date.now() - cached.timestamp < ANALYTICS_CACHE_TTL_MS) {
      return res.status(200).json({ ...cached.data, cached: true });
    }

    const userMatch = roleFilter === 'ALL' ? {} : { role: roleFilter };
    const activityRoleMatch = roleFilter === 'ALL' ? {} : { role: roleFilter };

    const todayStart = new Date(`${todayStr}T00:00:00.000Z`);
    const weekStartStr = addUtcDays(todayStr, -6);
    const monthStartStr = addUtcDays(todayStr, -29);
    const weekStartDate = new Date(`${weekStartStr}T00:00:00.000Z`);
    const monthStartDate = new Date(`${monthStartStr}T00:00:00.000Z`);

    const inactive7Cutoff = new Date(now.getTime() - 7 * 86400000);
    const inactive30Cutoff = new Date(now.getTime() - 30 * 86400000);
    const inactive60Cutoff = new Date(now.getTime() - 60 * 86400000);

    const trendLookbackStartStr = addUtcDays(startDate, -29);
    const rangeStartDate = new Date(`${startDate}T00:00:00.000Z`);
    const rangeEndDate = new Date(`${endDate}T23:59:59.999Z`);

    const [
      userSummaryAgg,
      deletedCount,
      dailyActivityByDate,
      wauDistinctAgg,
      mauDistinctAgg,
      registrationTrendAgg,
      installStatsAgg,
    ] = await Promise.all([
      // 1. User overview + inactivity counts via indexed single-pass $facet
      User.aggregate([
        { $match: userMatch },
        {
          $facet: {
            totals: [
              {
                $group: {
                  _id: null,
                  totalRegisteredUsers: { $sum: 1 },
                  enabledAccountsCount: {
                    $sum: { $cond: [{ $eq: ['$isActive', true] }, 1, 0] },
                  },
                  totalCurrentlyActiveUsers: {
                    $sum: {
                      $cond: [
                        {
                          $and: [
                            { $eq: ['$isActive', true] },
                            { $ne: ['$lastActiveAt', null] },
                            { $gte: ['$lastActiveAt', monthStartDate] },
                          ],
                        },
                        1,
                        0,
                      ],
                    },
                  },
                  neverActiveUsers: {
                    $sum: { $cond: [{ $eq: ['$lastActiveAt', null] }, 1, 0] },
                  },
                  newRegistrationsToday: {
                    $sum: { $cond: [{ $gte: ['$createdAt', todayStart] }, 1, 0] },
                  },
                  newRegistrationsThisWeek: {
                    $sum: { $cond: [{ $gte: ['$createdAt', weekStartDate] }, 1, 0] },
                  },
                  newRegistrationsThisMonth: {
                    $sum: { $cond: [{ $gte: ['$createdAt', monthStartDate] }, 1, 0] },
                  },
                  inactive7Days: {
                    $sum: {
                      $cond: [
                        {
                          $and: [
                            { $ne: ['$lastActiveAt', null] },
                            { $lt: ['$lastActiveAt', inactive7Cutoff] },
                          ],
                        },
                        1,
                        0,
                      ],
                    },
                  },
                  inactive30Days: {
                    $sum: {
                      $cond: [
                        {
                          $and: [
                            { $ne: ['$lastActiveAt', null] },
                            { $lt: ['$lastActiveAt', inactive30Cutoff] },
                          ],
                        },
                        1,
                        0,
                      ],
                    },
                  },
                  inactive60PlusDays: {
                    $sum: {
                      $cond: [
                        {
                          $and: [
                            { $ne: ['$lastActiveAt', null] },
                            { $lt: ['$lastActiveAt', inactive60Cutoff] },
                          ],
                        },
                        1,
                        0,
                      ],
                    },
                  },
                  eligibleFor7DayRetention: {
                    $sum: { $cond: [{ $lt: ['$createdAt', weekStartDate] }, 1, 0] },
                  },
                  retainedInLast7Days: {
                    $sum: {
                      $cond: [
                        {
                          $and: [
                            { $lt: ['$createdAt', weekStartDate] },
                            { $ne: ['$lastActiveAt', null] },
                            { $gte: ['$lastActiveAt', weekStartDate] },
                          ],
                        },
                        1,
                        0,
                      ],
                    },
                  },
                },
              },
            ],
          },
        },
      ]),

      // 2. Deleted accounts count (non-PII audit records)
      DeletedAccount.countDocuments(activityRoleMatch),

      // 3. Daily unique active users & new/returning split over [startDate - 29d .. endDate]
      UserDailyActivity.aggregate([
        {
          $match: {
            ...activityRoleMatch,
            date: { $gte: trendLookbackStartStr, $lte: endDate },
          },
        },
        {
          $group: {
            _id: '$date',
            users: { $addToSet: '$user' },
            newUsers: { $sum: { $cond: [{ $eq: ['$isNewUser', true] }, 1, 0] } },
            returningUsers: { $sum: { $cond: [{ $eq: ['$isNewUser', false] }, 1, 0] } },
          },
        },
      ]),

      // 4. Current WAU (last 7 UTC days including today)
      UserDailyActivity.aggregate([
        {
          $match: {
            ...activityRoleMatch,
            date: { $gte: weekStartStr, $lte: todayStr },
          },
        },
        { $group: { _id: '$user' } },
        { $count: 'count' },
      ]),

      // 5. Current MAU (last 30 UTC days including today)
      UserDailyActivity.aggregate([
        {
          $match: {
            ...activityRoleMatch,
            date: { $gte: monthStartStr, $lte: todayStr },
          },
        },
        { $group: { _id: '$user' } },
        { $count: 'count' },
      ]),

      // 6. Daily registrations in selected range
      User.aggregate([
        {
          $match: {
            ...userMatch,
            createdAt: { $gte: rangeStartDate, $lte: rangeEndDate },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' },
            },
            count: { $sum: 1 },
          },
        },
      ]),

      // 7. Separate PWA installation metrics
      Installation.aggregate([
        {
          $facet: {
            summary: [
              {
                $group: {
                  _id: null,
                  totalInstalls: { $sum: 1 },
                  linkedUsersCount: {
                    $sum: { $cond: [{ $ne: ['$user', null] }, 1, 0] },
                  },
                  activeInstallsLast30Days: {
                    $sum: { $cond: [{ $gte: ['$lastSeenAt', monthStartDate] }, 1, 0] },
                  },
                },
              },
            ],
            byPlatform: [
              {
                $group: {
                  _id: '$platform',
                  count: { $sum: 1 },
                },
              },
            ],
          },
        },
      ]),
    ]);

    const totals = userSummaryAgg[0]?.totals?.[0] || {
      totalRegisteredUsers: 0,
      enabledAccountsCount: 0,
      totalCurrentlyActiveUsers: 0,
      neverActiveUsers: 0,
      newRegistrationsToday: 0,
      newRegistrationsThisWeek: 0,
      newRegistrationsThisMonth: 0,
      inactive7Days: 0,
      inactive30Days: 0,
      inactive60PlusDays: 0,
      eligibleFor7DayRetention: 0,
      retainedInLast7Days: 0,
    };

    // Map daily activity for fast lookup
    const activityByDateMap = new Map();
    for (const row of dailyActivityByDate) {
      activityByDateMap.set(row._id, {
        userIds: (row.users || []).map((id) => id.toString()),
        dau: (row.users || []).length,
        newUsers: row.newUsers || 0,
        returningUsers: row.returningUsers || 0,
      });
    }

    const registrationsByDateMap = new Map();
    for (const row of registrationTrendAgg) {
      registrationsByDateMap.set(row._id, row.count || 0);
    }

    // Build daily trend series with rolling 7d WAU and 30d MAU
    const trendDates = buildUtcDateRange(startDate, endDate);
    let rangeNewUsersSum = 0;
    let rangeReturningUsersSum = 0;

    const trends = trendDates.map((dateStr) => {
      const dayEntry = activityByDateMap.get(dateStr) || {
        userIds: [],
        dau: 0,
        newUsers: 0,
        returningUsers: 0,
      };

      const wauSet = new Set();
      for (let offset = -6; offset <= 0; offset += 1) {
        const d = addUtcDays(dateStr, offset);
        const entry = activityByDateMap.get(d);
        if (entry) {
          for (const uid of entry.userIds) wauSet.add(uid);
        }
      }

      const mauSet = new Set();
      for (let offset = -29; offset <= 0; offset += 1) {
        const d = addUtcDays(dateStr, offset);
        const entry = activityByDateMap.get(d);
        if (entry) {
          for (const uid of entry.userIds) mauSet.add(uid);
        }
      }

      rangeNewUsersSum += dayEntry.newUsers;
      rangeReturningUsersSum += dayEntry.returningUsers;

      return {
        date: dateStr,
        registrations: registrationsByDateMap.get(dateStr) || 0,
        dau: dayEntry.dau,
        wau: wauSet.size,
        mau: mauSet.size,
        newUsers: dayEntry.newUsers,
        returningUsers: dayEntry.returningUsers,
      };
    });

    const todayActivity = activityByDateMap.get(todayStr) || {
      dau: 0,
      newUsers: 0,
      returningUsers: 0,
    };

    const dau = todayActivity.dau;
    const wau = wauDistinctAgg[0]?.count || 0;
    const mau = mauDistinctAgg[0]?.count || 0;
    const retentionRate =
      totals.eligibleFor7DayRetention > 0
        ? Math.round((totals.retainedInLast7Days / totals.eligibleFor7DayRetention) * 1000) / 10
        : 0;
    const dauToMauStickiness = mau > 0 ? Math.round((dau / mau) * 1000) / 10 : 0;

    const installSummary = installStatsAgg[0]?.summary?.[0] || {
      totalInstalls: 0,
      linkedUsersCount: 0,
      activeInstallsLast30Days: 0,
    };
    const installBreakdown = {
      android: 0,
      ios: 0,
      mobile: 0,
      desktop: 0,
      unknown: 0,
    };
    for (const item of installStatsAgg[0]?.byPlatform || []) {
      if (Object.prototype.hasOwnProperty.call(installBreakdown, item._id)) {
        installBreakdown[item._id] = item.count;
      }
    }

    const payload = {
      success: true,
      filters: {
        startDate,
        endDate,
        role: roleFilter,
        timezone: 'UTC',
      },
      generatedAt: now.toISOString(),
      overview: {
        totalRegisteredUsers: totals.totalRegisteredUsers,
        totalCurrentlyActiveUsers: totals.totalCurrentlyActiveUsers,
        enabledAccountsCount: totals.enabledAccountsCount,
        totalDeletedAccounts: deletedCount,
        neverActiveUsers: totals.neverActiveUsers,
        newRegistrationsToday: totals.newRegistrationsToday,
        newRegistrationsThisWeek: totals.newRegistrationsThisWeek,
        newRegistrationsThisMonth: totals.newRegistrationsThisMonth,
      },
      activeUsers: {
        dau,
        wau,
        mau,
        dauToMauStickiness,
      },
      retentionAndEngagement: {
        activeToday: dau,
        activeLast7Days: wau,
        activeLast30Days: mau,
        newUsersToday: todayActivity.newUsers,
        returningUsersToday: todayActivity.returningUsers,
        newUserEventsInRange: rangeNewUsersSum,
        returningUserEventsInRange: rangeReturningUsersSum,
        inactive7Days: totals.inactive7Days,
        inactive30Days: totals.inactive30Days,
        inactive60PlusDays: totals.inactive60PlusDays,
        retentionRate,
        eligibleFor7DayRetention: totals.eligibleFor7DayRetention,
        retainedInLast7Days: totals.retainedInLast7Days,
      },
      trends,
      installations: {
        totalInstalls: installSummary.totalInstalls,
        linkedUsersCount: installSummary.linkedUsersCount,
        activeInstallsLast30Days: installSummary.activeInstallsLast30Days,
        breakdown: installBreakdown,
        uninstallationNote:
          'Browsers do not reliably notify web apps when a PWA is uninstalled. Invalid FCM push tokens are cleaned up automatically but are not counted as confirmed app uninstallations.',
      },
      definitions: {
        dau: 'Unique registered users with >= 1 meaningful authenticated action on the current UTC date.',
        wau: 'Unique registered users with >= 1 meaningful authenticated action in the last 7 UTC days (inclusive of today).',
        mau: 'Unique registered users with >= 1 meaningful authenticated action in the last 30 UTC days (inclusive of today).',
        currentlyActive: 'Existing enabled accounts (isActive: true) with meaningful activity in the last 30 UTC days.',
        neverActive: 'Registered users whose lastActiveAt is null (registered but never performed post-registration activity).',
        inactive7Days: 'Previously active users whose lastActiveAt is more than 7 days ago.',
        inactive30Days: 'Previously active users whose lastActiveAt is more than 30 days ago.',
        inactive60PlusDays: 'Previously active users whose lastActiveAt is 60 or more days ago.',
        retentionRate: 'Percentage of users registered > 7 days ago who were active in the last 7 UTC days.',
        newVsReturning: 'New users are active on the same UTC date they registered; returning users were registered on an earlier UTC date.',
      },
    };

    analyticsCache.set(cacheKey, { timestamp: Date.now(), data: payload });
    return res.status(200).json({ ...payload, cached: false });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc    Get paginated non-sensitive user activity breakdown for Admin Dashboard
 * @route   GET /api/admin/analytics/users/breakdown
 * @access  Private (Admin only)
 */
export const getUserActivityBreakdown = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 15));
    const skip = (page - 1) * limit;

    const rawRole = typeof req.query.role === 'string' ? req.query.role.trim().toUpperCase() : 'ALL';
    const activityFilter = typeof req.query.activityFilter === 'string' ? req.query.activityFilter.trim() : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const now = new Date();
    const todayStr = toUtcDateStr(now);
    const todayStart = new Date(`${todayStr}T00:00:00.000Z`);
    const weekStart = new Date(`${addUtcDays(todayStr, -6)}T00:00:00.000Z`);
    const monthStart = new Date(`${addUtcDays(todayStr, -29)}T00:00:00.000Z`);
    const inactive7Cutoff = new Date(now.getTime() - 7 * 86400000);
    const inactive30Cutoff = new Date(now.getTime() - 30 * 86400000);
    const inactive60Cutoff = new Date(now.getTime() - 60 * 86400000);

    const query = {};
    if (VALID_ROLES.has(rawRole)) {
      query.role = rawRole;
    }

    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.name = { $regex: escaped, $options: 'i' };
    }

    switch (activityFilter) {
      case 'active_today':
        query.lastActiveAt = { $gte: todayStart };
        break;
      case 'active_7d':
        query.lastActiveAt = { $gte: weekStart };
        break;
      case 'active_30d':
        query.lastActiveAt = { $gte: monthStart };
        break;
      case 'inactive_7d':
        query.lastActiveAt = { $ne: null, $lt: inactive7Cutoff };
        break;
      case 'inactive_30d':
        query.lastActiveAt = { $ne: null, $lt: inactive30Cutoff };
        break;
      case 'inactive_60d':
        query.lastActiveAt = { $ne: null, $lt: inactive60Cutoff };
        break;
      case 'never_active':
        query.lastActiveAt = null;
        break;
      default:
        break;
    }

    const [users, total] = await Promise.all([
      User.find(query)
        .select('_id name role customerType accountStatus isActive createdAt firstActiveAt lastActiveAt')
        .sort({ lastActiveAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(query),
    ]);

    return res.status(200).json({
      success: true,
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      users,
    });
  } catch (error) {
    next(error);
  }
};
