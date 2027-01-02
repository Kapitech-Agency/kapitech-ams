"""Isolated local browser rehearsal for the new role-management drawer.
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
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path=str(CHROME),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'])
   ctx=browser.new_context(viewport={'width':1440,'height':1000},device_scale_factor=1)
   ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith((base+'/', 'data:', 'blob:')) else route.abort())
   page=ctx.new_page();page.goto(base+'/admin/login',wait_until='domcontentloaded')
   page.locator('#admin-identifier').fill(prefix);page.locator('#admin-password').fill(password)
   page.locator('form[data-login-form] button[type=submit]').click()
   page.get_by_role('button',name=re.compile('Use recovery code|Gunakan recovery code',re.I)).click()
   page.locator('#mfa-recovery-code').fill(recovery);page.locator('form[data-login-form] button[type=submit]').click()
   page.wait_for_url(re.compile('/admin/dashboard'),timeout=30000)
   page.goto(base+'/admin/settings?tab=security',wait_until='domcontentloaded')
   expect(page.get_by_role('row',name=re.compile('Synthetic CTO'))).to_be_visible(timeout=30000)
   page.get_by_role('button',name='Add Account',exact=True).click(timeout=30000)
   expect(page.get_by_role('button',name='Access level')).to_be_visible()
   expect(page.get_by_role('button',name='Business role')).to_be_visible()
   page.get_by_role('button',name='Access level').click()
   page.get_by_text('Admin',exact=True).last.click()
   page.get_by_role('button',name='Business role').click()
   expect(page.get_by_text('Executive Project',exact=True).last).to_be_visible()
   page.get_by_text('Executive Project',exact=True).last.click()
   expect(page.locator('[data-ams-slug="settings-add-account-form"]')).not_to_contain_text('Tier 1')
   page.screenshot(path=str(EVIDENCE/'rbac-drawer.png'),full_page=True)
   page.get_by_placeholder('Enter full name').fill('Synthetic operations account')
   page.get_by_placeholder('Enter username').fill(prefix+'-operations')
   page.get_by_placeholder('name@company.com').fill(prefix+'-operations@example.test')
   page.get_by_role('button',name='Create account',exact=True).click()
   opsrow=page.get_by_role('row',name=re.compile('Synthetic operations account'));opsrow.get_by_role('button',name='Edit access',exact=True).wait_for(timeout=30000)
   opsrow.get_by_role('button',name='Edit access',exact=True).click()
   expect(page.get_by_role('button',name='Save access')).to_be_disabled()
   page.get_by_role('button',name='Access level').click()
   page.get_by_text('Staff',exact=True).last.click()
   page.get_by_role('button',name='Business role').click()
   page.get_by_text('IT Development Staff',exact=True).last.click()
   page.get_by_text('I reviewed the selected access level and business role.',exact=True).click()
   page.get_by_role('button',name='Save access',exact=True).click()
   expect(page.get_by_text('Access profile updated. Existing sessions were revoked.',exact=True).first).to_be_visible(timeout=30000)
   expect(page.get_by_role('cell',name='IT Development Staff Staff',exact=True)).to_be_visible()
   print('PASS: actual authenticated owner browser, role drawer, create and reviewed policy edit',flush=True)
   for alias,title in [('sales','My priorities'),('technical','Technical Overview'),('people','My priorities'),('cto','My priorities')]:
    c=browser.new_context(viewport={'width':1440,'height':1000})
    c.route('**/*',lambda route:route.continue_() if route.request.url.startswith((base+'/', 'data:', 'blob:')) else route.abort())
    p=c.new_page();p.goto(base+'/admin/login',wait_until='domcontentloaded')
    p.locator('#admin-identifier').fill(prefix+'-'+alias);p.locator('#admin-password').fill(password)
    p.locator('form[data-login-form] button[type=submit]').click()
    p.get_by_role('button',name=re.compile('Use recovery code|Gunakan recovery code',re.I)).click()
    p.locator('#mfa-recovery-code').fill(role_codes[alias]);p.locator('form[data-login-form] button[type=submit]').click()
    if alias=='people':
     expect(p.get_by_role('heading',name=title,exact=True)).to_be_visible(timeout=30000)
     p.goto(base+'/admin/team',wait_until='domcontentloaded')
     expect(p.get_by_text('Synthetic Sales Officer',exact=True).first).to_be_visible(timeout=30000)
     assert p.get_by_role('button',name=re.compile('Allocate')).count()==0
    elif alias in ('sales','technical'):
     expect(p.get_by_role('heading',name=title,exact=True)).to_be_visible(timeout=30000)
     p.goto(base+'/admin/finance',wait_until='domcontentloaded')
     expect(p.get_by_role('heading',name=title,exact=True)).to_be_visible(timeout=30000)
    else:
     p.goto(base+'/admin/finance',wait_until='domcontentloaded')
     expect(p.get_by_role('button',name=re.compile('New invoice|Create invoice'))).to_have_count(0,timeout=30000)
     p.goto(base+'/admin/settings?tab=security',wait_until='domcontentloaded')
     p.wait_for_url(re.compile('/admin/dashboard'),timeout=30000)
    print('PASS: scoped role browser '+alias,flush=True)
    c.close()
   browser.close()
 finally:
  for p,log in reversed(processes):
   try:os.killpg(p.pid,signal.SIGTERM);p.wait(timeout=5)
   except Exception:
    try:os.killpg(p.pid,signal.SIGKILL)
    except Exception:pass
   log.close()
