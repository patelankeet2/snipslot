import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { LoyaltyStamps } from './LoyaltyStamps';
import { loyaltyText } from '../../utils/loyalty';

const card = { enabled: true as const, every: 5, stamps: 2, freeNext: false, freeBooked: null };

describe('LoyaltyStamps', () => {
  it('fills a stamp per visit and says how many are left', () => {
    const { container } = render(<LoyaltyStamps card={card} shopName="North Cuts" />);
    expect(container.querySelectorAll('.stamp')).toHaveLength(5);
    expect(container.querySelectorAll('.stamp.is-filled')).toHaveLength(2);
    expect(screen.getByText(/2 more visits until a free one/)).toBeInTheDocument();
    expect(screen.getByText('Loyalty card, North Cuts')).toBeInTheDocument();
  });

  it('tells the customer when the next visit is free, or already booked', () => {
    expect(loyaltyText({ ...card, stamps: 3, freeNext: true })).toBe('Your next visit is free.');
    expect(loyaltyText({ ...card, stamps: 3, freeBooked: '2030-01-07T21:00:00.000Z' })).toMatch(
      /^Your free visit is booked for /,
    );
    expect(loyaltyText({ ...card, stamps: 3 })).toBe('1 more visit until a free one.');
  });
});
