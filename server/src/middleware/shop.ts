import type { RequestHandler } from 'express';
import { FIRST_SHOP_SLUG } from '../models/Shop';
import { shopRepository } from '../container';
import { AppError } from '../utils/AppError';

// Finds the shop the request is about: /api/shops/<slug>/... or, for the addresses the app
// used before there were several shops, the first shop. Runs after requireAuth.
export const loadShop: RequestHandler = async (req, _res, next) => {
  const slug = typeof req.params.slug === 'string' ? req.params.slug : FIRST_SHOP_SLUG;
  const shop = await shopRepository.findBySlug(slug);
  const owner = shop ? await shopRepository.isOwner(shop.id, req.user!.id) : false;

  // a shop that is not open yet is only there for its own owners
  if (!shop || (shop.status !== 'active' && !owner)) {
    return next(AppError.notFound('Shop not found'));
  }
  req.shop = shop;
  req.isShopOwner = owner;
  next();
};

// Owner of THIS shop. Owning another shop gives no rights here.
export const requireShopOwner: RequestHandler = (req, _res, next) => {
  if (!req.isShopOwner) return next(AppError.forbidden('Only the shop owner can do this'));
  next();
};

// The shop's own owners do not book appointments in it
export const requireShopCustomer: RequestHandler = (req, _res, next) => {
  if (req.isShopOwner) return next(AppError.forbidden('This is only available to customers'));
  next();
};
