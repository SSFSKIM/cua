# Receives the probe pages' visibility reports on 127.0.0.1:47626 and appends each to the log named on the command line.
#   python3 listen.py <log>
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

LOG = sys.argv[1]

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get('Content-Length', 0))).decode('utf-8', 'replace')
        with open(LOG, 'a') as f:
            f.write(body + '\n')
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()

    def log_message(self, *args):
        pass

HTTPServer(('127.0.0.1', 47626), Handler).serve_forever()
