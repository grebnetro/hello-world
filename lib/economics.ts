import { DEFAULT_REFERRAL_PCT, REFERRAL_RULES, STORAGE, WFS, type ReferralRule } from './fees';

export type Product = {
  sku: string;
  name: string;
  brand: string;
  category: string;
  price: number;
  wholesaleCost: number;
  inboundShipping: number;
  prepFee: number;
  packagingCost: number;
  /** Per-SKU referral override. null uses the category rate. */
  referralPct: number | null;
  weightLb: number;
  lengthIn: number;
  widthIn: number;
  heightIn: number;
  apparel: boolean;
  hazmat: boolean;
  /** null estimates the fee from weight and size. */
  wfsFeeOverride: number | null;
  /** Per unit per month. null estimates from dimensions. */
  storagePerUnitMonth: number | null;
  monthsStored: number;
  returnRatePct: number;
  /** Share of returned units you resell at full landed value. */
  returnRecoveryPct: number;
  competingSellers: number;
  brandGated: boolean;
  brandApproval: boolean;
  invoiceConfirmed: boolean;
  ipCheckDone: boolean;
  monthlyVelocity: number;
  budget: number;
};

export type Settings = {
  /** Flat percent per category. Replaces the built-in tiers. */
  categoryRates: Record<string, number>;
  targetRoiPct: number;
};

export const DEFAULT_SETTINGS: Settings = { categoryRates: {}, targetRoiPct: 20 };

export const landedCost = (p: Product) => p.wholesaleCost + p.inboundShipping + p.prepFee + p.packagingCost;

export function referralRule(p: Product, s: Settings): ReferralRule {
  const pct = p.referralPct ?? s.categoryRates[p.category] ?? null;
  if (pct !== null) return { mode: 'flat', tiers: [{ upTo: Infinity, pct }] };
  return REFERRAL_RULES[p.category] ?? { mode: 'flat', tiers: [{ upTo: Infinity, pct: DEFAULT_REFERRAL_PCT }] };
}

export function referralFee(price: number, rule: ReferralRule): number {
  if (rule.mode === 'flat') {
    const tier = rule.tiers.find((t) => price <= t.upTo) ?? rule.tiers[rule.tiers.length - 1];
    return (price * tier.pct) / 100;
  }
  let floor = 0;
  let fee = 0;
  for (const t of rule.tiers) {
    fee += (Math.max(0, Math.min(price, t.upTo) - floor) * t.pct) / 100;
    floor = t.upTo;
  }
  return fee;
}

export type SizeTier = 'standard' | 'oversize' | 'large-oversize' | 'big-and-bulky';

export function sizeTier(p: Product): SizeTier {
  const [longest, median, shortest] = [p.lengthIn, p.widthIn, p.heightIn].sort((a, b) => b - a);
  const lengthGirth = longest + 2 * (median + shortest);
  if (p.weightLb >= 150 || longest > 108 || lengthGirth > 165) return 'big-and-bulky';
  if (longest > 96 || lengthGirth > 130) return 'large-oversize';
  if (longest > 48 || median > 30 || lengthGirth > 105) return 'oversize';
  return 'standard';
}

/** Greater of actual and dimensional weight (over 1 lb), plus packaging, rounded up. */
export function shippingWeight(p: Product): number {
  const dim = (p.lengthIn * p.widthIn * p.heightIn) / WFS.dimDivisor;
  const billable = p.weightLb < 1 ? p.weightLb : Math.max(p.weightLb, dim);
  return Math.ceil(billable + WFS.packagingLb - 1e-9);
}

export function baseFulfillmentFee(lb: number): number {
  if (lb <= 1) return 3.45;
  if (lb <= 2) return 4.95;
  if (lb <= 3) return 5.45;
  if (lb <= 20) return 5.75 + 0.4 * Math.max(0, lb - 4);
  if (lb <= 30) return 15.55 + 0.4 * (lb - 21);
  // The published 31 to 50 lb base is lower than the 21 to 30 lb base.
  if (lb <= 50) return 14.55 + 0.4 * (lb - 31);
  return 17.55 + 0.4 * (lb - 51);
}

export function wfsFee(p: Product, price: number): number {
  if (p.wfsFeeOverride !== null) return p.wfsFeeOverride;
  const tier = sizeTier(p);
  let lb = shippingWeight(p);
  // Big and bulky items carry no add-on fees.
  if (tier === 'big-and-bulky') return 155 + 0.8 * Math.max(0, lb - 90);
  if (tier === 'large-oversize') lb = Math.max(lb, WFS.largeOversizeMinLb);
  let fee = baseFulfillmentFee(lb);
  if (tier === 'oversize') fee += WFS.oversizeFee;
  if (tier === 'large-oversize') fee += WFS.largeOversizeFee;
  if (p.apparel) fee += WFS.apparelFee;
  if (p.hazmat) fee += WFS.hazmatFee;
  if (price < WFS.lowPriceThreshold) fee += WFS.lowPriceFee;
  return fee;
}

export const cubicFeet = (p: Product) => (p.lengthIn * p.widthIn * p.heightIn) / 1728;

export const storagePerUnitMonth = (p: Product) => p.storagePerUnitMonth ?? cubicFeet(p) * STORAGE.perCuFtMonth;

