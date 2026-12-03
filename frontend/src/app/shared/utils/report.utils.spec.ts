import { reportPeriod } from './report.utils';

describe('reportPeriod', () => {
  it('цей місяць, минулий, квартал', () => {
    const now = new Date(2026, 10, 24);
    expect(reportPeriod('month', now)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(reportPeriod('last', now)).toEqual({ from: '2026-10-01', to: '2026-10-31' });
    expect(reportPeriod('quarter', now)).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(reportPeriod('last', new Date(2026, 0, 5))).toEqual({
      from: '2025-12-01',
      to: '2025-12-31',
    });
  });
});
