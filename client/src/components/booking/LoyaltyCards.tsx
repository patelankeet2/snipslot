import { loyaltyApi } from '../../api/loyalty';
import { useLoader } from '../../hooks/useLoader';
import { LoyaltyStamps } from './LoyaltyStamps';

// Every loyalty card this person has started, on My bookings. Nothing shows until there is one.
export function LoyaltyCards() {
  const { data } = useLoader(() => loyaltyApi.mine());
  if (!data?.length) return null;
  return (
    <section className="loyalty-cards" aria-label="Loyalty cards">
      {data.map((card) => (
        <LoyaltyStamps key={card.shop.slug} card={card} shopName={card.shop.name} />
      ))}
    </section>
  );
}
