"""Real-browser and HTTP cross-module rehearsal using only a newly initialized loopback database.
Requires Python Playwright, provisioned local Chromium, local pg binaries and checked-out public site.
Never reads an existing database URL, credential, or browser profile.
"""
import os, json, time, tempfile, socket, subprocess, pathlib, secrets, re, signal, urllib.request, contextlib
from playwright.sync_api import sync_playwright, expect, Error as PlaywrightError
ROOT=pathlib.Path(__file__).resolve().parents[1]
PG=pathlib.Path(os.environ["PG_TEST_BIN_DIR"]).resolve()
SITE=pathlib.Path(os.environ["KAPITECH_PUBLIC_SITE_TEST_ROOT"]).resolve()
CHROME=pathlib.Path(os.environ["CHROMIUM_TEST_EXECUTABLE"]).resolve()
EVIDENCE=pathlib.Path(os.environ["KAPITECH_E2E_EVIDENCE_DIR"]).resolve()
EVIDENCE.mkdir(parents=True,exist_ok=True)
def port():
    with socket.socket() as s:
        s.bind(("127.0.0.1",0)); return s.getsockname()[1]
PGPORT,AMSPORT,SITEPORT=port(),port(),port()
while len({PGPORT,AMSPORT,SITEPORT})!=3: PGPORT,AMSPORT,SITEPORT=port(),port(),port()
AMS=f"http://127.0.0.1:{AMSPORT}"; PUBLIC=f"http://127.0.0.1:{SITEPORT}"
DB=f"postgresql://postgres@127.0.0.1:{PGPORT}/ams_stage12a_browser_test"
P="fixture-"+secrets.token_hex(6); PASS="Synthetic-only-"+secrets.token_hex(12)
codes={role:secrets.token_hex(8).upper() for role in ["maker","reviewer","restricted"]}
results=[]; processes=[]
def wait(fn,seconds=60):
    end=time.monotonic()+seconds
    while time.monotonic()<end:
        try:
            value=fn()
            if value:return value
        except Exception: pass
        time.sleep(.25)
    raise AssertionError("Expected isolated service not ready")
def http_ok(url):
    return urllib.request.urlopen(url,timeout=2).status==200
def node(code,env):
    result=subprocess.run(["node","--import","tsx","--input-type=module","-e",code],cwd=ROOT,env=env,text=True,capture_output=True,timeout=60)
    if result.returncode: raise RuntimeError("Synthetic fixture setup failed: "+result.stderr[-1500:])
    return result.stdout
