// Lancia Delta HF Integrale (Group A, 1992) — modelled from ref/delta_0…6.
// Design frame: x left, h height above road, z forward with 0 at mid wheelbase. Axles ±1.24, nose +2.05, tail −1.85.
import * as THREE from 'three';
import * as K from './kitb.js';
import{skinAtlas,skinDecals}from'./popskin.js';
const {curve,smooth,lerp,clamp,PI,lin}=K;

const WHITE='#e2e0d8',NAVY='#0c1a4c',SKY='#55b5e8',RED='#d3261d',INK='#0b0b0e';
const HW=.315,AXLE=1.24,FLARE=.068,RI=.352,DROP=.02;

// ── profiles
const wz=curve([[-1.9,.775],[-1.7,.797],[-1.2,.812],[0,.815],[1.2,.812],[1.7,.802],[1.98,.78]]);
const wh=curve([[.17,-.052],[.25,-.018],[.36,-.004],[.52,0],[.575,-.001],[.6,.011,1],[.63,.001],[.72,0],[.86,-.012],[.96,-.033],[1.05,-.062]]);
const W=(z,h)=>wz(z)+wh(h);
const hT=curve([[-1.9,.925],[-1.7,.945],[-1.2,.947],[-.2,.932],[.4,.928],[.8,.924],[1.2,.9],[1.6,.866],[1.84,.838],[2.0,.814]]);
const sill=()=>.215;
const hb=z=>hT(z)+.022;
const hr=curve([[-1.25,1.262],[-1.14,1.283],[-.8,1.303],[-.2,1.308],[.26,1.29],[.45,1.275]]);
const roofC=curve([[-1.25,1.31],[-.9,1.354],[-.4,1.37],[0,1.364],[.34,1.336],[.5,1.3]]);
const ws={zc0:.865,hc0:.962,ze0:.755,zc1:.335,hc1:1.336,ze1:.258,bz:.012,bh:.008};
const rw={zc0:-1.715,hc0:.983,ze0:-1.625,zc1:-1.2,hc1:1.322,ze1:-1.14,bz:-.004,bh:.01};
// nose & tail (walls behind/above the bumpers)
const noseZ=curve([[.4,1.97],[.56,1.99],[.62,1.995],[.79,1.99],[.82,1.976],[.85,1.945]]);
const tailZ=curve([[.45,-1.79],[.62,-1.822],[.76,-1.838],[.9,-1.828],[.945,-1.812],[.975,-1.785]]);
const NXF=.735,NLC=.17,NZC=1.84,TXF=.68,TLC=.2,TZC=-1.66;
const noseTop=a=>a<NXF?.822:lerp(.822,hT(NZC),smooth(NXF,NXF+NLC,a));
const tailTop=a=>a<TXF?.945:lerp(.945,hT(TZC),smooth(TXF,TXF+TLC,a));
const bumpZF=curve([[.23,1.985],[.265,2.035],[.34,2.052],[.53,2.055],[.572,2.048],[.598,2.022]]);
const bumpZR=curve([[.29,-1.79],[.345,-1.862],[.5,-1.878],[.6,-1.866],[.628,-1.83]]);
const WINDOWS=[
 {pts:[[.665,hb(.665)+.016],[-.19,hb(-.19)+.016],[-.19,1.262],[.228,1.25]],r:.04,seal:.023},
 {pts:[[-.278,hb(-.278)+.016],[-1.065,hb(-1.065)+.016],[-.905,1.25],[-.278,1.262]],r:.045,seal:.023}];
// bonnet and hatch lip
const yc=curve([[.5,.978],[.75,.97],[.865,.964],[1.1,.95],[1.4,.925],[1.7,.89],[1.85,.866],[1.96,.838],[2.06,.81]]);
const bonnetY=(x,z)=>{const e=hT(Math.min(z,1.9))+.02,c=yc(z),u=Math.min(1.05,Math.abs(x)/.8);
 const bulge=.034*smooth(.37,.23,Math.abs(x))*smooth(.86,1.08,z)*smooth(1.82,1.55,z);
 return c-Math.max(0,c-e)*u**4+bulge};
const deckY=curve([[-1.9,.928],[-1.825,.95],[-1.72,.978],[-1.62,.988]]);

const FRONT_FLARE=[[1.745,.215],[1.748,.47],[1.71,.64],[1.58,.752],[1.42,.792],[1.07,.792],[.91,.752],[.8,.62],[.752,.43],[.748,.215]];
const REAR_FLARE=[[-.735,.215],[-.742,.43],[-.8,.625],[-.93,.765],[-1.1,.803],[-1.43,.8],[-1.59,.755],[-1.705,.63],[-1.742,.45],[-1.745,.215]];

