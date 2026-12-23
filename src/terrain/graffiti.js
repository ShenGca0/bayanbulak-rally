// Spray paint for the tunnel walls: eight big pieces and a strip of quick tags, drawn once into one sheet (2 x 5 cells, 1024 x 320 each).
import * as THREE from 'three';
export const G_COLS=2,G_ROWS=5;
const W=1024,H=320,FONT=px=>`900 ${px}px "Arial Black","Impact",sans-serif`;
export function graffitiSheet(){
  const cv=document.createElement('canvas');cv.width=W*G_COLS;cv.height=H*G_ROWS;const g=cv.getContext('2d');g.lineJoin=g.lineCap='round';
  let sd=4217;const R=()=>(sd=(sd*16807)%2147483647)/2147483647,rr=(a,b)=>a+R()*(b-a);
  const cell=(i,f)=>{g.save();g.beginPath();g.rect(i%2*W,(i>>1)*H,W,H);g.clip();g.translate(i%2*W,(i>>1)*H);f();g.restore()};
  // soft can: many faint discs along the way
  const mist=(x,y,r,c,a=.5)=>{const q=g.createRadialGradient(x,y,0,x,y,r);q.addColorStop(0,c);q.addColorStop(1,c+'00');g.globalAlpha=a;g.fillStyle=q;g.fillRect(x-r,y-r,r*2,r*2);g.globalAlpha=1};
  const cloud=(cs,y0,y1)=>{for(let i=0;i<26;i++)mist(rr(70,W-70),rr(y0,y1),rr(50,105),cs[i%cs.length],.55);for(let i=0;i<170;i++){g.globalAlpha=rr(.25,.8);g.fillStyle=cs[i%cs.length];g.beginPath();g.arc(rr(20,W-20),rr(12,H-12),rr(.8,3.2),0,7);g.fill()}g.globalAlpha=1};
  const drip=(x,y,l,c,w)=>{g.strokeStyle=c;g.globalAlpha=.85;g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.lineTo(x+rr(-1,1),y+l);g.stroke();g.beginPath();g.arc(x,y+l,w*.75,0,7);g.fillStyle=c;g.fill();g.globalAlpha=1};
  /** a lettered piece: block shadow, fat outline, blended fill, highlights; every letter leans on the next */
  const piece=(txt,o)=>{
    cloud(o.bg,60,H-60);const n=txt.length,px=o.px||230;g.font=FONT(px);g.textAlign='center';g.textBaseline='middle';
    const ws=[...txt].map(c=>g.measureText(c).width*(c===' '?.6:.80)),tot=ws.reduce((a,b)=>a+b,0),k=Math.min(1.25,(W-150)/tot);let x=W/2-tot*k/2;
    const L=[...txt].map((c,i)=>{const q={c,x:x+ws[i]*k/2,y:H*.49+rr(-13,13)+(o.arc||0)*Math.pow((i/(n-1||1)-.5)*2,2),r:rr(-.13,.13),sx:k*rr(.96,1.12),sy:rr(.98,1.16)};x+=ws[i]*k;return q}).filter(q=>q.c!==' ');
    const each=f=>{for(const q of L){g.save();g.translate(q.x,q.y);g.rotate(q.r);g.transform(q.sx,0,o.lean||-.12,q.sy,0,0);f(q);g.restore()}};
    each(q=>{g.shadowColor=o.glow;g.shadowBlur=34;g.lineWidth=62;g.strokeStyle=o.glow;g.strokeText(q.c,0,0);g.shadowBlur=0});
    for(let d=26;d>=0;d-=2)each(q=>{g.lineWidth=34;g.strokeStyle=d>2?o.block:o.line;g.strokeText(q.c,-d*.9,d*.8)});
    each(q=>{g.lineWidth=34;g.strokeStyle=o.line;g.strokeText(q.c,0,0)});
    each(q=>{const f=g.createLinearGradient(0,-px*.42,0,px*.42);o.fill.forEach((c,i)=>f.addColorStop(i/(o.fill.length-1),c));g.lineWidth=15;g.strokeStyle=f;g.strokeText(q.c,0,0);g.fillStyle=f;g.fillText(q.c,0,0);
      g.save();g.beginPath();g.rect(-px,-px*.5,px*2,px*.42);g.clip();g.globalAlpha=.30;g.fillStyle='#ffffff';g.fillText(q.c,-3,-5);g.restore();
      g.save();g.globalCompositeOperation='source-atop';for(let i=0;i<7;i++){g.globalAlpha=.5;g.fillStyle=o.fill[(i+1)%o.fill.length];g.beginPath();g.arc(rr(-.3,.3)*px,rr(.02,.36)*px,rr(5,17),0,7);g.fill()}g.restore()});
    each(q=>{g.lineWidth=6;g.globalAlpha=.9;g.strokeStyle='#fffdf2';g.beginPath();g.moveTo(-px*.27,-px*.30);g.lineTo(-px*.12,-px*.36);g.stroke();g.beginPath();g.arc(-px*.31,-px*.21,4.5,0,7);g.fillStyle='#fffdf2';g.fill();g.globalAlpha=1});
    for(let i=0;i<13;i++){const q=L[R()*L.length|0];drip(q.x+rr(-60,60),H*.49+rr(70,100),rr(16,78),R()<.5?o.block:o.fill.at(-1),rr(2.5,5))}
    if(o.crown){const q=L[o.crown-1],y=q.y-px*.60;g.lineWidth=17;g.strokeStyle=o.line;g.fillStyle='#ffd23a';g.beginPath();for(const[a,b]of[[-48,22],[-58,-26],[-22,0],[0,-40],[22,0],[58,-26],[48,22]])g.lineTo(q.x+a,y+b+16);g.closePath();g.stroke();g.fill()}
    if(o.tag){g.save();g.translate(W-150,H-34);g.rotate(-.08);g.font='italic 700 34px "Segoe Script","Comic Sans MS",cursive';g.lineWidth=5;g.fillStyle=o.line;g.fillText(o.tag,0,0);g.restore()}
  };
  cell(0,()=>piece('RALLY',{bg:['#1f8fd6','#35d0c8'],glow:'#f4f0df',block:'#16245c',line:'#0b0d18',fill:['#ffe45c','#ff8a1f','#e8262f'],crown:3,tag:'crew 217'}));
  cell(1,()=>piece('DRIFT',{bg:['#e34a9c','#7a3ad0'],glow:'#f7e9f4',block:'#3a0f52',line:'#0e0714',fill:['#8ff5ff','#27a9ee','#1d43c4'],lean:-.2,tag:'ZED ’26'}));
  cell(2,()=>piece('G217',{px:240,bg:['#f0a51e','#e2472a'],glow:'#fff2d2',block:'#5a1410',line:'#120606',fill:['#f6f6ea','#8fe05a','#1b9a5b'],tag:'north side'}));
  cell(3,()=>piece('SEND IT',{px:215,bg:['#2fc27a','#e8e23a'],glow:'#fbfbe8',block:'#0e3f3a',line:'#07110f',fill:['#ff9ad0','#f0308a','#8a1cc0'],arc:16,tag:'NOVA'}));
  cell(4,()=>piece('BOOST',{bg:['#2b5fe0','#22c4e6'],glow:'#e9f6ff',block:'#121a4a',line:'#060814',fill:['#ffffff','#c9d3dc','#6d7b8c'],lean:-.05,crown:2,tag:'chrome boys'}));
  cell(5,()=>piece('SIDEWAYS',{px:190,bg:['#ff7a2a','#ffd23a'],glow:'#fff4dc',block:'#6a1030',line:'#14060c',fill:['#5affd2','#12b5b0','#0a5c9c'],arc:-14,tag:'KIWI'}));
  cell(6,()=>piece('FLAT OUT',{px:190,bg:['#8a3ae0','#e0389a'],glow:'#f3e8ff',block:'#25104a',line:'#0a0614',fill:['#fff36a','#7be04a','#149a4e'],tag:'5th gear'}));
  // a character: helmet with goggles, a flame for a tail
  cell(7,()=>{cloud(['#e8262f','#f0a51e'],60,H-60);const o='#0d0a12',s=(w=15)=>{g.lineWidth=w;g.strokeStyle=o;g.stroke()};
    for(const[k,c]of[[1,'#e8262f'],[.76,'#ff8a1f'],[.5,'#ffe45c']]){g.beginPath();g.moveTo(420,170+100*k);for(let i=0;i<5;i++){const x=420-i*78*k-40;g.quadraticCurveTo(x+30,160+(i%2?95:-95)*k,x-44*k,160+(i%2?14:-18)*k)}g.quadraticCurveTo(250,170-150*k,420,170-100*k);g.closePath();g.fillStyle=c;g.fill();s(k===1?16:7)}
    g.beginPath();g.ellipse(560,150,150,122,0,Math.PI,0);g.lineTo(712,205);g.quadraticCurveTo(700,272,600,276);g.lineTo(470,276);g.quadraticCurveTo(410,250,410,150);g.closePath();const f=g.createLinearGradient(420,40,700,270);f.addColorStop(0,'#59c8ff');f.addColorStop(1,'#1c3fc0');g.fillStyle=f;g.fill();s(18);
    g.fillStyle='#fffdf2';g.beginPath();g.moveTo(470,48);g.lineTo(520,34);g.lineTo(560,152);g.lineTo(500,152);g.closePath();g.fill();s(8);
    g.beginPath();g.moveTo(560,118);g.lineTo(742,112);g.quadraticCurveTo(764,168,724,206);g.lineTo(590,210);g.quadraticCurveTo(548,170,560,118);g.closePath();g.fillStyle='#ffd23a';g.fill();s(16);g.beginPath();g.moveTo(585,136);g.lineTo(728,131);g.quadraticCurveTo(738,166,712,187);g.lineTo(604,190);g.closePath();g.fillStyle='#161a2c';g.fill();g.globalAlpha=.85;g.fillStyle='#8ff5ff';g.beginPath();g.moveTo(604,142);g.lineTo(652,140);g.lineTo(626,182);g.lineTo(608,183);g.closePath();g.fill();g.globalAlpha=1;
    g.font=FONT(92);g.textAlign='center';g.textBaseline='middle';g.save();g.translate(872,150);g.rotate(-.12);g.lineWidth=30;g.strokeStyle=o;g.strokeText('GO!',0,0);g.fillStyle='#ffe45c';g.fillText('GO!',0,0);g.restore();for(let i=0;i<9;i++)drip(rr(330,740),rr(262,280),rr(12,40),i%2?'#1c3fc0':'#e8262f',rr(2.5,5))});
  // quick tags, two cells of thin lines
  const tags=(i,list)=>cell(i,()=>{for(const[t,x,y,px,c,r]of list){g.save();g.translate(x,y);g.rotate(r);g.font=`italic 700 ${px}px "Segoe Script","Comic Sans MS",cursive`;g.textAlign='left';g.shadowColor=c;g.shadowBlur=7;g.fillStyle=c;g.lineWidth=3.4;g.strokeStyle=c;g.strokeText(t,0,0);g.fillText(t,0,0);g.shadowBlur=0;g.lineWidth=6;const w=g.measureText(t).width;g.beginPath();g.moveTo(-10,px*.24);g.quadraticCurveTo(w*.5,px*.05,w+20,px*.30);g.stroke();g.restore();for(let k=0;k<3;k++)drip(x+rr(10,170),y+rr(0,14),rr(20,80),c,rr(1.6,3))}});
  tags(8,[['Zed',60,120,92,'#101014',-.1],['full send',330,205,84,'#c7202c',-.05],['K1WI',760,120,86,'#1b56c8',.06]]);
  tags(9,[['no brakes',60,190,96,'#101014',-.06],['nova*',620,130,80,'#a01f8c',-.12],['217',850,230,84,'#0f7a4c',.05]]);
  const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=16;t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.premultiplyAlpha=true;return t;
}
/** paint over the lining: col and gloss at (s along, h up, d side) */
export const GRAFFITI_GLSL=/* glsl */`
  uniform sampler2D uGraf;
  uniform float uPaint;
  vec4 graffiti(float s,float h,float d){
    float side=d>0.0?1.0:-1.0,PIT=12.5,sl=s/PIT+(side>0.0?0.0:0.37),id=floor(sl),r=th21(vec2(id,side*3.0+11.0)),r2=th21(vec2(id+0.5,side*7.0+3.0)),r3=th21(vec2(id+0.25,side+29.0));
    vec2 p=vec2((fract(sl)-0.5)*PIT*side,h);vec2 gx=vec2(dFdx(s),dFdx(h)),gy=vec2(dFdy(s),dFdy(h));
    if(r>0.70)return vec4(0.0);
    bool tag=r<0.16;float w=tag?5.6:mix(9.2,11.6,r3),hh=w*0.3125,y0=tag?0.75+r3*0.7:0.16+r3*0.32;
    vec2 u=vec2(p.x/w+0.5+(r3-0.5)*0.06,(p.y-y0)/hh);if(u.x<0.0||u.x>1.0||u.y<0.0||u.y>1.0)return vec4(0.0);
    float n=tag?8.0+floor(r2*2.0):floor(r2*8.0);vec2 cell=vec2(mod(n,2.0),4.0-floor(n/2.0)),sc=vec2(0.5/w*side,0.2/hh);
    return textureGrad(uGraf,(cell+clamp(u,0.004,0.996))/vec2(2.0,5.0),gx*sc,gy*sc);
  }`;