def launch(name,args,cwd,env):
    log=open(EVIDENCE/(name+".log"),"w")
    process=subprocess.Popen(args,cwd=cwd,env=env,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
    processes.append((process,log));return process
def record(name,**kwargs):
    results.append({"name":name,"result":"pass",**kwargs})
    print("PASS",name,kwargs,flush=True)
def allow_only_loopback(route):
    try:
        if route.request.url.startswith((AMS+"/",PUBLIC+"/","data:","blob:")): route.continue_()
        else: route.abort()
    except PlaywrightError:
        pass # Navigation or context closed while a blocked/allowed local request was pending.
def login(ctx,role,save=False):
    page=ctx.new_page();page.goto(AMS+"/admin/login",wait_until="domcontentloaded")
    page.locator("#admin-identifier").fill(P+"-"+role)
    page.locator("#admin-password").fill(PASS)
    page.locator('form[data-login-form] button[type=submit]').click()
    page.get_by_role("button",name=re.compile("Use recovery code|Gunakan recovery code",re.I)).click()
    page.locator("#mfa-recovery-code").fill(codes[role])
    page.locator('form[data-login-form] button[type=submit]').click()
    page.wait_for_url(re.compile("/admin/dashboard"),timeout=30000)
    if save: page.locator('[data-ams-feature-slug="dashboard-module"]').wait_for(timeout=30000)
    return page
def call(ctx,method,route,body=None,status=200,raw=None,extra=None):
    csrf=next((c["value"] for c in ctx.cookies(AMS) if c["name"]=="kapi_csrf"),"")
    headers={"X-CSRF-Token":csrf,**(extra or {})}
    kw={"method":method,"headers":headers,"timeout":20000}
    if raw is not None: kw["data"]=raw
    elif body is not None: kw["data"]=body
    res=ctx.request.fetch(AMS+"/api"+route,**kw)
    assert res.status==status,(method,route,res.status,res.text()[:600])
    if raw is None and "application/json" in res.headers.get("content-type",""): return res.json()
    if raw is not None: return res.json()
    return res.body()
tmp_dir=tempfile.TemporaryDirectory(prefix="ams-stage12a-isolated-")
try:
 with contextlib.nullcontext(tmp_dir.name) as tmp:
    tmp=pathlib.Path(tmp);pgdata=tmp/"pg"
    env={**os.environ,"LD_LIBRARY_PATH":str(PG.parent/"lib")+":"+os.environ.get("LD_LIBRARY_PATH","")}
    appenv={**env,"NODE_ENV":"test","PORT":str(AMSPORT),"KAPITECH_POSTGRES_URL":DB,"KAPITECH_POSTGRES_SSL":"disable","KAPITECH_DATA_SOURCE":"postgres","KAPITECH_DATA_DIR":str(tmp/"appdata"),"KAPITECH_DOCUMENT_STORAGE_PROVIDER":"local","KAPITECH_DATA_ENCRYPTION_KEY":secrets.token_hex(32),"PUBLIC_SITE_ORIGINS":PUBLIC,"E2E_PREFIX":P,"E2E_PASSWORD":PASS,"E2E_RECOVERY_CODES":json.dumps(codes)}
    subprocess.run([str(PG/"initdb"),"-D",str(pgdata),"--no-locale","--encoding=UTF8","--auth=trust","-U","postgres"],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE,check=True)
    launch("postgres",[str(PG/"postgres"),"-D",str(pgdata),"-h","127.0.0.1","-p",str(PGPORT),"-c","unix_socket_directories="],ROOT,env)
    wait(lambda: socket.create_connection(("127.0.0.1",PGPORT),timeout=1).close() is None)
    node("import pg from 'pg';const c=new pg.Client('postgresql://postgres@127.0.0.1:"+str(PGPORT)+"/postgres');await c.connect();await c.query('CREATE DATABASE ams_stage12a_browser_test');await c.end();",appenv)
    launch("ams",["node","--import","tsx","server.ts"],ROOT,appenv)
    wait(lambda:http_ok(AMS+"/api/health/ready"),90)
    node("""import pg from 'pg';import {preparePassword,generateMfaSecret,hashMfaRecoveryCode} from './server/auth.ts';import {encryptSecret} from './server/secret-crypto.ts';const c=new pg.Client(process.env.KAPITECH_POSTGRES_URL);await c.connect();const p=process.env.E2E_PREFIX,k=preparePassword(process.env.E2E_PASSWORD),codes=JSON.parse(process.env.E2E_RECOVERY_CODES);
    for(const role of ['maker','reviewer','restricted']){const id=p+'-'+role;await c.query("INSERT INTO users(id,name,username,email,password_hash,salt,password_algorithm,role,stakeholder_type,division,status,mfa_enabled,mfa_secret,mfa_recovery_code_hashes) VALUES($1,$1,$1,$2,$3,$4,$5,$6,$7,'Synthetic','active',true,$8,$9)",[id,id+'@example.test',k.passwordHash,k.salt,k.passwordAlgorithm,role==='restricted'?'Staff':'Master',role==='restricted'?'Operations':'Master',encryptSecret(generateMfaSecret()),JSON.stringify([hashMfaRecoveryCode(codes[role])])]);}await c.end();""",appenv)
    launch("public-site",["node","node_modules/vite/bin/vite.js","--host","127.0.0.1","--port",str(SITEPORT),"--strictPort"],SITE,{**env,"VITE_AMS_API_BASE_URL":AMS})
    wait(lambda:http_ok(PUBLIC+"/contact"),60)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=str(CHROME),headless=True,args=["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"])
        def context(width=1440,height=1000):
            c=browser.new_context(viewport={"width":width,"height":height},device_scale_factor=1);c.route("**/*",allow_only_loopback);return c
        visitor=context();page=visitor.new_page();page.goto(PUBLIC+"/contact",wait_until="domcontentloaded")
        page.locator("#project-inquiry-form").wait_for(timeout=30000)
        choice=page.locator('#project-inquiry-form button[aria-pressed]').first
        if choice.count():choice.click()
        page.locator('#project-inquiry-form button[data-cursor-label="Next"]').click()
        page.locator("#inquiry-name").fill("Synthetic E2E Client")
        page.locator("#inquiry-email").fill(P+"@example.test")
        page.locator('#project-inquiry-form button[data-cursor-label="Next"]').click()
        page.locator("#inquiry-message").fill("Synthetic website project inquiry for isolated acceptance testing only.")
        pdf=b"%PDF-1.4\n% Synthetic project brief\n%%EOF\n"
        page.locator("#inquiry-project-brief").set_input_files({"name":"synthetic-brief.pdf","mimeType":"application/pdf","buffer":pdf})
        with page.expect_response(lambda r:r.url==AMS+"/api/leads/submit" and r.request.method=="POST",timeout=30000) as submission:
            page.locator('#project-inquiry-form button[type=submit]').click()
        response=submission.value; assert response.status==200,response.text();lead=response.json()["id"]
        receipt=page.get_by_text(re.compile("Inquiry received|Permintaan diterima",re.I)).first
        expect(receipt).to_be_visible(timeout=20000);receipt.scroll_into_view_if_needed();page.wait_for_timeout(500);page.screenshot(path=str(EVIDENCE/"01-public-intake.png"))
        record("Actual public-site three-step contact and encrypted bound brief through cross-origin AMS API")
        visitor.close()
        maker=context();mp=login(maker,"maker",True);reviewer=context();rp=login(reviewer,"reviewer",True);restricted=context();sp=login(restricted,"restricted")
        record("Actual browser password and MFA recovery login for maker, independent reviewer and restricted account")
        leads=call(maker,"GET","/leads")["leads"];lead_row=next(x for x in leads if x["id"]==lead)
        assert lead_row["briefUrl"].startswith("/api/documents/"),lead_row
        assert call(maker,"GET",lead_row["briefUrl"].removeprefix("/api"))==pdf
        call(restricted,"GET","/finance/metrics",status=403)
        call(restricted,"GET",lead_row["briefUrl"].removeprefix("/api"),status=403)
        mp.goto(AMS+"/admin/inbox",wait_until="domcontentloaded");mp.locator('[data-ams-feature-slug="inbox-module"]').wait_for()
        expect(mp.get_by_text("Synthetic E2E Client",exact=False).first).to_be_visible(timeout=20000)
        mp.screenshot(path=str(EVIDENCE/"02-ams-inbox.png"))
        record("Public brief linked to actual Inbox record; private document denies restricted role")
        qualified=call(maker,"PUT","/leads/"+lead+"/qualification",{"decision":"qualified","need":"Website","scope":"Synthetic website scope","nextStep":"Quotation","version":0})["qualification"]
        assert qualified["version"]==1
        client=call(maker,"POST","/leads/"+lead+"/convert-to-client")["client"]["id"]
        assert call(maker,"POST","/leads/"+lead+"/convert-to-client")["client"]["id"]==client
        quote="prop_"+secrets.token_hex(16)
        proposal=call(maker,"POST","/crm/proposals",{"requestId":quote,"clientId":client,"sourceLeadId":lead,"title":"Synthetic E2E Website","clientName":"Synthetic E2E Client","currency":"IDR","items":[{"id":P+"-item","description":"Synthetic design and development","quantity":1,"unitPrice":1000}],"taxPercent":10,"paymentTerms":"Net 14"})["proposal"]
        assert proposal["total"]==1100
        path="/crm/proposals/"+quote+"/transition"
        call(maker,"POST",path,{"action":"submit","version":1})
        call(maker,"POST",path,{"action":"approve","version":2},status=409)
        call(reviewer,"POST",path,{"action":"approve","version":2})
        call(maker,"POST",path,{"action":"record_sent","version":3,"reference":"Synthetic recorded delivery"})
        call(maker,"POST",path,{"action":"accept","version":4,"reference":"Synthetic customer acceptance"})
        record("Inquiry qualification, canonical client, repeat-safe conversion and maker-checker approved quotation")
        contract=call(maker,"POST","/crm/proposals/"+quote+"/create-sow")["contract"]["id"]
        call(maker,"POST","/contracts/"+contract+"/transition",{"status":"in_review","expectedVersion":1})
        call(maker,"POST","/contracts/"+contract+"/transition",{"status":"sent","expectedVersion":2})
        doc=call(reviewer,"POST","/documents",{"name":"Synthetic signed SOW.pdf","mimeType":"application/pdf","relatedEntity":"Client","relatedId":client,"category":"Contract"},status=201)["document"]
        signed=call(reviewer,"PUT","/documents/"+doc["id"]+"/content",raw=pdf,extra={"Content-Type":"application/pdf","If-Match":'"'+str(doc.get("storageVersion",1))+'"'})["document"]
        call(maker,"POST","/contracts/"+contract+"/transition",{"status":"signed","expectedVersion":3,"documentId":doc["id"],"storageVersion":signed["storageVersion"],"notes":"Synthetic verified signed evidence"},status=403)
        call(reviewer,"POST","/contracts/"+contract+"/transition",{"status":"signed","expectedVersion":3,"documentId":doc["id"],"storageVersion":signed["storageVersion"],"notes":"Synthetic verified signed evidence"})
        import datetime
        start=(datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(days=1)).date().isoformat()
        call(reviewer,"PUT","/contracts/"+contract+"/onboarding",{"version":0,"contactVerified":True,"scopeVerified":True,"ownerId":P+"-reviewer","kickoffDate":start,"internalBudget":500,"reviewNote":"Synthetic reviewed onboarding"})
        handoff=call(reviewer,"POST","/contracts/"+contract+"/handoff",{"version":1});project=handoff["projectId"]
        assert call(reviewer,"POST","/contracts/"+contract+"/handoff",{"version":1})["projectId"]==project
        record("Accepted quotation to signed private SOW, independent review, onboarding and one linked planning project")
        inv=call(maker,"POST","/crm/proposals/"+quote+"/convert-to-invoice")["invoice"];invoice=inv["id"]
        assert inv["clientId"]==client and inv["projectId"]==project and inv["status"]=="draft"
        assert call(maker,"POST","/crm/proposals/"+quote+"/convert-to-invoice")["invoice"]["id"]==invoice
        # Record a synthetic historical period, so the monthly-close test is not a current real accounting period.
        day="2019-07-01";period="2019-07";end="2019-07-31"
        inv=call(maker,"PUT","/finance/invoices/"+invoice,{"issueDate":day,"dueDate":end,"status":"sent"})["invoice"]
        payment={"amount":1100,"date":"2019-07-02","method":"bank_transfer","reference":P+"-receipt","idempotencyKey":P+"-receipt"}
        paid=call(reviewer,"POST","/finance/invoices/"+invoice+"/pay",payment)
        assert paid["invoice"]["status"]=="paid"
        assert call(reviewer,"POST","/finance/invoices/"+invoice+"/pay",payment)["replayed"] is True
        assert len(paid["invoice"]["payments"])==1
        opening=call(maker,"POST","/finance/workbook/cash-bank-opening",{"accountCode":"1000","openingDate":day,"openingBalance":100,"evidenceReference":P+"-opening"},status=201)["record"]
        call(reviewer,"POST","/finance/workbook/cash-bank-opening/"+opening["id"]+"/approve",{"version":1})
        call(maker,"POST","/finance/workbook/journal-drafts/sync")
        drafts=call(maker,"GET","/finance/workbook/journal-entry")["records"]
        assert len(drafts)==3,[(j["payload"].get("sourceType"),j["status"]) for j in drafts]
        call(maker,"POST","/finance/workbook/journal-drafts/sync")
        assert len(call(maker,"GET","/finance/workbook/journal-entry")["records"])==3
        for draft in sorted(drafts,key=lambda d:bool(d["payload"].get("relatedSourceId"))):
            call(maker,"POST","/finance/workbook/journal-entry/"+draft["id"]+"/approve",status=403)
            call(reviewer,"POST","/finance/workbook/journal-entry/"+draft["id"]+"/approve")
        posted=call(reviewer,"GET","/finance/workbook/journal-entry")["records"]
        assert all(j["status"]=="posted" for j in posted)
        recon=call(maker,"POST","/finance/workbook/cash-reconciliation",{"reconciliationMonth":period,"accountCode":"1000","statementDate":end,"statementBalance":1200,"statementReference":P+"-statement"},status=201)["record"]
        call(reviewer,"POST","/finance/workbook/cash-reconciliation/"+recon["id"]+"/approve",{"version":1})
        for label in ["All revenue recorded","All expenses recorded","Cash & Bank reconciled","Receivables reviewed","Payables reviewed","Project margins reviewed","Journal balanced","P&L reviewed","Cash Flow reviewed","Balance Sheet reviewed","Management approval"]:
            check=call(maker,"POST","/finance/workbook/monthly-closing",{"period":period,"checklistItem":label,"status":"Open"},status=201)["record"]
            call(reviewer,"POST","/finance/workbook/monthly-closing/"+check["id"]+"/approve")
        closed=call(reviewer,"POST","/finance/workbook/periods/"+period+"/close")["record"];assert closed["status"]=="closed"
        record("Linked invoice, one receipt despite replay, three audited journal postings, 1,200 cash reconciliation and closed synthetic month")
        evidence=node("""import pg from 'pg';const c=new pg.Client(process.env.KAPITECH_POSTGRES_URL);await c.connect();const r=await c.query("SELECT (SELECT count(*) FROM leads)::int leads,(SELECT count(*) FROM clients)::int clients,(SELECT count(*) FROM proposals)::int quotes,(SELECT count(*) FROM projects)::int projects,(SELECT count(*) FROM invoices)::int invoices,(SELECT count(*) FROM invoice_payments)::int payments,(SELECT count(*) FROM client_contract_signoffs)::int signoffs,(SELECT count(*) FROM finance_workbook_records WHERE record_type='journal-entry' AND status='posted')::int journals,(SELECT count(*) FROM finance_workbook_records WHERE record_type='monthly-closing-lock' AND status='closed')::int closed");console.log(JSON.stringify(r.rows[0]));await c.end();""",appenv).strip().splitlines()[-1]
        dbproof=json.loads(evidence);assert dbproof=={"leads":1,"clients":1,"quotes":1,"projects":1,"invoices":1,"payments":1,"signoffs":1,"journals":3,"closed":1},dbproof
        record("Canonical PostgreSQL persisted lineage and counts",**dbproof)
        # Nine actual frontend surfaces, not source-only assertions. Save screenshot after route and source requests settle.
        surfaces=[("Dashboard","/admin/dashboard","dashboard-module"),("Inbox","/admin/inbox","inbox-module"),("Projects","/admin/projects","projects-module"),("Clients","/admin/clients/all-clients","clients-module"),("Finance","/admin/finance","excel-aligned-finance-workspace"),("Team","/admin/team","team-module"),("Documents","/admin/documents","documents-module"),("Website CMS","/admin/cms/projects","cms-projects-module"),("Settings","/admin/settings","settings-module")]
        errors=[];mp.on("pageerror",lambda e:errors.append(str(e)))
        for i,(name,route,selector) in enumerate(surfaces,3):
            mp.goto(AMS+route,wait_until="domcontentloaded")
            if selector:mp.locator('[data-ams-feature-slug="'+selector+'"]').wait_for(timeout=30000)
            else:mp.locator("main").wait_for(timeout=30000)
            if name=="Finance":expect(mp.get_by_role("heading",name="Financial Overview",exact=True)).to_be_visible(timeout=30000)
            expect(mp.locator("body")).to_contain_text(re.compile(r".{50,}",re.S),timeout=30000)
            mp.wait_for_timeout(650)
            assert "/admin/login" not in mp.url and len(mp.locator("body").inner_text())>50,(name,mp.url)
            mp.screenshot(path=str(EVIDENCE/f"{i:02d}-{name.lower().replace(' ','-')}.png"))
            record("Browser module render: "+name)
        assert not errors,errors
        # Actual Settings worksheet writes the shared reviewed reference through its UI.
        mp.goto(AMS+"/admin/settings?tab=overview&settingsGroup=finance&worksheet=currency",wait_until="domcontentloaded")
        expect(mp.get_by_role("heading",name="Shared exchange reference")).to_be_visible(timeout=20000)
        mp.get_by_role("checkbox",name=re.compile("I obtained the latest ECB")).check()
        dayfx=datetime.datetime.now(datetime.timezone.utc).date().isoformat()
        xml=f'''<?xml version="1.0" encoding="UTF-8"?><gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref"><gesmes:subject>Reference rates</gesmes:subject><gesmes:Sender><gesmes:name>European Central Bank</gesmes:name></gesmes:Sender><Cube><Cube time="{dayfx}"><Cube currency="USD" rate="1.1"/><Cube currency="IDR" rate="19000"/><Cube currency="GBP" rate="0.8"/></Cube></Cube></gesmes:Envelope>'''
        with mp.expect_response(lambda r:r.url==AMS+"/api/system/display-reference" and r.request.method=="POST",timeout=20000) as fx:
            mp.get_by_label("Import ECB daily reference XML").set_input_files({"name":"synthetic-daily-reference.xml","mimeType":"application/xml","buffer":xml.encode()})
        assert fx.value.status==200,fx.value.text()
        expect(mp.get_by_text(re.compile("Reference rates · "+dayfx))).to_be_visible(timeout=20000)
        assert call(reviewer,"GET","/system/display-reference")["snapshot"]["date"]==dayfx
        mp.screenshot(path=str(EVIDENCE/"12-shared-reference.png"));record("Actual Finance Settings reference import, server verification and shared second-account read")
        # Public careers browser displays only published CMS jobs, not the same draft/withdrawn record.
        jobTitle="Synthetic E2E Job"
        guest=context();gp=guest.new_page()
        initial=guest.request.get(AMS+"/api/cms/careers");assert initial.status==200
        initialJobIds=sorted(str(p["id"]) for p in initial.json().get("positions",[]))
        job=call(maker,"POST","/cms/careers",{"title":jobTitle,"titleId":jobTitle,"department":"Synthetic","departmentId":"Synthetic","isPublished":True},status=201)["position"]["id"]
        editorial="/cms/editorial/career/"+job
        def careers(visible):
            with gp.expect_response(lambda r:r.url==AMS+"/api/cms/careers" and r.request.method=="GET",timeout=20000) as listing:
                gp.goto(PUBLIC+"/careers",wait_until="domcontentloaded")
            assert listing.value.status==200
            actual=sorted(str(p["id"]) for p in listing.value.json().get("positions",[]))
            assert actual==sorted(initialJobIds+([job] if visible else [])),actual
            if visible:
                expect(gp.get_by_text(jobTitle,exact=True).first).to_be_visible(timeout=15000)
                target=gp.get_by_text(jobTitle,exact=True).first
                target.evaluate("(el)=>el.scrollIntoView({block:'center',behavior:'instant'})")
                gp.wait_for_timeout(1400)
                expect(target).to_be_in_viewport(timeout=10000)
                gp.screenshot(path=str(EVIDENCE/"13-published-career.png"))
            else:
                expect(gp.get_by_text(jobTitle,exact=True)).to_have_count(0,timeout=15000)
        careers(False)
        st=call(maker,"GET",editorial)["state"]
        st=call(maker,"POST",editorial,{"action":"submit","version":st["version"]})["state"]
        st=call(reviewer,"POST",editorial,{"action":"approve","version":st["version"]})["state"]
        st=call(maker,"POST",editorial,{"action":"publish","version":st["version"]})["state"]
        careers(True)
        call(maker,"POST",editorial,{"action":"reopen","version":st["version"],"reason":"Synthetic withdrawal"})
        careers(False);guest.close();record("Actual public careers browser hides draft, displays authorized publication, removes withdrawn job")
        # Narrow viewport smoke and keyboard focus only; not a full mobile or WCAG certification.
        mp.set_viewport_size({"width":390,"height":844})
        mp.goto(AMS+"/admin/dashboard",wait_until="domcontentloaded");mp.locator('[data-ams-feature-slug="dashboard-module"]').wait_for(timeout=20000)
        mp.wait_for_timeout(600);mp.keyboard.press("Tab")
        focus=mp.evaluate("document.activeElement?.tagName")
        assert focus in ["A","BUTTON","INPUT","SELECT","TEXTAREA"],focus
        widths=mp.evaluate("({viewport:innerWidth,document:document.documentElement.scrollWidth})")
        mp.screenshot(path=str(EVIDENCE/"14-narrow-dashboard.png"))
        record("Narrow dashboard smoke and keyboard focus",widths=widths,focus=focus)
        sp.goto(AMS+"/admin/finance",wait_until="domcontentloaded");sp.wait_for_timeout(1000)
        assert sp.locator('[data-ams-feature-slug="excel-aligned-finance-workspace"]').count()==0
        record("Restricted frontend direct Finance route does not render Finance workspace")
        call(maker,"GET","/system/integration-diagnostics")
        call(restricted,"GET","/system/integration-diagnostics",status=403)
        call(maker,"PUT","/notifications/settings",{"isTelegramActive":True},status=409)
        call(maker,"POST","/ai/generate",{"prompt":"Synthetic"},status=503)
        record("Protected integrations enforced; external notification and AI activation blocked")
        browser.close()
    (EVIDENCE/"results.json").write_text(json.dumps({"results":results,"count":len(results)},indent=2))
finally:
 for process,log in reversed(processes):
    if process.poll() is None:
        try:os.killpg(process.pid,signal.SIGINT);process.wait(timeout=6)
        except subprocess.TimeoutExpired:os.killpg(process.pid,signal.SIGKILL);process.wait()
        except ProcessLookupError:pass
    log.close()
 tmp_dir.cleanup()
