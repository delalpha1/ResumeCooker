// Puts the built site on the gh-pages branch without touching the files you are working on.
import { execFileSync } from 'node:child_process';
const git = (args, input) => execFileSync('git', args, { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] }).trim();
const blob = (f) => git(['hash-object', '-w', '--no-filters', f]);
const tree = git(['mktree'], `100644 blob ${blob('dist/.nojekyll')}\t.nojekyll\n100644 blob ${blob('dist/index.html')}\tindex.html\n`);
let parent = []; try { git(['fetch', '-q', 'origin', 'gh-pages']); parent = ['-p', git(['rev-parse', 'FETCH_HEAD'])]; } catch { /* first time */ }
const commit = git(['commit-tree', tree, ...parent, '-m', `Publish site from ${git(['rev-parse', '--short', 'HEAD'])}`]);
git(['push', 'origin', `${commit}:refs/heads/gh-pages`]);
console.log('Published. GitHub can take a few minutes to update https://delalpha1.github.io/ResumeCooker/');
