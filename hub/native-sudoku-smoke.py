"""Native Sudoku regression checks against the real panel and compatible client."""
import http.client,json,os,pathlib,socket,sqlite3,subprocess,time


def check_mihomo(binary, profile, td, fixture_port):
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0))
        proxy_port = listener.getsockname()[1]
    directory = pathlib.Path(td)/'mihomo'
    directory.mkdir()
    config = directory/'profile.yaml'
    config.write_text(profile.replace('mixed-port: 7890', f'mixed-port: {proxy_port}', 1))
    with (directory/'client.log').open('wb') as log:
        client = subprocess.Popen([binary, '-d', str(directory), '-f', str(config)], stdout=log, stderr=log)
        try:
            for _ in range(80):
                if client.poll() is not None:
                    raise AssertionError('mihomo rejected the exported profile')
                try:
                    with socket.create_connection(('127.0.0.1', proxy_port), timeout=.1):
                        break
                except OSError:
                    time.sleep(.05)
            else:
                raise AssertionError('mihomo proxy did not start')
            connection = http.client.HTTPConnection('127.0.0.1', proxy_port, timeout=5)
            try:
                connection.request('GET', f'http://127.0.0.1:{fixture_port}/')
                response = connection.getresponse()
                assert response.status == 200 and b'connect-hub-real-xray' in response.read()
            finally:
                connection.close()
        finally:
            if client.poll() is None:
                client.terminate()
                try:
                    client.wait(timeout=8)
                except subprocess.TimeoutExpired:
                    client.kill()
                    client.wait()

