"""Higher-risk search: only odds of 1.4 and up. Monthly selection, luck benchmark, neighbours and late prices."""
import os,itertools,numpy as np,pandas as pd,warnings; warnings.filterwarnings("ignore")
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"bias_and_selection.py")).read().split('print("### A.')[0])
V=A[A["min"]>=5]
bands=((1.4,2),(1.5,2.5),(1.7,2.5),(2,3),(2,4),(2.5,5),(3,8)); wins=((8,15),(12,22),(18,30),(25,45))
cond={"any":lambda d:d.o>0,"gold ahead 1.5k":lambda d:d.gold>1500,"gold ahead 3k":lambda d:d.gold>3000,"gold ahead 4k":lambda d:d.gold>4000,"gold ahead 6k":lambda d:d.gold>6000,
 "behind 2-6k":lambda d:(d.gold<-2000)&(d.gold>-6000),"behind 6k+":lambda d:d.gold<-6000,"behind, stronger team":lambda d:(d.gold<-2000)&(d.pelo>60),"behind, late draft":lambda d:(d.gold<-2000)&(d.hlate>3),
 "behind, momentum":lambda d:(d.gold<-1500)&(d.dg3>2000),"momentum 2.5k":lambda d:d.dg3>2500,"kills behind gold ahead":lambda d:(d.k<0)&(d.gold>1500),"towers+2":lambda d:d.t>=2,
 "weaker ahead 1.5k":lambda d:(d.pelo<-60)&(d.gold>1500),"weaker ahead 3k":lambda d:(d.pelo<-60)&(d.gold>3000),"xp ahead 4k":lambda d:d.xp>4000,"gold and xp ahead 3k":lambda d:(d.gold>3000)&(d.xp>3000),"model EV>10%":lambda d:d.ev>.1,"model EV>25%":lambda d:d.ev>.25}
rules={}
for (cn,c),(lo,hi),(a,b) in itertools.product(cond.items(),bands,wins):
    d=V[(V["min"]>=a)&(V["min"]<=b)&(V.o>=lo)&(V.o<hi)]; rules[f"{cn} | odds {lo}-{hi} | min {a}-{b}"]=first(d[c(d)])
T=pd.DataFrame({k:d.groupby("month").pl.sum() for k,d in rules.items()}).fillna(0).sort_index(); N=pd.DataFrame({k:d.groupby("month").size() for k,d in rules.items()}).reindex(T.index).fillna(0); O=pd.DataFrame({k:(d.o-1).groupby(d.month).sum() for k,d in rules.items()}).reindex(T.index).fillna(0)
ok=N.sum()>=60; tot=T.sum()/N.sum(); z=(T.sum()/np.sqrt(O.sum()))[ok].sort_values(ascending=False)
print("rules",len(rules),"with 60+ bets",ok.sum(),"profitable",(tot[ok]>0).sum(),"mean ROI",f"{tot[ok].mean():+.1%}")
for lo,hi in bands: s=[k for k in ok.index[ok] if f"odds {lo}-{hi} " in k]; print(f"  band {lo}-{hi}: {len(s)} rules, mean ROI {tot[s].mean():+.1%}, profitable {(tot[s]>0).sum()}")
for top in (1,3):
    got=[]
    for i,mo in enumerate(T.index):
        if i<4: continue
        n=N.iloc[:i].sum(); q=(T.iloc[:i].sum()/np.sqrt(O.iloc[:i].sum()))[n>=40].sort_values(ascending=False)
        for k in q.index[:top]:
            g=rules[k]; got.append(g[g.month==mo])
            if top==1: print("  ",mo,k,f"past {T.iloc[:i][k].sum()/n[k]:+.0%} -> next {len(got[-1])} bets",f"{got[-1].pl.mean():+.0%}" if len(got[-1]) else "")
    print(f" monthly pick, top {top}:",f(pd.concat(got).drop_duplicates("id")))
fp=W.sort_values("min").groupby("id").tail(1).set_index("id").fair; ids=fp.index; pos={i:j for j,i in enumerate(ids)}; rng=np.random.default_rng(0)
pk=[(np.array([pos[i] for i in d.id]),d.fair.values==d.fp.values,d.o.values) for k,d in rules.items() if ok[k]]
mx=[max(np.where(y[i]==s,o-1,-1.).sum()/np.sqrt((o-1).sum()) for i,s,o in pk) for y in (rng.random(len(ids))<fp.values for _ in range(300))]
print("best z",round(z.iloc[0],2),"luck median",round(np.median(mx),2),"chance luck matches",np.mean(np.array(mx)>=z.iloc[0]).round(3))
for k in z.index[:14]:
    b=rules[k]; print(k); c=b[b.o90.notna()].copy(); c["o"]=c.o90; c["pl"]=np.where(c.won,c.o-1,-1.)
    print("    all",f(b),"| before Sep",f(b[b.month<"2026-09"]).split("ROI")[-1],"| Sep-Dec",f(b[b.month>="2026-09"]).split("ROI")[-1],"| 90s late",f(c),"| months +",sum(g.pl.sum()>0 for _,g in b.groupby("month")),"/",b.month.nunique())
print("\nneighbours: leader by gold, odds band, minutes")
for (a,b),(lo,hi) in itertools.product(((12,30),(18,30),(18,40),(25,45)),((1.4,2),(1.4,3),(1.6,3),(1.8,4))):
    print(f" min {a}-{b} odds {lo}-{hi}: "+" | ".join(f"{g/1000:.0f}k {len(x)}b {x.pl.mean():+.0%}" for g in (2000,3000,4000,5000,6000,8000) for x in [first(V[(V["min"]>=a)&(V["min"]<=b)&(V.o>=lo)&(V.o<hi)&(V.gold>g)])] if len(x)))
print("weaker-rated only:")
for (a,b),(lo,hi) in itertools.product(((12,30),(18,30),(18,40),(25,45)),((1.4,2),(1.4,3),(1.6,3),(1.8,4))):
    print(f" min {a}-{b} odds {lo}-{hi}: "+" | ".join(f"{g/1000:.0f}k {len(x)}b {x.pl.mean():+.0%}" for g in (2000,3000,4000,5000,6000) for x in [first(V[(V["min"]>=a)&(V["min"]<=b)&(V.o>=lo)&(V.o<hi)&(V.gold>g)&(V.pelo<-60)])] if len(x)))
