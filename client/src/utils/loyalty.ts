import type { LoyaltyCard } from '../types';
import { formatShortDate } from './format';

type Card = Extract<LoyaltyCard, { enabled: true }>;

// What the card says in words, for the stamps and for screen readers
export function loyaltyText(card: Card) {
  if (card.freeBooked) return `Your free visit is booked for ${formatShortDate(card.freeBooked)}.`;
  if (card.freeNext) return 'Your next visit is free.';
  const left = card.every - 1 - card.stamps;
  return `${left} more ${left === 1 ? 'visit' : 'visits'} until a free one.`;
}
