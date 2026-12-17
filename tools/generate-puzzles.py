"""Build a bank of validated four-by-four word rectangles from the curated clues."""
import json, random, pathlib, collections
root=pathlib.Path(__file__).resolve().parent.parent
clues=dict(line.split('|',1) for line in (root/'tools/words.txt').read_text().splitlines() if line.strip())
assert all(len(word)==4 and word.isalpha() for word in clues)
blocked=set((root/'tools/blocked-words.txt').read_text().split())
clues={w:c for w,c in clues.items() if w not in blocked}
words=list(clues)
# Index candidate words by individual character and position; intersect the
# prefix possibilities for each column to avoid brute force.
prefix_next=collections.defaultdict(set)
index=collections.defaultdict(set)
for word in words:
    for i,ch in enumerate(word):
        prefix_next[word[:i]].add(ch)
        index[i,ch].add(word)
rng=random.Random(1984)
found=[]
seen=set()
# Randomized row-first traversal. Limit each starting row to ensure diversity.
starts=words[:];rng.shuffle(starts)
def search(rows,cols,cap,result):
    if len(result)>=cap:return
    if len(rows)==4:
        if len(set(rows+cols))!=8:return
        key=min(tuple(rows),tuple(cols))
        if key in seen:return
        seen.add(key)
        result.append(tuple(rows))
        return
    choices=[]
    for i,prefix in enumerate(cols):
        allowed=prefix_next.get(prefix,set())
        if not allowed:return
        choices.append(set().union(*(index[i,ch] for ch in allowed)))
    matches=set.intersection(*choices)
    matches=sorted(matches-set(rows));rng.shuffle(matches)
    for word in matches:
        search(rows+[word],[p+ch for p,ch in zip(cols,word)],cap,result)
        if len(result)>=cap:return
for start in starts:
    result=[]
    search([start],list(start),8,result)
    found.extend(result)
rng.shuffle(found)
assert len(found)>=100, len(found)
# Each word in the bank has one hand-authored clue. Across and down answers
# are validated for each grid independently.
used=set(word for rows in found for word in [*rows,*map(''.join,zip(*rows))])
bank={'clues':{w:clues[w] for w in sorted(used)},'grids':[list(rows) for rows in found]}
for rows in bank['grids']:
    cols=list(map(''.join,zip(*rows)))
    assert len(set(rows+cols))==8 and all(w in bank['clues'] for w in rows+cols)
(root/'dist/puzzles.js').write_text('const PUZZLE_BANK = '+json.dumps(bank,separators=(',',':'),ensure_ascii=False)+';\n')
print(f'{len(found)} distinct validated grids, {len(used)} words with clues')