export function build(ctx,spec){
 const q=ctx.quality,B=new K.Bins(),A=new K.Atlas(q==='low'?.5:q==='medium'?.75:1);
 const P={W,hT,sill,zCF:NZC,zCR:TZC,cell:q==='low'?.055:q==='medium'?.043:.034,
  nose:{xF:NXF,Lc:NLC,zf:noseZ,bow:.024,bowPow:3,hTop:noseTop,hBot:()=>.5,holes:[K.roundPoly([[-.748,.612],[.748,.612],[.748,.794],[-.748,.794]],.022)]},
  tail:{xF:TXF,Lc:TLC,zf:tailZ,bow:.028,bowPow:2.4,hTop:tailTop,hBot:()=>.5},
  arches:[{z:AXLE,h:HW,R:RI+.022},{z:-AXLE,h:HW,R:RI+.022}],
  bonnet:{yC:bonnetY,R:.052,baseR:.2},deck:{yC:(x,z)=>deckY(z)-.012*(x/.75)**2,R:.04,baseR:.07},
  green:{xB:z=>W(z,hT(z))-.05,hb,tum:.27,curv:.1,hr,roofC,ws,rw,pow:2.6},
  windows:WINDOWS,rearGlass:{u0:.85,v0:.09,u1:.83,v1:.92},drip:lin('#d8d6cf')};
 const S=K.bodywork(B,A,P),G=K.glasshouse(B,A,S,P);
 const sideUV=(x,h,z)=>A.uv(x>=0?'L':'R',x,h,z),white=[1,1,1];
 const nose=S.nose,tail=S.tail;

 // ── blistered arches: separate flare panels with a crisp shoulder, lip rolled into the wheel well
 for(const[outer,zw]of[[FRONT_FLARE,AXLE],[REAR_FLARE,-AXLE]]){const arch=K.archPts(zw,HW,RI,.215,44).reverse();
  // the front blister starts flush with the bumper skin, so there is no slot between the two
  const bulge=(d,z,h)=>{const t=clamp(d/.052,0,1),base=.0016+(zw>0?.017*smooth(1.58,1.73,z)*(1-smooth(.56,.62,h)):0);return Math.max(base,FLARE*(1-(1-t)*(1-t))*(1-.12*smooth(.6,.8,h)))};
  for(const s of[1,-1])B.add('paint',K.flare(outer,arch,{s,W,bulge,ramp:.052,n:q==='low'?48:84}),{uv:sideUV,color:K.ao,tag:'side'})}
 for(const z of[AXLE,-AXLE])K.archTrim(B,A,S,{z,h:HW,R:RI},(zz,h)=>W(zz,h)+FLARE*(1-.12*smooth(.6,.8,h)),sill,{liner:.085,xIn:.42});

 // ── front bumper (separate panel), splitter and openings
 const bump=K.endShell({dir:1,xF:.755,Lc:.19,zC:1.752,zf:bumpZF,bow:.03,bowPow:3,W:(z,h)=>W(z,h)+.018,k1:.66,k2:.45});
 const BU=.945,uline=(n,U)=>Array.from({length:n+1},(_,i)=>-U+2*U*i/n);
 const bumperPatch=(shell,U,h0,h1,chart,holes,tag,dir)=>{const outline=[...uline(60,U).map(u=>[u,h0]),...uline(60,U).reverse().map(u=>[u,h1])];const g=K.patch({outline,holes,cell:q==='low'?.05:.028,map:shell,out:(x,h)=>[x,(h-(h0+h1)/2)*.6,dir]}),dom=g.userData.dom;B.add('paint',g,{color:K.ao,uv:(x,h,z,a,b,c,i)=>A.uv(chart,dom[i][0],h,z),tag})};
 const intake=K.roundPoly([[-.45,.28],[.45,.28],[.475,.382],[-.475,.382]],.022),duct=K.roundPoly([[.57,.29],[.71,.292],[.72,.382],[.57,.385]],.018),ducts=[duct,K.mirrorU(duct)];
 bumperPatch(bump,BU,.236,.598,'F',[intake,...ducts],'bumperF',1);
 {const top=uline(56,BU),a=top.map(u=>bump(u,.598)),b=top.map(u=>{const p=nose(u*.955,.612);return[p[0],p[1],p[2]-.006]});B.add('paint',K.ribbon(a,b,()=>[0,1,0]),{uv:(x,h,z)=>A.uv('F',.2,.585,z),color:white,tag:'bumperF'});
  const c=top.map(u=>bump(u,.236)),d=c.map(p=>[p[0]*.96,p[1]-.022,p[2]-.035]),e=d.map(p=>[p[0]*.94,p[1]+.02,p[2]-.13]);B.add('paint',K.ribbon(c,d,()=>[0,-.4,1]),{uv:(x,h,z)=>A.uv('F',x,.238,z),color:[.9,.9,.9],tag:'bumperF'});B.add('trim',K.ribbon(d,e,()=>[0,-1,0]),{...K.BLACK,tag:'bumperF'})}
 // close the bumper ends against the arches
 for(const[shell,U,h0,h1,chart,tag,zEnd]of[[bump,BU,.236,.598,'side','bumperF',1.7]])for(const s of[1,-1]){const a=[],b=[];for(let i=0;i<=12;i++){const h=lerp(h0,h1,i/12),p=shell(s*U,h);a.push(p);b.push([s*(W(p[2],h)-.004),h,p[2]-.012])}B.add('paint',K.ribbon(a,b,()=>[s,0,-1]),{uv:sideUV,color:[.82,.82,.82],tag})}
 K.recess(B,bump,1,intake,.085,[.006,.006,.007],'bumperF');for(const d of ducts)K.recess(B,bump,1,d,.07,[.006,.006,.007],'bumperF');
 for(const h of[.308,.34,.372])B.add('trim',K.tube(uline(20,.43).map(u=>{const p=bump(u,h);return[p[0],h,p[2]-.014]}),.0062,6),{color:[.5,.5,.48],surf:[.3,.35,1,1],tag:'bumperF'});
 for(const x of[-.22,0,.22]){const p=bump(x,.33);B.add('trim',K.place(K.box(.016,.104,.02,.004),x,.33,p[2]-.02),{color:[.5,.5,.48],surf:[.3,.35,1,1],tag:'bumperF'})}
 // indicators in the bumper corners
 for(const s of[1,-1]){const ring=K.roundPoly([[.6,.462],[.775,.464],[.775,.522],[.6,.52]],.012),o=s>0?ring:K.mirrorU(ring);const g=K.patch({outline:o,cell:.03,map:(u,h)=>{const p=bump(u,h);return[p[0]+(Math.abs(u)>.75?s*.003:0),p[1],p[2]+.008]},out:()=>[0,0,1]});B.add('glow',g,{color:[.92,.36,.02],aGrp:2,tag:'bumperF'});
  const r=K.densify(o,.03,true),pts=r.map(p=>{const v=bump(p[0],p[1]);return[v[0],v[1],v[2]+.006]});B.add('trim',K.band(pts,pts.map(()=>[0,0,1]),.012,.003,true),{...K.BLACK,tag:'bumperF'})}
 // two red tow straps on the splitter
 for(const x of[-.4,.4])K.towEye(B,x,.255,2.056);

 // ── black lamp housing, red-framed twin grille, four headlamps
 const house=K.roundPoly([[-.748,.612],[.748,.612],[.748,.794],[-.748,.794]],.022);
 K.recess(B,nose,1,house,.105);
 for(const s of[1,-1]){const g0=K.roundPoly([[.04,.63],[.325,.63],[.325,.776],[.04,.776]],.016),gm=s>0?g0:K.mirrorU(g0);const g=K.patch({outline:gm,cell:.05,map:(u,h)=>{const p=nose(u,h);return[p[0],p[1],p[2]-.024]},out:()=>[0,0,1]});B.add('mesh',g,{uv:(x,h)=>[x*30,h*30],color:[.075,.077,.082]});
  const ring=K.densify(gm,.03,true),pts=ring.map(p=>{const v=nose(p[0],p[1]);return[v[0],v[1],v[2]-.012]});B.add('trim',K.tube(pts,.0075,6,true,.025),{color:lin('#c81d16'),surf:[.3,.35,1,1]});
  for(const h of[.667,.703,.739])B.add('trim',K.tube([.05,.18,.31].map(u=>{const v=nose(s*u,h);return[v[0],h,v[2]-.019]}),.0022,4),{color:[.09,.09,.095],surf:[.35,.7,1,1]});
  // divider between grille and lamps
  {const v=nose(s*.35,.703);B.add('trim',K.place(K.box(.016,.174,.03,.005),s*.35,.703,v[2]-.016),K.GLOSSBLK)}}
 const lamps=[];
 for(const s of[1,-1])for(const[x,r,n]of[[.648,.081,'O'],[.457,.073,'I']]){const v=nose(s*x,.703),z=v[2]-.02,id='hl'+n+(s>0?'L':'R');K.roundLamp(B,s*x,.703,z,r,{tag:id,cover:[.82,.85,.88]});lamps.push({id,p:[s*x,.703,z]})}
 // centre badge
 {const v=nose(0,.708);B.add('trim',K.place(K.box(.05,.182,.02,.006),0,.703,v[2]-.012),K.GLOSSBLK);B.add('trim',K.place(K.torus(.042,.006,8,28),0,.708,v[2]+.004),K.CHROME)}
 // bonnet leading-edge lip
 B.add('trim',K.tube(uline(36,.735).map(u=>{const p=nose(u,.8);return[p[0],p[1],p[2]+.002]}),.0065,6),{color:[.72,.71,.67],surf:[.35,.1,1,1]});

 // ── night-stage lamp pod
 K.lampPod(B,[-.318,-.108,.108,.318],.558,2.105,.087,[.78,.77,.72]);
 for(const x of[-.213,.213]){B.add('trim',K.rod([x,.48,2.04],[x,.558,2.05],.012),K.BLACK)}
 for(const x of[-.318,-.108,.108,.318])lamps.push({id:'pod',p:[x,.558,2.105]});

 // ── sills
 for(const s of[1,-1]){const zs=[];for(let i=0;i<=24;i++)zs.push(lerp(-.8,.81,i/24));const a=zs.map(z=>[s*(W(z,.217)+.001),.217,z]),b=zs.map(z=>[s*(W(z,.217)+.012),.198,z]),c=zs.map(z=>[s*(W(z,.217)-.004),.17,z]),d=zs.map(z=>[s*(W(z,.217)-.09),.16,z]);
  B.add('paint',K.ribbon(a,b,()=>[s,1,0]),{uv:sideUV,color:white,tag:'side'});B.add('paint',K.ribbon(b,c,()=>[s,-.2,0]),{uv:sideUV,color:[.85,.85,.85],tag:'side'});B.add('trim',K.ribbon(c,d,()=>[0,-1,0]),K.BLACK)}
 // underbody, sump guard
 B.add('trim',K.place(K.box(.86,.025,3.4),0,.2,0),{color:[.012,.012,.012],surf:[.8,.2,1,.35]});
 B.add('trim',K.place(K.box(.9,.012,.44,.004),0,.19,1.55,-.06),{color:[.24,.25,.26],surf:[.45,.9,1,.7]});
 for(const z of[1.62,-1.56])for(const s of[1,-1])B.add('trim',K.place(K.box(.4,.3,.24,.02),s*.3,.4,z+(z>0?.12:-.02)),{color:[.008,.008,.008],surf:[.9,0,1,.25]});

 // ── tail: vertical lamp clusters, rear bumper, exhaust, weighted flaps
 for(const s of[1,-1]){const seg=(h0,h1,color,grp,d=.016)=>{const ring=K.roundPoly([[.535,h0],[.705,h0],[.705,h1],[.535,h1]],.012),o=s>0?ring:K.mirrorU(ring);B.add('glow',K.patch({outline:o,cell:.035,map:(u,h)=>{const p=tail(u,h);return[p[0],p[1],p[2]-d]},out:()=>[0,0,-1]}),{color,aGrp:grp,tag:'tl'+(s>0?'L':'R')});
    const r=K.densify(o,.035,true),A2=r.map(p=>{const v=tail(p[0],p[1]);return[v[0],v[1],v[2]-d]}),B2=r.map(p=>tail(p[0],p[1]));B.add('glow',K.ribbon(A2,B2,(x,h)=>[x-s*.62,h-(h0+h1)/2,0],true),{color,aGrp:grp})};
  seg(.665,.772,[.42,.008,.006],1);seg(.779,.826,[.75,.76,.74],3);seg(.833,.918,[.9,.3,.012],2);
  const out=K.roundPoly([[.525,.655],[.715,.655],[.715,.928],[.525,.928]],.02),o=s>0?out:K.mirrorU(out),r=K.densify(o,.04,true),pts=r.map(p=>{const v=tail(p[0],p[1]);return[v[0],v[1],v[2]-.006]});B.add('trim',K.band(pts,pts.map(()=>[0,0,-1]),.018,.003,true),K.BLACK)}
 const bumpR=K.endShell({dir:-1,xF:.71,Lc:.19,zC:-1.738,zf:bumpZR,bow:.03,bowPow:2.6,W:(z,h)=>W(z,h)+.017,k1:.66,k2:.45});
 bumperPatch(bumpR,.9,.3,.628,'B',[],'bumperR',-1);
 for(const s of[1,-1]){const a=[],b=[];for(let i=0;i<=12;i++){const h=lerp(.3,.628,i/12),p=bumpR(s*.9,h);a.push(p);b.push([s*(W(p[2],h)-.004),h,p[2]+.012])}B.add('paint',K.ribbon(a,b,()=>[s,0,1]),{uv:sideUV,color:[.82,.82,.82],tag:'bumperR'})}
 {const us=uline(56,.9),a=us.map(u=>bumpR(u,.628)),b=us.map(u=>{const p=tail(u*.95,.632);return[p[0],p[1],p[2]+.006]});B.add('paint',K.ribbon(a,b,()=>[0,1,0]),{uv:(x,h,z)=>A.uv('B',x,.6,z),color:white,tag:'bumperR'});
  const c=us.map(u=>bumpR(u,.3)),d=c.map(p=>[p[0]*.93,p[1]-.012,p[2]+.11]);B.add('trim',K.ribbon(c,d,()=>[0,-1,0]),{...K.BLACK,tag:'bumperR'})}
 K.exhaust(B,.4,.262,-1.55,-1.91,.046);K.towEye(B,-.3,.31,-1.875);K.towEye(B,.62,.31,-1.86);
 const red=lin('#bb1c14');
 for(const s of[1,-1]){K.mudFlap(B,s*.79,.17,.78,.19,.19,red);K.mudFlap(B,s*.71,.2,-1.76,.23,.2,red,'bumperR')}

 // ── bonnet: louvres, pins
 const H=S.bonnet.H,grey=[.3,.3,.29];
 for(const s of[1,-1])K.louvres(B,H,s>0?.2:-.47,s>0?.47:-.2,.985,1.14,6,grey);
 K.louvres(B,H,-.2,.2,1.47,1.585,4,grey);
 K.pins(B,[[.56,H(.56,1.82),1.82],[-.56,H(-.56,1.82),1.82]]);
 // ── roof: intake flap, antennae, roof-edge spoiler on its two stalks
 {const roofH=z=>roofC(z);for(const s of[1,-1]){const x=s*.16,z=.17,h=roofH(z);const g=K.box(.17,.05,.17,.022);const p=g.attributes.position;for(let i=0;i<p.count;i++){const t=(p.getZ(i)+.085)/.17;p.setY(i,p.getY(i)*(.3+.7*t)+(t-1)*.012)}g.computeVertexNormals();B.add('trim',K.place(g,x,h+.017,z),{color:[.77,.76,.72],surf:[.3,.1,1,1]});B.add('trim',K.place(K.box(.13,.026,.008,.003),x,h+.022,z+.085),K.BLACK)}
  K.antenna(B,0,roofH(-.12),-.12,.55)}
 // spoiler: tilted blade, lettering on both faces
 {const span=1.08,ch=.108,tilt=-.92,yW=1.366,zW=-1.215;const face=(dir,row)=>{const nx=36,g=new THREE.PlaneGeometry(span,ch,nx,3);const p=g.attributes.position,uv=g.attributes.uv;for(let i=0;i<p.count;i++){const x=p.getX(i);p.setZ(i,.013*(1-(2*x/span)**8));const u=uv.getX(i),v=uv.getY(i);uv.setXY(i,(u*1024)/A.W,1-(2560+row*128+(1-v)*128)/A.H)}if(dir<0){g.rotateY(PI)}g.computeVertexNormals();return K.place(g,0,yW,zW,tilt)};
  B.add('paint',face(1,0),{color:white,uv:undefined});B.add('paint',face(-1,1),{color:white,uv:undefined});
  const c=Math.cos(tilt),sn=Math.sin(tilt),edge=(v,off)=>Array.from({length:25},(_,i)=>{const x=-span/2+span*i/24,t=.013*(1-(2*x/span)**8)*off;return[x,yW+v*ch*c-t*sn,zW+v*ch*sn+t*c]});
  for(const v of[.5,-.5])B.add('trim',K.tube(edge(v,1).map((p,i)=>p),.008,6),{color:[.75,.74,.7],surf:[.3,.1,1,1]});
  for(const s of[1,-1]){const x=s*(span/2+.008);const sh=new THREE.Shape();sh.moveTo(-1.08,1.3);sh.lineTo(-1.19,1.42);sh.lineTo(-1.27,1.388);sh.lineTo(-1.262,1.285);sh.lineTo(-1.18,1.29);const g=new THREE.ExtrudeGeometry(sh,{depth:.022,bevelEnabled:true,bevelSize:.006,bevelThickness:.006,bevelSegments:2});const p=g.attributes.position;for(let i=0;i<p.count;i++){const z=p.getX(i),h=p.getY(i),e=p.getZ(i);p.setXYZ(i,x+.011-e,h,z)}g.computeVertexNormals();B.add('trim',g,{color:[.79,.78,.74],surf:[.28,.1,1,1]})}}
 // ── mirrors, handles, fuel cap
 for(const s of[1,-1]){K.mirrorPod(B,s,.868,1.015,.66,[.012,.012,.013],[.77,.955,.69]);
  for(const[z,h]of[[-.11,.862],[-.9,.862]]){const x=W(z,h);B.add('trim',K.place(K.box(.024,.042,.135,.01),s*(x+.004),h,z),K.GLOSSBLK);B.add('trim',K.place(K.box(.008,.022,.08,.003),s*(x+.018),h+.004,z),K.BLACK)}}
 B.add('trim',K.place(K.cyl(.062,.066,.022,24),-(G.rx?W(-1.4,1.0)-.075:.7),1.02,-1.42,0,0,PI/2),K.CHROME);

 // ── cockpit
 const eye=[.36,1.13,-.14];
 K.cockpit(B,A,{x:.36,eyeH:eye[1],eyeZ:eye[2],floor:.29,wx:.7,fire:.93,back:-1.0,card:.91,cardZ0:.7,cardZ1:-.95,mirror:[1.255,.27],
  dash:[[.9,.935],[.62,.945],[.5,.925],[.475,.885],[.49,.74],[.56,.66],[.9,.62]],cluster:[.36,.9,.46,.36,.135],wheel:[.36,.865,.3,.168,.36],
  seat:[.16,.165,.175],shell:[.02,.02,.022],suit:[.62,.62,.6],helmet:[.78,.79,.8],helmet2:[.78,.79,.8],stripe:lin(RED),belt:lin('#b31c14'),cage:[.42,.43,.45],
  cagePts:{aFoot:[.66,.31,.82],aBend:[.675,.9,.66],aTop:[.56,1.262,.22],roofMid:[.57,1.29,-.12],bFoot:[.68,.31,-.46],bBend:[.68,.9,-.45],bTop:[.575,1.265,-.43],rear:[.52,.72,-1.34]}});

 // ── decals on glass: screen banner, crew names, grille badge
 const decal=K.canvasTex(1024,512,g=>{g.clearRect(0,0,1024,512);g.fillStyle=NAVY;g.fillRect(0,0,1024,104);g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';g.font='italic 900 72px "Arial Black","Microsoft YaHei"';g.fillText('LANCIA · 天山拉力',512,55,980);
  g.fillStyle='#fff';g.font='bold 54px "Microsoft YaHei",Arial';for(const[i,t]of['陆远  LU Y.','林芸  LIN Y.'].entries()){g.fillText(t,190,150+i*74,330);g.fillStyle='#d3261d';g.fillRect(8,128+i*74,30,22);g.fillStyle='#ffd400';g.fillRect(11,131+i*74,7,7);g.fillStyle='#fff'}
  // grille badge: shield and wheel
  g.save();g.translate(640,256);g.fillStyle='#e9ebee';g.beginPath();g.arc(0,0,120,0,7);g.fill();g.fillStyle='#0f3b8c';g.beginPath();g.arc(0,0,104,0,7);g.fill();g.strokeStyle='#fff';g.lineWidth=9;g.beginPath();g.arc(0,0,70,0,7);g.stroke();for(let i=0;i<4;i++){g.beginPath();g.moveTo(0,0);g.lineTo(Math.cos(i*PI/2)*70,Math.sin(i*PI/2)*70);g.stroke()}g.fillStyle='#fff';g.fillRect(-100,-24,200,48);g.fillStyle='#0f3b8c';g.font='900 42px "Arial Black"';g.fillText('LANCIA',0,3,190);g.restore();
  g.fillStyle='#d3261d';g.font='italic 900 92px "Arial Black"';g.fillText('HF',890,230);g.fillStyle='#e8e8e8';g.font='italic bold 52px Georgia';g.fillText('integrale',890,310)});
 const duv=(x0,y0,w,h)=>(u,v)=>[(x0+u*w)/1024,1-(y0+(1-v)*h)/512];
 const stick=(map,gx0,gx1,gy0,gy1,uvf,lift,n=24)=>{const g=K.patch({outline:[[gx0,gy0],[gx1,gy0],[gx1,gy1],[gx0,gy1]],cell:(gx1-gx0)/n,cellV:(gy1-gy0)/2,map:(a,b)=>{const p=map(a,b);return[p[0],p[1]+lift[1],p[2]+lift[2]]},out:()=>[lift[0],lift[1],lift[2]]}),dom=g.userData.dom;
  B.add('decal',g,{uv:(x,h,z,a,b,c,i)=>uvf((dom[i][0]-gx0)/(gx1-gx0),(dom[i][1]-gy0)/(gy1-gy0))})};
 {const half=G.wsX*.9;stick((a,b)=>G.wsMap(-a,b),-half,half,G.wsL-.112,G.wsL-.022,(u,v)=>duv(0,0,1024,104)(1-u,v),[0,.004,.004])}
 for(const s of[1,-1]){const map=(z,h)=>[s*(S.Gx(z,h)+.003),h,z];const g=K.patch({outline:[[-.64,1.155],[-.34,1.155],[-.34,1.225],[-.64,1.225]],cell:.05,map,out:()=>[s,0,0]}),dom=g.userData.dom;
  B.add('decal',g,{uv:(x,h,z,a,b,c,i)=>{const u=(dom[i][0]+.64)/.3,v=(dom[i][1]-1.155)/.07;return duv(0,s>0?115:189,380,70)(s>0?1-u:u,v)}})}
 {const v=nose(0,.708),g=new THREE.CircleGeometry(.038,32),uv=g.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,(520+uv.getX(i)*240)/1024,1-(136+(1-uv.getY(i))*240)/512);B.add('decal',K.place(g,0,.708,v[2]+.006),{})}
 {const v=nose(.19,.72),g=new THREE.PlaneGeometry(.13,.08),uv=g.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,(762+uv.getX(i)*256)/1024,1-(180+(1-uv.getY(i))*175)/512);B.add('decal',K.place(g,.19,.722,v[2]-.004),{})}

 livery(A,G);
 const PS={col:['#ff2f5e','#ffe500','#19c3ff'],wing:'POP! POP!',banner:'DELTA BOOM!',names:['LU Y.','LIN Y.'],
  side:[[.27,.575,'num',.66,.50,'7'],[-.5,.575,'bolt',.34,.42,'','#19c3ff','#ffffff',.1],[1.12,.80,'word',.50,.20,'ZOOM!','#19c3ff','#ffe500'],[-1.22,.83,'word',.52,.24,'POW!','#ffe500','#ff2f5e'],[.68,.47,'smile',.20,.20,'','#ffe500']],
  top:[[0,1.36,'word',1.02,.62,'WOW!'],[.52,1.78,'star',.24,.24,'','#ffe500','#ff2f5e'],[-.52,1.78,'bolt',.18,.26,'','#19c3ff','#ffffff'],[0,-.45,'num',.86,.74,'7','#19c3ff','#ffe500',1]],
  tail:[[0,.755,'plate',.50,.14,'POP-07'],[.40,.76,'target',.20,.20,'','#ff2f5e','#19c3ff'],[-.40,.76,'smile',.20,.20,'','#ffe500'],[.46,.47,'tag',.40,.12,'BANG!'],[-.46,.47,'tag',.40,.12,'BANG!','#19c3ff','#ffe500'],[0,.90,'tag',.62,.075,'EAT DUST!','#ff2f5e','#ffe500']],
  nose:[[0,.414,'plate',.34,.085,'POP-07'],[.60,.40,'star',.17,.17,'','#ffe500','#ff2f5e'],[-.60,.40,'star',.17,.17,'','#ffe500','#ff2f5e']]};
 return K.assemble(ctx,spec,B,A,{pop:()=>({paint:skinAtlas(new K.Atlas(q==='low'?.5:q==='medium'?.75:1),P=>livery(P,G),PS),decal:skinDecals(PS)}),axle:AXLE,zTail:-1.85,mud:0x6e5a40,decal,
  rim:{r:.221,color:[.8,.8,.77],rings:true,spokes:20,mid:.66,hub:.34,dish:.008,face:.72,cap:[.5,.51,.53],rough:.3,metal:.25,bolts:0},
  tyre:{brand:'TIANSHAN',size:'205/55 R16 CORSA'},caliper:lin('#c22014'),discR:.172,drop:DROP,
  look:{team:'LANCIA',names:['陆远','林芸'],logo:'天山 CORSE',logoBg:'#b31c14',logoFg:'#ffffff',suit:'#e2e1da',panel:'#16264f',ink:'#16264f',ink2:'#ffffff',stripes:['#c8281e','#3f8fc4','#16264f'],belt:'#16264f',cuff:'#16264f',glove:'#17181b',gloveBack:'#b31c14',gloveInk:'#ffffff',helmet:'#ecebe6',hStripes:['#c8281e','#16264f','#3f8fc4'],hInk:'#16264f',balaclava:'#e3e1da',web:'#a51a14',boot:'#c6c4bc'},
  steer:{pos:[.36,.865,.3,.168,.36],hub:lin('#caa13a'),mark:lin('#d3261d')},
  suit:[.62,.62,.6],eye,exhaust:[[.4,.262,-1.92]],headlights:[[.648,.703,1.99],[-.648,.703,1.99]],taillights:[[.62,.72,-1.85],[-.62,.72,-1.85]],hood:[0,1.2,.72],
  lamps,bumperF:{p:[.8,.46,1.93],side:1},bumperR:{p:[-.8,.5,-1.75],side:-1},
  gauge:{panel:'#c9cbc6',ink:'#ff9a2e'},cluster:[.36,.9,.46,.36,.135],
  wipers:{map:G.wsMap,pivots:[[-.37,.035,.5],[.07,.035,.53]]}})}

