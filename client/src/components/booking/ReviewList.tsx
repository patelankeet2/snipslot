import type { ReactNode } from 'react';
import { formatShortDate } from '../../utils/format';
import type { ShopReview } from '../../types';

// One review: stars, who and what, the words, and the shop's reply.
// `actions` lets the owner page add its buttons under each one.
export function ReviewList({
  reviews,
  actions,
}: {
  reviews: ShopReview[];
  actions?: (review: ShopReview) => ReactNode;
}) {
  return (
    <ul className="review-list">
      {reviews.map((r) => (
        <li key={r.id} className={`review${r.hidden ? ' is-hidden' : ''}`}>
          <div className="review-head">
            <span className="rating" aria-label={`${r.rating} out of 5`}>
              <span aria-hidden="true">
                {'★'.repeat(r.rating)}
                <span className="rating-off">{'★'.repeat(5 - r.rating)}</span>
              </span>
            </span>
            <span className="muted small">
              {r.customer} · {formatShortDate(r.createdAt)}
              {r.edited && ' · edited'}
            </span>
            {r.hidden && <span className="badge admin-status-suspended">Hidden</span>}
          </div>
          <p className="muted small">
            {r.service} with {r.barber.name}
          </p>
          {r.comment && <p className="review-text">{r.comment}</p>}
          {r.comment && r.commentPrivate && (
            <p className="muted small">Only you can see this comment. Customers see the stars.</p>
          )}
          {r.reply && (
            <p className="review-reply">
              <strong>Reply from the shop:</strong> {r.reply.text}
            </p>
          )}
          {actions?.(r)}
        </li>
      ))}
    </ul>
  );
}
