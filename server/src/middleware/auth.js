import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { User } from '../db/models.js';

export function formatUser(userDoc) {
  if (!userDoc) return null;
  const id = String(userDoc.id || userDoc._id);
  return {
    id,
    email: userDoc.email,
    name: userDoc.name,
    role: userDoc.role,
    createdAt: userDoc.createdAt,
    updatedAt: userDoc.updatedAt
  };
}

export function signToken(user) {
  const id = String(user.id || user._id);
  return jwt.sign(
    {
      sub: id,
      email: user.email,
      role: user.role,
      name: user.name
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn, algorithm: 'HS256' }
  );
}

export function extractBearerToken(req) {
  const header = req.headers?.authorization;
  if (typeof header !== 'string') return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    return null;
  }
  return parts[1];
}

async function resolveUserFromToken(token) {
  if (!token) return null;
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return null;
  }

  const userId = payload?.sub;
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    return null;
  }

  const userDoc = await User.findById(userId).select('-passwordHash').lean();
  if (!userDoc) return null;
  return formatUser(userDoc);
}

export async function requireAuth(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const user = await resolveUserFromToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

export async function optionalAuth(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      req.user = null;
      return next();
    }

    req.user = await resolveUserFromToken(token);
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    const check = () => {
      if (!req.user || !roles.includes(req.user.role)) {
        return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
      }
      return next();
    };

    if (!req.user) {
      return requireAuth(req, res, check);
    }
    return check();
  };
}

export const requireAdmin = requireRole('admin');
