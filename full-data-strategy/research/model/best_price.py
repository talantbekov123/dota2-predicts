"""Same bet, best price: equivalent Pinnacle markets in best-of-3 series, applied to the two live strategies."""
import os,sys,warnings,numpy as np,pandas as pd,orjson; warnings.filterwarnings("ignore")
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__))); import quotes as q
B=os.path.join(os.path.dirname(os.path.abspath(__file__)),"..","..","data"); R=B+"/model/"
load=lambda p: orjson.loads(open(p,"rb").read())
clock={c["id"]:c for c in load(R+"clock.json")}; ds={r["id"]:r for r in load(B+"/strategy-dataset.json")}
mk={m["marketId"]:m for m in load(B+"/oddspapi/markets.json")}; h=load(B+"/oddspapi/historical-odds-cache.json")
P=pd.read_pickle(R+"pred.pkl").set_index(["id","min"]); W=str
def book(i):
    """list of (label, series for radiant, series for dire) that settle exactly like this map."""
    c,r=clock[i],ds[i]; x=h[c["fixtureId"]]["bookmakers"]["pinnacle+30"]["markets"]; p1=c["radiantIsP1"]; out=[]
    def add(lb,mid,first_is_rad):
        mv=x.get(str(mid))
        if not mv: return
        o=[mv["outcomes"].get(str(mid)),mv["outcomes"].get(str(mid+1))]
        if None in o: return
        s=[q.series(o[0]),q.series(o[1])]; out.append((lb,*(s if first_is_rad else s[::-1])))
    n=c["mapNo"]; add("map",{1:1647,2:1649,3:1651}[n],p1)
    wb=r["wonBefore"]
    if r["seriesType"]==1:
        if n==3 and len(wb)==2 and sum(wb)==1: add("series",161,p1)
        if n==2 and len(wb)==1:
            leader_rad=wb[0]==1; add("total2.5",163,not leader_rad)      # over 2.5 = trailing team wins this map
            lead_p1=leader_rad==p1
            for mid,m in mk.items():
                if m["marketName"]=="Maps Handicap" and m["handicap"]==(-1.5 if lead_p1 else 1.5): add("hcp",mid,p1)
    return out
def best(bk,rad,t,age=90):
    o=[(s[1] if rad else s[2],lb) for *s0,s,lb in []] if False else []
    for lb,A,D in bk:
        a=q.at(A if rad else D,t,age); b=q.at(D if rad else A,t,age)
        if a and b and 1<=1/a[1]+1/b[1]<1.25: o.append((a[1],lb,a[3]))
    return o
def f(pl,od):
    n=len(pl); return f"{n:4d} bets win {np.mean(np.array(pl)>0):.1%} odds {np.mean(od):.3f} ROI {np.mean(pl):+.1%} ±{1.96*np.sqrt((np.mean(od)-1)/n):.1%}" if n>4 else f"{n} bets"
if __name__=="__main__":
    # how do equivalent markets compare overall?
    rows=[]; BK={}
    for i,r in ds.items():
        if i not in clock or clock[i]["radiantIsP1"] is None or r["mapNo"]>3: continue
        bk=BK[i]=book(i); c=clock[i]
        if len(bk)<2: continue
        for k in range(5,min(50,len(c["pause"])-1),5):
            if k*60>=c["duration"]: break
            t=c["start"]+(k+c["pause"][k]+c["shift"])*60
            for rad in (True,False):
                o=best(bk,rad,t)
                if len(o)>1 and o[0][1]=="map":
                    for e in o[1:]: rows.append((i,k,rad,e[1],o[0][0],e[0],r["radiantWin"]==rad))
    E=pd.DataFrame(rows,columns="id k rad lb map alt won".split()); E["gain"]=E.alt/E["map"]-1; E["dp"]=(1/E.alt-1/E["map"])
    print(E.groupby("lb").agg(n=("id","size"),maps=("id","nunique"),better=("gain",lambda s:(s>0).mean()),gain=("gain","mean"),median=("gain","median"),corr=("alt",lambda s:np.corrcoef(1/s,1/E.loc[s.index,"map"])[0,1])).round(3))
    a=E.assign(best=E[["map","alt"]].max(axis=1)).groupby(["id","k","rad"]).best.max().unstack(); a["v"]=1/a[True]+1/a[False]; print("combined margin at best price",round(a.v.mean()-1,4),"arbs",(a.v<1).mean().round(4))
    ui=load(B+"/strategy-ui.json")
    for s in ui["strategies"]:
        z=[]
        for b in s["bets"]:
            i=b["matchId"]; c=clock[i]; rad=b["team"]==ds[i]["radiant"]; k=b["betMinute"]; t=c["start"]+(k+c["pause"][k]+c["shift"])*60
            u=dict(id=i,month=b["date"][:7],k=k,won=b["won"],o=b["odds"],mapNo=c["mapNo"],fitted=c["fitted"],tier=c["tier"])
            for nm,dl in (("best",0),("b30",30),("b90",90)):
                o=best(BK[i],rad,t+dl); u[nm]=max(o)[0] if o else np.nan; u[nm+"_src"]=max(o)[1] if o else None
                m=[e[0] for e in o if e[1]=="map"]; u[nm+"_map"]=m[0] if m else np.nan
            if (i,k) in P.index: p=P.loc[(i,k)].pw; u["pm"]=p if rad else 1-p
            z.append(u)
        Z=pd.DataFrame(z); Z["best"]=Z[["best","o"]].max(axis=1); pl=lambda o,m=None:(lambda d:f(np.where(d.won,d[o]-1,-1),d[o]))(Z[Z[o].notna()&(True if m is None else m)])
        print("\n##",s["id"]); print(" map price      ",pl("o")); print(" best price     ",pl("best"),"| better source used",(Z.best>Z.o+1e-9).sum())
        for d in ("b30","b90"): print(f" {d} map       ",pl(d+"_map")); print(f" {d} best      ",pl(d))
        fair=1/Z.o/1.065
        for nm,m in (("model agrees (p>fair)",Z.pm>fair),("model disagrees",Z.pm<=fair),("model EV>0",Z.pm*Z.o>1),("fitted clock",Z.fitted),("default clock",~Z.fitted),("before Sep",Z.month<"2026-09"),("Sep-Dec",Z.month>="2026-09"),("tier 1",Z.tier==1),("tier 2-3",Z.tier!=1)): print(f"   {nm:24}",pl("best",m))
        Z.to_pickle(f"/tmp/bp_{s['id']}.pkl")
