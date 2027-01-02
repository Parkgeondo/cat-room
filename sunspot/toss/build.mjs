import {execFileSync} from 'node:child_process';
import {mkdirSync,copyFileSync} from 'node:fs';
mkdirSync('dist',{recursive:true});
execFileSync(process.execPath,['studio/miniature/build.mjs','toss/dist/index.html','--toss'],{cwd:'..',stdio:'inherit'});
copyFileSync('../../docs/THREE-LICENSE.txt','dist/THREE-LICENSE.txt');
