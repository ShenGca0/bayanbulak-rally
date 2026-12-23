// Subaru Impreza WRC97 (two-door, 1997) — modelled from ref/impreza_1,2,4,5.
// Design frame: x left, h height above road, z forward with 0 at mid wheelbase. Axles ±1.26, nose +2.15, tail −2.16.
// The tobacco lettering of the period livery is replaced by "217" (the G217 road this stage runs on).
import * as THREE from 'three';
import * as K from './kitb.js';
import{skinAtlas,skinDecals}from'./popskin.js';
const {curve,smooth,lerp,clamp,PI,lin}=K;

const BLUE='#071f7e',DEEP='#05134d',NEON='#d9f21a',WHITE='#f3f4f2',INK='#0a0b10',GOLD=[.44,.30,.095];
const HW=.325,AXLE=1.26,FLARE=.074,RI=.356,DROP=0;

const wz=curve([[-2.1,.735],[-1.9,.775],[-1.5,.802],[-.6,.815],[.4,.815],[1.2,.806],[1.7,.785],[2.05,.735]]);
const wh=curve([[.17,-.05],[.26,-.016],[.38,-.003],[.52,0],[.64,-.002],[.72,-.007],[.8,-.02],[.88,-.043],[.95,-.074]]);
const W=(z,h)=>wz(z)+wh(h);
const hT=curve([[-2.15,.925],[-1.9,.942],[-1.5,.948],[-1.0,.934],[-.2,.916],[.5,.904],[.9,.886],[1.3,.848],[1.7,.79],[1.95,.742],[2.1,.71]]);
const sill=()=>.205;
const hb=z=>hT(z)+.02;
const hr=curve([[-1.02,1.262],[-.85,1.291],[-.5,1.316],[-.1,1.316],[.14,1.292],[.3,1.262]]);
const roofC=curve([[-1.0,1.318],[-.7,1.366],[-.3,1.386],[0,1.38],[.2,1.352],[.36,1.316]]);
const ws={zc0:.97,hc0:.956,ze0:.77,zc1:.235,hc1:1.345,ze1:.135,bz:.022,bh:.012};
const rw={zc0:-1.565,hc0:1.0,ze0:-1.48,zc1:-.93,hc1:1.33,ze1:-.89,bz:-.014,bh:.012};
const noseZ=curve([[.4,2.02],[.55,2.055],[.6,2.058],[.7,2.03],[.745,1.995]]);
const tailZ=curve([[.4,-2.05],[.62,-2.1],[.78,-2.1],[.9,-2.075],[.965,-2.045]]);
const NXF=.56,NLC=.36,NZC=1.72,TXF=.6,TLC=.3,TZC=-1.82;
const noseTop=a=>a<.3?.742:lerp(.742,hT(NZC),smooth(.3,NXF+NLC,a)**1.35);
const tailTop=a=>a<TXF?.962:lerp(.962,hT(TZC),smooth(TXF,TXF+TLC,a));
const bumpZF=curve([[.18,1.985],[.225,2.085],[.32,2.13],[.46,2.145],[.53,2.14],[.565,2.105]]);
const bumpZR=curve([[.25,-2.06],[.32,-2.15],[.48,-2.175],[.58,-2.165],[.62,-2.12]]);
const WINDOWS=[
 {pts:[[.565,hb(.565)+.018],[-.4,hb(-.4)+.018],[-.4,1.268],[.12,1.25]],r:.05,seal:.022},
 {pts:[[-.47,hb(-.47)+.018],[-1.13,hb(-1.13)+.03],[-.86,1.232],[-.47,1.266]],r:.055,seal:.022}];
const yc=curve([[.7,.985],[.86,.975],[1.0,.96],[1.3,.918],[1.6,.862],[1.85,.8],[2.0,.755],[2.12,.72]]);
const bonnetY=(x,z)=>{const e=hT(Math.min(z,1.95))+.016,c=yc(z),u=Math.min(1.06,Math.abs(x)/.79);
 const swage=.012*smooth(.5,.42,Math.abs(x))*smooth(.95,1.2,z)*smooth(1.98,1.7,z);return c-Math.max(0,c-e)*u**2.6+swage};
const deckY=curve([[-2.2,.955],[-2.08,.972],[-1.8,.992],[-1.5,1.0]]);
const FRONT_FLARE=[[1.76,.205],[1.775,.44],[1.72,.62],[1.55,.735],[1.35,.768],[1.12,.765],[.92,.705],[.8,.58],[.74,.4],[.725,.205]];
const REAR_FLARE=[[-.715,.205],[-.73,.4],[-.79,.6],[-.93,.745],[-1.14,.8],[-1.42,.8],[-1.63,.735],[-1.76,.6],[-1.81,.42],[-1.81,.205]];

