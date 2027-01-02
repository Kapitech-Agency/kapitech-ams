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

  run_node("""import {getPostgresPool,closePostgresPool} from './server/postgres.ts';import {postgresExpenseRepository} from './server/postgres-expense-repository.ts';const db=getPostgresPool(),p=process.env.FIXTURE_USER,day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());await db.query("INSERT INTO projects(id,name,status,end_date,metadata,created_at,updated_at) VALUES($1,'Synthetic service project','in_progress',$2,$3,NOW(),NOW())",[p+'-project',day,JSON.stringify({serviceCategory:'IT Development',teamMemberUserIds:[p+'-finance',p+'-creative',p+'-it']})]);for(const alias of ['creative','it'])await db.query("INSERT INTO tasks(id,project_id,title,status,priority,assignee_user_id,due_date,created_at,updated_at) VALUES($1,$2,$3,'todo','high',$4,$5,NOW(),NOW())",[p+'-task-'+alias,p+'-project','Synthetic '+alias+' work',p+'-'+alias,day]);await db.query("INSERT INTO leads(id,full_name,email,message,status,sales_owner_user_id,metadata,created_at,updated_at) VALUES($1,'Synthetic sales prospect','test@example.test','Synthetic','new',$2,$3,NOW(),NOW())",[p+'-lead',p+'-sales',JSON.stringify({type:'inquiry',priority:'urgent'})]);await db.query("INSERT INTO resource_allocation_directives(id,project_id,requester_id,assignee_id,expected_project_version,allocations) SELECT $1,id,$2,$3,updated_at,'[]'::jsonb FROM projects WHERE id=$4",[p+'-directive',p+'-exec',p+'-people',p+'-project']);for(const mode of ['return','approve'])await postgresExpenseRepository.create({id:p+'-expense-'+mode,recordedByUserId:p+'-finance',description:'Synthetic expense '+mode,type:'OpEx',category:'Software & Cloud',amount:1000,currency:'IDR',date:day,evidenceReference:'Synthetic evidence '+mode});await closePostgresPool();""",env)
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
   owner,p=login()
   expect(p.get_by_role('heading',name='Finance Approval Center')).to_be_visible(timeout=30000)
   expect(p.get_by_text('Synthetic expense return',exact=True)).to_be_visible(timeout=20000)
   p.screenshot(path=str(EVIDENCE/'owner-approval-center.png'),full_page=True)
   entry=p.locator('div.flex.flex-wrap.items-center.justify-between').filter(has_text='Synthetic expense return')
   entry.get_by_role('button',name='Review',exact=True).click()
   dialog=p.get_by_role('dialog',name='Review Finance record')
   expect(dialog).to_be_visible()
   expect(dialog.get_by_role('button',name='Return for correction')).to_be_disabled()
   dialog.get_by_label('Decision reason').fill('Correct the synthetic evidence')
   p.screenshot(path=str(EVIDENCE/'owner-approval-review-drawer.png'),full_page=True)
   dialog.get_by_role('button',name='Return for correction').click()
   expect(dialog).to_have_count(0,timeout=30000)
   expect(p.get_by_text('Returned for correction. No payment or posting was made.',exact=True)).to_be_visible()
   entry=p.locator('div.flex.flex-wrap.items-center.justify-between').filter(has_text='Synthetic expense approve')
   entry.get_by_role('button',name='Review',exact=True).click(timeout=30000)
   dialog.get_by_label('Decision reason').fill('Verified synthetic record')
   dialog.get_by_role('button',name='Approve expense',exact=True).click()
   expect(dialog).to_have_count(0,timeout=30000)
   owner.close()
   for alias,visible in [('finance','Returned · Synthetic expense return'),('people','Allocate team · Synthetic service project'),('sales','Qualify inquiry · Synthetic sales prospect'),('creative','Synthetic creative work'),('it','Synthetic it work'),('cto','Review project · Synthetic service project'),('exec','Review project · Synthetic service project')]:
    ctx,q=login('-'+alias,role_codes[alias])
    expect(q.get_by_role('heading',name='My priorities')).to_be_visible(timeout=30000)
    expect(q.get_by_text(visible,exact=True)).to_be_visible(timeout=30000)
    expect(q.get_by_role('heading',name='Finance Approval Center')).to_have_count(0)
    if alias=='creative':
     expect(q.get_by_text('Synthetic it work',exact=True)).to_have_count(0)
     q.get_by_role('button',name='Urgent',exact=False).first.click()
     expect(q.get_by_text('Synthetic creative work',exact=True)).to_be_visible()
    if alias=='finance':
     expect(q.get_by_role('heading',name='Recent review outcomes')).to_be_visible(timeout=20000)
     expect(q.get_by_text('Synthetic expense approve',exact=True)).to_be_visible()
    q.screenshot(path=str(EVIDENCE/('overview-'+alias+'.png')),full_page=True)
    print('PASS: personal Overview '+alias,flush=True)
    ctx.close()
   ctx,q=login('-admin',role_codes['admin'])
   expect(q.get_by_role('heading',name='My priorities')).to_be_visible(timeout=30000)
   expect(q.get_by_role('heading',name='Finance Approval Center')).to_have_count(0)
   print('PASS: CEO approve/return and maker outcomes; AMS Administration excluded.',flush=True)
   ctx.close();browser.close()
 finally:
  for p,log in reversed(processes):
   try:os.killpg(p.pid,signal.SIGTERM);p.wait(timeout=5)
   except Exception:
    try:os.killpg(p.pid,signal.SIGKILL)
    except Exception:pass
   log.close()
