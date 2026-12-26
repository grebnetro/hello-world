import Papa from 'papaparse';
import type { Product } from './economics';

type Kind = 'text' | 'num' | 'optNum' | 'bool';
type Column = { key: keyof Product; header: string; label: string; kind: Kind; required?: boolean; fallback?: number; max?: number };

export const COLUMNS: Column[] = [
  { key: 'sku', header: 'sku', label: 'SKU / UPC', kind: 'text', required: true },
  { key: 'name', header: 'name', label: 'Product name', kind: 'text', required: true },
  { key: 'brand', header: 'brand', label: 'Brand', kind: 'text' },
  { key: 'category', header: 'category', label: 'Category', kind: 'text' },
  { key: 'price', header: 'price', label: 'Target sell price ($)', kind: 'num', required: true },
  { key: 'wholesaleCost', header: 'wholesale_cost', label: 'Wholesale cost per unit ($)', kind: 'num', required: true },
  { key: 'inboundShipping', header: 'inbound_shipping', label: 'Inbound shipping per unit ($)', kind: 'num', fallback: 0 },
  { key: 'prepFee', header: 'prep_fee', label: 'Prep / labeling per unit ($)', kind: 'num', fallback: 0 },
  { key: 'packagingCost', header: 'packaging_cost', label: 'Packaging per unit ($)', kind: 'num', fallback: 0 },
  { key: 'referralPct', header: 'referral_pct', label: 'Referral fee % (blank = category)', kind: 'optNum', max: 99 },
  { key: 'weightLb', header: 'weight_lb', label: 'Unit weight (lb)', kind: 'num', required: true },
  { key: 'lengthIn', header: 'length_in', label: 'Length (in)', kind: 'num', required: true },
  { key: 'widthIn', header: 'width_in', label: 'Width (in)', kind: 'num', required: true },
  { key: 'heightIn', header: 'height_in', label: 'Height (in)', kind: 'num', required: true },
  { key: 'apparel', header: 'apparel', label: 'Apparel', kind: 'bool' },
  { key: 'hazmat', header: 'hazmat', label: 'Hazmat (battery, aerosol, chemical)', kind: 'bool' },
  { key: 'wfsFeeOverride', header: 'wfs_fee_override', label: 'WFS fee override ($, blank = estimate)', kind: 'optNum' },
  { key: 'storagePerUnitMonth', header: 'storage_per_unit_month', label: 'Storage per unit per month ($, blank = estimate)', kind: 'optNum' },
  { key: 'monthsStored', header: 'months_stored', label: 'Average months in storage', kind: 'num', fallback: 1 },
  { key: 'returnRatePct', header: 'return_rate_pct', label: 'Return rate % (estimate)', kind: 'num', required: true, max: 100 },
  { key: 'returnRecoveryPct', header: 'return_recovery_pct', label: 'Returned units resellable %', kind: 'num', fallback: 50, max: 100 },
  { key: 'competingSellers', header: 'competing_sellers', label: 'Competing sellers', kind: 'num', required: true },
  { key: 'brandGated', header: 'brand_gated', label: 'Brand-gated or IP risk', kind: 'bool' },
  { key: 'brandApproval', header: 'brand_approval', label: 'Written brand approval received', kind: 'bool' },
  { key: 'invoiceConfirmed', header: 'invoice_confirmed', label: 'Authorized wholesale invoice confirmed', kind: 'bool' },
  { key: 'ipCheckDone', header: 'ip_check_done', label: 'IP and brand check completed', kind: 'bool' },
  { key: 'monthlyVelocity', header: 'monthly_velocity', label: 'Your estimated units sold per month', kind: 'num', required: true },
  { key: 'budget', header: 'budget', label: 'Inventory buy budget ($)', kind: 'num', required: true },
];

export type RawRow = Record<string, string | undefined>;

/** Validate one row. Compliance boxes default to false, so missing data never clears a check. */
export function parseProduct(row: RawRow): { product?: Product; errors: string[] } {
  const errors: string[] = [];
  const out: Record<string, unknown> = {};
  for (const c of COLUMNS) {
    const raw = (row[c.header] ?? '').trim();
    if (c.kind === 'text') {
      if (c.required && !raw) errors.push(`${c.header} is required`);
      out[c.key] = raw || (c.key === 'category' ? 'Everything Else' : '');
    } else if (c.kind === 'bool') {
      const v = raw.toLowerCase();
      if (!['', 'true', 'false', 'yes', 'no', '1', '0'].includes(v)) errors.push(`${c.header} must be yes or no`);
      out[c.key] = ['true', 'yes', '1'].includes(v);
    } else if (!raw) {
      if (c.required) errors.push(`${c.header} is required`);
      out[c.key] = c.kind === 'optNum' ? null : (c.fallback ?? 0);
    } else {
      const n = Number(raw.replace(/[$,%\s]/g, ''));
      if (!Number.isFinite(n) || n < 0) errors.push(`${c.header} must be a number, 0 or higher`);
      else if (c.max !== undefined && n > c.max) errors.push(`${c.header} must be ${c.max} or less`);
      out[c.key] = n;
    }
  }
  if (out.price === 0) errors.push('price must be above 0');
  return errors.length ? { errors } : { product: out as Product, errors };
}

export const toRow = (p: Product): RawRow =>
  Object.fromEntries(
    COLUMNS.map((c) => {
      const v = p[c.key];
      return [c.header, v === null ? '' : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v)];
    }),
  );

export function parseCsv(text: string): { products: Product[]; errors: string[] } {
  const parsed = Papa.parse<RawRow>(text, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (h) => h.replace(/^\uFEFF/, '').trim().toLowerCase(),
  });
  const headers = parsed.meta.fields ?? [];
  const missing = COLUMNS.filter((c) => c.required && !headers.includes(c.header)).map((c) => c.header);
  if (missing.length) return { products: [], errors: [`Missing columns: ${missing.join(', ')}`] };

  const products: Product[] = [];
  const errors = parsed.errors.map((e) => `Row ${(e.row ?? 0) + 2}: ${e.message}`);
  const seen = new Set<string>();
  parsed.data.forEach((row, i) => {
    const r = parseProduct(row);
    if (!r.product) errors.push(`Row ${i + 2} skipped: ${r.errors.join('; ')}`);
    else if (seen.has(r.product.sku)) errors.push(`Row ${i + 2} skipped: duplicate sku ${r.product.sku}`);
    else {
      seen.add(r.product.sku);
      products.push(r.product);
    }
  });
  return { products, errors };
}
