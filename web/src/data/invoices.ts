// Five invoices we made up, and the rows the network answered with on 27 December 2026 at 21:09 UTC, asked with
// `orrery ask --each` and every name kept back: $0.001937, two computers. The marks are what lib/table finds in them now.
import { lookedUp, orderIn, saidOf } from '../lib/table.ts';

export const EXAMPLE_COLUMNS = ['vendor', 'invoice number', 'date', 'total'];
const CAME_BACK: { name: string; cells: string[]; /** The lines of the file with a digit in them that the row is about. */ from: string }[] = [
  { name: 'copper-heron.txt', cells: ['COPPER HERON PRINTING', 'CH-20418', '2026-12-03', '$1,043.50'], from: 'Invoice no. CH-20418 Date December 3, 2026 Due January 2, 2027 TOTAL DUE $1,043.50' },
  { name: '2026-1187.txt', cells: ['Lindenhof Papierwerk GmbH', '2026-1187', '2026-12-09', '841,20 EUR'], from: 'Rechnungsnummer 2026-1187 Rechnungsdatum 09.12.2026 Lieferdatum 04.12.2026 Gesamtbetrag 841,20 EUR' },
  { name: 'larkspur (2).txt', cells: ['Larkspur Tents & Marquees', '0093', '2026-12-16', '1 248.00 GBP'], from: 'no 0093 16 December 2026 to pay 1 248.00 GBP Please pay by 30 December 2026.' },
  { name: 'note from Ines.txt', cells: ['Ines Valcourt', '', '2026-12-19', '600 euros'], from: 'so 600 euros. This is from Saturday the 19th of December 2026.' },
  { name: 'scan_0031.txt', cells: ['Osprey Van Hire', 'OVH/77/12', '2026-10-12', '$232.80'], from: 'Ref OVH/77/12 Hire dates 12/05/2026 to 12/08/2026 Issued 12/10/2026 Balance to pay $232.80' },
];
export const EXAMPLE = CAME_BACK.map(({ name, cells, from }) => {
  const { wrong, twoWays } = lookedUp(cells, EXAMPLE_COLUMNS, from), order = orderIn(from);
  return { name, cells, is: 'done' as const, by: '', why: '', check: [...wrong, ...twoWays.flatMap((t) => saidOf(t, order) ?? [])] };
});
