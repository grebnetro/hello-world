import Papa from 'papaparse';
import { minPriceForRoi, simulate, stressTest, unitEconomics, type Product, type Settings } from './economics';
import { assess, COMPLIANCE_WARNINGS, DISCLAIMER } from './risk';
import { FEES_AS_OF } from './fees';

export const LOCKED = 'Locked: acknowledge compliance warnings';

export type ReportOptions = { settings: Settings; acknowledged: boolean; startMonth: number; version: string };

const round = (n: number | null) => (n === null ? null : Math.round(n * 100) / 100 || 0);

export function buildReport(products: Product[], o: ReportOptions) {
  const rows = products.map((p) => {
    const u = unitEconomics(p, o.settings);
    const risk = assess(p, o.settings);
    const stress = stressTest(p, o.settings);
    const sim = simulate(p, o.settings, { startMonth: o.startMonth });
    const [m1, m6] = [sim.months[0], sim.months[sim.months.length - 1]];
    return {
      sku: p.sku,
      name: p.name,
      brand: p.brand,
      category: p.category,
      recommendation: risk.recommendation === 'Buy candidate' && !o.acknowledged ? LOCKED : risk.recommendation,
      risk_score: risk.score,
      risk_adjusted_roi_pct: round(risk.riskAdjustedRoiPct),
      price: round(u.revenue),
      landed_cost: round(u.landedCost),
      referral_fee: round(u.referralFee),
      wfs_fee: round(u.wfsFee),
      storage_fee: round(u.storageFee),
      return_reserve: round(u.returnReserve),
      net_profit: round(u.netProfit),
      net_margin_pct: round(u.marginPct),
      roi_pct: round(u.roiPct),
      min_price_roi_0: minPriceForRoi(p, 0, o.settings),
      min_price_roi_10: minPriceForRoi(p, 10, o.settings),
      min_price_roi_20: minPriceForRoi(p, 20, o.settings),
      profit_at_price_minus_10: round(stress[1].netProfit),
      profit_at_price_minus_20: round(stress[2].netProfit),
      est_units_bought: sim.unitsBought,
      est_month1_gross_sales: round(m1.grossSales),
      est_month1_net_profit: round(m1.netProfit),
      est_6mo_gross_sales: round(m6.cumulativeGrossSales),
      est_6mo_net_profit: round(m6.cumulativeNetProfit),
      est_cash_in_inventory_month6: round(m6.cashInInventory),
      flags: risk.flags.map((f) => f.text).join(' | '),
    };
  });
  return rows.sort((a, b) => (b.risk_adjusted_roi_pct ?? 0) - (a.risk_adjusted_roi_pct ?? 0));
}

/** Stop spreadsheet apps from running imported text as a formula. */
const safeCell = (v: unknown) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

export function toCsv(products: Product[], o: ReportOptions): string {
  const rows = buildReport(products, o).map((r) =>
    Object.fromEntries(Object.entries({ ...r, note: DISCLAIMER }).map(([k, v]) => [k, safeCell(v)])),
  );
  return Papa.unparse(rows);
}

export const toJson = (products: Product[], o: ReportOptions): string =>
  JSON.stringify(
    {
      tool: 'Marketplace Margin Lab',
      version: o.version,
      generatedAt: new Date().toISOString(),
      feesAsOf: FEES_AS_OF,
      disclaimer: DISCLAIMER,
      complianceWarnings: COMPLIANCE_WARNINGS,
      complianceAcknowledged: o.acknowledged,
      startMonth: o.startMonth,
      settings: o.settings,
      skus: buildReport(products, o),
    },
    null,
    2,
  );
