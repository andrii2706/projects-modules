import { describe, expect, it } from 'vitest';
import {
  groupedSecret,
  isCodeLike,
  normalizeCode,
  qrPath,
  recoveryCodesText,
} from './two-factor.utils';

describe('two-factor utils', () => {
  it('normalizes what a person types', () => {
    expect(normalizeCode(' 123 456 ')).toBe('123456');
    expect(normalizeCode('k7qm9xda')).toBe('K7QM-9XDA');
    expect(normalizeCode('k7qm-9xda')).toBe('K7QM-9XDA');
  });

  it('tells a code from the app or a recovery code', () => {
    expect(isCodeLike('123456')).toBe(true);
    expect(isCodeLike('K7QM-9XDA')).toBe(true);
    expect(isCodeLike('12345')).toBe(false);
    // 0, 1, I, O are not used in recovery codes
    expect(isCodeLike('K7QM-9XD0')).toBe(false);
  });

  it('groups the secret by four', () => {
    expect(groupedSecret('ABCDEFGHIJ')).toBe('ABCD EFGH IJ');
  });

  it('draws the dark cells with the quiet zone', () => {
    expect(qrPath({ size: 2, cells: '1001' })).toBe('M4 4h1v1h-1zM5 5h1v1h-1z');
  });

  it('numbers the recovery codes in the file', () => {
    const text = recoveryCodesText(
      ['AAAA-BBBB', 'CCCC-DDDD'],
      'demo@example.com',
      new Date('2026-01-01T10:00:00Z'),
    );
    expect(text).toContain('Обліковий запис: demo@example.com');
    expect(text).toContain(' 1. AAAA-BBBB');
    expect(text).toContain(' 2. CCCC-DDDD');
  });
});
