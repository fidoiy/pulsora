// Runs before every publication (`npm run deploy`) and stops it unless GitHub has checked exactly this code and found nothing.
// It also writes down how to go back: the version of the site and the bookmark of the database as they are now.
import { execSync } from 'node:child_process';
import { appendFileSync, mkdirSync } from 'node:fs';

const run = (command) => execSync(command, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const stop = (reason) => {
  console.error(`\nNot published: ${reason}\n`);
  process.exit(1);
};

if (run('git status --porcelain')) stop('there are changes that are not committed, so nobody has tested them.');
const commit = run('git rev-parse HEAD');
const repository = /github\.com[/:](.+?)(?:\.git)?$/.exec(run('git remote get-url origin'))?.[1];
if (!repository) stop('the repository on GitHub is not known.');

let runs;
try {
  const answer = await fetch(`https://api.github.com/repos/${repository}/actions/workflows/ci.yml/runs?head_sha=${commit}`, { signal: AbortSignal.timeout(15_000) });
  if (!answer.ok) throw new Error(`status ${answer.status}`);
  runs = (await answer.json()).workflow_runs;
} catch (error) {
  stop(`GitHub did not say how the tests went (${error.message}).`);
}
const [last] = runs;
if (!last) stop('GitHub has not tested this commit. Push it first.');
if (last.status !== 'completed') stop(`the tests are still running: ${last.html_url}`);
if (last.conclusion !== 'success') stop(`the tests did not pass (${last.conclusion}): ${last.html_url}`);

let version, bookmark;
try {
  version = JSON.parse(run('npx wrangler deployments status --json')).versions[0].version_id;
  bookmark = JSON.parse(run('npx wrangler d1 time-travel info pulsora --json')).bookmark;
} catch (error) {
  stop(`Cloudflare did not say what is published now (${error.message}).`);
}
if (!version || !bookmark) stop('there is nothing to go back to: no version or no bookmark.');
const note = `${new Date().toISOString()} before ${commit.slice(0, 7)}: version ${version}, bookmark ${bookmark}`;
mkdirSync('.wrangler', { recursive: true });
appendFileSync('.wrangler/published.log', `${note}\n`);
console.log(`The tests passed. To go back (README.md, "Going back"):\n${note}`);
