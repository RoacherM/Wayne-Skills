#!/usr/bin/env python3
"""Local hc and herdr-app stand-in. Only review tests run the worker argv."""
import json
import os
import subprocess
import sys
from pathlib import Path


def pane(t):
    return 'p' + t[1:]


file = Path(os.environ['HERD_ROOT']) / 'app.json'
s = json.loads(file.read_text())
cmd, *args = sys.argv[1:]
ids = s['ids']
if cmd == 'ls':
    out = {'spaces': [{'tabs': [{'id': 'tab', 'terminals': [{'terminal': t, 'pane': pane(t)} for t in ids]}]}]}
elif cmd == 'status':
    out = {'tab': os.getenv('ACTIVE', 'tab'), 'focused_pane': s['focus']}
elif cmd == 'connect':
    blocks = [{'id': pane(t), 'type': 'block', 'content': {'terminal': t},
               'size': {'weight': s.get('weights', {}).get(pane(t), 0.5)}} for t in ids]
    if len(blocks) > 2:
        blocks[1:] = [{'type': 'column', 'children': blocks[1:]}]
    tab = {'id': 'tab', 'root': {'type': 'row', 'children': blocks}}
    out = {'id': 1, 'result': {'value': {'spaces': [{'tabs': [tab]}]}}}
elif cmd == 'do':
    action, params = args[0], json.loads(args[1])
    out = {}
    if action == 'pane.split':
        assert params['pane'] == pane(ids[-1])
        assert params['direction'] == ('right' if len(ids) == 1 else 'down')
        t = 't' + str(len(ids) + 1)
        ids.append(t)
        s['focus'] = pane(t)
        s['launches'][t] = params['argv']
        if s.get('run_workers') and params['direction'] == 'down':
            with file.with_name(f'{t}.screen').open('wb') as screen:
                child = subprocess.Popen(params['argv'], env={**os.environ, 'HC_TERMINAL_ID': t},
                                         stdin=subprocess.DEVNULL, stdout=screen, stderr=subprocess.STDOUT)
            s.setdefault('pids', {})[t] = child.pid
        out = {'pane': pane(t), 'terminal': t}
    elif action == 'pane.swap':
        assert params['pane'] == pane(ids[-1]) and params['target'] == pane(ids[-2])
        ids[-1], ids[-2] = ids[-2], ids[-1]
    elif action == 'layout.resize':
        s.setdefault('weights', {})[params['id']] = params['weight']
    elif action == 'pane.focus':
        s['focus'] = params['pane']
    elif action == 'pane.rename':
        s.setdefault('titles', {})[params['pane']] = params['name']
    else:
        raise ValueError(action)
    file.write_text(json.dumps(s))
elif cmd == 'get':
    t = args[-1]
    out = {'address': t, 'state': 'live', 'pid': s.get('pids', {}).get(t, 8), 'argv': s['launches'][t],
           'status': os.getenv('STATUS'), 'foreground': {'name': s.get('foreground', os.getenv('FG', 'zsh')),
                                                        'pid': int(os.getenv('FG_PID', '8')), 'cwd': os.getcwd()}}
elif cmd == 'keep':
    t, mode = args
    assert t in ids and mode == '--off'
    s.setdefault('temporary', []).append(t)
    file.write_text(json.dumps(s))
    out = {}
elif cmd == 'events':
    assert args[-2:] == ['--terminal', 't2']
    if 'NEXT_FG' in os.environ:
        s['foreground'] = os.environ['NEXT_FG']
        file.write_text(json.dumps(s))
    out = {'method': 'event'}
elif cmd == 'read':
    out = {'text': os.getenv('SCREEN', '#9 ❯') if args[-2] == '0' else os.environ['HISTORY']}
    if args[-2] == '0' and 'CLOSE_ON_READ' in os.environ:
        ids.remove(os.environ['CLOSE_ON_READ'])
        file.write_text(json.dumps(s))
elif cmd == 'send':
    assert 'HC_TERMINAL_ID' not in os.environ
    s['sends'].append(args)
    file.write_text(json.dumps(s))
    out = {}
elif cmd == 'wait':
    assert args[1:4] == ['t2', '--output', '#10 ❯']
    out = {'reason': 'output'}
else:
    raise ValueError(cmd)
print(json.dumps(out))
