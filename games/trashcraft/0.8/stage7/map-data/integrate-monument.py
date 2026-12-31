#!/usr/bin/env python3
"""Apply the original artistic Lenin monument overlay to verified Stage7 terrain.
No active project mutations; exact preflight and RLE roundtrip. Keep base chunks.
"""
import pathlib,json,hashlib,base64,collections,math
import numpy as np
P=pathlib.Path(__file__).resolve().parent
BASE=P/"chunks.json"; ART=P.parent/"landmarks"/"lenin-monument-v2.json"
BS="96fda9f03414971a8f0b72d0f0d24060ee8379e9f90b4bf3de893d68dd880c0e"
AS="a975d55c73e6de2f8435924943f3a9955def0e825643883b5877495ff4e46e87"
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(BASE)==BS and sha(ART)==AS
base=json.loads(BASE.read_text());art=json.loads(ART.read_text())
W,D,H=base["width"],base["depth"],base["height"]
NX,NZ,NY=W//16,D//16,H//16; GX=base["originChunkX"]*16;GZ=base["originChunkZ"]*16
assert (W,D,H,GX,GZ)==(768,256,128,-512,0)
def decode(secs):
    a=np.zeros((H,D,W),dtype=np.uint16);seen=set()
    for s in secs:
        sid=s["id"];assert 0<=sid<NX*NZ*NY and sid not in seen;seen.add(sid)
        sy=sid//(NX*NZ);rem=sid%(NX*NZ);sz=rem//NX;sx=rem%NX
        vals=np.frombuffer(base64.b64decode(s["rle"],validate=True),dtype="<u2").reshape(-1,2)
        assert np.all(vals[:,1]>0) and int(vals[:,1].sum())==4096 and np.all(vals[:,0]<=15)
        sec=np.repeat(vals[:,0],vals[:,1].astype(np.int32)).reshape((16,16,16))
        a[sy*16:(sy+1)*16,sz*16:(sz+1)*16,sx*16:(sx+1)*16]=sec
    return a
def sha_world(a):return hashlib.sha256(a.astype("<u2",copy=False).tobytes()).hexdigest()
def rle(a):
    a=a.astype('<u2',copy=False).reshape(-1);assert len(a)==4096
    starts=np.flatnonzero(np.r_[True,a[1:]!=a[:-1]]);counts=np.diff(np.r_[starts,len(a)])
    out=np.empty((len(starts),2),dtype='<u2');out[:,0]=a[starts];out[:,1]=counts
    return base64.b64encode(out.tobytes()).decode("ascii")
a=decode(base["sections"]);assert sha_world(a)==base["rawWorldSha256"] and int(np.count_nonzero(a))==base["nonAirCells"]
assert art["metersPerBlock"]==1 and art["axes"]=={"x":"east","y":"up","z":"south"} 
anchor=art["anchor"];assert (anchor["x"],anchor["y"],anchor["z"],anchor["tileWidth"],anchor["tileDepth"])==(140,5,199,768,256)
assert [anchor["x"]+GX,anchor["y"],anchor["z"]+GZ]==[-372,5,199]
mon=base["monuments"][0];assert mon["withinMappedPlaza"]
assert math.dist([anchor["x"]+GX,anchor["z"]+GZ],mon["positionGlobal"])<.75
def preflight(which):
    cells=art[which]["cells"];staged={};collision=[];supports={};same=0
    for dx,dy,dz,mat in cells:
        x,y,z=anchor["x"]+dx,anchor["y"]+dy,anchor["z"]+dz
        assert 0<=x<W and 0<=y<H and 0<=z<D and mat in (3,11,15)
        assert (x,y,z) not in staged;staged[x,y,z]=mat
        old=int(a[y,z,x])
        if old==mat:same+=1
        elif old!=0:collision.append({"global":[x+GX,y,z+GZ],"old":old,"new":mat})
        if dy==0:supports[x,z]=int(a[y-1,z,x])
    # Every first-layer block rests on actual plaza paving; no water/road/air foundation.
    wrong=[{"global":[x+GX,anchor["y"]-1,z+GZ],"mat":v} for (x,z),v in supports.items() if v!=11]
    # Artistic model connectivity is checked against exact overlay graph; not only visual claim.
    seen=set();stack=[next(iter(staged))]
    while stack:
        p=stack.pop()
        if p in seen:continue
        seen.add(p);x,y,z=p
        stack.extend(q for q in [(x-1,y,z),(x+1,y,z),(x,y-1,z),(x,y+1,z),(x,y,z-1),(x,y,z+1)] if q in staged and q not in seen)
    return staged,{"variant":which,"sourceCells":len(staged),"collisionCells":collision,"alreadySame":same,"supportCells":len(supports),"supportMaterialCounts":dict(collections.Counter(supports.values())),"wrongSupport":wrong,"connected":len(seen)==len(staged)}
