"""Isolated local browser rehearsal for Stage 12B guided Finance settlement.
No production URL, browser profile, staff credentials or network calls.
"""
import os, pathlib, subprocess, socket, secrets, time, tempfile, json, re, signal, urllib.request
from playwright.sync_api import sync_playwright, expect
ROOT=pathlib.Path(__file__).resolve().parents[1]
PG=pathlib.Path(os.environ['PG_TEST_BIN_DIR']).resolve()
CHROME=pathlib.Path(os.environ['CHROMIUM_TEST_EXECUTABLE']).resolve()
EVIDENCE=pathlib.Path(os.environ['KAPITECH_E2E_EVIDENCE_DIR']).resolve();EVIDENCE.mkdir(parents=True,exist_ok=True)
def port():
 with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]
pgport,appport=port(),port();base=f'http://127.0.0.1:{appport}'
prefix='rbac-'+secrets.token_hex(5);password='Synthetic-'+secrets.token_hex(12);recovery=secrets.token_hex(8).upper()
processes=[]
def run_node(code,env):
 return subprocess.run(['node','--import','tsx','--input-type=module','-e',code],cwd=ROOT,env=env,check=True,capture_output=True,text=True).stdout
def launch(name,args,env):
 log=open(EVIDENCE/(name+'.log'),'w');p=subprocess.Popen(args,cwd=ROOT,env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True);processes.append((p,log))
def wait(fn):
 for i in range(240):
  try:
   if fn():return
  except Exception:pass
  time.sleep(.25)
 raise AssertionError('Loopback service not ready')
