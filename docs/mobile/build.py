"""Rebuild the offline Antigravity handoff and audited Notion import from the web checkout."""
import argparse
import csv
import io
import json
import re
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
APP = HERE.parents[1] / 'hospi-bazaar'
SRC = APP / 'server/src'
CLIENT = APP / 'client/src'
PHASES = [
    'Web inventory', 'Architecture and navigation', 'Design system', 'Hospital Stitch',
    'Supplier Stitch', 'Screen audit', 'Native feasibility and repo', 'Shared mobile foundation',
    'Hospital UI', 'Supplier UI', 'Identity and verification', 'Catalogue and cart',
    'RFQs and negotiations', 'Checkout and payments', 'Orders and delivery', 'Warranty and service',
    'Reports, team and inbox', 'Sync and recovery', 'Safety, access and load', 'Web parity',
    'Device and staging checks', 'Pilot and store readiness'
]
PREFIX = {'H': 'HB-HOS-', 'S': 'HB-SUP-'}
SCOPE = {
    'Design': 'Only new mobile Stitch frames and handoff notes. Use the official logo, Poppins, #FF7A00, #4A4A4A and synthetic data. Supply frame IDs and links.',
    'UI': 'Only the named React Native app and its UI tests. Reuse the approved D frames and design package. Bind typed fixtures only. No live API calls.',
    'Integrate': 'Only the named React Native feature, typed adapter and tests. Use the existing Express service. No server edits. Reconcile state and invalidate affected lists and counts.',
    'Accept': 'Test the integrated feature on Android and iOS. Add focused Jest or Maestro coverage in the mobile repo. Record gaps as defects. Do not change behavior.',
    'Review': 'Evidence and design records only. Inspect current source and ticket references. Document any mismatch with the accepted plan and hold affected work.',
    'Bootstrap': 'New private mobile repository only. Check for prior work before setup. Record the initial baseline. No production builds or publishing.',
    'Mobile': 'Only the separate hospibazaar-mobile workspace and its tests. Follow the approved package boundaries. Preserve all business rules.',
    'Backend': 'Existing hospi-bazaar repository only. Keep APIs additive and test old web clients, migrations and rollback on an isolated MySQL 8 schema.',
    'QA': 'Only test code, fixtures and redacted evidence. Use isolated local doubles unless this ticket explicitly specifies Railway staging. Keep defects separate.',
    'Release': 'Only release artifacts, staging evidence and readiness documents. No publication, production credentials, invitations or live transactions.'
}
WORK = {
    'Design': 'Map the entry and exit paths. Draw the states below as compact role-specific mobile frames. Include dialogs, keyboard, validation, empty and failed states. Link the frame index.',
    'UI': 'Implement the approved screen, actions and transitions against fixtures. Cover loading, empty, denied, error, success, keyboard and back. Preserve inputs and focus on correction.',
    'Integrate': 'Replace fixtures with the scoped API. Match web field rules, payloads, roles, error codes and transitions. Suppress duplicate submits and refetch on conflict or resume.',
    'Accept': 'Seed synthetic cases and record expected versus observed behavior. Test denied roles, a second organization, reconnect and small-screen accessibility. Compare results with web.'
}
PROOF = {
    'Design': 'Check frames at 320, 390 and 430 logical pixels plus tablet. Supply frame links, states and role-specific visual evidence. No live API test is claimed.',
    'UI': 'Run typecheck and component interactions with fixtures. Attach keyboard, large type and small-screen captures. Record which cases still need integration.',
    'Integrate': 'Run typed contract tests and staging-equivalent happy and denial paths with synthetic records. Capture redacted requests and persisted results. No real funds.',
    'Accept': 'Attach automated assertions, Android and iOS device results, build reference and web comparison. Missing device evidence stays Blocked.'
}
COMMAND = ('Work only this Ready ID after dependencies are Done. Follow AGENTS.md. Use a new task branch from dev for code. '
           'Never read secrets, retry money operations or deploy. Attach proof and stop at Codex Review. If blocked, report why.')
STATES = ['Backlog', 'Ready', 'In Progress', 'Development Complete', 'Codex Review', 'Testing',
          'Verified', 'Done', 'Blocked', 'Changes Required', 'Reopened']


def check(condition, message):
    if not condition:
        raise ValueError(message)


def rows(name, length):
    for line in (HERE / (name + '.psv')).read_text(encoding='utf8').splitlines():
        if not line or line.startswith('#'):
            continue
        row = line.split('|')
        check(len(row) == length, f'Bad field count in {name} {row[0]}')
        yield row


