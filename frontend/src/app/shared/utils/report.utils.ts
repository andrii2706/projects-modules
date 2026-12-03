/** The quick periods of the PDF «дашборд працівника»: this month, the last month, this quarter. */
export function reportPeriod(
  kind: 'month' | 'last' | 'quarter',
  now = new Date(),
): { from: string; to: string } {
  const p = (n: number) => String(n).padStart(2, '0');
  const iso = (d: Date) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  const y = now.getFullYear();
  const m = now.getMonth();
  if (kind === 'last') return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  if (kind === 'quarter') {
    const q = Math.floor(m / 3) * 3;
    return { from: iso(new Date(y, q, 1)), to: iso(new Date(y, q + 3, 0)) };
  }
  return { from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) };
}
