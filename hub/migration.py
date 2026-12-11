"""Native systemd installations. Never modify the source database."""
import contextlib
import fcntl
import hashlib
import json
import os
import signal
from pathlib import Path
import re
import shutil
import socket
import sqlite3
import ssl
import subprocess
import sys
import time
import uuid

DATA = Path('/etc/connect-hub')
DB = DATA / 'connect-hub.db'
OLD = Path('/etc/x-ui/x-ui.db')
ROOT = DATA / 'migration'
HUB = 'connect-hub.service'
SOURCE = 'x-ui.service'
LEGACY = '/usr/local/x-ui/x-ui'
KEY = 'node_token_key.json'
FILES = (DB.name, KEY, 'initial-access.txt')


class Blocked(Exception):
    pass


def require(value, message):
    if not value:
        raise Blocked(message)


def system(*args):
    return subprocess.run(['systemctl', *args], capture_output=True, text=True, timeout=100, check=True).stdout.strip()


def state(unit, prop):
    return system('show', unit, '-p', prop, '--value')


def write(path, data):
    tmp = path.with_suffix('.tmp')
    tmp.write_bytes(data)
    tmp.replace(path)


@contextlib.contextmanager
def read(path):
    with contextlib.closing(sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)) as db:
        db.execute('pragma trusted_schema=off')
        db.execute('pragma query_only=on')
        yield db


def snapshot(src, dst):
    with read(src) as db, contextlib.closing(sqlite3.connect(dst)) as out:
        db.backup(out)
        out.execute('pragma journal_mode=delete')


# Exact update triggers from MHSanaei/3x-ui v3.12.0 (0ed4e03).
# The Hub migrator recreates them after upgrading the snapshot.
V312_TRIGGERS = {
    'snapshot_revision_inbounds_update': '4225d73485d96d60e5cd66ed5bd980eb74444814d964d39ecb70f165d555d788',
    'snapshot_revision_clients_update': 'a7776bf8e9600c1533fe2a311ba4b7c22e0b6205ce123d7ee586cba57b28fb40',
}


def schema(db, triggers=()):
    result = {}
    for name, kind, sql in db.execute("select name,type,sql from sqlite_master where name not like 'sqlite_%'"):
        if kind == 'trigger' and (sql in triggers or V312_TRIGGERS.get(name) == hashlib.sha256(sql.encode()).hexdigest()):
            continue
        require(kind in ('table', 'index') and 'VIRTUAL TABLE' not in sql.upper(), 'Unsupported SQL objects')
        if kind == 'table':
            require(re.fullmatch('[a-zA-Z0-9_]+', name), 'Invalid table')
            result[name] = {r[1] for r in db.execute('select * from pragma_table_xinfo(?)', (name,))}
    return result


def inspect(src, source_only=False):
    with contextlib.ExitStack() as stack:
        db = stack.enter_context(read(src))
        target = None if source_only else stack.enter_context(read(DB))
        triggers = {row[0] for row in target.execute("select sql from sqlite_master where type='trigger'")} if target else set()
        tables = schema(db,triggers)
        supported = schema(target,triggers) if target else tables
        require({'users','settings','inbounds','client_traffics'} <= tables.keys(), 'Expected 3X-UI SQLite database')
        extra = [t for t in tables if not tables[t] <= supported.get(t, set())]
        require(not extra, 'Incompatible schema: ' + ', '.join(extra))
        require(db.execute('pragma integrity_check').fetchone() == ('ok',), 'SQLite integrity check failed')
        if 'nodes' in tables and db.execute('select 1 from nodes limit 1').fetchone():
            require(src == OLD and (OLD.parent/KEY).is_file() or src.parent.name=='source' and (src.parent/KEY).is_file() or src==DB and (DATA/KEY).is_file(), 'External node encryption key required')
        require(not db.execute('pragma foreign_key_check').fetchone(), 'Broken references')
        require(db.execute('select 1 from users limit 1').fetchone(), 'Missing panel account')
        opts = dict(db.execute('select key,value from settings'))
        for prefix in ('web','sub'):
            cert, key = [opts.get(prefix + k,'') for k in ('CertFile','KeyFile')]
            if cert or key:
                require(cert and key and Path(cert).is_absolute() and Path(key).is_absolute(), 'Missing TLS files')
                ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER).load_cert_chain(cert,key,password='')
        if opts.get('xrayTemplateConfig'):
            template = json.loads(opts['xrayTemplateConfig'])
            require(isinstance(template,dict) and 'outbounds' in template,'Invalid Xray template')
        ports = [int(opts.get('webPort',2053))]
        if opts.get('subEnable','true') == 'true':
            ports.append(int(opts.get('subPort',2096)))
        for port, protocol, settings, stream in db.execute('select port,protocol,settings,stream_settings from inbounds where enable=1'):
            require(protocol in ('vless','vmess','trojan','shadowsocks','http','socks','mixed'), 'Unsupported inbound protocol')
            json.loads(settings)
            config = json.loads(stream or '{}')
            for item in config.get('tlsSettings',{}).get('certificates',[]):
                for name in ('certificateFile','keyFile'):
                    if item.get(name):
                        require(Path(item[name]).is_absolute() and Path(item[name]).is_file(), 'Missing Xray TLS file')
            ports.append(int(port))
        require(len(set(ports)) == len(ports) and all(0<p<65536 for p in ports), 'Listener conflict')
        path = opts.get('webBasePath','/')
        require(re.fullmatch('/[a-zA-Z0-9_./-]*',path), 'Unsupported panel path')
        return dict(ports=ports,path=path,tls=bool(opts.get('webCertFile')),inbounds=db.execute('select count(*) from inbounds').fetchone()[0])


