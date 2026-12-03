import { inflateRawSync } from 'node:zlib';
import { xlsx } from './xlsx.utils.js';

/** The files of a ZIP, read back by its central directory. */
function unzip(buf: Buffer): Map<string, string> {
  const out = new Map<string, string>();
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let p = buf.readUInt32LE(end + 16);
  for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    const dataAt = local + 30 + buf.readUInt16LE(local + 26);
    out.set(name, inflateRawSync(buf.subarray(dataAt, dataAt + size)).toString('utf8'));
    p += 46 + nameLen;
  }
  return out;
}

describe('xlsx — книга без бібліотеки', () => {
  it('аркуші, заголовок жирним, числа — числами, формули — текстом', () => {
    const book = xlsx([
      {
        name: 'Проєкти',
        rows: [
          ['Ключ', 'Години'],
          ['ДО-41', 17.5],
          ['=1+1', null],
        ],
        widths: [10, 8],
      },
      { name: 'Люди', rows: [['Людина'], ['Вигаданий <Петро> & Ко']] },
    ]);
    expect(book.subarray(0, 2).toString()).toBe('PK');
    const files = unzip(book);
    expect([...files.keys()]).toContain('xl/worksheets/sheet2.xml');
    expect(files.get('xl/workbook.xml')).toContain('name="Проєкти"');
    const sheet = files.get('xl/worksheets/sheet1.xml')!;
    expect(sheet).toContain('<c r="A1" t="inlineStr" s="1">');
    expect(sheet).toContain('<c r="B2"><v>17.5</v></c>');
    expect(sheet).toContain("'=1+1");
    expect(files.get('xl/worksheets/sheet2.xml')).toContain('Вигаданий &lt;Петро&gt; &amp; Ко');
  });
});
