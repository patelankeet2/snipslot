import { useState, type FormEvent } from 'react';
import { PageHeader } from '../../components/PageHeader';
import { EmptyState } from '../../components/EmptyState';
import { Spinner } from '../../components/Spinner';
import { ReviewList } from '../../components/booking/ReviewList';
import { barbersApi } from '../../api/catalog';
import { reviewsApi } from '../../api/reviews';
import { errorMessage } from '../../api/client';
import { useLoader } from '../../hooks/useLoader';
import { useToast } from '../../hooks/useToast';
import type { ShopReview } from '../../types';

// Every review of the shop. The owner can answer one in public, or hide one that is
// abusive: hidden reviews stay here but customers no longer see or count them.
export default function ReviewsPage() {
  const [barberId, setBarberId] = useState('');
  const [rating, setRating] = useState('');
  const barbers = useLoader(() => barbersApi.list(true));
  const reviews = useLoader(
    () => reviewsApi.manage({ barberId, rating: rating ? Number(rating) : undefined }),
    [barberId, rating],
  );
  const { notify } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [replying, setReplying] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  const replace = (updated: ShopReview) =>
    reviews.setData((list) => list?.map((r) => (r.id === updated.id ? updated : r)) ?? null);

  const toggleHidden = async (review: ShopReview) => {
    setBusy(review.id);
    try {
      replace(await reviewsApi.setHidden(review.id, !review.hidden));
      notify(review.hidden ? 'Review shown again' : 'Review hidden from customers');
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  const startReply = (review: ShopReview) => {
    setReplying(review.id);
    setDraft(review.reply?.text ?? '');
  };

  const saveReply = async (e: FormEvent, review: ShopReview) => {
    e.preventDefault();
    setBusy(review.id);
    try {
      replace(await reviewsApi.reply(review.id, draft.trim()));
      notify(draft.trim() ? 'Reply saved' : 'Reply removed');
      setReplying(null);
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(null);
    }
  };

  const actions = (review: ShopReview) =>
    replying === review.id ? (
      <form className="form review-reply-form" onSubmit={(e) => saveReply(e, review)}>
        <div className="field">
          <label htmlFor={`reply-${review.id}`}>Your reply (shown to customers)</label>
          <textarea
            id={`reply-${review.id}`}
            rows={3}
            maxLength={500}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <p className="field-hint">Leave it empty to remove the reply.</p>
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setReplying(null)}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy === review.id}>
            Save reply
          </button>
        </div>
      </form>
    ) : (
      <div className="item-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => startReply(review)}>
          {review.reply ? 'Edit reply' : 'Reply'}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={busy === review.id}
          onClick={() => toggleHidden(review)}
        >
          {review.hidden ? 'Show again' : 'Hide'}
        </button>
      </div>
    );

  return (
    <section className="page narrow">
      <PageHeader
        title="Reviews"
        subtitle="Reply to customers, or hide a review that is abusive."
      />

      <div className="card filters">
        <div className="field">
          <label htmlFor="review-barber">Barber</label>
          <select id="review-barber" value={barberId} onChange={(e) => setBarberId(e.target.value)}>
            <option value="">All barbers</option>
            {barbers.data?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="review-stars">Stars</label>
          <select id="review-stars" value={rating} onChange={(e) => setRating(e.target.value)}>
            <option value="">Any</option>
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'star' : 'stars'}
              </option>
            ))}
          </select>
        </div>
      </div>

      {reviews.loading && !reviews.data && <Spinner label="Loading reviews" />}
      {reviews.error && <p className="notice">{reviews.error}</p>}
      {reviews.data && reviews.data.length === 0 && (
        <EmptyState
          icon="list"
          title="No reviews here"
          text={
            barberId || rating
              ? 'Nothing matches these filters.'
              : 'Customers can rate a visit once you mark it completed.'
          }
        />
      )}
      {reviews.data && reviews.data.length > 0 && (
        <div className="card">
          <ReviewList reviews={reviews.data} actions={actions} />
        </div>
      )}
    </section>
  );
}
