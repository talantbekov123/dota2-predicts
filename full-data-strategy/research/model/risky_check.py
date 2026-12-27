"""Checks for the higher-risk rule: lower-rated team leads by 4,000+, minutes 12-30, odds 1.40-3.00."""
import os,json,itertools,numpy as np,pandas as pd,warnings; warnings.filterwarnings("ignore")
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"bias_and_selection.py")).read().split('print("### A.')[0])
V=A[A["min"]>=5]
def rule(g=4000,e=60,a=12,b=30,lo=1.4,hi=3.,strong=False):
    d=V[(V["min"]>=a)&(V["min"]<=b)&(V.o>=lo)&(V.o<hi)&(V.gold>g)]; return first(d[d.pelo>e] if strong else d[d.pelo<-e])
def late(b,c="o90"): x=b[b[c].notna()].copy(); x["o"]=x[c]; x["pl"]=np.where(x.won,x.o-1,-1.); return x
if __name__=="__main__":
    B=rule(); print("main",f(B)); print("30s late",f(late(B,"o30"))); print("90s late",f(late(B)))
    for n,m in (("before Sep",B.month<"2026-09"),("Sep-Dec",B.month>="2026-09"),("tier1",B.tier==1),("tier2-3",B.tier!=1),("odds<1.6",B.o<1.6),("1.6-2",(B.o>=1.6)&(B.o<2)),("2+",B.o>=2),("fitted clock",B.fitted),("default clock",~B.fitted)): print("  ",n,f(B[m]))
    print("months",{m:f"{len(g)}:{g.pl.mean():+.0%}" for m,g in B.groupby("month")})
    print("placebo stronger ahead",f(rule(strong=True)));print("any team",f(first(V[(V["min"]>=12)&(V["min"]<=30)&(V.o>=1.4)&(V.o<3)&(V.gold>4000)])))
    print("rating gap:"," | ".join(f"{e}: {f(rule(e=e))}" for e in (0,30,60,100,150)))
    print("gold:"," | ".join(f"{g}: {f(rule(g=g))}" for g in (3000,3500,4500,5000)))
    grid=[rule(g=g,a=a,b=b,lo=lo,hi=hi) for (a,b),(lo,hi),g in itertools.product(((12,30),(18,30),(18,40),(25,45)),((1.4,2),(1.4,3),(1.6,3),(1.8,4)),(2000,3000,4000,5000,6000))]
    fp=W.sort_values("min").groupby("id").tail(1).set_index("id").fair; ids=fp.index; pos={i:j for j,i in enumerate(ids)}; rng=np.random.default_rng(1)
    pk=[(np.array([pos[i] for i in d.id]),d.fair.values==d.fp.values,d.o.values) for d in grid]; act=[d.pl.mean() for d in grid]; sim=[]
    for _ in range(4000):
        y=rng.random(len(ids))<fp.values; r=[np.where(y[i]==s,o-1,-1.).mean() for i,s,o in pk]; sim.append((np.mean(r),np.mean(np.array(r)>0),r[2+5]))
    sim=np.array(sim); print("grid mean ROI",round(np.mean(act),3),"luck grid mean",sim[:,0].mean().round(3),"P(luck>=)",(sim[:,0]>=np.mean(act)).mean(),"P(all positive)",(sim[:,1]>=1).mean(),"P(main>=)",(sim[:,2]>=B.pl.mean()).mean())
    p1=W.drop_duplicates("id").set_index("id").radiantIsP1.astype(bool)
    rows=[dict(id=int(r.id),minute=int(r.min),radiant=bool((r.fair==r.fp)==p1[r.id]),o=float(r.o),ratingGap=round(float(-r.pelo)),won=bool(r.won)) for r in B.rename(columns={"min":"min_"}).assign(min=lambda d:d.min_).itertuples()]
    json.dump(rows,open(f"{R}/weaker-ahead-risky-bets.json","w"))
    ui={s["id"]:{x["matchId"] for x in s["bets"]} for s in json.load(open(R+"/../strategy-ui.json"))["strategies"]}; print("overlap",{k:len(v&set(B.id)) for k,v in ui.items()})
