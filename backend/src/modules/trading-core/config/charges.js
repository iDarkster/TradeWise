/**
 * Charge configuration for Module 7.
 *
 * TradeWise only simulates DELIVERY equity trades. There is no intraday,
 * margin or short-selling segment, so the whole module has exactly one
 * segment. Every value here is simulated and admin-editable; the defaults
 * mirror typical published NSE equity-delivery rates but are not a quote from
 * any broker.
 */
export const CHARGE_SEGMENTS = Object.freeze(['EQUITY_DELIVERY']);
export const DEFAULT_CHARGE_SEGMENT = 'EQUITY_DELIVERY';

export const CHARGE_COMPONENTS = Object.freeze([
  'BROKERAGE',
  'STT',
  'EXCHANGE_TXN',
  'SEBI_FEE',
  'STAMP_DUTY',
  'DP_CHARGES',
  'GST',
]);

export const CHARGE_SIDES = Object.freeze(['BUY', 'SELL', 'BOTH']);
export const CHARGE_CALC_TYPES = Object.freeze(['PERCENT', 'FLAT', 'GST']);
export const CHARGE_ROUNDINGS = Object.freeze(['PAISE', 'RUPEE']);

/** A single rate may never exceed this on a PERCENT rule (sanity cap). */
export const MAX_PERCENT_RATE = 5;
/** A FLAT rule may not charge more than this per order. */
export const MAX_FLAT_AMOUNT = 10000;

export const MAX_QUANTITY = 1_000_000;
export const MIN_PRICE = '0.0001';
export const MAX_PRICE = '10000000';
export const MAX_TURNOVER = '10000000000';

/** The active schedule is cached for this long on the read path. */
export const ACTIVE_SCHEDULE_CACHE_TTL_MS = 30_000;

export const CHARGES_DISCLAIMER =
  'Charges are simulated for educational purposes and may differ from real brokers.';

/**
 * Version 1 of the default schedule. `npm run charges:seed` inserts it only
 * when the segment has no schedule at all, then activates it through the same
 * lifecycle the admin API uses.
 */
export const DEFAULT_CHARGE_SCHEDULE = Object.freeze({
  name: 'Default equity delivery',
  notes:
    'Simulated NSE equity-delivery rates. Every value is admin-editable and may differ from real brokers.',
  rules: Object.freeze([
    {
      componentCode: 'BROKERAGE',
      label: 'Brokerage',
      side: 'BOTH',
      calcType: 'PERCENT',
      rate: '0.10000000',
      minAmount: '5.0000',
      maxAmount: '20.0000',
      rounding: 'PAISE',
      isGstBase: true,
      displayOrder: 1,
    },
    {
      componentCode: 'STT',
      label: 'Securities Transaction Tax (STT)',
      side: 'BOTH',
      calcType: 'PERCENT',
      rate: '0.10000000',
      rounding: 'RUPEE',
      isGstBase: false,
      displayOrder: 2,
    },
    {
      componentCode: 'EXCHANGE_TXN',
      label: 'Exchange transaction charges',
      side: 'BOTH',
      calcType: 'PERCENT',
      rate: '0.00297000',
      rounding: 'PAISE',
      isGstBase: true,
      displayOrder: 3,
    },
    {
      componentCode: 'SEBI_FEE',
      label: 'SEBI turnover fee',
      side: 'BOTH',
      calcType: 'PERCENT',
      rate: '0.00010000',
      rounding: 'PAISE',
      isGstBase: true,
      displayOrder: 4,
    },
    {
      componentCode: 'STAMP_DUTY',
      label: 'Stamp duty',
      side: 'BUY',
      calcType: 'PERCENT',
      rate: '0.01500000',
      rounding: 'PAISE',
      isGstBase: false,
      displayOrder: 5,
    },
    {
      componentCode: 'DP_CHARGES',
      label: 'Depository (DP) charges',
      side: 'SELL',
      calcType: 'FLAT',
      flatAmount: '13.5000',
      rounding: 'PAISE',
      isGstBase: true,
      displayOrder: 6,
    },
    {
      componentCode: 'GST',
      label: 'GST',
      side: 'BOTH',
      calcType: 'GST',
      rate: '18.00000000',
      rounding: 'PAISE',
      isGstBase: false,
      displayOrder: 7,
    },
  ]),
});
