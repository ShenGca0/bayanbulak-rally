// Canvas-painted textures: the sign atlas (Chinese road signs), stone masonry, slope lattice, portal name board.
import {MAP} from '../core/maps.js';
import * as THREE from 'three';
import {rng} from '../core/noise.js';

const FONT='"Microsoft YaHei","SimHei","Noto Sans CJK SC",sans-serif';
function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return[c,c.getContext('2d',{willReadFrequently:true})]}
function tex(c,{srgb=true,aniso=8,repeat=false}={}){const t=new THREE.CanvasTexture(c);t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;t.anisotropy=aniso;if(repeat)t.wrapS=t.wrapT=THREE.RepeatWrapping;return t}
function text(g,s,x,y,size,color,weight=700,maxW){g.fillStyle=color;g.font=`${weight} ${size}px ${FONT}`;g.textAlign='center';g.textBaseline='middle';g.fillText(s,x,y,maxW)}
function rrect(g,x,y,w,h,r,fill){g.beginPath();g.roundRect(x,y,w,h,r);g.fillStyle=fill;g.fill()}

export const ATLAS=2048;
/** pixel rectangles of each sign face in the atlas */
export const CELLS=(()=>{const c={};['chevL','chevR','bendL','bendR','descent','rocks','limit','slow'].forEach((n,i)=>c[n]=[i*256,0,256,384]);
  ['tunnel','pass','guide','guideN'].forEach((n,i)=>c[n]=[i*512,384,512,384]);c.lights=[0,768,256,256];c.grey=[288,800,32,32];c.white=[352,800,32,32];c.red=[416,800,32,32];c.dark=[480,800,32,32];
  for(let k=1;k<=19;k++)c['km'+k]=[((k-1)%16)*128,1152+(((k-1)/16)|0)*192,128,192];
  for(let k=1;k<=9;k++)c['hm'+k]=[((k+2)%16)*128,1344,128,192];
  return c})();

function chevron(g,x,y,w,h,dir){
  g.fillStyle='#f4f5f2';g.fillRect(x,y,w,h);g.fillStyle='#0b4ea2';g.fillRect(x+8,y+8,w-16,h-16);
  g.save();g.translate(x+w/2,y+h/2);g.scale(dir,1);g.fillStyle='#f6f7f4';g.beginPath();
  const a=w*.3,b=h*.4;g.moveTo(-a,0);g.lineTo(a*.35,-b);g.lineTo(a*1.0,-b);g.lineTo(-a*.3,0);g.lineTo(a*1.0,b);g.lineTo(a*.35,b);g.closePath();g.fill();g.restore();
}
function triangle(g,x,y){ // yellow warning triangle filling x..x+256, y..y+224
  g.beginPath();g.moveTo(x+128,y+4);g.lineTo(x+252,y+220);g.lineTo(x+4,y+220);g.closePath();g.fillStyle='#111';g.fill();
  g.beginPath();g.moveTo(x+128,y+30);g.lineTo(x+230,y+207);g.lineTo(x+26,y+207);g.closePath();g.fillStyle='#ffc60a';g.fill();
}
function plate(g,x,y,label){g.fillStyle='#111';g.fillRect(x+8,y+236,240,140);g.fillStyle='#ffc60a';g.fillRect(x+15,y+243,226,126);text(g,label,x+128,y+308,label.length>4?48:64,'#111',800,214)}
function bend(g,x,y,dir){
  triangle(g,x,y);g.save();g.translate(x+128,y+150);g.scale(dir,1);g.strokeStyle='#111';g.lineWidth=20;g.lineCap='butt';g.beginPath();g.moveTo(26,48);g.lineTo(26,6);g.quadraticCurveTo(24,-18,-6,-28);g.stroke();
  g.fillStyle='#111';g.beginPath();g.moveTo(-44,-40);g.lineTo(2,-54);g.lineTo(-12,-4);g.closePath();g.fill();g.restore();plate(g,x,y,'急弯慢行');
}

