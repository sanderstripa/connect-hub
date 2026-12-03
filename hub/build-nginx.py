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
        # Some distributions build libcrypto.a with private compression
        # dependencies. The configure probe must link them after libcrypto.
        openssl_libs = []
        if shutil.which('pkg-config'):
            flags = subprocess.run(['pkg-config', '--static', '--libs', 'openssl'],
                                   capture_output=True, text=True)
            if flags.returncode == 0:
                openssl_libs = flags.stdout.split()
        if openssl_libs:
            openssl_conf = folder/'auto/lib/openssl/conf'
            probe = 'ngx_feature_libs="-lssl -lcrypto $NGX_LIBDL $NGX_LIBPTHREAD"'
            config = openssl_conf.read_text()
            if config.count(probe) != 1:
                raise RuntimeError('Unexpected Nginx OpenSSL linker probe')
            openssl_conf.write_text(config.replace(
                probe, 'ngx_feature_libs="'+' '.join(openssl_libs)+' $NGX_LIBDL $NGX_LIBPTHREAD"'))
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
        for flag, package, notice in (('-lz', 'zlib1g-dev', 'ZLIB-LICENSE'),
                                      ('-lzstd', 'libzstd-dev', 'ZSTD-LICENSE')):
            if flag in openssl_libs:
                shutil.copy2(pathlib.Path('/usr/share/doc')/package/'copyright', stage/notice)
        subprocess.run([str(destination),'-v'],check=True)
