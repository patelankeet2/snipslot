import { useParams } from 'react-router-dom';
import { PageHeader } from '../../components/PageHeader';
import { TimeOffCard } from '../../components/owner/TimeOffCard';
import { useShops } from '../../hooks/useShops';

// A barber's own holidays and days off
export default function StaffTimeOffPage() {
  const { slug } = useParams();
  const me = useShops().staffIn(slug);
  if (!me) return null;
  return (
    <section className="page narrow">
      <PageHeader title="Time off" subtitle={`Days you are away from ${me.name}.`} />
      <TimeOffCard barbers={[]} self={{ id: me.barberId, name: me.barberName }} />
    </section>
  );
}
