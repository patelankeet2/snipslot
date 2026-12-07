import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ReviewList } from './ReviewList';
import type { ShopReview } from '../../types';

const review = (change: Partial<ShopReview> = {}): ShopReview => ({
  id: 'r1',
  rating: 4,
  comment: 'Sharp fade',
  createdAt: '2030-01-07T21:00:00Z',
  edited: false,
  barber: { id: 'b1', name: 'Jordan' },
  service: 'Skin Fade',
  customer: 'Aroha',
  ...change,
});

describe('ReviewList', () => {
  it('tells the owner which comments customers cannot see', () => {
    render(<ReviewList reviews={[review({ commentPrivate: true })]} />);
    expect(screen.getByText(/Only you can see this comment/)).toBeInTheDocument();
  });

  it('shows the stars, who, what and the shop reply', () => {
    render(
      <ReviewList
        reviews={[review({ edited: true, reply: { text: 'Thanks!', createdAt: '2030-01-08' } })]}
      />,
    );
    expect(screen.getByLabelText('4 out of 5')).toBeInTheDocument();
    expect(screen.getByText(/Aroha · .* · edited/)).toBeInTheDocument();
    expect(screen.getByText('Skin Fade with Jordan')).toBeInTheDocument();
    expect(screen.getByText('Sharp fade')).toBeInTheDocument();
    expect(screen.getByText('Thanks!')).toBeInTheDocument();
    expect(screen.queryByText('Hidden')).not.toBeInTheDocument();
  });

  it('marks hidden reviews and adds the owner buttons', () => {
    render(
      <ReviewList
        reviews={[review({ hidden: true, comment: undefined })]}
        actions={() => <button type="button">Show again</button>}
      />,
    );
    expect(screen.getByText('Hidden')).toBeInTheDocument();
    expect(screen.queryByText(/Only you can see/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show again' })).toBeInTheDocument();
  });
});