def inventory():
    app = (SRC / 'app.js').read_text(encoding='utf8')
    declared = {}
    for f in (SRC / 'routes').glob('*.js'):
        if f.stem.startswith('admin'):
            continue
        for n, line in enumerate(f.read_text(encoding='utf8').splitlines(), 1):
            m = re.match(r"^\s*(router|market|supplier|hospital)\.(get|put|patch|post|delete)\('([^']+)'", line)
            if m:
                handler, verb, path = m.groups()
                name = f.stem + ('.' + handler if handler != 'router' else '')
                key = name, verb.upper(), path
                check(key not in declared, f'Duplicate handler {key}')
                declared[key] = f'server/src/routes/{f.name}#{n}'
    groups, sources = defaultdict(list), {}
    matched = set()
    for group, name, base, specs in rows('contracts', 4):
        mount = "app.use(" + (f"'{base}', " if base else '')
        target = name if '.' in name else f"require('./routes/{name}')"
        check(mount + target in app, f'Wrong mount for {name}')
        for spec in specs.split():
            verb, path = re.fullmatch(r'([A-Z]+)(.*)', spec).groups()
            key = name, verb, '/' if path == '-' else path
            check(key in declared and key not in matched, f'Unexpected or duplicated contract {key}')
            matched.add(key)
            endpoint = verb + ' ' + base + ('' if path == '-' else path)
            check(endpoint not in sources, endpoint)
            groups[group].append(endpoint)
            sources[endpoint] = declared[key]
    check(matched == set(declared), f'Unmapped {set(declared) - matched}')
    routes = {r for r in re.findall(r'path="(/[^"]*)"', (CLIENT/'App.jsx').read_text(encoding='utf8'))
              if not r.startswith('/admin')}
    check((len(routes), len(sources)) == (40, 101), 'Reconcile the audited 1ff8f7b baseline')
    return routes, dict(groups), sources


def client_refs(names):
    files = []
    for item in names.split():
        ref = ('' if item.startswith('components/') else 'pages/') + item
        ref += '' if ref.endswith('.js') else '.jsx'
        check((CLIENT / ref).is_file(), ref)
        files.append(ref)
    return 'client/src/ ' + ' '.join(files)


def parent_id(short):
    return PREFIX[short[0]] + short[1:]


