import { TestBed } from '@angular/core/testing';
import {
  provideRouter,
  Router,
  type ActivatedRouteSnapshot,
  type RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { SessionService } from '../services/session.service';
import { termsGuard } from './terms.guard';

describe('termsGuard — спершу оферта', () => {
  async function run(termsAccepted: boolean | undefined, url: string) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: SessionService,
          useValue: { load: async () => ({ id: 'u1', role: 'HR', termsAccepted }) },
        },
      ],
    });
    const result = await TestBed.runInInjectionContext(() =>
      termsGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot),
    );
    return result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : result;
  }

  it('оферту ще не підписано — будь-яка сторінка веде на «Оферту»', async () => {
    expect(await run(false, '/p/ДО')).toBe('/terms');
    expect(await run(false, '/billing')).toBe('/terms');
  });

  it('сама сторінка оферти відкривається; підписано чи не потрібно — усе відкрито', async () => {
    expect(await run(false, '/terms')).toBe(true);
    expect(await run(true, '/p/ДО')).toBe(true);
    expect(await run(undefined, '/')).toBe(true);
  });
});
