// npm run key monthly | npm run key lifetime | npm run key renew bs_…
import { createKey, renewKey } from './keys.js';

const [what, key] = process.argv.slice(2);
try {
  if (what === 'renew') console.log(`Runs until ${renewKey(key ?? '').slice(0, 10)}`);
  else console.log(createKey(what));
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
