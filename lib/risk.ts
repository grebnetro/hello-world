import { DEFAULT_SETTINGS, stressTest, unitEconomics, type Product, type Settings } from './economics';

export type Flag = { level: 'block' | 'warn'; text: string; points: number };
export type Recommendation = 'Buy candidate' | 'Review' | 'Hold: compliance' | 'Pass';

export const COMPLIANCE_WARNINGS = [
  'Check brand gating and IP rights for every brand. Get written authorization or an approved brand application before buying.',
  'Keep invoices from the brand owner or an authorized distributor. Retail receipts do not prove authorization.',
  'Never ship Walmart orders from another retailer. Walmart policy prohibits this.',
];

export const DISCLAIMER =
  'Estimates only. Price, velocity and return rate are your assumptions. No orders, sales or profit are guaranteed.';

export function assess(p: Product, s: Settings = DEFAULT_SETTINGS) {
  const flags: Flag[] = [];
  const add = (level: Flag['level'], points: number, text: string) => flags.push({ level, points, text });
  const u = unitEconomics(p, s);

  if (!p.invoiceConfirmed) add('block', 30, 'No authorized wholesale invoice confirmed.');
  if (!p.ipCheckDone) add('block', 15, 'IP and brand-gating check not completed.');
  if (p.brandGated) {
    if (p.brandApproval) add('warn', 10, 'Brand-gated or IP-sensitive. Approval marked as received. Keep the proof on file.');
    else add('block', 30, 'Brand-gating or IP risk with no written approval.');
  }
  if (p.returnRatePct >= 10) add('warn', 20, `High return rate: ${p.returnRatePct}%.`);
  else if (p.returnRatePct >= 5) add('warn', 10, `Elevated return rate: ${p.returnRatePct}%.`);
  if (p.competingSellers > 10) add('warn', 15, `Crowded listing: ${p.competingSellers} competing sellers.`);
  else if (p.competingSellers > 5) add('warn', 8, `${p.competingSellers} competing sellers. Expect price pressure.`);
  if (p.monthlyVelocity <= 0) add('warn', 20, 'Zero sales velocity. Inventory would not sell.');
  if (p.hazmat) add('warn', 5, 'Hazmat item. Confirm WFS eligibility and safety documents.');
  if (u.netProfit <= 0) add('warn', 0, 'Loses money at the target price.');
  else if (stressTest(p, s)[1].netProfit < 0) add('warn', 10, 'A 10% price drop turns profit into a loss.');

  const score = Math.min(100, flags.reduce((sum, f) => sum + f.points, 0));
  const roi = u.roiPct ?? 0;
  // Risk always lowers the ranking, including for negative ROI.
  const riskAdjustedRoiPct = roi - (Math.abs(roi) * score) / 100;

  let recommendation: Recommendation = 'Buy candidate';
  if (u.netProfit <= 0) recommendation = 'Pass';
  else if (flags.some((f) => f.level === 'block')) recommendation = 'Hold: compliance';
  else if (roi < s.targetRoiPct || score >= 30 || p.monthlyVelocity <= 0 || stressTest(p, s)[1].netProfit < 0) {
    recommendation = 'Review';
  }
  return { flags, score, riskAdjustedRoiPct, recommendation };
}
