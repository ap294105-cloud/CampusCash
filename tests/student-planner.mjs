import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import ts from 'typescript';
function moduleAt(path,require){const exports={};const code=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;vm.runInNewContext(code,{exports,require,Response,Request,URL,crypto,Intl,Date,console});return exports;}
function mockD1(sqlite){return {prepare(query){let values=[];return {bind(...args){values=args;return this;},async all(){return {results:sqlite.prepare(query).all(...values)};},async first(){return sqlite.prepare(query).get(...values)||null;},async run(){const res=sqlite.prepare(query).run(...values);return {...res,meta:{changes:Number(res.changes??0)}};}};},async batch(statements){sqlite.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};}
const lib=moduleAt('lib/student-planner.ts',()=>{});
assert.equal(lib.nextDue('2026-01-31','monthly',31),'2026-02-28');
assert.equal(lib.nextDue('2026-02-28','monthly',31),'2026-03-31');
assert.equal(lib.nextDue('2024-02-29','yearly',29),'2025-02-28');
assert.equal(lib.validDate('2026-02-30'),false);
assert.equal(JSON.stringify(lib.readCsv('Date,Description,Amount,Type\n2026-09-10,"Cafe, lunch",80,expense\n2026-09-11,"a ""quoted"" name",,income')),JSON.stringify([['Date','Description','Amount','Type'],['2026-09-10','Cafe, lunch','80','expense'],['2026-09-11','a "quoted" name','','income']]));
assert.equal(lib.billReserve([{kind:'bill',due:'2026-09-01',frequency:'weekly',amountPaise:100,anchorDay:1}],'2026-09-11'),500);
const shares=lib.splitShares({people:['A','B','C'],amountPaise:100});assert.equal(shares.reduce((s,x)=>s+x.amountPaise,0),100);
const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('drizzle/0003_silent_overlord.sql','utf8'));
sql.exec('CREATE TABLE student_transactions (id TEXT PRIMARY KEY,user_id TEXT,description TEXT,amount_paise INTEGER,type TEXT,category TEXT,occurred_on TEXT,account TEXT,payment_method TEXT,note TEXT,is_demo INTEGER,created_at TEXT)');
const DB=mockD1(sql);
let user={userId:'alice',email:'alice@example.test'};
const api=moduleAt('app/api/planner/route.ts',name=>name==='cloudflare:workers'?{env:{DB}}:name.includes('chatgpt-auth')?{getChatGPTUser:async()=>user}:lib);
const post=body=>api.POST(new Request('https://test/api/planner',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));
assert.equal((await post({action:'create',kind:'bill',name:'Rent',amount:1000,due:'2026-01-31',frequency:'monthly'})).status,200);
let items=await (await api.GET()).json();const bill=items[0];
user={userId:'bob',email:'bob@example.test'};assert.equal((await (await api.GET()).json()).length,0);assert.equal((await post({action:'pay',id:bill.id,due:bill.due})).status,404);
user={userId:'alice',email:'alice@example.test'};assert.equal((await post({action:'pay',id:bill.id,due:bill.due})).status,200);assert.equal((await post({action:'pay',id:bill.id,due:bill.due})).status,400);assert.equal(sql.prepare('SELECT COUNT(*) n FROM student_transactions').get().n,1);
assert.equal((await (await api.GET()).json())[0].due,'2026-02-28');
assert.equal((await post({action:'create',kind:'split',name:'Food',amount:1,people:'A, B, C',payer:'A'})).status,200);
items=await (await api.GET()).json();const split=items.find(x=>x.kind==='split');assert.equal((await post({action:'settle',id:split.id,person:'B'})).status,200);assert.equal((await post({action:'settle',id:split.id,person:'C'})).status,200);
const settled=(await (await api.GET()).json()).find(x=>x.kind==='split');assert.equal(settled.paid1,1);assert.equal(settled.paid2,1);
assert.equal((await post({action:'create',kind:'bill',name:'Invalid',amount:-1,due:'2026-02-30',frequency:'monthly'})).status,400);
assert.equal(JSON.stringify(lib.readCsv('\uFEFFDate,Amount\n2026-09-10,50')),JSON.stringify([['Date','Amount'],['2026-09-10','50']]));
assert.equal(lib.billReserve([{kind:'bill',due:'invalid-date',frequency:'monthly',amountPaise:100,anchorDay:1},{kind:'bill',due:'2026-09-01',frequency:'daily',amountPaise:100,anchorDay:1}],'2026-09-11'),0);
assert.equal(lib.splitShares({people:[],amountPaise:100}).length,0);
assert.equal((await api.POST(new Request('https://test/api/planner',{method:'POST',headers:{'content-type':'application/json'},body:'{bad json'}))).status,400);
user=null;assert.equal((await api.GET()).status,401);assert.equal((await post({action:'delete',id:split.id})).status,401);

