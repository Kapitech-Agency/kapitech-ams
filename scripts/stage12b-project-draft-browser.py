"""Isolated local browser rehearsal for Stage 12B guided Project draft.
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
  role_codes={role:secrets.token_hex(8).upper() for role in ['sales','technical','people','cto']}
  env['ROLE_CODES']=json.dumps(role_codes)
  run_node("""import {postgresAuthRepository as a} from './server/postgres-repository.ts';import {preparePassword,generateMfaSecret,hashMfaRecoveryCode} from './server/auth.ts';import {ACCESS_PROFILES} from './src/lib/amsAccessPolicy.ts';const profiles={sales:'Sales Officer',technical:'Systems Engineer',people:'Chief People Officer',cto:'CTO'};for(const [alias,role] of Object.entries(profiles)){const id=process.env.FIXTURE_USER+'-'+alias,k=preparePassword(process.env.FIXTURE_PASSWORD);await a.createUser({id,name:'Synthetic '+role,username:id,email:id+'@example.test',...k,...ACCESS_PROFILES[role],role,businessRole:role,mfaEnabled:true,mfaSecret:generateMfaSecret(),mfaRecoveryCodeHashes:[hashMfaRecoveryCode(JSON.parse(process.env.ROLE_CODES)[alias])],status:'active',lastLogin:'',createdAt:new Date().toISOString()});}const {closePostgresPool}=await import('./server/postgres.ts');await closePostgresPool();""",env)


  run_node("""import {getPostgresPool,closePostgresPool} from './server/postgres.ts';await getPostgresPool().query("INSERT INTO clients(id,name,company,email) VALUES($1,$2,$3,$4)",[process.env.FIXTURE_USER+'-client','Synthetic client contact','Synthetic guided client','synthetic@example.test']);await closePostgresPool();""",env)
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path=str(CHROME),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'])
   ctx=browser.new_context(viewport={'width':1440,'height':1000},device_scale_factor=1)
   ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith((base+'/', 'data:', 'blob:')) else route.abort())
   p=ctx.new_page();p.goto(base+'/admin/login',wait_until='domcontentloaded')
   p.locator('#admin-identifier').fill(prefix);p.locator('#admin-password').fill(password)
   p.locator('form[data-login-form] button[type=submit]').click()
   p.get_by_role('button',name=re.compile('Use recovery code|Gunakan recovery code',re.I)).click()
   p.locator('#mfa-recovery-code').fill(recovery);p.locator('form[data-login-form] button[type=submit]').click()
   p.wait_for_url(re.compile('/admin/dashboard'),timeout=30000)
   p.goto(base+'/admin/projects?projects=overview',wait_until='domcontentloaded')
   new=p.get_by_role('button',name=re.compile('New project',re.I)).first
   new.click(timeout=30000)
   expect(p.get_by_role('dialog',name='New project')).to_be_visible(timeout=20000)
   p.get_by_role('button',name='Continue',exact=True).click()
   expect(p.get_by_text('Choose the canonical client, project name and service category.',exact=True)).to_be_visible()
   p.get_by_label('Project name',exact=True).fill('Synthetic incomplete planning')
   p.get_by_role('button',name='Save draft & close',exact=True).click()
   expect(p.get_by_role('dialog',name='New project')).to_have_count(0,timeout=20000)
   assert not p.get_by_text('Synthetic incomplete planning',exact=True).is_visible()
   new.click()
   p.get_by_role('button',name=re.compile('Synthetic incomplete planning')).click(timeout=20000)
   expect(p.get_by_label('Project name',exact=True)).to_have_value('Synthetic incomplete planning')
   p.get_by_role('button',name='Existing client',exact=True).click()
   p.get_by_role('option',name='Synthetic guided client',exact=True).click()
   p.get_by_role('button',name='Service category',exact=True).click()
   p.get_by_role('option',name='Creative',exact=True).click()
   p.get_by_role('button',name='Continue',exact=True).click()
   p.get_by_label('Scope and purpose',exact=True).fill('Synthetic agreed scope')
   p.get_by_label('Expected deliverables',exact=True).fill('Synthetic deliverables')
   p.get_by_role('button',name='Continue',exact=True).click()
   p.get_by_role('button',name='Project owner',exact=True).click()
   p.get_by_role('option',name='Synthetic CEO',exact=True).click()
   for label in ['Start date','Deadline']:
    p.get_by_role('button',name=label,exact=True).click()
    p.get_by_role('button',name='Today',exact=True).click()
   p.get_by_label('Resource needs',exact=True).fill('One Creative contributor')
   p.get_by_role('button',name='Continue',exact=True).click()
   p.get_by_label('Planning budget (IDR)',exact=True).fill('1000000')
   p.screenshot(path=str(EVIDENCE/'guided-project-review.png'),full_page=True)
   p.get_by_role('button',name='Create planning project',exact=True).click()
   expect(p.get_by_role('dialog',name='New project')).to_have_count(0,timeout=20000)
   p.goto(base+'/admin/projects?projects=all',wait_until='domcontentloaded')
   expect(p.get_by_text('Synthetic incomplete planning',exact=True).first).to_be_visible(timeout=30000)
   p.screenshot(path=str(EVIDENCE/'submitted-project-registry.png'),full_page=True)
   print('PASS: incomplete save, resumed draft, required validation, 4-step guided form and canonical planning project in registry',flush=True)
   ctx.close();browser.close()
 finally:
  for p,log in reversed(processes):
   try:os.killpg(p.pid,signal.SIGTERM);p.wait(timeout=5)
   except Exception:
    try:os.killpg(p.pid,signal.SIGKILL)
    except Exception:pass
   log.close()
