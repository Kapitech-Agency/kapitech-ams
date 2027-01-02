"""Isolated local browser rehearsal for Stage 12B Sales workspace.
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
   ctx,p=login()
   p.get_by_role('link',name='Sales & CRM',exact=True).first.click()
   expect(p.get_by_role('heading',name='Sales Overview',exact=True)).to_be_visible(timeout=30000)
   views=[('Leads & Prospects','Leads & Prospects'),('Sales Pipeline','Sales Pipeline'),('Follow-ups','Follow-ups'),('Quotations','Quotations'),('Targets & Performance','Targets & Performance')]
   for label,heading in views:
    p.get_by_role('link',name=label,exact=True).first.click()
    expect(p.get_by_role('heading',name=heading,exact=True)).to_be_visible(timeout=15000)
    expect(p.get_by_role('status',name='Loading sales records')).to_have_count(0,timeout=15000)
    p.wait_for_timeout(200)
    assert p.evaluate('document.documentElement.scrollWidth===innerWidth'),label+' root overflow'
    p.screenshot(path=str(EVIDENCE/('owner-'+label.replace(' ','-').replace('&','and')+'.png')),full_page=True)
   p.get_by_role('link',name='Leads & Prospects',exact=True).first.click()
   p.get_by_role('button',name='New prospect',exact=True).click()
   p.get_by_label('Full name',exact=True).fill('Synthetic assigned prospect')
   p.get_by_label('Email',exact=True).fill(prefix+'-prospect@example.test')
   p.get_by_label('Company',exact=True).fill('Synthetic sales company')
   p.get_by_label('Inquiry need',exact=True).fill('Synthetic commercial need')
   p.get_by_role('button',name='Sales Officer',exact=True).click()
   p.get_by_role('option',name='Synthetic Sales Officer',exact=True).click()
   p.get_by_role('button',name='Save',exact=True).click()
   row=p.get_by_role('row',name=re.compile('Synthetic assigned prospect'))
   expect(row).to_be_visible(timeout=20000)
   row.get_by_role('button',name='Qualify',exact=True).click()
   p.get_by_label('Client need',exact=True).fill('Synthetic need')
   p.get_by_label('Scope',exact=True).fill('Synthetic scope')
   p.get_by_label('Next step',exact=True).fill('Prepare quote')
   p.get_by_role('button',name='Save',exact=True).click()
   expect(row.get_by_role('button',name='Create deal',exact=True)).to_be_visible(timeout=20000)
   row.get_by_role('button',name='Create deal',exact=True).click()
   p.get_by_label('Title',exact=True).fill('Synthetic sales deal')
   p.get_by_role('button',name='Save',exact=True).click()
   expect(row.get_by_role('button',name='New quote',exact=True)).to_be_visible(timeout=20000)
   p.screenshot(path=str(EVIDENCE/'owner-lead-linked.png'),full_page=True)
   search=p.get_by_role('textbox',name='Search records');search.fill('not-a-real-prospect')
   expect(p.get_by_text('No matching authorized records.',exact=True)).to_be_visible(timeout=20000)
   search.fill('Synthetic assigned');expect(row).to_be_visible(timeout=20000)
   search.fill('')
   p.get_by_role('link',name='Targets & Performance',exact=True).first.click()
   p.get_by_role('button',name='Set target',exact=True).click(timeout=20000)
   p.get_by_role('button',name='Sales Officer',exact=True).click()
   p.get_by_role('option',name='Synthetic Sales Officer',exact=True).click()
   p.get_by_label('Target amount',exact=True).fill('10')
   p.get_by_role('button',name='Save',exact=True).click()
   expect(p.get_by_role('dialog')).to_have_count(0,timeout=20000)
   expect(p.get_by_text('Synthetic Sales Officer',exact=True).last).to_be_visible(timeout=20000)
   p.screenshot(path=str(EVIDENCE/'owner-recorded-target.png'),full_page=True)

   sales_ctx,q=login('-sales',role_codes['sales'])
   q.get_by_role('link',name='Sales & CRM',exact=True).first.click()
   expect(q.get_by_role('heading',name='Sales Overview',exact=True)).to_be_visible(timeout=20000)
   q.get_by_role('link',name='Leads & Prospects',exact=True).first.click()
   sr=q.get_by_role('row',name=re.compile('Synthetic assigned prospect'))
   expect(sr).to_be_visible(timeout=20000)
   expect(sr.get_by_role('button',name='Assign',exact=True)).to_have_count(0)
   sr.get_by_role('button',name='New quote',exact=True).click()
   q.get_by_label('Title',exact=True).fill('Synthetic quotation')
   q.get_by_label('Payment terms',exact=True).fill('Net 14')
   q.get_by_role('button',name='Continue',exact=True).click()
   q.get_by_label('Scope / line item 1',exact=True).fill('Synthetic deliverable')
   q.get_by_label('Unit price',exact=True).fill('50000')
   q.get_by_role('button',name='Continue',exact=True).click()
   q.get_by_role('button',name='Save draft',exact=True).click()
   expect(q.get_by_role('dialog')).to_have_count(0,timeout=20000)
   q.get_by_role('link',name='Quotations',exact=True).first.click()
   qr=q.get_by_role('row',name=re.compile('Synthetic quotation'))
   expect(qr).to_be_visible(timeout=20000)
   qr.get_by_role('button',name='Edit draft',exact=True).click()
   expect(q.get_by_label('Title',exact=True)).to_have_value('Synthetic quotation')
   q.get_by_role('button',name='Continue',exact=True).click()
   q.get_by_role('button',name='Add item',exact=True).click()
   q.get_by_label('Scope / line item 2',exact=True).fill('Synthetic second deliverable')
   q.get_by_label('Unit price',exact=True).last.fill('10000')
   q.get_by_role('button',name='Continue',exact=True).click()
   q.get_by_role('button',name='Save draft',exact=True).click()
   expect(q.get_by_role('dialog')).to_have_count(0,timeout=20000)
   qr.get_by_role('button',name='Submit for review',exact=True).click()
   q.get_by_role('button',name='Save',exact=True).click()
   expect(qr.get_by_text('Internal Review',exact=True)).to_be_visible(timeout=20000)
   q.screenshot(path=str(EVIDENCE/'sales-quote-submitted.png'),full_page=True)
   p.goto(base+'/admin/dashboard',wait_until='domcontentloaded')
   expect(p.get_by_role('heading',name='Finance Approval Center')).to_be_visible(timeout=30000)
   entry=p.locator('div.flex.flex-wrap.items-center.justify-between').filter(has_text='Synthetic quotation')
   entry.get_by_role('button',name='Review',exact=True).click(timeout=30000)
   p.get_by_label('Decision reason').fill('Synthetic owner review')
   p.get_by_role('button',name='Approve quotation',exact=True).click()
   expect(p.get_by_role('dialog',name='Review Finance record')).to_have_count(0,timeout=30000)
   expect(p.get_by_text('Review recorded successfully.',exact=True)).to_be_visible()
   q.goto(base+'/admin/sales?view=quotations',wait_until='domcontentloaded')
   expect(qr.get_by_role('button',name='Record sent',exact=True)).to_be_visible(timeout=20000)
   qr.get_by_role('button',name='Record sent',exact=True).click()
   q.get_by_label('Evidence reference',exact=True).fill('Synthetic sent evidence')
   q.get_by_role('button',name='Save',exact=True).click()
   expect(qr.get_by_role('button',name='Record outcome',exact=True)).to_be_visible(timeout=20000)
   qr.get_by_role('button',name='Record outcome',exact=True).click()
   q.get_by_label('Evidence reference',exact=True).fill('Synthetic acceptance evidence')
   q.get_by_role('button',name='Save',exact=True).click()
   expect(qr.get_by_text('Accepted',exact=True)).to_be_visible(timeout=20000)
   q.screenshot(path=str(EVIDENCE/'sales-quote-accepted.png'),full_page=True)
   p.goto(base+'/admin/sales?view=quotations',wait_until='domcontentloaded')
   mqr=p.get_by_role('row',name=re.compile('Synthetic quotation'))
   expect(mqr.get_by_role('button',name='Create SOW',exact=True)).to_be_visible(timeout=20000)
   mqr.get_by_role('button',name='Create SOW',exact=True).click()
   p.get_by_role('button',name='Save',exact=True).click()
   expect(p.get_by_text('Linked SOW draft is ready in Agreements.',exact=True)).to_be_visible(timeout=20000)

   # Both themes and narrower desktop; check actual main and root widths.
   p.get_by_role('button',name=re.compile('Open profile menu for')).first.click()
   p.get_by_text('Switch to dark mode',exact=True).click()
   p.set_viewport_size({'width':1280,'height':900})
   for view,title in [('overview','Sales Overview'),('leads','Leads & Prospects'),('pipeline','Sales Pipeline'),('follow-ups','Follow-ups'),('quotations','Quotations'),('performance','Targets & Performance')]:
    p.goto(base+'/admin/sales?view='+view,wait_until='domcontentloaded')
    expect(p.get_by_role('heading',name=title,exact=True)).to_be_visible(timeout=20000)
    expect(p.get_by_role('status',name='Loading sales records')).to_have_count(0,timeout=20000)
    p.wait_for_timeout(200)
    dims=p.evaluate("({root:document.documentElement.scrollWidth,v:innerWidth,main:document.querySelector('main').clientWidth,scroll:document.querySelector('main').scrollWidth})")
    assert dims['root']<=dims['v']+1 and dims['scroll']<=dims['main']+1,(view,dims)
    p.screenshot(path=str(EVIDENCE/('dark-'+view+'.png')),full_page=True)

   q.goto(base+'/admin/finance',wait_until='domcontentloaded')
   expect(q.get_by_role('heading',name='My priorities',exact=True)).to_be_visible(timeout=30000)
   sales_ctx.close();ctx.close();browser.close()
   print('PASS: six management Sales worksheets, manual prospect, qualification, assigned conversion, officer quote draft, submission and accepted evidence, owner independent review and SOW, target and server search, six dark worksheets, finance denied.',flush=True)
 finally:
  for p,log in reversed(processes):
   try:os.killpg(p.pid,signal.SIGTERM);p.wait(timeout=5)
   except Exception:
    try:os.killpg(p.pid,signal.SIGKILL)
    except Exception:pass
   log.close()