// Finance API regression tests
const financeDb=mockD1(new DatabaseSync(':memory:'));
let financeUser={userId:'alice',email:'alice@example.test',displayName:'Alice',fullName:'Alice'};
const financeApi=moduleAt('app/api/finance/route.ts',name=>name==='cloudflare:workers'?{env:{DB:financeDb}}:name.includes('chatgpt-auth')?{getChatGPTUser:async()=>financeUser}:lib);
const financePost=body=>financeApi.POST(new Request('https://test/api/finance',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));
assert.equal((await financePost({action:'bulkTransactions',rows:'bad'})).status,400);
const bulkRes=await financePost({action:'bulkTransactions',rows:[null,'bad',[1],{description:'Metro card',amount:150,occurredOn:'2026-09-10',type:' Expense '}]});
assert.equal(bulkRes.status,200);
assert.deepEqual(await bulkRes.json(),{ok:true,imported:1,skipped:3});
assert.equal((await financePost({action:'transaction',description:'Stipend',amount:500,occurredOn:'2026-09-11',type:' Income '})).status,200);
assert.equal((await financePost({action:'deleteBudget',category:'  '})).status,400);
assert.equal((await financePost({action:'deleteGoal',goalId:'  '})).status,400);
assert.equal((await financePost({action:'accountDelete',id:''})).status,400);
assert.equal((await financePost({action:'deleteBudget',category:'Nonexistent'})).status,404);

// Admin API regression tests
const adminDb=mockD1(new DatabaseSync(':memory:'));
let adminUser={userId:'u1',email:'student@example.test',displayName:'Student',fullName:'Student'};
const adminEnv={DB:adminDb};
const adminApi=moduleAt('app/api/admin/route.ts',name=>name==='cloudflare:workers'?{env:adminEnv}:name.includes('chatgpt-auth')?{getChatGPTUser:async()=>adminUser}:lib);
assert.equal((await adminApi.GET(new Request('https://test/api/admin'))).status,403);
adminUser={userId:'admin1',email:'ap294105@gmail.com',displayName:'Admin',fullName:'Admin'};
assert.equal((await adminApi.GET(new Request('https://test/api/admin'))).status,200);
const adminCsvRes=await adminApi.GET(new Request('https://test/api/admin?format=csv'));
assert.equal(adminCsvRes.status,200);
assert.ok((await adminCsvRes.text()).startsWith('Student ID,Description,'));
assert.equal((await adminApi.POST(new Request('https://test/api/admin',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'setting',key:'retention_days',value:{nested:1}})}))).status,400);
assert.equal((await adminApi.POST(new Request('https://test/api/admin',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'setting',key:'retention_days',value:'365'})}))).status,200);
adminEnv.DB={prepare(){throw new Error('D1 unavailable');},async batch(){throw new Error('D1 unavailable');}};
const adminErrRes=await adminApi.GET(new Request('https://test/api/admin'));
assert.equal(adminErrRes.status,500);
const adminErrBody=await adminErrRes.json();
assert.equal(typeof adminErrBody.error,'string');
assert.ok(adminErrBody.error.length>0);

// Auth header and planner validation tests
let mockHeaders=new Map();
const authMod=moduleAt('app/chatgpt-auth.ts',name=>name==='next/headers'?{headers:async()=>({get:k=>mockHeaders.get(k)??null})}:name==='next/navigation'?{redirect:url=>{throw new Error('redirect:'+url);}}:{});
mockHeaders=new Map([['oai-authenticated-user-id','   '],['oai-authenticated-user-email','a@b.test']]);
assert.equal(await authMod.getChatGPTUser(),null);
mockHeaders=new Map([['oai-authenticated-user-id',' u1 '],['oai-authenticated-user-email',' u1@b.test '],['oai-authenticated-user-full-name','%20%20'],['oai-authenticated-user-full-name-encoding','percent-encoded-utf-8']]);
assert.equal(JSON.stringify(await authMod.getChatGPTUser()),JSON.stringify({userId:'u1',displayName:'u1@b.test',email:'u1@b.test',fullName:null}));
user={userId:'alice',email:'alice@example.test'};
assert.equal((await post({action:'delete',id:'  '})).status,400);
assert.equal((await post({action:'create',kind:'bill',name:'WiFi',amount:500,due:' 2026-03-15 ',frequency:'monthly'})).status,200);
console.log('Passed: calendar boundaries, CSV escaping, reserve totals, exact split rounding, persistence, per-user isolation, duplicate payment protection, settlements, validation, authentication.');
