"""Isolated local browser rehearsal for Stage 12B guided CMS and Documents.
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
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path=str(CHROME),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'])
   ctx=browser.new_context(viewport={'width':1440,'height':1000})
   ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith((base+'/', 'data:', 'blob:')) else route.abort())
   p=ctx.new_page();p.goto(base+'/admin/login',wait_until='domcontentloaded')
   p.locator('#admin-identifier').fill(prefix+'-finance');p.locator('#admin-password').fill(password)
   p.locator('form[data-login-form] button[type=submit]').click()
   p.get_by_role('button',name=re.compile('Use recovery code|Gunakan recovery code',re.I)).click()
   p.locator('#mfa-recovery-code').fill(role_codes['finance']);p.locator('form[data-login-form] button[type=submit]').click()
   p.wait_for_url(re.compile('/admin/dashboard'),timeout=30000)

   p.goto(base+'/admin/cms/projects',wait_until='domcontentloaded')
   p.get_by_role('button',name='From project',exact=True).click(timeout=30000)
   expect(p.get_by_role('dialog',name='Create linked case study draft')).to_be_visible()
   p.get_by_role('button',name='Source project',exact=True).click()
   p.get_by_role('option',name=re.compile('Synthetic finance project')).click()
   p.get_by_role('button',name='Create draft',exact=True).click()
   expect(p.get_by_role('dialog',name=re.compile('Edit: Synthetic finance project'))).to_be_visible(timeout=30000)
   p.screenshot(path=str(EVIDENCE/'linked-case-study-draft.png'),full_page=True)
   expect(p.get_by_role('dialog',name='Create linked case study draft')).to_have_count(0,timeout=30000)
   p.get_by_role('dialog',name=re.compile('Edit: Synthetic finance project')).get_by_role('button',name='Cancel',exact=True).click()
   p.goto(base+'/admin/documents',wait_until='domcontentloaded')
   p.get_by_role('button',name='Upload document',exact=True).first.click(timeout=30000)
   dialog=p.get_by_role('dialog',name='Upload document');expect(dialog).to_be_visible()
   p.locator('#documents-upload-title').fill('Synthetic project evidence')
   p.get_by_role('button',name='Category',exact=True).click()
   p.get_by_role('option',name='Deliverable',exact=True).click()
   p.get_by_role('button',name='Related entity',exact=True).click()
   p.get_by_role('option',name='Project',exact=True).click()
   p.get_by_role('button',name='Project record',exact=True).click()
   p.get_by_role('option',name='Synthetic finance project',exact=True).click()
   p.get_by_role('button',name='Continue',exact=True).click()
   dialog.locator('input[type=file]').set_input_files({'name':'synthetic-evidence.txt','mimeType':'text/plain','buffer':b'Synthetic test evidence only.'})
   p.screenshot(path=str(EVIDENCE/'guided-document-attachment.png'),full_page=True)
   p.get_by_role('button',name='Store document',exact=True).click()
   expect(dialog).to_have_count(0,timeout=30000)
   expect(p.get_by_role('row',name=re.compile('Synthetic project evidence'))).to_be_visible(timeout=20000)
   print('PASS: authorized project linked to private CMS draft; actual guided Documents upload bound to canonical project.',flush=True)
   ctx.close();browser.close()
 finally:
  for p,log in reversed(processes):
   try:os.killpg(p.pid,signal.SIGTERM);p.wait(timeout=5)
   except Exception:
    try:os.killpg(p.pid,signal.SIGKILL)
    except Exception:pass
   log.close()
