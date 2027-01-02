"""Build (or read back) a self-contained Windows release, not a zip of the worktree."""
from argparse import ArgumentParser
from pathlib import Path, PurePosixPath
from hashlib import sha256
import json
from datetime import datetime, timezone
import re
import subprocess
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
PKG = json.loads((ROOT / 'package.json').read_text(encoding='utf8'))
VERSION = PKG['version']
ARTIFACT = 'FOGTIDE-v' + VERSION
PLAYER = 'FOGTIDE-win32-x64'
REPORTS = ('measurements.json', 'scenarios.json', 'storage.json', 'season.json', 'first-night.json')
READER = ('docs/Implementation.md', 'docs/QA.md', 'OpenGame/README.md', 'docs/qa/season.json',
          'docs/qa/measurements.json', 'docs/fieldbook.css', 'docs/fieldbook.js')
EXPECTED = {
    'FOGTIDE.exe', '开始游戏.txt', '守灯手册.pdf', 'LICENSE', 'LICENSES.chromium.html', 'THIRD-PARTY.txt',
    'resources/app.asar', 'resources.pak', 'snapshot_blob.bin', 'v8_context_snapshot.bin', 'version',
    'icudtl.dat', 'd3dcompiler_47.dll', 'dxcompiler.dll', 'electron_wer.dll', 'ffmpeg.dll',
    'vk_swiftshader.dll', 'vk_swiftshader_icd.json', 'vulkan-1.dll',
    'chrome_100_percent.pak', 'chrome_200_percent.pak',
    *('可选语意辅助/' + name for name in ['说明.txt', 'Install-Language.ps1', 'language-pack.json', '2B.cmd', '4B.cmd'])
}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def git(*args):
    return subprocess.check_output(['git', '-C', str(ROOT), *args]).decode('utf8').strip()


def sha(stream):
    h = sha256()
    while chunk := stream.read(1024 * 1024):
        h.update(chunk)
    return h.hexdigest()


def digest(file):
    with file.open('rb') as stream:
        return sha(stream)


def safe(name):
    path = PurePosixPath(name)
    return bool(path.parts) and not path.is_absolute() and '..' not in path.parts and ':' not in name and '\\' not in name


def collect_game(folder):
    require(folder.is_dir() and not folder.is_symlink(), 'Missing portable build')
    entries = {}
    for item in folder.rglob('*'):
        require(not item.is_symlink() and not (hasattr(item, 'is_junction') and item.is_junction()), str(item))
        if item.is_file():
            file = item.relative_to(folder).as_posix()
            require(file in EXPECTED or re.fullmatch(r'locales/[\w-]+\.pak', file), 'Unexpected Windows file: ' + file)
            entries[PLAYER + '/' + file] = item
    for file in EXPECTED | {'locales/zh-CN.pak', 'locales/en-US.pak'}:
        require(PLAYER + '/' + file in entries, 'Missing ' + file)
    require(VERSION in (folder / '开始游戏.txt').read_text(encoding='utf8'), 'Version mismatch')
    require(digest(folder / '守灯手册.pdf') == digest(ROOT / 'docs/guide.pdf'), 'Stale handbook')
    require((folder / 'FOGTIDE.exe').stat().st_size > 1_000_000, 'Empty executable')
    return entries


def collect_design():
    selected = {}
    for name in git('ls-files', '-z', '--', 'DesignPlan', 'docs', 'SPEC.md', 'spec-history', 'README.md', '打开这里.html', 'OpenGame/README.md', 'OpenGame/design').split('\0'):
        if not name:
            continue
        item = ROOT / name
        require(safe(name) and item.is_file() and not item.is_symlink(), 'Invalid path: ' + name)
        require(item.suffix.lower() in {'.html', '.pdf', '.md', '.png', '.jpg', '.jpeg', '.svg', '.webp',
                                        '.json', '.csv', '.xlsx', '.txt', '.css', '.js', '.woff2'}, 'Unexpected design file: ' + name)
        selected['FOGTIDE/' + name] = item
    require('FOGTIDE/DesignPlan/FOGTIDE_技术详细设计.pdf' in selected, 'Missing technical design')
    require({'FOGTIDE/docs/guide.html', 'FOGTIDE/docs/guide.pdf', 'FOGTIDE/docs/QA.md',
             'FOGTIDE/docs/Implementation.md', 'FOGTIDE/打开这里.html',
             *('FOGTIDE/docs/qa/' + n for n in REPORTS)} <= set(selected), 'Missing user guide or QA')
    return selected


