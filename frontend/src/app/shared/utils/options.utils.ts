import {
  CATEGORY_COLORS,
  CATEGORY_HINTS,
  CATEGORY_LABELS,
  PRIORITY_COLORS,
  PRIORITY_LABELS,
  PRIORITY_MARKS,
  TYPE_COLORS,
  TYPE_ICONS,
} from '../constants/projects.constants';
import type {
  BoardColumnView,
  ColumnCategory,
  IssuePriority,
  IssueType,
  PersonRef,
} from '../interfaces/project.interface';
import type { SelectOption } from '@mr/ui';

/** The items of the drop-down lists of the module (app-select). */

/** The kinds of the cards; `labels` — in the words of the company (VocabularyService). */
export const typeOptions = (
  types: readonly IssueType[],
  labels: Record<IssueType, string>,
): SelectOption<IssueType>[] =>
  types.map((t) => ({
    value: t,
    label: labels[t],
    square: { color: TYPE_COLORS[t], path: TYPE_ICONS[t] },
  }));

export const priorityOptions = (list: readonly IssuePriority[]): SelectOption<IssuePriority>[] =>
  list.map((p) => ({
    value: p,
    label: PRIORITY_LABELS[p],
    mark: PRIORITY_MARKS[p],
    markColor: PRIORITY_COLORS[p],
  }));

/** The people of the legal entity; `none` — the first item that clears the field («Не призначено»). */
export function personOptions(
  people: readonly (PersonRef & { email?: string })[],
  none?: string,
): SelectOption[] {
  const items: SelectOption[] = people.map((p) => ({
    value: p.id,
    label: p.fullName,
    person: p.fullName,
    hint: p.email || undefined,
  }));
  return none ? [{ value: '', label: none, empty: true }, ...items] : items;
}

export const categoryOptions = (list: readonly ColumnCategory[]): SelectOption<ColumnCategory>[] =>
  list.map((c) => ({
    value: c,
    label: CATEGORY_LABELS[c],
    hint: CATEGORY_HINTS[c],
    dot: CATEGORY_COLORS[c],
  }));

/** The columns of the board as statuses: the dot in the colour of what the column means. */
export const statusOptions = (columns: readonly BoardColumnView[]): SelectOption[] =>
  columns.map((c) => ({ value: c.id, label: c.name, dot: CATEGORY_COLORS[c.category] }));

/** The epics of the project; `none` — «Без епіку». */
export function epicOptions(
  epics: readonly { key: string; title: string }[],
  none = 'Без епіку',
): SelectOption[] {
  return [
    { value: '', label: none },
    ...epics.map((e) => ({
      value: e.key,
      label: `${e.key} ${e.title}`,
      square: { color: TYPE_COLORS.epic, path: TYPE_ICONS.epic },
    })),
  ];
}