def run(request,csrf,core,td,passed,result,fixture_port=None):
    a,b,laptop,laptop_cfg,tablet_cfg,phone_cfg,check=result
    generated=subprocess.run([str(core),'-keygen','-more',phone_cfg['key']],capture_output=True,text=True,check=True)
    split=next(line.split('Split Private Key:',1)[1].strip() for line in (generated.stdout+'\n'+generated.stderr).splitlines() if 'Split Private Key:' in line)
    check({**phone_cfg,'key':split},False)
    check(laptop_cfg);check(tablet_cfg)
    passed('an unregistered key derived from a revoked key cannot bypass native client access control')
    def api(path,payload=None):
        response=request(path,payload,csrf,json_body=payload is not None)
        assert response['success'],response.get('msg')
        return response.get('obj')
    rows=api('panel/api/inbounds/list');native=[row for row in rows if row['protocol']=='sudoku']
    assert len(native)==2 and all(row['id']>0 for row in native)
    office=next(row for row in native if row['remark']=='Office')
    settings=office['settings'];settings=json.loads(settings) if isinstance(settings,str) else settings
    client=next(c for c in settings['clients'] if c['sudokuKey']==laptop_cfg['key'])
    links=api('panel/api/clients/links/'+client['email'])
    assert 'sudoku://' in json.dumps(links),'ordinary client links omit Sudoku'
    update={'id':office['id'],'remark':'Office','protocol':'sudoku','port':office['port'],'listen':'127.0.0.1','settings':json.dumps(settings),'streamSettings':'','sniffing':'','shareAddrStrategy':'custom','shareAddr':'127.0.0.1','trafficReset':'never','trafficResetDay':1,'subSortIndex':1}
    api('panel/api/inbounds/update/'+str(office['id']),update)
    listeners=subprocess.check_output(['ss','-H','-ltn'],text=True)
    assert any(line.split()[3]==f"127.0.0.1:{office['port']}" for line in listeners.splitlines()),'standard listen field was ignored'
    check(laptop_cfg)
    passed('standard positive-ID inbound list, client links, inbound edit and listen-address binding work for Sudoku')
    # Exercise a non-default configuration against the real compatible client.
    # Preserve all existing keys, and restore the old options before later tests.
    settings['advanced']={'paddingMin':5,'paddingMax':15,'httpMaskEnabled':True,'httpMaskMode':'ws','httpMaskPath':'office','pureDownlink':True}
    update['settings']=json.dumps(settings)
    api('panel/api/inbounds/update/'+str(office['id']),update)
    export=request('panel/hub/api/sudoku/inbounds/'+a+'/devices/'+laptop+'/export',{},csrf,json_body=True)
    assert export['success'],export
    config=export['obj']['config']
    assert config['key']==laptop_cfg['key'] and config['httpmask']['mode']=='ws' and not config['httpmask']['disable'] and config['httpmask']['path_root']=='office' and config['enable_pure_downlink'] and config['padding_min']==5
    check(config)
    check(tablet_cfg)
    settings['table']='up_ascii_down_entropy'
    settings['advanced']={'paddingMin':2,'paddingMax':7,'multiplex':'auto','clientMultiplex':'on','httpMaskEnabled':True,'httpMaskMode':'auto','clientHTTPMaskMode':'stream','httpMaskPath':'presettest','suspiciousAction':'silent','customTables':['xxppvvvv','ppxxvvvv','xpxvvpvv','vvxxppvv']}
    update['settings']=json.dumps(settings)
    api('panel/api/inbounds/update/'+str(office['id']),update)
    export=request('panel/hub/api/sudoku/inbounds/'+a+'/devices/'+laptop+'/export',{},csrf,json_body=True)
    assert export['success'],export
    config=export['obj']['config']
    assert config['multiplex']=='on' and config['httpmask']['mode']=='stream' and len(config['custom_tables'])==4 and config['padding_min']==2
    check(config)
    check(tablet_cfg)
    # Keep each scenario independent of the preceding option overrides.
    cases = (
        ('AES-GCM, entropy table and single custom table', 'aes-128-gcm',
         'prefer_entropy', {'customTable': 'xpxvvpvv', 'paddingMin': 100, 'paddingMax': 100}),
        ('unencrypted mode and asymmetric entropy table', 'none',
         'up_entropy_down_ascii', {'paddingMin': 0, 'paddingMax': 0}),
        ('HTTPMask legacy', 'chacha20-poly1305', 'prefer_ascii',
         {'httpMaskEnabled': True, 'httpMaskMode': 'legacy'}),
        ('HTTPMask poll', 'chacha20-poly1305', 'prefer_ascii',
         {'httpMaskEnabled': True, 'httpMaskMode': 'poll', 'httpMaskPath': 'office'}),
    )
    for label, aead, table, advanced in cases:
        settings.update(aead=aead, table=table, advanced=advanced)
        update['settings'] = json.dumps(settings)
        api('panel/api/inbounds/update/'+str(office['id']), update)
        config = api('panel/hub/api/sudoku/inbounds/'+a+'/devices/'+laptop+'/export', {})['config']
        assert config['key'] == laptop_cfg['key']
        assert config['aead'] == aead and config['ascii'] == table
        assert config['padding_min'] == advanced.get('paddingMin', 0)
        assert config['padding_max'] == advanced.get('paddingMax', 0)
        if 'customTable' in advanced:
            assert config['custom_table'] == advanced['customTable']
        if 'httpMaskMode' in advanced:
            assert not config['httpmask']['disable']
            assert config['httpmask']['mode'] == advanced['httpMaskMode']
        check(config)
        passed('native Sudoku forwards traffic with '+label)
    settings['aead']='chacha20-poly1305'
    settings['table']='prefer_ascii'
    settings.pop('advanced')
    update['settings']=json.dumps(settings)
    api('panel/api/inbounds/update/'+str(office['id']),update)
    for padding_min, padding_max in ((-1, 0), (0, 101), (10, 9)):
        invalid = {**settings, 'advanced': {'paddingMin': padding_min, 'paddingMax': padding_max}}
        response = request('panel/api/inbounds/update/'+str(office['id']),
                           {**update, 'settings': json.dumps(invalid)}, csrf, json_body=True)
        assert not response['success'], 'invalid padding configuration was accepted'
    config = api('panel/hub/api/sudoku/inbounds/'+a+'/devices/'+laptop+'/export', {})['config']
    assert config['key'] == laptop_cfg['key']
    assert config['padding_min'] == config['padding_max'] == 0
    check(laptop_cfg)
    passed('advanced Sudoku options survive API edits, export matching settings and forward real traffic without rotating keys')
    if mihomo := os.environ.get('CONNECT_HUB_TEST_MIHOMO'):
        identity = {'inboundId': office['id'], 'clientId': client['id'],
                    'host': '127.0.0.1', 'port': office['port'], 'name': 'Office'}
        profile = api('panel/hub/api/sudoku-profiles', [identity])[f"{office['id']}:{client['id']}"]
        yaml = request(profile['path'], raw=True).decode()
        assert yaml == profile['config']
        check_mihomo(mihomo, yaml, td, fixture_port)
        passed('signed Sudoku YAML imports into mihomo and forwards real HTTP')
    for _ in range(40):
        rows=api('panel/api/inbounds/list');office=next(row for row in rows if row['id']==office['id'])
        if int(office['up'])+int(office['down'])>0:break
        time.sleep(.25)
    else:raise AssertionError('real Sudoku traffic is absent from ordinary inbound accounting')
    passed('real Sudoku traffic appears in the ordinary panel counters')
    backup=request('panel/api/server/getDb',raw=True);assert backup.startswith(b'SQLite format 3')
    path=pathlib.Path(td)/'native-sudoku-backup.db';path.write_bytes(backup)
    with sqlite3.connect(path) as db:
        saved=[json.loads(row[0]) for row in db.execute("select settings from inbounds where protocol='sudoku'")]
    assert len(saved)==2 and any(c['sudokuKey']==laptop_cfg['key'] for s in saved for c in s['clients'])
    assert all(s['masterKey'] and s['publicKey'] for s in saved)
    passed('ordinary database backup includes every native Sudoku server identity and device key')