export function signAtlas(){
  const[c,g]=canvas(ATLAS,ATLAS);g.fillStyle='#8d9296';g.fillRect(0,0,ATLAS,ATLAS);
  const cell=n=>CELLS[n];
  let[x,y,w,h]=cell('chevL');chevron(g,x,y,w,h,1);[x,y,w,h]=cell('chevR');chevron(g,x,y,w,h,-1);
  [x,y]=cell('bendL');bend(g,x,y,1);[x,y]=cell('bendR');bend(g,x,y,-1);
  [x,y]=cell('descent');triangle(g,x,y);g.save();g.translate(x+128,y+150);g.fillStyle='#111';g.beginPath();g.moveTo(-66,6);g.lineTo(66,50);g.lineTo(-66,50);g.closePath();g.fill();g.rotate(.32);g.fillRect(-34,-30,46,30);g.fillRect(14,-20,24,20);for(const cx of[-22,24]){g.beginPath();g.arc(cx,6,10,0,7);g.fill()}g.restore();plate(g,x,y,'连续下坡');
  [x,y]=cell('rocks');triangle(g,x,y);g.fillStyle='#111';g.beginPath();g.moveTo(x+58,y+196);g.lineTo(x+66,y+120);g.lineTo(x+116,y+66);g.lineTo(x+104,y+140);g.lineTo(x+150,y+196);g.closePath();g.fill();for(const[a,b,r]of[[142,108,10],[160,140,13],[182,174,17],[146,166,9],[196,196,9]]){g.beginPath();g.arc(x+a,y+b,r,0,7);g.fill()}plate(g,x,y,'注意落石');
  [x,y]=cell('limit');g.beginPath();g.arc(x+128,y+128,124,0,7);g.fillStyle='#c8161d';g.fill();g.beginPath();g.arc(x+128,y+128,98,0,7);g.fillStyle='#f5f6f4';g.fill();text(g,MAP.signs.speed,x+128,y+134,118,'#111',800);plate(g,x,y,'弯道路段');
  [x,y]=cell('slow');triangle(g,x,y);text(g,'!',x+128,y+146,116,'#111',900);plate(g,x,y,'砂石路段');
  const board=(n,bg,lines)=>{const[x,y,w,h]=cell(n);rrect(g,x+4,y+4,w-8,h-8,26,'#f2f4f2');rrect(g,x+14,y+14,w-28,h-28,18,bg);for(const[s,fy,size,col,wt]of lines)text(g,s,x+w/2,y+fy,size,col||'#f7f8f6',wt||700,w-56)};
  board('tunnel','#0c4f9e',[['铁力买提隧道',96,66],['TIELIMAITI TUNNEL',166,32],['全长 1880 米',242,56],['请开启前照灯 · 限速40',322,36,'#ffe27a']]);
  board('pass','#6b4226',[['铁力买提达坂',112,66],['TIELIMAITI PASS',188,32],['海拔 3228 米',274,58,'#ffe9b0']]);
  board('guide','#106b45',[['独库公路',90,62],['G217',172,52,'#ffe27a'],[MAP.signs.guide[0],258,40],[MAP.signs.guide[1],320,40]]);
  board('guideN','#106b45',[['独库公路',90,62],['G217',172,52,'#ffe27a'],[MAP.signs.guideN[0],258,40],[MAP.signs.guideN[1],320,40]]);
  [x,y,w,h]=cell('lights');g.fillStyle='#f2f4f2';g.fillRect(x,y,w,h);g.fillStyle='#0c4f9e';g.fillRect(x+8,y+8,w-16,h-16);text(g,'隧道内',x+128,y+66,50,'#fff');text(g,'开车灯',x+128,y+140,66,'#ffe27a',800);text(g,'禁止超车',x+128,y+206,40,'#fff');
  for(const[n,col]of[['grey','#8d9296'],['white','#e9ebe7'],['red','#c0261f'],['dark','#2a2c2e']]){[x,y,w,h]=cell(n);g.fillStyle=col;g.fillRect(x-24,y-24,w+48,h+48)}
  for(let k=1;k<=19;k++){[x,y,w,h]=cell('km'+k);g.fillStyle='#eceee9';g.fillRect(x,y,w,h);g.fillStyle='#c0261f';g.fillRect(x,y,w,44);text(g,'G217',x+64,y+23,32,'#fff',800);text(g,'K'+MAP.signs.km(k),x+64,y+112,44,'#b31d17',800,118);text(g,'公里',x+64,y+164,24,'#333')}
  for(let k=1;k<=9;k++){[x,y,w,h]=cell('hm'+k);g.fillStyle='#eceee9';g.fillRect(x,y,w,h);g.fillStyle='#c0261f';g.fillRect(x,y,w,36);text(g,String(k),x+64,y+116,104,'#b31d17',800)}
  return tex(c,{aniso:8});
}

