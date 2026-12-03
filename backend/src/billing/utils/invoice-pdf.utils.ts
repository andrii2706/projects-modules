import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import type { BillingInvoice } from '../entities/billing-invoice.entity.js';
import { amountInWords, money } from './amount-words.utils.js';
import { formatUa } from './billing.utils.js';

/** DejaVu Sans: the Cyrillic (assets/fonts, licence next to it). */
const FONTS = fileURLToPath(new URL('../../../assets/fonts/', import.meta.url));
const INK = '#1b1f17';
const MUTED = '#5d6356';
const LINE = '#c9c8c0';
const LEFT = 48;
const WIDTH = 499;

/**
 * «Рахунок на оплату» A4: the seller and the buyer as they were at issue time, one line of the service, the sums
 * and the sum in words, the term. Only the requisites — nothing of the work of the company.
 */
export function invoicePdf(inv: BillingInvoice, moduleName: string): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 48, left: LEFT, right: 48, bottom: 40 },
    info: { Title: `Рахунок № ${inv.number}`, Author: inv.seller.name, Creator: moduleName },
  });
  doc.registerFont('text', `${FONTS}DejaVuSans.ttf`);
  doc.registerFont('bold', `${FONTS}DejaVuSans-Bold.ttf`);
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const s = inv.seller;
  const party = (title: string, lines: string[]) => {
    doc.font('bold').fontSize(9.5).fillColor(MUTED).text(title, LEFT, doc.y, { width: WIDTH });
    doc.moveDown(0.15);
    doc.font('text').fontSize(9.5).fillColor(INK);
    for (const l of lines.filter(Boolean)) doc.text(l, LEFT, doc.y, { width: WIDTH });
    doc.moveDown(0.7);
  };

  doc
    .font('bold')
    .fontSize(15)
    .fillColor(INK)
    .text(`Рахунок на оплату № ${inv.number} від ${formatUa(inv.issuedAt)}`, LEFT, 48, { width: WIDTH });
  doc.moveDown(0.9);

  party('Постачальник', [
    s.name,
    s.code ? `ЄДРПОУ / РНОКПП ${s.code}` : '',
    s.ipn ? `ІПН ${s.ipn}` : '',
    s.address,
    s.iban ? `IBAN ${s.iban}` : '',
    s.bank ? `Банк: ${s.bank}` : '',
    [s.phone, s.email].filter(Boolean).join(', '),
    s.taxNote,
  ]);
  party('Покупець', [inv.buyer.name, inv.buyer.code ? `ЄДРПОУ ${inv.buyer.code}` : '']);

  // the table: №, the service, the quantity, the price, the sum
  const cols = [
    { title: '№', w: 24, align: 'left' as const },
    { title: 'Найменування', w: 285, align: 'left' as const },
    { title: 'Кількість', w: 60, align: 'right' as const },
    { title: 'Ціна, грн', w: 65, align: 'right' as const },
    { title: 'Сума, грн', w: 65, align: 'right' as const },
  ];
  const row = (cells: string[], font: 'text' | 'bold') => {
    const top = doc.y;
    let x = LEFT;
    let bottom = top;
    doc.font(font).fontSize(9).fillColor(INK);
    cells.forEach((text, i) => {
      const col = cols[i]!;
      const h = doc.heightOfString(text, { width: col.w - 8 });
      doc.text(text, x + 4, top + 5, { width: col.w - 8, align: col.align });
      bottom = Math.max(bottom, top + h + 10);
      x += col.w;
    });
    doc
      .moveTo(LEFT, bottom)
      .lineTo(LEFT + WIDTH, bottom)
      .lineWidth(0.6)
      .strokeColor(LINE)
      .stroke();
    doc.y = bottom;
  };
  doc
    .moveTo(LEFT, doc.y)
    .lineTo(LEFT + WIDTH, doc.y)
    .lineWidth(0.6)
    .strokeColor(LINE)
    .stroke();
  row(
    cols.map((c) => c.title),
    'bold',
  );
  row(['1', inv.description, '1 посл.', money(inv.net), money(inv.net)], 'text');
  doc.moveDown(0.6);

  const total = (label: string, value: string, bold = false) => {
    doc
      .font(bold ? 'bold' : 'text')
      .fontSize(9.5)
      .fillColor(INK)
      .text(`${label}   ${value}`, LEFT, doc.y, { width: WIDTH, align: 'right' });
  };
  total('Разом без ПДВ:', money(inv.net));
  total('ПДВ:', inv.vatAmount ? money(inv.vatAmount) : 'без ПДВ');
  total('Всього до сплати:', `${money(inv.total)} грн`, true);
  doc.moveDown(0.8);
  doc
    .font('text')
    .fontSize(9.5)
    .fillColor(INK)
    .text(
      `Всього на суму: ${amountInWords(inv.total)}${inv.vatAmount ? `, у т.ч. ПДВ ${money(inv.vatAmount)} грн` : ', без ПДВ'}.`,
      LEFT,
      doc.y,
      {
        width: WIDTH,
      },
    );
  doc.moveDown(0.4);
  doc.text(`Оплатити до ${formatUa(inv.dueDate)}. У призначенні платежу вкажіть номер рахунку.`, LEFT, doc.y, {
    width: WIDTH,
  });
  doc.moveDown(2.2);
  doc
    .font('text')
    .fontSize(9.5)
    .fillColor(MUTED)
    .text(
      `Виписав(ла): ${[s.signerPosition, s.signerName].filter(Boolean).join(' ') || '____________________'}   ____________`,
      LEFT,
      doc.y,
      { width: WIDTH },
    );
  doc.end();
  return done;
}
