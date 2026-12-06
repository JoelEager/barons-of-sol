#!/usr/bin/env python3
"""Independent verification: topology unchanged, all nodes positioned, crossings, spacing."""
import json, itertools, math, os
H = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(H, "..", ".."))
b = json.load(open(os.path.join(ROOT, "backend", "data", "board.json")))
layout = json.load(open(os.path.join(ROOT, "frontend", "src", "board", "board_layout.json")))
pos = {n["id"]: (n["x"], n["y"]) for n in layout["nodes"]}
ids=[n['id'] for n in b['nodes']]
assert set(ids)==set(pos) and len(ids)==len(pos)==91, 'node set mismatch'
E=sorted({tuple(sorted((n['id'],m))) for n in b['nodes'] for m in n['next']})
print('nodes',len(ids),'edges',len(E))
def o(p,q,r): return (q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0])
cross=[]
for (a,b1),(c,d) in itertools.combinations(E,2):
    if {a,b1}&{c,d}: continue
    A,B,C,D=pos[a],pos[b1],pos[c],pos[d]
    if o(A,B,C)*o(A,B,D)<0 and o(C,D,A)*o(C,D,B)<0: cross.append(((a,b1),(c,d)))
print('crossings',len(cross),cross)
# touching (shared endpoint) overlaps: edges sharing a node that are collinear-overlapping are not counted above
ds=sorted((math.dist(pos[a],pos[b]),a,b) for a,b in itertools.combinations(ids,2))
print('closest node pairs',[(round(d,1),a,b) for d,a,b in ds[:4]])
L=[math.dist(pos[a],pos[b]) for a,b in E]
print('edge length min/mean/max',round(min(L)),round(sum(L)/len(L)),round(max(L)))
xs=[p[0] for p in pos.values()]; ys=[p[1] for p in pos.values()]
print('bbox',round(min(xs)),round(min(ys)),round(max(xs)),round(max(ys)),'aspect',round((max(xs)-min(xs)+88)/(max(ys)-min(ys)+88),2))
# edge-vs-foreign-node clearance
worst=1e9
for a,b1 in E:
    A,B=pos[a],pos[b1]
    for n,P in pos.items():
        if n in (a,b1): continue
        ab=(B[0]-A[0],B[1]-A[1]); t=max(0,min(1,((P[0]-A[0])*ab[0]+(P[1]-A[1])*ab[1])/(ab[0]**2+ab[1]**2)))
        d=math.hypot(P[0]-A[0]-t*ab[0],P[1]-A[1]-t*ab[1])
        if d<worst: worst=d; w=(a,b1,n)
print('min edge-to-foreign-node clearance',round(worst,1),w)
