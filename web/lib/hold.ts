// What must be kept before the page is left, such as a photo that waits while its owner signs in.
let pending: Promise<unknown> = Promise.resolve();
const MOST = 5000; // Nobody waits longer than this for it.
export const hold = (work: Promise<unknown>) => { pending = Promise.allSettled([pending, work]); };
export const held = () => Promise.race([pending, new Promise((done) => setTimeout(done, MOST))]);