def check_reader(read):
    """The offline reader must describe this build, including the final timed run."""
    source = b'\0'.join(read('FOGTIDE/' + n) for n in READER)
    marker = 'name="fogtide-source-sha256" content="' + sha256(source).hexdigest() + '"'
    require(marker.encode('ascii') in read('FOGTIDE/docs/fieldbook.html'), 'Stale or missing fieldbook')
    check_map_review(read)


def check_map_cases(evidence):
    """Require real renderer, seasonal terrain, chart and rig samples."""
    for renderer in ('flat', 'gl'):
        run = evidence['renderers'][renderer]
        require(run['review']['transitions'] >= 12 and run['review']['checked'] >= 220,
                'Incomplete seasonal terrain: ' + renderer)
        require(run['review']['uploaded'] > 0 if renderer == 'gl' else run['review']['uploaded'] == 0,
                'Wrong texture preparation path: ' + renderer)
        require(run['review']['layers'] >= 20 and len(run['cases']) >= 52
                and {1, 1.25, 1.5} <= {row['dpi'] for row in run['cases']}, 'Map coverage: ' + renderer)
    require(len(evidence['charts']) >= 36 and {1, 1.25, 1.5, 2} <= {c['dpr'] for c in evidence['charts']},
            'Incomplete chart regression')
    require(sum(c['probe']['edgeLabels'] for c in evidence['charts'] if c['key'] == 'start') >= 96,
            'Missing chart rim and corner checks')
    require(evidence['rig']['n'] >= 4140 and evidence['rig']['empty'] == evidence['rig']['edge'] == 0,
            'Unverified animation frames')


def check_map_review(read):
    """The 240 baseline decisions belong to the 0.8 art review; do not relabel its captures."""
    base = 'FOGTIDE/docs/qa/'
    files = [read(base + name).replace(b'\r\n', b'\n') for name in ('map-art.json', 'map-review.json')]
    evidence, review = map(json.loads, files)
    require(evidence['version'] == review['version'] == '0.8.0', 'Map baseline version')
    check_map_cases(evidence)
    rows = review['decisions']
    require([r['n'] for r in rows] == [f'{n:03}' for n in range(1, 241)], 'Missing review numbers')
    require(len({r['name'] for r in rows}) == len(rows), 'Duplicate art names')
    baseline = {'优先修改': 40, '优化': 86, '保留': 114}
    require(all(sum(r['previous'] == grade for r in rows) == count for grade, count in baseline.items()),
            'Incomplete original map review')
    retired = {43, 44, 45, *range(51, 63), 236}
    for row in rows:
        require(row['name'] and row['action'].strip() and row['verdict'] in ('重绘', '调整', '移除', '保留'),
                'Missing art decision: ' + row['n'])
        if int(row['n']) in retired:
            require(row['verdict'] == '移除', 'Retired map decoration: ' + row['n'])
        if row['previous'] in ('优先修改', '优化'):
            require(row['verdict'] != '保留', 'Unresolved review item: ' + row['n'])
    report = base + '地图美术优化回归报告'
    marker = 'name="fogtide-map-sha256" content="' + sha256(b'\0'.join(files)).hexdigest() + '"'
    require(marker.encode('ascii') in read(report + '.html'), 'Stale map review')
    require(read(report + '.pdf').startswith(b'%PDF-'), 'Missing printable map review')


def check_map_windows(trials):
    """Each device scale must cover both renderers, pinning and resizing the chart."""
    for platform, scales in (('desktop', (1, 1.25, 1.5)), ('browser', (1, 1.25, 1.5, 2))):
        views = trials['chartViews'][platform]
        covered = {(v['dpr'], v['soft'], v['panel']) for v in views}
        required = {(scale, soft, panel) for scale in scales for soft in (False, True)
                    for panel in ('near', 'marked', 'overview', 'survey', 'resized')}
        require(required <= covered, 'Missing chart window: ' + platform)
        for v in views:
            require(v['inside'] and v['buckets'] > 12 and re.fullmatch(r'[0-9a-f]{64}', v['hash'])
                    and all(v['pixels'][i] >= v['css'][i] * 2 > 0 for i in (0, 1)),
                    'Low resolution or clipped chart: ' + platform)
    current = trials['mapArt']
    require(current['version'] == VERSION, 'Missing current map run')
    check_map_cases(current)
    rig = current['rig']
    require(rig['directions'] == ['E', 'W'] and rig['unique'] == 5 and rig['frameCount'] >= 108
            and rig['variants'] == 30 and rig['n'] == 2 * rig['variants'] * rig['frameCount']
            and rig['comparisons'] == [True] * 5, 'Current poses or gear states incomplete')


