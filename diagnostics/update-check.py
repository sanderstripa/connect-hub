import os,pathlib,tempfile,socket,subprocess,secrets,sqlite3,http.cookiejar,urllib.request,urllib.parse,time,json
p=pathlib.Path('/tmp/ch-old-exact/connect-hub')
with tempfile.TemporaryDirectory(prefix='ch-129-test-') as td:
 s=pathlib.Path(td)
 for d in ('db','log','integrations'):(s/d).mkdir()
 with socket.socket() as sock:sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
 env={**os.environ,'XUI_DB_FOLDER':str(s/'db'),'XUI_DB_TYPE':'sqlite','XUI_DB_DSN':'','XUI_PORT':'','XUI_LOG_FOLDER':str(s/'log'),'XUI_BIN_FOLDER':str(p/'bin'),'XUI_MAIN_FOLDER':str(p),'CONNECT_HUB_INTEGRATIONS_DIR':str(s/'integrations'),'CONNECT_HUB_SUDOKU':'0'}
 pw=secrets.token_hex(24)
 base=f'http://127.0.0.1:{port}/probe/'
 binary=str(p/'connect-hub')
 with open('/tmp/ch-old-exact/panel.log','w') as log:
  subprocess.run([binary,'setting','-username','probe','-password',pw,'-port',str(port),'-listenIP','127.0.0.1','-webBasePath','/probe/','-parallelTest'],env=env,stdout=log,stderr=log,check=True)
  database,=(s/'db').glob('*.db')
  with sqlite3.connect(database) as db:
   for key,value in [('publicIpv4Override','192.0.2.10'),('publicIpv6Override','2001:db8::10'),('publicIpv6Detect','false')]:
    db.execute('DELETE FROM settings WHERE key=?',(key,));db.execute('INSERT INTO settings (key,value) VALUES (?,?)',(key,value))
  proc=subprocess.Popen([binary],cwd=s,env=env,stdout=log,stderr=log)
  try:
   client=urllib.request.build_opener(urllib.request.ProxyHandler({}),urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
   def api(path, data=None, csrf=None):
    req=urllib.request.Request(base+path,data=None if data is None else urllib.parse.urlencode(data).encode(),headers={'X-CSRF-Token':csrf} if csrf else {})
    with client.open(req,timeout=30) as resp:return json.load(resp)
   for i in range(60):
    try:
     csrf=api('csrf-token')['obj'];break
    except OSError:time.sleep(.25)
   else:raise RuntimeError('No server')
   assert api('login',{'username':'probe','password':pw},csrf)['success']
   csrf=api('csrf-token')['obj']
   print('PANEL VERSION', subprocess.check_output([binary,'-v'],text=True).strip(),flush=True)
   print('LIVE UPDATE RESPONSE',json.dumps(api('panel/api/server/getPanelUpdateInfo',csrf=csrf)),flush=True)
   subprocess.run(['node','diagnostics/update-ui.mjs'],input=json.dumps({'base':base,'pw':pw}),text=True,check=True)
  finally:proc.terminate();proc.wait(timeout=20)
