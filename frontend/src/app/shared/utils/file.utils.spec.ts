import { fileNameOf, saveBlob } from './file.utils';

describe('file.utils', () => {
  it('ім’я файлу з Content-Disposition', () => {
    expect(fileNameOf(`attachment; filename*=UTF-8''%D0%97%D0%B2%D1%96%D1%82.pdf`, 'x.pdf')).toBe(
      'Звіт.pdf',
    );
    expect(fileNameOf('attachment; filename="a.xlsx"', 'x')).toBe('a.xlsx');
    expect(fileNameOf(`attachment; filename*=UTF-8''%E0%A4%A`, 'x.pdf')).toBe('x.pdf');
    expect(fileNameOf(null, 'x.pdf')).toBe('x.pdf');
  });

  it('збереження — посилання з ім’ям, URL звільняється', () => {
    vi.useFakeTimers();
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:x'), revokeObjectURL: vi.fn() });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    saveBlob(new Blob(['x']), 'a.pdf');
    expect(click).toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    click.mockRestore();
    vi.useRealTimers();
  });
});
