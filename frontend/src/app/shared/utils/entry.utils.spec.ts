import { idleExit, showsAppSwitcher } from './entry.utils';

describe('entry.utils — звідки людина зайшла в модуль', () => {
  it('перемикач застосунків — лише тому, хто прийшов із порталу', () => {
    expect(showsAppSwitcher('portal')).toBe(true);
    expect(showsAppSwitcher('login')).toBe(false);
    expect(showsAppSwitcher(null)).toBe(false);
    expect(showsAppSwitcher(undefined)).toBe(false);
  });

  it('бездіяльність: з порталу — назад на портал', () => {
    expect(idleExit('portal', 'projects', '/projects/login', '/projects/x?y=1')).toBe(
      '/?idle=projects&next=%2Fprojects%2Fx%3Fy%3D1',
    );
  });

  it('бездіяльність: через сторінку входу модуля — на неї ж, не на портал', () => {
    expect(idleExit('login', 'projects', '/projects/login', '/projects/x')).toBe(
      '/projects/login?idle=1&next=%2Fprojects%2Fx',
    );
    expect(idleExit('login', 'projects', '/projects/login', '//evil.example.com')).toBe(
      '/projects/login?idle=1',
    );
  });
});
