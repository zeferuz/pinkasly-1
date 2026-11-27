#!/usr/bin/env python3
"""פרסום גרסה: python3 release.py 1.0.6 "מה השתנה" [--force]
מחשב חתימות SHA-256 לקבצים ומעדכן את version.json. להריץ אחרי כל שינוי בקבצים."""
import datetime, hashlib, json, pathlib, re, sys

args = [a for a in sys.argv[1:] if a != '--force']
if len(args) != 2 or not re.fullmatch(r'\d+\.\d+\.\d+', args[0]):
    sys.exit(__doc__)
here = pathlib.Path(__file__).resolve().parent
files = {'script': 'app.js', 'style': 'style.css', 'markup': 'ui.html'}
hashes = {}
for key, name in files.items():
    path = here / name
    data = path.read_bytes().replace(b'\r\n', b'\n')  # אותה חתימה גם אחרי Git ב-Windows
    path.write_bytes(data)
    hashes[key] = hashlib.sha256(data).hexdigest()
manifest = {
    'latestVersion': args[0], 'releaseDate': datetime.date.today().isoformat(),
    'forceUpdate': '--force' in sys.argv, 'changelog': args[1],
    'scriptUrl': files['script'], 'styleUrl': files['style'], 'markupUrl': files['markup'],
    'sha256': hashes,
}
(here / 'version.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print('version.json ->', args[0])
