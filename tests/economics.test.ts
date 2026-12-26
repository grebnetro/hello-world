import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  baseFulfillmentFee, DEFAULT_SETTINGS, minPriceForRoi, referralFee, referralRule, shippingWeight,
  simulate, sizeTier, stressTest, unitEconomics, wfsFee, type Product,
} from '../lib/economics';
import { REFERRAL_RULES } from '../lib/fees';
import { assess } from '../lib/risk';
import { parseCsv, toRow, parseProduct } from '../lib/csv';
import { LOCKED, buildReport, toCsv } from '../lib/report';

const base: Product = {
  sku: 'T1', name: 'Test', brand: 'B', category: 'Everything Else', price: 30, wholesaleCost: 10,
  inboundShipping: 1, prepFee: 0.5, packagingCost: 0.5, referralPct: null, weightLb: 1.5, lengthIn: 8,
  widthIn: 6, heightIn: 4, apparel: false, hazmat: false, wfsFeeOverride: null, storagePerUnitMonth: 0.1,
  monthsStored: 1, returnRatePct: 0, returnRecoveryPct: 0, competingSellers: 2, brandGated: false,
  brandApproval: false, invoiceConfirmed: true, ipCheckDone: true, monthlyVelocity: 10, budget: 600,
};
const make = (o: Partial<Product> = {}): Product => ({ ...base, ...o });
const opts = { settings: DEFAULT_SETTINGS, acknowledged: true, startMonth: 1, version: 'test' };

describe('WFS fee tiers', () => {
  it.each([
    [1, 3.45], [2, 4.95], [3, 5.45], [4, 5.75], [5, 6.15], [20, 12.15],
    [21, 15.55], [30, 19.15], [31, 14.55], [50, 22.15], [51, 17.55], [60, 21.15],
  ])('%i lb costs $%f', (lb, fee) => expect(baseFulfillmentFee(lb)).toBeCloseTo(fee, 2));

  it('adds packaging weight and rounds up', () => {
    expect(shippingWeight(make({ weightLb: 0.75 }))).toBe(1);
    expect(shippingWeight(make({ weightLb: 0.76 }))).toBe(2);
  });
  it('uses dimensional weight above 1 lb only', () => {
    expect(shippingWeight(make({ weightLb: 2, lengthIn: 20, widthIn: 15, heightIn: 10 }))).toBe(22);
    expect(shippingWeight(make({ weightLb: 0.5, lengthIn: 20, widthIn: 15, heightIn: 10 }))).toBe(1);
  });
  it('adds apparel, hazmat and low price fees', () => {
    expect(wfsFee(make({ apparel: true, hazmat: true }), 9.99)).toBeCloseTo(4.95 + 2, 2);
    expect(wfsFee(base, 10)).toBeCloseTo(4.95, 2);
  });
  it('classifies size tiers', () => {
    expect(sizeTier(make({ lengthIn: 49 }))).toBe('oversize');
    expect(sizeTier(make({ lengthIn: 97 }))).toBe('large-oversize');
    expect(sizeTier(make({ weightLb: 150 }))).toBe('big-and-bulky');
    expect(wfsFee(make({ weightLb: 160, hazmat: true }), 500)).toBeCloseTo(155 + 0.8 * 71, 2);
  });
  it('honors an override', () => expect(wfsFee(make({ wfsFeeOverride: 7 }), 5)).toBe(7));
});

describe('referral fees', () => {
  it('defaults unknown categories to 15%', () =>
    expect(referralFee(100, referralRule(make({ category: 'Nope' }), DEFAULT_SETTINGS))).toBeCloseTo(15));
  it('picks flat tiers by total price', () => {
    const apparel = REFERRAL_RULES['Apparel & Accessories'];
    expect(referralFee(15, apparel)).toBeCloseTo(0.75);
    expect(referralFee(20, apparel)).toBeCloseTo(2);
    expect(referralFee(21, apparel)).toBeCloseTo(3.15);
  });
  it('charges marginal tiers by slice', () =>
    expect(referralFee(500, REFERRAL_RULES['Jewelry & Precious Metals'])).toBeCloseTo(62.5));
  it('lets SKU and category settings override', () => {
    const s = { ...DEFAULT_SETTINGS, categoryRates: { 'Everything Else': 10 } };
    expect(unitEconomics(base, s).referralFee).toBeCloseTo(3);
    expect(unitEconomics(make({ referralPct: 5 }), s).referralFee).toBeCloseTo(1.5);
  });
});

