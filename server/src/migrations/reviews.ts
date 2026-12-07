import { BookingModel } from '../models/Booking';

// Reviews with a comment, left before `before`, that are not private yet
const oldPublicComments = (before: Date) => ({
  'review.comment': { $exists: true, $ne: '' },
  'review.createdAt': { $lt: before },
  'review.commentPrivate': { $ne: true },
});

export async function countReviews(before: Date) {
  const [reviews, withComment, toMakePrivate] = await Promise.all([
    BookingModel.countDocuments({ review: { $exists: true } }),
    BookingModel.countDocuments({ 'review.comment': { $exists: true, $ne: '' } }),
    BookingModel.countDocuments(oldPublicComments(before)),
  ]);
  return { reviews, withComment, toMakePrivate };
}

// Comments written when the form promised only the shop would read them stay private.
// Running it again changes nothing.
export async function keepOldCommentsPrivate(before: Date) {
  const { modifiedCount } = await BookingModel.updateMany(oldPublicComments(before), {
    $set: { 'review.commentPrivate': true },
  });
  return modifiedCount;
}
