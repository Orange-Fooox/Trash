#!/usr/bin/env python3
"""Stage7 rectangle rasterizer; source map V2 OSM geometry, 1m/block.
Reuse the Stage6 source's verified masks/RLE without editing it. Entire rectangle
rasterized once before chunk slicing, preventing independently generated seam walls.
"""
import pathlib,json,base64,hashlib,math,sys,collections
import numpy as np
P=pathlib.Path(__file__).resolve().parent
MAP=P/"map-center-768x256-v2.json"
EXPECTED="dbedab022653cf81f59d65f800a182aeedd0040fb46699550bc59a7dfe810bcc"
S6=P.parent.parent/"stage6"/"integration"/"rasterize.py"
STAGE6_MAP=P.parent.parent/"stage6"/"map-data"/"map.json"
S6_MAP_SHA="62bb80b0824eea117f281febb64fd01b5b56325067c58e19030b802beef8e397"
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
assert sha(MAP)==EXPECTED and sha(STAGE6_MAP)==S6_MAP_SHA
# Stage6's exact source is a local verified implementation, not downloaded code.
env={"__name__":"stage6_raster_helpers"};exec(compile(S6.read_text(),str(S6),"exec"),env)
m=json.loads(MAP.read_text());W,D,H,G=768,256,128,4
assert (m["width"],m["depth"],m["metersPerBlock"])==(W,D,1)
assert m["provenance"]["sourceTileOriginMetres"]==[-547.,56.]
assert len(m["plazas"])==1 and m["plazas"][0]["osmWayId"]==47807305 and m["plazas"][0]["polygon"]
assert len(m["monuments"])==1 and m["monuments"][0]["withinMappedPlaza"]
for k,v in {"W":W,"D":D,"H":H,"GROUND":G}.items():env[k]=v
region=env["region_mask"];boundary=env["boundary"];road_mask=env["road_mask"];rle=env["rle"];valid_num=env["valid_num"]
MATERIALS=env["MATERIALS"]
a=np.zeros((H,D,W),dtype=np.uint16)
a[0]=4;a[1:3]=3;a[3]=2;a[G]=1
plaza=np.zeros((D,W),bool);park=np.zeros_like(plaza);water=np.zeros_like(plaza)
road=np.zeros_like(plaza);rmark=np.zeros_like(plaza);bridge=np.zeros_like(plaza);bmark=np.zeros_like(plaza);rail=np.zeros_like(plaza)
for item in m["plazas"]:plaza|=region(item)
for item in m["parks"]:park|=region(item)
for item in m["water"]:water|=region(item)
# Square's verified place=square polygon represents paving in block art. Green mapped polygons and water remain distinct.
a[G,plaza]=11;a[G,park]=1;a[G,water]=14
widths=collections.Counter();road_types=collections.Counter();tunnels=0
for item in m["roads"]:
    width=item.get("widthMeters")
    assert valid_num(width) and .5<=width<=40,"Unexpected width"
    widths[item.get("widthSource","not retained")]+=1;road_types[item["roadType"]]+=1
    if item.get("tunnel"):
        tunnels+=1;continue # no surveyed tunnel depth: no invented subterranean geometry
    bm,mk=road_mask(item["points"],width)
    if item.get("bridge"):bridge|=bm;bmark|=mk
    else:road|=bm;rmark|=mk
# Don't paint nonbridge ways over river surface without bridge source tag.
a[G,road&~water]=9;a[G,rmark&road&~water]=13
# Preserve actual two OSM tagged bridge centerlines and underlying water. Deck one block above flat ground is an artistic elevation approximation.
a[G+1,bridge]=9;a[G+1,bmark&bridge]=13
# Where bridge ends on land, keep road continuation at ground; no invented pillars.
a[G,bridge&~water]=9
# Real tram line centerlines retained; 1m wide visual rail stripe approximation; material dark steel.
for item in m.get("rail",[]):
    bm,_=road_mask(item["points"],1.0);rail|=bm