def make():
    routes, groups, sources = inventory()
    coverage, api_use = defaultdict(list), defaultdict(list)
    work, parents = [], []
    features = []
    for track in ('Hospital', 'Supplier'):
        for key, phase, title, roles, paths, names, api, spec, cases, prereq in rows(track.lower(), 10):
            pid = parent_id(key)
            check(key.startswith(track[0]), key)
            for path in paths.split():
                check(path in routes and not path.startswith('/' + ('supplier' if track == 'Hospital' else 'hospital')), path)
                coverage[path].append(pid)
            features.append((pid, track, int(phase), title, roles, paths, client_refs(names), api, spec, cases, prereq))
    check(routes == coverage.keys(), f'Unmapped routes {routes - coverage.keys()}')
    check(len({x[0] for x in features}) == len(features), 'Repeated feature')
    for pid, track, phase, title, roles, paths, ref, api, spec, cases, prereq in features:
        hospital = track == 'Hospital'
        children = [pid + '-' + suffix for suffix in 'DUIT']
        parents.append([pid + ' · ' + title, track, 'Feature', 'Planned', ' → '.join(children), roles, spec, cases])
        for i, (stage, p) in enumerate(zip(WORK, [4 if hospital else 5, 9 if hospital else 10, phase, phase])):
            deps = [children[i-1]] if i else ['HB-DES-03']
            if i == 2 and prereq != '-':
                deps.extend(parent_id(x) + '-T' for x in prereq.split())
            work.append((p, children[i], track, stage, title, pid, roles, paths, ref, api, spec, cases, deps))
    for short, phase, track, title, stage, api, steps, tests in rows('delivery', 8):
        work.append((int(phase), 'HB-' + short, track, stage, title, 'P' + phase.zfill(2),
                     'Both apps · respect server permissions', '', 'App.jsx, layouts.jsx and server/src/app.js',
                     api, steps, tests, []))
    work.sort(key=lambda w: (w[0], w[0] == 11 and w[2] in ('Hospital','Supplier')))
    tickets, seen = [], set()
    for seq, (p, key, track, stage, title, parent, roles, paths, ref, api, spec, cases, deps) in enumerate(work, 1):
        check(key not in seen and 1 <= p <= len(PHASES), key)
        if tickets:
            deps.insert(0, tickets[-1]['ID'])
        deps = list(dict.fromkeys(deps))
        check(set(deps) <= seen, f'Unresolved prerequisite on {key}: {set(deps)-seen}')
        seen.add(key)
        apis = []
        for name in api.split():
            if name == '-':
                continue
            for verb in groups[name]:
                api_use[verb].append(key)
                apis.append(verb)
        endpoints = ', '.join(apis) or 'No direct calls'
        if paths:
            check(not any(k in api.split() for k in ('webhook','mock','unusedDelete')), key)
        stage_text = WORK.get(stage, '')
        acceptance = PROOF.get(stage, 'Record the deliverable, evidence and outstanding limitations. Independent reviewer must reproduce or inspect it.')
        dep = ' · '.join(deps) or 'None'
        scope = SCOPE[stage]
        prompt = (f'{key} | HospiBazaar {track} | {stage} | {title}\n{COMMAND}\nPrerequisites {dep}. '
                  f'{roles}. {scope}\n{stage_text} {spec}\nCheck these cases at this stage. {cases}\n'
                  f'{acceptance}\nWeb {paths} {ref}\nContract references only for this stage. {endpoints}')
        reviewer = f'Check {key} against {parent} and web dev. Independently inspect the scope and repeat the following with fresh fixtures. {cases} Verify evidence, defects and integration before Done.'
        entry = dict(Ticket=f'{key} · {stage} · {title}', Status='Ready' if seq == 1 else 'Backlog',
                     Track=track, Phase=f'{p:02} {PHASES[p-1]}', Queue=seq, ID=key, Stage=stage,
                     Parent=parent, Needs=dep, Antigravity=prompt, Access=roles, **{'Work steps': (stage_text + ' ' + spec).strip(),
                     'Acceptance': cases, 'Evidence required': acceptance, 'Web paths': paths or 'Cross-cutting',
                     'Web source': ref, 'API reference': endpoints, 'Boundary': scope, 'Codex review': reviewer,
                     'Design record': parent + '-D' if paths else 'See phase brief',
                     'Branch': 'codex/' + key.lower() if stage not in ('Review','Design','Release') else 'Evidence only',
                     'Evidence link': '', 'Blocker': ''})
        for field, cell in entry.items():
            check(len(str(cell)) <= 1950, f'{key} too long {field} {len(str(cell))}')
            check(not re.match(r'^[=+@-]', str(cell)), f'Formula-like {key} {field}')
        tickets.append(entry)
    check(set(sources) == api_use.keys(), f'Missing {set(sources) - api_use.keys()}')
    check(len(set(t['Antigravity'] for t in tickets)) == len(tickets), 'Duplicate prompts')
    check(len(set(t['Phase'] for t in tickets)) == 22, 'Missing phase')
    check(sum(t['Status'] == 'Ready' for t in tickets) == 1, 'Invalid start state')
    check(all(all(p[0].split()[0] + '-' + s in seen for s in 'DUIT') for p in parents), 'Orphan')
    return tickets, parents, coverage, api_use, sources


def table(data):
    buf = io.StringIO(newline='')
    csv.writer(buf, quoting=csv.QUOTE_ALL).writerows(data)
    actual = list(csv.reader(io.StringIO(buf.getvalue(), newline='')))
    check(actual == [list(map(str, r)) for r in data], 'CSV round trip failed')
    check(all(len(r) == len(actual[0]) for r in actual), 'Missing CSV property')
    return buf.getvalue()


