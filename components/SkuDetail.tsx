'use client';

import { minPriceForRoi, simulate, stressTest, unitEconomics, type Product, type Settings } from '../lib/economics';
import { assess, COMPLIANCE_WARNINGS } from '../lib/risk';
import { LOCKED } from '../lib/report';
import { money, pct } from './format';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function SkuDetail({
  product: p, settings, acknowledged, startMonth,
}: { product: Product; settings: Settings; acknowledged: boolean; startMonth: number }) {
  const u = unitEconomics(p, settings);
  const risk = assess(p, settings);
  const sim = simulate(p, settings, { startMonth });
  const [m1, last] = [sim.months[0], sim.months[5]];
  const scenarios = [0.5, 1, 1.5].map((factor) => {
    const s = simulate(p, settings, { startMonth, velocity: p.monthlyVelocity * factor });
    return { factor, velocity: p.monthlyVelocity * factor, m1: s.months[0], m6: s.months[5] };
  });
  const locked = risk.recommendation === 'Buy candidate' && !acknowledged;

  const economics: [string, string][] = [
    ['Gross revenue', money(u.revenue)],
    ['Total landed cost', money(u.landedCost)],
    ['Referral fee', money(u.referralFee)],
    ['WFS fulfillment fee', money(u.wfsFee)],
    ['Storage', money(u.storageFee)],
    ['Return reserve', money(u.returnReserve)],
    ['Net profit', money(u.netProfit)],
    ['Net margin', pct(u.marginPct)],
    ['ROI', pct(u.roiPct)],
  ];

  return (
    <section aria-label={`Detail for ${p.sku}`} className="space-y-4">
      <div className="card">
        <h2 className="text-lg font-semibold">{p.name} <span className="font-normal text-slate-600">({p.sku})</span></h2>
        <h3 className="mt-3 font-semibold">Compliance checklist</h3>
        <ul className="mt-1 list-disc pl-5 text-sm text-amber-900">
          {COMPLIANCE_WARNINGS.map((w) => <li key={w}>{w}</li>)}
        </ul>
        <ul className="mt-3 space-y-1 text-sm">
          <li>Authorized invoice: <b>{p.invoiceConfirmed ? 'Confirmed' : 'Missing'}</b></li>
          <li>IP and brand check: <b>{p.ipCheckDone ? 'Done' : 'Not done'}</b></li>
          <li>Brand gating: <b>{!p.brandGated ? 'Not marked' : p.brandApproval ? 'Approved' : 'No approval'}</b></li>
          {risk.flags.map((f) => (
            <li key={f.text} className={f.level === 'block' ? 'text-red-800' : 'text-amber-900'}>
              {f.level === 'block' ? 'BLOCKER: ' : 'Flag: '}{f.text}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm">
          Risk score <b>{risk.score}/100</b>. Result: <b>{locked ? LOCKED : risk.recommendation}</b>
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card">
          <table className="tbl">
            <caption className="text-left font-semibold">Per-unit economics (estimate)</caption>
            <tbody>
              {economics.map(([k, v]) => <tr key={k}><th scope="row" className="font-normal">{k}</th><td>{v}</td></tr>)}
            </tbody>
          </table>
        </div>
        <div className="card space-y-4">
          <table className="tbl">
            <caption className="text-left font-semibold">Minimum viable price</caption>
            <tbody>
              {[0, 10, 20].map((r) => (
                <tr key={r}><th scope="row" className="font-normal">{r}% ROI</th><td>{money(minPriceForRoi(p, r, settings))}</td></tr>
              ))}
            </tbody>
          </table>
          <table className="tbl">
            <caption className="text-left font-semibold">If the Buy Box price drops</caption>
            <thead><tr><th scope="col">Drop</th><th scope="col">Price</th><th scope="col">Profit</th><th scope="col">ROI</th></tr></thead>
            <tbody>
              {stressTest(p, settings).map((s) => (
                <tr key={s.dropPct} className={s.netProfit < 0 ? 'text-red-800' : ''}>
                  <td>{s.dropPct}%</td><td>{money(s.revenue)}</td><td>{money(s.netProfit)}</td><td>{pct(s.roiPct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card space-y-3 overflow-x-auto">
        <h3 className="font-semibold">6-month cash flow (estimates from your assumptions)</h3>
        <p className="text-sm">
          Budget {money(p.budget)} buys {sim.unitsBought} units for {money(sim.inventorySpend)}. Unspent: {money(sim.unspentBudget)}.{' '}
          {sim.monthsToSellOut === null
            ? 'No sell-out date at this velocity and budget.'
            : `Sell-out estimate: ${sim.monthsToSellOut.toFixed(1)} months.`}
        </p>
        <p className="text-sm">
          Month 1: about {money(m1.grossSales)} gross sales and {money(m1.netProfit)} net profit.
          Months 1 to 6: about {money(last.cumulativeGrossSales)} gross sales and {money(last.cumulativeNetProfit)} net profit.
        </p>
        <table className="tbl">
          <caption className="sr-only">Monthly estimate</caption>
          <thead>
            <tr>{['Month', 'Units sold', 'Units left', 'Cash in inventory', 'Gross sales', 'Storage', 'Net profit', 'Cumulative profit'].map((h) => <th key={h} scope="col">{h}</th>)}</tr>
          </thead>
          <tbody>
            {sim.months.map((m) => (
              <tr key={m.month}>
                <td>{m.month} ({MONTHS[m.calendarMonth - 1]})</td><td>{m.unitsSold}</td><td>{m.unitsOnHand}</td>
                <td>{money(m.cashInInventory)}</td><td>{money(m.grossSales)}</td><td>{money(m.storageCost)}</td>
                <td>{money(m.netProfit)}</td><td>{money(m.cumulativeNetProfit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <table className="tbl">
          <caption className="text-left font-semibold">Velocity range (not a forecast of demand)</caption>
          <thead><tr>{['Units per month', 'Month 1 sales', 'Month 1 profit', '6-month sales', '6-month profit', 'Cash still in stock'].map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
          <tbody>
            {scenarios.map((s) => (
              <tr key={s.factor}>
                <td>{s.velocity.toFixed(0)} ({s.factor * 100}%)</td><td>{money(s.m1.grossSales)}</td><td>{money(s.m1.netProfit)}</td>
                <td>{money(s.m6.cumulativeGrossSales)}</td><td>{money(s.m6.cumulativeNetProfit)}</td><td>{money(s.m6.cashInInventory)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-slate-600">One buy, no reorders, no payout delay. Profit counts sold units and storage only. Unsold stock stays in cash tied up.</p>
      </div>
    </section>
  );
}
