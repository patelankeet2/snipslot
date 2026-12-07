import { reviewsApi } from '../../api/reviews';
import { useLoader } from '../../hooks/useLoader';
import { Spinner } from '../Spinner';
import { ReviewList } from './ReviewList';

// What other customers said about the shop, or about one barber
export function ReviewsPanel({ barberId }: { barberId?: string }) {
  const { data, loading, error } = useLoader(() => reviewsApi.list(barberId), [barberId]);

  if (loading && !data) return <Spinner label="Loading reviews" />;
  if (error && !data) return <p className="notice">{error}</p>;
  if (!data || data.reviews.length === 0) {
    return <p className="muted">No reviews yet.</p>;
  }
  return (
    <div className="reviews-panel">
      {!barberId && data.summary && (
        <p className="review-summary">
          <span aria-hidden="true">★</span> {data.summary.average.toFixed(1)} from{' '}
          {data.summary.count} {data.summary.count === 1 ? 'review' : 'reviews'}
        </p>
      )}
      <ReviewList reviews={data.reviews} />
    </div>
  );
}
