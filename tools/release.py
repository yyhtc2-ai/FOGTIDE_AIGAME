"""Verify the local Windows bundle against the tested binaries before publishing."""
from argparse import ArgumentParser
from hashlib import file_digest, sha256
import json
from pathlib import Path, PurePosixPath
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]


def load(filename):
    return json.loads((ROOT / filename).read_text(encoding="utf-8"))


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def inspect(archive):
    version = load("package.json")["version"]
    ui = load("build/proof/real-solo/window.json")
    field = load("build/proof/real-field/field.json")
    binary = ui["binary"]
    require(ui["offline"] and not ui["web"] and not ui["external"] and not ui["errors"], "Window test")
    require(field["binary"] == binary and field["offline"], "Different tested clients")
    ids = [row["id"] for row in ui["results"]]
    require(len(ids) == len(set(ids)) == 5 and ids == [r["id"] for r in field["rows"]], "Incomplete roster")
    require(all(not r["external"] and not r["errors"] for r in field["rows"]), "Field errors")
    require(binary["fingerprint"] == load("content/catalog.json")["fingerprint"], "Different game rules")
    with ZipFile(archive) as z:
        names = z.namelist()
        require(names and len(set(names)) == len(names), "Empty archive or duplicate names")
        top = PurePosixPath(names[0]).parts[0]
        for name in names:
            parts = PurePosixPath(name).parts
            require(len(parts) > 1 and parts[0] == top and ".." not in parts and
                    ":" not in name and "\\" not in name and not name.startswith("/"), name)
            require("language-pack" not in name and "可选语意辅助" not in name, name)
        for key, rel in [("exe", "FOGTIDE.exe"), ("asar", "resources/app.asar"), ("guide", "守灯手册.pdf")]:
            with z.open(top + "/" + rel) as stream:
                require(file_digest(stream, "sha256").hexdigest() == binary[key], "Mismatch " + rel)
        require(sha256((ROOT / "docs/guide.pdf").read_bytes()).hexdigest() == binary["guide"], "Stale PDF")
        notes = z.read(top + "/开始游戏.txt").decode("utf-8-sig").replace("\r\n", "\n")
        require("v" + version in notes and notes.strip() == (ROOT / "docs/windows.txt").read_text("utf8").strip(), "Stale guide")
        require(z.testzip() is None, "Corrupt file")
    with archive.open("rb") as stream:
        print(file_digest(stream, "sha256").hexdigest(), " FOGTIDE-v" + version + "-win-x64.zip")


if __name__ == "__main__":
    args = ArgumentParser(description=__doc__)
    args.add_argument("archive", type=Path)
    inspect(args.parse_args().archive)
