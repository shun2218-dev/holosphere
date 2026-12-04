// Renames a TrueType font: rewrites the family, full and PostScript names in its
// `name` table and rebuilds the file. Used by build-card-fonts.ts (#439).
//
// Why: IBM Plex is under the SIL Open Font License with "Plex" as a Reserved Font
// Name. A subset is a Modified Version, which may not carry that name, so the
// bundled card fonts get their own.
//
// Records kept as they are: the copyright (0, which states the reserved name), the
// version, trademark, designer, licence and the rest. Records replaced: 1, 2, 3, 4,
// 6, 16 and 17. Every other name record that could name the family (21, 22, 25)
// is dropped.

const REPLACED = new Set([1, 2, 3, 4, 6, 16, 17, 21, 22, 25]);

export interface FontNames {
  /** Typographic family, e.g. "HoloSphere Card Sans". */
  family: string;
  /** Typographic subfamily, e.g. "Light". */
  style: string;
}

interface NameRecord {
  platformID: number;
  encodingID: number;
  languageID: number;
  nameID: number;
  bytes: Buffer;
}

function utf16be(text: string): Buffer {
  const le = Buffer.from(text, 'utf16le');
  const be = Buffer.alloc(le.length);
  for (let i = 0; i < le.length; i += 2) {
    be[i] = le[i + 1];
    be[i + 1] = le[i];
  }
  return be;
}

function readNameRecords(table: Buffer): NameRecord[] {
  const count = table.readUInt16BE(2);
  const strings = table.readUInt16BE(4);
  const records: NameRecord[] = [];
  for (let i = 0; i < count; i++) {
    const at = 6 + 12 * i;
    const length = table.readUInt16BE(at + 8);
    const offset = table.readUInt16BE(at + 10);
    records.push({
      platformID: table.readUInt16BE(at),
      encodingID: table.readUInt16BE(at + 2),
      languageID: table.readUInt16BE(at + 4),
      nameID: table.readUInt16BE(at + 6),
      bytes: Buffer.from(table.subarray(strings + offset, strings + offset + length)),
    });
  }
  return records;
}

function writeNameTable(records: NameRecord[]): Buffer {
  const sorted = [...records].sort(
    (a, b) =>
      a.platformID - b.platformID ||
      a.encodingID - b.encodingID ||
      a.languageID - b.languageID ||
      a.nameID - b.nameID,
  );
  const header = Buffer.alloc(6 + 12 * sorted.length);
  header.writeUInt16BE(0, 0);
  header.writeUInt16BE(sorted.length, 2);
  header.writeUInt16BE(header.length, 4);
  let offset = 0;
  sorted.forEach((record, i) => {
    const at = 6 + 12 * i;
    header.writeUInt16BE(record.platformID, at);
    header.writeUInt16BE(record.encodingID, at + 2);
    header.writeUInt16BE(record.languageID, at + 4);
    header.writeUInt16BE(record.nameID, at + 6);
    header.writeUInt16BE(record.bytes.length, at + 8);
    header.writeUInt16BE(offset, at + 10);
    offset += record.bytes.length;
  });
  return Buffer.concat([header, ...sorted.map((record) => record.bytes)]);
}

function checksum(data: Buffer): number {
  const padded = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
  let sum = 0;
  for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
  return sum;
}

/** The font with its names replaced. Every other table is copied byte for byte. */
export function renameFont(font: Buffer, { family, style }: FontNames): Buffer {
  const numTables = font.readUInt16BE(4);
  const tables = new Map<string, Buffer>();
  for (let i = 0; i < numTables; i++) {
    const at = 12 + 16 * i;
    const tag = font.toString('latin1', at, at + 4);
    const offset = font.readUInt32BE(at + 8);
    const length = font.readUInt32BE(at + 12);
    tables.set(tag, Buffer.from(font.subarray(offset, offset + length)));
  }
  const name = tables.get('name');
  const head = tables.get('head');
  if (!name || !head) throw new Error('not a TrueType font with name and head tables');

  const postscript = `${family.replace(/\s+/g, '')}-${style.replace(/\s+/g, '')}`;
  const ribbi = style === 'Regular' || style === 'Bold';
  const fresh: [number, string][] = [
    [1, ribbi ? family : `${family} ${style}`],
    [2, ribbi ? style : 'Regular'],
    [3, `${postscript};card-subset`],
    [4, `${family} ${style}`],
    [6, postscript],
    [16, family],
    [17, style],
  ];
  const kept = readNameRecords(name).filter((record) => !REPLACED.has(record.nameID));
  const added = fresh.map(([nameID, text]) => ({
    platformID: 3,
    encodingID: 1,
    languageID: 0x409,
    nameID,
    bytes: utf16be(text),
  }));
  tables.set('name', writeNameTable([...kept, ...added]));

  // Rebuild: directory, then each table 4-byte aligned, then the head checksum.
  head.writeUInt32BE(0, 8);
  const tags = [...tables.keys()].sort();
  const directory = Buffer.alloc(12 + 16 * tags.length);
  font.copy(directory, 0, 0, 12);
  const bodies: Buffer[] = [];
  let offset = directory.length;
  tags.forEach((tag, i) => {
    const data = tables.get(tag) as Buffer;
    const at = 12 + 16 * i;
    directory.write(tag, at, 'latin1');
    directory.writeUInt32BE(checksum(data), at + 4);
    directory.writeUInt32BE(offset, at + 8);
    directory.writeUInt32BE(data.length, at + 12);
    const padded = Buffer.concat([data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
    bodies.push(padded);
    offset += padded.length;
  });
  const out = Buffer.concat([directory, ...bodies]);
  const headAt = directory.readUInt32BE(12 + 16 * tags.indexOf('head') + 8);
  out.writeUInt32BE((0xb1b0afba - checksum(out)) >>> 0, headAt + 8);
  return out;
}
