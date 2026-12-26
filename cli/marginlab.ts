import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { parseCsv } from '../lib/csv';
import { buildReport, toCsv, toJson } from '../lib/report';
import { DEFAULT_SETTINGS } from '../lib/economics';
import { COMPLIANCE_WARNINGS, DISCLAIMER } from '../lib/risk';
import version from '../version.json';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    ack: { type: 'boolean', default: false },
    out: { type: 'string', default: 'reports' },
    'start-month': { type: 'string' },
    'target-roi': { type: 'string', default: '20' },
  },
});

const startMonth = Number(values['start-month'] ?? new Date().getMonth() + 1);
const targetRoiPct = Number(values['target-roi']);
if (!positionals[0] || !(startMonth >= 1 && startMonth <= 12 && Number.isInteger(startMonth)) || !Number.isFinite(targetRoiPct)) {
  console.error('Usage: npm run cli -- <file.csv> [--ack] [--out dir] [--start-month 1-12] [--target-roi 20]');
  process.exit(1);
}

const { products, errors } = parseCsv(readFileSync(positionals[0], 'utf8'));
errors.forEach((e) => console.error(e));
if (!products.length) process.exit(1);

const options = { settings: { ...DEFAULT_SETTINGS, targetRoiPct }, acknowledged: values.ack!, startMonth, version: version.version };

console.log(`Marketplace Margin Lab v${version.version}\n${DISCLAIMER}\n\nCompliance warnings:`);
COMPLIANCE_WARNINGS.forEach((w) => console.log(`- ${w}`));
if (!values.ack) console.log('\nRun again with --ack to show Buy candidates.');

console.table(
  buildReport(products, options).map((r) => ({
    sku: r.sku,
    profit: r.net_profit,
    'roi %': r.roi_pct,
    'adj roi %': r.risk_adjusted_roi_pct,
    'break-even': r.min_price_roi_0,
    risk: r.risk_score,
    result: r.recommendation,
  })),
);

mkdirSync(values.out!, { recursive: true });
writeFileSync(`${values.out}/report.csv`, toCsv(products, options));
writeFileSync(`${values.out}/report.json`, toJson(products, options));
console.log(`Saved ${values.out}/report.csv and ${values.out}/report.json`);
