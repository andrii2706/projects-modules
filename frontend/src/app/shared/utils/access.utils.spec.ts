import { canManageAccess, refusalText, roleLabel, untilText } from './access.utils';

describe('access.utils — доступ до модуля', () => {
  it('доступом керують директор, адміністратор юрособи й головний адміністратор, але не сервісний доступ', () => {
    expect(canManageAccess({ role: 'DIRECTOR' })).toBe(true);
    expect(canManageAccess({ role: 'ENTITY_ADMIN' })).toBe(true);
    expect(canManageAccess({ role: 'HR' })).toBe(false);
    expect(canManageAccess({ role: 'ADMIN' })).toBe(true);
    expect(canManageAccess({ role: 'ADMIN', support: { reason: 'Звернення №1', until: 1 } })).toBe(
      false,
    );
    expect(canManageAccess(null)).toBe(false);
    expect(
      canManageAccess({ role: 'ENTITY_ADMIN', support: { reason: 'Звернення №1', until: 1 } }),
    ).toBe(false);
  });

  it('причина відмови у вході — зрозумілим текстом; невідома — як застарілий квиток', () => {
    expect(refusalText(undefined)).toBeNull();
    expect(refusalText('no-access')).toContain('запросити');
    expect(refusalText('support')).toContain('сервісний доступ');
    expect(refusalText('???')).toBe(refusalText('sso'));
  });

  it('ролі й час — українською, за Києвом', () => {
    expect(roleLabel('HR')).toBe('Працівник');
    expect(roleLabel('X')).toBe('X');
    expect(untilText(Date.UTC(2026, 10, 26, 12, 5) / 1000)).toBe('14:05');
  });
});
