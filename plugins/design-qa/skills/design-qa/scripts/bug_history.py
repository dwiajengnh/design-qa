#!/usr/bin/env python3
"""Remember every bug found per staging URL, so each QA re-checks them all.

Stored in ~/.design-qa/history/<hash>.json (local to this computer).

  bug_history.py list <staging_url>          print the saved bugs as JSON (empty list if none)
  bug_history.py add  <staging_url> <file>   merge bugs from a JSON file (a list of objects)
  bug_history.py drop <staging_url> <name>   forget one bug (e.g. it was a false report)

Each bug object: {"name", "device", "type", "section", "check", "actual", "expected"}.
"check" says how to re-measure it (selector + property + expected value), e.g.
"footer h4 fontFamily should be Raleway". Bugs are matched by name (case-insensitive);
"add" updates an existing entry instead of duplicating it.
"""
import hashlib, json, os, sys, time

DIR = os.path.expanduser('~/.design-qa/history')


def norm(url):
    return url.strip().split('#')[0].split('?')[0].rstrip('/').lower()


def path(url):
    return os.path.join(DIR, hashlib.sha1(norm(url).encode()).hexdigest()[:16] + '.json')


def load(url):
    try:
        with open(path(url)) as f:
            return json.load(f)
    except Exception:
        return {'url': url, 'bugs': []}


def save(url, data):
    os.makedirs(DIR, exist_ok=True)
    tmp = path(url) + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
    os.replace(tmp, path(url))


def main():
    if len(sys.argv) < 3:
        raise SystemExit(__doc__)
    cmd, url = sys.argv[1], sys.argv[2]
    data = load(url)
    if cmd == 'list':
        print(json.dumps(data['bugs'], indent=2, ensure_ascii=False))
    elif cmd == 'add':
        with open(sys.argv[3]) as f:
            new = json.load(f)
        idx = {b['name'].lower(): i for i, b in enumerate(data['bugs'])}
        for b in new:
            b = dict(b, updated=time.strftime('%Y-%m-%d'))
            i = idx.get(b['name'].lower())
            if i is None:
                b.setdefault('first_seen', b['updated'])
                data['bugs'].append(b)
                idx[b['name'].lower()] = len(data['bugs']) - 1
            else:
                data['bugs'][i] = dict(data['bugs'][i], **b)
        save(url, data)
        print(f"history: {len(data['bugs'])} bugs saved for {norm(url)}")
    elif cmd == 'drop':
        name = sys.argv[3].lower()
        data['bugs'] = [b for b in data['bugs'] if b['name'].lower() != name]
        save(url, data)
        print(f"history: {len(data['bugs'])} bugs left")
    else:
        raise SystemExit(__doc__)


if __name__ == '__main__':
    main()