def check_journeys(trials):
    """Check current format, save isolation, playable roles and solo debug with the released binary."""
    inputs = trials['inputs']
    version = trials['currentSaves']
    require(version['binary'] == inputs, 'Wrong save validation build')
    require([v['mismatch'] for v in version['results']] == ['schema', 'map', 'config'], 'Missing version boundaries')
    for row in version['results']:
        require(len(row['unchanged']) == 4 and all(re.fullmatch('[a-f0-9]{64}', h) for h in row['unchanged'])
                and row['inventoryPreserved'] and row['resumed'] > row['dawn']
                and '新旅程' in row['warning'], 'An incompatible save was loaded or changed')
    crew = trials['journeys']
    ids = ['keeper', 'cen', 'he', 'lu', 'yan']
    require(crew['inputs'] == inputs and crew['offline'] and [q['id'] for q in crew['actors']] == ids
            and trials['mapArt']['rig']['roster'] == ids, 'Wrong character roster')
    require({(q['w'], q['h'], q['large']) for q in crew['layouts'] if q['cards'] == 5} >=
            {(w, h, large) for w, h in ((1024, 620), (1280, 720), (1440, 810), (1920, 1080), (1280, 960))
             for large in (False, True)}, 'Incomplete selection window coverage')
    names = {q['id']: q['name'] for q in crew['actors']}
    require(len(set(names.values())) == len(ids), 'Duplicate character names')
    for i, q in enumerate(crew['actors']):
        party = ids.copy()
        party[0], party[i] = party[i], party[0]
        require(q['party'] == party and q['pockets'] == 15 and q['resumed'] > q['save'] >= q['dawn']
                and q['dawn'] == (6000 if q['tutorial'] else 0)
                and [q['wood'], q['watch'], q['east']] == [names[party[j]] for j in (1, 2, 4)],
                'Role or assignments did not survive a restart')
    debug, field = trials['soloWindow'], trials['soloField']
    require(debug['binary'] == field['binary'] == inputs and debug['direct'] and not debug['web']
            and debug['offline'] and field['offline'] and not debug['errors'] and not debug['external']
            and [a['id'] for a in debug['results']] == [a['id'] for a in field['rows']] == ids,
            'Incomplete offline solo coverage')
    require(all(a['commands'] >= 22 and a['clothes'] >= 15 and a['cues'] >= 42 for a in debug['results'])
            and all(not a['external'] and not a['errors'] and a['hatchet'] == 23 and a['hardwood'] == 3
                    for a in field['rows']), 'Solo inspection or in-game action failed')


def check_inventory(trials):
    """Verify the inventory, containers and repeated production against the same build."""
    bag = trials['inventory']
    screens = {v['label'] for v in bag['report']}
    require(bag['binary'] == trials['inputs'] and all(not v['errors'] for v in bag['report'])
            and {'02a-large-satchel', '02b-large-chest', '02c-tall-chest', '05-kettle',
                 '07-resumed', '09-stored', '10-cooler'} <= screens, 'Missing inventory layout coverage')
    require({'plank', 'locker'} <= set(bag['learned']) and bag['food']['id'] == 'chowder'
            and [(s['id'], s['n']) for s in bag['chilled']] == [('clam', 2)]
            and len(bag['paid']) == len(bag['completed']) == 1
            and bag['completed'][0]['tx'] == bag['paid'][0]['tx'], 'Inventory transaction mismatch')
    craft = trials['crafting']
    require(craft and all(r['binary'] == trials['inputs'] and not r['prepared']
                          and r['stock'] == {'rush': 0, 'cord': 3, 'twig': 7}
                          and len(r['beds']) == 1 and r['beds'][0]['rotation'] == 2 for r in craft),
            'Missing craft, repeat or placement results')


