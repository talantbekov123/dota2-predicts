"""1) Does backing strong leaders pay, by price?  2) What does picking the best past rule each month really earn?"""
import os,warnings,itertools,numpy as np,pandas as pd; warnings.filterwarnings("ignore")
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","data","model")
L=pd.read_pickle(f"{R}/eval.pkl"); W=L[L.type=="win"].copy()
W["rad"]=W.radiantIsP1.astype(bool); s=np.where(W.rad,1,-1)
for c in "gold xp dg3 dg8 telo pelo hero hlate top1".split(): W["s_"+c]=W[c]*s
W["s_t"]=(W.tr-W.td)*s; W["s_k"]=(W.kr-W.kd)*s
def f(d):
    n=len(d); return f"{n:4d} bets win {d.won.mean():.1%} odds {d.o.mean():.3f} ROI {d.pl.mean():+.1%} ±{1.96*np.sqrt((d.o-1).mean()/n):.1%}" if n>9 else f"{n} bets"
# long form: one row per side
A=[]
for a,sg in (("a",1),("b",-1)):
    d=W[["id","min","month","start","fitted","tier","mapNo","fair"]].copy(); d["o"]=W[a]; d["o30"]=W[a+"30"]; d["o90"]=W[a+"90"]; d["fp"]=W.fair if sg==1 else 1-W.fair
    d["pm"]=W.pm if sg==1 else 1-W.pm; d["won"]=(W.y==1) if sg==1 else (W.y==0)
    for c in "gold xp dg3 dg8 telo pelo hero hlate top1 t k".split(): d[c]=W["s_"+c]*sg
    A.append(d)
A=pd.concat(A); A["pl"]=np.where(A.won,A.o-1,-1.); A["ev"]=A.pm*A.o-1
pre=A[A["min"]==-1].set_index(["id"]); A=A.sort_values(["start","id","min"])
def first(d): return d.groupby("id").head(1)
def stats(b,lab):
    b90=b[b.o90.notna()].copy(); b90["o"]=b90.o90; b90["pl"]=np.where(b90.won,b90.o-1,-1.)
    print(f"{lab:34}",f(b),"| 90s late",f(b90)[:-7].split("ROI")[-1],"| fitted clock",f(b[b.fitted]).split("ROI")[-1])
print("### A. first live moment a side's odds fall in a band (min 5+)")
for lo,hi in ((1.02,1.05),(1.05,1.1),(1.1,1.2),(1.2,1.35),(1.35,1.6),(1.6,2),(2,3),(3,6),(6,30)): stats(first(A[(A["min"]>=5)&(A.o>=lo)&(A.o<hi)]),f"live odds {lo}-{hi}")
print("### pre-map")
for lo,hi in ((1.02,1.1),(1.1,1.2),(1.2,1.35),(1.35,1.6),(1.6,2),(2,3),(3,20)): stats(first(A[(A["min"]==-1)&(A.o>=lo)&(A.o<hi)]),f"pre odds {lo}-{hi}")
# rules for monthly selection
V=A[(A["min"]>=5)]
rules={}
bands=((1.03,1.2),(1.1,1.4),(1.2,1.6),(1.4,2),(1.7,2.5),(2,4),(1.03,99)); wins=((8,15),(12,22),(18,30),(25,45))
cond={"any":lambda d:True,"gold>3k":lambda d:d.gold>3000,"gold>6k":lambda d:d.gold>6000,"gold>9k":lambda d:d.gold>9000,"gold<-2k":lambda d:d.gold<-2000,"xp>5k":lambda d:d.xp>5000,
 "momentum+":lambda d:d.dg3>2500,"momentum-":lambda d:d.dg3<-2500,"towers+3":lambda d:d.t>=3,"kills+7":lambda d:d.k>=7,"kills behind gold ahead":lambda d:(d.k<0)&(d.gold>1500),
 "late draft":lambda d:d.hlate>3,"stronger team":lambda d:d.pelo>60,"weaker team ahead":lambda d:(d.pelo<-60)&(d.gold>3000),"EV>5%":lambda d:d.ev>.05,"EV>15%":lambda d:d.ev>.15}
for (cn,c),(lo,hi),(a,b) in itertools.product(cond.items(),bands,wins):
    d=V[(V["min"]>=a)&(V["min"]<=b)&(V.o>=lo)&(V.o<hi)]; m=c(d); d=d if m is True else d[m]; rules[f"{cn} | odds {lo}-{hi} | min {a}-{b}"]=first(d)
print("\n### B. monthly selection from",len(rules),"live rules")
T=pd.DataFrame({k:{**{m:g.pl.sum() for m,g in d.groupby("month")}} for k,d in rules.items()}).fillna(0).sort_index(); N=pd.DataFrame({k:d.groupby("month").size() for k,d in rules.items()}).reindex(T.index).fillna(0); O=pd.DataFrame({k:(d.o-1).groupby(d.month).sum() for k,d in rules.items()}).reindex(T.index).fillna(0)
for top in (1,3,10):
    got=[]
    for i,mo in enumerate(T.index):
        if i<4: continue
        n=N.iloc[:i].sum(); z=(T.iloc[:i].sum()/np.sqrt(O.iloc[:i].sum()))[n>=50].sort_values(ascending=False)
        for k in z.index[:top]:
            g=rules[k]; got.append(g[g.month==mo]); 
            if top==1: print("  ",mo,"picked:",k,f"past ROI {T.iloc[:i][k].sum()/n[k]:+.1%} -> next month",f"{len(got[-1])} bets {got[-1].pl.mean():+.1%}" if len(got[-1]) else "no bets")
    g=pd.concat(got); print(f" top {top}: ",f(g if top==1 else g.drop_duplicates(["id"])))
tot=T.sum()/N.sum(); ok=N.sum()>=60
print(" rules with 60+ bets",ok.sum(),"profitable over the whole year",(tot[ok]>0).sum(),"mean ROI",f"{tot[ok].mean():+.1%}")
z=(T.sum()/np.sqrt(O.sum()))[ok].sort_values(ascending=False)
rng=np.random.default_rng(0); ids=W.id.unique(); last=A.sort_values("min").groupby("id").tail(2)
fp=W.sort_values("min").groupby("id").tail(1).set_index("id").fair; ra=W.groupby("id").first()
sideA=pd.Series(1,index=ids); mx=[]
pack=[(k,d.id.map(fp).values,(d.fair.values==d.fp.values),d.o.values,d.id.values) for k,d in rules.items() if ok[k]]; pos={i:j for j,i in enumerate(ids)}
pk=[(np.array([pos[i] for i in x[4]]),x[2],x[3]) for x in pack]; fv=fp.reindex(ids).values
for _ in range(300):
    y=rng.random(len(ids))<fv; mx.append(max(np.where(y[i]==sa,o-1,-1.).sum()/np.sqrt((o-1).sum()) for i,sa,o in pk))
print(" best z over the year",round(z.iloc[0],2),"luck median",round(np.median(mx),2),"luck 95%",round(np.quantile(mx,.95),2),"chance luck does as well",np.mean(np.array(mx)>=z.iloc[0]).round(3))
print(" best rules over the full year (hindsight):")
for k in z.index[:10]: stats(rules[k],k[:50])
