import mongoose from 'mongoose';
import HomeMedia from '../models/HomeMedia.js';
import cloudinary, { isCloudinaryConfigured } from '../config/cloudinary.js';
import { validateAndDetectMedia } from './announcementController.js';

const uploadBufferToCloudinary = (buffer, resourceType = 'image') => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: 'nearcart/home-media',
        resource_type: resourceType,
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      }
    );
    stream.end(buffer);
  });
};

const destroyCloudinaryAsset = async (publicId, mediaType) => {
  if (!publicId || !isCloudinaryConfigured()) return;
  try {
    const resourceType = mediaType === 'video' ? 'video' : 'image';
    await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
  } catch (err) {
    console.warn('[HomeMedia] Cloudinary cleanup warning:', err.message);
  }
};

// @route   GET /api/home-media
// @desc    Get active posters and videos for the public Home page
// @access  Public
export const getPublicHomeMedia = async (req, res, next) => {
  try {
    const items = await HomeMedia.find({ isActive: true })
      .select('title mediaUrl mediaType displayOrder createdAt')
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: items.length,
      media: items,
    });
  } catch (error) {
    next(error);
  }
};

// @route   GET /api/admin/home-media
// @desc    Get all Home Page media items for Admin management
// @access  Private/Admin
export const getAllHomeMedia = async (req, res, next) => {
  try {
    const items = await HomeMedia.find()
      .sort({ displayOrder: 1, createdAt: -1 })
      .lean();

    return res.status(200).json({
      success: true,
      count: items.length,
      media: items,
    });
  } catch (error) {
    next(error);
  }
};

// @route   POST /api/admin/home-media
// @desc    Upload and create a new Home Page poster or video
// @access  Private/Admin
export const createHomeMedia = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Please select a poster image or video file to upload.',
      });
    }

    let mediaInfo;
    try {
      mediaInfo = validateAndDetectMedia(req.file);
    } catch (validationErr) {
      return res.status(400).json({
        success: false,
        message: validationErr.message,
      });
    }

    if (!isCloudinaryConfigured()) {
      return res.status(500).json({
        success: false,
        message: 'Media storage is not configured on the server.',
      });
    }

    const uploaded = await uploadBufferToCloudinary(req.file.buffer, mediaInfo.resourceType);

    const parsedOrder = Number(req.body.displayOrder);
    let displayOrder = Number.isFinite(parsedOrder) ? parsedOrder : null;
    if (displayOrder === null) {
      const lastItem = await HomeMedia.findOne().sort({ displayOrder: -1 }).select('displayOrder').lean();
      displayOrder = lastItem ? (lastItem.displayOrder || 0) + 1 : 0;
    }

    const isActive =
      req.body.isActive === undefined
        ? true
        : req.body.isActive === true || req.body.isActive === 'true';

    const item = await HomeMedia.create({
      title: typeof req.body.title === 'string' ? req.body.title.trim() : '',
      mediaUrl: uploaded.secure_url,
      publicId: uploaded.public_id || '',
      mediaType: mediaInfo.mediaType,
      displayOrder,
      isActive,
      createdBy: req.user._id,
    });

    return res.status(201).json({
      success: true,
      message: 'Home page media uploaded successfully.',
      media: item,
    });
  } catch (error) {
    next(error);
  }
};

// @route   PUT /api/admin/home-media/:id
// @desc    Update Home Page media metadata or replace file
// @access  Private/Admin
export const updateHomeMedia = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid media ID format' });
    }

    const existing = await HomeMedia.findById(id);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Home media item not found' });
    }

    if (req.file) {
      let mediaInfo;
      try {
        mediaInfo = validateAndDetectMedia(req.file);
      } catch (validationErr) {
        return res.status(400).json({
          success: false,
          message: validationErr.message,
        });
      }

      if (!isCloudinaryConfigured()) {
        return res.status(500).json({
          success: false,
          message: 'Media storage is not configured on the server.',
        });
      }

      const uploaded = await uploadBufferToCloudinary(req.file.buffer, mediaInfo.resourceType);
      const oldPublicId = existing.publicId;
      const oldMediaType = existing.mediaType;

      existing.mediaUrl = uploaded.secure_url;
      existing.publicId = uploaded.public_id || '';
      existing.mediaType = mediaInfo.mediaType;

      if (oldPublicId) {
        destroyCloudinaryAsset(oldPublicId, oldMediaType);
      }
    }

    if (typeof req.body.title === 'string') {
      existing.title = req.body.title.trim();
    }
    if (req.body.displayOrder !== undefined && req.body.displayOrder !== '') {
      const parsedOrder = Number(req.body.displayOrder);
      if (Number.isFinite(parsedOrder)) {
        existing.displayOrder = parsedOrder;
      }
    }
    if (req.body.isActive !== undefined) {
      existing.isActive = req.body.isActive === true || req.body.isActive === 'true';
    }

    await existing.save();

    return res.status(200).json({
      success: true,
      message: 'Home page media updated successfully.',
      media: existing,
    });
  } catch (error) {
    next(error);
  }
};

// @route   PATCH /api/admin/home-media/:id/toggle
// @desc    Toggle active/inactive state of a Home Page media item
// @access  Private/Admin
export const toggleHomeMedia = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid media ID format' });
    }

    const item = await HomeMedia.findById(id);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Home media item not found' });
    }

    item.isActive = !item.isActive;
    await item.save();

    return res.status(200).json({
      success: true,
      message: `Home page media ${item.isActive ? 'activated' : 'deactivated'}.`,
      media: item,
    });
  } catch (error) {
    next(error);
  }
};

// @route   PATCH /api/admin/home-media/reorder
// @desc    Reorder Home Page media items
// @access  Private/Admin
export const reorderHomeMedia = async (req, res, next) => {
  try {
    const { orderedIds } = req.body;
    if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'orderedIds array is required',
      });
    }

    const validIds = orderedIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
    if (validIds.length !== orderedIds.length) {
      return res.status(400).json({
        success: false,
        message: 'Invalid media ID in orderedIds',
      });
    }

    const ops = validIds.map((id, index) => ({
      updateOne: {
        filter: { _id: id },
        update: { $set: { displayOrder: index } },
      },
    }));

    await HomeMedia.bulkWrite(ops);

    const updated = await HomeMedia.find().sort({ displayOrder: 1, createdAt: -1 }).lean();

    return res.status(200).json({
      success: true,
      message: 'Display order updated successfully.',
      media: updated,
    });
  } catch (error) {
    next(error);
  }
};

// @route   DELETE /api/admin/home-media/:id
// @desc    Delete Home Page media item
// @access  Private/Admin
export const deleteHomeMedia = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid media ID format' });
    }

    const item = await HomeMedia.findByIdAndDelete(id);
    if (!item) {
      return res.status(404).json({ success: false, message: 'Home media item not found' });
    }

    if (item.publicId) {
      destroyCloudinaryAsset(item.publicId, item.mediaType);
    }

    return res.status(200).json({
      success: true,
      message: 'Home page media deleted successfully.',
    });
  } catch (error) {
    next(error);
  }
};
