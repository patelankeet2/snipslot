import type { RequestHandler } from 'express';
import { FIRST_SHOP_SLUG } from '../models/Shop';
import { barberRepository, shopRepository } from '../container';
import { AppError } from '../utils/AppError';

// Finds the shop the request is about: /api/shops/<slug>/... or, for the addresses the app
// used before there were several shops, the first shop. Runs after requireAuth.
export const loadShop: RequestHandler = async (req, _res, next) => {
  const slug = typeof req.params.slug === 'string' ? req.params.slug : FIRST_SHOP_SLUG;
  const shop = await shopRepository.findBySlug(slug);
  const owner = shop ? await shopRepository.isOwner(shop.id, req.user!.id) : false;

  // a shop that is not open is only there for its own owners, except that customers
  // of a suspended shop can still look at and cancel what they booked there
  const closedButTheirs =
    shop?.status === 'suspended' &&
    req.baseUrl.endsWith('/bookings') &&
    (req.method === 'GET' || req.method === 'DELETE');
  if (!shop || (shop.status !== 'active' && !owner && !closedButTheirs)) {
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

// The owner, or a barber of THIS shop who signs in. A barber only gets their own day:
// what they may see and change is narrowed further in the services, by staffBarberId.
export const requireShopStaff: RequestHandler = async (req, _res, next) => {
  if (req.isShopOwner) return next();
  const barber = await barberRepository.staffBarber(req.shop!._id, req.user!.id);
  if (!barber) return next(AppError.forbidden('Only the shop owner can do this'));
  req.staffBarberId = barber.id;
  next();
};
