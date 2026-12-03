import { suggestKey } from '../../projects/utils/project.utils.js';
import { historyValue, normalizeLabels, parseIssueRef } from './issue.utils.js';
import { needsRenumber, RANK_STEP, rankAt, rankBetween } from './rank.utils.js';

describe('issue utils', () => {
  it('the key of an issue', () => {
    expect(parseIssueRef('пв-214')).toEqual({ key: 'ПВ', number: 214 });
    expect(parseIssueRef('CRM2-7')).toEqual({ key: 'CRM2', number: 7 });
    expect(parseIssueRef('2A-1')).toBeNull();
    expect(parseIssueRef('ПВ-')).toBeNull();
    expect(parseIssueRef('ПВ-1; DROP')).toBeNull();
  });

  it('labels and history values', () => {
    expect(normalizeLabels([' Клієнт ', 'клієнт', '', 'дуже  терміново'])).toEqual(['клієнт', 'дуже терміново']);
    expect(historyValue(['a', 'b'])).toBe('a, b');
    expect(historyValue('')).toBeNull();
    expect(historyValue('x'.repeat(400))).toHaveLength(298);
  });

  it('the key a new project is offered', () => {
    expect(suggestKey('Портал вступника 3.0')).toBe('ПВ');
    expect(suggestKey('Онбординг')).toBe('ОНБ');
    expect(suggestKey('CRM ↔ 1С інтеграція')).toBe('CІ');
  });

  it('ranks: between neighbours, at the edges, renumbering when too close', () => {
    expect(rankBetween(null, null)).toBe(RANK_STEP);
    expect(rankBetween(null, 1024)).toBe(0);
    expect(rankBetween(1024, null)).toBe(2048);
    expect(rankBetween(1024, 2048)).toBe(1536);
    expect(rankAt([1024, 2048, 3072], 0)).toBe(0);
    expect(rankAt([1024, 2048, 3072], 2)).toBe(2560);
    expect(rankAt([1024, 2048, 3072], 99)).toBe(4096);
    expect(needsRenumber([1, 1 + 1e-7], 1)).toBe(true);
    expect(needsRenumber([1, 2], 1)).toBe(false);
  });
});
