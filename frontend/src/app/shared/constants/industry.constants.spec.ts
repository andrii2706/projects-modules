import { eventText } from '../utils/projects.utils';
import { INDUSTRIES, VOCABULARY, vocabularyOf } from './industry.constants';

describe('the words of an industry', () => {
  it('every industry names every kind of card and project, and has templates', () => {
    for (const id of INDUSTRIES) {
      const w = VOCABULARY[id];
      expect(Object.keys(w.types).sort()).toEqual(['bug', 'epic', 'story', 'subtask', 'task']);
      expect(Object.keys(w.typesPlural).sort()).toEqual(Object.keys(w.types).sort());
      expect(w.templates.length).toBeGreaterThan(1);
      expect(w.examples.length).toBeGreaterThan(1);
      // a new project only of a kind the industry offers
      for (const t of w.templates) expect(w.newProjectTypes).toContain(t.type);
    }
  });

  it('only IT speaks Scrum: no epics, sprints, story points or WIP elsewhere', () => {
    const it = /епік|історі|спринт|беклог|scrum|kanban|wip|story|поінт/i;
    for (const id of INDUSTRIES.filter((i) => i !== 'it')) {
      const w = VOCABULARY[id];
      // what a person reads (not the ids and the keys of the data)
      const text = [
        w.title,
        w.description,
        w.projectIs,
        ...w.examples,
        ...Object.values(w.types),
        ...Object.values(w.typesPlural),
        w.parent,
        w.noParent,
        w.parentChildren,
        w.parentNewChild,
        ...w.newProjectTypes.map((t) => w.projectTypes[t]),
        w.limit,
        ...w.templates.flatMap((t) => [t.name, t.description]),
      ].join(' | ');
      expect(text).not.toMatch(it);
      expect(w.points).toBe(false);
    }
    expect(VOCABULARY.it.points).toBe(true);
  });

  it('not chosen or unknown — the neutral words; the history speaks them too', () => {
    expect(vocabularyOf(null)).toBe(VOCABULARY.general);
    expect(vocabularyOf('space')).toBe(VOCABULARY.general);
    expect(eventText({ kind: 'field', field: 'type', to: 'bug' }, VOCABULARY.audit)).toBe(
      'змінив тип на «Зауваження»',
    );
    expect(eventText({ kind: 'field', field: 'type', to: 'bug' })).toBe('змінив тип на «Помилка»');
  });
});
