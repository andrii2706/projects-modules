import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type { PersonReport, PersonReportMeta } from '../../shared/interfaces/report.interface.js';
import { formatMinutes } from '../../issues/utils/time.utils.js';

/** DejaVu Sans: the Cyrillic of the reports (assets/fonts, licence next to it). */
const FONTS = fileURLToPath(new URL('../../../assets/fonts/', import.meta.url));
const BRAND = '#8a4b1c';
const INK = '#1b1f17';
const MUTED = '#5d6356';
const LINE = '#e4e3dc';
const BAD = '#b42318';

const hours = (minutes: number) => `${Math.round((minutes / 60) * 10) / 10}`.replace('.', ',');

/**
 * The PDF «дашборд працівника»: a page A4 per person — the figures, the hours by weeks against the norm, the issues
 * and the time by projects. Only the facts of the work: no descriptions of issues, no comments.
 */
export function personReportPdf(reports: readonly PersonReport[], meta: PersonReportMeta): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    // a small bottom margin: the footer sits low and must not push a new page
    margins: { top: 36, left: 36, right: 36, bottom: 16 },
    info: { Title: `Дашборд працівників · ${meta.period}`, Author: meta.company, Creator: 'Керування проєктами' },
  });
  doc.registerFont('text', `${FONTS}DejaVuSans.ttf`);
  doc.registerFont('bold', `${FONTS}DejaVuSans-Bold.ttf`);
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  reports.forEach((r, i) => {
    if (i) doc.addPage();
    page(doc, r, meta, i + 1, reports.length);
  });
  if (!reports.length) {
    doc.font('text').fontSize(12).fillColor(MUTED).text('За цей період немає даних.', 36, 60);
  }
  doc.end();
  return done;
}

