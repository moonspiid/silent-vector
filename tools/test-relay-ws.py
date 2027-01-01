#!/usr/bin/env python3
"""Raw-socket tests for the LAN relay's WebSocket framing.

    python3 tools/test-relay-ws.py [port]

Starts its own copy of tools/net-server.py, talks to it with hand written
frames, and checks the cases a browser never produces: fragmented messages,
orphan continuations, control frames in the middle of a fragment, declared
lengths that would exhaust memory, truncated frames and junk floods.
No dependencies, stdlib only.
"""
import json
import os
import socket
import struct
import subprocess
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 12031
GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'

results = []


def check(name, ok, detail=''):
    results.append(ok)
    print('%s  %s%s' % ('PASS' if ok else 'FAIL', name, ' — ' + detail if detail else ''), flush=True)


class Client:
    def __init__(self, timeout=3.0):
        self.sock = socket.create_connection(('127.0.0.1', PORT), timeout=timeout)
        key = 'dGhlIHNhbXBsZSBub25jZQ=='
        req = (
            'GET /ws HTTP/1.1\r\n'
            'Host: 127.0.0.1:%d\r\n'
            'Upgrade: websocket\r\n'
            'Connection: Upgrade\r\n'
            'Sec-WebSocket-Key: %s\r\n'
            'Sec-WebSocket-Version: 13\r\n\r\n' % (PORT, key)
        )
        self.sock.sendall(req.encode())
        head = b''
        while b'\r\n\r\n' not in head:
            chunk = self.sock.recv(1)
            if not chunk:
                raise OSError('handshake closed')
            head += chunk
        if b'101' not in head.split(b'\r\n')[0]:
            raise OSError('bad handshake: %r' % head[:60])

    def frame(self, opcode, payload=b'', fin=True, mask=True, declared=None):
        head = bytearray()
        head.append((0x80 if fin else 0) | opcode)
        n = len(payload) if declared is None else declared
        maskbit = 0x80 if mask else 0
        if n < 126:
            head.append(maskbit | n)
        elif n < 65536:
            head.append(maskbit | 126)
            head += struct.pack('>H', n)
        else:
            head.append(maskbit | 127)
            head += struct.pack('>Q', n)
        key = b'\x11\x22\x33\x44'
        if mask:
            head += key
            payload = bytes(b ^ key[i & 3] for i, b in enumerate(payload))
        self.sock.sendall(bytes(head) + payload)

    def recv_frame(self, timeout=3.0):
        self.sock.settimeout(timeout)
        head = self._read(2)
        opcode = head[0] & 0x0F
        fin = bool(head[0] & 0x80)
        n = head[1] & 0x7F
        if n == 126:
            n = struct.unpack('>H', self._read(2))[0]
        elif n == 127:
            n = struct.unpack('>Q', self._read(8))[0]
        masked = head[1] & 0x80
        mask = self._read(4) if masked else b'\0\0\0\0'
        data = self._read(n) if n else b''
        if masked:
            data = bytes(b ^ mask[i & 3] for i, b in enumerate(data))
        return opcode, data, fin

    def _read(self, n):
        buf = b''
        while len(buf) < n:
            chunk = self.sock.recv(n - len(buf))
            if not chunk:
                raise OSError('closed')
            buf += chunk
        return buf

    def json(self, timeout=3.0):
        opcode, data, _ = self.recv_frame(timeout)
        if opcode == 0x8:
            return {'t': '__close__', 'code': struct.unpack('>H', data[:2])[0] if len(data) >= 2 else 0}
        return json.loads(data)

    def close_code(self, timeout=3.0):
        while True:
            opcode, data, _ = self.recv_frame(timeout)
            if opcode == 0x8:
                return struct.unpack('>H', data[:2])[0] if len(data) >= 2 else 0

    def shutdown(self):
        try:
            self.sock.close()
        except OSError:
            pass


def rss_kb(pid):
    with open('/proc/%d/status' % pid) as fh:
        for line in fh:
            if line.startswith('VmRSS:'):
                return int(line.split()[1])
    return 0


