#!/usr/bin/env python3
"""LAN server for SILENT VECTOR co-op: static files + WebSocket relay.

    python3 tools/net-server.py [port]

The player who runs this is the host: the game simulation runs in their
browser, this server only serves the files and relays messages. Clients open
the printed address in a browser on the same Wi-Fi.

No dependencies, stdlib only.
"""
import base64
import hashlib
import json
import os
import socket
import struct
import sys
import threading
import time
import http.server
from urllib.parse import unquote, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# the relay exists to serve the game, not the repository: keep sources and
# tooling off the wire even on a trusted Wi-Fi
PUBLIC_DIRS = ('/css/', '/js/', '/assets/', '/media/')
PUBLIC_FILES = ('/', '/index.html', '/favicon.ico', '/README.md')
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 12000
GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

MAX_PLAYERS = 4          # host plus three agents
MAX_FRAME = 64 * 1024    # a snapshot is ~600 bytes; anything near this is abuse
MAX_MSGS_PER_SEC = 240   # the host sends 20 snaps/s, a client 30 inputs/s
MAX_MESSAGE = 32 * 1024  # hard cap on a reassembled message, fragments included
MAX_FRAGMENTS = 64       # a message split into more pieces is not one of ours
MAX_BAD_MESSAGES = 20    # garbage in a row: stop talking to that socket
CLOSE_PROTOCOL = 1002
CLOSE_POLICY = 1008
CLOSE_TOO_BIG = 1009


def lan_ip():
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('192.168.255.255', 9))
        return s.getsockname()[0]
    except OSError:
        pass
    finally:
        s.close()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if not ip.startswith('127.'):
                return ip
    except OSError:
        pass
    return '127.0.0.1'


class Peer:
    def __init__(self, sock, rfile):
        self.sock = sock
        self.rfile = rfile
        self.id = 0
        self.name = ''
        self.is_host = False
        self.joined = False
        self.alive = True
        self.window_start = 0.0
        self.window_count = 0
        self.lock = threading.Lock()

    def send(self, obj):
        data = json.dumps(obj, separators=(',', ':')).encode()
        head = bytearray([0x81])
        n = len(data)
        if n < 126:
            head.append(n)
        elif n < 65536:
            head.append(126)
            head += struct.pack('>H', n)
        else:
            head.append(127)
            head += struct.pack('>Q', n)
        with self.lock:
            try:
                self.sock.sendall(bytes(head) + data)
            except OSError:
                self.alive = False

    def close(self, code=1000, reason=b''):
        payload = struct.pack('>H', code) + reason
        head = bytearray([0x88])
        n = len(payload)
        if n < 126:
            head.append(n)
        else:
            head.append(126)
            head += struct.pack('>H', n)
        with self.lock:
            try:
                self.sock.sendall(bytes(head) + payload)
            except OSError:
                pass
        self.alive = False
        try:
            self.sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass

    def send_pong(self, payload):
        head = bytearray([0x8A])
        n = len(payload)
        if n < 126:
            head.append(n)
        else:
            head.append(126)
            head += struct.pack('>H', n)
        with self.lock:
            try:
                self.sock.sendall(bytes(head) + payload)
            except OSError:
                self.alive = False


class Hub:
    def __init__(self):
        self.lock = threading.Lock()
        self.peers = {}
        self.next_id = 1
        self.host = None

    def add(self, peer):
        with self.lock:
            peer.id = self.next_id
            self.next_id += 1
            self.peers[peer.id] = peer
        return peer.id

    def remove(self, peer):
        with self.lock:
            self.peers.pop(peer.id, None)
            was_host = self.host is peer
            if was_host:
                self.host = None
            others = [p for p in self.peers.values()]
        if was_host:
            for p in others:
                p.send({'t': 'host-left'})
        elif self.host:
            self.host.send({'t': 'peer-left', 'id': peer.id})

    def clients(self, exclude=None):
        with self.lock:
            return [p for p in self.peers.values() if p.joined and not p.is_host and p is not exclude]

    def roster(self):
        with self.lock:
            return [{'id': p.id, 'name': p.name} for p in self.peers.values() if p.joined]


