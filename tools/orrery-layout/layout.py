#!/usr/bin/env python3
"""Compute a tilted-orrery layout for Barons of Sol from backend/data/board.json.

Only positions change: graph topology is read from board.json and verified unchanged.
Usage: python3 layout.py [--board PATH] [--optimize N] [--seed S]
Writes positions.json (+ layout_params.json holding the chosen angles).
"""
import json, math, sys, random, argparse, os
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
RHO = 0.50          # orbit squash (y/x) -> viewed at an angle
MOON_RHO = 0.55     # moon rings are a little rounder so the planet disc has room

# Orbit x-radii: log-compressed real AU order (Mercury .39 .. Pluto 39.5), hand-nudged at the outer end.
AU = dict(Mercury=0.39, Venus=0.72, Earth=1.0, Mars=1.52, Jupiter=5.2, Saturn=9.5, Uranus=19.2, Neptune=30.0, Pluto=39.5)
def orbit_r(name):
    r = 108 + 612 * math.log(AU[name] / 0.39) / math.log(39.5 / 0.39)
    return r
R = {k: orbit_r(k) for k in AU}
R['Neptune'] -= 18; R['Uranus'] -= 8   # keep Neptune/Pluto from touching

# ---- cluster definitions (moon rings around gas giants) -------------------------------
CLUSTERS = {
 'Jupiter': dict(cycle=['Jupiter_Io','Dock_Jupiter','Space_Jupiter_1','Jupiter_Elara','Jupiter_Callisto','Station_2','Jupiter_Thebe','Space_Jupiter_2','Jupiter_Metis','Jupiter_Ganymede','Lab_Jupiter','Jupiter_Himalia','Jupiter_Europa','Jupiter_Amalthea','Jupiter_Adrastea'], rx=128),
 'Uranus':  dict(cycle=['Uranus_Miranda','Dock_Uranus','Uranus_Umbriel','Uranus_Oberon','Uranus_Puck','Lab_Uranus','Space_Uranus_1','Uranus_Ariel','Station_4','Uranus_Titania'], rx=96),
 'Saturn':  dict(cycle=['Saturn_Mimas','Dock_Saturn','Saturn_Dione','Space_Saturn_1','Saturn_Iapetus','Saturn_Rhea','Saturn_Tethys','Station_6','Saturn_Janus','Saturn_Enceladus','Lab_Saturn','Saturn_Hyperion','Saturn_Titan','Station_7'], rx=122),
 'Neptune': dict(cycle=['Neptune_Nereid','Space_Neptune_1','Dock_Neptune','Space_Neptune_2','Lab_Neptune','Space_Neptune_3','Neptune_Triton','Station_9','Space_Neptune_4','Space_Neptune_5'], rx=96),
}
# Planet anchors on the route (single nodes that sit on an orbit)
ANCHORS = {'Earth':'Earth','Mercury':'Mercury','Pluto':'Pluto','Mars':'Mars','Venus':'Venus'}
STOPS = ['Earth','Mercury','Jupiter','Uranus','Pluto','Mars','Venus','Saturn','Neptune']
# Legs: (from_node, [chain nodes], to_node); chain nodes are spread along a spiral arc.
LEGS = [
 ('Earth', ['Dock_Solar'], 'Mercury'),
 ('Mercury', ['Station_1','Space_Earth_Jupiter_1','Space_Earth_Jupiter_2'], 'Jupiter_Io'),
 ('Jupiter_Ganymede', ['Jupiter_Sinope','Well_Jupiter_1','Well_Jupiter_2','Well_Jupiter_3','Well_Jupiter_4','Station_3','Space_Jupiter_Uranus_1'], 'Uranus_Miranda'),
 ('Uranus_Ariel', ['Well_Uranus_1','Well_Uranus_2','Well_Uranus_3'], 'Pluto'),
 ('Pluto', ['Space_Pluto_Mars_1','Station_5','Space_Pluto_Mars_2','Space_Pluto_Mars_3'], 'Mars'),
 ('Mars', ['Space_Mars_Venus_1','Lab_Venus'], 'Venus'),
 ('Venus', ['Well_Venus_1','Saturn_Phoebe'], 'Saturn_Mimas'),
 ('Saturn_Hyperion', ['Well_Saturn_1','Well_Saturn_2','Well_Saturn_3','Well_Saturn_4','Station_8','Space_Saturn_Neptune_1'], 'Neptune_Nereid'),
 ('Neptune_Space_4', ['Well_Neptune_1','Well_Neptune_2','Well_Neptune_3','Lab_Earth'], 'Earth'),
]
LEGS[-1] = ('Space_Neptune_4', LEGS[-1][1], 'Earth')
# Satellites placed on a small ring around a planet: (anchor, node, side) side: 'next'/'prev'
SATS = [('Earth',['Well_Earth_1','Earth_Moon'],'next'), ('Pluto',['Pluto_Charon'],'next'),
        ('Mars',['Mars_Phobos'],'prev'), ('Mars',['Mars_Deimos'],'next')]
