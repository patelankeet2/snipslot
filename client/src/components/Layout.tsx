import { Suspense } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useShops } from '../hooks/useShops';
import { useAuth } from '../hooks/useAuth';
import { Icon, type IconName } from './Icon';
import { OfflineBanner } from './OfflineBanner';
import { Spinner } from './Spinner';
import type { Role } from '../types';

interface NavItem {
  to: string;
  label: string;
  icon: IconName;
}

// Each role only sees the screens it can actually use
const nav = (
  role: Role,
  { bookPath, ownerPath, staffPath, staffIn, staff, shops }: ReturnType<typeof useShops>,
  slug?: string,
): NavItem[] => {
  // a barber who signs in also gets their own day, in the shop on screen or their first
  const staffSlug = staffIn(slug) ? slug : staff[0]?.slug;
  const barber: NavItem[] = staffSlug
    ? [
        { to: staffPath('today', staffSlug), label: 'My day', icon: 'clock' },
        { to: staffPath('time-off', staffSlug), label: 'Time off', icon: 'calendar' },
      ]
    : [];
  return {
    customer: [
      ...barber,
      // the shop on screen, otherwise the one chosen last time
      {
        to: shops.some((s) => s.slug === slug) ? `/s/${slug}/book` : bookPath,
        label: 'Book',
        icon: 'scissors' as IconName,
      },
      { to: '/bookings', label: 'My bookings', icon: 'calendar' as IconName },
      { to: '/profile', label: 'Profile', icon: 'user' as IconName },
    ],
    // the shop on screen if they run it, otherwise their first shop
    owner: [
      { to: ownerPath('today', slug), label: 'Schedule', icon: 'calendar' as IconName },
      { to: ownerPath('dashboard', slug), label: 'Dashboard', icon: 'chart' as IconName },
      { to: ownerPath('services', slug), label: 'Services', icon: 'scissors' as IconName },
      { to: ownerPath('barbers', slug), label: 'Barbers', icon: 'users' as IconName },
      { to: '/profile', label: 'Profile', icon: 'user' as IconName },
    ],
  }[role];
};

export function Layout() {
  const { user } = useAuth();
  const shops = useShops();
  // the header sits above the shop pages, so it reads the shop from the address itself
  const slug = /^\/s\/([^/]+)/.exec(useLocation().pathname)?.[1];
  if (!user) return null;
  const ownSlug = shops.owned.some((s) => s.slug === slug) ? slug : undefined;
  const items = nav(user.role, shops, user.role === 'owner' ? ownSlug : slug);
  // which shop this is, when there is more than one to think about
  const shopName = slug && (shops.several || shops.owned.length > 1) ? shops.nameOf(slug) : null;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="topbar">
        <Link to="/" className="brand">
          <img src="/logo.svg" alt="" width={34} height={34} />
          <span className="brand-name">SnipSlot</span>
          {user.role === 'owner' && <span className="badge badge-owner">Owner</span>}
          {shopName && <span className="brand-shop">{shopName}</span>}
        </Link>

        <nav className="topnav" aria-label="Main">
          {items.map((item) => (
            <NavLink key={item.label} to={item.to}>
              <Icon name={item.icon} size={18} />
              {item.label}
            </NavLink>
          ))}
        </nav>

        <Link to="/profile" className="avatar-link" aria-label="Your profile">
          {user.picture ? (
            <img className="avatar" src={user.picture} alt="" referrerPolicy="no-referrer" />
          ) : (
            <span className="avatar avatar-fallback">{user.name.charAt(0)}</span>
          )}
        </Link>
      </header>

      <OfflineBanner />

      <main className="content" id="main">
        {/* a page's code arrives the first time it is opened */}
        <Suspense fallback={<Spinner label="Loading" />}>
          <Outlet />
        </Suspense>
      </main>

      {/* thumb friendly tab bar on phones, hidden on wider screens */}
      <nav className="tabbar" aria-label="Main">
        {items.map((item) => (
          <NavLink key={item.label} to={item.to}>
            <Icon name={item.icon} size={22} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
