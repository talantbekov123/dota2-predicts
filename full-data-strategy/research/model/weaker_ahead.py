"""Stress test: the team with lower-rated players is ahead in gold."""
import os,io,contextlib,itertools,numpy as np,pandas as pd,warnings; warnings.filterwarnings("ignore")
src=open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"bias_and_selection.py")).read().split('print("### A.')[0]
exec(src); V=A[(A["min"]>=5)]
def rule(elo,gold,a,b,lo,hi,sign=-1): 
    d=V[(V["min"]>=a)&(V["min"]<=b)&(V.o>=lo)&(V.o<hi)&(V.gold>gold)]; return first(d[d.pelo<-elo] if sign<0 else d[d.pelo>elo])
print("### 1. neighbours of the rule (odds 1.03+): min 12-22")
for g in (2000,3000,4000,6000): print(f" gold>{g}: "+" | ".join(f"elo gap {e}: {f(rule(e,g,12,22,1.03,99)).split('bets')[0].strip()}b {f(rule(e,g,12,22,1.03,99)).split('ROI')[1]}" for e in (0,30,60,100)))
print("### same, odds 1.03-1.4")
for g in (2000,3000,4000,6000): print(f" gold>{g}: "+" | ".join(f"elo gap {e}: {f(rule(e,g,12,22,1.03,1.4)).split('bets')[0].strip()}b {f(rule(e,g,12,22,1.03,1.4)).split('ROI')[1]}" for e in (0,30,60,100)))
print("### 2. placebo: STRONGER team ahead (should not be better)")
for lo,hi in ((1.03,1.2),(1.03,1.4),(1.03,99)): print(f" odds {lo}-{hi}: weaker {f(rule(60,3000,12,22,lo,hi))} || stronger {f(rule(60,3000,12,22,lo,hi,1))}")
print("### 3. time and tier, main version: elo gap 60, gold 3000+, min 12-22")
for nm,(lo,hi) in {"odds 1.03-1.2":(1.03,1.2),"odds 1.05-1.4":(1.05,1.4),"any odds":(1.03,99)}.items():
    b=rule(60,3000,12,22,lo,hi); print("",nm,f(b))
    print("    before Sep",f(b[b.month<"2026-09"]),"\n    Sep-Dec   ",f(b[b.month>="2026-09"]),"\n    tier 1    ",f(b[b.tier==1]),"\n    tier 2-3  ",f(b[b.tier!=1]))
    c=b[b.o90.notna()].copy(); c["o"]=c.o90; c["pl"]=np.where(c.won,c.o-1,-1.); print("    90s late  ",f(c))
    print("    monthly",{m:f"{len(g)}:{g.pl.mean():+.0%}" for m,g in b.groupby("month")})
print("### 4. one shared test: does 'weaker team ahead' add to the price? (one row per map, min 15 and 20)")
from sklearn.linear_model import LogisticRegression
lg=lambda p:np.log(p/(1-p))
for mi in (10,15,20,25,30):
    d=V[(V["min"]==mi)&(V.gold>0)]; X=np.c_[lg(d.fp.clip(.01,.99)),(d.gold/5000),(-d.pelo/100)]; y=d.won.astype(int)
    m=LogisticRegression(C=1e6).fit(X,y); p=m.predict_proba(X)[:,1]; X1=np.c_[np.ones(len(X)),X]; se=np.sqrt(np.diag(np.linalg.inv((X1*(p*(1-p))[:,None]).T@X1)))
    print(f" min {mi}: maps {len(d)} | weaker-leader effect {m.coef_[0][2]:+.2f} (z {m.coef_[0][2]/se[3]:+.1f}) | gold beyond price {m.coef_[0][1]:+.2f} (z {m.coef_[0][1]/se[2]:+.1f})")
for nm,args in {"new_1.03-1.2":(60,3000,12,22,1.03,1.2),"new_any":(60,3000,12,22,1.03,99)}.items(): rule(*args)[["id","min","o","won","o90","month"]].to_pickle(f"/tmp/{nm}.pkl")
old=pd.concat([pd.read_pickle(f"/tmp/bp_{s}.pkl").assign(s=s) for s in ("gold-lead","underdog-lead")]); n=rule(60,3000,12,22,1.03,1.2); print("### 5. overlap with current strategies:",{s:len(set(n.id)&set(g.id)) for s,g in old.groupby("s")},"of",len(n))
