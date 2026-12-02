/** Curated, liquid NSE universe. Provider symbols are validated before insert. */
export const EQUITY_SYMBOLS = [
  'RELIANCE',
  'TCS',
  'HDFCBANK',
  'INFY',
  'ICICIBANK',
  'HINDUNILVR',
  'ITC',
  'SBIN',
  'BHARTIARTL',
  'KOTAKBANK',
  'LT',
  'AXISBANK',
  'ASIANPAINT',
  'MARUTI',
  'SUNPHARMA',
  'TITAN',
  'ULTRACEMCO',
  'BAJFINANCE',
  'NESTLEIND',
  'WIPRO',
  'HCLTECH',
  'ONGC',
  'NTPC',
  'POWERGRID',
  'TATASTEEL',
  'JSWSTEEL',
  'ADANIENT',
  'ADANIPORTS',
  'COALINDIA',
  'TECHM',
  'M&M',
  'BAJAJFINSV',
  'DRREDDY',
  'CIPLA',
  'EICHERMOT',
  'HEROMOTOCO',
  'GRASIM',
  'HINDALCO',
  'BRITANNIA',
  'DIVISLAB',
  'APOLLOHOSP',
  'SBILIFE',
  'HDFCLIFE',
  'INDUSINDBK',
  'BPCL',
  'TATACONSUM',
  'SHRIRAMFIN',
  'TRENT',
  'BEL',
  'DLF',
];

export const INDEX_SYMBOLS = [
  { symbol: 'NIFTY50', providerSymbol: '^NSEI', exchange: 'NSE', name: 'NIFTY 50' },
  { symbol: 'BANKNIFTY', providerSymbol: '^NSEBANK', exchange: 'NSE', name: 'BANK NIFTY' },
  { symbol: 'SENSEX', providerSymbol: '^BSESN', exchange: 'BSE', name: 'SENSEX' },
];

const EQUITY_SET = new Set(EQUITY_SYMBOLS);

/** Local static logo asset path for curated seeded equities, or null. */
export function logoUrlForSymbol(symbol) {
  if (!symbol || !EQUITY_SET.has(symbol)) return null;
  return `/logos/${String(symbol).replace(/&/g, 'AND')}.png`;
}

export function universe() {
  return [
    ...EQUITY_SYMBOLS.map((symbol) => ({
      symbol,
      exchange: 'NSE',
      providerSymbol: `${symbol}.NS`,
      instrumentType: 'equity',
      logoUrl: logoUrlForSymbol(symbol),
    })),
    ...INDEX_SYMBOLS.map((index) => ({ ...index, instrumentType: 'index', logoUrl: null })),
  ];
}