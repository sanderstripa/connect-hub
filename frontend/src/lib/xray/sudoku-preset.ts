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

export function recommendedSudokuSettings() {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return {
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
      // A direct inbound has no automatic HTTPS or fallback web service.
      // Do not export HTTPS until the operator supplies a real external proxy.
      httpMaskTLS: false,
      suspiciousAction: 'silent' as const,
    },
  };
}
