export const money = (n: number | null) =>
  n === null ? 'n/a' : (n || 0).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
export const pct = (n: number | null) => (n === null ? 'n/a' : `${(n || 0).toFixed(1)}%`);
