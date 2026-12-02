export const TRADING_CORE_NAV = [
  { id: 'explore', label: 'Explore', to: '/explore', module: 'market' },
  { id: 'stocks', label: 'All stocks', to: '/stocks', module: 'market' },
  { id: 'holdings', label: 'Holdings', to: '/holdings', module: 'portfolio' },
  { id: 'positions', label: 'Positions', to: '/positions', module: 'trading' },
  { id: 'orders', label: 'Orders', to: '/orders', module: 'trading' },
  { id: 'watchlist', label: 'Watchlist', to: '/watchlist', module: 'watchlist' },
  { id: 'wallet', label: 'Wallet', to: '/wallet', module: 'wallet' },
  { id: 'charges', label: 'Charges', to: '/charges', module: 'charges' },
];

export function activeNavIdForPath(pathname = '') {
  if (pathname.startsWith('/stocks')) return 'stocks';
  if (pathname.startsWith('/holdings') || pathname.startsWith('/portfolio')) return 'holdings';
  if (pathname.startsWith('/positions')) return 'positions';
  if (pathname.startsWith('/orders')) return 'orders';
  if (pathname.startsWith('/watchlist')) return 'watchlist';
  if (pathname.startsWith('/wallet')) return 'wallet';
  if (pathname.startsWith('/charges')) return 'charges';
  if (pathname.startsWith('/explore') || pathname.startsWith('/indices')) return 'explore';
  return 'explore';
}
