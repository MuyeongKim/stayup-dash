#!/usr/bin/env node
/* Copyright 2026 MuyeongKim · Apache-2.0
   모든 자동 검사를 한 번에 돌린다. 하나라도 실패하면 종료 코드 1로 끝나 배포를 막는다.
   node scripts/run-tests.mjs --modules /absolute/path/to/node_modules [--jobs 4] [--only 이름,이름] [--out 폴더]
   Chrome이 없는 PC에서는 STAYUP_CHROME에 Chromium 실행 파일 경로를 지정한다. */
import {spawn} from 'node:child_process';
import {mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const option=name=>{const i=process.argv.indexOf(name);return i<0?null:process.argv[i+1];};
const jobs=Math.max(1,Number(option('--jobs'))||4),only=option('--only')?.split(',');
const modules=option('--modules'),out=path.resolve(option('--out')||path.join(tmpdir(),'stayup-tests'));
const LIMIT_MS=8*60000;
// 일출·일몰·야간 판정은 현장 시각을 쓴다. GitHub 검사용 컴퓨터(UTC)에서도 한국 시각으로 돌린다.
const env={...process.env,TZ:'Asia/Seoul'};
mkdirSync(out,{recursive:true});

const tasks=[
  {name:'version',args:['scripts/version.mjs','check']},
  {name:'offline-shell',args:['scripts/build-offline-shell.mjs','--check']}
];
for(const file of readdirSync(path.join(root,'tests')).filter(f=>f.endsWith('.mjs')).sort()){
  const source=readFileSync(path.join(root,'tests',file),'utf8'),name=file.replace(/\.mjs$/,'');
  if(name==='browser-setup')continue;
  if(source.includes("'node:test'"))tasks.push({name,args:['--test','tests/'+file]});
  else if(source.includes('chromium'))tasks.push({name,browser:true,args:['tests/'+file,...(modules?['--modules',modules]:[]),'--out',path.join(out,name)]});
  else tasks.push({name,args:['tests/'+file]});
}
// 오래 걸리는 검사를 먼저 시작해 전체 시간을 줄인다.
const slow=['layout-browser','run-regression-browser','night-verification-browser','wall-board-browser','online-sdk-contract','weather-auto-browser'];
const rank=t=>{const i=slow.indexOf(t.name);return i<0?slow.length:i;};
const queue=tasks.filter(t=>!only||only.includes(t.name)).sort((a,b)=>rank(a)-rank(b));
if(!queue.length||only&&queue.length!==only.length){console.error('검사 이름을 확인하세요: '+(only||[]).join(', '));process.exit(1);}

function run(task){
  return new Promise(resolve=>{
    const started=Date.now(),chunks=[];
    const child=spawn(process.execPath,task.args,{cwd:root,env,stdio:['ignore','pipe','pipe']});
    const timer=setTimeout(()=>{chunks.push(Buffer.from('\n제한 시간 '+LIMIT_MS/60000+'분 초과\n'));child.kill('SIGKILL');},LIMIT_MS);
    child.stdout.on('data',d=>chunks.push(d));child.stderr.on('data',d=>chunks.push(d));
    child.on('close',code=>{
      clearTimeout(timer);const log=Buffer.concat(chunks).toString('utf8');
      writeFileSync(path.join(out,task.name+'.log'),log);
      console.log((code===0?'통과 ':'실패 ')+task.name+' ('+Math.round((Date.now()-started)/1000)+'초)');
      resolve({...task,ok:code===0,log});
    });
  });
}
const results=[];
await Promise.all(Array.from({length:Math.min(jobs,queue.length)},async()=>{while(queue.length)results.push(await run(queue.shift()));}));
const failed=results.filter(r=>!r.ok);
for(const r of failed)console.log('\n===== 실패: '+r.name+' =====\n'+((r.log.match(/^FAIL .*$/gm)||[]).join('\n')||r.log.slice(-3000)));
console.log('\n검사 '+results.length+'개 중 통과 '+(results.length-failed.length)+'개, 실패 '+failed.length+'개 · 기록 '+out);
process.exit(failed.length?1:0);