a[G,rail&~water&~bridge]=15;a[G+1,rail&bridge]=15
building_mask=np.zeros_like(plaza);overlap_cells=0;footprints=0;heights=collections.Counter();clipped=0;empty=0
building_rows=[]
# Full map build masks: actual polygon holes are honored, no per-tile seam walls.
for item in m["buildings"]:
    mask=region(item)
    if not mask.any():empty+=1;continue
    n=int(mask.sum());overlap_cells+=int((mask&building_mask).sum());building_mask|=mask;footprints+=n
    h=item["heightMeters"];assert valid_num(h) and h>0,"Missing height"
    hs=item["heightSource"];heights[hs]+=1
    hh=max(2,round(h));top=min(H-1,G+hh);clipped+=int(top<G+hh)
    wall=item.get("material",7)
    if wall not in (7,10,11,15):wall=7
    edge=boundary(mask);a[G,mask]=11
    for y in range(G+1,top+1):
        if y==top:a[y,mask]=12
        elif (y-G)%4==0:a[y,mask]=3
        else:
            a[y,edge]=wall
            if (y-G)%4==2:
                zz,xx=np.indices(mask.shape);windows=edge&((xx+zz)%4!=0);a[y,windows]=8
    building_rows.append({"id":item["id"],"sourceHeightMeters":h,"heightSource":hs,"voxelHeightBlocks":top-G,"footprintCells":n,"clippedByHeight":top<G+hh})
assert not np.any(a[G,water&~building_mask&~(road&~water)]!=14),"Mapped water lost beneath nonbridge roads"
# Choose plaza spawn from retained source marker, at least 10m from monument center,
# actual solid light-paving ground, clear feet/head, and no building or vehicle road.
y=G+1;sq=m["plazas"][0]["position"];mon=m["monuments"][0]["position"]
zz,xx=np.indices((D,W));dsq=(xx+.5-sq[0])**2+(zz+.5-sq[1])**2
safe=(a[y]==0)&(a[y+1]==0)&(a[G]==11)&plaza&~road&~bridge&~building_mask&(((xx+.5-mon[0])**2+(zz+.5-mon[1])**2)>=100)
assert safe.any(),"No safe plaza spawn"
score=np.where(safe,dsq,np.inf);sz,sx=np.unravel_index(int(score.argmin()),score.shape)
ORIGIN_CHUNK_X=-32;ORIGIN_CHUNK_Z=0;GX=ORIGIN_CHUNK_X*16;GZ=ORIGIN_CHUNK_Z*16
spawn=[int(sx+GX),y,int(sz+GZ)]
assert a[G,sz,sx]==11 and a[y,sz,sx]==0 and a[y+1,sz,sx]==0
NX,NZ,NY=W//16,D//16,H//16;assert (NX,NZ,NY)==(48,16,8)
sections=[];rle_bytes=0
for sy in range(NY):
    for z in range(NZ):
        for x in range(NX):
            vs=a[sy*16:(sy+1)*16,z*16:(z+1)*16,x*16:(x+1)*16]
            if np.any(vs):
                b=rle(vs);sections.append({"id":x+NX*z+NX*NZ*sy,"rle":b});rle_bytes+=len(base64.b64decode(b))
# Reconstruct every section strictly and compare full cells and boundary slices.
b=np.zeros_like(a);seen=set();runs_total=0
for s in sections:
    sid=s["id"];assert 0<=sid<NX*NZ*NY and sid not in seen;seen.add(sid)
    sy=sid//(NX*NZ);r=sid%(NX*NZ);z=r//NX;x=r%NX
    raw=base64.b64decode(s["rle"],validate=True);assert len(raw)%4==0
    pairs=np.frombuffer(raw,dtype="<u2").reshape(-1,2);runs_total+=len(pairs)
    vals,counts=pairs[:,0],pairs[:,1];assert np.all(counts>0) and int(counts.sum())==4096 and np.all(vals<=15)
    flat=np.repeat(vals,counts.astype(np.int32));cs=flat.reshape(16,16,16)
    b[sy*16:(sy+1)*16,z*16:(z+1)*16,x*16:(x+1)*16]=cs
assert np.array_equal(a,b),"RLE reconstructed world differs"
seams=[]
for x in [256,512]:
    assert np.array_equal(a[:,:,x-1:x+1],b[:,:,x-1:x+1])
    seams.append({"localXBoundary":x,"globalXBoundary":x+GX,"exactReconstruction":True,"sharedRoadPairs":int((road[:,x-1]&road[:,x]).sum()),"sharedWaterPairs":int((water[:,x-1]&water[:,x]).sum()),"sharedBuildingPairs":int((building_mask[:,x-1]&building_mask[:,x]).sum()),"sharedPlazaPairs":int((plaza[:,x-1]&plaza[:,x]).sum()),"note":"geometry rasterized once full world, no independent tile face/wall generation"})
