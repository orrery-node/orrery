// The bytes of a text file as words, the same way on the site, in the terminal and for an agent.

/** The words, or null when the bytes are none. Notepad still writes UTF-16 with a mark in front, and many banks still write the
 * file of a statement a byte a letter, as Windows did before UTF-8. */
export function textIn(b: Uint8Array): string | null {
  const utf16 = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : null;
  try {
    const text = new TextDecoder(utf16 ?? 'utf-8', { fatal: true }).decode(b);
    return text.includes('\0') ? null : text;
  } catch {
    if (utf16) return null;
  }
  // A byte a letter: only an accent or a pound sign is above 127, and a picture has bytes no text has.
  let high = 0;
  for (const c of b) {
    if (c < 32 && c !== 9 && c !== 10 && c !== 13) return null;
    if (c > 127) high++;
  }
  return high * 8 > b.length ? null : new TextDecoder('windows-1252').decode(b);
}