export type UnitEconomics = {
  revenue: number;
  landedCost: number;
  referralFee: number;
  wfsFee: number;
  storageFee: number;
  returnReserve: number;
  netProfit: number;
  marginPct: number | null;
  roiPct: number | null;
};

export function unitEconomics(p: Product, s: Settings = DEFAULT_SETTINGS, price = p.price): UnitEconomics {
  const landed = landedCost(p);
  const referral = referralFee(price, referralRule(p, s));
  const fulfillment = wfsFee(p, price);
  const storage = storagePerUnitMonth(p) * p.monthsStored;
  // A return reverses the net sale and adds a processing fee equal to the fulfillment fee.
  // Assumes Walmart refunds the referral fee. Recovered units offset landed cost.
  const reserve = (p.returnRatePct / 100) * (price - referral + fulfillment - (p.returnRecoveryPct / 100) * landed);
  const net = price - referral - fulfillment - storage - reserve - landed;
  return {
    revenue: price,
    landedCost: landed,
    referralFee: referral,
    wfsFee: fulfillment,
    storageFee: storage,
    returnReserve: reserve,
    netProfit: net,
    marginPct: price > 0 ? (net / price) * 100 : null,
    roiPct: landed > 0 ? (net / landed) * 100 : null,
  };
}

const MAX_CENTS = 10_000_000;

/**
 * Lowest price (to the cent) reaching the target ROI, or null.
 * Profit is linear between fee thresholds, so each segment is searched on its own.
 */
export function minPriceForRoi(p: Product, roiPct: number, s: Settings = DEFAULT_SETTINGS): number | null {
  const target = (landedCost(p) * roiPct) / 100;
  const meets = (cents: number) => unitEconomics(p, s, cents / 100).netProfit >= target - 1e-9;
  const starts = new Set([1, WFS.lowPriceThreshold * 100]);
  for (const t of referralRule(p, s).tiers) {
    if (Number.isFinite(t.upTo)) starts.add(Math.round(t.upTo * 100) + 1);
  }
  const sorted = [...starts].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i++) {
    let lo = sorted[i];
    let hi = i + 1 < sorted.length ? sorted[i + 1] - 1 : MAX_CENTS;
    if (meets(lo)) return lo / 100;
    if (!meets(hi)) continue;
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (meets(mid)) hi = mid;
      else lo = mid;
    }
    return hi / 100;
  }
  return null;
}

export const stressTest = (p: Product, s: Settings = DEFAULT_SETTINGS) =>
  [0, 10, 20].map((dropPct) => ({ dropPct, ...unitEconomics(p, s, p.price * (1 - dropPct / 100)) }));

export type MonthRow = {
  month: number;
  calendarMonth: number;
  unitsSold: number;
  unitsOnHand: number;
  cashInInventory: number;
  grossSales: number;
  storageCost: number;
  netProfit: number;
  cumulativeGrossSales: number;
  cumulativeNetProfit: number;
};

export type Simulation = {
  unitsBought: number;
  inventorySpend: number;
  unspentBudget: number;
  monthsToSellOut: number | null;
  months: MonthRow[];
};

/** One inventory buy, no reorders, no payout delay. startMonth is 1 to 12. */
export function simulate(
  p: Product,
  s: Settings = DEFAULT_SETTINGS,
  { startMonth = 1, velocity = p.monthlyVelocity, months = 6 } = {},
): Simulation {
  const u = unitEconomics(p, s);
  const units = u.landedCost > 0 ? Math.floor(p.budget / u.landedCost + 1e-9) : 0;
  const profitBeforeStorage = u.netProfit + u.storageFee;
  const rows: MonthRow[] = [];
  let sold = 0;
  let cumSales = 0;
  let cumProfit = 0;
  for (let m = 1; m <= months; m++) {
    const calendarMonth = ((startMonth - 1 + m - 1) % 12) + 1;
    const totalSold = Math.min(units, Math.floor(velocity * m + 1e-9));
    const monthSold = totalSold - sold;
    const startUnits = units - sold;
    const endUnits = units - totalSold;
    let rate = storagePerUnitMonth(p);
    // Surcharge applies after 30 days in storage, so month 1 is exempt.
    if (p.storagePerUnitMonth === null && m > 1 && STORAGE.peakMonths.includes(calendarMonth)) {
      rate += cubicFeet(p) * STORAGE.peakSurcharge;
    }
    const storageCost = ((startUnits + endUnits) / 2) * rate;
    const grossSales = monthSold * p.price;
    const netProfit = monthSold * profitBeforeStorage - storageCost;
    sold = totalSold;
    cumSales += grossSales;
    cumProfit += netProfit;
    rows.push({
      month: m,
      calendarMonth,
      unitsSold: monthSold,
      unitsOnHand: endUnits,
      cashInInventory: endUnits * u.landedCost,
      grossSales,
      storageCost,
      netProfit,
      cumulativeGrossSales: cumSales,
      cumulativeNetProfit: cumProfit,
    });
  }
  return {
    unitsBought: units,
    inventorySpend: units * u.landedCost,
    unspentBudget: p.budget - units * u.landedCost,
    monthsToSellOut: velocity > 0 && units > 0 ? units / velocity : null,
    months: rows,
  };
}
