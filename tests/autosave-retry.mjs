import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const html=readFileSync(new URL('../stayup-dash.html',import.meta.url),'utf8');
function extract(name,next){
  const start=html.indexOf('function '+name+'(');
  const end=html.indexOf('function '+next+'(',start);
  assert.ok(start>=0 && end>start);
  return html.slice(start,end);
}

test('지정 파일 자동 백업은 용량 초과 뒤 다음 주기에 한 번만 재시도한다',async()=>{
  const writes=[];
  const handle={async createWritable(){
    return {async write(body){writes.push(JSON.parse(body));},async close(){}};
  }};
  const env={
    S:{ui:{autoSave:true},meta:{revision:1},grid:{mapVer:1}},
    autoSaveGeneration:0,autoSaveHandle:handle,autoSaveBusy:false,autoSaveAt:0,
    lastAutoSavedRev:-1,autoSaveErr:'',AUTOSAVE_FILE_MS:20000,PRACTICE_MODE:false,
    ownsEditorLock:()=>true,autoSaveWorth:()=>true,mapPayloadReady:()=>true,
    refreshAutoSavePill(){},APP_VERSION:'test',MAPDATA:null,TextEncoder,
    aiImageIds:()=>['sample'],aiCache:{sample:'x'.repeat(24*1024*1024)},
    MAX_IMPORT_BYTES:24*1024*1024,aiFail(message){throw Error(message);}
  };
  vm.runInNewContext(extract('autoSaveTick','buildReport')+
    extract('exportPayloadBase','mapPayloadReadyBase')+extract('exportPayload','mapPayloadReady'),env);
  env.autoSaveTick();
  assert.equal(env.autoSaveBusy,false);
  assert.match(env.autoSaveErr,/24 MiB/);
  assert.equal(env.autoSaveHandle,handle);
  assert.equal(writes.length,0);
  env.aiCache.sample='reduced';
  env.S.meta.revision++;
  env.autoSaveTick();
  env.autoSaveTick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(writes.length,1);
  assert.equal(writes[0].aiImages.sample,'reduced');
  assert.equal(env.lastAutoSavedRev,2);
  assert.equal(env.autoSaveBusy,false);
  assert.equal(env.autoSaveErr,'');
});