def verify_identity(source):
    """Compare stable fields after Hub's own schema migrations have run."""
    checks = {
        'users': 'id username password',
        'clients': 'id email sub_id uuid password auth flow security secret limit_ip total_gb expiry_time',
        'client_inbounds': 'client_id inbound_id flow_override',
        'client_traffics': 'email inbound_id total expiry_time',
        'inbounds': 'id port protocol stream_settings total expiry_time',
    }
    with read(source) as before, read(DB) as after:
        for table, names in checks.items():
            cols = {r[1] for r in before.execute('select * from pragma_table_info(?)',(table,))}
            fields = [name for name in names.split() if name in cols]
            if not fields:
                continue
            query = 'select '+','.join(fields)+' from '+table+' order by '+','.join(fields)
            from itertools import zip_longest
            for old,new in zip_longest(before.execute(query),after.execute(query)):
                require(old == new, 'Changed migration data: '+table)
        for table in ('client_traffics','inbounds'):
            cols = {r[1] for r in before.execute('select * from pragma_table_info(?)',(table,))}
            if {'up','down','id'} <= cols:
                counters = dict((r[0],r[1:]) for r in after.execute('select id,up,down from '+table))
                for identity,up,down in before.execute('select id,up,down from '+table):
                    new = counters.get(identity)
                    require(new and (new[0] or 0)>=(up or 0) and (new[1] or 0)>=(down or 0),'Traffic counter regression')
        target = dict(after.execute('select key,value from settings'))
        for key,value in before.execute('select key,value from settings'):
            if key.startswith(('web','sub')) or key == 'xrayTemplateConfig':
                require(target.get(key)==value,'Changed panel, subscription or Xray configuration')


def health(info):
    for _ in range(30):
        try:
            for port in info['ports']:
                with socket.create_connection(('127.0.0.1',port),timeout=1):
                    pass
            url = ('https' if info['tls'] else 'http') + '://127.0.0.1:' + str(info['ports'][0]) + info['path']
            subprocess.run(['curl','--noproxy','*','-kfs','--max-time','3','-o','/dev/null',url],check=True)
            system('is-active',HUB)
            return
        except (OSError,subprocess.CalledProcessError):
            time.sleep(1)
    raise Blocked('Panel or listener unavailable')


def save(folder):
    folder.mkdir()
    snapshot(DB,folder / DB.name)
    for name in FILES[1:]:
        if (DATA/name).exists():
            shutil.copyfile(DATA/name,folder/name)


def replace(folder):
    for suffix in ('-wal','-shm','-journal'):
        Path(str(DB)+suffix).unlink(missing_ok=True)
    for name in FILES:
        if (folder/name).exists():
            tmp = DATA/(name+'.incoming')
            shutil.copyfile(folder/name,tmp)
            tmp.replace(DATA/name)
        else:
            (DATA/name).unlink(missing_ok=True)


def restore(folder, meta):
    system('stop',HUB)
    replace(folder)
    if meta['enabled']:
        system('enable',SOURCE)
    if meta['active']:
        system('start',SOURCE)
    system('start',HUB)


def record(job, meta, status):
    meta['status'] = status
    write(job/'status.json',json.dumps(meta).encode())