export function build(ctx,spec){
 const q=ctx.quality,B=new K.Bins(),A=new K.Atlas(q==='low'?.5:q==='medium'?.75:1);
 const lampPoly=K.roundPoly([[.372,.600],[.7,.61],[.7,.724],[.386,.717]],.018),markPoly=K.roundPoly([[.712,.61],[.852,.63],[.862,.722],[.712,.724]],.018);
 const grille=K.roundPoly([[-.318,.588],[.318,.588],[.336,.722],[-.336,.722]],.04);
 const P={W,hT,sill,zCF:NZC,zCR:TZC,cell:q==='low'?.055:q==='medium'?.043:.034,
  nose:{xF:NXF,Lc:NLC,zf:noseZ,bow:.07,bowPow:2.3,hTop:noseTop,hBot:()=>.57,cell:.026,holes:[grille,lampPoly,K.mirrorU(lampPoly),markPoly,K.mirrorU(markPoly)]},
  tail:{xF:TXF,Lc:TLC,zf:tailZ,bow:.05,bowPow:2.2,hTop:tailTop,hBot:()=>.46},
  arches:[{z:AXLE,h:HW,R:RI+.022},{z:-AXLE,h:HW,R:RI+.022}],
  bonnet:{yC:bonnetY,R:.075,baseR:.2},deck:{yC:(x,z)=>deckY(z)-.02*(x/.72)**2,R:.07,baseR:.09},
  green:{xB:z=>W(z,hT(z))-.045,hb,tum:.34,curv:.32,hr,roofC,ws,rw,pow:2.5},
  windows:WINDOWS,rearGlass:{u0:.88,v0:.07,u1:.85,v1:.93},drip:[.012,.02,.09]};
 const S=K.bodywork(B,A,P),G=K.glasshouse(B,A,S,P);
 const sideUV=(x,h,z)=>A.uv(x>=0?'L':'R',x,h,z),white=[1,1,1],nose=S.nose,tail=S.tail,H=S.bonnet.H;

 // ── arches: broad, softly blended WRC flares
 for(const[outer,zw]of[[FRONT_FLARE,AXLE],[REAR_FLARE,-AXLE]]){const arch=K.archPts(zw,HW,RI,.205,44).reverse();
  const bulge=(d,z,h)=>{const t=clamp(d/.13,0,1);return Math.max(.0016,FLARE*t*t*(3-2*t)*(1-.15*smooth(.62,.8,h)))};
  for(const s of[1,-1])B.add('paint',K.flare(outer,arch,{s,W,bulge,ramp:.13,rest:3,n:q==='low'?48:84}),{uv:sideUV,color:K.ao,tag:'side'})}
 for(const z of[AXLE,-AXLE])K.archTrim(B,A,S,{z,h:HW,R:RI},(zz,h)=>W(zz,h)+FLARE*(1-.15*smooth(.62,.8,h)),sill,{liner:.09,xIn:.42});

 // ── front bumper: deep skirt with the full-width intercooler mouth and round brake ducts
 const bump=K.endShell({dir:1,xF:.6,Lc:.36,zC:1.735,zf:bumpZF,bow:.085,bowPow:2.4,W:(z,h)=>W(z,h)+.026,k1:.62,k2:.5});
 const BU=.94,uline=(n,U)=>Array.from({length:n+1},(_,i)=>-U+2*U*i/n);
 const bumperPatch=(shell,U,h0,h1,chart,holes,tag,dir)=>{const outline=[...uline(64,U).map(u=>[u,h0]),...uline(64,U).reverse().map(u=>[u,h1])];const g=K.patch({outline,holes,cell:q==='low'?.05:.026,map:shell,out:(x,h)=>[x,(h-(h0+h1)/2)*.6,dir]}),dom=g.userData.dom;B.add('paint',g,{color:K.ao,uv:(x,h,z,a,b,c,i)=>A.uv(chart,dom[i][0],h,z),tag})};
 const mouth=K.roundPoly([[-.50,.212],[.50,.212],[.615,.325],[.585,.468],[-.585,.468],[-.615,.325]],.035),duct=K.ellipsePoly(.752,.335,.064,.066,26),slot=K.roundPoly([[.76,.42],[.9,.43],[.9,.452],[.755,.452]],.01),ind=K.roundPoly([[.63,.466],[.862,.478],[.862,.53],[.63,.522]],.016);
 bumperPatch(bump,BU,.188,.565,'F',[mouth,duct,K.mirrorU(duct)],'bumperF',1);
 {const top=uline(64,BU),a=top.map(u=>bump(u,.565)),b=top.map(u=>{const p=nose(u*.955,.585);return[p[0],p[1],p[2]-.008]});B.add('paint',K.ribbon(a,b,()=>[0,1,.1]),{uv:(x,h,z)=>A.uv('F',.32,.555,z),color:white,tag:'bumperF'});
  const c=top.map(u=>bump(u,.188)),d=c.map(p=>[p[0]*.97,p[1]-.02,p[2]-.04]),e=d.map(p=>[p[0]*.94,p[1]+.02,p[2]-.14]);B.add('paint',K.ribbon(c,d,()=>[0,-.4,1]),{uv:(x,h,z)=>A.uv('F',x,.22,z),color:[.85,.85,.85],tag:'bumperF'});B.add('trim',K.ribbon(d,e,()=>[0,-1,0]),{...K.BLACK,tag:'bumperF'})}
 for(const s of[1,-1]){const a=[],b=[];for(let i=0;i<=12;i++){const h=lerp(.188,.565,i/12),p=bump(s*BU,h);a.push(p);b.push([s*(W(p[2],h)-.004),h,p[2]-.014])}B.add('paint',K.ribbon(a,b,()=>[s,0,-1]),{uv:sideUV,color:[.82,.82,.82],tag:'bumperF'})}
 K.recess(B,bump,1,mouth,.2,[.006,.006,.007],'bumperF');
 // body-coloured surround standing proud of the bumper, the tubular guard over the grille, a stepped lower lip
 {const P=(u,h,o)=>{const v=bump(u,h);return[v[0],v[1],v[2]+o]},ring=K.densify(mouth,.03,true),bl={color:lin(BLUE),surf:[.22,.12,1,1],tag:'bumperF'};
  B.add('trim',K.tube(ring.map(p=>P(p[0],p[1],.006)),.017,10,true,.03),bl);
  const g0=ring.map(p=>P(p[0]*.965,.34+(p[1]-.34)*.93,.010));B.add('trim',K.tube(g0,.006,6,true,.03),{...K.BLACK,tag:'bumperF'});
  const N=(u,h,o)=>{const v=nose(u,h);return[v[0],v[1],v[2]+o]};
  B.add('trim',K.tube([P(-.41,.500,.004),P(-.392,.545,.026),N(-.374,.60,.034),N(-.362,.68,.030),N(-.325,.735,.022),N(-.24,.748,.018),N(0,.750,.018),N(.24,.748,.018),N(.325,.735,.022),N(.362,.68,.030),N(.374,.60,.034),P(.392,.545,.026),P(.41,.500,.004)],.0185,12,false,.03),bl);
  for(const y of[.2,.19]){const k=y===.2?.030:.012;B.add('trim',K.tube(uline(40,.86).map(u=>{const v=bump(u,.196);return[v[0],y-.004,v[2]+k*(1-Math.abs(u)**6)-.008]}),.0095,8,false,.05),y===.2?bl:{...K.BLACK,tag:'bumperF'})}}for(const s of[1,-1]){const d=s>0?duct:K.mirrorU(duct);K.recess(B,bump,1,d,.09,[.005,.005,.006],'bumperF');
  const ring=K.densify(d,.03,true).map(p=>{const v=bump(p[0],p[1]);return[v[0],v[1],v[2]+.002]});B.add('trim',K.tube(ring,.008,6,true,.03),{color:lin(BLUE),surf:[.25,.1,1,1],tag:'bumperF'});
  // amber indicators under the lamps
  const o=s>0?ind:K.mirrorU(ind);B.add('glow',K.patch({outline:o,cell:.03,map:(u,h)=>{const p=bump(u,h);return[p[0]+(Math.abs(u)>.72?s*.004:0),p[1],p[2]+.006]},out:()=>[0,0,1]}),{color:[.95,.33,.015],aGrp:2,tag:'bumperF'});
  const r=K.densify(o,.03,true),pts=r.map(p=>{const v=bump(p[0],p[1]);return[v[0],v[1],v[2]+.005]});B.add('trim',K.band(pts,pts.map(()=>[s*.3,0,1]),.011,.003,true),{...K.BLACK,tag:'bumperF'})}
 // intercooler core behind a wire mesh
 B.add('mesh',K.patch({outline:mouth,cell:.05,map:(u,h)=>{const p=bump(u,h);return[p[0],p[1],p[2]-.004]},out:()=>[0,0,1]}),{uv:(x,h)=>[x*26,h*26],color:[.030,.075,.33],tag:'bumperF'});
 for(let i=0;i<9;i++)B.add('trim',K.place(K.box(.86,.012,.04,.003),0,.268+i*.0195,1.985),{color:[.23,.235,.24],surf:[.42,.85,1,.6],tag:'bumperF'});
 for(let i=0;i<30;i++)B.add('trim',K.place(K.box(.003,.17,.03),-.42+i*.029,.347,1.982),{color:[.16,.165,.17],surf:[.5,.8,1,.5],tag:'bumperF'});
 for(const x of[-.36,.36])K.towEye(B,x,.23,2.125);

 // ── nose: grille with wing badge bar, yellow headlamps, clear corner markers
 K.recess(B,nose,1,grille,.13);
 B.add('mesh',K.patch({outline:grille,cell:.05,map:(u,h)=>{const p=nose(u,h);return[p[0],p[1],p[2]-.05]},out:()=>[0,0,1]}),{uv:(x,h)=>[x*30,h*30],color:[.12,.125,.13]});
 {const ring=K.densify(grille,.03,true).map(p=>{const v=nose(p[0],p[1]);return[v[0],v[1],v[2]+.002]});B.add('trim',K.tube(ring,.013,8,true,.025),{color:lin(BLUE),surf:[.22,.12,1,1]});
  B.add('trim',K.tube(uline(14,.255).map(u=>{const v=nose(u,.655);return[v[0],.655,v[2]-.012]}),.009,6),{color:lin(BLUE),surf:[.22,.12,1,1]});
  const v=nose(0,.655);B.add('trim',K.place(K.ball(.05,20,12),0,.655,v[2]-.006,0,0,0,1,.58,.28),{color:[.01,.03,.2],surf:[.12,.3,1,1]});B.add('trim',K.place(K.torus(.048,.0045,8,30),0,.655,v[2]+.002,0,0,0,1,.58,1),K.CHROME);
  for(const[x,y,r]of[[-.024,.006,.0085],[-.006,.012,.005],[.012,.009,.005],[.024,.001,.005],[.004,-.009,.005],[-.014,-.009,.005]])B.add('trim',K.place(K.ball(r,8,6),x,.655+y,v[2]+.01,0,0,0,1,1,.5),K.CHROME)}
 const lamps=[];
 for(const s of[1,-1]){const o=s>0?lampPoly:K.mirrorU(lampPoly),m=s>0?markPoly:K.mirrorU(markPoly),id='hlO'+(s>0?'L':'R');
  K.recess(B,nose,1,o,.075,[.05,.05,.052]);K.recess(B,nose,1,m,.05,[.3,.3,.3]);
  // parabolic bowls: main and high beam, plus a fluted reflector between them
  for(const[x,r]of[[.605,.05],[.468,.047]]){const p=nose(s*x,.662);K.roundLamp(B,p[0],.662,p[2]-.032,r,{tag:id,bezel:true,cover:[1,.58,.06]})}
  B.add('glow',K.patch({outline:o,cell:.05,map:(u,h)=>{const p=nose(u,h);return[p[0],p[1],p[2]-.058]},out:()=>[0,0,1]}),{color:[.36,.25,.05],aGrp:0,tag:id+'R'});
  B.add('lens',K.patch({outline:o,cell:.028,map:(u,h)=>{const p=nose(u,h);return[p[0],p[1],p[2]+.003]},out:()=>[0,0,1]}),{color:[1,.62,.07],tag:id+'L'});
  B.add('glow',K.patch({outline:m,cell:.03,map:(u,h)=>{const p=nose(u,h);return[p[0]-s*.012,p[1],p[2]-.02]},out:()=>[s,0,1]}),{color:[.72,.73,.74],aGrp:2,tag:id+'R'});
  B.add('lens',K.patch({outline:m,cell:.03,map:(u,h)=>{const p=nose(u,h);return[p[0]+s*.002,p[1],p[2]+.002]},out:()=>[s,0,1]}),{color:[.85,.9,.95],tag:id+'L'});
  for(const poly of[o,m]){const r=K.densify(poly,.03,true),pts=r.map(p=>{const v=nose(p[0],p[1]);return[v[0],v[1],v[2]+.002]}),nr=r.map(p=>{const a=nose(p[0]+.01,p[1]),b=nose(p[0]-.01,p[1]);const l=Math.hypot(a[0]-b[0],a[2]-b[2])||1;return[-(a[2]-b[2])/l,0,(a[0]-b[0])/l]});B.add('trim',K.band(pts,nr,.009,.003,true),K.BLACK)}
  const p=nose(s*.52,.662);lamps.push({id,p:[p[0],.662,p[2]]})}

 // ── bonnet: rear scoop, slanted vents, pins
 {const zF=1.255,zB=.965,w=.31,n=30,rows=[];for(let j=0;j<=10;j++){const t=j/10,z=lerp(zF,zB,t),lift=.062*(1-smooth(.35,1,t))*(1-.12*(1-t)),r=[];for(let i=0;i<=n;i++){const u=-1+2*i/n,x=u*lerp(w,w*.93,t),e=1-Math.abs(u)**5;r.push([x,H(x,z)+.002+lift*e,z+(j===0?-.02*u*u:0)])}rows.push(r)}
  B.add('paint',K.gridSurface(rows,()=>[0,1,0]),{uv:(x,h,z)=>A.uv('T',x,h,z),color:white,tag:'bonnet'});
  const lip=rows[0],low=lip.map(p=>[p[0]*.985,H(p[0],p[2]-.05)+.003,p[2]-.05]);B.add('trim',K.ribbon(lip.map(p=>[p[0],p[1]-.007,p[2]-.003]),low,()=>[0,.4,1]),{color:[.004,.004,.005],surf:[.85,0,1,.4],tag:'bonnet'});
  B.add('trim',K.tube(lip.slice(1,-1),.0075,6,false,.03),{color:lin(BLUE),surf:[.22,.12,1,1],tag:'bonnet'});
  B.add('trim',K.gridSurface(rows.slice(0,7).map(r=>r.map(p=>[p[0]*.97,p[1]-.012,p[2]])),()=>[0,-1,0]),{color:[.004,.004,.005],surf:[.9,0,1,.3],tag:'bonnet'});
  for(const x of[-.12,.12])B.add('trim',K.place(K.box(.008,.05,.09,.003),x,H(x,1.22)+.028,1.2),{...K.BLACK,tag:'bonnet'})}
 for(const s of[1,-1])K.louvres(B,H,s>0?.36:-.62,s>0?.62:-.36,1.2,1.36,3,lin(BLUE));
 K.pins(B,[[.52,H(.52,1.8),1.8],[-.52,H(-.52,1.8),1.8]]);

 // ── sills with side skirt
 for(const s of[1,-1]){const zs=[];for(let i=0;i<=24;i++)zs.push(lerp(-.78,.8,i/24));const a=zs.map(z=>[s*(W(z,.25)+.001),.25,z]),b=zs.map(z=>[s*(W(z,.217)+.03),.215,z]),c=zs.map(z=>[s*(W(z,.217)+.022),.165,z]),d=zs.map(z=>[s*(W(z,.217)-.09),.155,z]);
  B.add('paint',K.ribbon(a,b,()=>[s,1,0]),{uv:sideUV,color:white,tag:'side'});B.add('paint',K.ribbon(b,c,()=>[s,-.1,0]),{uv:sideUV,color:[.85,.85,.85],tag:'side'});B.add('trim',K.ribbon(c,d,()=>[0,-1,0]),K.BLACK)}
 B.add('trim',K.place(K.box(.9,.025,3.6),0,.19,0),{color:[.012,.012,.012],surf:[.8,.2,1,.35]});
 B.add('trim',K.place(K.box(.95,.012,.38,.004),0,.182,1.58,-.05),{color:[.24,.25,.26],surf:[.45,.9,1,.7]});
 for(const z of[1.62,-1.72])for(const s of[1,-1])B.add('trim',K.place(K.box(.4,.3,.24,.02),s*.3,.38,z+(z>0?.1:-.02)),{color:[.008,.008,.008],surf:[.9,0,1,.25]});

 // ── tail: wrap-round lamps, garnish, rear bumper, exhaust, flaps
 for(const s of[1,-1]){const seg=(u0,u1,h0,h1,color,grp)=>{const ring=K.roundPoly([[u0,h0],[u1,h0],[u1,h1],[u0,h1]],.014),o=s>0?ring:K.mirrorU(ring);B.add('glow',K.patch({outline:o,cell:.03,map:(u,h)=>{const p=tail(u,h);return[p[0]+(Math.abs(u)>TXF?s*.004:0),p[1],p[2]-.005]},out:()=>[0,0,-1]}),{color,aGrp:grp,tag:'tl'+(s>0?'L':'R')});
   const r=K.densify(o,.03,true),nr=r.map(p=>{const a=tail(p[0]+.01,p[1]),b=tail(p[0]-.01,p[1]),l=Math.hypot(a[0]-b[0],a[2]-b[2])||1;return[(a[2]-b[2])/l,0,-(a[0]-b[0])/l]}),pts=r.map(p=>{const v=tail(p[0],p[1]);return[v[0]+(Math.abs(p[0])>TXF?s*.004:0),v[1],v[2]-.005]});B.add('trim',K.band(pts,nr,.01,.003,true),K.BLACK)};
  seg(.41,.54,.735,.86,[.75,.76,.74],3);seg(.55,.86,.735,.795,[.42,.008,.006],1);seg(.55,.86,.803,.86,[.85,.26,.012],2)}
 const bumpR=K.endShell({dir:-1,xF:.62,Lc:.32,zC:-1.8,zf:bumpZR,bow:.055,bowPow:2.3,W:(z,h)=>W(z,h)+.024,k1:.62,k2:.5});
 bumperPatch(bumpR,.92,.27,.62,'B',[],'bumperR',-1);
 for(const s of[1,-1]){const a=[],b=[];for(let i=0;i<=12;i++){const h=lerp(.27,.62,i/12),p=bumpR(s*.92,h);a.push(p);b.push([s*(W(p[2],h)-.004),h,p[2]+.014])}B.add('paint',K.ribbon(a,b,()=>[s,0,1]),{uv:sideUV,color:[.82,.82,.82],tag:'bumperR'})}
 {const us=uline(56,.92),a=us.map(u=>bumpR(u,.62)),b=us.map(u=>{const p=tail(u*.955,.632);return[p[0],p[1],p[2]+.008]});B.add('paint',K.ribbon(a,b,()=>[0,1,0]),{uv:(x,h,z)=>A.uv('B',x,.6,z),color:white,tag:'bumperR'});
  const c=us.map(u=>bumpR(u,.27)),d=c.map(p=>[p[0]*.93,p[1]-.012,p[2]+.12]);B.add('trim',K.ribbon(c,d,()=>[0,-1,0]),{...K.BLACK,tag:'bumperR'})}
 K.exhaust(B,-.42,.25,-1.7,-2.21,.052);K.towEye(B,.36,.28,-2.16);
 for(const s of[1,-1]){K.mudFlap(B,s*.8,.165,.765,.2,.19,[.012,.012,.013]);K.mudFlap(B,s*.79,.18,-1.79,.22,.21,[.012,.012,.013],'bumperR')}

 // ── roof intakes, antenna, WRC rear wing
 for(const s of[1,-1]){const x=s*.2,z=.1,h=roofC(z);const g=K.box(.2,.058,.19,.022);const p=g.attributes.position;for(let i=0;i<p.count;i++){const t=(p.getZ(i)+.095)/.19;p.setY(i,p.getY(i)*(.25+.75*t)+(t-1)*.014)}g.computeVertexNormals();B.add('trim',K.place(g,x,h+.018,z),{color:lin(BLUE),surf:[.25,.12,1,1]});B.add('trim',K.place(K.box(.165,.036,.008,.003),x,h+.023,z+.094),K.BLACK)}
 K.antenna(B,0,roofC(-.55),-.55,.5);
 {const span=1.36,zW=-2.0,hW=1.31,foil=(chord,cam,th,ang)=>{const top=[],bot=[];for(let i=0;i<=14;i++){const t=i/14,x=(t-.5)*chord,y=cam*4*t*(1-t)*-1,k=th*(1.48*Math.sqrt(t)-.63*t-1.758*t*t+1.4215*t**3-.5075*t**4);const c=Math.cos(ang),s=Math.sin(ang);const r=(u,v)=>[u*c-v*s,u*s+v*c];top.push(r(x,y+k));bot.push(r(x,y-k))}return[top,bot]};
  const blade=(sp,z,h,chord,ang,uvRow)=>{const[tp,bt]=foil(chord,.018,.09*chord/.24*.5,ang);for(const[sec,dir,row]of[[tp,1,0],[bt,-1,1]]){const rows=[];for(let i=0;i<=24;i++){const x=-sp/2+sp*i/24;rows.push(sec.map(p=>[x,h+p[1],z-p[0]]))}
    B.add('paint',K.gridSurface(rows,()=>[0,dir,0]),{color:white,uv:(x,hh,zz)=>{const f=clamp((z+chord/2-zz)/chord,.02,.98);return[((.5-x/sp)*1024)/A.W,1-(2560+uvRow*128+(dir<0?1-f:f)*128)/A.H]}})}};
  blade(span,zW,hW,.25,.16,0);blade(span*.98,zW-.05,hW-.235,.16,.1,1);
  for(const s of[1,-1]){const sh=new THREE.Shape();sh.moveTo(-1.86,.985);sh.lineTo(-1.93,1.13);sh.lineTo(-1.875,1.2);sh.lineTo(-1.868,1.335);sh.lineTo(-1.895,1.36);sh.lineTo(-2.13,1.345);sh.lineTo(-2.145,1.32);sh.lineTo(-2.14,1.19);sh.lineTo(-2.075,1.12);sh.lineTo(-2.05,.98);const g=new THREE.ExtrudeGeometry(sh,{depth:.018,bevelEnabled:true,bevelSize:.005,bevelThickness:.005,bevelSegments:2});const p=g.attributes.position;for(let i=0;i<p.count;i++){const z=p.getX(i),h=p.getY(i),e=p.getZ(i);p.setXYZ(i,s*(span/2-.012)*lerp(.97,1,smooth(1,1.3,h))+(e-.009),h,z)}
   const ix=g.index;g.computeVertexNormals();{const N=g.attributes.normal;for(let i=0;i<N.count;i++);}B.add('trim',flipFix(g),{color:lin(BLUE),surf:[.25,.12,1,1]})}}
 // ── mirrors, handles, fuel cap
 for(const s of[1,-1]){K.mirrorPod(B,s,.905,.995,.6,lin(BLUE),[.79,.93,.63]);{const x=W(-.42,.8);B.add('trim',K.place(K.box(.024,.046,.15,.012),s*(x+.004),.8,-.42),K.GLOSSBLK);B.add('trim',K.place(K.box(.008,.022,.09,.003),s*(x+.018),.803,-.42),K.BLACK)}}

 const eye=[.37,1.135,-.2];
 K.cockpit(B,A,{x:.37,eyeH:eye[1],eyeZ:eye[2],floor:.27,wx:.7,fire:.95,back:-1.12,card:.89,cardZ0:.62,cardZ1:-1.0,mirror:[1.262,.2],
  dash:[[.93,.925],[.62,.93],[.47,.905],[.44,.86],[.46,.71],[.54,.62],[.93,.58]],cluster:[.37,.885,.42,.36,.13],wheel:[.37,.855,.25,.168,.34],
  seat:[.02,.05,.3],shell:[.02,.02,.022],suit:[.02,.05,.28],helmet:[.02,.05,.3],helmet2:[.02,.05,.3],stripe:lin(NEON),belt:lin('#c9c91c'),cage:[.42,.43,.45],
  cagePts:{aFoot:[.66,.29,.86],aBend:[.645,.86,.62],aTop:[.5,1.262,.13],roofMid:[.5,1.272,-.2],bFoot:[.68,.29,-.52],bBend:[.625,.87,-.5],bTop:[.49,1.222,-.5],rear:[.5,.66,-1.5]}});

 const decal=K.canvasTex(1024,512,g=>{g.clearRect(0,0,1024,512);g.fillStyle=DEEP;g.fillRect(0,0,1024,104);g.fillStyle=NEON;g.textAlign='center';g.textBaseline='middle';g.font='italic 900 76px "Arial Black","Microsoft YaHei"';g.fillText('SUBARU · 天山拉力',512,55,960);
  g.fillStyle='#fff';g.font='bold 54px "Microsoft YaHei",Arial';for(const[i,t]of['周越  ZHOU Y.','阿依  AYI.'].entries()){g.fillText(t,190,150+i*74,330);g.fillStyle='#d3261d';g.fillRect(8,128+i*74,30,22);g.fillStyle='#ffd400';g.fillRect(11,131+i*74,7,7);g.fillStyle='#fff'}});
 const duv=(x0,y0,w,h)=>(u,v)=>[(x0+u*w)/1024,1-(y0+(1-v)*h)/512];
 {const half=G.wsX*.9,g=K.patch({outline:[[-half,G.wsL-.115],[half,G.wsL-.115],[half,G.wsL-.022],[-half,G.wsL-.022]],cell:half/12,cellV:.05,map:(a,b)=>{const p=G.wsMap(-a,b);return[p[0],p[1]+.004,p[2]+.004]},out:()=>[0,1,1]}),dom=g.userData.dom,f=duv(0,0,1024,104);
  B.add('decal',g,{uv:(x,h,z,a,b,c,i)=>f(1-(dom[i][0]+half)/(2*half),(dom[i][1]-G.wsL+.115)/.093)})}
 for(const s of[1,-1]){const map=(z,h)=>[s*(S.Gx(z,h)+.003),h,z],g=K.patch({outline:[[-.86,1.12],[-.52,1.12],[-.52,1.2],[-.86,1.2]],cell:.05,map,out:()=>[s,0,0]}),dom=g.userData.dom;
  B.add('decal',g,{uv:(x,h,z,a,b,c,i)=>{const u=(dom[i][0]+.86)/.34,v=(dom[i][1]-1.12)/.08;return duv(0,s>0?115:189,380,70)(s>0?1-u:u,v)}})}

 livery(A);
 const PS={col:['#ffe500','#ff2f8e','#ff7a1a'],wing:'FLAT OUT!',banner:'SUPER NOVA!',names:['ZHOU Y.','AYI'],
  side:[[.24,.585,'num',.66,.52,'3','#ff2f8e','#ffe500'],[-.32,.46,'star',.32,.32,'','#ffe500','#ff7a1a'],[1.05,.80,'word',.50,.20,'WHAM!','#ff7a1a','#ffe500'],[-1.35,.86,'word',.54,.24,'BOOM!','#ff2f8e','#ffe500'],[-1.86,.70,'bolt',.16,.24,'']],
  top:[[0,1.48,'word',1.04,.64,'KA-POW!','#ff2f8e','#ffe500'],[.55,1.80,'eye',.30,.17,'','#19c3ff'],[-.55,1.80,'eye',.30,.17,'','#19c3ff'],[0,-.5,'num',.86,.74,'3','#ff7a1a','#ffe500',1],[0,-1.83,'word',.92,.32,'WHOOSH!','#ff2f8e','#ffe500',1]],
  tail:[[0,.76,'plate',.46,.13,'POP-03'],[0,.89,'tag',.56,.075,'SO LONG!','#ff2f8e','#ffe500'],[.5,.49,'tag',.40,.12,'VROOM!','#ff2f8e','#ffe500'],[-.5,.49,'tag',.40,.12,'VROOM!','#ff7a1a','#ffe500'],[0,.60,'star',.15,.15,'']],
  nose:[[0,.505,'plate',.40,.10,'POP-03'],[.66,.42,'bolt',.13,.19,''],[-.66,.42,'bolt',.13,.19,'']]};
 return K.assemble(ctx,spec,B,A,{pop:()=>({paint:skinAtlas(new K.Atlas(q==='low'?.5:q==='medium'?.75:1),P=>livery(P),PS),decal:skinDecals(PS)}),axle:AXLE,zTail:-2.12,mud:0x6e5a40,decal,
  rim:{r:.224,color:GOLD,spokes:7,w0:.056,w1:.046,waist:0,flare:.12,dish:.02,sag:.01,face:.46,cap:[.05,.05,.055],rough:.34,metal:.75,bolts:0},
  tyre:{brand:'TIANSHAN',size:'205/65 R15 GRAVEL'},caliper:lin('#c8a21c'),discR:.172,drop:DROP,
  look:{team:'SUBARU',names:['周越','阿依'],logo:'KHAN',logoBg:'#d9e021',logoFg:'#12246b',suit:'#182c78',panel:'#0e1a4c',ink:'#d9e021',ink2:'#d9e021',stripes:['#d9e021','#e8e8e2'],belt:'#0e1a4c',cuff:'#0b1230',glove:'#15161a',gloveBack:'#182c78',gloveInk:'#d9e021',helmet:'#1a2f86',hStripes:['#d9e021','#e8e8e2'],hInk:'#d9e021',balaclava:'#1b1c20',web:'#1c3fae',boot:'#14182c'},
  steer:{pos:[.37,.855,.25,.168,.34],hub:lin('#1c3bb0'),mark:lin(NEON)},
  suit:[.02,.05,.28],eye,exhaust:[[-.42,.25,-2.22]],headlights:[[.55,.662,2.03],[-.55,.662,2.03]],taillights:[[.7,.77,-2.06],[-.7,.77,-2.06]],hood:[0,1.2,.78],
  lamps,bumperF:{p:[.8,.42,1.98],side:1},bumperR:{p:[-.8,.48,-1.98],side:-1},
  gauge:{panel:'#16181c',ink:'#e8ecef'},cluster:[.37,.885,.42,.36,.13],
  wipers:{map:G.wsMap,pivots:[[-.4,.035,.52],[.1,.035,.54]]}})}

