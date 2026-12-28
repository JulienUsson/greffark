export type PhpValue = null | boolean | number | string | Buffer | PhpValue[] | { [key: string]: PhpValue };

export function phpSerialize(value: PhpValue): Buffer {
  const parts: Buffer[] = [];
  const write = (s: string) => parts.push(Buffer.from(s, 'utf8'));
  const bytes = (b: Buffer) => {
    write(`s:${b.length}:"`);
    parts.push(b);
    write('";');
  };
  const key = (k: string) => (/^(0|-?[1-9]\d*)$/.test(k) && Number.isSafeInteger(Number(k)) ? write(`i:${k};`) : bytes(Buffer.from(k, 'utf8')));
  const walk = (v: PhpValue) => {
    if (v === null) write('N;');
    else if (typeof v === 'boolean') write(`b:${v ? 1 : 0};`);
    else if (typeof v === 'number') write(Number.isInteger(v) ? `i:${v};` : `d:${v};`);
    else if (typeof v === 'string') bytes(Buffer.from(v, 'utf8'));
    else if (Buffer.isBuffer(v)) bytes(v);
    else {
      const entries = Array.isArray(v) ? v.map((x, i) => [String(i), x] as const) : Object.entries(v);
      write(`a:${entries.length}:{`);
      for (const [k, x] of entries) {
        key(k);
        walk(x);
      }
      write('}');
    }
  };
  walk(value);
  return Buffer.concat(parts);
}

export function phpUnserialize(data: Buffer): PhpValue {
  let pos = 0;
  const until = (ch: string) => {
    const end = data.indexOf(ch, pos);
    if (end < 0) throw new Error('Données PHP tronquées');
    const s = data.toString('latin1', pos, end);
    pos = end + 1;
    return s;
  };
  const expect = (ch: string) => {
    if (data.toString('latin1', pos, pos + 1) !== ch) throw new Error(`Données PHP invalides à l'octet ${pos}`);
    pos++;
  };
  const text = (b: Buffer): string | Buffer => {
    const s = b.toString('utf8');
    return Buffer.from(s, 'utf8').equals(b) ? s : Buffer.from(b);
  };
  const read = (): PhpValue => {
    const type = data.toString('latin1', pos, pos + 1);
    pos += 2;
    switch (type) {
      case 'N':
        pos--;
        expect(';');
        return null;
      case 'b':
        return until(';') === '1';
      case 'i':
      case 'd':
        return Number(until(';'));
      case 's': {
        const length = Number(until(':'));
        expect('"');
        const value = text(data.subarray(pos, pos + length));
        pos += length;
        expect('"');
        expect(';');
        return value;
      }
      case 'a': {
        const count = Number(until(':'));
        expect('{');
        const pairs: [string, PhpValue][] = [];
        for (let i = 0; i < count; i++) {
          const k = read();
          pairs.push([Buffer.isBuffer(k) ? k.toString('latin1') : String(k), read()]);
        }
        expect('}');
        const isList = pairs.every(([k], i) => k === String(i));
        return isList ? pairs.map(([, v]) => v) : Object.fromEntries(pairs);
      }
      default:
        throw new Error(`Type PHP non géré : ${type}`);
    }
  };
  const value = read();
  if (pos !== data.length) throw new Error('Données PHP en trop');
  return value;
}