def local_preflight():
    version = subprocess.check_output([LEGACY,'-v'],timeout=10,text=True).strip()
    require(re.fullmatch(r'v?3\.1[12]\.\d+',version),'Unsupported 3X-UI version')
    require(OLD.is_file() and not OLD.is_symlink(),'Missing x-ui.db')
    for drop in state(SOURCE,'DropInPaths').split():
        require(Path(drop).name=='10-xui-sandbox.conf' and all(
            line.strip().startswith(('#','[Service]','ReadWritePaths=','ReadWriteDirectories=','SystemCallFilter=','SystemCallErrorNumber='))
            for line in Path(drop).read_text().splitlines() if line.strip()),'Custom service overrides')
    for f in ('/etc/default/x-ui','/etc/conf.d/x-ui','/etc/sysconfig/x-ui'):
        if Path(f).exists():
            require(not re.search(r'(?m)^\s*(?:export\s+)?(?:XUI_|NODE_TOKEN)',Path(f).read_text()),'Custom 3X-UI environment')
    mode = state(SOURCE,'UnitFileState')
    require(mode in ('enabled','disabled'),'Unsupported x-ui service')
    return dict(version=version,active=state(SOURCE,'ActiveState')=='active',enabled=mode=='enabled')


def preflight():
    meta = local_preflight()
    info = inspect(OLD, source_only=not DB.is_file())
    # Only advertise categories that are actually present. Related settings
    # travel as one dependency group; traffic counters may be omitted separately.
    with read(OLD) as db:
        tables = {r[0] for r in db.execute("select name from sqlite_master where type='table'")}
        opts = dict(db.execute('select key,value from settings'))
        template = json.loads(opts.get('xrayTemplateConfig') or '{}')
        streams = [json.loads(row[0] or '{}') for row in db.execute('select stream_settings from inbounds')]
        configured = bool(info['inbounds'])
        clients = []
        inbound_settings = [json.loads(row[0] or '{}') for row in db.execute('select settings from inbounds')]
        for settings in inbound_settings:
            clients.extend(settings.get('clients') or [])
        has_clients = bool(clients or ('clients' in tables and db.execute('select 1 from clients limit 1').fetchone()))
        certs = any(row.get('tlsSettings',{}).get('certificates') for row in streams)
        limits = any(c.get('totalGB') or c.get('limitIp') for c in clients)
        expiry = any(c.get('expiryTime') for c in clients)
        for table, fields in [('inbounds',('total','expiry_time')),('clients',('total_gb','expiry_time')),('client_traffics',('total','expiry_time'))]:
            cols = {r[1] for r in db.execute('select * from pragma_table_info(?)',(table,))}
            for i, field in enumerate(fields):
                if field in cols and db.execute('select 1 from '+table+' where '+field+' != 0 limit 1').fetchone():
                    if i == 0: limits = True
                    else: expiry = True
        stats = any(db.execute('select 1 from '+table+' limit 1').fetchone()
                    for table in ('client_traffics','outbound_traffics','inbounds') if table in tables)
        present = dict(inbounds=configured,clients=has_clients,keys=has_clients or configured,transports=bool(streams),
                       tls=bool(info['tls'] or certs),
                       reality=any(row.get('realitySettings') for row in streams),
                       subscriptions=bool(opts.get('subEnable','true')=='true'),limits=limits,
                       expiry=expiry,statistics=stats,outbounds=bool(template.get('outbounds')),
                       routing=bool(template.get('routing')),dns=bool(template.get('dns')),other=bool(opts))
    return dict(version=meta['version'],present=present,requiresTargetValidation=not DB.is_file())


def omit_statistics(path):
    # Work solely on the private snapshot; never modify the live source.
    with contextlib.closing(sqlite3.connect(path)) as db:
        with db:
            for table in ('inbounds','client_traffics','outbound_traffics'):
                columns = {r[1] for r in db.execute('select * from pragma_table_info(?)',(table,))}
                fields = [name for name in ('up','down','all_time') if name in columns]
                if fields:
                    db.execute('update '+table+' set '+','.join(name+'=0' for name in fields))