/** extrusions that swap (x,y,z) keep their winding only for one side; orient every face away from its own centre plane */
function flipFix(g){if(g.index)g=g.toNonIndexed();const p=g.attributes.position;let cx=0,cy=0,cz=0;for(let i=0;i<p.count;i++){cx+=p.getX(i);cy+=p.getY(i);cz+=p.getZ(i)}cx/=p.count;cy/=p.count;cz/=p.count;let v=0;const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),n=new THREE.Vector3();
 for(let t=0;t<p.count;t+=3){a.fromBufferAttribute(p,t);b.fromBufferAttribute(p,t+1);c.fromBufferAttribute(p,t+2);n.copy(b).sub(a).cross(c.clone().sub(a));v+=n.x*(a.x-cx)+n.y*(a.y-cy)+n.z*(a.z-cz)}
 if(v<0)for(let t=0;t<p.count;t+=3){a.fromBufferAttribute(p,t+1);b.fromBufferAttribute(p,t+2);p.setXYZ(t+1,b.x,b.y,b.z);p.setXYZ(t+2,a.x,a.y,a.z)}g.computeVertexNormals();return g}

// ───────────────────────── livery: deep blue with fluorescent crescents, stars and the "217" of the road ─────────────────────────
const star=(c,x,y,r,k=.32)=>{c.beginPath();for(let i=0;i<8;i++){const a=i*PI/4,q=i%2?r*k*.55:r;c.lineTo(x+Math.cos(a)*q*(i%4===0?1.35:1),y+Math.sin(a)*q)}c.closePath();c.fill()};
function livery(A){
 for(const n of['L','R','T','F','B'])A.fillChart(n,BLUE);const g=A.g;
 for(const n of['L','R']){const P=(z,h)=>[0,h,z],f=n==='L'?1:-1; // +u points rearwards on L, forwards on R
  // crescent on the front wing and the long one that sweeps along the rear quarter
  A.at(n,P(.9,.62),c=>{c.scale(f,1);c.fillStyle=NEON;c.beginPath();c.moveTo(-250,-60);c.bezierCurveTo(-210,120,20,190,250,40);c.bezierCurveTo(110,95,-70,70,-250,-60);c.fill()});
  A.at(n,P(-1.2,.56),c=>{c.scale(f,1);c.fillStyle=NEON;c.beginPath();c.moveTo(-560,150);c.bezierCurveTo(-420,-190,120,-330,820,-330);c.bezierCurveTo(300,-250,-60,-120,-150,190);c.bezierCurveTo(-300,300,-520,270,-560,150);c.fill();c.fillStyle=BLUE;c.beginPath();c.ellipse(-330,120,150,120,0,0,7);c.fill();c.fillStyle=NEON;star(c,-350,110,92);star(c,-245,30,40);star(c,-255,180,34)});
  A.text(n,'217',P(1.02,.735),.12,{color:NEON,italic:true,stroke:BLUE,sw:.012,maxW:.32});
  A.text(n,'217',P(-1.45,.873),.115,{color:NEON,italic:true,stroke:BLUE,sw:.014,maxW:.36});
  A.text(n,'SUBARU',P(-.3,.345),.095,{color:NEON,italic:true,maxW:.46});
  // shut lines (one long door)
  A.seam(n,[P(.705,.9),P(.715,.6),P(.69,.33),P(.63,.265)].map(p=>p));A.seam(n,[P(.63,.265),P(-.5,.265),P(-.545,.3),P(-.56,.6),P(-.565,.92)]);
  A.seam(n,[P(-1.78,.62),P(-1.8,.93)],.005);A.seam(n,[P(.72,.88),P(1.72,.775)],.005);
  A.at(n,P(-.42,.8),c=>{c.fillStyle='rgba(4,8,30,.6)';c.beginPath();c.roundRect(-105,-44,210,88,30);c.fill()});
  if(n==='R')A.at(n,P(-1.02,.83),c=>{c.strokeStyle='rgba(4,8,30,.8)';c.lineWidth=5;c.beginPath();c.arc(0,0,70,0,7);c.stroke()});
  // door plate
  A.label(n,P(.24,.585),.5,.36,'#f7f7f4','',INK,{r:.014,border:INK});A.label(n,P(.24,.728),.47,.062,DEEP,'巴音布鲁克 RALLY','#fff',{size:.04});A.text(n,'3',P(.24,.55),.25,{color:INK});A.text(n,'TIANSHAN MOUNTAIN STAGE',P(.24,.425),.026,{color:'#c1121f',maxW:.45});
  A.label(n,P(1.62,.665),.2,.05,NEON,'TIANSHAN',DEEP,{size:.034,italic:true});A.label(n,P(.36,.345),.36,.05,BLUE,'KHAN TENGRI OIL','#fff',{size:.034});
  A.text(n,'PRO TS',P(-1.86,.75),.05,{color:'#fff',italic:true,maxW:.2});}
 // bonnet: big digits read from the front, crescent and maker name
 A.at('T',[.2,0,1.52],c=>{c.fillStyle=NEON;c.beginPath();c.moveTo(-560,-110);c.bezierCurveTo(-600,120,-380,170,-120,120);c.bezierCurveTo(-330,90,-420,10,-400,-110);c.closePath();c.fill()});
 A.text('T','217',[0,0,1.5],.21,{color:NEON,italic:true,stroke:'#0b7fd0',sw:.016,maxW:.66});
 A.text('T','SUBARU',[-.05,0,1.75],.1,{color:NEON,italic:true,maxW:.52});
 A.label('T',[0,0,1.33],.2,.075,'#f4f4f2','3',INK,{size:.062,r:.004});
 A.seam('T',[[-.7,0,1.93],[0,0,1.99],[.7,0,1.93]],.004);for(const s of[1,-1])A.seam('T',[[s*.7,0,1.93],[s*.735,0,.95]],.005);
 for(const s of[1,-1])A.label('T',[s*.63,0,1.62],.15,.045,BLUE,'TS','#fff',{size:.036,italic:true});
 // roof and boot
 A.at('T',[0,0,-.42],c=>{c.fillStyle=NEON;star(c,-60,20,190);star(c,150,-80,80);star(c,150,110,64);star(c,-180,-120,58)});A.text('T','3',[0,0,-.75],.2,{color:'#fff',right:[-1,0,0],down:[0,0,-1]});
 A.text('T','SUBARU',[0,0,-1.8],.14,{color:NEON,italic:true,right:[-1,0,0],down:[0,0,-1],maxW:.9});A.seam('T',[[-.62,0,-1.62],[.62,0,-1.62]],.004);for(const s of[1,-1])A.seam('T',[[s*.62,0,-1.62],[s*.62,0,-2.06]],.005);
 // front: tyre, team marks, plate
 for(const s of[1,-1]){A.label('F',[s*.6,.5385,0],.24,.04,NEON,'TIANSHAN',DEEP,{size:.031,italic:true});A.text('F','TS·R',[s*.862,.405,0],.034,{color:'#fff',italic:true,maxW:.1})}
 A.label('F',[0,.505,0],.34,.068,'#f4f4f4','新M·G217',INK,{size:.047,border:INK,r:.006});
 // tail
 A.seam('B',[[-.4,.955,0],[-.4,.64,0],[.4,.64,0],[.4,.955,0]],.005);A.label('B',[0,.76,0],.38,.092,'#f4f4f4','新M·G217',INK,{size:.062,border:INK});A.text('B','IMPREZA WRC',[-.02,.885,0],.055,{color:'#fff',italic:true,maxW:.46});A.text('B','217',[0,.675,0],.05,{color:NEON,italic:true});
 for(const s of[1,-1]){A.label('B',[s*.5,.5,0],.3,.07,NEON,'TIANSHAN',DEEP,{size:.05,italic:true})}A.text('B','巴音布鲁克 RALLY',[0,.45,0],.055,{color:'#fff',maxW:.5});
 // wing lettering: upper and lower blade
 for(const row of[0,1]){g.save();g.fillStyle=BLUE;g.fillRect(0,2560+row*128,1024,128);g.translate(512,2560+row*128+66);g.fillStyle=NEON;g.textAlign='center';g.textBaseline='middle';g.font='italic 900 88px "Arial Black","Microsoft YaHei"';g.fillText(row?'TIANSHAN':'SUBARU',0,0,row?560:680);g.restore()}
}