def main():
    env = dict(os.environ)
    server = subprocess.Popen([sys.executable, os.path.join(ROOT, 'tools', 'net-server.py'), str(PORT)],
                              cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(50):
            try:
                urllib.request.urlopen('http://127.0.0.1:%d/net/info' % PORT, timeout=0.3).read()
                break
            except Exception:
                time.sleep(0.1)

        # 1. a whole message still works
        c = Client()
        c.frame(0x1, json.dumps({'t': 'host', 'name': 'HOST'}).encode())
        reply = c.json()
        check('a normal frame is still accepted', reply.get('t') == 'hosted', reply.get('t', ''))
        c.shutdown()
        time.sleep(0.1)

        # 2. one message split over three frames
        c = Client()
        blob = json.dumps({'t': 'host', 'name': 'SPLIT'}).encode()
        a, b = blob[:6], blob[6:12]
        c.frame(0x1, a, fin=False)
        c.frame(0x0, b, fin=False)
        c.frame(0x0, blob[12:], fin=True)
        reply = c.json()
        check('a fragmented message is reassembled', reply.get('t') == 'hosted', reply.get('t', ''))
        c.shutdown()
        time.sleep(0.1)

        # 3. a ping between two fragments
        c = Client()
        c.frame(0x1, b'{"t":"ho', fin=False)
        c.frame(0x9, b'alive')
        opcode, data, _ = c.recv_frame()
        got_pong = opcode == 0xA and data == b'alive'
        c.frame(0x0, b'st","name":"PING"}')
        reply = c.json()
        check('a ping inside a fragment is answered', got_pong, 'opcode 0x%X' % opcode)
        check('the message survives the ping', reply.get('t') == 'hosted', reply.get('t', ''))
        c.shutdown()
        time.sleep(0.1)

        # 4. continuation with nothing to continue
        c = Client()
        c.frame(0x0, b'orphan')
        check('an orphan continuation is refused', c.close_code() == 1002)
        c.shutdown()

        # 5. a new message started inside a fragmented one
        c = Client()
        c.frame(0x1, b'{"t":', fin=False)
        c.frame(0x1, b'{"t":"x"}')
        check('a nested message is refused', c.close_code() == 1002)
        c.shutdown()

        # 6. fragments that add up past the message cap
        before = rss_kb(server.pid)
        c = Client()
        chunk = b'x' * 8192
        for _ in range(6):  # 48 KiB in total, every frame is legal on its own
            c.frame(0x0 if _ else 0x1, chunk, fin=False)
        code = c.close_code()
        check('a message over the cap is refused', code == 1009, 'close %d' % code)
        c.shutdown()

        # 7. a declared length nobody could hold
        c = Client()
        c.frame(0x1, b'', declared=1 << 40)
        code = c.close_code()
        check('a declared 1 TiB frame is refused before reading', code == 1009, 'close %d' % code)
        c.shutdown()

        # 8. junk in a row
        c = Client()
        for _ in range(30):
            c.frame(0x1, b'{"broken":')
        code = c.close_code()
        check('a garbage flood is cut off', code == 1002, 'close %d' % code)
        c.shutdown()

        # 9. a frame that stops in the middle
        c = Client()
        c.frame(0x1, b'', declared=100)  # header promises 100 bytes, none follow
        c.sock.close()

        # 10. a frame the client forgot to mask
        c = Client()
        c.frame(0x1, b'{"t":"join"}', mask=False)
        code = c.close_code()
        check('an unmasked frame is refused', code == 1002, 'close %d' % code)
        c.shutdown()

        # 11. nothing above leaked memory
        time.sleep(0.5)
        after = rss_kb(server.pid)
        growth = after - before
        check('memory stays flat under abuse', growth < 20000, '%d KB -> %d KB (+%d KB)' % (before, after, growth))

        # 12. the relay still serves after all of that
        body = urllib.request.urlopen('http://127.0.0.1:%d/net/info' % PORT, timeout=2).read()
        check('the server is still up', b'"port"' in body, body.decode()[:40])
        c = Client()
        c.frame(0x1, json.dumps({'t': 'join', 'name': 'AFTER'}).encode())
        reply = c.json()
        check('and still answers on the protocol', reply.get('t') == 'error' and reply.get('msg') == 'NO_HOST',
              '%s:%s' % (reply.get('t'), reply.get('msg')))
        c.shutdown()
    finally:
        server.terminate()
        try:
            server.wait(timeout=5)
        except subprocess.TimeoutExpired:
            server.kill()

    failed = results.count(False)
    print('\n%d/%d checks passed' % (len(results) - failed, len(results)), flush=True)
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