def select_snapshot(path, fallback, omitted):
    """Apply optional omissions only to the staged copy; core identities stay linked."""
    require(set(omitted) <= {'statistics','limits','expiry','outbounds','routing','dns'}, 'Unknown migration category')
    if 'statistics' in omitted:
        omit_statistics(path)
    with contextlib.closing(sqlite3.connect(path)) as db:
        with db:
            if 'limits' in omitted or 'expiry' in omitted:
                for table in ('inbounds','clients','client_traffics'):
                    columns = {r[1] for r in db.execute('select * from pragma_table_info(?)',(table,))}
                    fields = set()
                    if 'limits' in omitted:
                        fields |= {'total','total_gb','limit_ip'}
                    if 'expiry' in omitted:
                        fields.add('expiry_time')
                    fields &= columns
                    if fields:
                        db.execute('update '+table+' set '+','.join(name+'=0' for name in sorted(fields)))
                for rowid, raw in db.execute('select rowid,settings from inbounds').fetchall():
                    settings = json.loads(raw)
                    for client in settings.get('clients') or []:
                        for field in (('totalGB','limitIp') if 'limits' in omitted else ()) + (('expiryTime',) if 'expiry' in omitted else ()):
                            if field in client:
                                client[field] = 0
                    db.execute('update inbounds set settings=? where rowid=?',(json.dumps(settings,separators=(',',':')),rowid))
            template_fields = set(omitted) & {'outbounds','routing','dns'}
            if template_fields:
                # Routing and outbound tags are coupled. DNS can also reference them.
                require(template_fields == {'outbounds','routing','dns'}, 'Xray template sections must be selected together')
                with read(fallback) as default:
                    row = default.execute("select value from settings where key='xrayTemplateConfig'").fetchone()
                if row:
                    db.execute("update settings set value=? where key='xrayTemplateConfig'",(row[0],))
                else:
                    db.execute("delete from settings where key='xrayTemplateConfig'")
    return


def migrate(job, local, include_statistics=True, omitted=()):
    meta = dict(id=job.name,time=int(time.time()),local=local,active=False,enabled=False)
    record(job,meta,'checking')
    before = job/'before'
    incoming = job/'source'
    incoming.mkdir()
    stopped = False
    saved = False
    try:
        require(DB.is_file() and state(HUB,'ActiveState')=='active','Native SQLite installation required')
        if local:
            meta.update(local_preflight())
            inspect(OLD)
        else:
            require(not OLD.exists() and state(SOURCE,'ActiveState')=='inactive','Use local migration on this host')
            inspect(job/'upload.db')
        record(job,meta,'switching')
        stopped = True
        if local:
            system('stop',SOURCE)
            if meta['enabled']:
                system('disable',SOURCE)
        system('stop',HUB)
        save(before)
        saved = True
        meta['saved'] = True
        record(job,meta,'switching')
        snapshot(OLD if local else job/'upload.db',incoming/DB.name)
        if local and (OLD.parent/KEY).is_file():
            shutil.copyfile(OLD.parent/KEY,incoming/KEY)
        exclusions = set(omitted) | ({'statistics'} if not include_statistics else set())
        if exclusions:
            select_snapshot(incoming/DB.name,before/DB.name,exclusions)
        meta['omitted'] = sorted(exclusions)
        info = inspect(incoming/DB.name)
        for port in info['ports']:
            with socket.socket() as sock:
                sock.setsockopt(socket.SOL_SOCKET,socket.SO_REUSEADDR,1)
                sock.bind(('',port))
        access = dict(line.split('=',1) for line in (DATA/'initial-access.txt').read_text().splitlines() if '=' in line)
        from urllib.parse import urlsplit
        host = urlsplit(access['URL']).hostname
        if ':' in host:
            host = '['+host+']'
        scheme = 'https' if info['tls'] else 'http'
        tail = ':'+str(info['ports'][0])+info['path']
        with read(incoming/DB.name) as db:
            columns = {row[1] for row in db.execute('pragma table_info(users)')}
            username = db.execute('select username from users order by id limit 1').fetchone()[0] if 'username' in columns else ''
        require('\n' not in username and '\r' not in username, 'Invalid panel username')
        write(incoming/'initial-access.txt',f'URL={scheme}://{host}{tail}\nLOCAL_URL={scheme}://127.0.0.1{tail}\nUSERNAME={username}\nPASSWORD=\n'.encode())
        replace(incoming)
        system('start',HUB)
        health(info)
        verify_identity(incoming/DB.name)
        record(job,meta,'verified')
    except Exception as exc:
        meta['error'] = str(exc) if isinstance(exc,Blocked) else type(exc).__name__
        if __name__=='__main__':
            for sig in (signal.SIGTERM,signal.SIGINT,signal.SIGHUP):
                signal.signal(sig,signal.SIG_IGN)
        with contextlib.suppress(OSError):
            record(job,meta,'recovering' if stopped else 'blocked')
        if stopped:
            if saved:
                restore(before,meta)
            else:
                if meta['enabled']:
                    system('enable',SOURCE)
                if meta['active']:
                    system('start',SOURCE)
                system('start',HUB)
            record(job,meta,'rolled-back')
        raise


def history():
    return [json.loads(p.read_bytes()) for p in sorted(ROOT.glob('*/status.json'),key=lambda p:p.stat().st_mtime_ns,reverse=True)]