def tested_game(evidence, hashes, catalog):
    """Match the playable build to the exact binary the acceptance runner opened."""
    require(evidence.get('version') == VERSION, 'Mismatched test version')
    require(evidence['inputs']['catalog'] == catalog, 'Tested another catalog')
    for key, leaf in [('exe', 'FOGTIDE.exe'), ('asar', 'resources/app.asar'), ('guide', '守灯手册.pdf')]:
        require(evidence['inputs'][key] == hashes[PLAYER + '/' + leaf], 'Not the tested release: ' + leaf)
    require(len(evidence['windows']['cases']) == 12 and evidence['restore']['ms'] >= 7200000, 'Partial desktop trials')
    require(len(evidence['regional']['results']) == 18 and len(evidence['crowd']['cases']) == 6, 'Missing measurements')
    require(evidence['outside'] == [], 'Read the performance exceptions before releasing')


def check_season(season, *, chart_probe=False):
    nights = season['nights']
    require(season['outcome'] == 'target dawn' and (nights == 1 if chart_probe else nights >= 28) and season.get('finished'),
            'Incomplete real-time run')
    require([d['day'] for d in season['days']] == list(range(1, season['nights'] + 2)), 'Missing a dawn')
    require([d['dawnTick'] for d in season['days']] == [6000] + [i * 9600 for i in range(1, season['nights'] + 1)],
            'Incorrect dawn checkpoint')
    pauses = season.get('focusProbe', [])
    require(isinstance(pauses, list) and [p['view'] for p in pauses] == (['chart', 'play'] if chart_probe else []),
            'Unexpected focus interventions')
    if chart_probe:
        require(all(type(p['ms']) is int and 1500 <= p['ms'] < 95000 for p in pauses), 'Invalid pause sample')
        chart = pauses[0]['before']
        require(chart == pauses[0]['after'] and re.fullmatch(r'[0-9a-f]{64}', chart['hash'])
                and len(chart['css']) == len(chart['pixels']) == 2
                and all(px + 1 >= 2 * css > 0 for px, css in zip(chart['pixels'], chart['css'])),
                'Changed or undersized chart after focus')
    active = season['wallSeconds'] - sum(p['ms'] for p in pauses) / 1000
    require(abs(active - season['activeSeconds']) < 0.0005, 'Unaccounted pause time')
    require(active >= (season['nights'] * 9600 - 6000) / 20 - 2, 'Not a real-time run')
    require(season['resumed']['t'] > season['saved']['t'] >= season['nights'] * 9600 and not season['resumed']['auto'],
            'Missing resume observation')


