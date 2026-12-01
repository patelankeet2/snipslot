import { useState, type KeyboardEvent } from 'react';
import { formatPrice, formatShortDate } from '../../utils/format';
import { axisMax, toBars } from '../../utils/stats';
import type { DayFigure } from '../../types';

// "1 Dec" without the weekday
const dayMonth = (day: string) => formatShortDate(day).replace(/^\w+,? /, '');

// "Mon, 1 Dec" for a day, "1 Dec to 7 Dec" for a week
const label = (from: string, to: string) =>
  from === to ? formatShortDate(from) : `${dayMonth(from)} to ${dayMonth(to)}`;

const jobs = (n: number) => `${n} appointment${n === 1 ? '' : 's'}`;

// Bars for revenue over time. Hover, tap or use the arrow keys to read one bar;
// every value is also in the table underneath.
export function RevenueChart({ daily }: { daily: DayFigure[] }) {
  const [active, setActive] = useState<number | null>(null);
  const bars = toBars(daily);
  const max = axisMax(Math.max(...bars.map((b) => b.revenue)));
  const total = bars.reduce((sum, b) => sum + b.revenue, 0);
  // label about six bars, so the dates never run into each other
  const every = Math.ceil(bars.length / 6);
  const shown = active === null ? null : bars[Math.min(active, bars.length - 1)];

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') return setActive(null);
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    setActive((i) =>
      Math.min(bars.length - 1, Math.max(0, (i ?? (step > 0 ? -1 : bars.length)) + step)),
    );
  };

  return (
    <>
      <div className="chart">
        <div className="chart-axis" aria-hidden="true">
          {[max, max / 2, 0].map((tick) => (
            <span key={tick}>${tick.toLocaleString('en-NZ')}</span>
          ))}
        </div>

        <div
          className="chart-plot"
          role="group"
          tabIndex={0}
          aria-label={`Revenue chart, ${formatPrice(total)} in total. Use the arrow keys to read each bar.`}
          onKeyDown={onKeyDown}
          onPointerLeave={() => setActive(null)}
          onBlur={() => setActive(null)}
        >
          {bars.map((b, i) => (
            <div
              key={b.from}
              className={`chart-slot${i === active ? ' is-active' : ''}`}
              aria-hidden="true"
              onPointerEnter={() => setActive(i)}
              onPointerDown={() => setActive(i)}
            >
              <span className="chart-bar" style={{ height: `${(b.revenue / max) * 100}%` }} />
              {i % every === 0 && <span className="chart-date">{dayMonth(b.from)}</span>}
            </div>
          ))}

          <div className="chart-tip-area" aria-live="polite">
            {shown && active !== null && (
              <div
                className="chart-tip"
                style={{
                  left: `clamp(80px, ${((active + 0.5) / bars.length) * 100}%, 100% - 80px)`,
                }}
              >
                <strong>{formatPrice(shown.revenue)}</strong>
                <span>{label(shown.from, shown.to)}</span>
                <span>{jobs(shown.completed)}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <details className="chart-table">
        <summary>Show as a table</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Completed</th>
              <th scope="col">Revenue</th>
            </tr>
          </thead>
          <tbody>
            {bars.map((b) => (
              <tr key={b.from}>
                <th scope="row">{label(b.from, b.to)}</th>
                <td>{b.completed}</td>
                <td>{formatPrice(b.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
