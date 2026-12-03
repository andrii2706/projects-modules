import { TestBed } from '@angular/core/testing';
import { PointsPickerComponent } from './points-picker.component';

describe('PointsPickerComponent', () => {
  it('фібоначчі, обране значення і «?»', async () => {
    const fixture = TestBed.createComponent(PointsPickerComponent);
    fixture.componentRef.setInput('value', 5);
    await fixture.whenStable();
    const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];
    expect(buttons.map((b) => b.textContent!.trim())).toEqual([
      '0',
      '1',
      '2',
      '3',
      '5',
      '8',
      '13',
      '21',
      '?',
    ]);
    expect(
      buttons.find((b) => b.getAttribute('aria-pressed') === 'true')!.textContent!.trim(),
    ).toBe('5');
    const picked: (number | null)[] = [];
    fixture.componentInstance.picked.subscribe((v) => picked.push(v));
    buttons[5]!.click();
    buttons[8]!.click();
    expect(picked).toEqual([8, null]);
  });
});