def validate_reports(reports, hashes, catalog):
    """Check the archive against immutable evidence, not against an installed copy."""
    evidence, trials, disk, season, lesson = (reports[n] for n in REPORTS)
    tested_game(evidence, hashes, catalog)
    for report in (trials, disk, season, lesson):
        require(report['inputs'] == evidence['inputs'], 'Reports refer to different builds')
    require(disk['version'] == trials['version'] == VERSION, 'Different report version')
    check_map_windows(trials)
    check_journeys(trials)
    check_inventory(trials)
    require(evidence['windows']['offline'] and all(c.get('clients', 1) > 0 for c in evidence['windows']['cases']),
            'Missing offline window checks')
    require({q['size']: q['unique'] for q in trials['maps']} == dict.fromkeys(('small', 'medium', 'large'), 10000),
            'Incomplete map sample')
    for group in ('family', 'beacons', 'guard', 'longGuard', 'rearm', 'tidy'):
        require([r['size'] for r in trials[group]] == ['small', 'medium', 'large'], group)
    require(all(r['lastDay'] == 57 and r['reason'] == 'target dawn' for r in trials['guard']), 'Two-cycle tests')
    require(all(r['reason'] == 'target dawn' and r['lastDay'] == r['requestedNights'] + 1
                or r['reason'].startswith('death: ') and r['selected'][-1]['death'] is not None
                for group in ('longGuard', 'rearm', 'tidy') for r in trials[group]), 'Interrupted history')
    check_season(season)
    if 'chartFocus' in trials:
        extra = trials['chartFocus']
        require(extra['inputs'] == season['inputs'] and extra['started'] != season['started'], 'Invalid focus trial')
        check_season(extra, chart_probe=True)
    require([f['name'] for f in lesson['frames']] ==
            ['draft', 'accepted', 'supplied', 'count', 'lit', 'night', 'dawn', 'continued'], 'Quick start coverage')
    order, fire, sunrise = lesson['events']
    require(order['type'] == 'deliver' and order['who'] == 'cen' and order['info'].endswith(' bundle 5')
            and fire['type'] == 'feed' and fire['who'] == 'keeper' and fire['info'] == '5 @ 2000'
            and order['tick'] < 7600 <= fire['tick'] < 7800 and sunrise['type'] == 'dawn'
            and sunrise['tick'] == 9600 < lesson['continued'] and lesson['kept'] == 1
            and lesson['remainingTicks'] == fire['tick'] + 2000 - sunrise['tick'], 'Quick start failed')
    short, long = disk['fileShare']['release']['attempts']
    require(short['status'] == 'saved' and long['status'] == 'paused' and long['retried'] and long['intact']
            and long['noPath'] and long['after'] == long['before'] + 1, 'Windows file contention')
    build = disk['cleanRebuild']
    require(re.fullmatch(r'[0-9a-f]{40}', build['source']), 'Missing build revision')
    repeats = trials['independentMaps']
    require(repeats['source'] == build['source'], 'Wrong map generation revision')
    for results in (repeats['runs'], repeats['secondRun']):
        require(len(results) == 3 and all({**q, 'ms': x['ms']} == x for q, x in zip(results, trials['maps'])),
                'Map generation changed in clean build')
    history = trials['fromRealHistory']
    require(len(history) == 3 and all(row['initial']['hash'] == run['lastHash'] and
            row['initial']['day'] == 10001 and row['initial']['step'] < row['legs'][0]['step'] < row['legs'][1]['step']
            for row, run in zip(history, trials['tidy'])), 'Long save restart evidence missing')
    expected = build['sections']['dist/' + PLAYER]
    require(expected['files'] == expected['same'] == len(hashes) and expected['diff'] == [], 'Rebuild differences')
    require({PLAYER + '/' + key: val for key, val in expected['sha256'].items()} == hashes,
            'Files do not match independent build')
    return build['source']


def archive(file, entries):
    hashes = {}
    stamp = datetime.fromtimestamp(int(git('show', '-s', '--format=%ct', 'HEAD')), tz=timezone.utc).timetuple()[:6]
    with ZipFile(file, mode='x', compression=ZIP_DEFLATED, compresslevel=7) as out:
        for name, src in sorted(entries.items()):
            require(safe(name), name)
            entry = ZipInfo(name, date_time=stamp)
            entry.compress_type = ZIP_DEFLATED
            entry.create_system = 3
            entry.external_attr = (0o100755 if src.suffix.lower() in {'.exe', '.cmd'} else 0o100644) << 16
            h = sha256()
            with src.open('rb') as f, out.open(entry, mode='w') as g:
                while chunk := f.read(1024 * 1024):
                    g.write(chunk)
                    h.update(chunk)
            hashes[name] = h.hexdigest()
    print(file.name, file.stat().st_size, len(hashes), 'files', flush=True)
    return {'bytes': file.stat().st_size, 'sha256': digest(file), 'files': hashes}


def verify(dest):
    index = dest / 'SHA256SUMS.txt'
    rows = index.read_text(encoding='ascii').splitlines()
    require(len(rows) in (2, 3), 'Invalid manifest count')
    results = {}
    for row in rows:
        expected, file = row.split('  ', 1)
        require(re.fullmatch(r'[a-f0-9]{64}', expected) and re.fullmatch(r'FOGTIDE-v[\w.\-]+\.(zip|json)', file), file)
        require(file not in results and digest(dest / file) == expected, 'SHA-256 mismatch: ' + file)
        results[file] = expected
    meta = ARTIFACT + '-manifest.json'
    require(meta in results, 'Wrong manifest')
    content = json.loads((dest / meta).read_text(encoding='utf8'))
    require(VERSION == content['version'] and set(results) == set(content['archives']) | {meta}, 'Wrong version or file set')
    require(ARTIFACT + '-win-x64.zip' in results, 'No Windows release')
    for file, data in content['archives'].items():
        require(data['sha256'] == results[file] and (dest / file).stat().st_size == data['bytes'], file)
        with ZipFile(dest / file) as z:
            names = z.namelist()
            require(len(names) == len(set(n.casefold() for n in names)) and set(names) == set(data['files']), file)
            for name in names:
                require(safe(name), name)
                with z.open(name) as stream:
                    require(sha(stream) == data['files'][name], name)
        print('Verified ZIP CRC + SHA-256:', file, len(names), results[file], flush=True)
    if not content.get('candidate'):
        game, design = ARTIFACT + '-win-x64.zip', ARTIFACT + '-Design.zip'
        require(set(content['archives']) == {game, design}, 'Missing or extra deliverable')
        with ZipFile(dest / design) as z:
            check_reader(z.read)
            reports = {n: json.loads(z.read('FOGTIDE/docs/qa/' + n)) for n in REPORTS}
        source = validate_reports(reports, content['archives'][game]['files'], content['inputs']['content/catalog.json'])
        require(source == content['clientRevision'], 'Client revision mismatch')
        for name, expected in reports['scenarios.json']['uiFiles'].items():
            require(expected == content['archives'][design]['files']['FOGTIDE/docs/qa/' + name],
                    'Wrong desktop proof: ' + name)
        require(reports['measurements.json']['inputs']['guide'] == content['archives'][design]['files']['FOGTIDE/docs/guide.pdf'],
                'Two different player guides')
        print('Verified tested EXE, ASAR, guide, catalog, reports and independent rebuild:', source)
    print('Source', content['revision'], 'via', index)


