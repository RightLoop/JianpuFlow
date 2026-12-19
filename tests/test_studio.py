import http.client
import socket
import threading
import unittest
from unittest.mock import patch

from studio import BUSY, LocalStudio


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
                local = {'Origin': f'http://{host}:{port}', 'X-Sim2MIDI': '1'}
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
