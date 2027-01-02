/** Standalone UAT only. Never import into production routes. */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {assertSyntheticDatabaseUrl} from '../server/synthetic-recovery-archive.ts';
import {ACCESS_PROFILES,type BusinessRole} from '../src/lib/amsAccessPolicy.ts';

async function main(){
 if(process.env.NODE_ENV!=='test'||process.env.KAPITECH_UAT_MODE!=='isolated')throw Error('UAT_ISOLATED_TEST_ONLY');
 const target=assertSyntheticDatabaseUrl(process.env.KAPITECH_POSTGRES_URL||'');
 if(!/^\/ams_uat_[a-f0-9]+_test$/.test(target.pathname)||target.hostname!=='127.0.0.1'||!target.port||target.port==='5432')throw Error('UAT_DATABASE_NOT_ISOLATED');
 const root=path.resolve(process.env.KAPITECH_UAT_ROOT||'');
 if(!(await fs.readFile(path.join(root,'ISOLATED-UAT-MARKER'),'utf8')).startsWith('KAPITECH-SYNTHETIC-UAT:'))throw Error('UAT_WORKSPACE_NOT_VERIFIED');
 const {getPostgresPool,closePostgresPool}=await import('../server/postgres.ts');
 const {postgresAuthRepository:auth}=await import('../server/postgres-repository.ts');
 const {preparePassword,generateMfaSecret,hashMfaRecoveryCode}=await import('../server/auth.ts');
 const {postgresExpenseRepository}=await import('../server/postgres-expense-repository.ts');
 const db=getPostgresPool();
 try{
  if(Number((await db.query('SELECT count(*) AS n FROM users')).rows[0].n)!==0)throw Error('UAT_DATABASE_ALREADY_HAS_USERS');
  const prefix=process.env.KAPITECH_FINANCE_APPROVAL_OWNER_ID||'';
  if(!/^uat-[a-f0-9]+$/.test(prefix))throw Error('UAT_OWNER_INVALID');
  const roles:Record<string,BusinessRole>={ceo:'CEO',admin:'AMS Administration',exec:'Executive Project',cto:'CTO',finance:'Head of Finance',people:'Chief People Officer',sales:'Sales Officer',sales2:'Sales Officer',creative:'Creative Staff',it:'IT Development Staff',technical:'Systems Engineer'};
  const accounts=[];
  const id=(alias:string)=>alias==='ceo'?prefix:prefix+'-'+alias;
  for(const [alias,role] of Object.entries(roles)){
   const username='uat-'+alias,password='Synthetic-'+crypto.randomBytes(12).toString('hex'),codes=Array.from({length:8},()=>crypto.randomBytes(8).toString('hex').toUpperCase());
   await auth.createUser({id:id(alias),name:'UAT '+role+(alias==='sales2'?' 2':''),username,email:username+'@example.test',...preparePassword(password),...ACCESS_PROFILES[role],role,businessRole:role,mfaEnabled:true,mfaSecret:generateMfaSecret(),mfaRecoveryCodeHashes:codes.map(hashMfaRecoveryCode),status:'active',lastLogin:'',createdAt:new Date().toISOString()});
   accounts.push({role,username,password,recoveryCodes:codes});
  }
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  await db.query("INSERT INTO clients(id,name) VALUES($1,'UAT Synthetic Client')",[prefix+'-client']);
  await db.query("INSERT INTO projects(id,client_id,name,status,end_date,metadata,created_at,updated_at) VALUES($1,$2,'UAT Synthetic service project','in_progress',$3,$4,NOW(),NOW())",[prefix+'-project',prefix+'-client',day,JSON.stringify({serviceCategory:'IT Development',teamMemberUserIds:[id('finance'),id('creative'),id('it')]})]);
  if(process.env.KAPITECH_UAT_ALLOCATION_FIXTURES==='1')await db.query("INSERT INTO projects(id,client_id,name,status,start_date,end_date,metadata,created_at,updated_at) VALUES($1,$2,'UAT Synthetic allocation project','planning',$3,$3,$4,NOW(),NOW())",[prefix+'-allocation-project',prefix+'-client',day,JSON.stringify({serviceCategory:'IT Development'})]);
  for(const alias of ['creative','it'])await db.query("INSERT INTO tasks(id,project_id,title,status,priority,assignee_user_id,due_date,created_at,updated_at) VALUES($1,$2,$3,'todo','high',$4,$5,NOW(),NOW())",[prefix+'-task-'+alias,prefix+'-project','UAT '+alias+' assigned work',id(alias),day]);
  for(const alias of ['sales','sales2'])await db.query("INSERT INTO leads(id,full_name,email,message,status,sales_owner_user_id,metadata,created_at,updated_at) VALUES($1,$2,$3,'Synthetic inquiry only','new',$4,$5,NOW(),NOW())",[prefix+'-lead-'+alias,'UAT prospect for '+alias,alias+'@example.test',id(alias),JSON.stringify({type:'inquiry',priority:'urgent'})]);
  await db.query("INSERT INTO resource_allocation_directives(id,project_id,requester_id,assignee_id,expected_project_version,allocations) SELECT $1,id,$2,$3,updated_at,'[]'::jsonb FROM projects WHERE id=$4",[prefix+'-directive',id('exec'),id('people'),prefix+'-project']);
  for(const mode of ['return','approve'])await postgresExpenseRepository.create({id:prefix+'-expense-'+mode,recordedByUserId:id('finance'),description:'UAT synthetic expense '+mode,type:'OpEx',category:'Software & Cloud',amount:1000,currency:'IDR',date:day,evidenceReference:'Synthetic fixture only'});
  // Optional separate recorded-history fixture for U015/U016; never seeded in a production runtime.
  if(process.env.KAPITECH_UAT_KPI_FIXTURES==='1'){
   const [year,month]=day.split('-').map(Number);
   const period=(offset:number)=>new Date(Date.UTC(year,month-1+offset,12)).toISOString().slice(0,10);
   for(const [label,amount,currency,date,approve] of [['prior',50000000,'IDR',period(-2),true],['current',60000000,'IDR',period(-1),true],['draft',999000000,'IDR',period(-1),false],['usd',500,'USD',period(-1),true]] as const){
    const e=await postgresExpenseRepository.create({id:prefix+'-kpi-'+label,recordedByUserId:id('finance'),description:'UAT KPI '+label,type:'OpEx',category:'Software & Cloud',amount,currency,date,evidenceReference:'Synthetic UAT KPI evidence'});
    if(approve)await postgresExpenseRepository.approve(e.id,id('ceo'),e.version,'Synthetic UAT KPI evidence');
   }
   console.log(JSON.stringify({fixture:'U015/U016',prior:period(-2),current:period(-1),IDR:[50000000,60000000],USD:500,unapprovedExcluded:true}));
  }
  if(process.env.KAPITECH_UAT_REMAINING_FIXTURES==='1'){
   const projectId=prefix+'-managed',milestoneId=prefix+'-managed-milestone',prerequisite=prefix+'-prerequisite';
   const team=['exec','cto','finance','creative','it','people'];
   await db.query("INSERT INTO projects(id,client_id,name,description,status,owner,start_date,end_date,metadata,created_at,updated_at) VALUES($1,$2,'UAT Managed dependency project','Synthetic scope','in_progress',$3,$4,$4,$5,NOW(),NOW())",[projectId,prefix+'-client',id('exec'),day,JSON.stringify({executionPlanVersion:1,serviceCategory:'IT Development',teamLeadUserId:id('exec'),teamLead:'UAT Executive Project',teamMemberUserIds:team.map(id),teamMembers:team.map(alias=>'UAT '+roles[alias]),milestones:[{id:milestoneId,title:'Synthetic dependency milestone',dueDate:day,completed:false}]})]);
   for(const row of [{id:prerequisite,title:'UAT prerequisite task',deps:[]},{id:prefix+'-dependent',title:'UAT blocked dependent task',deps:[prerequisite]}])await db.query("INSERT INTO tasks(id,project_id,title,status,priority,assignee_user_id,due_date,metadata,created_at,updated_at) VALUES($1,$2,$3,'todo','high',$4,$5,$6,NOW(),NOW())",[row.id,projectId,row.title,id('it'),day,JSON.stringify({executionVersion:1,milestoneId,dependencyIds:row.deps})]);
   for(let i=1;i<=53;i++){const key=String(i).padStart(3,'0');await db.query("INSERT INTO clients(id,name,company,email,status) VALUES($1,$2,$3,$4,'active')",[prefix+'-paging-'+key,'UAT Paging Contact '+key+' With A Deliberately Long Name For Responsive Register Testing','UAT Paging Company '+key+' International Creative And Technology Development Agency', 'uat-paging-'+key+'@example.test']);}
   console.log(JSON.stringify({fixture:'U043/U045/U086',managedDependencyTasks:2,team:team.length,longClientAccounts:53}));
  }
  await fs.writeFile(path.join(root,'UAT-ACCOUNTS.json'),JSON.stringify({synthetic:true,warning:'For this disposable UAT session only. Never reuse in production. Every recovery code is one-time.',accounts},null,2),{flag:'wx',mode:0o600});
  console.log(JSON.stringify({status:'synthetic-seeded',accounts:accounts.length,project:1,tasks:2,leads:2,expenses:2,productionReady:false}));
 }finally{await closePostgresPool();}
}
main().catch(e=>{console.error('Synthetic UAT seed failed:',String(e instanceof Error?e.message:e).slice(0,180));process.exitCode=1;});
