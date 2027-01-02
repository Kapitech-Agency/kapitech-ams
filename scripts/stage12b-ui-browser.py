"""Isolated local browser audit of dashboard, Finance, and Teams geometry.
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
   # Existing screen hierarchy, real browser with isolated data.
   progress=page.locator('[data-ams-feature-slug="dashboard-project-progress"]')
   disclosure=page.locator('[data-ams-feature-slug="dashboard-portfolio-disclosure"]')
   deadlines=page.locator('[data-ams-feature-slug="dashboard-delivery-commitments"]')
   expect(progress).to_be_visible(timeout=30000)
   expect(disclosure).to_be_visible(timeout=30000)
   page.wait_for_timeout(500)
   def bounds(locator):
    return locator.evaluate('(el)=>{const r=el.getBoundingClientRect();return {y:r.y,h:r.height,bottom:r.bottom,width:r.width}}')
   before={'progress':bounds(progress),'deadlines':bounds(deadlines),'portfolio':bounds(disclosure)}
   disclosure.locator('summary').click();page.wait_for_timeout(300)
   after={'progress':bounds(progress),'deadlines':bounds(deadlines),'portfolio':bounds(disclosure)}
   print('PORTFOLIO '+json.dumps({'before':before,'after':after}),flush=True)
   assert after['progress']['h']+1>=before['progress']['h'], 'project progress shrank'
   assert abs(after['deadlines']['bottom']-after['portfolio']['bottom'])<3, 'deadline lane not aligned after expansion'
   page.screenshot(path=str(EVIDENCE/'overview-expanded.png'),full_page=True)
   currency=page.get_by_role('button',name='Dashboard display currency')
   width_before=bounds(currency)['width'];currency.click()
   expect(page.get_by_role('option',name='USD')).to_be_visible();page.wait_for_timeout(150)
   print('CURRENCY '+json.dumps(page.locator('[role=option]').evaluate_all("(items)=>items.map(el=>({text:el.innerText,rect:el.getBoundingClientRect().toJSON()}))")),flush=True)
   page.get_by_role('option',name='USD').click()
   assert abs(bounds(currency)['width']-width_before)<1,'Currency selector changed width'
   page.get_by_role('button',name='Dashboard display currency').click();expect(page.get_by_role('option',name='IDR')).to_be_visible();page.screenshot(path=str(EVIDENCE/'currency-menu.png'));page.keyboard.press('Escape')
   # Actual scrollers in the Finance Overview viewport.
   page.evaluate("window.__originalSidebar=document.querySelector('.ams-sidebar-expanded')")
   page.locator('.ams-sidebar-expanded a[data-ams-nav-item][href*=\"/admin/finance\"]').first.click()
   page.locator('[data-ams-feature-slug="excel-aligned-finance-workspace"]').wait_for(timeout=30000)
   page.wait_for_timeout(400)
   assert page.evaluate("window.__originalSidebar===document.querySelector('.ams-sidebar-expanded')"),'sidebar remounted on module switch'
   print('FINANCE SCROLLERS '+json.dumps(page.evaluate("()=>Array.from(document.querySelectorAll('*')).filter(el=>{let st=getComputedStyle(el);return ['auto','scroll'].includes(st.overflowY)&&el.scrollHeight>el.clientHeight+3&&el.clientHeight>40&&el.clientWidth>150}).map(el=>({tag:el.tagName,cls:typeof el.className==='string'?el.className:'',sh:el.scrollHeight,h:el.clientHeight,w:el.clientWidth}))")),flush=True)
   page.screenshot(path=str(EVIDENCE/'finance-overview.png'),full_page=True)
   # Explicit connected Capacity filter: selecting a shorter label keeps its width.
   page.goto(base+'/admin/team?preview=availability-workload',wait_until='domcontentloaded')
   page.get_by_role('button',name='Filters',exact=True).click()
   availability=page.get_by_role('button',name='Availability',exact=True)
   expect(availability).to_be_visible(timeout=30000)
   width_before=bounds(availability)['width'];print('AVAILABILITY BEFORE '+json.dumps(availability.evaluate("el=>({width:el.offsetWidth,parent:el.parentElement.outerHTML.slice(0,1800)})")),flush=True);availability.click()
   expect(page.get_by_role('option',name='Partial',exact=True)).to_be_visible()
   page.get_by_role('option',name='Partial',exact=True).click()
   print('AVAILABILITY AFTER '+json.dumps(availability.evaluate("el=>({width:el.offsetWidth,parent:el.parentElement.outerHTML.slice(0,1800)})")),flush=True);assert abs(bounds(availability)['width']-width_before)<1,'Availability control shrank'
   page.screenshot(path=str(EVIDENCE/'availability.png'),full_page=True)
   # Seed only synthetic authorized project data to inspect real project rows.
   run_node("""import pg from 'pg';const c=new pg.Client(process.env.KAPITECH_POSTGRES_URL);await c.connect();const p=process.env.FIXTURE_USER;const names=['Synthetic Designer','Synthetic Developer','Synthetic QA','Synthetic Creative','Synthetic IT'];for(let i=0;i<names.length;i++){const id=p+'-member-'+i;await c.query("INSERT INTO users(id,name,username,email,password_hash,salt,role,stakeholder_type,division,status) VALUES($1,$2,$1,$3,'fixture','fixture','Staff','Operations','Design','active')",[id,names[i],id+'@example.test']);}await c.query("INSERT INTO projects(id,name,status,start_date,end_date,metadata,created_at,updated_at) VALUES($1,'Synthetic portfolio project','in_progress','2026-12-01','2027-01-20',$2,NOW(),NOW())",[p+'-project',JSON.stringify({teamLead:'Synthetic CEO',teamLeadUserId:p,teamMembers:names,teamMemberUserIds:names.map((_,i)=>p+'-member-'+i),executionPlanVersion:1,progressPercent:20})]);await c.query("INSERT INTO leads(id,full_name,email,message,status,metadata,created_at,updated_at) VALUES($1,'Synthetic Vendor',$2,'Synthetic vendor application','new',$3,NOW(),NOW())",[p+'-lead',p+'@example.test',JSON.stringify({type:'vendor',priority:'urgent'})]);await c.query("INSERT INTO leads(id,full_name,email,message,status,metadata,created_at,updated_at) VALUES($1,'Synthetic Inquiry',$2,'Synthetic IT inquiry','new',$3,NOW(),NOW())",[p+'-inquiry',p+'-inquiry@example.test',JSON.stringify({type:'inquiry',priority:'high'})]);await c.end();""",env)
   page.goto(base+'/admin/projects?projects=all&layout=table',wait_until='domcontentloaded')
   expect(page.get_by_role('button',name=re.compile('Open project Synthetic portfolio project')).first).to_be_visible(timeout=30000)
   team=page.get_by_role('button',name=re.compile('Assigned team: Synthetic CEO'))
   expect(team.last).to_be_visible();team.last.click()
   expect(page.get_by_text('Assigned team',exact=True).last).to_be_visible()
   page.keyboard.press('Escape')
   page.screenshot(path=str(EVIDENCE/'project-team-group.png'),full_page=True)
   # Profile dark mode, notification surface and sidebar transition.
   page.get_by_role('button',name=re.compile('Open profile menu for')).first.click()
   page.get_by_text('Switch to dark mode',exact=True).click()
   assert page.evaluate("document.documentElement.dataset.theme")=='dark'
   page.get_by_role('button',name=re.compile('Open profile menu for')).first.click()
   page.screenshot(path=str(EVIDENCE/'dark-profile.png'))
   page.keyboard.press('Escape')
   sidebar=page.locator('.ams-sidebar-expanded')
   page.get_by_role('button',name='Collapse sidebar',exact=True).click()
   page.wait_for_timeout(250);assert abs(bounds(sidebar)['width']-76)<3
   page.get_by_role('button',name='Expand sidebar',exact=True).click();page.wait_for_timeout(300);assert abs(bounds(sidebar)['width']-232)<3
   # Actual new-project drawer enters, exits and does not require a full page change.
   page.get_by_role('button',name='New project',exact=True).first.click()
   drawer=page.get_by_role('dialog',name='New project')
   expect(drawer).to_be_visible();page.wait_for_timeout(300)
   page.screenshot(path=str(EVIDENCE/'dark-drawer.png'))
   page.get_by_role('button',name='Close drawer').click()
   expect(drawer).to_have_count(0,timeout=3000)
   # Representative entry pages in both desktop widths, no external URLs.
   routes=[('dashboard-hub','/admin/dashboard','Good'),('inbox','/admin/inbox','Inbox'),('project-hub','/admin/projects','Project Overview'),('clients','/admin/clients','Client Directory'),('finance','/admin/finance','Financial Overview'),('team-resources','/admin/team','Team Directory'),('documents','/admin/documents','Document Library'),('website-cms','/admin/cms','Case Studies'),('settings','/admin/settings','Company Profile|System Status')]
   findings=[]
   for theme,width in [('dark',1440),('light',1280)]:
    page.set_viewport_size({'width':width,'height':900})
    if page.evaluate("document.documentElement.dataset.theme")!=theme:
     page.get_by_role('button',name=re.compile('Open profile menu for')).first.click()
     page.get_by_text('Switch to '+theme+' mode',exact=True).click()
    page.wait_for_timeout(250)
    for i,(key,path,heading) in enumerate(routes):
     page.evaluate("window.__originalSidebar=document.querySelector('.ams-sidebar-expanded')")
     nav=page.locator('.ams-sidebar-expanded a[data-ams-nav-item="'+key+'"]')
     nav.click()
     page.wait_for_url(re.compile(path),timeout=30000)
     expect(page.locator('main .ams-page-shell').first).to_be_visible(timeout=30000)
     expect(page.get_by_role('heading',level=1,name=re.compile(heading,re.I))).to_be_visible(timeout=30000)
     page.wait_for_timeout(700)
     assert page.evaluate("window.__originalSidebar===document.querySelector('.ams-sidebar-expanded')"),'sidebar remounted on '+path
     dims=page.evaluate("()=>({rootWidth:document.documentElement.scrollWidth,viewport:innerWidth,mainWidth:document.querySelector('main')?.clientWidth,mainScroll:document.querySelector('main')?.scrollWidth})")
     assert dims['rootWidth']<=dims['viewport']+1 and dims['mainScroll']<=dims['mainWidth']+1,(theme,path,dims)
     findings.append({'theme':theme,'route':path,'geometry':dims})
     page.screenshot(path=str(EVIDENCE/f'{theme}-{i}.png'))
   # Open actual notification menu in dark mode and verify restrained shadow.
   page.get_by_role('button',name=re.compile('Open profile menu for')).first.click()
   page.get_by_text('Switch to dark mode',exact=True).click()
   page.wait_for_timeout(300)
   notifications=page.locator('.ams-notification-trigger').first
   notifications.click();expect(page.locator('#ams-notification-menu')).to_be_visible(timeout=30000)
   page.wait_for_timeout(150);page.screenshot(path=str(EVIDENCE/'dark-notifications.png'))
   shadow=page.locator('#ams-notification-menu').evaluate("el=>getComputedStyle(el.closest('.ams-notification-surface')).boxShadow")
   print('DARK NOTIFICATION SHADOW '+shadow,flush=True)
   assert '0.941176' not in shadow and '240, 242' not in shadow,'Light glow in dark notification panel'
   page.keyboard.press('Escape')
   # The project portfolio is also stable with real synthetic project records, not just an empty state.
   page.locator('.ams-sidebar-expanded a[data-ams-nav-item="dashboard-hub"]').click()
   expect(page.locator('[data-ams-feature-slug="dashboard-project-progress"]')).to_be_visible(timeout=30000)
   page.wait_for_timeout(250)
   progress=page.locator('[data-ams-feature-slug="dashboard-project-progress"]')
   details=page.locator('[data-ams-feature-slug="dashboard-portfolio-disclosure"]')
   deadlines=page.locator('[data-ams-feature-slug="dashboard-delivery-commitments"]')
   initial=bounds(progress)['h'];details.locator('summary').click();page.wait_for_timeout(250)
   print('POPULATED PROGRESS '+json.dumps({'before':initial,'after':bounds(progress)['h'],'min':progress.evaluate('el=>getComputedStyle(el).minHeight'),'custom':progress.evaluate("el=>getComputedStyle(el).getPropertyValue('--ams-closed-project-progress-height')")}),flush=True)
   assert bounds(progress)['h']+1>=initial
   assert abs(bounds(deadlines)['bottom']-bounds(details)['bottom'])<3
   page.screenshot(path=str(EVIDENCE/'dark-populated-expanded.png'),full_page=True)
   page.get_by_role('link',name='Analytics',exact=True).click()
   outer=page.locator('summary').filter(has_text='Detailed sales inquiry analysis')
   expect(outer).to_be_visible(timeout=30000);outer.click()
   source=page.locator('summary.ams-supplementary-disclosure-trigger').filter(has_text='Source & definitions')
   expect(source).to_be_visible(timeout=30000)
   assert not source.locator('..').evaluate("el=>el.open")
   source.click()
   assert source.locator('..').evaluate("el=>el.open")
   page.screenshot(path=str(EVIDENCE/'analytics-source-disclosure.png'),full_page=True)
   print('MODULE AUDIT '+json.dumps(findings),flush=True)
   browser.close()
 finally:
  for p,log in reversed(processes):
   try:os.killpg(p.pid,signal.SIGTERM);p.wait(timeout=5)
   except Exception:
    try:os.killpg(p.pid,signal.SIGKILL)
    except Exception:pass
   log.close()
