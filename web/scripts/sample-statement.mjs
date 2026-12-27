// Writes public/samples/bank-statement.csv: eight months of a checking account that is nobody's, with firms that do not
// exist, for the page about statements and for the tests. The same file every time.
//   node scripts/sample-statement.mjs > public/samples/bank-statement.csv
let seed = 20261227;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = (l) => l[Math.floor(rnd() * l.length)], between = (a, b) => Math.round((a + rnd() * (b - a)) * 100) / 100;
const D = (m, d) => Date.UTC(2026, m - 1, d) / 86400000, rows = [], put = (on, who, amount) => rows.push({ on, who, amount });
const TO = D(12, 20);
for (let m = 5; m <= 12; m++) {
  const each = (d, who, amount) => { if (D(m, d) <= TO) put(D(m, d), who, amount); };
  each(1, 'ACH TRANSFER HOLLIS PROPERTY MGMT RENT', -1450);
  each(3, `NORTHSTAR MOBILE 800-555-01${10 + m} AUTOPAY`, -45);
  each(7, `ZELLE TO MARTA KOWALSKI CONF# ${7 + m}K2JQ1`, -80);
  each(5, `TUNEBOX PREMIUM P${1000 + m * 37}`, -10.99);
  each(9, `BRIGHTLINE ELECTRIC BILL PAYMENT`, -[0, 0, 0, 0, 0, 71.22, 88.41, 121.9, 118.06, 92.75, 74.6, 83.17, 97.38][m]);
  each(12, `STREAMLY.COM 866-555-0142 CA`, m < 9 ? -15.49 : -18.99);
  if (m >= 6) each(14, 'LINGOLOOP LANGUAGE APP', m === 6 ? -1 : -12.99);
  if (m <= 8) each(17, 'PIXELFORGE STUDIO SUBSCRIPTION', -59.99);
  each(18, 'DAILY LEDGER DIGITAL', m < 8 ? -4 : -17);
  each(20, 'CLOUDSHELF STORAGE', -2.99);
  each(15, 'DIRECT DEPOSIT WINDROSE STUDIO PAYROLL', 1492.35);
  each(28, 'DIRECT DEPOSIT WINDROSE STUDIO PAYROLL', 1492.35);
  each(28, 'MONTHLY SERVICE FEE', -12);
}
for (let on = D(5, 6); on <= TO; on += 28) put(on, `IRON TEMPLE GYM #0${Math.floor(rnd() * 90) + 10}`, -39);
for (let on = D(9, 2); on <= TO; on += 7) put(on, 'MEALCRATE WEEKLY BOX', -64.5);
for (const [m, d] of [[7, 13], [10, 27]]) put(D(m, d), 'OVERDRAFT FEE', -34);
put(D(8, 22), 'FOREIGN TRANSACTION FEE', -1.94);
put(D(8, 21), 'HOTEL MIRAMAR LISBOA PT', -64.8);
for (let on = D(5, 2); on <= TO; on++) {
  if (rnd() < 0.34) put(on, 'KETTLE & BEAN COFFEE', -4.75);
  if (rnd() < 0.24) put(on, `GREENLEAF MARKET #${pick([114, 231])}`, -between(9, 96));
  if (rnd() < 0.09) put(on, `QUICKFUEL ${pick(['1182', '0467'])}`, -between(24, 58));
  if (rnd() < 0.1) put(on, pick(['TACO MONDO', 'NOODLE HARBOR', 'THE COPPER SPOON', 'BAKER STREET PIZZA']), -between(11, 62));
  if (rnd() < 0.05) put(on, pick(['PARCELPORT ONLINE', 'THREAD & NEEDLE', 'CORNER HARDWARE', 'CITY PARKING GARAGE']), -between(6, 140));
}
let balance = 2184.63;
rows.sort((a, b) => a.on - b.on);
const lines = rows.map((r) => {
  balance = Math.round((balance + r.amount) * 100) / 100;
  const t = new Date(r.on * 86400000), p = (n) => String(n).padStart(2, '0');
  return `${p(t.getUTCMonth() + 1)}/${p(t.getUTCDate())}/${t.getUTCFullYear()},"${r.who}",${r.amount.toFixed(2)},${balance.toFixed(2)}`;
});
process.stdout.write(`Date,Description,Amount,Running Balance\n${lines.join('\n')}\n`);
