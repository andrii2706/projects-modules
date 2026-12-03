import { daysBetween, formatMinutes, loadByDay, mondayOf, progressOf, remainingOf } from './time.utils.js';

describe('time.utils — оцінки й завантаження', () => {
  it('години по-людськи', () => {
    expect(formatMinutes(150)).toBe('2 год 30 хв');
    expect(formatMinutes(480)).toBe('8 год');
    expect(formatMinutes(45)).toBe('45 хв');
    expect(formatMinutes(null)).toBe('');
  });

  it('залишок: вручну або оцінка мінус витрачено, не нижче 0', () => {
    expect(remainingOf(600, 450, null)).toBe(150);
    expect(remainingOf(600, 700, null)).toBe(0);
    expect(remainingOf(600, 100, 60)).toBe(60);
    expect(remainingOf(null, 100, null)).toBeNull();
  });

  it('прогрес: за годинами; готово — 100', () => {
    expect(progressOf(450, 150, false)).toBe(75);
    expect(progressOf(0, null, true)).toBe(100);
    expect(progressOf(0, null, false)).toBe(0);
    expect(progressOf(0, 0, false)).toBe(0);
  });

  it('завантаження: рівно по робочих днях; прострочене — сьогодні; лише вихідні — останній день', () => {
    const load = loadByDay(
      [
        { remaining: 600, start: '2026-11-23', due: '2026-11-27' }, // Mon–Fri: 120 a day
        { remaining: 60, start: '2026-11-01', due: '2026-11-20' }, // overdue
        { remaining: 30, start: '2026-11-28', due: '2026-11-29' }, // a weekend
        { remaining: 99, start: '2026-11-24', due: null }, // no due date — not planned
      ],
      '2026-11-24',
    );
    expect(load.get('2026-11-23')).toBeUndefined();
    expect(load.get('2026-11-24')).toBe(150 + 60);
    expect(load.get('2026-11-27')).toBe(150);
    expect(load.get('2026-11-29')).toBe(30);
    expect(daysBetween('2026-11-30', '2026-12-02')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02']);
    expect(mondayOf('2026-11-29')).toBe('2026-11-23');
  });
});
