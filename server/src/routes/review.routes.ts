import { Router } from 'express';
import { requireShopOwner } from '../middleware/shop';
import { validate } from '../middleware/validate';
import { idParamSchema } from '../validators/common.schemas';
import {
  ownerReviewsQuerySchema,
  reviewHiddenSchema,
  reviewReplySchema,
  reviewsQuerySchema,
} from '../validators/booking.schemas';
import { reviewService } from '../container';

// A shop's reviews. Leaving, changing and removing one is under /bookings/:id/review.
const router = Router();

// the shop's rating and its visible reviews, for anyone deciding where to book
router.get('/', validate({ query: reviewsQuerySchema }), async (req, res) => {
  const { barberId } = req.query as { barberId?: string };
  res.json(await reviewService.listPublic(req.shop!, { barberId }));
});

// every review, hidden ones too, for the owner
router.get(
  '/manage',
  requireShopOwner,
  validate({ query: ownerReviewsQuerySchema }),
  async (req, res) => {
    const { barberId, rating } = req.query as { barberId?: string; rating?: string };
    const reviews = await reviewService.listForOwner(req.shop!, {
      barberId,
      rating: rating ? Number(rating) : undefined,
    });
    res.json({ reviews });
  },
);

router.patch(
  '/:id',
  requireShopOwner,
  validate({ params: idParamSchema, body: reviewHiddenSchema }),
  async (req, res) => {
    const review = await reviewService.setHidden(req.shop!, String(req.params.id), req.body.hidden);
    res.json({ review });
  },
);

router.put(
  '/:id/reply',
  requireShopOwner,
  validate({ params: idParamSchema, body: reviewReplySchema }),
  async (req, res) => {
    const review = await reviewService.reply(
      req.shop!,
      String(req.params.id),
      req.body.text || null,
    );
    res.json({ review });
  },
);

export default router;
