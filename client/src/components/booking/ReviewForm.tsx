import { useState, type FormEvent } from 'react';
import { errorMessage } from '../../api/client';
import type { MyBooking } from '../../api/bookings';

const LABELS = ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

interface Props {
  booking: MyBooking;
  onSubmit: (rating: number, comment: string) => Promise<void>;
  onCancel: () => void;
  // given when the customer is changing a review they already left
  onDelete?: () => Promise<void>;
}

// Stars are real radio buttons, so they work with a keyboard and a screen reader
export function ReviewForm({ booking, onSubmit, onCancel, onDelete }: Props) {
  const editing = Boolean(booking.review);
  const [rating, setRating] = useState(booking.review?.rating ?? 0);
  const [comment, setComment] = useState(booking.review?.comment ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (rating === 0) return setError('Pick a number of stars');
    setSaving(true);
    setError(null);
    try {
      await onSubmit(rating, comment.trim());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!onDelete) return;
    setSaving(true);
    setError(null);
    try {
      await onDelete();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  };

  return (
    <form className="form" onSubmit={submit} noValidate>
      <fieldset className="stars">
        <legend>
          How was your {booking.service.name} with {booking.barber.name}?
        </legend>
        {LABELS.map((label, i) => (
          <label key={label} className={i < rating ? 'is-on' : ''} title={label}>
            <input
              type="radio"
              name="rating"
              value={i + 1}
              checked={rating === i + 1}
              onChange={() => setRating(i + 1)}
              aria-label={`${i + 1} star${i ? 's' : ''}, ${label}`}
            />
            <span aria-hidden="true">★</span>
          </label>
        ))}
      </fieldset>

      <div className="field">
        <label htmlFor="review-comment">Anything to add? (optional)</label>
        <textarea
          id="review-comment"
          rows={3}
          maxLength={500}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          aria-describedby="review-hint"
        />
        <p className="field-hint" id="review-hint">
          Other customers see your stars and comment with your first name. You can change or delete
          your review for 7 days.
        </p>
      </div>

      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      <div className="form-actions">
        {onDelete && (
          <button type="button" className="btn btn-danger" onClick={remove} disabled={saving}>
            Delete review
          </button>
        )}
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>
          Not now
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Sending...' : editing ? 'Save changes' : 'Send review'}
        </button>
      </div>
    </form>
  );
}