with tempfile.TemporaryDirectory(prefix='ams-rbac-') as tmp:
 try:
  env={**os.environ,'NODE_ENV':'test','LD_LIBRARY_PATH':str(PG.parent/'lib'),'PORT':str(appport),'KAPITECH_DATA_DIR':tmp+'/data','KAPITECH_POSTGRES_URL':f'postgresql://postgres@127.0.0.1:{pgport}/ams_rbac_test','KAPITECH_POSTGRES_SSL':'disable','KAPITECH_DATA_SOURCE':'postgres','KAPITECH_DOCUMENT_STORAGE_PROVIDER':'local','KAPITECH_DATA_ENCRYPTION_KEY':secrets.token_hex(32),'KAPITECH_FINANCE_APPROVAL_OWNER_ID':prefix,'FIXTURE_USER':prefix,'FIXTURE_PASSWORD':password,'FIXTURE_RECOVERY':recovery}
  subprocess.run([str(PG/'initdb'),'-D',tmp+'/pg','--no-locale','--encoding=UTF8','--auth=trust','-U','postgres'],env=env,check=True,capture_output=True)
  launch('postgres',[str(PG/'postgres'),'-D',tmp+'/pg','-h','127.0.0.1','-p',str(pgport),'-c','unix_socket_directories='],env)
  wait(lambda:socket.create_connection(('127.0.0.1',pgport),timeout=1).close() is None)
  run_node(f"import pg from 'pg';const c=new pg.Client('postgresql://postgres@127.0.0.1:{pgport}/postgres');await c.connect();await c.query('CREATE DATABASE ams_rbac_test');await c.end();",env)
  launch('ams',['node','--import','tsx','server.ts'],env)
  wait(lambda:urllib.request.urlopen(base+'/api/health/ready',timeout=1).status==200)
  run_node("""import {postgresAuthRepository as a} from './server/postgres-repository.ts';import {preparePassword,generateMfaSecret,hashMfaRecoveryCode} from './server/auth.ts';import {ACCESS_PROFILES} from './src/lib/amsAccessPolicy.ts';const id=process.env.FIXTURE_USER,k=preparePassword(process.env.FIXTURE_PASSWORD);await a.createUser({id,name:'Synthetic CEO',username:id,email:id+'@example.test',...k,...ACCESS_PROFILES.CEO,role:'CEO',businessRole:'CEO',mfaEnabled:true,mfaSecret:generateMfaSecret(),mfaRecoveryCodeHashes:[hashMfaRecoveryCode(process.env.FIXTURE_RECOVERY)],status:'active',lastLogin:'',createdAt:new Date().toISOString()});const {closePostgresPool}=await import('./server/postgres.ts');await closePostgresPool();""",env)
  role_codes={role:secrets.token_hex(8).upper() for role in ['sales','technical','people','cto','finance']}
  env['ROLE_CODES']=json.dumps(role_codes)
  run_node("""import {postgresAuthRepository as a} from './server/postgres-repository.ts';import {preparePassword,generateMfaSecret,hashMfaRecoveryCode} from './server/auth.ts';import {ACCESS_PROFILES} from './src/lib/amsAccessPolicy.ts';const profiles={sales:'Sales Officer',technical:'Systems Engineer',people:'Chief People Officer',cto:'CTO',finance:'Head of Finance'};for(const [alias,role] of Object.entries(profiles)){const id=process.env.FIXTURE_USER+'-'+alias,k=preparePassword(process.env.FIXTURE_PASSWORD);await a.createUser({id,name:'Synthetic '+role,username:id,email:id+'@example.test',...k,...ACCESS_PROFILES[role],role,businessRole:role,mfaEnabled:true,mfaSecret:generateMfaSecret(),mfaRecoveryCodeHashes:[hashMfaRecoveryCode(JSON.parse(process.env.ROLE_CODES)[alias])],status:'active',lastLogin:'',createdAt:new Date().toISOString()});}const {closePostgresPool}=await import('./server/postgres.ts');await closePostgresPool();""",env)


  run_node("""import {getPostgresPool,closePostgresPool} from './server/postgres.ts';const db=getPostgresPool(),p=process.env.FIXTURE_USER,member=p+'-finance';await db.query("INSERT INTO clients(id,name,company,email) VALUES($1,'Synthetic client','Synthetic Finance company','synthetic@example.test')",[p+'-client']);await db.query("INSERT INTO projects(id,name,status,client_id,metadata,created_at,updated_at) VALUES($1,'Synthetic finance project','planning',$2,$3,NOW(),NOW())",[p+'-project',p+'-client',JSON.stringify({executionPlanVersion:1,teamLeadUserId:p,teamMemberUserIds:[member],milestones:[]})]);await closePostgresPool();""",env)

  run_node("""import {getPostgresPool,closePostgresPool} from './server/postgres.ts';import {postgresInvoiceRepository as invoices} from './server/postgres-invoice-repository.ts';import {postgresExpenseRepository as expenses} from './server/postgres-expense-repository.ts';const db=getPostgresPool(),p=process.env.FIXTURE_USER,member=p+'-finance',day=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Jakarta'}).format(new Date()),now=new Date().toISOString();await invoices.create({id:p+'-invoice',invoiceNumber:'INV-SYNTHETIC-SETTLEMENT',clientId:p+'-client',clientName:'Synthetic client',clientCompany:'Synthetic Finance company',projectId:p+'-project',type:'invoice',items:[{id:p+'-line',description:'Synthetic invoice line',quantity:1,unitPrice:100000,amount:100000}],subtotal:100000,discountPercent:0,discountAmount:0,taxPercent:0,taxAmount:0,total:100000,currency:'IDR',status:'sent',issueDate:day,dueDate:day,createdAt:now,updatedAt:now});await expenses.create({id:p+'-expense',recordedByUserId:member,description:'Synthetic approved expense',type:'OpEx',category:'Software & Cloud',amount:20000,currency:'IDR',date:day,projectId:p+'-project',evidenceReference:'Synthetic evidence'});await expenses.approve(p+'-expense',p,1,'Synthetic approval');await closePostgresPool();""",env)
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path=str(CHROME),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'])
   ctx=browser.new_context(viewport={'width':1440,'height':1000})
   ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith((base+'/', 'data:', 'blob:')) else route.abort())
   p=ctx.new_page();requests=[];limited=[]
   p.on('request',lambda r:requests.append(r.url) if '/api/' in r.url else None)
   p.on('response',lambda r:limited.append(r.url) if r.status==429 else None)
   p.goto(base+'/admin/login',wait_until='domcontentloaded')
   p.locator('#admin-identifier').fill(prefix+'-finance');p.locator('#admin-password').fill(password)
   p.locator('form[data-login-form] button[type=submit]').click()
   p.get_by_role('button',name=re.compile('Use recovery code|Gunakan recovery code',re.I)).click()
   p.locator('#mfa-recovery-code').fill(role_codes['finance']);p.locator('form[data-login-form] button[type=submit]').click()
   p.wait_for_url(re.compile('/admin/dashboard'),timeout=30000)
   p.goto(base+'/admin/finance?tab=revenue',wait_until='domcontentloaded')
   p.get_by_role('button',name='Record payment for INV-SYNTHETIC-SETTLEMENT',exact=True).click(timeout=30000)
   pay=p.get_by_role('dialog',name='Record payment',exact=True);expect(pay).to_be_visible()
   p.locator('#finance-payment-amount').fill('10000')
   p.locator('#finance-payment-reference').fill('SYNTHETIC-RECEIPT')
   # Concurrent canonical change during an unsaved form must not replace input.
   run_node("import {getPostgresPool,closePostgresPool} from './server/postgres.ts';const db=getPostgresPool();await db.query(\"UPDATE expenses SET description='Synthetic approved expense updated' WHERE id=$1\",[process.env.FIXTURE_USER+'-expense']);await closePostgresPool();",env)
   p.wait_for_timeout(2500)
   expect(p.locator('#finance-payment-amount')).to_have_value('10000')
   expect(p.locator('#finance-payment-reference')).to_have_value('SYNTHETIC-RECEIPT')
   p.get_by_role('button',name='Continue',exact=True).click()
   p.screenshot(path=str(EVIDENCE/'invoice-receipt-review.png'),full_page=True)
   p.get_by_role('button',name='Record payment',exact=True).click()
   expect(pay).to_have_count(0,timeout=30000)
   # Batch 6 must sustain immediate worksheet navigation under unchanged API limits.
   p.goto(base+'/admin/finance?tab=expenses',wait_until='domcontentloaded')
   p.get_by_role('row',name=re.compile('Synthetic approved expense')).get_by_role('button',name=re.compile('Synthetic approved expense')).click(timeout=30000)
   p.get_by_role('button',name='Record payment',exact=True).last.click(timeout=20000)
   settle=p.get_by_role('dialog',name='Record expense payment');expect(settle).to_be_visible()
   p.locator('#finance-expense-settlement-amount').fill('5000')
   p.locator('#finance-expense-settlement-reference').fill('SYNTHETIC-SETTLEMENT')
   p.get_by_role('button',name='Continue',exact=True).click()
   p.screenshot(path=str(EVIDENCE/'expense-payment-review.png'),full_page=True)
   p.get_by_role('button',name='Record payment',exact=True).last.click()
   expect(settle).to_have_count(0,timeout=30000)
   result=run_node("""import {getPostgresPool,closePostgresPool} from './server/postgres.ts';const p=process.env.FIXTURE_USER,db=getPostgresPool();console.log(JSON.stringify({invoice:(await db.query('SELECT amount_paid FROM invoices WHERE id=$1',[p+'-invoice'])).rows[0],expense:(await db.query("SELECT COALESCE((SELECT sum((x->>'amount')::numeric) FROM jsonb_array_elements(COALESCE(metadata->'payments','[]'::jsonb)) x),0) AS amount_paid FROM expenses WHERE id=$1",[p+'-expense'])).rows[0]}));await closePostgresPool();""",env)
   totals=json.loads(result.strip().splitlines()[-1]);assert float(totals['invoice']['amount_paid'])==10000;assert float(totals['expense']['amount_paid'])==5000
   assert not limited,limited
   print('Actual API requests: '+str(len(requests))+'; rate limited: '+str(len(limited)),flush=True)
   print('PASS: real authenticated two-step invoice receipt and approved expense payment, canonical amounts 10000 and 5000, no bank calls.',flush=True)
   ctx.close();browser.close()
 finally:
  for p,log in reversed(processes):
   try:os.killpg(p.pid,signal.SIGTERM);p.wait(timeout=5)
   except Exception:
    try:os.killpg(p.pid,signal.SIGKILL)
    except Exception:pass
   log.close()
