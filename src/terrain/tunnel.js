// 铁力买提隧道: lined bore with lamp rows, wall reflectors, jet fans and refuge signs; a stone portal at each mouth.
import * as THREE from 'three';
import {env} from '../core/env.js';
import {SUN_PARS,patchSun,NOISE_PARS} from './glsl.js';
import {LAMP_GLSL,LAMP_PITCH} from './roadMat.js';
import {Geo,batch} from './geo.js';
import {graffitiSheet,GRAFFITI_GLSL} from './graffiti.js';
import {TunnelShow,SHOW,SHOW_GLSL,SHOW_WALL_GLSL} from './tunnelShow.js';
import {portalBoard,masonry} from './canvas.js';
import {roadsideMaterial} from './furniture.js';
import {BORE_W,BORE_WALL,BORE_TOP,PORTAL_H,SHOULDER_W,archY,smoothstep,clamp} from './common.js';

function section(){ // [d, h, nd, nh] from the left wall foot over the crown to the right wall foot
  const p=[[BORE_W,-.45,-1,0],[BORE_W,.6,-1,0],[BORE_W,1.5,-1,0],[BORE_W,BORE_WALL,-1,0]],N=18,H=BORE_TOP-BORE_WALL;
  for(let i=1;i<N;i++){const t=i/N*Math.PI,x=Math.cos(t)*BORE_W,y=BORE_WALL+Math.sin(t)*H;let nx=-Math.cos(t)/BORE_W,ny=-Math.sin(t)/H;const l=Math.hypot(nx,ny);p.push([x,y,nx/l,ny/l])}
  p.push([-BORE_W,BORE_WALL,1,0],[-BORE_W,1.5,1,0],[-BORE_W,.6,1,0],[-BORE_W,-.45,1,0]);return p;
}

const ARC=(()=>{const q=section();let a=0;for(let i=1;i<q.length;i++)a+=Math.hypot(q[i][0]-q[i-1][0],q[i][1]-q[i-1][1]);return a})();
function liningMaterial(layers){
  const graf=graffitiSheet(),mat=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.7});
  mat.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,SHOW,{uAlb:{value:layers.alb},uMean:{value:layers.mean},uGraf:{value:graf}});
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 aLoc;attribute float aDepth;varying vec4 vLc;varying float vDp;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvLc=aLoc;vDp=aDepth;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>',`#include <common>
      uniform mediump sampler2DArray uAlb;uniform vec3 uMean[8];varying vec4 vLc;varying float vDp;float gLr;vec3 gLe;
      ${SUN_PARS}${NOISE_PARS}${LAMP_GLSL}${GRAFFITI_GLSL}${SHOW_GLSL}
