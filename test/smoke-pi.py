"""Restore a fictional conversation in a real Pi terminal; no model calls."""
import errno
import fcntl
import json
import os
from pathlib import Path
import pty
import re
import select
import shutil
import struct
import subprocess
import tempfile
import termios
import time


PROJECT = Path(__file__).resolve().parents[1]
PI = os.environ.get('PI_TEST_BIN') or shutil.which('pi')
SOURCE = os.environ.get('PI_TEST_SOURCE', str(PROJECT))
with tempfile.TemporaryDirectory(prefix='pi-click-paths-') as directory:
    root = Path(directory).resolve()
    (root / 'src').mkdir()
    (root / 'reports').mkdir()
    file = root / 'src' / 'app.ts'
    file.touch()
    timestamp = '2026-12-01T00:00:00.000Z'
    # The same paths appear in three common reply styles.
    text = 'Open `src/app.ts:42:7`, reports/, or [source](./src/app.ts:15).'
    saved = [
        dict(type='session', version=3, id='24e1944a-7cb8-4b2e-90c0-daf8489ad545', timestamp=timestamp, cwd=str(root)),
        dict(type='message', id='aaa11111', parentId=None, timestamp=timestamp,
             message=dict(role='user', content='Where are the files?', timestamp=0)),
        dict(type='message', id='bbb22222', parentId='aaa11111', timestamp=timestamp,
             message=dict(role='assistant', content=[dict(type='text', text=text)], api='anthropic-messages',
                          provider='anthropic', model='offline-fixture', stopReason='stop', timestamp=0,
                          usage=dict(input=0, output=0, cacheRead=0, cacheWrite=0, totalTokens=0,
                                     cost=dict(input=0, output=0, cacheRead=0, cacheWrite=0, total=0)))),
    ]
    session = root / 'fixture.jsonl'
    session.write_text('\n'.join(json.dumps(line) for line in saved) + '\n')
    agent = root / 'agent'
    agent.mkdir()
    # Verify normal installed-package discovery, not just an explicit -e import.
    subprocess.run([PI, '--agent-dir', str(agent), 'install', SOURCE], cwd=root,
                   check=True, timeout=90)
    env = {key: value for key, value in os.environ.items()
           if key in ('PATH', 'HOME', 'LC_ALL', 'LANG', 'TMPDIR', 'SHELL')}
    env.update(TERM='xterm-256color', TERM_PROGRAM='herdr', COLORTERM='truecolor',
               PI_OFFLINE='1', PI_PROGRAM_STATUS='0')
    command = [PI, '--agent-dir', str(agent), '--session', str(session), '--offline',
               '--no-mcp', '-na', '-ns', '-np', '-nc', '--tui-mode', 'regular']
    master, slave = pty.openpty()
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack('HHHH', 28, 120, 0, 0))
    child = subprocess.Popen(command, stdin=slave, stdout=slave, stderr=slave, cwd=root, env=env,
                             start_new_session=True)
    os.close(slave)
    try:
        output = b''
        found = set()
        expected = {f'{file.as_uri()}#L42:7'.encode(), f'{file.as_uri()}#L15'.encode(),
                    f'{(root / "reports").as_uri()}/'.encode()}
        deadline = time.monotonic() + 12
        while time.monotonic() < deadline and not expected <= found:
            if not select.select([master], [], [], 0.1)[0]:
                continue
            try:
                output += os.read(master, 65536)
            except OSError as error:
                if error.errno == errno.EIO:
                    break
                raise
            found = set(re.findall(rb'\x1b\]8;[^;]*;([^\x1b\x07]+)(?:\x1b\\|\x07)', output))
        assert expected <= found, (expected - found, output[-3000:])
        records = (json.loads(line) for line in session.read_text().splitlines() if line)
        replies = [e for e in records if e.get('type') == 'message' and e['message']['role'] == 'assistant']
        assert replies == [saved[-1]], replies
        print('PASS: Installed package rendered three real terminal links in a restored Pi reply; saved reply unchanged.')
    finally:
        if child.poll() is None:
            child.kill()
        child.wait(timeout=4)
        os.close(master)
