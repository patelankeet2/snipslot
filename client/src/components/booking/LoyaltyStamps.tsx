import type { LoyaltyCard } from '../../types';
import { loyaltyText } from '../../utils/loyalty';

type Card = Extract<LoyaltyCard, { enabled: true }>;

// A row of stamps: one per visit, and the last one is the free visit
export function LoyaltyStamps({ card, shopName }: { card: Card; shopName?: string }) {
  const filled = card.freeNext || card.freeBooked ? card.every - 1 : card.stamps;
  return (
    <div className="loyalty-card">
      <p className="loyalty-title">
        <strong>Loyalty card{shopName ? `, ${shopName}` : ''}</strong>
        <span className="muted small">Every {card.every}th visit is free</span>
      </p>
      <ol className="stamps" aria-hidden="true">
        {Array.from({ length: card.every }, (_, i) => (
          <li
            key={i}
            className={`stamp${i < filled ? ' is-filled' : ''}${i === card.every - 1 ? ' is-free' : ''}`}
          >
            {i === card.every - 1 ? 'Free' : ''}
          </li>
        ))}
      </ol>
      <p className="small">
        <span className="sr-only">
          {filled} of {card.every - 1} stamps.{' '}
        </span>
        {loyaltyText(card)}
      </p>
    </div>
  );
}
