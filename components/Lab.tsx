'use client';

import { useEffect, useState, type ChangeEvent } from 'react';
import { COLUMNS, parseCsv, parseProduct, toRow } from '../lib/csv';
import { DEFAULT_SETTINGS, type Product, type Settings } from '../lib/economics';
import { FEES_AS_OF, REFERRAL_RULES } from '../lib/fees';
import { buildReport, toCsv, toJson } from '../lib/report';
import { DISCLAIMER } from '../lib/risk';
import version from '../version.json';
import { money, pct } from './format';
import ProductForm from './ProductForm';
import SkuDetail from './SkuDetail';

const STORE = 'margin-lab-v1';
const MAX_CSV_BYTES = 1_000_000;

function download(name: string, type: string, body: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function Lab({ sampleCsv }: { sampleCsv: string }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  // Acknowledgement is per visit on purpose, so the warnings stay visible.
  const [acknowledged, setAcknowledged] = useState(false);
  const [startMonth, setStartMonth] = useState(1);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setStartMonth(new Date().getMonth() + 1);
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null');
      if (saved) {
        // Revalidate stored rows before use.
        setProducts((saved.products as Product[]).flatMap((p) => parseProduct(toRow(p)).product ?? []));
        setSettings({ ...DEFAULT_SETTINGS, ...saved.settings });
      }
    } catch {
      setMessages(['Saved data is unreadable. Import your CSV again.']);
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORE, JSON.stringify({ products, settings }));
    } catch {
      setMessages(['Your browser blocked local storage. Export before you close this tab.']);
    }
  }, [products, settings, loaded]);

  const merge = (incoming: Product[]) =>
    setProducts((old) => [...old.filter((o) => !incoming.some((n) => n.sku === o.sku)), ...incoming]);

  const load = (text: string) => {
    const r = parseCsv(text);
    merge(r.products);
    setMessages([`Imported ${r.products.length} SKUs. Matching SKUs were replaced.`, ...r.errors]);
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) return setMessages(['File is over 1 MB. Split the CSV.']);
    load(await file.text());
  };

  const options = { settings, acknowledged, startMonth, version: version.version };
  const rows = buildReport(products, options);
  const current = products.find((p) => p.sku === selected) ?? products.find((p) => p.sku === rows[0]?.sku);

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-2xl font-bold">Marketplace Margin Lab</h1>
        <span className="rounded bg-slate-200 px-2 py-0.5 text-xs">v{version.version}</span>
      </header>
      <p className="text-sm">{DISCLAIMER} Fee defaults dated {FEES_AS_OF}. Confirm them in Seller Center. Your data stays in this browser.</p>

      <label className="card flex gap-2 border-amber-500 bg-amber-50 text-sm">
        <input type="checkbox" checked={acknowledged} onChange={(e) => setAcknowledged(e.target.checked)} />
        <span>
          I will check brand gating and IP rights and hold authorized wholesale invoices before buying.
          Buy candidates stay locked until you check this box.
        </span>
      </label>

      <div className="flex flex-wrap items-end gap-2">
        <button className="btn btn-primary" onClick={() => setEditing('new')}>Add SKU</button>
        <label className="btn cursor-pointer focus-within:outline-2">
          Import CSV<input type="file" accept=".csv,text/csv" className="sr-only" onChange={onFile} />
        </label>
        <button className="btn" onClick={() => load(sampleCsv)}>Load samples</button>
        <button className="btn" onClick={() => download('template.csv', 'text/csv', COLUMNS.map((c) => c.header).join(',') + '\n')}>CSV template</button>
        <button className="btn" disabled={!rows.length} onClick={() => download('margin-lab-report.csv', 'text/csv', toCsv(products, options))}>Export CSV</button>
        <button className="btn" disabled={!rows.length} onClick={() => download('margin-lab-report.json', 'application/json', toJson(products, options))}>Export JSON</button>
        <label className="text-sm">
          Target ROI %
          <input type="number" min={0} className="field w-24" value={settings.targetRoiPct}
            onChange={(e) => setSettings({ ...settings, targetRoiPct: Math.max(0, Number(e.target.value)) })} />
        </label>
        <label className="text-sm">
          Simulation start month
          <select className="field w-24" value={startMonth} onChange={(e) => setStartMonth(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
          </select>
        </label>
      </div>

      <details className="card">
        <summary className="cursor-pointer font-semibold">Referral rates by category</summary>
        <p className="mt-2 text-sm">Blank uses the built-in rate or price tiers. A number sets one flat rate. A per-SKU rate wins over both.</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">
          {Object.entries(REFERRAL_RULES).map(([name, rule]) => (
            <label key={name} className="text-sm">
              {name}
              <input
                type="number" min={0} max={99} className="field"
                placeholder={rule.tiers.map((t) => `${t.pct}%`).join(' / ')}
                value={settings.categoryRates[name] ?? ''}
                onChange={(e) => {
                  const categoryRates = { ...settings.categoryRates };
                  if (e.target.value === '') delete categoryRates[name];
                  else categoryRates[name] = Math.min(99, Math.max(0, Number(e.target.value)));
                  setSettings({ ...settings, categoryRates });
                }}
              />
            </label>
          ))}
        </div>
      </details>

      {messages.length > 0 && (
        <ul role="status" className="card list-disc pl-8 text-sm">{messages.map((m) => <li key={m}>{m}</li>)}</ul>
      )}

      {editing && (
        <ProductForm
          key={editing === 'new' ? 'new' : editing.sku}
          initial={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSave={(p) => {
            if (editing !== 'new' && editing.sku !== p.sku) setProducts((o) => o.filter((x) => x.sku !== editing.sku));
            merge([p]);
            setSelected(p.sku);
            setEditing(null);
          }}
        />
      )}

      {rows.length === 0 ? (
        <p className="card">No SKUs yet. Add one, import a CSV, or load the samples.</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="tbl">
            <caption className="text-left font-semibold">SKUs ranked by risk-adjusted ROI</caption>
            <thead>
              <tr>{['SKU', 'Profit per unit', 'ROI', 'Risk-adjusted ROI', 'Break-even', 'Risk', 'Result', 'Actions'].map((h) => <th key={h} scope="col">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.sku} className={current?.sku === r.sku ? 'bg-blue-50' : ''}>
                  <td><button className="text-blue-800 underline" aria-pressed={current?.sku === r.sku} onClick={() => setSelected(r.sku)}>{r.sku}</button></td>
                  <td>{money(r.net_profit)}</td><td>{pct(r.roi_pct)}</td><td>{pct(r.risk_adjusted_roi_pct)}</td>
                  <td>{money(r.min_price_roi_0)}</td><td>{r.risk_score}</td><td>{r.recommendation}</td>
                  <td className="whitespace-nowrap">
                    <button className="btn" aria-label={`Edit ${r.sku}`} onClick={() => setEditing(products.find((p) => p.sku === r.sku)!)}>Edit</button>{' '}
                    <button className="btn" aria-label={`Delete ${r.sku}`} onClick={() => {
                      if (confirm(`Delete ${r.sku}?`)) setProducts((o) => o.filter((x) => x.sku !== r.sku));
                    }}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {current && <SkuDetail product={current} settings={settings} acknowledged={acknowledged} startMonth={startMonth} />}
    </div>
  );
}
