import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { PageHeader } from '../../components/PageHeader';
import { EmptyState } from '../../components/EmptyState';
import { Spinner } from '../../components/Spinner';
import { RevenueChart } from '../../components/owner/RevenueChart';
import { BusyHours } from '../../components/owner/BusyHours';
import { statsApi } from '../../api/catalog';
import { useLoader } from '../../hooks/useLoader';
import { formatPrice } from '../../utils/format';
import { change, changeInPoints } from '../../utils/stats';
import type { RankedFigure } from '../../types';

// whole weeks, so a period is always compared with the same weekdays before it
const PERIODS = [
  { days: 7, label: '7 days' },
  { days: 28, label: '4 weeks' },
  { days: 84, label: '12 weeks' },
];

const percent = (rate: number | null) =>
  rate === null ? 'None yet' : `${Math.round(rate * 100)}%`;

// Ranked bars with the number beside each one
function Ranking({ title, items }: { title: string; items: RankedFigure[] }) {
  const max = Math.max(...items.map((i) => i.count));
  return (
    <section className="card" aria-labelledby={`rank-${title}`}>
      <h2 className="section-title" id={`rank-${title}`}>
        {title}
      </h2>
      <ol className="ranking">
        {items.map((item) => (
          <li key={item.id}>
            <div className="ranking-text">
              <strong>{item.name}</strong>
              <span className="muted">
                {item.count} booked · {formatPrice(item.revenue)}
              </span>
            </div>
            <span
              className="ranking-bar"
              style={{ width: `${(item.count / max) * 100}%` }}
              aria-hidden="true"
            />
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function DashboardPage() {
  const { slug } = useParams();
  const [days, setDays] = useState(28);
  const { data, loading, error } = useLoader(() => statsApi.overview(days), [days]);
  const period = PERIODS.find((p) => p.days === days)!.label;

  // figures of the last period stay on screen, dimmed, while the next one loads
  const tiles = data && [
    {
      label: 'Revenue',
      value: formatPrice(data.current.revenue),
      change: change(data.current.revenue, data.previous.revenue),
    },
    {
      label: 'Completed',
      value: data.current.completed,
      change: change(data.current.completed, data.previous.completed),
    },
    {
      label: 'No-show rate',
      value: percent(data.current.noShowRate),
      change: changeInPoints(data.current.noShowRate, data.previous.noShowRate),
    },
    {
      label: 'Cancelled',
      value: data.current.cancelled,
      change: change(data.current.cancelled, data.previous.cancelled),
    },
  ];
  const empty = data && data.services.length === 0 && data.current.cancelled === 0;

  return (
    <section className="page">
      <PageHeader title="Dashboard" subtitle="How the shop is doing." />

      <div className="tabs" role="group" aria-label="Period">
        {PERIODS.map((p) => (
          <button
            key={p.days}
            type="button"
            aria-pressed={p.days === days}
            className={p.days === days ? 'is-active' : ''}
            onClick={() => setDays(p.days)}
          >
            {p.label}
          </button>
        ))}
      </div>

      {loading && !data && <Spinner label="Adding up the figures" />}
      {error && <p className="notice">{error}</p>}

      {empty && (
        <EmptyState
          icon="chart"
          title="No figures yet"
          text={`Nothing was booked in the last ${period}.`}
        />
      )}

      {data && !empty && (
        <div className={`dashboard${loading ? ' is-loading' : ''}`} aria-busy={loading}>
          {data.unmarked > 0 && (
            <p className="notice" role="status">
              {data.unmarked} past appointment{data.unmarked > 1 ? 's are' : ' is'} not marked as
              completed or no-show yet, so the revenue may be too low.
            </p>
          )}

          <dl className="stats stats-four">
            {tiles!.map((tile) => (
              <div key={tile.label} className="stat">
                <dt className="stat-label">{tile.label}</dt>
                <dd className="stat-value">{tile.value}</dd>
                <dd className="stat-change">{tile.change ?? 'Nothing to compare yet'}</dd>
              </div>
            ))}
          </dl>
          <p className="muted small">Changes are compared with the {period} before.</p>

          <section className="card" aria-labelledby="revenue-title">
            <h2 className="section-title" id="revenue-title">
              Revenue per {days > 28 ? 'week' : 'day'}
            </h2>
            <RevenueChart key={days} daily={data.daily} />
          </section>

          {data.hours.length > 0 && (
            <section className="card" aria-labelledby="hours-title">
              <h2 className="section-title" id="hours-title">
                Busiest hours
              </h2>
              <BusyHours hours={data.hours} />
            </section>
          )}

          <section className="card" aria-labelledby="reviews-title">
            <div className="item-title">
              <h2 className="section-title" id="reviews-title">
                Latest reviews
              </h2>
              <Link to={`/s/${slug}/owner/reviews`} className="btn btn-ghost btn-sm">
                All reviews
              </Link>
            </div>
            {data.reviews.length === 0 && <p className="muted">No reviews in this period.</p>}
            {data.reviews.length > 0 && (
              <ul className="reviews">
                {data.reviews.map((r) => (
                  <li key={r.id}>
                    <span className="rating" aria-label={`${r.rating} out of 5`}>
                      <span aria-hidden="true">{'★'.repeat(r.rating)}</span>
                    </span>
                    <span>
                      <strong>{r.customer}</strong>{' '}
                      <span className="muted small">
                        {r.service} with {r.barber}
                      </span>
                      {r.comment && <span className="review-comment">{r.comment}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {data.services.length > 0 && (
            <div className="dashboard-pair">
              <Ranking title="Popular services" items={data.services} />
              <Ranking title="Barbers" items={data.barbers} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}