def run(action, job=None, include_statistics=True, omitted=()):
    os.umask(0o077)
    ROOT.mkdir(mode=0o700,exist_ok=True)
    with (ROOT/'lock').open('a') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        entries = history()
        last = next((e for e in entries if e['status'] not in ('blocked','rolled-back')),None)
        for staged in ROOT.glob('*/upload.db'):
            if not (staged.parent/'status.json').exists() and time.time()-staged.stat().st_mtime>3600:
                staged.unlink(missing_ok=True)
        if action=='status':
            return dict(local=OLD.is_file(),history=entries[:50])
        if action=='remove':
            require(last and last['local'] and last['status']=='verified','Local migration required')
            require(state(SOURCE,'ActiveState')=='inactive' and state(SOURCE,'UnitFileState')=='disabled','Source must remain stopped')
            health(inspect(DB))
            folder = ROOT/last['id']
            unit = Path(state(SOURCE,'FragmentPath'))
            binary = Path('/usr/local/x-ui/x-ui')
            require(str(unit) in ('/etc/systemd/system/x-ui.service','/usr/lib/systemd/system/x-ui.service','/lib/systemd/system/x-ui.service'),'Custom service')
            require('/usr/local/x-ui/x-ui' in unit.read_text(),'Custom service executable')
            files = [unit,binary]
            cli = Path('/usr/bin/x-ui')
            if cli.exists() and not cli.is_symlink() and '/usr/local/x-ui' in cli.read_text():
                files.append(cli)
            archive = folder/('removed-'+uuid.uuid4().hex)
            archive.mkdir()
            for n,path in enumerate(files):
                require(path.is_file() and not path.is_symlink(),'Unexpected source file')
                shutil.copy2(path,archive/str(n))
            write(archive/'paths.json',json.dumps(list(map(str,files))).encode())
            try:
                for path in files:
                    path.unlink()
                system('daemon-reload')
                record(folder,last,'removed')
            except Exception:
                for n,path in enumerate(files):
                    if not path.exists():
                        shutil.copy2(archive/str(n),path)
                system('daemon-reload')
                raise
            return {}
        if action=='rollback' and last and last['status'] in ('checking','switching','recovering'):
            # No other worker holds the exclusive lock, so the previous one exited.
            folder = ROOT/last['id']
            if last['status']=='checking':
                record(folder,last,'blocked')
            else:
                if last.get('saved'):
                    restore(folder/'before',last)
                else:
                    if last['enabled']:
                        system('enable',SOURCE)
                    if last['active']:
                        system('start',SOURCE)
                    system('start',HUB)
                record(folder,last,'rolled-back')
            return {}
        if action=='rollback':
            require(last and last['status']=='verified','No verified migration')
            folder = ROOT/last['id']
            system('stop',HUB)
            try:
                save(folder/('fallback-'+uuid.uuid4().hex))
            except Exception:
                system('start',HUB)
                raise
            restore(folder/'before',last)
            record(folder,last,'rolled-back')
            return {}
        require(not last,'Previous migration still pending or active')
        require(action in ('local','import','check','preview'),'Unknown operation')
        if action=='check':
            return inspect(OLD)
        if job is None:
            job = ROOT/uuid.uuid4().hex
            job.mkdir()
        if action=='import':
            require(job and (job/'upload.db').is_file() and not (job/'status.json').exists(),'Invalid or expired upload')
        if action=='preview':
            upload = job/'upload.db'
            try:
                write(upload,sys.stdin.buffer.read(67108865))
                require(upload.stat().st_size<=67108864,'64 MiB limit')
                info = inspect(upload)
                return dict(info,token=job.name)
            except Exception:
                shutil.rmtree(job)
                raise
        try:
            migrate(job,action=='local',include_statistics,omitted)
        finally:
            (job/'upload.db').unlink(missing_ok=True)
        return {}


def interrupted(signum, frame):
    raise Blocked('Migration interrupted')


if __name__=='__main__':
    for sig in (signal.SIGTERM,signal.SIGINT,signal.SIGHUP):
        signal.signal(sig,interrupted)
    try:
        if sys.argv[1]=='preflight':
            print(json.dumps(preflight()))
            sys.exit(0)
        token = sys.argv[2] if len(sys.argv)>2 else ''
        require(not token or re.fullmatch('[0-9a-f]{32}',token),'Invalid token')
        print(json.dumps(run(sys.argv[1],ROOT/token if token else None,include_statistics=os.environ.get('CONNECT_HUB_MIGRATE_STATISTICS','1')=='1',omitted=json.loads(os.environ.get('CONNECT_HUB_MIGRATE_OMITTED','[]')))))
    except Exception as error:
        print(json.dumps(dict(error=str(error) if isinstance(error,Blocked) else type(error).__name__)))
        sys.exit(1)
