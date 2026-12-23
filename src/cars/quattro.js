// Audi Sport quattro S1 E2 (Group B, 1985) — modelled from ref/quattro_0…6.
// Design frame: x left, h height above road, z forward with 0 at mid wheelbase. Axles ±1.112, nose +2.08, tail −1.98.
import * as THREE from 'three';
import * as K from './kitb.js';
import{skinAtlas,skinDecals}from'./popskin.js';
const {curve,smooth,lerp,clamp,PI,lin}=K;

const WHITE='#e9e7e1',YEL='#eda40c',INK='#0b0b0e',RED='#c4161c',GREY='#6b6d70',DARK='#26272b';
const HW=.32,AXLE=1.112,FLARE=.128,RI=.352,DROP=0,FH=.772;

const wz=curve([[-2.0,.775],[-1.6,.796],[-1.0,.806],[0,.808],[1.0,.804],[1.6,.796],[2.0,.782]]);
const wh=curve([[.17,-.04],[.25,-.012],[.36,0],[.6,0],[.7,-.003],[.78,-.012],[.86,-.03],[.94,-.058],[1.0,-.085]]);
const W=(z,h)=>wz(z)+wh(h);
const hT=curve([[-2.05,.958],[-1.6,.957],[-1.0,.944],[-.2,.926],[.5,.914],[.9,.9],[1.3,.876],[1.7,.846],[2.0,.82]]);
const sill=()=>.21,hb=z=>hT(z)+.02;
const hr=curve([[-1.0,1.235],[-.8,1.262],[-.4,1.28],[0,1.276],[.22,1.256],[.36,1.228]]);
const roofC=curve([[-1.0,1.285],[-.75,1.32],[-.35,1.342],[0,1.336],[.24,1.312],[.42,1.28]]);
const ws={zc0:.9,hc0:.962,ze0:.76,zc1:.31,hc1:1.31,ze1:.22,bz:.014,bh:.01};
const rw={zc0:-1.52,hc0:1.0,ze0:-1.4,zc1:-.93,hc1:1.29,ze1:-.86,bz:-.014,bh:.014};
const noseZ=curve([[.4,1.94],[.58,1.955],[.72,1.955],[.8,1.935],[.83,1.91]]);
const tailZ=curve([[.3,-1.9],[.5,-1.945],[.75,-1.945],[.9,-1.925],[.97,-1.9]]);
const NXF=.7,NLC=.18,NZC=1.8,TXF=.69,TLC=.16,TZC=-1.8;
const noseTop=a=>a<NXF?.826:lerp(.826,hT(NZC),smooth(NXF,NXF+NLC,a));
const tailTop=a=>a<TXF?.97:lerp(.97,hT(TZC),smooth(TXF,TXF+TLC,a));
// the front apron leans forward to a sharp splitter lip
const apronZ=curve([[.155,2.085],[.2,2.082],[.32,2.05],[.46,2.005],[.51,1.985]]);
const WINDOWS=[
 {pts:[[.545,hb(.545)+.018],[-.42,hb(-.42)+.018],[-.42,1.232],[.2,1.214]],r:.045,seal:.022},
 {pts:[[-.49,hb(-.49)+.018],[-1.16,hb(-1.16)+.03],[-.86,1.198],[-.49,1.23]],r:.045,seal:.022}];
const yc=curve([[.7,.985],[.9,.975],[1.2,.95],[1.5,.918],[1.75,.882],[1.9,.85],[2.0,.82]]);
const bonnetY=(x,z)=>{const e=hT(Math.min(z,1.9))+.016,c=yc(z),u=Math.min(1.06,Math.abs(x)/.79);return c-Math.max(0,c-e)*u**3.2+.012*smooth(.33,.28,Math.abs(x))*smooth(.9,1.1,z)};
const deckY=curve([[-2.1,.968],[-1.95,.985],[-1.7,1.0],[-1.45,1.004]]);
// slab-sided box flares; the front one runs right into the apron, the rear one ends in the radiator outlet
const FF=[[1.985,.2],[1.965,.5],[1.905,.72],[1.76,.79],[.72,.8],[.61,.74],[.575,.56],[.56,.2]];
const RF=[[-.555,.2],[-.57,.5],[-.6,.7],[-.67,.8],[-1.72,.81],[-1.82,.76],[-1.86,.55],[-1.865,.2]];

