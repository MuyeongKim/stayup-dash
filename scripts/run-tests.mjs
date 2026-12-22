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
  else if(source.includes('chromium'))tasks.push({name,browser:true,args:['tests/'+file,...(modules?['--modules',modules]:[])]});
  else tasks.push({name,args:['tests/'+file]});
}
// 오래 걸리는 검사를 먼저 시작해 전체 시간을 줄인다.
const slow=['layout-browser','run-regression-browser','night-verification-browser','wall-board-browser','online-sdk-contract','weather-auto-browser'];
const rank=t=>{const i=slow.indexOf(t.name);return i<0?slow.length:i;};
const queue=tasks.filter(t=>!only||only.includes(t.name)).sort((a,b)=>rank(a)-rank(b));
if(!queue.length||only&&queue.length!==only.length){console.error('검사 이름을 확인하세요: '+(only||[]).join(', '));process.exit(1);}

function run(task,suffix=''){
  return new Promise(resolve=>{
    const started=Date.now(),chunks=[];
    const args=task.browser?[...task.args,'--out',path.join(out,task.name+suffix)]:task.args;
    const child=spawn(process.execPath,args,{cwd:root,env,stdio:['ignore','pipe','pipe']});
    const timer=setTimeout(()=>{chunks.push(Buffer.from('\n제한 시간 '+LIMIT_MS/60000+'분 초과\n'));child.kill('SIGKILL');},LIMIT_MS);
    child.stdout.on('data',d=>chunks.push(d));child.stderr.on('data',d=>chunks.push(d));
    child.on('close',code=>{
      clearTimeout(timer);const log=Buffer.concat(chunks).toString('utf8');
      writeFileSync(path.join(out,task.name+suffix+'.log'),log);
      console.log((code===0?'통과 ':'실패 ')+task.name+' ('+Math.round((Date.now()-started)/1000)+'초)');
      resolve({...task,ok:code===0,log});
    });
  });
}
const results=[];
await Promise.all(Array.from({length:Math.min(jobs,queue.length)},async()=>{while(queue.length)results.push(await run(queue.shift()));}));
const reason=log=>(log.match(/^FAIL .*$/gm)||[]).join('\n')||log.slice(-3000);
/* 화면 검사는 컴퓨터가 붐비면 제때 그려지지 않아 어쩌다 실패한다. 실패한 검사만 나머지가 모두 끝난 뒤 혼자서 한 번 더 돌린다.
   앱이 고장 났으면 두 번 다 실패해 배포를 막는다. 두 번째에 통과한 검사는 경고를 남긴다.
   첫 기록은 그대로 두고 두 번째 기록은 '이름.retry'에 따로 남긴다. */
let retried=0;
for(const [i,first] of results.entries()){
  if(first.ok)continue;
  console.log('다시 '+first.name);
  results[i]=await run(first,'.retry');
  if(results[i].ok){retried++;console.log((process.env.GITHUB_ACTIONS?'::warning::':'경고 ')+first.name+' 검사가 처음에는 실패하고 혼자 다시 돌려 통과했습니다: '+reason(first.log).trim().replace(/\s+/g,' ').slice(0,400));}
}
const failed=results.filter(r=>!r.ok);
for(const r of failed)console.log('\n===== 실패: '+r.name+' =====\n'+reason(r.log));
console.log('\n검사 '+results.length+'개 중 통과 '+(results.length-failed.length)+'개(다시 돌려 통과 '+retried+'개), 실패 '+failed.length+'개 · 기록 '+out);
process.exit(failed.length?1:0);
