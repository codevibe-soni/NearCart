import mongoose from 'mongoose';
import Shop from '../models/Shop.js';
import Category from '../models/Category.js';
import { getShopClosureStatus } from '../utils/shopClosure.js';

// @route   GET /api/shops
// @desc    Get all active and approved shops with search, category & optional proximity filter
// @access  Public
export const getShops = async (req, res, next) => {
  try {
    const { search, category, lat, lng, radiusKm } = req.query;

    const hasLat = lat !== undefined && lat !== '';
    const hasLng = lng !== undefined && lng !== '';

    if (hasLat !== hasLng) {
      return res.status(400).json({
        success: false,
        message: 'Both lat and lng query parameters are required together.',
      });
    }

    let hasLocation = false;
    let parsedLat = null;
    let parsedLng = null;
    let parsedRadiusKm = 5;

    if (hasLat && hasLng) {
      parsedLat = Number(lat);
      parsedLng = Number(lng);

      if (
        !Number.isFinite(parsedLat) ||
        parsedLat < -90 ||
        parsedLat > 90 ||
        !Number.isFinite(parsedLng) ||
        parsedLng < -180 ||
        parsedLng > 180
      ) {
        return res.status(400).json({
          success: false,
          message:
            'Invalid latitude or longitude. Latitude must be between -90 and 90, and longitude between -180 and 180.',
        });
      }

      if (radiusKm !== undefined && radiusKm !== '') {
        parsedRadiusKm = Number(radiusKm);
        if (!Number.isFinite(parsedRadiusKm) || parsedRadiusKm <= 0 || parsedRadiusKm > 100) {
          return res.status(400).json({
            success: false,
            message: 'Invalid radiusKm. Must be a positive number up to 100.',
          });
        }
      }

      hasLocation = true;
    }

    const query = {
      isApproved: true,
      isActive: true,
    };

    // Category filter: accepts ObjectId (preferred) or category name (backward compat)
    if (category) {
      if (mongoose.Types.ObjectId.isValid(category)) {
        query.category = new mongoose.Types.ObjectId(category);
      } else {
        // Backward compatibility: resolve category name → ObjectId via exact match
        const catDoc = await Category.findOne({
          name: { $regex: `^${category.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').trim()}$`, $options: 'i' },
        });
        if (catDoc) {
          query.category = catDoc._id;
        } else {
          // Unknown category name: use a dummy ObjectId to guarantee zero results
          query.category = new mongoose.Types.ObjectId();
        }
      }
    }

    // Search filter
    const searchCondition = search
      ? (() => {
          const searchRegex = new RegExp(search.trim(), 'i');
          return [{ name: searchRegex }, { description: searchRegex }, { foodType: searchRegex }];
        })()
      : null;

    if (!hasLocation) {
      if (searchCondition) {
        query.$or = searchCondition;
      }

      const shops = await Shop.find(query)
        .populate('category', 'name image')
        .select('-owner')
        .sort({ rating: -1, name: 1 });

      const shopsWithStatus = shops.map((s) => {
        const closure = getShopClosureStatus(s);
        const obj = s.toObject ? s.toObject() : { ...s };
        obj.isCurrentlyOpen = closure.isOpen;
        obj.closedReason = closure.displayReason;
        obj.closureDetails = closure;
        return obj;
      });

      return res.status(200).json({
        success: true,
        count: shopsWithStatus.length,
        shops: shopsWithStatus,
      });
    }

    // Location-based query: 1) Nearby shops with valid coordinates (excluding [0, 0])
    const geoQuery = {
      ...query,
      'location.type': 'Point',
      'location.coordinates': { $ne: [0, 0] },
    };
    if (searchCondition) {
      geoQuery.$or = searchCondition;
    }

    const nearbyShops = await Shop.aggregate([
      {
        $geoNear: {
          near: {
            type: 'Point',
            coordinates: [parsedLng, parsedLat],
          },
          distanceField: 'distanceMeters',
          maxDistance: parsedRadiusKm * 1000,
          spherical: true,
          query: geoQuery,
        },
      },
      {
        $lookup: {
          from: 'categories',
          localField: 'category',
          foreignField: '_id',
          as: 'category',
          pipeline: [{ $project: { name: 1, image: 1 } }],
        },
      },
      {
        $unwind: {
          path: '$category',
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $project: {
          owner: 0,
        },
      },
    ]);

    const nearbyShopsWithStatus = nearbyShops.map((s) => {
      const closure = getShopClosureStatus(s);
      return {
        ...s,
        distanceKm: Number((s.distanceMeters / 1000).toFixed(2)),
        isLocationVerified: true,
        isLegacyFallback: false,
        isCurrentlyOpen: closure.isOpen,
        closedReason: closure.displayReason,
        closureDetails: closure,
      };
    });

    // 2) Legacy fallback: shops without valid coordinates ([0, 0], missing, or malformed)
    const legacyLocationCondition = [
      { 'location.type': { $ne: 'Point' } },
      { 'location.coordinates': [0, 0] },
      { 'location.coordinates': { $exists: false } },
      { 'location.coordinates': null },
      { location: { $exists: false } },
      { location: null },
      { 'location.coordinates': { $size: 0 } },
      { 'location.coordinates': { $size: 1 } },
      { 'location.coordinates.0': { $not: { $type: 'number' } } },
      { 'location.coordinates.1': { $not: { $type: 'number' } } },
    ];

    const legacyQuery = { ...query };
    if (searchCondition) {
      legacyQuery.$and = [{ $or: searchCondition }, { $or: legacyLocationCondition }];
    } else {
      legacyQuery.$or = legacyLocationCondition;
    }

    const legacyShops = await Shop.find(legacyQuery)
      .populate('category', 'name image')
      .select('-owner')
      .sort({ rating: -1, name: 1 });

    const legacyShopsWithStatus = legacyShops.map((s) => {
      const closure = getShopClosureStatus(s);
      const obj = s.toObject ? s.toObject() : { ...s };
      obj.distanceKm = null;
      obj.isLocationVerified = false;
      obj.isLegacyFallback = true;
      obj.isCurrentlyOpen = closure.isOpen;
      obj.closedReason = closure.displayReason;
      obj.closureDetails = closure;
      return obj;
    });

    const combinedShops = [...nearbyShopsWithStatus, ...legacyShopsWithStatus];

    return res.status(200).json({
      success: true,
      count: combinedShops.length,
      nearbyCount: nearbyShopsWithStatus.length,
      legacyCount: legacyShopsWithStatus.length,
      shops: combinedShops,
    });
  } catch (error) {
    next(error);
  }
};

// @route   GET /api/shops/:id
// @desc    Get approved & active shop by ID
// @access  Public
export const getShopById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid shop ID format',
      });
    }

    const shop = await Shop.findOne({
      _id: id,
      isApproved: true,
      isActive: true,
    })
      .populate('category', 'name image')
      .select('-owner');

    if (!shop) {
      return res.status(404).json({
        success: false,
        message: 'Shop not found or currently unavailable',
      });
    }

    const closure = getShopClosureStatus(shop);
    const shopObj = shop.toObject ? shop.toObject() : { ...shop };
    shopObj.isCurrentlyOpen = closure.isOpen;
    shopObj.closedReason = closure.displayReason;
    shopObj.closureDetails = closure;

    res.status(200).json({
      success: true,
      shop: shopObj,
      closureStatus: closure,
    });
  } catch (error) {
    next(error);
  }
};
