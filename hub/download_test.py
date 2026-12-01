import io
import unittest
import urllib.error
from unittest.mock import patch

from download import download


class DownloadTests(unittest.TestCase):
    @patch('download.time.sleep')
    @patch('download.urllib.request.urlopen')
    def test_expired_redirect_retries_with_fresh_url(self, open_url, sleep):
        url = 'https://github.com/example/project/releases/download/v1/asset'
        open_url.side_effect = [
            urllib.error.HTTPError(url, 618, 'jwt:expired', {}, io.BytesIO()),
            io.BytesIO(b'asset'),
        ]
        self.assertEqual(download(url), b'asset')
        self.assertEqual(open_url.call_count, 2)
        self.assertEqual(open_url.call_args_list[0].args[0].full_url, url)
        self.assertTrue(open_url.call_args.args[0].full_url.startswith(url + '?connect_hub_retry='))
        sleep.assert_called_once_with(1)

    @patch('download.time.sleep')
    @patch('download.urllib.request.urlopen')
    def test_permanent_error_is_not_retried(self, open_url, sleep):
        url = 'https://github.com/example/project/releases/download/v1/asset'
        open_url.side_effect = urllib.error.HTTPError(url, 404, 'missing', {}, io.BytesIO())
        with self.assertRaises(urllib.error.HTTPError):
            download(url)
        open_url.assert_called_once()
        sleep.assert_not_called()

    @patch('download.urllib.request.urlopen')
    def test_oversized_response_rejected(self, open_url):
        open_url.return_value = io.BytesIO(b'asset')
        with self.assertRaises(ValueError):
            download('https://github.com/example/asset', limit=4)
        open_url.assert_called_once()
