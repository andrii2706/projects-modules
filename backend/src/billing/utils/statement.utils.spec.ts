import { amountOf, csvCells, dayOf, parseStatement } from './statement.utils.js';

const win1251 = (text: string) => {
  // the exchange files of the banks are usually in Windows-1251
  const map: Record<string, number> = {};
  const decoder = new TextDecoder('windows-1251');
  for (let b = 0xc0; b <= 0xff; b++) map[decoder.decode(Uint8Array.of(b))] = b;
  for (const [ch, b] of [
    ['І', 0xb2],
    ['і', 0xb3],
    ['Є', 0xaa],
    ['є', 0xba],
    ['Ї', 0xaf],
    ['ї', 0xbf],
    ['№', 0xb9],
    ['«', 0xab],
    ['»', 0xbb],
  ] as const)
    map[ch] = b;
  return Buffer.from([...text].map((c) => map[c] ?? c.charCodeAt(0)));
};

describe('виписка банку', () => {
  it('1CClientBankExchange у Windows-1251: платежі, довге призначення в кількох рядках', () => {
    const file = win1251(
      [
        '1CClientBankExchange',
        'ВерсияФормата=1.02',
        'Кодировка=Windows',
        'РасчСчет=UA213223130000026007233566001',
        'СекцияДокумент=Платежное поручение',
        'Номер=512',
        'Дата=26.11.2026',
        'Сумма=1190.00',
        'ПлательщикСчет=UA903052990000026006001234567',
        'Плательщик=ТОВ «Вигадана Ромашка»',
        'ПлательщикИНН=40000003',
        'ПолучательСчет=UA213223130000026007233566001',
        'НазначениеПлатежа1=Оплата за рахунком № ОП-2026-00012',
        'НазначениеПлатежа2=від 26.11.2026, без ПДВ',
        'КонецДокумента',
        'СекцияДокумент=Платежное поручение',
        'Номер=513',
        'Дата=27.11.2026',
        'Сумма=0',
        'КонецДокумента',
        'КонецФайла',
      ].join('\r\n'),
    );
    const { format, rows } = parseStatement(file);
    expect(format).toBe('1c');
    expect(rows).toEqual([
      {
        bookedOn: '2026-11-26',
        amount: 1190,
        payerName: 'ТОВ «Вигадана Ромашка»',
        payerCode: '40000003',
        payerIban: 'UA903052990000026006001234567',
        recipientIban: 'UA213223130000026007233566001',
        recipientCode: '',
        purpose: 'Оплата за рахунком № ОП-2026-00012 від 26.11.2026, без ПДВ',
        docNumber: '512',
      },
    ]);
  });

  it('CSV: заголовок не в першому рядку, «Кредит» — надходження, «Дебет» пропускається', () => {
    const csv = [
      'Виписка по рахунку UA21 3223 1300 0002 6007 2335 6600 1',
      'Дата операції;Номер документа;Контрагент;ЄДРПОУ контрагента;Рахунок контрагента;Дебет;Кредит;Призначення платежу',
      '26.11.2026 10:15;77;"ТОВ ""Вигадана Ромашка""";40000003;UA90 3052 9900 0002 6006 0012 3456 7;;"1 853,00";"Оплата ОП-2026-00013; без ПДВ"',
      '26.11.2026;78;Банк;;;15,00;;Комісія банку',
    ].join('\n');
    const { format, rows } = parseStatement(Buffer.from(csv, 'utf8'));
    expect(format).toBe('csv');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      bookedOn: '2026-11-26',
      amount: 1853,
      payerName: 'ТОВ "Вигадана Ромашка"',
      payerCode: '40000003',
      payerIban: 'UA903052990000026006001234567',
      purpose: 'Оплата ОП-2026-00013; без ПДВ',
      docNumber: '77',
    });
  });

  it('CSV без потрібних колонок — зрозуміла помилка', () => {
    expect(() => parseStatement(Buffer.from('a,b\n1,2'))).toThrow(/Дата.*Сума/);
  });

  it('суми, дати, лапки', () => {
    expect(amountOf('1 190,50')).toBe(1190.5);
    expect(amountOf('1.190,50')).toBe(1190.5);
    expect(amountOf('1,190.50')).toBe(1190.5);
    expect(amountOf('-15,00')).toBe(-15);
    expect(dayOf('2026-11-26T10:00')).toBe('2026-11-26');
    expect(dayOf('5.1.2027')).toBe('2027-01-05');
    expect(csvCells('a;"b;c";"d""e"\n', ';')).toEqual([['a', 'b;c', 'd"e']]);
  });
});
