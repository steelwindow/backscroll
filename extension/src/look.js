// Looks at what's in a picture, on this computer. It's a small open model (TinyCLIP)
// taught to spot a few subjects. It can't follow a story or get a joke, so what it
// sees only counts as a clue. How well it does: training/README.md.
/** What each subject is called when it's shown to the user, and in clues.js. */
export const SUBJECTS = { height: 'a high place', gun: 'a gun', alcohol: 'alcohol', drugs: 'drugs or tobacco', gambling: 'gambling', skin: 'someone in underwear or swimwear', muscle: 'a bodybuilder', cash: 'cash', protest: 'a protest' };

// Two at once on most computers. Each takes about 100 MB of memory.
const workers = Array.from({ length: navigator.hardwareConcurrency >= 4 ? 2 : 1 }, () => null);
let next = 0;
const waiting = new Map();

function start(n) {
  const w = new Worker(new URL('./look-worker.js', import.meta.url), { type: 'module' });
  const settle = (id, how, value) => { waiting.get(id)?.[how](value); waiting.delete(id); };
  w.onmessage = ({ data: { id, names, error } }) => (error ? settle(id, 'reject', new Error(error)) : settle(id, 'resolve', names));
  w.onerror = () => {
    workers[n] = null;
    for (const [id, job] of [...waiting]) if (job.n === n) settle(id, 'reject', new Error('The picture check stopped.'));
  };
  return w;
}

/** image: a Blob or a data URL → the names of the subjects in it, such as ['gun'] */
export function look(image) {
  return new Promise((resolve, reject) => {
    const id = next++;
    const n = id % workers.length;
    workers[n] ??= start(n);
    waiting.set(id, { resolve, reject, n });
    workers[n].postMessage({ id, image });
  });
}

/** Frames from one video, each a list from look() → what's really in it. One odd frame isn't enough. */
export function agreed(frames) {
  const count = {};
  for (const name of frames.flat()) count[name] = (count[name] ?? 0) + 1;
  // A fall is over quickly, and a high place means nothing without other clues.
  return Object.keys(count).filter((name) => count[name] >= (frames.length < 4 || name === 'height' ? 1 : 2));
}