describe('unit economics', () => {
  it('computes profit, margin and ROI', () => {
    const u = unitEconomics(base);
    expect(u.landedCost).toBe(12);
    expect(u.netProfit).toBeCloseTo(30 - 4.5 - 4.95 - 0.1 - 12, 6);
    expect(u.marginPct).toBeCloseTo((u.netProfit / 30) * 100, 6);
    expect(u.roiPct).toBeCloseTo((u.netProfit / 12) * 100, 6);
  });
  it('reserves for returns, net of recovery', () => {
    expect(unitEconomics(make({ returnRatePct: 10 })).returnReserve).toBeCloseTo(0.1 * (30 - 4.5 + 4.95), 6);
    expect(unitEconomics(make({ returnRatePct: 10, returnRecoveryPct: 50 })).returnReserve)
      .toBeCloseTo(0.1 * (30 - 4.5 + 4.95 - 6), 6);
  });
  it('handles negative margins', () => {
    const u = unitEconomics(make({ price: 12 }));
    expect(u.netProfit).toBeLessThan(0);
    expect(u.roiPct).toBeLessThan(0);
  });
  it('returns null ROI with zero cost', () =>
    expect(unitEconomics(make({ wholesaleCost: 0, inboundShipping: 0, prepFee: 0, packagingCost: 0 })).roiPct).toBeNull());
  it('stress tests price drops', () => {
    const [a, b, c] = stressTest(base);
    expect(b.revenue).toBeCloseTo(27);
    expect(a.netProfit).toBeGreaterThan(b.netProfit);
    expect(b.netProfit).toBeGreaterThan(c.netProfit);
  });
});

describe('break-even solver', () => {
  const cases = [
    base,
    make({ category: 'Apparel & Accessories', returnRatePct: 8 }),
    make({ category: 'Beauty, Health & Personal Care', wholesaleCost: 2, inboundShipping: 0 }),
    make({ category: 'Jewelry & Precious Metals', wholesaleCost: 400 }),
  ];
  it.each(cases.flatMap((p) => [0, 10, 20].map((roi) => [p.category, roi, p] as const)))(
    '%s at %i%% is the lowest price to the cent', (_c, roi, p) => {
      const price = minPriceForRoi(p, roi)!;
      const target = (unitEconomics(p).landedCost * roi) / 100;
      expect(unitEconomics(p, DEFAULT_SETTINGS, price).netProfit).toBeGreaterThanOrEqual(target - 1e-9);
      // Brute force: no cheaper cent meets the target.
      for (let c = 1; c < Math.round(price * 100); c++) {
        if (unitEconomics(p, DEFAULT_SETTINGS, c / 100).netProfit >= target - 1e-9) throw new Error(`cheaper: ${c / 100}`);
      }
    });
  it('returns null when fees exceed any price', () =>
    expect(minPriceForRoi(make({ referralPct: 99, returnRatePct: 100 }), 20)).toBeNull());
});

describe('simulator', () => {
  it('sells down one buy', () => {
    const s = simulate(base);
    expect(s.unitsBought).toBe(50);
    expect(s.months.map((m) => m.unitsSold)).toEqual([10, 10, 10, 10, 10, 0]);
    expect(s.months[0].cashInInventory).toBe(480);
    expect(s.months[5].cumulativeGrossSales).toBe(1500);
  });
  it('handles zero velocity', () => {
    const s = simulate(make({ monthlyVelocity: 0 }));
    expect(s.monthsToSellOut).toBeNull();
    expect(s.months[5].cashInInventory).toBe(600);
    expect(s.months[5].cumulativeNetProfit).toBeCloseTo(-30, 6);
  });
  it('handles a budget below one unit', () => expect(simulate(make({ budget: 5 })).unitsBought).toBe(0));
  it('adds the peak surcharge after month 1', () => {
    const p = make({ storagePerUnitMonth: null, monthlyVelocity: 0 });
    const s = simulate(p, DEFAULT_SETTINGS, { startMonth: 10 });
    expect(s.months[1].storageCost).toBeCloseTo(s.months[0].storageCost * 3, 6);
  });
});

describe('risk, import and export', () => {
  it('blocks without invoice or approval', () => {
    expect(assess(make({ invoiceConfirmed: false })).recommendation).toBe('Hold: compliance');
    expect(assess(make({ brandGated: true })).recommendation).toBe('Hold: compliance');
    expect(assess(base).recommendation).toBe('Buy candidate');
  });
  it('lowers negative ROI further for risk', () => {
    const risky = make({ price: 12, invoiceConfirmed: false });
    expect(assess(risky).riskAdjustedRoiPct).toBeLessThan(unitEconomics(risky).roiPct!);
  });
  it('locks Buy until acknowledged', () =>
    expect(buildReport([base], { ...opts, acknowledged: false })[0].recommendation).toBe(LOCKED));
  it('loads the five samples without errors', () => {
    const r = parseCsv(readFileSync('sample_skus.csv', 'utf8'));
    expect(r.errors).toEqual([]);
    expect(r.products).toHaveLength(5);
    const sorted = buildReport(r.products, opts).map((x) => x.risk_adjusted_roi_pct!);
    expect(sorted).toEqual([...sorted].sort((a, b) => b - a));
  });
  it('round-trips a product', () => expect(parseProduct(toRow(base)).product).toEqual(base));
  it('rejects bad and duplicate rows', () => {
    expect(parseProduct({ ...toRow(base), price: '-3' }).errors.length).toBeGreaterThan(0);
    expect(parseProduct({ ...toRow(base), invoice_confirmed: 'maybe' }).errors.length).toBeGreaterThan(0);
    expect(parseCsv('a,b\n1,2').errors[0]).toMatch(/Missing columns/);
  });
  it('neutralizes spreadsheet formulas', () =>
    expect(toCsv([make({ name: '=HYPERLINK("x")' })], opts)).toContain(`'=HYPERLINK`));
});
