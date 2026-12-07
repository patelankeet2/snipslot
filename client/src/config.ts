// Values baked in at build time from .env.local / Vercel env settings
export const config = {
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '',
  // empty means "same origin", which is what we want in dev (proxy) and on Vercel (rewrite)
  apiBase: import.meta.env.VITE_API_BASE ?? '',
  shopTimezone: 'Pacific/Auckland',
};

// The time zones a shop can pick. The server accepts the same list.
export const TIMEZONES = [
  { id: 'Pacific/Auckland', label: 'New Zealand (Auckland)' },
  { id: 'Pacific/Chatham', label: 'Chatham Islands' },
  { id: 'Australia/Sydney', label: 'Sydney, Canberra' },
  { id: 'Australia/Melbourne', label: 'Melbourne' },
  { id: 'Australia/Hobart', label: 'Hobart' },
  { id: 'Australia/Brisbane', label: 'Brisbane' },
  { id: 'Australia/Adelaide', label: 'Adelaide' },
  { id: 'Australia/Darwin', label: 'Darwin' },
  { id: 'Australia/Perth', label: 'Perth' },
];

if (!config.googleClientId) {
  console.warn('VITE_GOOGLE_CLIENT_ID is not set, Google sign-in will not work');
}
