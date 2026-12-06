import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {recoverCodexMergeReceipt} from '../glorifier-source/digital-me/src/codex-neon-receipt-verifier.mjs';
if(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REPOSITORY!=='GLORIFIER7/GLORIFIER-GOVERNANCE-TEST'){
  throw Error('This driver may only use the dedicated GitHub Actions service database.');
}
const port=Number(process.env.RECEIPT_TEST_PG_PORT);
assert.ok(Number.isSafeInteger(port)&&port>=1024&&port<=65535);
assert.equal(process.env.RECEIPT_TEST_PG_HOST,'127.0.0.1');
assert.equal(process.env.RECEIPT_TEST_PG_DATABASE,'glorifier_receipt_test');
const {Client}=createRequire(new URL('../glorifier-source/package.json',import.meta.url))('pg');
const clients=[];
async function connection(user='digital_me_receipt_verifier_login', configure=()=>{}){
  const c=new Client({host:'127.0.0.1',port,user,database:'glorifier_receipt_test',ssl:false,connectionTimeoutMillis:3000,statement_timeout:6000,query_timeout:8000});
  c.on('error',()=>{}); configure(c);clients.push(c);await c.connect();return c;
}
const read=p=>readFile(new URL(p,import.meta.url),'utf8');
const q=async(c,s,p=[])=> (await c.query(s,p)).rows[0];
const verifyRole='digital_me_receipt_verifier_login';
const repo='GLORIFIER7/GLORIFIER',requester='github:32674233',base='a'.repeat(40),proposalHead='b'.repeat(40),head='c'.repeat(40),sourceSha='e'.repeat(40),candidateDigest='c'.repeat(64),recipeId='scheduler-evidence-exact-name',version=7;
const sha=s=>createHash('sha1').update(s).digest('hex');
const queryRead='SELECT public.read_digital_me_codex_merge_receipt($1::jsonb) AS receipt';
const queryWrite='SELECT public.finalize_digital_me_codex_merge_receipt($1::jsonb) AS receipt';
let owner, a,b,r,other,dispatcher, tests=0;
const pass=x=>{tests++;console.log('PASS',x);};
async function fixture(num){
  const key='github:'+repo+':comment:'+num,id='mission-coding-'+createHash('sha256').update(key).digest('hex');
  const mergeSha=sha('merge'+num),pr=num+500,grantId='digital-me-standing-'+'1'.repeat(32)+'-'+id.slice(15);
  const now=Date.now(),checkedAt=new Date(now).toISOString(),mergedAt=new Date(now-1000).toISOString(),at=new Date(now-3000).toISOString();
  const codexScope={missionId:id,sourceSha:base,proposalHead,proposalNumber:num+200,commentId:num,submitter:'github:199175422',
    paths:['scripts/governed-repair-intake.mjs','scripts/governed-repair-intake.test.mjs'],recipeId,candidateDigest,maximumCostMicrousd:0};
  const payload={steps:[],id,requester,idempotencyKey:key,status:'blocked',version,title:'GitHub proposal #'+(num+200),
    objective:JSON.stringify({schemaVersion:2,repository:repo,intent:'fix',executionAuthorized:false,submitter:codexScope.submitter,commentId:num,sourceSnapshotSha:base,target:{kind:'pull_request',number:num+200,headSha:proposalHead}}),
    verificationState:'pending-external-evidence',dispatcher:{phase:'awaiting-review',base,head,pr,digest:candidateDigest,recipeId,grantId,attempts:1,codexScope,provenance:[{outcome:'SIGNED_DRAFT_VERIFIED',signatureVerified:true,ciJobsCreated:true,head,pr,candidateDigest,at}]}};
  await q(owner,'INSERT INTO public.glorifier_autopilot_missions(id,requester,idempotency_key,status,version,payload,created_at,updated_at) VALUES($1,$2,$3,$4,$5,$6::jsonb,statement_timestamp(),statement_timestamp())',[id,requester,key,'blocked',version,JSON.stringify(payload)]);
  return {schemaVersion:1,repository:repo,missionId:id,expectedVersion:version,expectedStatus:'blocked',expectedPhase:'awaiting-review',recipeId,grantId,base,head,pr,candidateDigest,sourceSha,checkedAt,mergeSha,mergedAt,reviewerId:32674233,checkIds:[1,2,3,4,5,6]};
}
const write=async(c,intent)=>(await q(c,queryWrite,[JSON.stringify(intent)])).receipt;
const readback=async(c,intent)=>(await q(c,queryRead,[JSON.stringify(intent)])).receipt;
const count=async z=>(await q(owner,'SELECT count(*)::int AS n FROM public.digital_me_codex_merge_receipts WHERE mission_id=$1',[z.missionId])).n;
async function blocked(blocker,waiting){
  for(let i=0;i<80;i++){
    const row=await q(owner,'SELECT $1::integer=ANY(pg_blocking_pids($2::integer)) AS waiting',[blocker.processID,waiting.processID]);
    if(row.waiting)return;
    await wait(20);
  }
  assert.fail('expected real backend lock wait');
}
const settle=p=>p.then(value=>({value}),error=>({error}));
let recoveryQueries=0;
function readonly(c){
  return {query:async(sql,params)=>{
    assert.equal(sql,queryRead);
    recoveryQueries++;
    return c.query(sql,params);
  }};
}
try{
 owner=await connection('postgres');
 assert.equal((await q(owner,'SHOW server_version_num')).server_version_num,'170011');
 const cfg=await q(owner,"SELECT current_database() AS db,current_setting('transaction_isolation') AS iso");
 assert.deepEqual(cfg,{db:'glorifier_receipt_test',iso:'read committed'});
 const fixturePath='./';
 const migration='./';
 const execFiles=async paths=>{for(const f of paths)await owner.query(await read(f));};
 await execFiles([fixturePath+'production-mission-schema.sql',migration+'20261127_001_digital_me_dispatcher_grants.sql']);
 await owner.query('GRANT glorifier_dispatcher_grant_reader TO digital_me_dispatcher;');
 await execFiles([migration+'20261203_001_digital_me_standing_repair_policy.sql',fixturePath+'production-mission-policies.sql',migration+'20261204_001_digital_me_codex_standing_scope.sql',migration+'20261205_001_digital_me_codex_admission_readback.sql']);
 await owner.query('CREATE ROLE digital_me_receipt_verifier_login LOGIN NOINHERIT; CREATE ROLE receipt_other LOGIN NOINHERIT;');
 await execFiles([migration+'20261206_001_digital_me_codex_merge_receipts.sql',migration+'20261206_002_digital_me_codex_receipt_readback.sql']);
 await owner.query('GRANT EXECUTE ON FUNCTION public.read_digital_me_codex_merge_receipt(jsonb) TO digital_me_receipt_verifier_login,receipt_other; GRANT EXECUTE ON FUNCTION public.finalize_digital_me_codex_merge_receipt(jsonb) TO digital_me_receipt_verifier_login;');
 [a,b,r,other,dispatcher]=await Promise.all([connection(),connection(),connection(),connection('receipt_other'),connection('digital_me_dispatcher_login')]);
 assert.equal(new Set([owner,a,b,r,other,dispatcher].map(c=>c.processID)).size,6);

 const same=await fixture(95001);
 await a.query('BEGIN');
 assert.equal((await write(a,same)).status,'recorded');
 const second=settle(write(b,same));
 await blocked(a,b);
 assert.deepEqual(await recoverCodexMergeReceipt({readbackClient:readonly(r),intent:same}),{status:'absent'});
 assert.equal(await count(same),0);
 pass('independent reader sees no uncommitted receipt while a second writer is actually blocked');
 await a.query('COMMIT');
 assert.equal((await second).value?.status,'already-recorded');
 assert.equal(await count(same),1);
 pass('two concurrent exact submissions yield one record and one already-recorded');

 const conflict=await fixture(95002);
 await a.query('BEGIN'); assert.equal((await write(a,conflict)).status,'recorded');
 const otherIntent={...conflict,mergeSha:sha('different protected merge')};
 const competing=settle(write(b,otherIntent));
 await blocked(a,b);await a.query('COMMIT');
 assert.equal((await competing).value?.status,'stale');
 assert.deepEqual(await readback(r,otherIntent),{status:'indeterminate'});
 assert.equal(await count(conflict),1);
 pass('conflicting concurrent submission cannot change the receipt');

 const lost=await fixture(95003);
 let dropped=false;
 const interrupted=await connection(verifyRole,c=>{
   const ready=c._handleReadyForQuery;
   // Do not deliver a coalesced ReadyForQuery after the simulated transport
   // loss. This is test-only; credentials and real clients are not modified.
   c._handleReadyForQuery=function(msg){if(!dropped)return ready.call(this,msg);};
 });
 await interrupted.query('BEGIN'); assert.equal((await write(interrupted,lost)).status,'recorded');
 interrupted.connection.prependOnceListener('commandComplete',message=>{
   if(message.text==='COMMIT') {
     dropped=true;interrupted.connection.stream.destroy(new Error('fixture drops COMMIT completion before application receives it'));
   }
 });
 await assert.rejects(interrupted.query('COMMIT'),/fixture drops|connection terminated/i);
 assert.equal(dropped,true);
 const afterRestart=await connection();
 assert.notEqual(afterRestart.processID,interrupted.processID);
 const over=JSON.parse(JSON.stringify(lost));
 const ack=await recoverCodexMergeReceipt({readbackClient:readonly(afterRestart),intent:over});
 assert.deepEqual(ack,{status:'committed',missionId:lost.missionId,version:version+1,pr:lost.pr,head,mergeSha:lost.mergeSha,candidateDigest});
 assert.equal(await count(lost),1);
 pass('server commits before real socket interruption; fresh verifier recovers exact acknowledgment');

 assert.deepEqual(await recoverCodexMergeReceipt({readbackClient:readonly(afterRestart),intent:over}),ack);
 assert.deepEqual(await recoverCodexMergeReceipt({readbackClient:readonly(afterRestart),intent:{...over,candidateDigest:'9'.repeat(64)}}),{status:'indeterminate'});
 assert.equal(await count(lost),1);
 await afterRestart.end();
 assert.deepEqual(await recoverCodexMergeReceipt({readbackClient:readonly(afterRestart),intent:over}),{status:'indeterminate'});
 pass('restart replay is read-only, wrong evidence and disconnected readback are indeterminate');

 const canceled=await fixture(95004);
 await a.query('BEGIN'); assert.equal((await write(a,canceled)).status,'recorded');
 await b.query("SET lock_timeout='800ms'");
 const locked=settle(write(b,canceled));
 await blocked(a,b); assert.equal((await locked).error?.code,'55P03');
 await a.query('ROLLBACK');
 assert.deepEqual(await readback(r,canceled),{status:'absent'});
 assert.equal((await q(owner,'SELECT status,version::int FROM public.glorifier_autopilot_missions WHERE id=$1',[canceled.missionId])).version,version);
 assert.equal(await count(canceled),0);
 await b.query('RESET lock_timeout');
 pass('lock timeout and rollback leave original mission unchanged and no receipt');

 const expired=await fixture(95005);
 await owner.query('BEGIN');
 await q(owner,"UPDATE public.glorifier_autopilot_missions SET lease_owner='fixture-lease',lease_expires_at=clock_timestamp()+interval '60 milliseconds' WHERE id=$1",[expired.missionId]);
 const waiting=settle(write(b,expired));
 // The owner holds the row lock. Observe it from a different connection.
 for(let i=0;i<80;i++){
  if((await q(r,'SELECT $1::integer=ANY(pg_blocking_pids($2::integer)) AS waiting',[owner.processID,b.processID])).waiting)break;
  if(i===79)assert.fail('lease fixture writer never blocked');
  await wait(20);
 }
 await owner.query('SELECT pg_sleep(0.08)');
 assert.equal((await q(owner,'SELECT lease_expires_at<=clock_timestamp() AS expired FROM public.glorifier_autopilot_missions WHERE id=$1',[expired.missionId])).expired,true);
 await owner.query('COMMIT');
 assert.equal((await waiting).value?.status,'stale');
 assert.deepEqual(await readback(r,expired),{status:'indeterminate'});
 assert.equal(await count(expired),0);
 pass('lease expires while finalizer waits; no late finalization or renewal');

 await assert.rejects(readback(other,lost),{code:'42501'});
 await assert.rejects(readback(dispatcher,lost),{code:'42501'});
 await assert.rejects(r.query('SELECT * FROM public.digital_me_codex_merge_receipts'),{code:'42501'});
 assert.deepEqual(await readback(r,{...lost,missionId:'mission-coding-'+'0'.repeat(64)}),{status:'indeterminate'});
 pass('unrelated login, dispatcher and role table access fail closed');
 console.log(JSON.stringify({tests,postgres:'17.11',isolatedBackendSessions:6,exactRecoveryReads:recoveryQueries,network:'loopback-only GitHub Actions PostgreSQL service'}));
}finally{
 await Promise.allSettled(clients.map(c=>c.end()));
}