// ───────────────────────── livery: white with navy / sky blue / red sweeps ─────────────────────────
function smoothPath(pts,n=14){const out=[];for(let i=0;i<pts.length-1;i++){const p0=pts[Math.max(0,i-1)],p1=pts[i],p2=pts[i+1],p3=pts[Math.min(pts.length-1,i+2)];for(let k=0;k<n;k++){const t=k/n,t2=t*t,t3=t2*t;out.push(p1.map((v,j)=>.5*(2*v+(p2[j]-p0[j])*t+(2*p0[j]-5*v+4*p2[j]-p3[j])*t2+(3*v-p0[j]-3*p2[j]+p3[j])*t3)))}}out.push(pts[pts.length-1]);return out}
/** polygon of one stripe inside a swept band: path [[a,b,width],…], f0..f1 across the width (−.5 … .5) */
function stripe(path,f0,f1){const L=[],R=[];for(let i=0;i<path.length;i++){const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)];let tx=b[0]-a[0],ty=b[1]-a[1];const l=Math.hypot(tx,ty)||1;tx/=l;ty/=l;const p=path[i];L.push([p[0]-ty*p[2]*f0,p[1]+tx*p[2]*f0]);R.push([p[0]-ty*p[2]*f1,p[1]+tx*p[2]*f1])}return L.concat(R.reverse())}
const STRIPES=[[-.5,-.4,SKY],[-.34,-.19,NAVY],[-.15,-.055,SKY],[-.055,.13,NAVY],[.16,.5,RED]];
function livery(A,G){
 for(const n of['L','R','T','F','B'])A.fillChart(n,WHITE);
 const S=A.S,g=A.g;
 for(const n of['L','R']){const P=(z,h)=>[0,h,z],S2=STRIPES;
  // main sweep: front wing → along the doors → up over the rear quarter into the C pillar (path is in (z,h); travel rearwards, "+" = upper side)
  const path=smoothPath([[2.05,.715,.085],[1.45,.735,.105],[.75,.745,.13],[0,.735,.15],[-.6,.74,.185],[-1.05,.81,.23],[-1.33,.99,.27],[-1.54,1.2,.3],[-1.72,1.42,.3]]);
  for(const[f0,f1,c]of S2)A.poly(n,stripe(path,f0,f1).map(p=>P(p[0],p[1])),c);
  // shut lines
  A.seam(n,smoothPath([[.775,.935],[.79,.75],[.782,.45],[.75,.29],[.7,.265]],6).map(p=>P(p[0],p[1])));A.seam(n,[P(.7,.265),P(-.21,.265),P(-.232,.3),P(-.232,.95)]);
  A.seam(n,[P(-.252,.95),P(-.252,.3),P(-.275,.265),P(-.72,.265)]);A.seam(n,smoothPath([[-.72,.265],[-.755,.4],[-.76,.58],[-.84,.74],[-.98,.83],[-1.05,.87],[-1.08,.955]],6).map(p=>P(p[0],p[1])));
  A.seam(n,[P(-1.66,.3),P(-1.665,.6)]);A.seam(n,[P(.78,.925),P(1.86,.792)],.005);
  for(const z of[-.11,-.9]){A.at(n,[0,.862,z],c=>{c.fillStyle='rgba(20,22,28,.55)';c.beginPath();c.roundRect(-95,-42,190,84,28);c.fill()})}
  // door plate
  A.label(n,[0,.575,.27],.5,.33,'#f7f6f0','',INK,{r:.018,border:INK});A.label(n,[0,.705,.27],.47,.065,NAVY,'巴音布鲁克 RALLY','#fff',{size:.042});A.text(n,'7',[0,.545,.27],.24,{color:INK});A.text(n,'TIANSHAN MOUNTAIN STAGE',[0,.427,.27],.026,{color:RED,maxW:.45});
  // lozenge with our own emblem on the rear door
  A.at(n,[0,.575,-.5],c=>{c.fillStyle=RED;c.beginPath();c.arc(0,0,128,0,7);c.fill();c.fillStyle=NAVY;c.fillRect(-215,-64,430,128);c.strokeStyle='#fff';c.lineWidth=10;c.strokeRect(-204,-53,408,106)});A.text(n,'天山 CORSE',[0,.573,-.5],.07,{color:'#fff',maxW:.38,italic:true});
  // small technical partners on the front wing and sill (invented)
  [['NALATI','#111'],['KHAN TENGRI','#0c1a4c'],['YULDUZ','#d3261d'],['铁力买提','#111'],['DUKU G217','#0c1a4c']].forEach(([t,c],i)=>A.label(n,[0,.62-i*.052,.66],.19,.042,'#fff',t,c,{size:.028,border:c}));
  A.text(n,'integrale',[0,.245,-.4],.05,{color:INK,italic:true,font:'Georgia,serif',weight:700});A.text(n,'DELTA HF',[0,.245,.3],.045,{color:INK,italic:true});
  A.text(n,'GOMME TS',[0,.83,1.3],.045,{color:INK,italic:true,maxW:.4});
 }
 A.at('R',[0,1.02,-1.42],c=>{c.strokeStyle=INK;c.lineWidth=12;c.beginPath();c.arc(0,0,82,0,7);c.stroke()});
 // bonnet: two sweeps opening from the nose towards the screen pillars
 for(const s of[1,-1]){const path=smoothPath([[s*.34,2.06,.11],[s*.47,1.72,.14],[s*.6,1.36,.17],[s*.71,1.0,.19],[s*.78,.62,.2]]);
  for(const[f0,f1,c]of STRIPES)A.poly('T',stripe(path,-s*f1,-s*f0).map(p=>[p[0],0,p[1]]),c);
  A.seam('T',[[s*.735,0,1.9],[s*.752,0,.8]])}
 A.seam('T',[[-.735,0,1.905],[0,0,1.935],[.735,0,1.905]],.005);
 // bonnet emblem, lettering, event plate (read from the front)
 A.at('T',[0,0,1.33],c=>{c.strokeStyle=NAVY;c.lineWidth=22;c.beginPath();c.ellipse(0,0,185,128,0,0,7);c.stroke();c.lineWidth=7;c.beginPath();c.ellipse(0,0,152,102,0,0,7);c.stroke();c.fillStyle=WHITE;c.fillRect(-205,-36,410,72);c.fillStyle=NAVY;c.fillRect(-205,-44,410,9);c.fillRect(-205,35,410,9)});
 A.text('T','LANCIA',[0,0,1.33],.066,{color:NAVY,maxW:.4});
 A.label('T',[0,0,1.655],.36,.068,NAVY,'天山 CORSE','#fff',{size:.046,italic:true,r:.004});A.at('T',[0,0,1.79],c=>{c.fillStyle=RED;c.beginPath();c.ellipse(0,0,162,38,0,0,7);c.fill()});A.text('T','HF integrale',[0,0,1.79],.039,{color:'#fff',italic:true});
 A.label('T',[0,0,1.05],.34,.13,'#f7f6f0','',INK,{border:RED,r:.012});A.text('T','巴音布鲁克 RALLY',[0,0,1.02],.036,{color:INK,maxW:.31});A.text('T','№ 7',[0,0,1.075],.046,{color:RED});
 
 // roof
 A.at('T',[0,0,-.55],c=>{c.strokeStyle=NAVY;c.lineWidth=18;c.beginPath();c.arc(0,0,235,0,7);c.stroke();c.fillStyle=SKY;c.beginPath();c.moveTo(-190,90);c.lineTo(-40,-110);c.lineTo(30,-20);c.lineTo(80,-70);c.lineTo(190,90);c.closePath();c.fill();c.fillStyle=RED;c.fillRect(-190,96,380,30)});A.text('T','天山 7',[0,0,-.9],.11,{color:NAVY,right:[-1,0,0],down:[0,0,-1]});
 for(const[x0,c,w]of[[.5,SKY,.035],[.55,NAVY,.04],[.6,RED,.05]])for(const s of[1,-1])A.poly('T',[[s*x0,0,.3],[s*(x0+w),0,.3],[s*(x0+w),0,-1.25],[s*x0,0,-1.25]],c);
 // nose: wing tips carry the sweep, lettering under the lamps
 A.poly('F',[[-.95,.452,0],[.95,.452,0],[.95,.536,0],[-.95,.536,0]],'#141417');for(const n of['L','R'])A.poly(n,[[0,.452,1.75],[0,.536,1.75],[0,.536,2.2],[0,.452,2.2]],'#141417');
 for(const s of[1,-1]){for(const[h0,h1,c]of[[.79,.84,RED],[.768,.79,NAVY],[.75,.768,SKY]])A.poly('F',[[s*.755,h0-.02,0],[s*.93,h0,0],[s*.93,h1,0],[s*.755,h1-.02,0]],c);
  A.text('F','TIANSHAN TURBO',[s*.625,.57,0],.029,{color:INK,italic:true,maxW:.24});
  A.label('F',[s*.83,.39,0],.12,.048,'#fff','NALATI','#0c1a4c',{size:.03,border:'#0c1a4c'});A.label('F',[s*.83,.335,0],.12,.048,'#fff','YULDUZ','#d3261d',{size:.03,border:'#d3261d'});A.text('F','BAYAN',[s*.33,.262,0],.032,{color:RED,italic:true})}
 A.label('F',[0,.414,0],.26,.044,'#f4f4f4','新M·TS07',INK,{size:.032,border:INK,r:.005});
 // tail
 A.label('B',[0,.755,0],.46,.12,'#d9dadc','',INK,{border:'#555'});A.label('B',[0,.755,0],.4,.092,'#f4f4f4','新M·TS07',INK,{size:.062,border:INK});
 for(const s of[1,-1]){A.at('B',[s*.385,.755,0],c=>{c.fillStyle=NAVY;c.beginPath();c.arc(0,0,78,0,7);c.fill();c.strokeStyle=SKY;c.lineWidth=9;c.beginPath();c.arc(0,0,62,0,7);c.stroke();c.fillStyle=RED;c.fillRect(-72,-16,144,32)});A.text('B','天山',[s*.385,.755,0],.028,{color:'#fff'});
  A.text('B','GOMME TS',[s*.46,.47,0],.075,{color:INK,italic:true,maxW:.4});A.label('B',[s*.35,.885,0],.27,.052,RED,'天山 CORSE','#fff',{size:.034,italic:true})}
 A.seam('B',[[-.51,.93,0],[-.51,.655,0],[-.46,.635,0],[.46,.635,0],[.51,.655,0],[.51,.93,0]]);
 // spoiler lettering (two faces)
 for(const row of[0,1]){g.save();g.fillStyle=WHITE;g.fillRect(0,2560+row*128,1024,128);g.fillStyle=INK;g.textAlign='center';g.textBaseline='middle';g.font='900 82px "Arial Black","Microsoft YaHei"';g.fillText('巴音布鲁克 RALLY',512,2560+row*128+66,940);g.restore()}
}
