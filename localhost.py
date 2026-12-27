from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import os,webbrowser
from pathlib import Path
os.chdir(Path(__file__).parent/'dist')
server=ThreadingHTTPServer(('127.0.0.1',8765),SimpleHTTPRequestHandler)
print('http://127.0.0.1:8765/Studio.html · Ctrl+C to stop')
webbrowser.open('http://127.0.0.1:8765/Studio.html')
server.serve_forever()
