import type { Resource } from '@angular/core';

/**
 * The value of a resource, or undefined while it loads or after it failed: `value()` of a failed resource throws,
 * so a computed that reads it would break the page instead of letting it show the error.
 */
export const loaded = <T>(res: Resource<T>): T | undefined =>
  res.hasValue() ? res.value() : undefined;
