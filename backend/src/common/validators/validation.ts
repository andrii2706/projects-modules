import { BadRequestException } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import type { FieldError } from '../../shared/interfaces/common.interface.js';
import { hasCyrillic } from '../utils/text.utils.js';

/** class-validator errors as `{ field: 'education.0.year', message }` — the form shows each under its field. */
export function flattenValidationErrors(errors: ValidationError[], parent = ''): FieldError[] {
  return errors.flatMap((e) => {
    const field = parent ? `${parent}.${e.property}` : e.property;
    const own = Object.values(e.constraints ?? {}).map((m) => ({
      field,
      // every rule here has a Ukrainian message; a default English one (an unknown field) becomes readable too
      message: hasCyrillic(m) ? m : e.constraints?.['whitelistValidation'] ? 'Невідоме поле' : 'Некоректне значення',
    }));
    return [...own, ...flattenValidationErrors(e.children ?? [], field)];
  });
}

export function validationExceptionFactory(errors: ValidationError[]) {
  const list = flattenValidationErrors(errors);
  return new BadRequestException({
    statusCode: 400,
    message: [...new Set(list.map((e) => e.message))],
    errors: list,
  });
}
