// How fast is the first pass? node speed.js [posts] [pictures for the covers...]
import { readFileSync } from 'node:fs';
import { scan, start } from './harness.js';
import { account, many } from './sites.js';

account.tiktok = 'many';
many.count = +(process.argv[2] ?? 1000);
const covers = process.argv.slice(3).map((f) => readFileSync(f));
if (covers.length) many.cover = (i) => covers[i % covers.length];
const { app, stop } = await start();
const began = Date.now();
const seconds = () => ((Date.now() - began) / 1000).toFixed(0);
await scan(app, 'tiktok', 'many');
await app.getByText(/Checked \d/i).first().waitFor({ timeout: 0 });
const listed = seconds();
await app.getByText('watching the videos that came up clean', { exact: false }).waitFor({ timeout: 0 });
const total = seconds();
console.log(`${many.count} posts: ${listed}s to list, ${total - listed}s to check. ${Math.round((many.count / total) * 3600).toLocaleString()} an hour.`);
await stop();