counts=np.bincount(a.reshape(-1),minlength=16);nonair=int(counts[1:].sum())
world_sha=hashlib.sha256(a.astype("<u2",copy=False).tobytes()).hexdigest()
global_landmarks=[]
for r in m["landmarks"]:
    global_landmarks.append({**r,"positionGlobal":[round(r["position"][0]+GX,2),round(r["position"][1]+GZ,2)]})
monuments=[{**r,"positionGlobal":[round(r["position"][0]+GX,2),round(r["position"][1]+GZ,2)],"groundVoxelY":G,"overlayStatus":"not in base terrain; separate original voxel artistic overlay expected"} for r in m["monuments"]]
out={"width":W,"height":H,"depth":D,"metersPerBlock":1,"originChunkX":ORIGIN_CHUNK_X,"originChunkZ":ORIGIN_CHUNK_Z,"globalVoxelBounds":{"xMin":GX,"xMax":GX+W-1,"zMin":GZ,"zMax":GZ+D-1,"yMin":0,"yMax":H-1},"sectionGrid":[NX,NZ,NY],"origin":m["origin"],"source":m["source"]+"; primary OSM square way 47807305 version 23","attribution":m["attribution"],"license":"ODbL-1.0","licenseUrl":"https://www.openstreetmap.org/copyright","bbox":m["bbox"],"sourceMapSha256":EXPECTED,"groundModel":"flat ground y=4, not surveyed elevation; OSM tagged bridge deck y=5 is illustrative +1m offset; tram stripes 1m illustrative","buildings":len(building_rows),"estimatedHeights":heights.get("estimate",0),"levelDerivedHeights":heights.get("levels",0),"taggedHeights":heights.get("tag",0),"clippedHeights":clipped,"coveredRoads":len(m["roads"]),"tunnelSegmentsOmitted":tunnels,"roadWidthSourceUnknown":len(m["roads"]),"footprintCells":footprints,"nonAirCells":nonair,"spawn":spawn,"spawnProof":{"local":[int(sx),y,int(sz)],"groundMaterial":int(a[G,sz,sx]),"clearFeet":int(a[y,sz,sx]),"clearHead":int(a[y+1,sz,sx]),"onVerifiedPlaza":True,"awayFromMonumentMeters":round(math.hypot(sx+.5-mon[0],sz+.5-mon[1]),2)},"landmarks":global_landmarks,"monuments":monuments,"plazas":[{"osmWayId":47807305,"geometrySource":m["plazas"][0]["geometrySource"],"areaSquareMetres":m["plazas"][0]["areaSquareMetres"],"rasterCells":int(plaza.sum()),"clipped":True}],"sections":sections,"encoding":"u16 little-endian value,count pairs; 4096 cells/section flattened y,z,x; id=sx+48*sz+768*sy; originChunkX=-32","materialPalette":MATERIALS,"rawWorldSha256":world_sha,"limitations":m["limitations"]}
outpath=P/"chunks.json";assert not outpath.exists(),"Preserve existing chunks";outpath.write_text(json.dumps(out,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
proof={k:v for k,v in out.items() if k!="sections"};proof.update({"chunksSha256":sha(outpath),"chunksBytes":outpath.stat().st_size,"sourceStage6RasterSHA":sha(S6),"sourceStage6MapSHA":sha(STAGE6_MAP),"sectionCount":len(sections),"totalRleRuns":runs_total,"rleBytes":rle_bytes,"fullReconstructionEqual":True,"materialCellCounts":{str(i):int(n) for i,n in enumerate(counts)},"seams":seams,"buildingOverlapCells":overlap_cells,"emptyRasterBuildingFootprints":empty,"uniqueBuildingCells":int(building_mask.sum()),"roadSurfaceCells":int((road&~water).sum()),"bridgeDeckCells":int(bridge.sum()),"bridgeDeckAboveWaterCells":int((bridge&water).sum()),"waterCells":int(water.sum()),"railStripeCells":int(rail.sum()),"plazaCells":int(plaza.sum()),"buildingRows":building_rows})
proofpath=P/"chunks-proof.json";proofpath.write_text(json.dumps(proof,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
print(json.dumps({k:v for k,v in proof.items() if k not in ["buildingRows","limitations","landmarks","monuments","materialPalette"]},ensure_ascii=False))

