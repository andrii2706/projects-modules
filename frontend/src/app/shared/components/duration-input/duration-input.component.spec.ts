import { TestBed } from '@angular/core/testing';
import { DurationInputComponent } from './duration-input.component';

describe('DurationInputComponent', () => {
  async function setup(value: number | null) {
    const fixture = TestBed.createComponent(DurationInputComponent);
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('inputId', 'est');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const input = el.querySelector('input')!;
    const emitted: (number | null)[] = [];
    // the parent keeps the value it is given, as the forms do
    fixture.componentInstance.valueChange.subscribe((v) => {
      emitted.push(v);
      fixture.componentRef.setInput('value', v);
    });
    const type = async (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      input.dispatchEvent(new Event('blur'));
      await fixture.whenStable();
    };
    return { fixture, el, input, emitted, type };
  }

  it('показує хвилини як «2г 30хв» і віддає хвилини', async () => {
    const { input, emitted, type, fixture } = await setup(150);
    expect(input.value).toBe('2г 30хв');
    await type('1д');
    await type('');
    expect(emitted).toEqual([480, null]);
    expect(fixture.componentInstance.current()).toBeNull();
  });

  it('з поля пішли — години призначаються і текст стає звичним: «2» → «2г», «90хв» → «1г 30хв»', async () => {
    const { input, emitted, type } = await setup(null);
    await type('2');
    expect(input.value).toBe('2г');
    await type('90хв');
    expect(input.value).toBe('1г 30хв');
    await type('1,5');
    expect(input.value).toBe('1г 30хв');
    // the same minutes once more — nothing goes out, the text is still put in order
    expect(emitted).toEqual([120, 90]);
    await type(' 2 г ');
    expect(input.value).toBe('2г');
    expect(emitted).toEqual([120, 90, 120]);
  });

  it('Enter — те саме, що піти з поля', async () => {
    const { input, emitted, fixture } = await setup(null);
    input.value = '3';
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    await fixture.whenStable();
    expect(input.value).toBe('3г');
    expect(emitted).toEqual([180]);
  });

  it('незрозумілий текст — помилка під полем', async () => {
    const { el, emitted, type, fixture, input } = await setup(null);
    await type('багато');
    expect(emitted).toEqual([]);
    expect(el.querySelector('[role=alert]')!.textContent).toContain('Не розібрав час');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(fixture.componentInstance.current()).toBe('invalid');
  });
});