HUB = Hub()


class Handler(http.server.SimpleHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def translate_path(self, path):
        # belt and braces: never hand out a file that resolves outside the repo
        target = super().translate_path(path)
        root = os.path.realpath(ROOT)
        real = os.path.realpath(target)
        if real != root and not real.startswith(root + os.sep):
            return os.path.join(root, 'index.html')
        return target

    def log_message(self, fmt, *args):
        if '/ws' in self.path:
            return
        sys.stderr.write('%s - %s\n' % (self.address_string(), fmt % args))

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_GET(self):
        if self.path.startswith('/net/info'):
            body = json.dumps({'ip': lan_ip(), 'port': PORT, 'host': HUB.host is not None}).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path.split('?')[0] == '/ws':
            self.do_ws()
            return
        # dotfiles (.git, .secrets) must never leave the machine. The check runs
        # on the decoded path: "/%2egit/config" must not slip past it.
        clean = unquote(urlsplit(self.path).path)
        if '\x00' in clean or any(part.startswith('.') for part in clean.split('/')):
            self.send_error(404, 'Not Found')
            return
        if clean not in PUBLIC_FILES and not clean.startswith(PUBLIC_DIRS):
            self.send_error(404, 'Not Found')
            return
        super().do_GET()

    def do_ws(self):
        key = self.headers.get('Sec-WebSocket-Key')
        if not key:
            self.send_error(400, 'WebSocket only')
            return
        accept = base64.b64encode(hashlib.sha1((key + GUID).encode()).digest()).decode()
        self.send_response(101, 'Switching Protocols')
        self.send_header('Upgrade', 'websocket')
        self.send_header('Connection', 'Upgrade')
        self.send_header('Sec-WebSocket-Accept', accept)
        self.end_headers()
        self.wfile.flush()

        peer = Peer(self.connection, self.rfile)
        HUB.add(peer)
        try:
            self.ws_loop(peer)
        except (OSError, ValueError, struct.error):
            pass
        finally:
            peer.alive = False
            HUB.remove(peer)
            self.close_connection = True

    def read_exact(self, rf, n):
        data = rf.read(n)
        while len(data) < n:
            more = rf.read(n - len(data))
            if not more:
                raise OSError('connection closed mid frame')
            data += more
        return data

    def unmask(self, data, mask):
        if not data:
            return b''
        out = bytearray(data)
        for i in range(len(out)):
            out[i] ^= mask[i & 3]
        return bytes(out)

    def spent(self, peer):
        # per second frame budget: a flood costs the sender its socket
        peer.window_count += 1
        now = time.time()
        if now - peer.window_start >= 1.0:
            peer.window_start = now
            peer.window_count = 1
            return True
        return peer.window_count <= MAX_MSGS_PER_SEC

    def ws_loop(self, peer):
        rf = self.rfile
        parts = []
        size = 0
        frags = 0
        in_message = False
        bad = 0
        while peer.alive:
            head = self.read_exact(rf, 2)
            fin = bool(head[0] & 0x80)
            opcode = head[0] & 0x0F
            if head[0] & 0x70:
                # RSV bits set: no extension was negotiated
                peer.close(CLOSE_PROTOCOL, b'rsv')
                break
            masked = head[1] & 0x80
            n = head[1] & 0x7F
            if n == 126:
                n = struct.unpack('>H', self.read_exact(rf, 2))[0]
            elif n == 127:
                n = struct.unpack('>Q', self.read_exact(rf, 8))[0]
            if not masked:
                peer.close(CLOSE_PROTOCOL, b'unmasked')
                break
            # refuse the size before reading a single byte of payload
            if n > MAX_FRAME or n > MAX_MESSAGE:
                peer.close(CLOSE_TOO_BIG, b'frame')
                break
            if not self.spent(peer):
                peer.close(CLOSE_POLICY, b'flood')
                break

            if opcode >= 0x8:
                # control frames may sit between fragments, but never split
                if not fin or n > 125:
                    peer.close(CLOSE_PROTOCOL, b'control')
                    break
                mask = self.read_exact(rf, 4)
                data = self.unmask(self.read_exact(rf, n), mask)
                if opcode == 0x8:
                    peer.alive = False
                    break
                if opcode == 0x9:
                    peer.send_pong(data)
                    continue
                if opcode == 0xA:
                    continue
                peer.close(CLOSE_PROTOCOL, b'opcode')
                break

            if opcode == 0x0:
                if not in_message:
                    peer.close(CLOSE_PROTOCOL, b'orphan continuation')
                    break
            elif opcode in (0x1, 0x2):
                if in_message:
                    peer.close(CLOSE_PROTOCOL, b'nested message')
                    break
                in_message = True
            else:
                peer.close(CLOSE_PROTOCOL, b'opcode')
                break

            mask = self.read_exact(rf, 4)
            data = self.unmask(self.read_exact(rf, n), mask)
            size += n
            frags += 1
            if size > MAX_MESSAGE or frags > MAX_FRAGMENTS:
                # the buffer never grows past MAX_MESSAGE, whatever the sender does
                peer.close(CLOSE_TOO_BIG, b'message')
                break
            parts.append(data)
            if not fin:
                continue

            raw = b''.join(parts)
            parts, size, frags = [], 0, 0
            in_message = False
            try:
                msg = json.loads(raw)
            except ValueError:
                bad += 1
                if bad >= MAX_BAD_MESSAGES:
                    peer.close(CLOSE_PROTOCOL, b'garbage')
                    break
                continue
            bad = 0
            self.handle_msg(peer, msg)

    def handle_msg(self, peer, msg):
        if not isinstance(msg, dict):
            return
        t = msg.get('t')
        if not isinstance(t, str):
            return
        if t == 'host':
            if HUB.host is not None and HUB.host is not peer:
                peer.send({'t': 'error', 'msg': 'HOST_TAKEN'})
                return
            peer.is_host = True
            peer.joined = True
            peer.name = str(msg.get('name') or 'HOST')[:14]
            HUB.host = peer
            peer.send({'t': 'hosted', 'id': peer.id, 'ip': lan_ip(), 'port': PORT,
                       'players': HUB.roster()})
        elif t == 'join':
            peer.name = str(msg.get('name') or 'AGENT')[:14]
            host = HUB.host
            if host is None:
                # no hello: a client must never believe it is in a session
                peer.send({'t': 'error', 'msg': 'NO_HOST'})
                return
            if len(HUB.clients(exclude=peer)) + 2 > MAX_PLAYERS:
                peer.send({'t': 'error', 'msg': 'FULL'})
                return
            peer.joined = True
            peer.send({'t': 'hello', 'id': peer.id, 'players': HUB.roster()})
            host.send({'t': 'peer', 'id': peer.id, 'name': peer.name})
        elif t == 'in':
            if not peer.joined or not isinstance(msg.get('d'), dict):
                return
            if HUB.host and HUB.host is not peer:
                msg['from'] = peer.id
                HUB.host.send(msg)
        elif t in ('snap', 'lobby', 'start', 'end', 'say'):
            if peer.is_host:
                for c in HUB.clients():
                    c.send(msg)
        elif t == 'leave':
            peer.alive = False
            try:
                peer.sock.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass


def main():
    os.chdir(ROOT)
    ip = lan_ip()
    print('SILENT VECTOR - LAN co-op server', flush=True)
    print('  open on this computer : http://%s:%d/' % (ip, PORT), flush=True)
    print('  open on the phones    : http://%s:%d/' % (ip, PORT), flush=True)
    print('  keep this window open, Ctrl+C to stop', flush=True)
    srv = http.server.ThreadingHTTPServer(('0.0.0.0', PORT), Handler)
    srv.daemon_threads = True
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('\nbye')
    finally:
        srv.server_close()


if __name__ == '__main__':
    main()