SAT_NEIGHBOUR = {  # node to aim the satellite at (unsquashed direction)
 'Well_Earth_1':'Dock_Solar','Earth_Moon':'Dock_Solar','Pluto_Charon':'Space_Pluto_Mars_1',
 'Mars_Phobos':'Space_Pluto_Mars_3','Mars_Deimos':'Space_Mars_Venus_1'}
SAT_D = {'Earth':46,'Pluto':38,'Mars':40}

def load_board(path):
    d = json.load(open(path))
    return d

def edges_of(board):
    seen=set(); out=[]
    for n in board['nodes']:
        for m in n['next']:
            k=tuple(sorted((n['id'],m)))
            if k not in seen: seen.add(k); out.append(k)
    return out

def arc_params(rx, ry, n, samples=2000):
    t = np.linspace(0, 2*np.pi, samples+1)
    seg = np.hypot(np.diff(rx*np.cos(t)), np.diff(ry*np.sin(t)))
    cum = np.concatenate([[0], np.cumsum(seg)])
    targets = cum[-1]*np.arange(n)/n
    return np.interp(targets, cum, t)

def to_screen(r, th, rho=RHO):
    return np.array([r*math.cos(th), rho*r*math.sin(th)])
def to_polar(p, rho=RHO):
    x, y = p[0], p[1]/rho
    return math.hypot(x,y), math.atan2(y,x)

class Params:
    def __init__(self):
        self.ang = {s:0.0 for s in STOPS}
        self.rot = {g:0.0 for g in CLUSTERS}
        self.dirn = {g:1 for g in CLUSTERS}
        self.sgn = [1]*len(LEGS)
        self.sat_side = {'Earth':1}
        self.bulge = [0.0]*len(LEGS)
    def copy(self):
        p=Params(); p.ang=dict(self.ang); p.rot=dict(self.rot); p.dirn=dict(self.dirn); p.sgn=list(self.sgn); p.sat_side=dict(self.sat_side); p.bulge=list(self.bulge); return p
    def to_json(self):
        return dict(ang=self.ang, rot=self.rot, dirn=self.dirn, sgn=self.sgn, sat_side=self.sat_side, bulge=self.bulge)
    @staticmethod
    def from_json(d):
        p=Params(); p.ang=d['ang']; p.rot=d['rot']; p.dirn=d['dirn']; p.sgn=d['sgn']; p.sat_side=d.get('sat_side',{'Earth':1}); p.bulge=d.get('bulge',[0.0]*len(LEGS)); return p

ARCS = {g: arc_params(c['rx'], c['rx']*MOON_RHO, len(c['cycle'])) for g,c in CLUSTERS.items()}

def place(p):
    pos = {}
    centers = {}
    global LAST_CENTERS
    LAST_CENTERS = centers
    for s in STOPS:
        if s in CLUSTERS or s in ANCHORS:
            r = R[s]; centers[s] = to_screen(r, p.ang[s])
    for s in ANCHORS: pos[ANCHORS[s]] = centers[s]
    for g,c in CLUSTERS.items():
        rx = c['rx']; ry = rx*MOON_RHO
        for k,nid in enumerate(c['cycle']):
            phi = p.rot[g] + p.dirn[g]*ARCS[g][k]
            pos[nid] = centers[g] + np.array([rx*math.cos(phi), ry*math.sin(phi)])
    for gi,(a,chain,b) in enumerate(LEGS):
        A = pos[a]; B = pos[b]
        ra,ta = to_polar(A); rb,tb = to_polar(B)
        if p.sgn[gi] > 0: dth = (tb-ta) % (2*math.pi)
        else: dth = -((ta-tb) % (2*math.pi))
        k=len(chain)
        for i,nid in enumerate(chain):
            t=(i+1)/(k+1)
            pos[nid] = to_screen(ra+(rb-ra)*t+p.bulge[gi]*math.sin(math.pi*t), ta+dth*t)
    # satellites
    for anchor, ids, side in SATS:
        C = pos[anchor]
        for j,nid in enumerate(ids):
            tgt = pos[SAT_NEIGHBOUR[nid]]
            dx, dy = tgt[0]-C[0], (tgt[1]-C[1])/MOON_RHO
            al = math.atan2(dy,dx)
            s = p.sat_side.get(anchor,1)
            if len(ids)==2: al += s*(-0.9+ 0.9*j)  # fan around direction
            pos[nid] = C + SAT_D[anchor]*np.array([math.cos(al), MOON_RHO*math.sin(al)])
    # Mars: keep Phobos/Deimos apart
    return pos

