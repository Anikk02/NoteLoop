const HEX = 'abcdefghijklmnopqrstuvwxyz0123456789';

export function nanoid(length = 12): string {
  let out = '';
  const buf = new Uint8Array(length);
  crypto.getRandomValues(buf);
  for (let i = 0; i < length; i++) out += HEX[buf[i] % HEX.length];
  return out;
}
