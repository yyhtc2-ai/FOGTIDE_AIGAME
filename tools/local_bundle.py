"""Make a local playable folder and a matching archive without overwriting older builds."""
from __future__ import annotations

import hashlib
from pathlib import Path
import re
import shutil
import sys
import zipfile


def digest(path: Path) -> str:
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def bundle(source: Path, output: Path, name: str) -> None:
    if not re.fullmatch(r'FOGTIDE[-.a-zA-Z0-9_]+', name):
        raise ValueError('Invalid local package name')
    if not (source / 'FOGTIDE.exe').is_file() or not (source / 'resources/app.asar').is_file():
        raise ValueError('Missing player runtime')
    output.mkdir(parents=True, exist_ok=True)
    if source == output or source in output.parents:
        raise ValueError('Local destination cannot be inside the player runtime')
    final, archive = output / name, output / (name + '.zip')
    if final.exists() or archive.exists():
        raise FileExistsError('A local game package with this timestamp already exists.')
    files = {p.relative_to(source).as_posix(): digest(p) for p in source.rglob('*') if p.is_file()}
    # Stage on the target volume. No output is visible under its final name until verified.
    from tempfile import TemporaryDirectory
    with TemporaryDirectory(prefix='.packing-', dir=output) as tmp:
        folder = Path(tmp) / name
        zipped = Path(tmp) / archive.name
        shutil.copytree(source, folder)
        with zipfile.ZipFile(zipped, 'x', zipfile.ZIP_DEFLATED, compresslevel=5) as z:
            for rel, sha in sorted(files.items()):
                if digest(folder / rel) != sha:
                    raise IOError(f'Copy mismatch: {rel}')
                z.write(folder / rel, f'{name}/{rel}')
        with zipfile.ZipFile(zipped) as z:
            if len(z.namelist()) != len(files):
                raise IOError('ZIP file count mismatch')
            for rel, sha in files.items():
                with z.open(f'{name}/{rel}') as stream:
                    if hashlib.file_digest(stream, 'sha256').hexdigest() != sha:
                        raise IOError(f'ZIP mismatch: {rel}')
        folder.rename(final)
        zipped.rename(archive)
    print('Local game:', final / 'FOGTIDE.exe')
    print('Verified ZIP:', archive, archive.stat().st_size, 'bytes,', len(files), 'files')
    print('SHA256', digest(archive))


if __name__ == '__main__':
    bundle(Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(), sys.argv[3])