/** 3 × 3 m of coursed rubble masonry: returns {map, normalMap} */
export function masonry(){
  const S=512,X=2,[c,g]=canvas(S*X,S*X),[hc,hg]=canvas(S*X,S*X),R=rng(4711);g.scale(X,X);hg.scale(X,X);
  g.fillStyle='#8f897e';g.fillRect(0,0,S,S);hg.fillStyle='#303030';hg.fillRect(0,0,S,S);
  const rows=9,rh=S/rows;
  for(let r=0;r<rows;r++){
    let x=R()*60;const x0=x,list=[];while(x<x0+S){const w=46+R()*76;list.push([x,Math.min(w,x0+S-x)]);x+=w}
    for(const[sx,sw]of list){
      const pts=[],jx=()=>(R()-.5)*9,y0=r*rh+4,y1=(r+1)*rh-4;
      pts.push([sx+5+jx(),y0+jx()],[sx+sw*.5,y0+jx()*.6],[sx+sw-5+jx(),y0+jx()],[sx+sw-3+jx()*.5,(y0+y1)/2],[sx+sw-5+jx(),y1+jx()],[sx+sw*.5,y1+jx()*.6],[sx+5+jx(),y1+jx()],[sx+3+jx()*.5,(y0+y1)/2]);
      const t=R(),v=96+R()*66,col=t<.25?[v*1.12,v*.98,v*.82]:t<.4?[v*.92,v*.93,v*.95]:[v*1.03,v*.99,v*.91],hh=130+R()*90;
      for(const off of[-S,0,S]){
        for(const[ctx,fill]of[[g,`rgb(${col[0]|0},${col[1]|0},${col[2]|0})`],[hg,`rgb(${hh|0},${hh|0},${hh|0})`]]){ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p[0]+off,p[1]):ctx.moveTo(p[0]+off,p[1]));ctx.closePath();ctx.fillStyle=fill;ctx.fill()}
        g.strokeStyle='rgba(30,26,22,.35)';g.lineWidth=2.5;g.beginPath();g.moveTo(pts[4][0]+off,pts[4][1]+2);g.lineTo(pts[5][0]+off,pts[5][1]+2);g.lineTo(pts[6][0]+off,pts[6][1]+2);g.stroke();
      }
    }
  }
  for(let k=0;k<26000;k++){const x=R()*S,y=R()*S,v=R(),r=.3+R()*R()*2.6;g.fillStyle=v<.5?'rgba(40,34,28,.13)':'rgba(230,224,210,.11)';g.beginPath();g.ellipse(x,y,r*1.5,r,R()*3,0,7);g.fill();hg.fillStyle=v<.5?'rgba(0,0,0,.09)':'rgba(255,255,255,.08)';hg.beginPath();hg.ellipse(x,y,r*1.5,r,R()*3,0,7);hg.fill()}
  for(let k=0;k<60;k++){const x=R()*S,y=R()*S,r=8+R()*34,q=g.createRadialGradient(x,y,0,x,y,r),m=R()<.45;q.addColorStop(0,m?'rgba(74,84,44,.30)':'rgba(40,36,32,.22)');q.addColorStop(1,'rgba(60,60,40,0)');g.fillStyle=q;g.fillRect(x-r,y-r,r*2,r*2)}
  for(let k=0;k<5;k++){const x=40+R()*430,y=300+R()*150;g.fillStyle='#24211d';g.beginPath();g.arc(x,y,7,0,7);g.fill();const gr=g.createLinearGradient(0,y,0,y+70);gr.addColorStop(0,'rgba(50,40,30,.45)');gr.addColorStop(1,'rgba(50,40,30,0)');g.fillStyle=gr;g.fillRect(x-8,y,16,70);hg.fillStyle='#000';hg.beginPath();hg.arc(x,y,7,0,7);hg.fill()}
  return{map:tex(c,{repeat:true}),normalMap:heightToNormal(hg,S*X,7,true)};
}
/** soft: round the stones off (a wide and a narrow blur together) */
function heightToNormal(hg,S,k,soft){
  let h=hg.getImageData(0,0,S,S).data;
  if(soft){const f=new Float32Array(S*S);for(let i=0;i<S*S;i++)f[i]=h[i*4];
    const blur=(a,r)=>{let s=a;for(const[ax,ay]of[[1,0],[0,1],[1,0],[0,1]]){const o=new Float32Array(S*S);for(let y=0;y<S;y++)for(let x=0;x<S;x++){let t=0;for(let i=-r;i<=r;i++)t+=s[((y+i*ay+S)%S)*S+((x+i*ax+S)%S)];o[y*S+x]=t/(2*r+1)}s=o}return s};
    const a=blur(f,7),b=blur(f,1);h=new Float32Array(S*S*4);for(let i=0;i<S*S;i++)h[i*4]=a[i]*.62+b[i]*.38}
  const [c,g]=canvas(S,S),im=g.createImageData(S,S),d=im.data,H=(x,y)=>h[(((y+S)%S)*S+((x+S)%S))*4]/255;
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){const dx=(H(x+2,y)-H(x-2,y))*k,dy=(H(x,y+2)-H(x,y-2))*k,il=1/Math.sqrt(dx*dx+dy*dy+1),p=(y*S+x)*4;d[p]=(-dx*il*.5+.5)*255;d[p+1]=(dy*il*.5+.5)*255;d[p+2]=(il*.5+.5)*255;d[p+3]=255}
  g.putImageData(im,0,0);return tex(c,{srgb:false,repeat:true});
}