export function build(ctx,spec){
 const q=ctx.quality,B=new K.Bins(),A=new K.Atlas(q==='low'?.5:q==='medium'?.75:1);
 const house=K.roundPoly([[-.8,.548],[.8,.548],[.8,.8],[-.8,.8]],.02);
 const vent=K.roundPoly([[.045,.6],[.47,.6],[.47,.772],[.045,.772]],.045);
 const P={W,hT,sill,zCF:NZC,zCR:TZC,cell:q==='low'?.055:q==='medium'?.043:.034,
  nose:{xF:NXF,Lc:NLC,zf:noseZ,bow:.03,bowPow:3,hTop:noseTop,hBot:()=>.44,holes:[house]},
  tail:{xF:TXF,Lc:TLC,zf:tailZ,bow:.022,bowPow:3,hTop:tailTop,hBot:()=>.27,holes:[vent,K.mirrorU(vent)]},
  arches:[{z:AXLE,h:HW,R:RI+.022},{z:-AXLE,h:HW,R:RI+.022}],
  bonnet:{yC:bonnetY,R:.055,baseR:.2},deck:{yC:(x,z)=>deckY(z)-.014*(x/.75)**2,R:.045,baseR:.08},
  green:{xB:z=>W(z,hT(z))-.045,hb,tum:.36,curv:.18,hr,roofC,ws,rw,pow:2.8},
  windows:WINDOWS,rearGlass:{u0:.87,v0:.08,u1:.84,v1:.92},drip:lin('#c9c7c0')};
 const S=K.bodywork(B,A,P),G=K.glasshouse(B,A,S,P),H=S.bonnet.H;
 const sideUV=(x,h,z)=>A.uv(x>=0?'L':'R',x,h,z),white=[1,1,1],nose=S.nose,tail=S.tail;

 // ── box flares: flat faces with a tight shoulder
 const bulge=(d,z,h)=>{const t=clamp(d/.045,0,1);return Math.max(.0016,FLARE*(1-(1-t)**2.4)*(1-.10*smooth(.45,.78,h)))};
 const FW=(z,h)=>W(z,h)+FLARE*(1-.10*smooth(.45,.78,h));
 for(const[outer,zw]of[[FF,AXLE],[RF,-AXLE]]){const arch=K.archPts(zw,HW,RI,.2,48).reverse();for(const s of[1,-1])B.add('paint',K.flare(outer,arch,{s,W,bulge,ramp:.045,rest:3,n:q==='low'?56:110}),{uv:sideUV,color:K.ao,tag:'side'})}
 for(const z of[AXLE,-AXLE])K.archTrim(B,A,S,{z,h:HW,R:RI},FW,sill,{liner:.14,xIn:.42});
 // strake over the front wheel and the louvre in front of the door
 for(const s of[1,-1]){const zs=[];for(let i=0;i<=22;i++)zs.push(lerp(1.86,.66,i/22));const hS=z=>.768-.2*smooth(1.46,1.9,z);const a=zs.map(z=>[s*(FW(z,hS(z))-.004),hS(z)+.008,z]),b=zs.map(z=>[s*(FW(z,hS(z))+.03),hS(z)+.002,z]),c=zs.map(z=>[s*(FW(z,hS(z))-.002),hS(z)-.01,z]);
  B.add('trim',K.ribbon(a,b,()=>[0,1,0]),{color:[.52,.53,.54],surf:[.38,.55,1,1]});B.add('trim',K.ribbon(b,c,()=>[0,-1,0]),{color:[.3,.31,.32],surf:[.45,.5,1,1]})}
 // intakes: black mesh on the leading edge of the rear flare, and outlets on its rear face
 for(const s of[1,-1]){
  {const g=K.patch({outline:K.roundPoly([[-.578,.27],[-.66,.27],[-.676,.755],[-.6,.755]],.014),cell:.05,map:(z,h)=>[s*(W(z,h)+bulge(Math.max(0,(-.57-z)*.9),z,h)+.006),h,z],out:()=>[s,0,1]});B.add('trim',g,{color:[.007,.007,.008],surf:[.8,.1,1,.5]});
   for(let i=0;i<17;i++){const h=.285+i*.0285;B.add('trim',K.rod([s*(W(-.585,h)+bulge(.015,-.585,h)+.01),h,-.585],[s*(W(-.665,h)+bulge(.085,-.665,h)+.01),h,-.665],.0038,5),{color:[.05,.05,.053],surf:[.5,.4,1,1]})}}
  {const o=[];for(const h of[.24,.34,.44,.54,.64,.72])o.push(h);const a=o.map(h=>[s*(W(-1.862,h)+.012),h,-1.868]),b=o.map(h=>[s*(FW(-1.85,h)-.012),h,-1.862+.0]);const g=K.ribbon(a,b,()=>[0,0,-1]);B.add('trim',g,{color:[.008,.008,.009],surf:[.8,.1,1,.5]});
   for(let i=0;i<18;i++){const h=.25+i*.0265;B.add('trim',K.rod([a[0][0],h,-1.875],[b[0][0],h,-1.87],.0035,5),{color:[.055,.055,.058],surf:[.5,.4,1,1]})}
   const fr=[[a[0][0],.235],[b[0][0],.235],[b[5][0],.725],[a[5][0],.725]].map(p=>[p[0],p[1],-1.876]);B.add('trim',K.tube(K.densify(fr,.05,true),.008,6,true,.05),K.BLACK)}}

 // ── one-piece front apron, full width over the flares
 const ap=K.endShell({dir:1,xF:.72,Lc:.27,zC:1.73,zf:apronZ,bow:.03,bowPow:3,W:(z,h)=>FW(z,h)+.004,k1:.72,k2:.42});
 const AU=.985,uline=(n,U)=>Array.from({length:n+1},(_,i)=>-U+2*U*i/n);
 {const US=.925,shade=(x,h)=>{const k=.72+.28*smooth(.15,.3,h);return[k,k,k]};const outline=[...uline(72,US).map(u=>[u,.158]),...uline(72,US).reverse().map(u=>[u,.512])],g=K.patch({outline,cell:q==='low'?.05:.027,map:ap,out:(x,h)=>[x,(h-.3)*.6,1]}),dom=g.userData.dom;B.add('paint',g,{color:shade,uv:(x,h,z,a,b,c,i)=>A.uv('F',dom[i][0],h,z),tag:'bumperF'});
  // round the corner the apron takes the graphics of the car's flank
  for(const s of[1,-1]){const o=[[US,.158],[AU,.158],[AU,.512],[US,.512]].map(p=>[p[0]*s,p[1]]);B.add('paint',K.patch({outline:o,cell:.02,cellV:.03,map:ap,out:()=>[s,0,.5]}),{color:shade,uv:sideUV,tag:'side'})}
  const top=uline(72,AU),a=top.map(u=>ap(u,.512)),b=top.map(u=>{const p=nose(clamp(u*.92,-.88,.88),.545);return[p[0],.548,p[2]-.02]});B.add('paint',K.ribbon(a,b,()=>[0,1,.15]),{uv:(x,h,z)=>A.uv('F',x,.503,z),color:white,tag:'bumperF'});
  const c=top.map(u=>ap(u,.158)),lip=c.map(p=>[p[0]*1.012,p[1]-.012,p[2]+.018]),d=c.map(p=>[p[0]*.93,p[1]-.006,p[2]-.2]);B.add('trim',K.ribbon(c,lip,()=>[0,1,0]),{...K.BLACK,tag:'bumperF'});B.add('trim',K.ribbon(lip,d,()=>[0,-1,0]),{...K.BLACK,tag:'bumperF'});
  for(const u of[-.9,-.66,-.4,-.13,.13,.4,.66,.9])for(const h of[.19,.485]){const p=ap(u,h);B.add('trim',K.place(K.cyl(.0075,.0075,.006,8),p[0],p[1],p[2]+.001,PI/2),{color:[.3,.3,.31],surf:[.35,.9,1,1],tag:'bumperF'})}}
 // closing face between the leading edge of the flare and the corner of the nose
 {const fz=curve([[.2,1.985],[.5,1.965],[.72,1.905],[.785,1.79]]);for(const s of[1,-1]){const a=[],b=[];for(let i=0;i<=14;i++){const h=lerp(.49,.785,i/14),z=fz(h),p=nose(s*(NXF+NLC*.62),h);a.push([s*(W(z,h)+.0016),h,z]);b.push([p[0],h,p[2]-.003])}
  B.add('paint',K.ribbon(a,b,()=>[s*.2,.3,1]),{uv:sideUV,color:[.97,.97,.97],tag:'side'})}}

 // ── black grille panel, rectangular headlamps, rings badge
 K.recess(B,nose,1,house,.09);
 for(let i=0;i<9;i++){const h=.572+i*.0262;B.add('trim',K.tube(uline(24,.45).map(u=>{const p=nose(u,h);return[p[0],h,p[2]-.03]}),.0062,5),{color:[.02,.02,.022],surf:[.35,.2,1,1]})}
 for(const x of[-.3,-.15,0,.15,.3]){const v=nose(x,.68);B.add('trim',K.place(K.box(.006,.24,.012),x,.674,v[2]-.036),K.BLACK)}
 {const v=nose(0,.69);for(let i=0;i<4;i++)B.add('trim',K.place(K.torus(.036,.0052,6,24),(i-1.5)*.05,.69,v[2]-.008),K.CHROME)}
 const lamps=[];
 for(const s of[1,-1]){const o0=K.roundPoly([[.5,.592],[.782,.592],[.782,.772],[.5,.772]],.016),o=s>0?o0:K.mirrorU(o0),i0=K.roundPoly([[.52,.612],[.762,.612],[.762,.752],[.52,.752]],.012),inr=s>0?i0:K.mirrorU(i0),id='hlO'+(s>0?'L':'R');
  B.add('trim',K.patch({outline:o,holes:[inr],cell:.05,map:(u,h)=>{const p=nose(u,h);return[p[0],p[1],p[2]-.004]},out:()=>[0,0,1]}),K.GLOSSBLK);
  const bowl=K.patch({outline:inr,cell:.02,map:(u,h)=>{const p=nose(u,h),ex=(Math.abs(u)-.641)/.125,ey=(h-.682)/.075,r2=Math.min(1,ex*ex+ey*ey);return[p[0],p[1],p[2]-.02-.055*(1-r2)]},out:()=>[0,0,1]});B.add('glow',bowl,{color:[.8,.82,.84],aGrp:0,tag:id+'R'});
  const c=nose(s*.641,.682);B.add('glow',K.place(K.ball(.018,10,8),c[0],.682,c[2]-.045),{color:[1,.93,.74],aGrp:0,tag:id+'R'});
  B.add('lens',K.patch({outline:inr,cell:.03,map:(u,h)=>{const p=nose(u,h);return[p[0],p[1],p[2]-.002]},out:()=>[0,0,1]}),{color:[.78,.83,.88],tag:id+'L'});
  for(let i=0;i<13;i++){const u=s*(.532+i*.0183),p=nose(u,.68);B.add('lens',K.place(K.box(.0035,.13,.004),p[0],.682,p[2]-.001),{color:[.8,.85,.9],tag:id+'L'})}
  lamps.push({id,p:[c[0],.682,c[2]]});
  // indicators under the headlamps
  const nd0=K.roundPoly([[.6,.553],[.79,.553],[.79,.586],[.6,.586]],.008),nd=s>0?nd0:K.mirrorU(nd0);B.add('glow',K.patch({outline:nd,cell:.03,map:(u,h)=>{const p=nose(u,h);return[p[0],p[1],p[2]+.004]},out:()=>[0,0,1]}),{color:[.95,.3,.012],aGrp:2,tag:'bumperF'})}
 // the six night lamps: two large upper ones, two pairs below on a bar
 for(const[x,h,z,r]of[[.335,.706,2.03,.112],[.262,.492,2.1,.1],[.492,.492,2.085,.1]])for(const s of[1,-1]){const can=[[.001,-.095],[r*.55,-.09],[r*.9,-.055],[r*1.07,-.012],[r*1.09,.006],[r*1.01,.011]];B.add('trim',K.place(K.lathe(can,30),s*x,h,z),{...K.GLOSSBLK,tag:'pod'});K.roundLamp(B,s*x,h,z,r,{tag:'pod'});B.add('trim',K.rod([s*x,h-.02,z-.08],[s*x,h-.06,z-.2],.012),K.BLACK);
  B.add('trim',K.place(K.torus(r*1.05,.0055,5,24),s*x,h,z+.008),{...K.BLACK,tag:'pod'});lamps.push({id:'pod',p:[s*x,h,z]})}
 B.add('trim',K.rod([-.6,.385,1.985],[.6,.385,1.985],.014),K.BLACK);
 for(const x of[-.55,.55])K.towEye(B,x,.2,2.09);

 // ── bonnet: twin vents, gills beside the screen, pins
 for(const s of[1,-1]){K.louvres(B,H,s>0?.1:-.42,s>0?.42:-.1,1.28,1.47,6,[.05,.05,.053]);K.louvres(B,H,s>0?.45:-.66,s>0?.66:-.45,.99,1.1,3,[.6,.59,.56]);
  const p=[s*.6,H(s*.6,1.74),1.74];K.pins(B,[p]);B.add('trim',K.place(K.box(.2,.012,.11,.004),s*.38,H(s*.38,1.68)+.006,1.68),{color:[.03,.03,.032],surf:[.6,.3,1,1]})}

 // ── wide running boards between the flares
 for(const s of[1,-1]){const zs=[];for(let i=0;i<=20;i++)zs.push(lerp(-.6,.6,i/20));const a=zs.map(z=>[s*(W(z,.262)+.001),.262,z]),b=zs.map(z=>[s*(W(z,.23)+FLARE-.01),.226,z]),c=zs.map(z=>[s*(W(z,.23)+FLARE-.016),.168,z]),d=zs.map(z=>[s*(W(z,.2)-.09),.158,z]);
  B.add('paint',K.ribbon(a,b,()=>[s*.3,1,0]),{uv:(x,h,z)=>A.uv(s>0?'L':'R',x,.225,z),color:[.95,.95,.95],tag:'side'});B.add('paint',K.ribbon(b,c,()=>[s,-.1,0]),{uv:(x,h,z)=>A.uv(s>0?'L':'R',x,.215,z),color:[.8,.8,.8],tag:'side'});B.add('trim',K.ribbon(c,d,()=>[0,-1,0]),K.BLACK)}
 B.add('trim',K.place(K.box(.95,.025,3.3),0,.185,0),{color:[.012,.012,.012],surf:[.8,.2,1,.35]});B.add('trim',K.place(K.box(1.0,.012,.34,.004),0,.172,1.55,-.04),{color:[.24,.25,.26],surf:[.45,.9,1,.7]});
 for(const z of[1.55,-1.6])for(const s of[1,-1])B.add('trim',K.place(K.box(.4,.3,.24,.02),s*.3,.38,z+(z>0?.1:-.02)),{color:[.008,.008,.008],surf:[.9,0,1,.25]});

 // ── tail: smoked lamps, twin radiator grilles, perforated valance, exhaust
 for(const s of[1,-1]){const v=s>0?vent:K.mirrorU(vent);K.recess(B,tail,-1,v,.07,[.006,.006,.007]);for(let i=0;i<8;i++){const h=.618+i*.0195;B.add('trim',K.tube([.055,.16,.26,.36,.46].map(u=>{const p=tail(s*u,h);return[p[0],h,p[2]+.012]}),.0045,5),{color:[.035,.035,.037],surf:[.4,.3,1,1]})}
  {const r=K.densify(v,.03,true).map(p=>{const w=tail(p[0],p[1]);return[w[0],w[1],w[2]-.001]});B.add('trim',K.tube(r,.0075,6,true,.03),K.BLACK)}
  const seg=(u0,u1,h0,h1,color,grp)=>{const ring=K.roundPoly([[u0,h0],[u1,h0],[u1,h1],[u0,h1]],.01),o=s>0?ring:K.mirrorU(ring);B.add('glow',K.patch({outline:o,cell:.03,map:(u,h)=>{const p=tail(u,h);return[p[0]+(Math.abs(u)>TXF?s*.004:0),p[1],p[2]-.008]},out:()=>[0,0,-1]}),{color,aGrp:grp,tag:'tl'+(s>0?'L':'R')})};
  seg(.535,.79,.6,.685,[.16,.008,.008],1);seg(.535,.655,.692,.782,[.2,.2,.2],3);seg(.662,.79,.692,.782,[.3,.09,.012],2);
  const out=K.roundPoly([[.525,.59],[.8,.59],[.8,.792],[.525,.792]],.014),o=s>0?out:K.mirrorU(out),r=K.densify(o,.03,true),pts=r.map(p=>{const w=tail(p[0],p[1]);return[w[0]+(Math.abs(p[0])>TXF?s*.005:0),w[1],w[2]-.009]});B.add('trim',K.band(pts,pts.map(p=>[Math.abs(p[0])>.72?s*.8:0,0,-1]),.013,.003,true),K.BLACK)}
 // valance panel standing proud of the tail, with the aluminium mesh strip
 {const val=K.endShell({dir:-1,xF:.72,Lc:.16,zC:-1.82,zf:curve([[.25,-1.93],[.3,-1.985],[.5,-1.995],[.55,-1.97]]),bow:.022,bowPow:3,W:(z,h)=>W(z,h)+.012});const us=uline(56,.86),g=K.patch({outline:[...us.map(u=>[u,.255]),...us.slice().reverse().map(u=>[u,.55])],cell:.032,map:val,out:(x,h)=>[x,(h-.4)*.4,-1]}),dom=g.userData.dom;B.add('paint',g,{color:K.ao,uv:(x,h,z,a,b,c,i)=>A.uv('B',dom[i][0],h,z),tag:'bumperR'});
  const a=us.map(u=>val(u,.55)),b=us.map(u=>{const p=tail(u*.97,.556);return[p[0],p[1],p[2]+.004]});B.add('paint',K.ribbon(a,b,()=>[0,1,0]),{uv:(x,h,z)=>A.uv('B',x,.54,z),color:white,tag:'bumperR'});const c=us.map(u=>val(u,.255)),d=c.map(p=>[p[0]*.95,p[1]-.01,p[2]+.14]);B.add('trim',K.ribbon(c,d,()=>[0,-1,0]),{...K.BLACK,tag:'bumperR'});
  const strip=K.roundPoly([[-.6,.415],[.6,.415],[.6,.49],[-.6,.49]],.008);B.add('trim',K.patch({outline:strip,cell:.05,map:(u,h)=>{const p=val(u,h);return[p[0],p[1],p[2]-.002]},out:()=>[0,0,-1]}),{color:[.03,.03,.03],surf:[.7,.2,1,1],tag:'bumperR'});B.add('mesh',K.patch({outline:strip,cell:.05,map:(u,h)=>{const p=val(u,h);return[p[0],p[1],p[2]-.005]},out:()=>[0,0,-1]}),{uv:(x,h)=>[x*46,h*46],color:[.62,.63,.64],tag:'bumperR'})}
 K.exhaust(B,.3,.215,-1.5,-2.04,.056);K.towEye(B,-.35,.25,-2.0);
 for(const s of[1,-1]){K.mudFlap(B,s*.84,.165,.6,.22,.2,[.012,.012,.013]);K.mudFlap(B,s*.8,.16,-1.66,.3,.24,[.012,.012,.013],'bumperR')}

 // ── the big one: full-width bi-plane wing on swan end plates growing out of the deck corners
 {const span=1.62,sec=(z0,h0,ch,cam,th,ang)=>{const T=[],U=[];for(let i=0;i<=16;i++){const t=i/16,y=-cam*4*t*(1-t),k=th*(1.48*Math.sqrt(t)-.63*t-1.758*t*t+1.4215*t**3-.5075*t**4),x=t*ch,c=Math.cos(ang),s=Math.sin(ang),R=(u,v)=>[z0-(u*c-v*s),h0+u*s+v*c];T.push(R(x,y+k));U.push(R(x,y-k))}return[T,U]};
  const blade=(sp,def,row)=>{const[tp,bt]=sec(...def);for(const[pr,dir]of[[tp,1],[bt,-1]]){const rows=[];for(let i=0;i<=28;i++){const x=-sp/2+sp*i/28;rows.push(pr.map(p=>[x,p[1],p[0]]))}
    B.add('paint',K.gridSurface(rows,()=>[0,dir,0]),{color:white,uv:(x,h,z)=>{const f=clamp((def[0]-z)/def[2],.02,.98);return[((.5-x/sp)*1024)/A.W,1-(2560+row*128+(dir<0?1-f:f)*128)/A.H]}})}
   // rivet line
   for(let i=0;i<9;i++){const x=-sp/2+sp*(i+.5)/9;B.add('trim',K.place(K.cyl(.006,.006,.004,8),x,tp[4][1]+.001,tp[4][0]),{color:[.4,.4,.41],surf:[.35,.8,1,1]})}};
  blade(span,[-1.78,1.225,.30,.035,.055,.30],0);blade(span*.94,[-1.70,1.115,.2,.02,.04,.10],1);
  for(const s of[1,-1]){const sh=new THREE.Shape();sh.moveTo(-1.5,.97);sh.lineTo(-1.6,1.03);sh.lineTo(-1.69,1.17);sh.quadraticCurveTo(-1.71,1.31,-1.79,1.325);sh.lineTo(-2.02,1.4);sh.quadraticCurveTo(-2.13,1.405,-2.135,1.32);sh.quadraticCurveTo(-2.125,1.22,-2.03,1.17);sh.lineTo(-1.99,1.08);sh.lineTo(-1.93,.965);const g=new THREE.ExtrudeGeometry(sh,{depth:.02,bevelEnabled:true,bevelSize:.005,bevelThickness:.005,bevelSegments:2,curveSegments:10});const p=g.attributes.position;
   for(let i=0;i<p.count;i++){const z=p.getX(i),h=p.getY(i),e=p.getZ(i);p.setXYZ(i,s*lerp(.74,span/2,smooth(.98,1.2,h))+(e-.01),h,z)}B.add('trim',outward(g),{color:[.76,.75,.71],surf:[.3,.1,1,1]})}}
 // ── roof antenna, mirrors, handles, fuel filler
 K.antenna(B,.28,roofC(-.5),-.5,.55);
 for(const s of[1,-1]){K.mirrorPod(B,s,.9,1.0,.6,[.012,.012,.013],[.78,.94,.62]);const x=W(-.36,.82);B.add('trim',K.place(K.box(.022,.04,.15,.01),s*(x+.004),.82,-.36),K.GLOSSBLK)}
 B.add('trim',K.place(K.cyl(.055,.06,.02,24),-(W(-1.62,.88)+.002),.88,-1.62,0,0,PI/2),K.CHROME);
 // side gills on the C-pillar base
 for(const s of[1,-1])for(let i=0;i<9;i++){const z=-1.27-i*.03;B.add('trim',K.place(K.box(.012,.05,.012,.003),s*(W(z,.915)+.002),.915,z,0,0,s*.35),K.BLACK)}

 const eye=[.36,1.1,-.16];
 K.cockpit(B,A,{x:.36,eyeH:eye[1],eyeZ:eye[2],floor:.27,wx:.7,fire:.92,back:-1.08,card:.9,cardZ0:.62,cardZ1:-.95,mirror:[1.232,.27],
  dash:[[.88,.93],[.6,.935],[.48,.915],[.455,.87],[.47,.72],[.55,.64],[.88,.6]],cluster:[.36,.888,.43,.36,.13],wheel:[.36,.85,.28,.172,.36],
  seat:[.05,.05,.055],shell:[.02,.02,.022],suit:lin('#e6e3da'),helmet:[.78,.78,.77],helmet2:lin('#d99a10'),stripe:lin(RED),belt:lin('#c4161c'),cage:[.42,.43,.45],
  cagePts:{aFoot:[.66,.29,.84],aBend:[.67,.88,.66],aTop:[.5,1.232,.2],roofMid:[.5,1.24,-.14],bFoot:[.68,.29,-.48],bBend:[.67,.88,-.46],bTop:[.49,1.192,-.44],rear:[.5,.68,-1.42]}});

 const decal=K.canvasTex(1024,512,g=>{g.clearRect(0,0,1024,512);g.fillStyle=INK;g.fillRect(0,0,1024,104);g.fillStyle='#fff';g.textAlign='center';g.textBaseline='middle';g.font='900 78px "Arial Black","Microsoft YaHei"';g.fillText('Audi quattro · 天山',512,55,940);
  g.fillStyle='#fff';g.font='bold 54px "Microsoft YaHei",Arial';for(const[i,t]of['马骁  MA X.','古丽  GULI.'].entries()){g.fillText(t,190,150+i*74,330);g.fillStyle='#d3261d';g.fillRect(8,128+i*74,30,22);g.fillStyle='#ffd400';g.fillRect(11,131+i*74,7,7);g.fillStyle='#fff'}});
 const duv=(x0,y0,w,h)=>(u,v)=>[(x0+u*w)/1024,1-(y0+(1-v)*h)/512];
 {const half=G.wsX*.9,g=K.patch({outline:[[-half,G.wsL-.105],[half,G.wsL-.105],[half,G.wsL-.02],[-half,G.wsL-.02]],cell:half/12,cellV:.05,map:(a,b)=>{const p=G.wsMap(-a,b);return[p[0],p[1]+.004,p[2]+.004]},out:()=>[0,1,1]}),dom=g.userData.dom,f=duv(0,0,1024,104);B.add('decal',g,{uv:(x,h,z,a,b,c,i)=>f(1-(dom[i][0]+half)/(2*half),(dom[i][1]-G.wsL+.105)/.085)})}
 for(const s of[1,-1]){const map=(z,h)=>[s*(S.Gx(z,h)+.003),h,z],g=K.patch({outline:[[-.88,1.1],[-.55,1.1],[-.55,1.175],[-.88,1.175]],cell:.05,map,out:()=>[s,0,0]}),dom=g.userData.dom;B.add('decal',g,{uv:(x,h,z,a,b,c,i)=>{const u=(dom[i][0]+.88)/.33,v=(dom[i][1]-1.1)/.075;return duv(0,s>0?115:189,380,70)(s>0?1-u:u,v)}})}

 livery(A);
 const PS={col:['#7a3cff','#ffd21c','#ff2f5e'],wing:'WILD! WILD!',banner:'FOUR ON FIRE!',names:['MA X.','GULI'],
  side:[[.08,.575,'num',.62,.50,'5'],[-.38,.55,'target',.28,.28,'','#ff2f5e','#7a3cff'],[1.05,.80,'word',.50,.20,'SKRRT!','#ff2f5e','#ffd21c'],[-1.2,.80,'word',.52,.24,'GRRR!'],[-1.66,.49,'crown',.24,.18,'','#ffd21c','#ff2f5e']],
  top:[[-.30,1.25,'word',.80,.60,'BAM!','#ff2f5e','#ffd21c'],[.42,1.62,'crown',.40,.28,'','#ffd21c','#7a3cff'],[0,-.4,'num',.84,.74,'5','#7a3cff','#ffd21c',1],[0,-1.72,'word',.84,.24,'CATCH ME!','#ff2f5e','#ffd21c',1]],
  tail:[[-.30,.905,'plate',.46,.11,'POP-05'],[.30,.905,'tag',.40,.10,'BYE BYE!','#ff2f5e','#ffd21c'],[-.42,.44,'tag',.42,.12,'GRRR!'],[.42,.44,'tag',.42,.12,'GRRR!','#ff2f5e','#ffd21c']],
  nose:[[0,.42,'plate',.36,.085,'POP-05'],[.52,.31,'word',.40,.18,'RAWR!'],[-.52,.31,'word',.40,.18,'RAWR!']]};
 return K.assemble(ctx,spec,B,A,{pop:()=>({paint:skinAtlas(new K.Atlas(q==='low'?.5:q==='medium'?.75:1),P=>livery(P),PS),decal:skinDecals(PS)}),axle:AXLE,zTail:-1.96,mud:0x6e5a40,decal,
  rim:{r:.222,color:[.86,.86,.84],spokes:5,waist:.1,flare:.1,w0:.092,w1:.088,dish:-.012,sag:.004,face:.34,cap:[.04,.04,.045],rough:.3,metal:.15,bolts:0},
  tyre:{brand:'TIANSHAN',size:'240/45 VR415 TRX'},caliper:lin('#8d8f92'),discR:.17,drop:DROP,
  dashInk:'amber',look:{team:'Audi Sport',names:['马骁','古丽'],logo:'BOGDA',logoBg:'#1d3f8f',logoFg:'#ffffff',suit:'#e4e1d6',panel:'#e4e1d6',ink:'#17181b',ink2:'#17181b',stripes:['#c4161c','#2a2b2f','#8e9196'],belt:'#c4161c',cuff:'#2a2b2f',glove:'#1a1a1c',gloveBack:'#c9c5b8',gloveInk:'#c4161c',helmet:'#e9e8e2',hStripes:['#c4161c','#2a2b2f','#d99a10'],hInk:'#17181b',balaclava:'#dcdad2',web:'#b3141a',boot:'#1b1b1e'},
  steer:{pos:[.36,.85,.28,.172,.36],hub:lin('#c9cbce'),mark:lin(YEL)},
  suit:lin('#e6e3da'),eye,exhaust:[[.3,.215,-2.05]],headlights:[[.641,.682,1.95],[-.641,.682,1.95]],taillights:[[.66,.64,-1.95],[-.66,.64,-1.95]],hood:[0,1.18,.74],
  lamps,bumperF:{p:[.85,.36,1.9],side:1},bumperR:{p:[-.8,.42,-1.85],side:-1},
  gauge:{panel:'#101114',ink:'#ffb43a'},cluster:[.36,.888,.43,.36,.13],
  wipers:{map:G.wsMap,pivots:[[-.38,.035,.48],[.08,.035,.5]]}})}