def seg_cross_count(P, E):
    # P: (n,2) array of node coords by index; E: (m,2) int array
    a = P[E[:,0]]; b = P[E[:,1]]
    m = len(E)
    A=a[:,None,:]; B=b[:,None,:]; C=a[None,:,:]; D=b[None,:,:]
    def orient(p,q,r): return (q[...,0]-p[...,0])*(r[...,1]-p[...,1])-(q[...,1]-p[...,1])*(r[...,0]-p[...,0])
    o1=orient(A,B,C); o2=orient(A,B,D); o3=orient(C,D,A); o4=orient(C,D,B)
    inter = (o1*o2<0)&(o3*o4<0)
    share = (E[:,None,0]==E[None,:,0])|(E[:,None,0]==E[None,:,1])|(E[:,None,1]==E[None,:,0])|(E[:,None,1]==E[None,:,1])
    inter &= ~share
    return int(np.triu(inter,1).sum()), inter

class Ctx:
    def __init__(self, board):
        self.ids=[n['id'] for n in board['nodes']]; self.idx={n:i for i,n in enumerate(self.ids)}
        self.E=np.array([(self.idx[a],self.idx[b]) for a,b in edges_of(board)])
        self.deg=len(self.ids)

def arr(pos, ctx): return np.array([pos[i] for i in ctx.ids])

MIN_D=34.0
_gx,_gy=np.meshgrid(np.arange(-720,721,40),np.arange(-360,361,40))
_m=(_gx/720)**2+(_gy/360)**2<1
GRID=np.stack([_gx[_m],_gy[_m]],1).astype(float)
DEAD_R=85.0
DEAD_W=1500.0
LONG_W=0.003
def dead_fraction(P,E):
    a=P[E[:,0]]; b=P[E[:,1]]; ab=b-a; abl=(ab**2).sum(1)+1e-9
    pt=GRID[:,None,:]
    t=np.clip(((pt[...,0]-a[None,:,0])*ab[None,:,0]+(pt[...,1]-a[None,:,1])*ab[None,:,1])/abl[None,:],0,1)
    qx=a[None,:,0]+t*ab[None,:,0]; qy=a[None,:,1]+t*ab[None,:,1]
    d=np.hypot(pt[...,0]-qx,pt[...,1]-qy).min(1)
    return float((d>DEAD_R).mean())
def cost(p, ctx, detail=False):
    pos=place(p); P=arr(pos,ctx)
    cr,_=seg_cross_count(P,ctx.E)
    L=np.hypot(*(P[ctx.E[:,0]]-P[ctx.E[:,1]]).T)
    c = 1000*cr
    c += 0.02*L.sum()
    c += 0.02*np.clip(L-85,0,None).sum() + LONG_W*(np.clip(L-90,0,None)**2).sum()
    c += 0.3*(np.clip(MIN_D*0.8-L,0,None)**2).sum()
    # node-node overlap
    D=np.hypot(P[:,None,0]-P[None,:,0], P[:,None,1]-P[None,:,1]); np.fill_diagonal(D,1e9)
    c += 3.0*(np.clip(MIN_D-D,0,None)**2).sum()/2
    # edge passes close to a non-endpoint node
    a=P[ctx.E[:,0]]; b=P[ctx.E[:,1]]
    ab=b-a; abl=(ab**2).sum(1)+1e-9
    t=np.clip(((P[None,:,0]-a[:,None,0])*ab[:,None,0]+(P[None,:,1]-a[:,None,1])*ab[:,None,1])/abl[:,None],0,1)
    q=a[:,None,:]+t[...,None]*ab[:,None,:]
    d=np.hypot(P[None,:,0]-q[...,0],P[None,:,1]-q[...,1])
    for k in range(2): d[np.arange(len(ctx.E)),ctx.E[:,k]]=1e9
    c += 4.0*(np.clip(16-d,0,None)**2).sum()
    # keep inside frame: |x|<=800-ish, |y|<=430
    c += 0.5*(np.clip(np.abs(P[:,0])-775,0,None)**2).sum() + 0.5*(np.clip(np.abs(P[:,1])-410,0,None)**2).sum()
    # nothing inside the Sun
    c += 2.0*(np.clip(48-np.hypot(P[:,0],P[:,1]/RHO)*1.0,0,None)**2).sum()
    c += DEAD_W*dead_fraction(P,ctx.E)
    ratio=(P[:,0].max()-P[:,0].min()+88)/(P[:,1].max()-P[:,1].min()+88)
    c += 4000*max(0,ratio-1.82)**2 + 4000*max(0,1.7-ratio)**2
    if detail: return c, cr, P
    return c

