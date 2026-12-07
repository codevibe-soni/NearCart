import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { recordMeaningfulActivity } from '../services/activityTracker.js';

// Protect routes - Verify JWT token from HTTP-only cookie
export const protect = async (req, res, next) => {
  try {
    const cookieName = process.env.COOKIE_NAME || 'campuscart_token';
    let token = req.cookies?.[cookieName];

    if (!token && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Authentication token missing. Please log in.',
      });
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Find user
    const user = await User.findById(decoded.userId);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User belonging to this token no longer exists.',
      });
    }

    if (!user.isActive) {
      return res.status(401).json({
        success: false,
        message: 'User account is deactivated. Please contact admin.',
      });
    }

    req.user = user;
    void recordMeaningfulActivity(user, req);
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return res.status(401).json({
        success: false,
        message: 'Invalid or expired token. Please log in again.',
      });
    }
    next(error);
  }
};

// Authorize specific roles
export const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'User is not authenticated.',
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You do not have permission to perform this action.',
      });
    }

    next();
  };
};

// Optional protect middleware - sets req.user if valid token present, otherwise continues without error
export const optionalProtect = async (req, res, next) => {
  try {
    const cookieName = process.env.COOKIE_NAME || 'campuscart_token';
    let token = req.cookies?.[cookieName];

    if (!token && req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (token) {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await User.findById(decoded.userId);
      if (user && user.isActive) {
        req.user = user;
        void recordMeaningfulActivity(user, req);
      }
    }
  } catch (err) {
    // Ignore token errors for optional protection
  }
  next();
};