function page(doc: PDFKit.PDFDocument, r: PersonReport, meta: PersonReportMeta, n: number, total: number) {
  const left = 36;
  const width = doc.page.width - 72;
  let y = 36;

  // the header
  doc.roundedRect(left, y, 30, 30, 7).fill(BRAND);
  doc
    .font('text')
    .fontSize(8)
    .fillColor(MUTED)
    .text(`${meta.company} · Керування проєктами`, left + 40, y, { width: 330 });
  doc
    .font('bold')
    .fontSize(16)
    .fillColor(INK)
    .text(r.fullName, left + 40, y + 11, { width: 330 });
  doc
    .font('text')
    .fontSize(8)
    .fillColor(MUTED)
    .text(`Проєкти: ${r.projects.join(', ') || '—'}`, left + 40, y + 31, {
      width: 330,
    });
  doc.font('text').fontSize(8).fillColor(MUTED).text('Період', left, y, { width, align: 'right' });
  doc
    .font('bold')
    .fontSize(10)
    .fillColor(INK)
    .text(meta.period, left, y + 10, { width, align: 'right' });
  doc
    .font('text')
    .fontSize(7.5)
    .fillColor(MUTED)
    .text(`сформовано ${meta.generatedAt}`, left, y + 24, { width, align: 'right' });
  y += 50;
  doc
    .moveTo(left, y)
    .lineTo(left + width, y)
    .lineWidth(1.5)
    .strokeColor(BRAND)
    .stroke();
  y += 12;

  // the figures
  const kpis: [string, string, string, string][] = [
    ['Закрито задач', String(r.closed), meta.points === false ? '' : `SP: ${r.closedPoints}`, INK],
    ['У роботі', String(r.inProgress), meta.points === false ? '' : `SP: ${r.inProgressPoints}`, INK],
    ['Прострочено', String(r.overdue), r.overdueKeys.slice(0, 3).join(', ') || '—', r.overdue ? BAD : INK],
    ['Записано часу', `${hours(r.logged)} год`, `з ${hours(r.norm)} норми`, INK],
    ['Точність оцінок', r.accuracy === null ? '—' : `${r.accuracy}%`, 'витрачено / оцінка', INK],
  ];
  const gap = 8;
  const boxW = (width - gap * 4) / 5;
  kpis.forEach(([label, value, sub, color], i) => {
    const x = left + i * (boxW + gap);
    doc.roundedRect(x, y, boxW, 52, 6).lineWidth(0.8).strokeColor(LINE).stroke();
    doc
      .font('text')
      .fontSize(7.5)
      .fillColor(MUTED)
      .text(label, x + 8, y + 7, { width: boxW - 16 });
    doc
      .font('bold')
      .fontSize(15)
      .fillColor(color)
      .text(value, x + 8, y + 18, { width: boxW - 16 });
    doc
      .font('text')
      .fontSize(7)
      .fillColor(MUTED)
      .text(sub, x + 8, y + 38, { width: boxW - 16, height: 10, ellipsis: true });
  });
  y += 66;

  // the hours by weeks against the norm
  doc.font('bold').fontSize(10).fillColor(INK).text('Години по тижнях', left, y);
  y += 16;
  const chartH = 100;
  const max = Math.max(1, ...r.weeks.map((w) => Math.max(w.minutes, w.norm))) * 1.15;
  const slot = width / Math.max(1, r.weeks.length);
  const barW = Math.min(36, slot * 0.5);
  r.weeks.forEach((w, i) => {
    const h = (w.minutes / max) * chartH;
    const x = left + i * slot + (slot - barW) / 2;
    doc.rect(x, y + chartH - h, barW, h).fill(w.minutes > w.norm ? BAD : BRAND);
    doc
      .font('text')
      .fontSize(7)
      .fillColor(INK)
      .text(hours(w.minutes), x - 10, y + chartH - h - 10, { width: barW + 20, align: 'center' });
    doc
      .font('text')
      .fontSize(7)
      .fillColor(MUTED)
      .text(w.label, x - 10, y + chartH + 4, { width: barW + 20, align: 'center' });
  });
  const normY = y + chartH - ((r.weeks[0]?.norm ?? 0) / max) * chartH;
  if (r.weeks.length) {
    doc
      .moveTo(left, normY)
      .lineTo(left + width, normY)
      .dash(3, { space: 3 })
      .lineWidth(0.8)
      .strokeColor(MUTED)
      .stroke()
      .undash();
    doc
      .font('text')
      .fontSize(7)
      .fillColor(MUTED)
      .text(`норма ${hours(r.weeks[0]!.norm)}`, left, normY - 10, { width, align: 'right' });
  }
  doc
    .moveTo(left, y + chartH)
    .lineTo(left + width, y + chartH)
    .lineWidth(0.8)
    .strokeColor(LINE)
    .stroke();
  y += chartH + 22;

  // the issues
  doc.font('bold').fontSize(10).fillColor(INK).text('Задачі', left, y);
  y += 15;
  // without story points (not an IT company) the column goes, its width — to the title
  const points = meta.points !== false;
  const cols: [string, number, 'left' | 'right' | 'center'][] = [
    ['Ключ', 48, 'left'],
    ['Назва', points ? 160 : 184, 'left'],
    ['Проєкт', 92, 'left'],
    ['Статус', 64, 'left'],
    ...(points ? [['SP', 24, 'center'] as [string, number, 'center']] : []),
    ['Оцінка / факт, год', 62, 'right'],
    ['Термін', width - 450, 'left'],
  ];
  const row = (cells: string[], bold: boolean, colors: string[] = []) => {
    let x = left;
    let height = 0;
    cells.forEach((c, i) => {
      const [, w] = cols[i]!;
      doc.font(bold ? 'bold' : 'text').fontSize(7.5);
      height = Math.max(height, doc.heightOfString(c, { width: w - 6 }));
    });
    cells.forEach((c, i) => {
      const [, w, align] = cols[i]!;
      doc
        .font(bold ? 'bold' : 'text')
        .fontSize(7.5)
        .fillColor(colors[i] ?? (bold ? MUTED : INK))
        .text(c, x + 3, y + 3, { width: w - 6, align });
      x += w;
    });
    y += height + 6;
    doc
      .moveTo(left, y)
      .lineTo(left + width, y)
      .lineWidth(0.5)
      .strokeColor(LINE)
      .stroke();
  };
  row(
    cols.map((c) => c[0]),
    true,
  );
  const bottom = doc.page.height - 150;
  let shown = 0;
  for (const i of r.issues) {
    if (y > bottom) break;
    row(
      [
        i.key,
        i.title,
        i.project,
        i.status,
        ...(points ? [i.storyPoints === null ? '' : String(i.storyPoints)] : []),
        `${i.estimate === null ? '—' : hours(i.estimate)} / ${hours(i.spent)}`,
        i.due + (i.overdue ? ' · прострочено' : ''),
      ],
      false,
      ['', '', MUTED, '', ...(points ? [''] : []), '', i.overdue ? BAD : ''],
    );
    shown++;
  }
  if (shown < r.issues.length) {
    doc
      .font('text')
      .fontSize(7.5)
      .fillColor(MUTED)
      .text(`… і ще ${r.issues.length - shown}`, left, y + 3);
    y += 14;
  }
  if (!r.issues.length) {
    doc
      .font('text')
      .fontSize(8)
      .fillColor(MUTED)
      .text('Задач за період немає.', left, y + 3);
    y += 14;
  }
  y += 14;

  // the time by projects
  const totalMin = r.byProject.reduce((a, p) => a + p.minutes, 0);
  if (totalMin > 0 && y < doc.page.height - 90) {
    doc.font('bold').fontSize(10).fillColor(INK).text('Час за проєктами', left, y);
    y += 15;
    let x = left;
    for (const p of r.byProject) {
      const w = (p.minutes / totalMin) * width;
      doc.rect(x, y, w, 8).fill(p.color);
      x += w;
    }
    y += 12;
    doc
      .font('text')
      .fontSize(7.5)
      .fillColor(MUTED)
      .text(r.byProject.map((p) => `${p.name} — ${formatMinutes(p.minutes)}`).join(' · '), left, y, { width });
  }

  // the footer
  const fy = doc.page.height - 48;
  doc
    .moveTo(left, fy)
    .lineTo(left + width, fy)
    .lineWidth(0.5)
    .strokeColor(LINE)
    .stroke();
  doc
    .font('text')
    .fontSize(7)
    .fillColor(MUTED)
    .text('Конфіденційно: службова інформація. Без описів задач і коментарів.', left, fy + 6, {
      width: width - 80,
      lineBreak: false,
    })
    .text(`сторінка ${n} з ${total}`, left, fy + 6, { width, align: 'right', lineBreak: false });
}
