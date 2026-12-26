/**
 * US fee defaults. Verify against Seller Center before buying inventory.
 * Source: Walmart Marketplace Learn and marketplace.walmart.com, read through
 * search excerpts on 2026-12-26 (see README for links and open conflicts).
 */
export const FEES_AS_OF = '2026-12-26';

export type ReferralTier = { upTo: number; pct: number };
export type ReferralRule = {
  /** flat: one rate picked by total price. marginal: each slice of price pays its own rate. */
  mode: 'flat' | 'marginal';
  tiers: ReferralTier[];
};

const flat = (pct: number): ReferralRule => ({ mode: 'flat', tiers: [{ upTo: Infinity, pct }] });

export const DEFAULT_REFERRAL_PCT = 15;

export const REFERRAL_RULES: Record<string, ReferralRule> = {
  'Everything Else': flat(15),
  'Home & Kitchen': flat(15),
  'Tools & Home Improvement': flat(15),
  'Toys & Games': flat(15),
  'Pet Supplies': flat(15),
  'Consumer Electronics': flat(8),
  'Personal Computers': flat(6),
  'Automotive & Powersports': flat(12),
  'Beauty, Health & Personal Care': { mode: 'flat', tiers: [{ upTo: 10, pct: 8 }, { upTo: Infinity, pct: 15 }] },
  'Baby Products': { mode: 'flat', tiers: [{ upTo: 10, pct: 8 }, { upTo: Infinity, pct: 15 }] },
  Grocery: { mode: 'flat', tiers: [{ upTo: 15, pct: 8 }, { upTo: Infinity, pct: 15 }] },
  'Apparel & Accessories': {
    mode: 'flat',
    tiers: [{ upTo: 15, pct: 5 }, { upTo: 20, pct: 10 }, { upTo: Infinity, pct: 15 }],
  },
  'Jewelry & Precious Metals': { mode: 'marginal', tiers: [{ upTo: 250, pct: 20 }, { upTo: Infinity, pct: 5 }] },
  Watches: { mode: 'marginal', tiers: [{ upTo: 1500, pct: 15 }, { upTo: Infinity, pct: 3 }] },
};

export const WFS = {
  dimDivisor: 139,
  packagingLb: 0.25,
  apparelFee: 0.5,
  hazmatFee: 0.5,
  lowPriceThreshold: 10,
  lowPriceFee: 1,
  oversizeFee: 3,
  largeOversizeFee: 20,
  largeOversizeMinLb: 90,
};

export const STORAGE = {
  perCuFtMonth: 0.75,
  /** Oct to Dec surcharge on units stored more than 30 days. */
  peakSurcharge: 1.5,
  peakMonths: [10, 11, 12],
};
