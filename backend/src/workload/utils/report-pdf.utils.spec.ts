import { personReportPdf } from './report-pdf.utils.js';

describe('PDF «дашборд працівника»', () => {
  it('сторінка на людину, кирилиця, без помилок', async () => {
    const page = {
      fullName: 'Вигаданий Петро',
      projects: ['Документообіг'],
      closed: 3,
      closedPoints: 8,
      inProgress: 2,
      inProgressPoints: 5,
      overdue: 1,
      overdueKeys: ['ДО-37'],
      logged: 600,
      norm: 2400,
      accuracy: 96,
      weeks: [
        { label: '2.11', minutes: 2200, norm: 2400 },
        { label: '9.11', minutes: 2600, norm: 2400 },
      ],
      issues: [
        {
          key: 'ДО-46',
          title: 'Паралельні кроки',
          project: 'Документообіг',
          status: 'У роботі',
          storyPoints: 5,
          estimate: 600,
          spent: 450,
          due: '28.11.2026, 18:00',
          overdue: false,
        },
        {
          key: 'ДО-37',
          title: 'Тестова помилка',
          project: 'Документообіг',
          status: 'У роботі',
          storyPoints: null,
          estimate: null,
          spent: 0,
          due: '20.11.2026',
          overdue: true,
        },
      ],
      byProject: [{ name: 'Документообіг', color: '#8a4b1c', minutes: 600 }],
    };
    const pdf = await personReportPdf([page, { ...page, fullName: 'Тестова Олена', issues: [], byProject: [] }], {
      company: 'Вигадана компанія',
      period: '2.11 – 29.11.2026',
      generatedAt: '24.11.2026, 23:10',
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.toString('latin1')).toMatch(/\/Count 2/);
    expect(pdf.length).toBeGreaterThan(5000);
    const empty = await personReportPdf([], { company: 'X', period: 'p', generatedAt: 'g' });
    expect(empty.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
