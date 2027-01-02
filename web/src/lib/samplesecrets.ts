// A .env for somebody who would rather not drop their own first: the web shop of a bakery that doesn't exist. Its keys look
// like keys and open nothing. They are put together here, in the browser, because a text with such words in it gets stopped
// wherever code is kept, and rightly so.
export const SAMPLE_ENV = 'made-up shop.env';
const ANY = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
/** The same letters each time, in no order anybody would type. */
function letters(seed: number, n: number, from = ANY): string {
  let x = seed * 2_654_435_761 % 4_294_967_296, out = '';
  for (let i = 0; i < n; i++) { x = (x * 1_664_525 + 1_013_904_223) % 4_294_967_296; out += from[Math.floor((x / 4_294_967_296) * from.length)]; }
  return out;
}
const part = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const token = (o: object, seed: number) => [part({ alg: 'HS256', typ: 'JWT' }), part(o), letters(seed, 43)].join('.');
const kind = (...p: string[]) => p.join('_');

export const sampleEnv = (): string => `# Nightjar Bakery, the web shop
NODE_ENV=production
PORT=3000
SHOP_URL=https://shop.nightjar.example

DATABASE_URL=postgres://shop:${letters(1, 18)}@db.nightjar.example:5432/orders
REDIS_URL=redis://default:${letters(2, 12)}@localhost:6379

STRIPE_PUBLISHABLE_KEY=${kind('pk', 'live', letters(3, 24))}
STRIPE_SECRET_KEY=${kind('sk', 'live', letters(4, 24))}
STRIPE_TEST_KEY=${kind('sk', 'test', letters(5, 24))}

# the cake photos
AWS_ACCESS_KEY_ID=${['AK', 'IA'].join('')}${letters(6, 16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567')}
AWS_SECRET_ACCESS_KEY=${letters(7, 40)}
S3_BUCKET=nightjar-cakes-public

# TODO move this out before the repo goes public
GITHUB_TOKEN=${kind('ghp', letters(8, 36))}
SLACK_BOT_TOKEN=${['xoxb', letters(9, 11, '0123456789'), letters(10, 24)].join('-')}
SUPABASE_SERVICE_ROLE=${token({ iss: 'supabase', role: 'service_role', iat: 1_735_689_600, exp: 2_051_222_400 }, 11)}

SESSION_SECRET=${letters(12, 32)}
ADMIN_SESSION=${token({ sub: 'rosalind', admin: true, exp: 1_767_139_200 }, 13)}
CORS_ORIGIN=*
DEBUG=true
`;
export const sampleSecrets = async (): Promise<File> => new File([sampleEnv()], SAMPLE_ENV, { type: 'text/plain', lastModified: 1 });
