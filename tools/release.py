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
EXPECTED = {
    'FOGTIDE.exe', '开始游戏.txt', 'LICENSE', 'LICENSES.chromium.html', 'THIRD-PARTY.txt',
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
    require((folder / 'FOGTIDE.exe').stat().st_size > 1_000_000, 'Empty executable')
    return entries


def collect_design():
    selected = {}
    for name in git('ls-files', '-z', '--', 'DesignPlan', 'docs', 'README.md', 'OpenGame/README.md', 'OpenGame/design').split('\0'):
        if not name:
            continue
        item = ROOT / name
        require(safe(name) and item.is_file() and not item.is_symlink(), 'Invalid path: ' + name)
        require(item.suffix.lower() in {'.html', '.pdf', '.md', '.png', '.jpg', '.jpeg', '.svg', '.webp',
                                        '.json', '.csv', '.xlsx', '.txt', '.css', '.js', '.woff2'}, 'Unexpected design file: ' + name)
        selected['FOGTIDE/' + name] = item
    require('FOGTIDE/DesignPlan/FOGTIDE_技术详细设计.pdf' in selected, 'Missing technical design')
    return selected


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
    print('Source', content['revision'], 'via', index)


def main():
    parser = ArgumentParser()
    parser.add_argument('--verify', type=Path, help='Verify an already downloaded release')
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
        src = ROOT / 'dist' / PLAYER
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
        bundles[ARTIFACT + '-Design.zip'] = collect_design()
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
