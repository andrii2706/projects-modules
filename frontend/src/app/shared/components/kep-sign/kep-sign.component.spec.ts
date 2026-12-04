import { TestBed } from '@angular/core/testing';
import { UiToastService } from '@mr/ui';
import { captureSaves } from '../../../testing/files.testing';
import { IitSignWidgetService } from '../../services/iit-sign-widget.service';
import { KepSignComponent } from './kep-sign.component';

/** A document of a test (not a real offer): «test» in base64. */
const DOC = { fileName: 'заява.txt', content: btoa('test') };

type State = {
  mode: () => string;
  stage: () => string;
  setMode: (m: 'widget' | 'upload') => void;
  download: () => void;
  readKey: () => Promise<void>;
  signHere: () => Promise<void>;
  upload: (e: Event) => Promise<void>;
};

async function setup(enabled = true) {
  const widget = {
    close: vi.fn(),
    readKey: vi.fn(async () => undefined),
    signDetached: vi.fn(async () => 'MIIB'),
  };
  const toast = { error: vi.fn(), success: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: IitSignWidgetService, useValue: widget },
      { provide: UiToastService, useValue: toast },
    ],
  });
  const fixture = TestBed.createComponent(KepSignComponent);
  fixture.componentRef.setInput('document', DOC);
  fixture.componentRef.setInput('widgetConfig', {
    enabled,
    scriptUrl: 'https://widget.example.com/eusign.js',
    frameUrl: 'https://widget.example.com/',
  });
  await fixture.whenStable();
  const signed = vi.fn();
  fixture.componentInstance.signed.subscribe(signed);
  const s = fixture.componentInstance as unknown as State;
  return { fixture, s, widget, toast, signed, el: fixture.nativeElement as HTMLElement };
}

describe('KepSignComponent — підпис КЕП', () => {
  afterEach(() => vi.restoreAllMocks());

  it('віджет: ключ → підпис; помилки — повідомлення', async () => {
    const { s, widget, signed, toast, fixture } = await setup();
    expect(s.mode()).toBe('widget');
    await s.readKey();
    expect(s.stage()).toBe('ready');
    await fixture.whenStable();
    await s.signHere();
    expect(widget.signDetached).toHaveBeenCalledWith(expect.any(Uint8Array));
    expect(signed).toHaveBeenCalledWith('MIIB');
    widget.signDetached.mockRejectedValueOnce(new Error('Ключ не придатний'));
    await s.signHere();
    expect(toast.error).toHaveBeenCalledWith('Ключ не придатний');
    widget.signDetached.mockRejectedValueOnce('?');
    await s.signHere();
    expect(toast.error).toHaveBeenCalledWith('Не вдалося підписати');
    widget.readKey.mockRejectedValueOnce('?');
    await s.readKey();
    expect(toast.error).toHaveBeenCalledWith('Не вдалося зчитати ключ');
    expect(s.stage()).toBe('idle');
  });

  it('інша програма: завантажити документ і додати .p7s', async () => {
    const { s, signed, toast, widget, fixture, el } = await setup(false);
    expect(s.mode()).toBe('upload');
    expect(el.textContent).toContain('Додати файл .p7s');
    s.setMode('widget');
    s.setMode('upload');
    expect(widget.close).toHaveBeenCalled();
    await fixture.whenStable();
    const saved = captureSaves();
    s.download();
    expect(saved).toEqual(['заява.txt']);
    await s.upload({ target: { files: [], value: '' } } as unknown as Event);
    await s.upload({
      target: { files: [new File(['x'.repeat(800 * 1024)], 'a.p7s')], value: '' },
    } as unknown as Event);
    expect(toast.error).toHaveBeenCalledTimes(1);
    await s.upload({
      target: { files: [new File(['sig'], 'a.p7s')], value: '' },
    } as unknown as Event);
    expect(signed).toHaveBeenCalledWith(btoa('sig'));
    fixture.destroy();
  });
});