function outward(g){if(g.index)g=g.toNonIndexed();const p=g.attributes.position,a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),n=new THREE.Vector3(),m=new THREE.Vector3();for(let i=0;i<p.count;i++)m.add(a.fromBufferAttribute(p,i));m.divideScalar(p.count);let v=0;
 for(let t=0;t<p.count;t+=3){a.fromBufferAttribute(p,t);b.fromBufferAttribute(p,t+1);c.fromBufferAttribute(p,t+2);n.copy(b).sub(a).cross(c.clone().sub(a));v+=n.dot(a.sub(m))}
 if(v<0)for(let t=0;t<p.count;t+=3){a.fromBufferAttribute(p,t+1);b.fromBufferAttribute(p,t+2);p.setXYZ(t+1,b.x,b.y,b.z);p.setXYZ(t+2,a.x,a.y,a.z)}g.computeVertexNormals();return g}

// ───────────────────────── livery: white over amber with pin stripes, motorsport bands on the bonnet ─────────────────────────
function livery(A){
 for(const n of['L','R','T','F','B'])A.fillChart(n,WHITE);const g=A.g;
 for(const n of['L','R']){const P=(z,h)=>[0,h,z];
  // amber shoulder that drops behind the door, amber sill
  A.poly(n,[P(2.1,.80),P(.7,.80),P(-.55,.70),P(-.62,.695),P(-2.1,.70),P(-2.1,1.02),P(2.1,1.02)],YEL);
  A.poly(n,[P(2.1,.1),P(2.1,.335),P(.55,.335),P(-.55,.38),P(-2.1,.36),P(-2.1,.1)],YEL);
  for(const[k,w]of[[.018,.006],[.034,.005],[.05,.004]]){A.line(n,[P(2.1,.80-k),P(.7,.80-k),P(-.55,.70-k),P(-2.1,.70-k)],YEL,w);A.line(n,[P(2.1,.335+k),P(.55,.335+k),P(-.55,.38+k),P(-2.1,.36+k)],YEL,w)}
  // shut lines
  A.seam(n,[P(.62,.92),P(.605,.6),P(.58,.3),P(.54,.27)]);A.seam(n,[P(.54,.27),P(-.44,.27),P(-.49,.32),P(-.5,.93)]);A.seam(n,[P(.63,.905),P(1.78,.832)],.005);A.seam(n,[P(-1.8,.8),P(-1.82,.95)],.005);
  A.at(n,P(-.36,.82),c=>{c.fillStyle='rgba(20,18,12,.55)';c.beginPath();c.roundRect(-100,-40,200,80,28);c.fill()});
  // plate, names, partners (invented marques only)
  A.label(n,P(.08,.575),.46,.33,'#f8f7f2','',INK,{r:.012,border:INK});A.label(n,P(.08,.707),.43,.058,INK,'巴音布鲁克 RALLY','#fff',{size:.038});A.text(n,'5',P(.08,.545),.23,{color:INK});A.text(n,'TIANSHAN MOUNTAIN STAGE',P(.08,.428),.024,{color:RED,maxW:.41});
  A.text(n,'quattro',P(-1.2,.748),.088,{color:GREY,font:'"Arial Black",Arial',weight:900,italic:true,maxW:.46});
  A.text(n,'Audi Sport',P(.98,.845),.06,{color:INK,maxW:.36});A.text(n,'TIANSHAN',P(1.12,.722),.046,{color:INK,maxW:.26});A.text(n,'TIANSHAN',P(-1.62,.62),.055,{color:INK,maxW:.26});
  A.label(n,P(-1.66,.535),.2,.078,'#1d4c9a','S·KAI','#fff',{size:.058});A.label(n,P(-1.66,.445),.2,.078,'#f4f4f2','BOGDA',INK,{size:.052,border:INK});
  A.label(n,P(1.74,.45),.17,.07,RED,'YULDUZ','#fff',{size:.04});A.text(n,'KHAN TENGRI OIL',P(.02,.235),.04,{color:INK,maxW:.5});
  A.at(n,P(-.335,.56),c=>{c.fillStyle=RED;c.beginPath();c.moveTo(0,-120);c.lineTo(95,90);c.lineTo(-95,90);c.closePath();c.fill();c.strokeStyle='#e9c66a';c.lineWidth=9;c.stroke()});A.text(n,'雪峰',P(-.335,.53),.06,{color:'#fff'})}
 // bonnet: red / grey / black bands left of the centre, twin amber edges
 for(const[x0,w,c]of[[.02,.055,RED],[.085,.075,GREY],[.17,.09,DARK]])A.poly('T',[[x0,0,2.1],[x0+w,0,2.1],[x0+w,0,.6],[x0,0,.6]],c);
 A.text('T','Audi',[-.36,0,1.12],.16,{color:INK,maxW:.4});A.label('T',[-.36,0,1.24],.32,.06,'#f8f7f2','巴音布鲁克 RALLY 5',INK,{size:.036,border:RED});
 for(const s of[1,-1]){A.poly('T',[[s*.74,0,2.1],[s*.85,0,2.1],[s*.85,0,.5],[s*.76,0,.5]],YEL);A.seam('T',[[s*.735,0,1.88],[s*.75,0,.9]],.005)}A.seam('T',[[-.735,0,1.88],[.735,0,1.88]],.005);
 for(const[x0,w,c]of[[.02,.055,RED],[.085,.075,GREY],[.17,.09,DARK]])A.poly('T',[[x0,0,.35],[x0+w,0,.35],[x0+w,0,-.95],[x0,0,-.95]],c);
 A.text('T','quattro',[-.32,0,-.45],.13,{color:INK,italic:true,right:[-1,0,0],down:[0,0,-1],maxW:.5});A.text('T','5',[-.32,0,-.7],.2,{color:RED,right:[-1,0,0],down:[0,0,-1]});
 // apron
 A.poly('F',[[-1,.1,0],[1,.1,0],[1,.21,0],[-1,.21,0]],YEL);A.poly('F',[[-1,.49,0],[1,.49,0],[1,.55,0],[-1,.55,0]],YEL);
 for(const[x0,w,c]of[[.02,.055,RED],[.085,.075,GREY],[.17,.09,DARK]])A.poly('F',[[x0,.21,0],[x0+w,.21,0],[x0+w,.49,0],[x0,.49,0]],c);
 // the amber sill and its pin stripes continue round the corner of the apron
 for(const s of[1,-1]){A.poly('F',[[s*.81,.1,0],[s*1.1,.1,0],[s*1.1,.335,0],[s*.925,.335,0],[s*.81,.21,0]],YEL);for(const[k,w]of[[.018,.006],[.034,.005],[.05,.004]])A.line('F',[[s*1.1,.335+k,0],[s*.925,.335+k,0],[s*(.80-k*.5),.21+k*.5,0]],YEL,w)}
 for(const s of[1,-1])A.text('F','TIANSHAN',[s*.5-.02,.3,0],.095,{color:INK,maxW:.42});
 // tail: amber upper panel, plate, crest
 A.poly('B',[[-1,.575,0],[1,.575,0],[1,.835,0],[-1,.835,0]],YEL);A.poly('B',[[-1,.2,0],[1,.2,0],[1,.33,0],[-1,.33,0]],YEL);for(const k of[.55,.562])A.line('B',[[-1,k,0],[1,k,0]],YEL,.005);A.line('B',[[-1,.345,0],[1,.345,0]],YEL,.006);
 A.text('B','Audi',[-.37,.805,0],.06,{color:INK,maxW:.2});A.text('B','quattro',[.33,.805,0],.058,{color:INK,italic:true,maxW:.3});A.label('B',[-.32,.905,0],.42,.085,'#f8f8f6','新M·S1985',INK,{size:.06,border:INK});
 A.at('B',[.3,.905,0],c=>{c.fillStyle=RED;c.beginPath();c.moveTo(0,-46);c.lineTo(50,42);c.lineTo(-50,42);c.closePath();c.fill()});A.text('B','雪峰',[.3,.893,0],.03,{color:'#fff'});A.seam('B',[[-.7,.852,0],[.7,.852,0]],.005);
 // wing faces
 for(const row of[0,1]){g.save();g.fillStyle=WHITE;g.fillRect(0,2560+row*128,1024,128);g.translate(512,2560+row*128+66);g.fillStyle=INK;g.textAlign='center';g.textBaseline='middle';g.font='900 74px "Arial Black","Microsoft YaHei"';if(!row)g.fillText('巴音布鲁克 · quattro',0,0,820);g.restore()}
}
