#!/usr/bin/env python3
"""Build a dedicated, statically linked Nginx for managed HTTPS inbounds.
No OS Nginx service, configuration or package is installed or modified.
The original official source commit is locked in dependencies.json.
"""
import os,pathlib,shutil,subprocess,tempfile

def build(destination,stage,source):
    with tempfile.TemporaryDirectory(prefix='connect-hub-nginx-') as tmp:
        folder=pathlib.Path(tmp)
        subprocess.run(['git','init','-q',str(folder)],check=True)
        subprocess.run(['git','-C',str(folder),'fetch','--depth=1',source['repository'],'refs/tags/'+source['tag']],check=True)
        subprocess.run(['git','-C',str(folder),'checkout','--detach','FETCH_HEAD'],check=True)
        actual=subprocess.check_output(['git','-C',str(folder),'rev-parse','HEAD'],text=True).strip()
        if actual!=source['revision']:raise RuntimeError('Nginx source revision mismatch')
        subprocess.run(['sh','auto/configure','--with-http_ssl_module','--without-pcre',
                        '--without-http_rewrite_module','--without-http_gzip_module',
                        '--without-http_auth_basic_module','--without-http_fastcgi_module',
                        '--without-http_uwsgi_module','--without-http_scgi_module',
                        '--with-ld-opt=-static'],cwd=folder,check=True)
        subprocess.run(['make','-j'+str(min(os.cpu_count() or 2,8))],cwd=folder,check=True)
        shutil.copy2(folder/'objs/nginx',destination)
        destination.chmod(0o755)
        shutil.copy2(folder/'LICENSE',stage/'NGINX-LICENSE')
        openssl_notice=pathlib.Path('/usr/share/doc/libssl-dev/copyright')
        if openssl_notice.is_file():shutil.copy2(openssl_notice,stage/'OPENSSL-LICENSE')
        else:raise RuntimeError('OpenSSL redistribution notices missing')
        subprocess.run([str(destination),'-v'],check=True)
