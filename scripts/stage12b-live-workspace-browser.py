"""Isolated local browser rehearsal for Stage 12B Personal Overview and Approval Center.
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
  role_codes={role:secrets.token_hex(8).upper() for role in ['sales','technical','people','cto','finance','creative','it','admin','exec']}
  env['ROLE_CODES']=json.dumps(role_codes)
  run_node("""import {postgresAuthRepository as a} from './server/postgres-repository.ts';import {preparePassword,generateMfaSecret,hashMfaRecoveryCode} from './server/auth.ts';import {ACCESS_PROFILES} from './src/lib/amsAccessPolicy.ts';const profiles={sales:'Sales Officer',technical:'Systems Engineer',people:'Chief People Officer',cto:'CTO',finance:'Head of Finance',creative:'Creative Staff',it:'IT Development Staff',admin:'AMS Administration',exec:'Executive Project'};for(const [alias,role] of Object.entries(profiles)){const id=process.env.FIXTURE_USER+'-'+alias,k=preparePassword(process.env.FIXTURE_PASSWORD);await a.createUser({id,name:'Synthetic '+role,username:id,email:id+'@example.test',...k,...ACCESS_PROFILES[role],role,businessRole:role,mfaEnabled:true,mfaSecret:generateMfaSecret(),mfaRecoveryCodeHashes:[hashMfaRecoveryCode(JSON.parse(process.env.ROLE_CODES)[alias])],status:'active',lastLogin:'',createdAt:new Date().toISOString()});}const {closePostgresPool}=await import('./server/postgres.ts');await closePostgresPool();""",env)

  run_node("""import {getPostgresPool,closePostgresPool} from './server/postgres.ts';const db=getPostgresPool(),p=process.env.FIXTURE_USER;await db.query("INSERT INTO projects(id,name,status,metadata,created_at,updated_at) VALUES($1,'Synthetic live project','in_progress',$2,NOW(),NOW())",[p+'-project',JSON.stringify({serviceCategory:'IT Development',teamMemberUserIds:[p+'-creative']})]);await closePostgresPool();""",env)
  with sync_playwright() as pw:
   browser=pw.chromium.launch(executable_path=str(CHROME),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--no-zygote'])
   def login(alias='',code=recovery):
    ctx=browser.new_context(viewport={'width':1440,'height':1000},device_scale_factor=1)
    ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith((base+'/', 'data:', 'blob:')) else route.abort())
    p=ctx.new_page();p.goto(base+'/admin/login',wait_until='domcontentloaded')
    p.locator('#admin-identifier').fill(prefix+alias);p.locator('#admin-password').fill(password)
    p.locator('form[data-login-form] button[type=submit]').click()
    p.get_by_role('button',name=re.compile('Use recovery code|Gunakan recovery code',re.I)).click()
    p.locator('#mfa-recovery-code').fill(code);p.locator('form[data-login-form] button[type=submit]').click()
    p.wait_for_url(re.compile('/admin/dashboard'),timeout=30000)
    return ctx,p
   creative,p=login('-creative',role_codes['creative'])
   it,q=login('-it',role_codes['it'])
   expect(p.get_by_text('Live',exact=True)).to_be_visible(timeout=30000)
   expect(q.get_by_text('Live',exact=True)).to_be_visible(timeout=30000)
   expect(p.get_by_role('heading',name='My priorities')).to_be_visible()
   expect(p.get_by_text('Synthetic live assignment',exact=True)).to_have_count(0)
   run_node("""import {getPostgresPool,closePostgresPool} from './server/postgres.ts';const db=getPostgresPool(),p=process.env.FIXTURE_USER;await db.query("INSERT INTO tasks(id,project_id,title,status,priority,assignee_user_id,due_date,created_at,updated_at) VALUES($1,$2,'Synthetic live assignment','todo','urgent',$3,current_date,NOW(),NOW())",[p+'-task',p+'-project',p+'-creative']);await closePostgresPool();""",env)
   expect(p.get_by_text('Synthetic live assignment',exact=True)).to_be_visible(timeout=20000)
   expect(q.get_by_text('Synthetic live assignment',exact=True)).to_have_count(0)
   expect(p.get_by_role('button',name=re.compile('Notifications:.*unread'))).to_be_visible(timeout=20000)
   p.get_by_role('button',name=re.compile('Notifications:.*unread')).click()
   expect(p.get_by_text('Task assigned',exact=True)).to_be_visible(timeout=15000)
   p.screenshot(path=str(EVIDENCE/'live-notification.png'),full_page=True)
   p.get_by_role('link',name='Open workspace: Task assigned',exact=True).click()
   expect(p.get_by_role('dialog',name='Synthetic live assignment')).to_be_visible(timeout=20000)
   p.get_by_role('dialog',name='Synthetic live assignment').get_by_role('button',name='Close drawer').click()
   p.get_by_role('link',name='Dashboard',exact=True).first.click()
   p.wait_for_url(re.compile('/admin/dashboard'),timeout=20000)
   expect(p.get_by_role('heading',name='My priorities')).to_be_visible(timeout=20000)
   expect(p.get_by_text('Synthetic live assignment',exact=True)).to_be_visible(timeout=20000)
   creative.set_offline(True)
   expect(p.get_by_text('Offline',exact=True)).to_be_visible(timeout=10000)
   run_node("""import {getPostgresPool,closePostgresPool} from './server/postgres.ts';const db=getPostgresPool(),p=process.env.FIXTURE_USER;await db.query("UPDATE tasks SET title='Recovered live assignment',updated_at=NOW() WHERE id=$1",[p+'-task']);await closePostgresPool();""",env)
   creative.set_offline(False)
   expect(p.get_by_text('Recovered live assignment',exact=True)).to_be_visible(timeout=30000)
   expect(p.get_by_text('Live',exact=True)).to_be_visible(timeout=30000)
   p.screenshot(path=str(EVIDENCE/'live-reconnected.png'),full_page=True)
   print('PASS: authenticated two-account live task, private notification, offline catch-up without manual refresh.',flush=True)
   creative.close();it.close()
   owner,r=login()
   maker,m=login('-finance',role_codes['finance'])
   expect(r.get_by_text('Live',exact=True)).to_be_visible(timeout=30000)
   expect(m.get_by_text('Live',exact=True)).to_be_visible(timeout=30000)
   run_node("""import {postgresExpenseRepository} from './server/postgres-expense-repository.ts';import {closePostgresPool} from './server/postgres.ts';const p=process.env.FIXTURE_USER;await postgresExpenseRepository.create({id:p+'-expense',recordedByUserId:p+'-finance',description:'Synthetic incoming live expense',type:'OpEx',category:'Software & Cloud',amount:1000,currency:'IDR',date:'2026-12-31',evidenceReference:'Synthetic approval evidence'});await closePostgresPool();""",env)
   expect(r.get_by_text('Synthetic incoming live expense',exact=True)).to_be_visible(timeout=20000)
   expect(m.get_by_text('Synthetic incoming live expense',exact=True)).to_be_visible(timeout=20000)
   expect(r.get_by_role('button',name=re.compile('Notifications:.*unread'))).to_be_visible(timeout=20000)
   r.get_by_role('button',name=re.compile('Notifications:.*unread')).click()
   r.get_by_role('link',name='Open workspace: Finance review required',exact=True).click(timeout=20000)
   dlg=r.get_by_role('dialog',name='Review Finance record')
   dlg.get_by_label('Decision reason').fill('Synthetic approved from live queue')
   dlg.get_by_role('button',name='Approve expense',exact=True).click()
   expect(dlg).to_have_count(0,timeout=30000)
   expect(m.get_by_role('heading',name='Recent review outcomes')).to_be_visible(timeout=20000)
   expect(m.get_by_text('Synthetic incoming live expense',exact=True)).to_be_visible(timeout=20000)
   print('PASS: owner and Finance maker synchronized actual approval/outcome without reload.',flush=True)
   owner.close();maker.close();browser.close()
 finally:
  for p,log in reversed(processes):
   try:os.killpg(p.pid,signal.SIGTERM);p.wait(timeout=5)
   except Exception:
    try:os.killpg(p.pid,signal.SIGKILL)
    except Exception:pass
   log.close()