#define ARCLEN ${ARC.toFixed(3)}
${SHOW_WALL_GLSL}`)
      .replace('#include <map_fragment>',`
      {float d=vLc.x,h=vLc.y,s=vLc.z,arc=vLc.w;
      vec3 c=texture(uAlb,vec3(arc/3.0,s/3.0,7.0)).rgb/uMean[7];
      float grime=tvn(vec2(s*0.11,arc*0.4))*0.45+tvn(vec2(s*0.9,arc*2.3))*0.3+0.125;
      vec3 col=vec3(0.19,0.19,0.185)*mix(vec3(1.0),c,0.8)*(0.78+0.44*grime);
      col*=mix(1.0,0.5,smoothstep(4.4,6.5,h));
      col*=1.0-0.3*smoothstep(0.6,0.9,tvn(vec2(s*1.7,h*0.25)))*smoothstep(5.5,2.5,h);
      float fw=fwidth(s)+1e-4;
      // tiled white dado with a green guide stripe
      float dado=1.0-smoothstep(2.55,2.6,h);
      vec2 tl=vec2(s/0.6,h/0.3);vec2 gf=abs(fract(tl)-0.5);vec2 aw=fwidth(tl);
      float grout=max(smoothstep(0.5-aw.x*1.5-0.02,0.5,gf.x),smoothstep(0.5-aw.y*1.5-0.03,0.5,gf.y))*clamp(1.0-aw.x*2.0,0.0,1.0);
      vec3 tile=vec3(0.56,0.57,0.53)*(0.85+0.3*th21(floor(tl)))*mix(0.55,1.0,smoothstep(0.0,1.4,h+grime*0.6-0.3));
      col=mix(col,tile*(1.0-0.45*grout),dado);
      col=mix(col,vec3(0.03,0.3,0.14),step(2.6,h)*step(h,2.82));
      float joint=1.0-clamp(abs(fract(s/8.0)-0.5)*8.0/(fw*1.5),0.0,1.0);
      col*=1.0-0.45*joint;
      // spray paint: sinks into the joints, flakes a little, takes the same dirt as the wall
      vec4 sw=showW(s,arc);float sws=sw.x+sw.y+sw.z+sw.w;vec4 sp=graffiti(s,h,d)*uPaint*(1.0-sw.x-sw.z-0.85*sw.w);float wear=smoothstep(0.80,0.93,tvn(vec2(s*5.1,h*6.3))*0.6+tvn(vec2(s*1.1,h*1.7))*0.5)*0.75;float pa=sp.a*(1.0-wear)*(1.0-0.30*grout*dado);
      col=mix(col,sp.rgb/max(sp.a,0.02)*(0.62+0.42*grime)*mix(0.62,1.0,smoothstep(0.0,0.9,h))*0.82,pa);
      diffuseColor.rgb=col*(1.0-0.97*sws);gLr=mix(mix(0.82,0.34,dado),0.5,pa);
      vec3 ln=vec3(vNn.x,vNn.y,0.0);
      float L=lampLight(s,d,h,ln)+0.07;
      gLe=(col*vec3(1.0,0.90,0.76)*L*0.66*showLamp(sw)+showWall(s,h,d,arc/${ARC.toFixed(3)},uTime,sw,col,vec4(sp.rgb,pa),grout*dado))*vDp;
      gSunVis=1.0-vDp;}`)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=gLr;')
      .replace('#include <emissivemap_fragment>','totalEmissiveRadiance+=gLe;')
      .replace('#include <aomap_fragment>','{float occ=1.0-0.965*vDp;reflectedLight.indirectDiffuse*=occ;reflectedLight.indirectSpecular*=occ;}');
    patchSun(sh);
    sh.vertexShader=sh.vertexShader.replace('varying float vDp;','varying float vDp;attribute vec2 aNn;varying vec2 vNn;').replace('vDp=aDepth;','vDp=aDepth;vNn=aNn;');
    sh.fragmentShader=sh.fragmentShader.replace('varying float vDp;','varying float vDp;varying vec2 vNn;');
  };
  mat.customProgramCacheKey=()=>'tunnelLining';
  return mat;
}

export class Tunnel{
  constructor(ctx,road,heights,layers){
    this.ctx=ctx;this.w=ctx.world;this.group=new THREE.Group();this.group.name='tunnel';this.h=heights;
    this.t0=this.w.track.tunnel[0];this.t1=this.w.track.tunnel[1];
    this._lining(layers);this._fittings();this._portals(layers);this._lights();this.show=new TunnelShow(ctx,this);this.group.add(this.show.group);this._dimLamps();
  }
  depth(s){return smoothstep(0,38,Math.min(s-this.t0,this.t1-s))}
  _frame(s,d,h,o){this.w.sample(s,o);return[o.x+o.nx*d,o.y+h,o.z+o.nz*d]}

  _lining(layers){
    const sec=section(),arc=[0];for(let j=1;j<sec.length;j++)arc.push(arc[j-1]+Math.hypot(sec[j][0]-sec[j-1][0],sec[j][1]-sec[j-1][1]));
    const geos=[],o={},PIECE=64,len=this.t1-this.t0;
    for(let a=0;a<len;a+=PIECE){
      const pos=[],nrm=[],loc=[],dep=[],nn=[],idx=[],rows=Math.ceil(Math.min(PIECE,len-a)/4)+1;
      for(let r=0;r<rows;r++){
        const s=Math.min(this.t1,this.t0+a+r*4);
        for(let j=0;j<sec.length;j++){const[d,h,nd,nh]=sec[j],p=this._frame(s,d,h,o);pos.push(...p);nrm.push(o.nx*nd,nh,o.nz*nd);loc.push(d,h,s,arc[j]);dep.push(this.depth(s));nn.push(nd,nh)}
      }
      const C=sec.length;for(let r=0;r<rows-1;r++)for(let j=0;j<C-1;j++){const A=r*C+j,B=A+C,Cc=B+1,D=A+1;idx.push(A,B,Cc,A,Cc,D)}
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(nrm,3));g.setAttribute('aLoc',new THREE.Float32BufferAttribute(loc,4));g.setAttribute('aDepth',new THREE.Float32BufferAttribute(dep,1));g.setAttribute('aNn',new THREE.Float32BufferAttribute(nn,2));g.setIndex(idx);g.computeBoundingBox();g.computeBoundingSphere();geos.push(g);
    }
    this.lining=batch(liningMaterial(layers),geos,null,{cast:false,receive:true,name:'lining'});this.group.add(this.lining);
    // side walls as colliders
    for(let s=this.t0;s<this.t1;s+=8){
      const a=this.w.sample(s,{}),b=this.w.sample(Math.min(this.t1,s+8),{});
      for(const side of[1,-1]){const da=side*Math.min(a.hw+1.2,BORE_W-.02),db=side*Math.min(b.hw+1.2,BORE_W-.02);this.w.colliders.wall(a.x+a.nx*da,a.z+a.nz*da,b.x+b.nx*db,b.z+b.nz*db,Math.min(a.y,b.y)-1,Math.max(a.y,b.y)+6,{type:'wall',t:.1})}
    }
  }

  _fittings(){
    const o={},M=new THREE.Matrix4(),q=new THREE.Quaternion(),e=new THREE.Euler(),P=new THREE.Vector3(),one=new THREE.Vector3(1,1,1);
    const place=(mesh,i,s,d,h,roll=0)=>{const p=this._frame(s,d,h,o);e.set(-Math.atan(o.grade),Math.atan2(o.tx,o.tz),roll,'YXZ');q.setFromEuler(e);M.compose(P.set(...p),q,one);mesh.setMatrixAt(i,M)};
    const nL=Math.floor((this.t1-this.t0)/LAMP_PITCH);
    const first=Math.ceil(this.t0/LAMP_PITCH-.5);
    const lampGeo=new THREE.BoxGeometry(.34,.1,1.5),lampMat=new THREE.MeshBasicMaterial({color:new THREE.Color(5.0,4.3,3.2)});
    const lamps=new THREE.InstancedMesh(lampGeo,lampMat,nL*2);
    const boxGeo=new THREE.BoxGeometry(.46,.12,1.66),boxes=new THREE.InstancedMesh(boxGeo,new THREE.MeshStandardMaterial({color:0x2b2c2e,roughness:.7}),nL*2);
    let c=0;for(let k=first;k<first+nL;k++){const s=(k+.5)*LAMP_PITCH;if(s<this.t0+1||s>this.t1-1)continue;for(const side of[1,-1]){const d=side*2.35,h=archY(d)-.13;place(lamps,c,s,d,h-.05,-side*.33);place(boxes,c,s,d,h+.02,-side*.33);c++}}
    lamps.count=boxes.count=c;
    const nR=Math.floor((this.t1-this.t0)/10),refl=new THREE.InstancedMesh(new THREE.BoxGeometry(.03,.09,.16),new THREE.MeshBasicMaterial({color:new THREE.Color(1.5,.62,.06)}),nR*2);
    c=0;for(let k=0;k<nR;k++)for(const side of[1,-1])place(refl,c++,this.t0+5+k*10,side*(BORE_W-.03),.95);
    const nF=Math.floor((this.t1-this.t0)/260),fanGeo=new THREE.CylinderGeometry(.46,.46,2.6,18,1,true);fanGeo.rotateX(Math.PI/2);
    const fans=new THREE.InstancedMesh(fanGeo,new THREE.MeshStandardMaterial({color:0x6d7278,metalness:.6,roughness:.45,side:THREE.DoubleSide}),nF*2);
    c=0;for(let k=0;k<nF;k++)for(const d of[-.75,.75])place(fans,c++,this.t0+150+k*260,d,BORE_TOP-.62);
    // green refuge / exit distance signs
    const nS=Math.floor((this.t1-this.t0-100)/230),len=this.t1-this.t0;
    for(const m of[lamps,boxes,refl,fans]){m.computeBoundingSphere();m.frustumCulled=false;this.group.add(m)}
    const signs=[];
    for(let k=0;k<nS;k++){
      const s=this.t0+115+k*230,cv=document.createElement('canvas');cv.width=256;cv.height=96;const g=cv.getContext('2d');g.fillStyle='#0b7a43';g.fillRect(0,0,256,96);g.fillStyle='#eafff2';g.font='700 30px "Microsoft YaHei",sans-serif';g.textAlign='center';g.textBaseline='middle';
      g.fillText('← '+Math.round(s-this.t0)+' m',128,28);g.fillText('出口 EXIT',128,70);const t=new THREE.CanvasTexture(cv);t.colorSpace=THREE.SRGBColorSpace;
      const m=new THREE.Mesh(new THREE.PlaneGeometry(1.1,.41),new THREE.MeshBasicMaterial({map:t,color:new THREE.Color(1.5,1.5,1.5)}));const p=this._frame(s,-(BORE_W-.06),1.85,o);m.position.set(...p);m.lookAt(p[0]+o.nx,p[1],p[2]+o.nz);this.group.add(m);signs.push(m);
    }
    this.fittings={lamps,boxes,refl,fans,signs,len};
  }

  _portals(layers){
    const tx=masonry();tx.map.repeat.set(1,1);
    const stone=roadsideMaterial(new THREE.MeshStandardMaterial({map:tx.map,normalMap:tx.normalMap,roughness:.9,color:0xd8d2c6,side:THREE.DoubleSide}),{key:'pstone',snowUp:.6});
    const trim=roadsideMaterial(new THREE.MeshStandardMaterial({color:0xaca799,roughness:.8,side:THREE.DoubleSide,normalMap:tx.normalMap,normalScale:new THREE.Vector2(.2,.2)}),{key:'ptrim'});
    const boardMat=roadsideMaterial(new THREE.MeshStandardMaterial({map:portalBoard(),roughness:.7}),{key:'pboard',retro:.6});
    const W=this.w,o={},mouths=this.h.mouths;
    const Wb=BORE_W+.06,Hh=BORE_TOP-BORE_WALL+.06;
    const arch=(rx,ry,path,fromLeft)=>{for(let i=0;i<=24;i++){const t=(fromLeft?Math.PI-i/24*Math.PI:i/24*Math.PI);path.lineTo(Math.cos(t)*rx,BORE_WALL+Math.sin(t)*ry)}};
    mouths.forEach((m,mi)=>{
      const basis=new THREE.Matrix4().makeBasis(new THREE.Vector3(m.tz,0,-m.tx),new THREE.Vector3(0,1,0),new THREE.Vector3(m.tx,0,m.tz)).setPosition(m.x,m.y,m.z);
      const add=(geo,mat,cast=true)=>{geo.applyMatrix4(basis);const mesh=new THREE.Mesh(geo,mat);mesh.castShadow=cast;mesh.receiveShadow=true;mesh.name='portal'+mi;this.group.add(mesh);return mesh};
      // headwall with the arched opening
      const s=new THREE.Shape();s.moveTo(-13.6,-2.2);s.lineTo(13.6,-2.2);s.lineTo(13.6,7.4);s.lineTo(9.6,PORTAL_H+.3);s.lineTo(-9.6,PORTAL_H+.3);s.lineTo(-13.6,7.4);s.closePath();
      const hole=new THREE.Path();hole.moveTo(-Wb,-1.6);arch(Wb,Hh,hole,true);hole.lineTo(Wb,-1.6);hole.closePath();s.holes.push(hole);
      const head=new THREE.ExtrudeGeometry(s,{depth:2.4,bevelEnabled:false});head.translate(0,0,-1.2);const uv=head.attributes.uv;for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/3,uv.getY(i)/3);
      add(head,stone);
      // voussoir ring
      const r=new THREE.Shape();r.moveTo(-Wb-.62,-1);r.lineTo(-Wb-.62,BORE_WALL);arch(Wb+.62,Hh+.62,r,true);r.lineTo(Wb+.62,-1);r.lineTo(Wb,-1);r.lineTo(Wb,BORE_WALL);arch(Wb,Hh,r,false);r.lineTo(-Wb,-1);r.closePath();
      const ring=new THREE.ExtrudeGeometry(r,{depth:.34,bevelEnabled:true,bevelThickness:.05,bevelSize:.05,bevelSegments:1});ring.translate(0,0,-1.5);add(ring,trim);
      // coping stones along the crest
      const crest=[[-13.6,7.4],[-9.6,PORTAL_H+.3],[9.6,PORTAL_H+.3],[13.6,7.4]];
      for(let i=0;i<3;i++){const[a,b]=[crest[i],crest[i+1]],l=Math.hypot(b[0]-a[0],b[1]-a[1]),g=new THREE.BoxGeometry(l+.2,.42,2.9);g.rotateZ(Math.atan2(b[1]-a[1],b[0]-a[0]));g.translate((a[0]+b[0])/2,(a[1]+b[1])/2+.16,-.02);add(g,trim)}
      // name board (faces oncoming traffic)
      const board=new THREE.PlaneGeometry(9.2,1.72);board.rotateY(Math.PI);board.translate(0,8.55,-1.24);add(board,boardMat,false);
      const frame=new THREE.BoxGeometry(9.5,1.98,.12);frame.translate(0,8.55,-1.16);add(frame,trim);
      // lane signals
      for(const x of[-2.3,2.3]){
        const box=new THREE.BoxGeometry(.62,.62,.22);box.translate(x,archY(x)-.5,-1.3);add(box,new THREE.MeshStandardMaterial({color:0x17181a,roughness:.6}),false);
        const a=new THREE.Shape();a.moveTo(0,-.23);a.lineTo(.2,0);a.lineTo(.075,0);a.lineTo(.075,.22);a.lineTo(-.075,.22);a.lineTo(-.075,0);a.lineTo(-.2,0);a.closePath();
        const ag=new THREE.ShapeGeometry(a);ag.rotateY(Math.PI);ag.translate(x,archY(x)-.5,-1.42);add(ag,new THREE.MeshBasicMaterial({color:new THREE.Color(.15,3.2,.9)}),false);
      }
      // headwall colliders either side of the opening
      for(const side of[1,-1]){const nx=m.tz,nz=-m.tx,px=m.x-m.tx*1.25,pz=m.z-m.tz*1.25;W.colliders.wall(px+nx*side*(BORE_W+.25),pz+nz*side*(BORE_W+.25),px+nx*side*9.4,pz+nz*side*9.4,m.y-1.5,m.y+10,{type:'wall',t:.2})}
      // wing walls curving with the approach road
      for(let si=0;si<2;si++){
        const side=si?-1:1,G=new Geo(),sec=[];
        for(let a=1.1;a<=14.2;a+=1.87){
          W.sample(m.s-m.dir*a,o);const hm=this.h.wingH(m,(side*m.dir>0)?0:1,a),sd=side*m.dir,d=side*9.3*1;
          sec.push({x:o.x+o.nx*d,z:o.z+o.nz*d,ox:o.nx*side,oz:o.nz*side,yb:o.y-1.0,yt:o.y+Math.max(1.3,hm+.15),a});
        }
        const at=(S,out,y)=>[S.x+S.ox*out,y,S.z+S.oz*out];
        const quad=(a,b,c,d,uv)=>G.quad(a,b,c,d,uv);
        for(let k=0;k<sec.length-1;k++){
          const A=sec[k],B=sec[k+1],u0=A.a/3,u1=B.a/3;
          quad(at(A,0,A.yb),at(B,0,B.yb),at(B,.15,B.yt),at(A,.15,A.yt),[[u0,0],[u1,0],[u1,(B.yt-B.yb)/3],[u0,(A.yt-A.yb)/3]]);
          quad(at(A,.02,A.yt),at(B,.02,B.yt),at(B,.02,B.yt+.26),at(A,.02,A.yt+.26),[[u0,0],[u1,0],[u1,.09],[u0,.09]]);
          quad(at(A,.02,A.yt+.26),at(B,.02,B.yt+.26),at(B,.95,B.yt+.26),at(A,.95,A.yt+.26),[[u0,.1],[u1,.1],[u1,.4],[u0,.4]]);
          quad(at(A,.95,A.yt+.26),at(B,.95,B.yt+.26),at(B,.95,B.yt-.8),at(A,.95,A.yt-.8),[[u0,.4],[u1,.4],[u1,.7],[u0,.7]]);
          W.colliders.wall(A.x,A.z,B.x,B.z,Math.min(A.yb,B.yb),Math.max(A.yt,B.yt)+.3,{type:'wall',t:.25});
        }
        const E=sec[sec.length-1];G.quad(at(E,0,E.yb),at(E,.95,E.yb),at(E,.95,E.yt+.26),at(E,0,E.yt+.26),[[0,0],[.3,0],[.3,(E.yt-E.yb)/3],[0,(E.yt-E.yb)/3]]);
        const mesh=new THREE.Mesh(G.build(false),stone);mesh.castShadow=true;mesh.receiveShadow=true;mesh.name='wing'+mi;this.group.add(mesh);
      }
    });
  }

  _lights(){ // two travelling lamp lights so cars are lit by the tunnel fittings (warm white matching vault lamps)
    this.lights=[0,1].map(()=>{const l=new THREE.PointLight(0xfff1de,0,26,1.6);this.group.add(l);return l});this._o={};
  }
  _dimLamps(){ // the fittings themselves go dark where the show takes over
    const{lamps,boxes,fans}=this.fittings,c=new THREE.Color(),n={};
    // boxes and jet fans would cut grey holes in the pictures: they fold away inside the acts
    for(const f of[boxes,fans,lamps]){f.userData.full??=f.instanceMatrix.array.slice();const A=f.userData.full,D=f.instanceMatrix.array;for(let i=0;i<f.count;i++){const w=this.show.weights(this.w.nearest(A[i*16+12],A[i*16+14],n).s),z=Math.max(...w)>.4?0:1;for(let j=0;j<12;j++)D[i*16+j]=A[i*16+j]*z}f.instanceMatrix.needsUpdate=true}
    for(let i=0;i<lamps.count;i++){const A=lamps.userData.full,w=this.show.weights(this.w.nearest(A[i*16+12],A[i*16+14],n).s),k=1-.94*Math.max(...w);lamps.setColorAt(i,c.setRGB(k,k,k))}lamps.instanceColor.needsUpdate=true;
  }
  update(dt){
    this.show.update(dt);if(this._sk!==SHOW.uShowK.value){this._sk=SHOW.uShowK.value;this._dimLamps()}
    const k=env.inTunnel,c=this.ctx.car,cam=this.ctx.camera.position;
    const near=c&&c.s>this.t0-40&&c.s<this.t1+40;
    for(let i=0;i<2;i++){
      const l=this.lights[i];if(!near){l.intensity=0;env.show=0;continue}
      // cross-fade between successive lamp positions so nothing snaps
      const s=c.s/(LAMP_PITCH*2)-i*.5,f=s-Math.floor(s),ls=(Math.floor(s)+i*.5+.5)*LAMP_PITCH*2+(i?2:6),o=this.w.sample(ls,this._o);
      l.position.set(o.x+o.nx*(i?-1.4:1.4),o.y+5.1,o.z+o.nz*(i?-1.4:1.4));
      const w=this.show.weights(c.s),sw=env.show=w[0]+w[1]+w[2]+w[3],hu=x=>.5+.5*Math.cos(6.283*x),q=SHOW.uTime.value*.45-c.s*.012;
      l.color.setRGB(1*(1-sw)+.16*w[0]+.62*w[1]+1*w[2]+(.03+.97*hu(q))*w[3],.945*(1-sw)+.70*w[0]+.12*w[1]+.46*w[2]+(.70-.64*hu(q))*w[3],.87*(1-sw)+.95*w[0]+1*w[1]+.18*w[2]+(1-.45*hu(q))*w[3]);
      if(sw>.5){ // inside an act the two lights ride with the car, one high behind it and one low on the other side, in the two colours of the scene
        const t=SHOW.uTime.value,u=c.s-this.t0,ink=x=>{const k=hu(x),a=Math.min(1,k*2),b=Math.max(0,k*2-1);return[.03+.39*a+(.58)*b,.70-.60*a-.04*b,1-.45*b]},hit=(p,r)=>{const f=u/p-Math.round(u/p);return Math.exp(-f*f*p*p*r)},m=w.indexOf(Math.max(...w)),
        C=[[[.10,.95,.72],[.22,.38,1]],[[1,.08,.72],[.08,.72,1]],[[1,.46,.10],[1,.10,.30]],[ink(q),ink(q+.42)]][m][i],I=[8+3*Math.sin(t*1.3+i*2+u*.05),9+16*hit(24,.05),9+15*hit(42,.012),8+20*hit(8,.35)][m],p=this.w.sample(c.s-(this.show.dir||1)*(i?2.6:4.2),this._o),d=i?-3.3:2.4;
        l.position.set(p.x+p.nx*d,p.y+(i?1.7:3.9),p.z+p.nz*d);l.color.setRGB(...C);const sc=env.showCol||(env.showCol=[0,0,0,0,0,0,24]);for(let j=0;j<3;j++)sc[(i?3:0)+j]=C[j]*SHOW.uShowB.value;sc[6]=[34,24,42,8][m];l.intensity=I*2.6*SHOW.uShowB.value;continue}
      l.intensity=ls>this.t0&&ls<this.t1?24*Math.sin(Math.PI*f)*smoothstep(0,20,Math.min(ls-this.t0,this.t1-ls)):0;
    }
  }
}