stage,pf=preflight("full")
if pf["collisionCells"] or pf["wrongSupport"] or not pf["connected"]:
    print("Full nonaccepted preflight",json.dumps(pf));stage,pf=preflight("compact")
assert not pf["collisionCells"] and not pf["wrongSupport"] and pf["connected"],pf
assert len(stage)==pf["sourceCells"];b=a.copy();changed=set();changed_sections=set()
for (x,y,z),mat in stage.items():
    if int(b[y,z,x])!=mat:
        changed.add((x,y,z));changed_sections.add(x//16+NX*(z//16)+NX*NZ*(y//16));b[y,z,x]=mat
assert len(changed)==len(stage)-pf["alreadySame"]
assert np.count_nonzero(a!=b)==len(changed)
assert int(np.count_nonzero(b))==int(np.count_nonzero(a))+len(changed)
# Preserve all unchanged section encodings exactly; only rewrite affected sections.
secdict={s["id"]:s["rle"] for s in base["sections"]}
oldcopy=dict(secdict)
for sid in changed_sections:
    sy=sid//(NX*NZ);rem=sid%(NX*NZ);sz=rem//NX;sx=rem%NX
    g=b[sy*16:(sy+1)*16,sz*16:(sz+1)*16,sx*16:(sx+1)*16]
    secdict[sid]=rle(g)
assert all(secdict[k]==v for k,v in oldcopy.items() if k not in changed_sections)
sections=[{"id":sid,"rle":s} for sid,s in sorted(secdict.items())]
again=decode(sections);assert np.array_equal(b,again)
bounds={axis:[min(p[i]+(GX if i==0 else GZ if i==2 else 0) for p in stage),max(p[i]+(GX if i==0 else GZ if i==2 else 0) for p in stage)] for i,axis in enumerate("xyz")}
assert bounds["y"]==[5,20]
assert bounds["x"][0]<=-372<=bounds["x"][1] and bounds["z"][0]<=199<=bounds["z"][1]
spawn=base["spawn"];sx=spawn[0]-GX;sy=spawn[1];sz=spawn[2]-GZ
assert b[sy,sz,sx]==0 and b[sy+1,sz,sx]==0 and b[sy-1,sz,sx]==11
# Final metadata: geometry approximation only, not surveyed monument footprint.
final=dict(base);final["sections"]=sections;final["nonAirCells"]=int(np.count_nonzero(b));final["rawWorldSha256"]=sha_world(b)
final["baseChunksSha256"]=BS;final["monuments"]=[{**mon,"overlayStatus":"original illustrative voxel pose integrated, mapped marker on verified plaza, footprint artistic estimate", "overlaySourceSha256":AS,"overlayVariant":pf["variant"],"anchorGlobal":[-372,5,199],"overlayBoundsGlobal":bounds,"overlayCells":len(stage),"heightBlocks":16,"footprintDimensionsApproximate":True,"orientationApproximate":art["facing"],"artSource":art["limitations"]}]
final["monumentPreflight"]=pf
out=P/"chunks-with-monument.json";assert not out.exists();out.write_text(json.dumps(final,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
# Reread serialized output and reconstruct independently.
r=json.loads(out.read_text());c=decode(r["sections"]);assert np.array_equal(c,b) and sha_world(c)==final["rawWorldSha256"]
proof={"pass":True,"baseChunksSha256":BS,"overlaySourceSha256":AS,"finalChunksSha256":sha(out),"bytes":out.stat().st_size,"rawWorldSha256":final["rawWorldSha256"],"baseNonAir":base["nonAirCells"],"finalNonAir":final["nonAirCells"],"nonAirDelta":final["nonAirCells"]-base["nonAirCells"],"exactBaseToFinalDifferenceCells":len(changed),"totalOverlayCells":len(stage),"actualMaterialCounts":dict(collections.Counter(stage.values())),"anchorGlobal":[-372,5,199],"overlayBoundsGlobal":bounds,"sectionsBefore":len(base["sections"]),"sectionsAfter":len(sections),"changedSectionIds":sorted(changed_sections),"unchangedSectionEncodingsEqual":True,"fullRleDecodeEqual":True,"preflight":pf,"spawnStillClear":True,"spawn":spawn,"artQualityNote":"Original simplified voxel statue at 1m, 6 block figure + 10 block pedestal; footprint/orientation approximations, no survey."}
pp=P/"chunks-with-monument-proof.json";pp.write_text(json.dumps(proof,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(json.dumps(proof,ensure_ascii=False))

