/** A coloured square with a mark (the type of an issue, an epic). */
export interface SelectSquare {
  color: string;
  /** The path of the white mark, viewBox 0 0 24 24. */
  path: string;
}

/** An item of a drop-down list (app-select). */
export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  /** The second line (a position, what a role gives). */
  hint?: string;
  /** The round initials of this person before the label. */
  person?: string;
  /** A coloured square with a mark before the label. */
  square?: SelectSquare;
  /** A small coloured dot (a project, a status). */
  dot?: string;
  /** A sign before the label (↑ = ↓ of a priority) and its colour. */
  mark?: string;
  markColor?: string;
  /** «Не призначено»: a dashed circle instead of the initials. */
  empty?: boolean;
}

export type SelectSize = 'sm' | 'md';
