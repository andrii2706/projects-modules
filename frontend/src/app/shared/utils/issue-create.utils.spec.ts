import { describe, expect, it } from 'vitest';
import { addLabel, labelSuggestions } from './issue-create.utils';

describe('addLabel', () => {
  it('adds a trimmed label in lower case', () => {
    expect(addLabel(['реєстр'], '  Маршрути, ', 30, 10)).toEqual(['реєстр', 'маршрути']);
  });

  it('refuses an empty, a repeated, a too long label and a full list', () => {
    expect(addLabel([], '  ', 30, 10)).toBeNull();
    expect(addLabel(['реєстр'], 'Реєстр', 30, 10)).toBeNull();
    expect(addLabel([], 'x'.repeat(31), 30, 10)).toBeNull();
    expect(addLabel(['a', 'b'], 'c', 30, 2)).toBeNull();
  });
});

describe('labelSuggestions', () => {
  const known = ['реєстр', 'маршрути', 'шаблони', 'ре-дизайн'];

  it('offers the labels not chosen yet', () => {
    expect(labelSuggestions(known, ['маршрути'], '', 6)).toEqual([
      'реєстр',
      'шаблони',
      'ре-дизайн',
    ]);
  });

  it('puts the labels that start with the text first', () => {
    expect(labelSuggestions(['пере-реєстр', ...known], [], 'ре', 6)).toEqual([
      'реєстр',
      'ре-дизайн',
      'пере-реєстр',
    ]);
  });

  it('keeps to the limit', () => {
    expect(labelSuggestions(known, [], '', 2)).toHaveLength(2);
  });
});
