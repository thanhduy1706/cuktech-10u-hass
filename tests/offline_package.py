"""Build a deterministic component-only ZIP; no HACS approval implied."""
from pathlib import Path
import hashlib
import json
import sys
import zipfile
ROOT = Path(__file__).resolve().parents[1]

def build(destination):
    files = [p for p in (ROOT/'custom_components/cuktech_10u').rglob('*')
              if p.is_file() and '__pycache__' not in p.parts and p.suffix in ('.py', '.json', '.md')]
    files.sort(key=lambda p: str(p.relative_to(ROOT)))
    with zipfile.ZipFile(destination, 'w', zipfile.ZIP_DEFLATED) as package:
        for path in files:
            info = zipfile.ZipInfo(path.relative_to(ROOT).as_posix(), (2026, 12, 5, 0, 0, 0))
            info.external_attr = 0o100644 << 16
            info.compress_type = zipfile.ZIP_DEFLATED
            package.writestr(info, path.read_bytes())
    return [p.relative_to(ROOT).as_posix() for p in files]

if __name__ == '__main__':
    destination = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('/scratch/cuktech-private-candidate.zip')
    names = build(destination)
    print(json.dumps({'artifact': str(destination), 'file_count': len(names), 'files': names,
                      'sha256': hashlib.sha256(destination.read_bytes()).hexdigest(),
                      'scope': 'community component-only archive; preserves upstream unspecified-license notice'}, indent=2))
