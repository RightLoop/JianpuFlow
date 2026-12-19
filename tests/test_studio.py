import http.client
import socket
import tempfile
from pathlib import Path
import threading
import unittest
from unittest.mock import patch

from studio import BUSY, LocalStudio, main


class ProjectTest(unittest.TestCase):
    def test_open_both_project_extensions(self):
        sample = Path(__file__).resolve().parents[1] / 'examples' / 'paper-kite.json'
        with tempfile.TemporaryDirectory() as folder:
            for suffix in ('.sim2midi', '.jianpuflow'):
                with self.subTest(suffix=suffix):
                    project = Path(folder) / ('纸风筝' + suffix)
                    project.write_bytes(sample.read_bytes())
                    with patch('sys.argv', ['jianpuflow', '--project', str(project), '--no-browser']), \
                         patch('builtins.print'), patch.object(LocalStudio, 'run', autospec=True) as run:
                        main()
                    html = run.call_args.args[0].home
                    self.assertIn('<title>JianpuFlow · 简谱有声</title>', html)
                    self.assertIn('"title": "纸风筝"', html)
                    self.assertEqual(project.read_bytes(), sample.read_bytes())


class ExitTest(unittest.TestCase):
    def test_interrupt_stops_normally(self):
        with LocalStudio(('127.0.0.1', 0), None) as studio:
            with patch.object(studio, 'serve_forever', side_effect=KeyboardInterrupt):
                studio.run()
            self.assertTrue(studio.closing.is_set())

    def test_shutdown_guards_and_port_release(self):
        with LocalStudio(('127.0.0.1', 0), None) as studio:
            host, port = studio.server_address
            thread = threading.Thread(target=studio.run, daemon=True)
            thread.start()

            def request(method='POST', headers=None):
                client = http.client.HTTPConnection(host, port, timeout=3)
                try:
                    client.request(method, '/shutdown', headers=headers or {})
                    response = client.getresponse()
                    response.read()
                    return response.status
                finally:
                    client.close()

            try:
                local = {'Origin': f'http://{host}:{port}', 'X-JianpuFlow': '1'}
                self.assertEqual(request('GET', local), 404)
                self.assertEqual(request(headers={'Origin': local['Origin']}), 403)
                self.assertEqual(request(headers={**local, 'Origin': 'null'}), 403)
                with BUSY:
                    self.assertEqual(request(headers=local), 409)
                self.assertFalse(studio.closing.is_set())
                self.assertEqual(request(headers=local), 200)
                thread.join(3)
                self.assertFalse(thread.is_alive())
            finally:
                if thread.is_alive():
                    studio.shutdown()
        with socket.socket() as probe:
            probe.settimeout(1)
            self.assertNotEqual(probe.connect_ex((host, port)), 0)
