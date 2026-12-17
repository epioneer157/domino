"""Append new distinct grids without renumbering existing saved puzzle IDs."""
import json, random, pathlib, collections
root=pathlib.Path(__file__).resolve().parent.parent
base_path=root/'dist/puzzles.js'
extra_path=root/'dist/large-puzzles.js'
base=json.loads(base_path.read_text().split(' = ',1)[1].split(';\n',1)[0])
extra=json.loads(extra_path.read_text().split(' = ',1)[1].split(';\n',1)[0])
blocked=set((root/'tools/blocked-words.txt').read_text().split())
rng=random.Random(20261217)
def answers(rows): return list(rows)+list(map(''.join,zip(*rows)))
def key(rows): return min(tuple(rows),tuple(map(''.join,zip(*rows))))
for size,filename,cap in [(4,'words.txt',16),(5,'large-word-clues.txt',12)]:
    clues={w:c for line in (root/'tools'/filename).read_text().splitlines() if line.strip() for w,c in [line.split('|',1)] if len(w)==size and w not in blocked}
    grids=[g for g in base['grids']+extra['grids'] if g and len(g)==size]
    seen={key(g) for g in grids}
    counts=collections.Counter(w for g in grids for w in answers(g))
    prefixes=collections.defaultdict(set); positions=collections.defaultdict(set)
    for w in clues:
        for i in range(size+1): prefixes[w[:i]].add(w)
        for i,c in enumerate(w):positions[i,c].add(w)
    starts=list(clues); rng.shuffle(starts); starts.sort(key=lambda w:counts[w])
    added=[]
    for start in starts:
        found=0; nodes=0
        def search(rows, cols):
            global found,nodes
            nodes+=1
            if nodes>45000 or found>=cap:return
            if len(rows)==size:
                if len(set(rows+cols))!=2*size:return
                k=key(rows)
                if k in seen:return
                seen.add(k);added.append(rows[:]);counts.update(rows+cols);found+=1
                return
            options=[{w[len(rows)] for w in prefixes[p]} for p in cols]
            if any(not x for x in options):return
            pools=[set().union(*(positions[i,c] for c in opts)) for i,opts in enumerate(options)]
            candidates=sorted(set.intersection(*pools)-set(rows))
            rng.shuffle(candidates);candidates.sort(key=lambda w:counts[w])
            for w in candidates:
                search(rows+[w],[p+c for p,c in zip(cols,w)])
                if nodes>45000 or found>=cap:break
        search([start],list(start))
    for g in added:
        assert all(w in clues and w not in blocked for w in answers(g))
        extra['grids'].append(g)
        for w in answers(g):extra['clues'][w]=clues[w]
    print(f'{size}x{size}: appended {len(added)} grids, total {len(grids)+len(added)}',flush=True)
extra_path.write_text('const LARGE_PUZZLE_BANK = '+json.dumps(extra,separators=(',',':'),ensure_ascii=False)+';\nPUZZLE_BANK.grids.push(...LARGE_PUZZLE_BANK.grids);\nObject.assign(PUZZLE_BANK.clues,LARGE_PUZZLE_BANK.clues);\n')
