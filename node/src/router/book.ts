/** Booking a GPU before a job, from the router's side: a $OREY holder's router picks a node that serves the model at
 * this wallet's holder price and takes bookings, signs the booking with that channel's session key, and sends the job's
 * first request there. What it says about it lives here, so the router, orrery mcp and the tests say it one way. */

export type BookTry = { name: string; said: string };

export type BookAnswer = {
  booked?: boolean;
  model?: string;
  node?: string;
  holdSecs?: number;
  until?: string;
  off?: number;
  already?: boolean;
  error?: { code?: string; message?: string };
};

export function bookNoHolderNode(model: string, ticker: string): string {
  return `booking a GPU ahead of a job is for $${ticker} holders; no node serving ${model} gives this wallet its holder price`;
}

export function bookNoneTook(model: string, tried: BookTry[]): string {
  const said = tried.length ? ` (${tried.map((t) => `${t.name}: ${t.said}`).join('; ')})` : '';
  return `no node serving ${model} at this wallet's holder price could book a slot now${said}; send the request when the job starts`;
}

export function bookedLine(model: string, name: string, holdSecs: number, off: number, ticker: string): string {
  return `${model}: booked a slot on ${name} ahead of a job, held ${holdSecs} s (−${off / 100}% for holding $${ticker})`;
}

export function bookedBackLine(model: string, name: string, leftMs: number): string {
  return `${model}: to ${name}, where this wallet booked a slot ahead of its job, ${(leftMs / 1000).toFixed(1)} s left`;
}

export function bookText(j: BookAnswer, ticker: string): string {
  if (!j.booked) return `not booked: ${j.error?.message ?? 'the router gave no reason'}`;
  const off = j.off ? ` (−${j.off / 100}% for holding $${ticker})` : '';
  const already = j.already ? ', the booking it already held' : '';
  return `booked: ${j.node} holds a slot for your next ${j.model} request for ${j.holdSecs} s${off}${already}. Send the job's first request through this router within that time and it goes straight in, ahead of anyone waiting. Nothing is paid for a booking.`;
}
