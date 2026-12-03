import {
  dateTimeText,
  deadlineState,
  durationInput,
  formatDuration,
  joinDateTime,
  nowSlot,
  parseDuration,
  splitDateTime,
  timeBar,
  todayIso,
} from './time.utils';

describe('time.utils — час як у Jira', () => {
  it('«2г 30хв», «1д», «1т 2д», «90хв», «1.5», «2h 15m»; сміття — null', () => {
    expect(parseDuration('2г 30хв')).toBe(150);
    expect(parseDuration('1д')).toBe(480);
    expect(parseDuration('1т 2д')).toBe(3360);
    expect(parseDuration('90хв')).toBe(90);
    expect(parseDuration('1,5')).toBe(90);
    expect(parseDuration('2h 15m')).toBe(135);
    expect(parseDuration('4 год')).toBe(240);
    expect(parseDuration('')).toBeNull();
    expect(parseDuration('два')).toBeNull();
    expect(parseDuration('2г x')).toBeNull();
  });

  it('показ і поле вводу', () => {
    expect(formatDuration(150)).toBe('2 год 30 хв');
    expect(formatDuration(60)).toBe('1 год');
    expect(formatDuration(30)).toBe('30 хв');
    expect(formatDuration(null)).toBe('—');
    expect(durationInput(150)).toBe('2г 30хв');
    expect(durationInput(0)).toBe('');
  });

  it('смужка: витрачено / лишилось; понад оцінку — червоний відрізок', () => {
    expect(timeBar(450, 150, 600)).toEqual({ spent: 75, over: 0, left: 25 });
    expect(timeBar(300, 0, 240)).toEqual({ spent: 80, over: 20, left: 0 });
    expect(timeBar(0, null, null)).toEqual({ spent: 0, left: 0, over: 0 });
    expect(timeBar(60, null, 120)).toEqual({ spent: 50, over: 0, left: 50 });
  });

  it('дедлайн: сіре, жовте, червоне', () => {
    expect(deadlineState('2026-12-19', '2026-11-24')).toEqual({ text: 'через 25 дн.', tone: 'ok' });
    expect(deadlineState('2026-11-28', '2026-11-24').tone).toBe('soon');
    expect(deadlineState('2026-11-25', '2026-11-24').text).toBe('завтра');
    expect(deadlineState('2026-11-24', '2026-11-24').text).toBe('сьогодні');
    expect(deadlineState('2026-11-20', '2026-11-24')).toEqual({
      text: 'прострочено 4 дн.',
      tone: 'late',
    });
    expect(deadlineState(null, '2026-11-24').tone).toBe('none');
  });

  it('дата з годиною', () => {
    expect(dateTimeText('2026-12-19', '18:00')).toBe('19.12.2026, 18:00');
    expect(dateTimeText(null)).toBe('');
    expect(joinDateTime('2026-12-19', '18:00')).toBe('2026-12-19T18:00');
    expect(joinDateTime('2026-12-19', null)).toBe('2026-12-19');
    expect(splitDateTime('2026-12-19T18:00')).toEqual({ date: '2026-12-19', time: '18:00' });
    expect(splitDateTime('')).toEqual({ date: null, time: null });
    expect(splitDateTime('19.12')).toBe('invalid');
    expect(todayIso(new Date(2026, 10, 24, 9))).toBe('2026-11-24');
    expect(nowSlot(new Date(2026, 10, 24, 9, 41))).toBe('09:30');
  });
});
