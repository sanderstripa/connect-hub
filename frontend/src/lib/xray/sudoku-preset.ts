import { defaultSudokuAdvanced } from '@/schemas/protocols/inbound/sudoku';

// Use Web Crypto even when the panel is served over HTTP on a private VPS.
// Reject modulo bias rather than relying on Math.random.
function randomBelow(limit: number): number {
  const byte = new Uint8Array(1);
  const ceiling = 256 - 256 % limit;
  do { crypto.getRandomValues(byte); } while (byte[0] >= ceiling);
  return byte[0] % limit;
}

function uniqueTables(): string[] {
  const tables = new Set<string>();
  while (tables.size < 4) {
    const chars = [...'xxppvvvv'];
    for (let i = chars.length - 1; i > 0; i--) {
      const j = randomBelow(i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    tables.add(chars.join(''));
  }
  return [...tables];
}

function uniquePorts(): number[] {
  const values = new Set<number>();
  const sample = new Uint16Array(1);
  while (values.size < 3) {
    crypto.getRandomValues(sample);
    if (sample[0] < 40000) values.add(20000 + sample[0]);
  }
  return [...values];
}

export function recommendedSudokuSettings() {
  const [corePort, publicPort, fallbackPort] = uniquePorts();
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return {
    corePort,
    aead: 'chacha20-poly1305' as const,
    table: 'up_ascii_down_entropy' as const,
    advanced: {
      ...defaultSudokuAdvanced(),
      paddingMin: 2,
      paddingMax: 7,
      customTables: uniqueTables(),
      pureDownlink: false,
      multiplex: 'auto' as const,
      clientMultiplex: 'on' as const,
      httpMaskEnabled: true,
      httpMaskMode: 'auto' as const,
      clientHTTPMaskMode: 'stream' as const,
      httpMaskPath: Array.from({length: 10}, () => alphabet[randomBelow(alphabet.length)]).join(''),
      managedHTTPS: true,
      httpMaskTLS: true,
      publicPort,
      fallbackAddress: '127.0.0.1:' + fallbackPort,
      suspiciousAction: 'fallback' as const,
    },
  };
}
