"""Parse and validate SysML v2 files with the OMG Pilot implementation, the parser the platform uses.

    python -I pilot_check.py --install                 download the Pilot release into PILOT_HOME
    python -I pilot_check.py <file.sysml> [...]        one line per issue, exit 1 on any error

PILOT_HOME defaults to ~/Tools/Pilot. Needs a JDK (java and javac, 17 or later). Errors fail the gate;
warnings (duplicate member names, ...) are listed but do not fail it. A run takes about 20 s plus 1 s per
1000 lines, most of it loading the standard library.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
RELEASES = 'https://api.github.com/repos/Systems-Modeling/SysML-v2-Pilot-Implementation/releases/latest'


def home():
    return Path(os.environ.get('PILOT_HOME') or Path.home() / 'Tools' / 'Pilot')


def kernel_jar(h):
    jars = sorted((h / 'kernel' / 'sysml').glob('jupyter-sysml-kernel-*-all.jar'))
    return jars[-1] if jars else None


def install(h):
    with urllib.request.urlopen(RELEASES) as r:
        rel = json.load(r)
    asset = next(a for a in rel['assets'] if a['name'].startswith('jupyter-sysml-kernel-') and a['name'].endswith('.zip'))
    h.mkdir(parents=True, exist_ok=True)
    z = h / asset['name']
    print(f'downloading {asset["name"]} ({asset["size"] // 2**20} MiB, release {rel["tag_name"]})')
    with urllib.request.urlopen(asset['browser_download_url']) as r, open(z, 'wb') as f:
        shutil.copyfileobj(r, f)
    with zipfile.ZipFile(z) as zf:
        zf.extractall(h / 'kernel')
    (h / 'VERSION').write_text(rel['tag_name'] + '\n', encoding='utf-8')
    print(f'Pilot {rel["tag_name"]} in {h}')


def compiled(h, jar):
    classes = h / 'classes'
    cls = classes / 'PilotCheck.class'
    src = HERE / 'PilotCheck.java'
    if not cls.exists() or cls.stat().st_mtime < src.stat().st_mtime:
        javac = shutil.which('javac')
        if not javac:
            sys.exit('pilot_check: javac not found (install a JDK 17 or later)')
        classes.mkdir(exist_ok=True)
        subprocess.run([javac, '-cp', str(jar), '-d', str(classes), str(src)], check=True)
    return classes


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('files', nargs='*')
    ap.add_argument('--install', action='store_true', help='download the latest Pilot release into PILOT_HOME')
    ap.add_argument('--quiet-warnings', action='store_true', help='print only the warning count')
    a = ap.parse_args()
    h = home()
    if a.install:
        install(h)
        if not a.files: return 0
    jar = kernel_jar(h)
    if not jar:
        sys.exit(f'pilot_check: no Pilot in {h}; run `python -I {Path(__file__).name} --install` or set PILOT_HOME')
    if not a.files:
        ap.error('no file to check')
    classes = compiled(h, jar)
    lib = str(h / 'kernel' / 'sysml' / 'sysml.library') + os.sep
    p = subprocess.run(['java', '-cp', os.pathsep.join([str(jar), str(classes)]), 'PilotCheck', lib]
                       + [str(Path(f).resolve()) for f in a.files],
                       capture_output=True, text=True, encoding='utf-8', errors='replace')
    for line in p.stdout.splitlines():
        if line.startswith('Reading ') or (a.quiet_warnings and ': warning: ' in line):
            continue
        print(line)
    if p.returncode not in (0, 1):
        sys.stderr.write(p.stderr[-2000:])
    return p.returncode


if __name__ == '__main__':
    sys.exit(main())