def main():
    parser = ArgumentParser()
    parser.add_argument('--verify', type=Path, help='Verify an already downloaded release')
    parser.add_argument('--tested-folder', type=Path, help='Portable folder used by the full release trials')
    parser.add_argument('--candidate', help='Local QA only; do not publish')
    opts = parser.parse_args()
    if opts.verify:
        verify(opts.verify)
        return
    if opts.candidate:
        require(re.fullmatch('[a-zA-Z0-9_-]{1,32}', opts.candidate), 'Bad candidate name')
        src = ROOT / 'build' / 'packages' / opts.candidate / PLAYER
        dest = ROOT / 'build' / 'rehearsal' / opts.candidate
    else:
        require(not git('status', '--porcelain'), 'Use a clean checkout or --candidate for QA only.')
        src = opts.tested_folder or ROOT / 'dist' / PLAYER
        dest = ROOT / 'dist' / ('v' + VERSION)
    require(not dest.exists(), 'Move the previous release first. No overwrites: ' + str(dest))
    data = {
        'version': VERSION, 'revision': git('rev-parse', 'HEAD'), 'candidate': opts.candidate,
        'platform': 'Windows x64', 'signed': False, 'dependencies': PKG['devDependencies'],
        'inputs': {n: digest(ROOT / n) for n in ['package-lock.json', 'content/catalog.json', 'DesignPlan/FOGTIDE_策划配置.xlsx']},
        'archives': {}
    }
    bundles = {ARTIFACT + '-win-x64.zip': collect_game(src)}
    if not opts.candidate:
        design_files = collect_design()
        check_reader(lambda name: design_files[name].read_bytes())
        bundles[ARTIFACT + '-Design.zip'] = design_files
        reports = {n: json.loads((ROOT / 'docs/qa' / n).read_text(encoding='utf8')) for n in REPORTS}
        expected = {name: digest(item) for name, item in bundles[ARTIFACT + '-win-x64.zip'].items()}
        tested = validate_reports(reports, expected, data['inputs']['content/catalog.json'])
        git('merge-base', '--is-ancestor', tested, 'HEAD')
        require(not git('diff', '--name-only', tested, 'HEAD', '--', 'apps', 'packages', 'content',
                        'package.json', 'package-lock.json', 'DesignPlan', 'tools/package.mjs', 'tools/build.mjs',
                        'tools/Install-Language.ps1', 'docs/guide.pdf', 'docs/windows.txt', 'docs/language.txt'),
                'Game inputs changed since the independent rebuild')
        data['clientRevision'] = tested
    dest.mkdir(parents=True)
    for name, entries in bundles.items():
        data['archives'][name] = archive(dest / name, entries)
    meta = dest / (ARTIFACT + '-manifest.json')
    meta.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    rows = [entry['sha256'] + '  ' + name for name, entry in data['archives'].items()]
    (dest / 'SHA256SUMS.txt').write_text('\n'.join(rows + [digest(meta) + '  ' + meta.name]) + '\n', encoding='ascii')
    verify(dest)


if __name__ == '__main__':
    main()
