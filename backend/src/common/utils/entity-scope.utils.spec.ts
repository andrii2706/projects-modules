import { ConflictException, ForbiddenException } from '@nestjs/common';
import { companyOfHeader, entityScope, isMainAdmin, requireEntity } from './entity-scope.utils.js';

describe('entity scope', () => {
  const grant = { reason: 'Перевірка', until: 0 } as never;

  it('the main administrator: every company, or the one the request names', () => {
    expect(entityScope({ role: 'ADMIN', legalEntityId: null })).toBeNull();
    expect(entityScope({ role: 'ADMIN', legalEntityId: 'c1' })).toBe('c1');
    expect(isMainAdmin({ role: 'ADMIN', support: grant })).toBe(false);
  });

  it('the people of a company: their own; none — refused', () => {
    expect(entityScope({ role: 'HR', legalEntityId: 'c2' })).toBe('c2');
    expect(() => entityScope({ role: 'HR', legalEntityId: null })).toThrow(ForbiddenException);
    expect(entityScope({ role: 'ADMIN', support: grant, legalEntityId: 'c3' })).toBe('c3');
  });

  it('a page of one company asks the main administrator to choose it', () => {
    expect(() => requireEntity({ role: 'ADMIN', legalEntityId: null })).toThrow(ConflictException);
    expect(requireEntity({ role: 'ADMIN', legalEntityId: 'c1' })).toBe('c1');
  });

  it('the header names a company only by a uuid', () => {
    expect(companyOfHeader(' 0F9A1C2E-1111-4111-8111-111111111111 ')).toBe('0f9a1c2e-1111-4111-8111-111111111111');
    expect(companyOfHeader(['0f9a1c2e-1111-4111-8111-111111111111'])).toBe('0f9a1c2e-1111-4111-8111-111111111111');
    expect(companyOfHeader("1' OR '1'='1")).toBeNull();
    expect(companyOfHeader(undefined)).toBeNull();
  });
});
