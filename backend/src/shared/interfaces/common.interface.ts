/** The part of a PostgreSQL error the API reads (the SQLSTATE code). */
export interface PgDriverError {
  code?: string;
}

/** A message under a form field. */
export interface FieldError {
  field: string;
  message: string;
}
