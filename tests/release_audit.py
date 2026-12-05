"""Local source audit helper. No Home Assistant imports or device operations.

This independently authored helper does not contain or grant rights to the
integration. Its checks are limited indicators, not proof of secret absence.
"""
import ast
import hashlib
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
EXCLUDED = {'.git', '__pycache__', '.pytest_cache'}
FORBIDDEN_NAMES = {'.storage', '.env', 'hosts.yml', 'auth.json', 'secrets.yaml', 'configuration.yaml'}
PATTERNS = {
    'private-key': re.compile(r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'),
    'github-token': re.compile(r'gh[pousr]_[A-Za-z0-9]{30,}'),
    'github-fine-token': re.compile(r'github_pat_[A-Za-z0-9_]{40,}'),
    'jwt': re.compile(r'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}'),
}

def audit():
    inventory, findings, excluded = [], [], []
    python_count = json_count = 0
    for path in sorted(ROOT.rglob('*')):
        if not path.is_file():
            continue
        rel = path.relative_to(ROOT)
        if str(rel) == 'tests/source-audit.json':
            continue  # Audit output cannot include its own digest.
        if any(part in EXCLUDED for part in rel.parts):
            excluded.append(str(rel))
            continue
        data = path.read_bytes()
        text = data.decode('utf-8')
        if any(part in FORBIDDEN_NAMES for part in rel.parts):
            findings.append({'path': str(rel), 'kind': 'private-config-filename'})
        for kind, pattern in PATTERNS.items():
            if pattern.search(text):
                findings.append({'path': str(rel), 'kind': kind})
        if path.suffix == '.py':
            ast.parse(text, filename=str(rel))
            python_count += 1
        if path.suffix == '.json':
            json.loads(text)
            json_count += 1
        inventory.append({'path': str(rel), 'sha256': hashlib.sha256(data).hexdigest(), 'bytes': len(data)})
    manifest = json.loads((ROOT / 'custom_components/cuktech_10u/manifest.json').read_text())
    assert manifest['domain'] == 'cuktech_10u'
    assert manifest['config_flow'] is True
    assert manifest['version']
    assert 'bluetooth' in manifest['dependencies']
    return {
        'scope': 'local text source only; no release archive built or published',
        'python_ast_pass': python_count, 'json_parse_pass': json_count,
        'limited_secret_pattern_findings': findings,
        'excluded_nonrelease_cache_files': excluded,
        'hacs_install_verified': False, 'hardware_verified': False,
        'inventory': inventory,
    }

if __name__ == '__main__':
    result = audit()
    print(json.dumps(result, indent=2))
    raise SystemExit(bool(result['limited_secret_pattern_findings']))
