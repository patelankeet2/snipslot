import type { BookingDoc } from '../models/Booking';
import type { ShopDoc } from '../models/Shop';
import type { BookingRepository, ReviewFilter } from '../repositories/BookingRepository';
import type { ReviewInput } from '../validators/booking.schemas';
import { AppError } from '../utils/AppError';

// a customer can change their mind about a review for this long
export const REVIEW_EDIT_DAYS = 7;
const EDIT_WINDOW = REVIEW_EDIT_DAYS * 24 * 60 * 60 * 1000;

type Named = { _id?: unknown; name?: string };

// other customers only see a first name
const firstName = (name?: string) => name?.trim().split(/\s+/)[0] || 'A customer';

// Reading and looking after a shop's reviews. Leaving one is in BookingService,
// next to the visit it belongs to.
export class ReviewService {
  constructor(private readonly bookings: BookingRepository) {}

  // what any signed in person sees: the shop's rating and its visible reviews
  async listPublic(shop: ShopDoc, filter: Pick<ReviewFilter, 'barberId'>) {
    const [ratings, reviews] = await Promise.all([
      this.bookings.shopRatings(shop._id),
      this.bookings.findReviews(shop._id, { ...filter, limit: 20 }),
    ]);
    return {
      summary: ratings.get(shop.id) ?? null,
      reviews: reviews.map((b) => this.view(b, false)),
    };
  }

  // the owner sees every review, hidden ones too, with the customer's full name
  async listForOwner(shop: ShopDoc, filter: Pick<ReviewFilter, 'barberId' | 'rating'>) {
    const reviews = await this.bookings.findReviews(shop._id, {
      ...filter,
      withHidden: true,
      limit: 100,
    });
    return reviews.map((b) => this.view(b, true));
  }

  async setHidden(shop: ShopDoc, id: string, hidden: boolean) {
    const booking = await this.bookings.setReviewHidden(shop._id, id, hidden);
    if (!booking) throw AppError.notFound('Review not found');
    return this.view(await this.withNames(booking), true);
  }

  async reply(shop: ShopDoc, id: string, text: string | null) {
    const booking = await this.bookings.setReviewReply(shop._id, id, text);
    if (!booking) throw AppError.notFound('Review not found');
    return this.view(await this.withNames(booking), true);
  }

  // the customer's own review, within the edit window
  async edit(shop: ShopDoc, id: string, customerId: string, input: ReviewInput) {
    await this.assertOwnReview(shop, id, customerId);
    const booking = await this.bookings.editReview(id, customerId, this.editSince(), input);
    if (!booking) throw AppError.conflict(this.tooLate());
    return booking;
  }

  async remove(shop: ShopDoc, id: string, customerId: string) {
    await this.assertOwnReview(shop, id, customerId);
    const booking = await this.bookings.deleteReview(id, customerId, this.editSince());
    if (!booking) throw AppError.conflict(this.tooLate());
    return booking;
  }

  private editSince() {
    return new Date(Date.now() - EDIT_WINDOW);
  }

  private tooLate() {
    return `Reviews can only be changed for ${REVIEW_EDIT_DAYS} days after leaving them`;
  }

  // a booking of another shop or another person answers the same as it does elsewhere
  private async assertOwnReview(shop: ShopDoc, id: string, customerId: string) {
    const booking = await this.bookings.findById(id);
    if (!booking || !booking.shopId?.equals(shop._id)) throw AppError.notFound('Booking not found');
    if (booking.customer?.toString() !== customerId) {
      throw AppError.forbidden('This booking belongs to someone else');
    }
    if (!booking.review) throw AppError.notFound('There is no review to change');
  }

  private async withNames(booking: BookingDoc) {
    return booking.populate([
      { path: 'customer', select: 'name' },
      { path: 'barber', select: 'name' },
      { path: 'service', select: 'name' },
    ]);
  }

  private view(b: BookingDoc, forOwner: boolean) {
    const review = b.review!;
    const customer = b.customer as unknown as Named;
    const barber = b.barber as unknown as Named;
    const service = b.service as unknown as Named;
    return {
      id: b.id,
      rating: review.rating,
      // a private comment is only for the shop; others still see the stars
      comment: forOwner || !review.commentPrivate ? review.comment : undefined,
      createdAt: review.createdAt,
      edited: Boolean(review.updatedAt),
      reply: review.reply,
      barber: { id: String(barber?._id ?? barber), name: barber?.name },
      service: service?.name,
      customer: forOwner ? customer?.name : firstName(customer?.name),
      ...(forOwner && {
        hidden: Boolean(review.hidden),
        commentPrivate: Boolean(review.commentPrivate),
      }),
    };
  }
}
