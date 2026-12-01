import { DAY_NAMES, DAY_SHORT } from '../../utils/format';
import { formatHour, heatLevel, hourGrid } from '../../utils/stats';
import type { HourFigure } from '../../types';

// A real table with shaded cells. The number is in every cell, so the shade is only a help.
export function BusyHours({ hours }: { hours: HourFigure[] }) {
  const { columns, rows, max } = hourGrid(hours);

  return (
    <>
      <div className="heat-scroll" tabIndex={0} role="region" aria-label="Busiest hours">
        <table className="heat">
          <thead>
            <tr>
              <td />
              {columns.map((hour) => (
                <th key={hour} scope="col">
                  {formatHour(hour)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ weekday, counts }) => (
              <tr key={weekday}>
                <th scope="row">{DAY_SHORT[weekday]}</th>
                {counts.map((count, i) => (
                  <td
                    key={columns[i]}
                    className={`heat-${heatLevel(count, max)}`}
                    title={`${DAY_NAMES[weekday]} ${formatHour(columns[i])}: ${count} booked`}
                  >
                    {count || ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="heat-key" aria-hidden="true">
        Quiet
        {[1, 2, 3, 4].map((level) => (
          <span key={level} className={`heat-${level}`} />
        ))}
        Busy
      </p>
    </>
  );
}
