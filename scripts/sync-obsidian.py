#!/usr/bin/env python3
"""Export only Knowledge Planet and Zotero notes; never export the whole vault."""
import argparse, hashlib, html, json, re
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import markdown
import yaml

ROOT = Path(__file__).resolve().parents[1]
TOPIC_LABELS = json.loads((ROOT / 'scripts/topic-labels.json').read_text(encoding='utf-8'))
WIKI = re.compile(r'!?\[\[([^\]]+)\]\]')

def export(vault, initial_date=None):
    output = ROOT / "assets/knowledge.json"
    previous = {n["id"]: n for n in json.loads(output.read_text())["nodes"]} if output.exists() else {}
    initial_date = initial_date or datetime.now(ZoneInfo("America/Toronto")).date().isoformat()
    paths = [vault / '01-Diary/知识星球.md']
    paths += sorted((vault / '01-Diary/知识星球').glob('*.md'))
    paths += sorted((vault / '02-Reading/4-zoteronotes').glob('*.md'))
    records, lookup = [], {}
    for path in paths:
        raw = path.read_text(encoding='utf-8')
        parts = raw.split('---', 2) if raw.startswith('---\n') else ['', '', raw]
        meta, body = yaml.safe_load(parts[1]) or {}, parts[2].strip()
        key = path.relative_to(vault).with_suffix('').as_posix()
        identifier = hashlib.sha256(key.encode()).hexdigest()[:16]
        title = re.search(r'^# (.+)$', body, re.M)
        tags = meta.get('tags', [])
        if isinstance(tags, str): tags = [tags]
        kind = 'paper' if '4-zoteronotes' in key else ('root' if path == paths[0] else ('hub' if 'knowledge-planet/hub' in tags else 'topic'))
        record = dict(id=identifier, title=title[1] if title else path.stem, label=path.stem.lstrip('@'), kind=kind,
                      url=f'note-{identifier}.html', tags=tags, summary=meta.get('summary_zh', ''), summary_en=meta.get('summary_en', ''), body=body)
        if kind != 'paper':
            record['title'] = TOPIC_LABELS[path.stem]
            record['label'] = record['title']
        authors = re.search(r'^Authors:\s*(.+)$', body, re.M)
        record['authors'] = authors[1] if authors else ''
        record['metadata'] = {}
        if kind == 'paper':
            for field in ['Authors', 'DOI', 'Publication', 'Date']:
                match = re.search(r'^' + field + r':[^\S\n]*(.*)$', body, re.M)
                if match:
                    value = WIKI.sub(lambda m: m[1].split('|')[-1].split('/')[-1], match[1]).strip()
                    if value:
                        record['metadata'][field] = value
            record['body'] = re.sub(r'^(?:Authors|DOI|Publication|Date):[^\n]*\n?', '', body, flags=re.M)
        source_hash = hashlib.sha256(raw.encode()).hexdigest()
        old = previous.get(identifier, {})
        if old.get('sourceHash') == source_hash and old.get('modified'):
            modified = old['modified']
        elif old.get('sourceHash'):
            modified = datetime.fromtimestamp(path.stat().st_mtime, ZoneInfo('America/Toronto')).date().isoformat()
        else:
            modified = initial_date
        record.update(sourceHash=source_hash, modified=modified)
        if kind == 'paper':
            record['title'] = 'Note: ' + record['title'].removeprefix('Note: ')
            record['label'] = 'Note: ' + record['label'].removeprefix('Note: ')
        records.append(record)
        lookup[key] = lookup[path.stem] = record
    edges = set()
    def resolve(target):
        return lookup.get(target.split('|')[0].split('#')[0].removesuffix('.md'))
    for node in records:
        for match in WIKI.finditer(node['body']):
            other = resolve(match[1])
            if other and other['id'] != node['id']: edges.add((node['id'], other['id']))
    for node in records:
        body = node.pop('body')
        if node['kind'] != 'paper':
            targets = []
            for match in WIKI.finditer(body):
                other = resolve(match[1])
                if other and other['id'] != node['id'] and other not in targets:
                    targets.append(other)
            introduction = {
                'root': 'Explore research areas, topics, and reading notes through their actual links. Paper-to-paper connections reflect the relationships recorded in the source notes.',
                'hub': 'Explore the topics in this research area. Each paper belongs to a primary topic; substantive connections across topics are recorded in the reading notes.',
                'topic': 'Reading notes collected under this topic. Follow a paper to read its summary and explore related work.'
            }[node['kind']]
            node['summary_en'] = introduction
            body = '# ' + node['title'] + '\n\n' + introduction + '\n\n' + '\n'.join(
                f"- [{other['title']}]({other['url']})" for other in targets)
        body = re.sub(r'^(Zotero|Obsidian):.*\n?', '', body, flags=re.M)
        body = re.sub(r'\[([^\]]+)\]\(zotero://[^)]+\)', r'\1', body)
        body = re.sub(r'^> \^[\w-]+\s*$', '', body, flags=re.M)
        body = re.sub(r'\[!\w+\]', '', body)
        body = re.sub(r'^DOI:\s*(\S+)', lambda m: f'DOI: [{m[1]}](https://doi.org/{m[1]})', body, flags=re.M)
        math_fragments = []
        def protect_math(match):
            math_fragments.append(match[0])
            return f'MATHFRAGMENTTOKEN{len(math_fragments)-1}END'
        body = re.sub(r'\$\$[\s\S]+?\$\$|(?<!\\)\$(?!\s)[^\n$]+?(?<!\s)\$', protect_math, body)
        # Escape raw HTML; only our generated markup may enter the website.
        body = html.escape(body, quote=False)
        def wikilink(match):
            target = html.unescape(match[1])
            other = resolve(target)
            label = target.split('|', 1)[-1] if '|' in target else target.split('/')[-1]
            if other:
                label = other['title'] if other['kind'] != 'paper' else 'Note: ' + label.removeprefix('Note: ')
            return f'<a href="{other["url"]}">{html.escape(label)}</a>' if other else html.escape(label)
        body = WIKI.sub(wikilink, body)
        # Local/private attachment links have no public destination.
        body = re.sub(r'!?\[([^\]]*)\]\((?!https?://|#|note-[a-f0-9]+\.html)[^)]+\)', r'\1', body)
        node['html'] = markdown.markdown(body, extensions=['tables', 'fenced_code', 'sane_lists'])
        for i, fragment in enumerate(math_fragments):
            node['html'] = node['html'].replace(f'MATHFRAGMENTTOKEN{i}END', html.escape(fragment, quote=False))
        node['html'] = re.sub(r'<h1>(.*?)</h1>', r'<h2>\1</h2>', node['html'], flags=re.S)
        node['html'] = re.sub(r'<h([1-6])>English</h\1>\s*', '', node['html'])
        if node['kind'] == 'paper' and '<h2>中文</h2>' in node['html']:
            english, original = node['html'].split('<h2>中文</h2>', 1)
            node['html'] = english + '<details class="original-note" lang="zh"><summary lang="en">Original Chinese notes and annotations</summary>' + original + '</details>'
    result = dict(nodes=records, links=[dict(source=a, target=b) for a,b in sorted(edges)])
    output = ROOT / 'assets/knowledge.json'
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(f'Exported {len(records)} nodes and {len(edges)} directed links to {output}')

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('vault', type=Path)
    parser.add_argument('--initial-date', help='Date for notes without tracked modification history (YYYY-MM-DD)')
    args = parser.parse_args()
    export(args.vault.resolve(), args.initial_date)