/** 4 × 4 m arched concrete slope lattice (拱形骨架护坡), transparent between the ribs */
export function lattice(){
  const S=512,[c,g]=canvas(S,S),R=rng(99);
  const draw=(col,w)=>{g.strokeStyle=col;g.lineWidth=w;g.lineCap='butt';
    for(const x of[0,S]){g.beginPath();g.moveTo(x,0);g.lineTo(x,S);g.stroke()}
    for(const y of[0,256,512]){g.beginPath();g.moveTo(0,y+120);g.bezierCurveTo(40,y-28,S-40,y-28,S,y+120);g.stroke()}};
  draw('#8f8b82',66);draw('#b4b0a5',42);
  g.globalCompositeOperation='source-atop';for(let k=0;k<5000;k++){g.fillStyle=R()<.5?'rgba(50,45,38,.2)':'rgba(240,236,225,.15)';g.fillRect(R()*S,R()*S,2+R()*3,2+R()*3)}g.globalCompositeOperation='source-over';
  return tex(c,{repeat:true});
}

export function portalBoard(){
  const[c,g]=canvas(2048,384),R=rng(5);
  g.fillStyle='#b9b2a2';g.fillRect(0,0,2048,384);for(let k=0;k<9000;k++){g.fillStyle=R()<.5?'rgba(60,55,45,.18)':'rgba(255,250,235,.2)';g.fillRect(R()*2048,R()*384,3,3)}
  g.strokeStyle='#6a5a3a';g.lineWidth=14;g.strokeRect(20,20,2008,344);g.lineWidth=4;g.strokeRect(44,44,1960,296);
  g.save();g.shadowColor='rgba(255,240,200,.6)';g.shadowOffsetY=4;g.letterSpacing='34px';text(g,'铁力买提隧道',1040,164,196,'#a81f15',900);g.letterSpacing='10px';text(g,'TIELIMAITI  TUNNEL  ·  1880 m',1028,304,58,'#4a3c28',700);g.restore();
  return tex(c,{aniso:8});
}
