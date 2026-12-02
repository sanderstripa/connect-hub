"""Bounded retries for public, checksum-pinned build downloads.

Only retry transient transport errors, never digest/signature failures.
A new URL on retry prevents a cached GitHub release redirect from serving an
already-expired signed asset URL.
"""
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid


def download(url, *, user_agent='Connect-Hub-build', limit=256 << 20):
    for attempt in range(3):
        target = url
        if attempt:
            parts = urllib.parse.urlsplit(url)
            query = parts.query + ('&' if parts.query else '') + 'connect_hub_retry=' + uuid.uuid4().hex
            target = urllib.parse.urlunsplit(parts._replace(query=query))
        req = urllib.request.Request(target, headers={
            'User-Agent': user_agent, 'Cache-Control': 'no-cache',
        })
        try:
            with urllib.request.urlopen(req, timeout=120) as response:
                data = response.read(limit + 1)
            if len(data) > limit:
                raise ValueError('release asset exceeds size limit')
            return data
        except urllib.error.HTTPError as error:
            status = error.code
            error.close()
            if attempt == 2 or not (status in (429, 618) or 500 <= status < 600):
                raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == 2:
                raise
        time.sleep(2 ** attempt)
