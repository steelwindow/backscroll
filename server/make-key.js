import { createKey } from './keys.js';

try {
  console.log(createKey(process.argv[2] ?? 'plus'));
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
