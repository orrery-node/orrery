// A node gives its name in its price list, and one that is off has no list to give. It goes on being called what it last
// called itself: what this server has heard since it started, and before that the names written down here.
import type { RegEntry } from './genesis-rows.ts';

const WRITTEN: Record<string, string> = {
  '76UdbaSy69DdFv2ciRNQCbyz7ARVZvH4aVJwqBnszDE8': 'Orrery Seed',
  '8rtiwqdgf8hH2W8BDLfYNQwpf36wPehpqi1HRgKZxLpg': 'N3uroniK Mac',
  J8wzgrbgf7z8PpoYHKRoUP5Nie5Tk4QE12VQ5EjoffYy: 'ModalSphere',
  G6bYuAif4m5Zqxpind3uvA4HuPw5Sh5j95z69ictwfik: 'Node HRTm',
  DNSgc2maoPVB6Szw4Mr9V9MhPTxNrG879pFtVxCwn9Mo: 'Miner Inference',
  A4NB3okSYuwvixvXQonKcU2qaacKsgGq5KQzq38q7a8d: 'RowHarbor',
};

const box = globalThis as { __orreryCalled?: Map<string, string> };
const heard = (): Map<string, string> => (box.__orreryCalled ??= new Map(Object.entries(WRITTEN)));

/** The nodes as they come, the ones without a price list with the name they last gave. */
export function called<T extends RegEntry>(entries: readonly T[], names: Map<string, string> = heard()): T[] {
  return entries.map((e) => {
    if (e.manifest?.name) return names.set(e.address, e.manifest.name), e;
    const name = names.get(e.address);
    return name ? { ...e, called: name } : e;
  });
}