def bundle():
    tickets, parents, coverage, api_use, sources = make()
    cases = ['# Web coverage', '', 'Audited against web dev 1ff8f7b. These are source references, not test results.',
             '', '## Web routes', '']
    cases.extend(f'- {route} → {", ".join(ids)}' for route, ids in sorted(coverage.items()))
    cases.extend(['', '## Express handlers', '',
                  'The webhook is server-only. Mock capture belongs to isolated QA. Product deletion is API-only and excluded from the supplier UI.', ''])
    for path, location in sorted(sources.items()):
        refs = [i for i in api_use[path] if not i.endswith(('-D', '-U', '-T'))]
        check(refs, path)
        cases.append(f'- {path} · {location} → {", ".join(refs)}')
    docs = [['Spec', 'Track', 'Type', 'Status', 'Children', 'Access', 'Goal', 'Review cases']]
    phase_index = ['## Delivery order', '']
    for n, label in enumerate(PHASES, 1):
        records = [t for t in tickets if t['Phase'] == f'{n:02} {label}']
        first, last = records[0], records[-1]
        phase_index.append(f"- {n:02}  {label}  ·  {len(records)} tickets  ·  {first['ID']} to {last['ID']}")
        docs.append([f'P{n:02} · {label}', 'Program', 'Phase', 'Planned',
                     ' · '.join(t['ID'] for t in records), 'All applicable roles',
                     ' / '.join(dict.fromkeys(t['Ticket'].split(' · ')[-1] for t in records)),
                     f"Review all {len(records)} items ending with {last['ID']}. Confirm evidence and unresolved dependencies before advancing."])
    docs.extend(parents)
    docs.extend([
        ['Decision record · Mobile parity', 'Program', 'Decision', 'Baseline', 'HB-ARC-01', 'Both apps',
         'React Native, two app IDs, one existing backend, web-only admin and full parity before pilot. Keep mobile EMI excluded.',
         'Resolve any differences with current dev in the inventory. No production or live money.'],
        ['Review agenda · First checkpoint', 'Program', 'Agenda', 'Draft', 'HB-ARC-02 · HB-DES-01', 'Owner and reviewers when assigned',
         'Check role and field matrix, app identities, store ownership, account removal rules and test-device availability.',
         'Log decisions with evidence, assign approved follow-ups and identify the next Ready ID. No meeting is scheduled.'],
        ['Defect template · Copy only for a reproduced failure', 'Bugs', 'Template', 'Draft', 'HB-BUG-01', 'Affected actor and tenant',
         'Use next free HB-BUG ID. Include origin, severity, build, platform, synthetic setup, repro steps, expected, actual, scope and regression case.',
         'Require redacted evidence before and after, an independent retest and a return to the previously blocked work.']
    ])
    dashboard = (HERE/'README.md').read_text(encoding='utf8').split('### Rebuilding')[0]
    dashboard = dashboard.replace('## Start here', f"## Start here\n\n{len(tickets)} execution tickets · {len(parents)} app features · 22 phases · first ticket HB-ARC-01")
    files = {
        'Start here.md': dashboard + '\n'.join(phase_index),
        'Mobile Tickets.csv': table([list(tickets[0])] + [list(t.values()) for t in tickets]),
        'Mobile Specs.csv': table(docs),
        'Web coverage.md': '\n'.join(cases)
    }
    for track in ('Hospital', 'Supplier'):
        lines = [f'# {track} app', '', 'Open Mobile Tickets and filter Track to ' + track +
                 '. Search any ID to open its instructions. The shared queue determines when work is ready.', '']
        for title, area, _, _, ids, roles, spec, tests in parents:
            if area == track:
                lines.extend(['## ' + title, '', roles, '', ids, '', spec, '', '**Check**  ' + tests, ''])
        files[track + ' roadmap.md'] = '\n'.join(lines)
    for name, body in files.items():
        check(len(body.encode()) < 5_000_000, name)
        check(not re.search(r'(?i)(rzp_(live|test)_\w+|bearer [a-z0-9_.-]{24,}|-----BEGIN [A-Z ]*PRIVATE|://[^/ ]+:[^/ ]+@)', body), name)
    report = dict(baseline='1ff8f7b', phases=len(PHASES), features=len(parents), tickets=len(tickets), specs=len(docs)-1,
                  tracks=dict(Counter(t['Track'] for t in tickets)), routes=len(coverage), handlers=len(sources),
                  status=dict(Counter(t['Status'] for t in tickets)), maxPrompt=max(len(t['Antigravity']) for t in tickets),
                  checks='Unique IDs and prompts, ordered dependencies, feature stages, source paths, router mounts, endpoint coverage, CSV content and size. No app runtime or external delivery attested.')
    return files, tickets, report


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--check', action='store_true')
    mode.add_argument('--output', type=Path)
    args = parser.parse_args()
    files, tickets, report = bundle()
    if args.output:
        out = args.output.resolve()
        check(not out.is_relative_to(APP.parent), 'Use a destination outside the checkout')
        out.mkdir(parents=True, exist_ok=True)
        archive = out/'HospiBazaar Mobile Development.zip'
        with zipfile.ZipFile(archive, 'w', zipfile.ZIP_DEFLATED) as z:
            for filename, text in files.items():
                z.writestr(filename, text.encode('utf8'))
        with zipfile.ZipFile(archive) as z:
            check(z.testzip() is None and set(z.namelist()) == files.keys(), 'Archive mismatch')
            for filename, text in files.items():
                check(z.read(filename).decode() == text, filename)
                (out/filename).write_bytes(text.encode('utf8'))
        html = (HERE/'reader.html').read_text(encoding='utf8')
        payload = json.dumps(tickets, ensure_ascii=False).replace('<', r'\u003c')
        (out/'Open backlog.html').write_text(html.replace('/*DATA*/', payload), encoding='utf8')
        (out/'Validation.json').write_text(json.dumps(report, indent=2), encoding='utf8')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
