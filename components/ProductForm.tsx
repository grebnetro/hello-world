'use client';

import { useState, type FormEvent } from 'react';
import { COLUMNS, parseProduct, toRow, type RawRow } from '../lib/csv';
import type { Product } from '../lib/economics';
import { REFERRAL_RULES } from '../lib/fees';

const NEW_ROW: RawRow = { category: 'Everything Else', months_stored: '1', return_recovery_pct: '50' };

export default function ProductForm({
  initial, onSave, onCancel,
}: { initial: Product | null; onSave: (p: Product) => void; onCancel: () => void }) {
  const [row, setRow] = useState<RawRow>(initial ? toRow(initial) : NEW_ROW);
  const [errors, setErrors] = useState<string[]>([]);
  const set = (k: string, v: string) => setRow((r) => ({ ...r, [k]: v }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = parseProduct(row);
    if (result.product) onSave(result.product);
    else setErrors(result.errors);
  };

  return (
    <form onSubmit={submit} className="card space-y-3" noValidate>
      <h2 className="text-lg font-semibold">{initial ? `Edit ${initial.sku}` : 'Add a SKU'}</h2>
      {errors.length > 0 && (
        <ul role="alert" className="list-disc rounded-md border border-red-400 bg-red-50 p-3 pl-6 text-sm text-red-900">
          {errors.map((e) => <li key={e}>{e}</li>)}
        </ul>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {COLUMNS.map((c) =>
          c.kind === 'bool' ? (
            <label key={c.header} className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={row[c.header] === 'yes'} onChange={(e) => set(c.header, e.target.checked ? 'yes' : 'no')} />
              {c.label}
            </label>
          ) : (
            <label key={c.header} className="text-sm">
              <span>{c.label}{c.required ? ' *' : ''}</span>
              {c.key === 'category' ? (
                <select className="field" value={row.category} onChange={(e) => set('category', e.target.value)}>
                  {[...new Set([...Object.keys(REFERRAL_RULES), row.category ?? 'Everything Else'])].map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              ) : (
                <input
                  className="field"
                  inputMode={c.kind === 'text' ? 'text' : 'decimal'}
                  required={c.required}
                  value={row[c.header] ?? ''}
                  onChange={(e) => set(c.header, e.target.value)}
                />
              )}
            </label>
          ),
        )}
      </div>
      <div className="flex gap-2">
        <button className="btn btn-primary" type="submit">Save SKU</button>
        <button className="btn" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