def perturb(p, rng, scale):
    q=p.copy()
    k=rng.random()
    if k<0.55:
        s=rng.choice(STOPS); q.ang[s]=(q.ang[s]+rng.gauss(0,scale))%(2*math.pi)
    elif k<0.75:
        g=rng.choice(list(CLUSTERS)); q.rot[g]=(q.rot[g]+rng.gauss(0,scale))%(2*math.pi)
    elif k<0.83:
        g=rng.choice(list(CLUSTERS)); q.dirn[g]*=-1
    elif k<0.88:
        i=rng.randrange(len(LEGS)); q.bulge[i]=max(-110,min(110,q.bulge[i]+rng.gauss(0,30*scale+5)))
    elif k<0.93:
        i=rng.randrange(len(LEGS)); q.sgn[i]*=-1
    else:
        q.sat_side['Earth']*=-1
    return q

def optimize(ctx, iters, seed):
    rng=random.Random(seed)
    p=Params()
    for s in STOPS: p.ang[s]=rng.uniform(0,2*math.pi)
    for g in CLUSTERS: p.rot[g]=rng.uniform(0,2*math.pi); p.dirn[g]=rng.choice([1,-1])
    p.sgn=[rng.choice([1,-1]) for _ in LEGS]
    c=cost(p,ctx); best=(c,p)
    T0=300.0
    for it in range(iters):
        T=T0*(1-it/iters)**2+1e-3
        q=perturb(p,rng,0.5*(1-it/iters)+0.05)
        cq=cost(q,ctx)
        if cq<c or rng.random()<math.exp((c-cq)/T):
            p,c=q,cq
            if c<best[0]: best=(c,p)
    return best

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--board', default=os.path.join(HERE,'..','..','backend','data','board.json'))
    ap.add_argument('--optimize', type=int, default=0, help='iterations per restart (0 = reuse layout_params.json)')
    ap.add_argument('--restarts', type=int, default=8)
    ap.add_argument('--seed', type=int, default=1)
    a=ap.parse_args()
    board=load_board(a.board); ctx=Ctx(board)
    # sanity: every node covered exactly once
    pf=os.path.join(HERE,'layout_params.json')
    if a.optimize:
        best=None
        for r in range(a.restarts):
            c,p=optimize(ctx,a.optimize,a.seed*100+r)
            _,cr,_=cost(p,ctx,True)
            print(f'restart {r}: cost {c:.0f} crossings {cr}',flush=True)
            if best is None or c<best[0]: best=(c,p)
        json.dump(best[1].to_json(), open(pf,'w'), indent=1)
    p=Params.from_json(json.load(open(pf)))
    pos=place(p)
    c,cr,P=cost(p,ctx,True)
    assert set(pos)==set(ctx.ids), set(ctx.ids)^set(pos)
    out={'meta':{'source':'backend/data/board.json','crossings':cr,'orbit_squash':RHO,'orbit_rx':{k:round(v,1) for k,v in R.items()},'note':'Sun at (0,0); +x right, +y down. Only positions; topology unchanged.'},
         'clusters':{g:{'cx':round(float(LAST_CENTERS[g][0]),1),'cy':round(float(LAST_CENTERS[g][1]),1),'rx':CLUSTERS[g]['rx'],'ry':round(CLUSTERS[g]['rx']*MOON_RHO,1)} for g in CLUSTERS},
         'sat_rings':{a:{'cx':round(float(LAST_CENTERS[a][0]),1),'cy':round(float(LAST_CENTERS[a][1]),1),'rx':SAT_D[a],'ry':round(SAT_D[a]*MOON_RHO,1)} for a in SAT_D},
         'nodes':[{'id':i,'x':round(float(pos[i][0]),1),'y':round(float(pos[i][1]),1)} for i in ctx.ids]}
    json.dump(out, open(os.path.join(HERE,'positions.json'),'w'), indent=1)
    print('cost',round(c),'crossings',cr)
if __name__=='__main__': main()
