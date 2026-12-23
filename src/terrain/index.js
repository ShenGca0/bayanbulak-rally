// TERRAIN module: mountain, road, roadside engineering and the tunnel.
import * as THREE from 'three';
import {env,U} from '../core/env.js';
import {RoadIndex} from './common.js';
import {Heights} from './heights.js';
import {buildLayout} from './layout.js';
import {buildLayers,noiseTexture} from './textures.js';
import {satTexture,normalMap,SunMask} from './maps.js';
import {terrainMaterial} from './terrainMat.js';
import {roadMaterial} from './roadMat.js';
import {TerrainLOD} from './lod.js';
import {Road} from './road.js';
import {Furniture} from './furniture.js';
import {Tunnel} from './tunnel.js';
import {TU} from './glsl.js';

export async function create(ctx){
  const t0=performance.now(),timing={},mark=k=>{timing[k]=Math.round(performance.now()-t0)};
  const {world,scene,renderer}=ctx,quality=ctx.quality||'high';
  const group=new THREE.Group();group.name='terrain';scene.add(group);

  const road=new RoadIndex(world),heights=new Heights(world,road),layout=buildLayout(world,road);heights.layout=layout;
  mark('layout');

  const layers=await buildLayers(ctx,quality==='low'||quality==='medium'?512:1024);mark('layers');
  const aniso=Math.min(8,ctx.assets?ctx.assets.maxAniso:8);
  const maps={sat:await satTexture(world,aniso),normal:normalMap(world),noise:noiseTexture()};mark('maps');

  const tm=terrainMaterial(maps,layers,quality),rm=roadMaterial(maps,layers);
  heights.mouths.forEach((m,i)=>{TU.uMouth.value[i].set(m.x,m.y,m.z,0);TU.uMouthT.value[i].set(m.tx,m.tz)});

  const lod=new TerrainLOD(heights,road,tm.mat,tm.depth,quality);group.add(lod.mesh,lod.pre);mark('lodInit');
  const roadMesh=new Road(world,road,heights,layout,rm,tm.mat);group.add(roadMesh.mesh,roadMesh.apron);mark('road');
  const furniture=new Furniture(ctx,road,layout,heights,tm.mat);group.add(furniture.group);mark('furniture');
  const tunnel=world.hasTunnel?new Tunnel(ctx,road,heights,layers):{group:new THREE.Group(),update(){}};group.add(tunnel.group);mark('tunnel');

  const sunMask=new SunMask(renderer,world);TU.uSunMask.value=sunMask.texture;
  const fwd=new THREE.Vector3();
  console.info('[terrain] ready',JSON.stringify(timing),'textures:',layers.used.join(',')||'procedural');

  const api={
    group,lod,road:roadMesh,furniture,tunnel,heights,layout,timing,textures:layers.used,sunMask,
    update(dt){
      const cam=ctx.camera;
      TU.uViewPos.value.copy(cam.position);
      lod.update(cam);
      roadMesh.update(cam);
      sunMask.update(env.sunDir);
      TU.uSunMaskK.value=THREE.MathUtils.smoothstep(env.sunDir.y,.01,.08);
      const car=ctx.car;
      if(car){fwd.set(0,0,1).applyQuaternion(car.quat);const l=Math.hypot(fwd.x,fwd.z)||1;TU.uCarFwd.value.set(fwd.x/l,0,fwd.z/l);TU.uLights.value=car.lights?1:0}
      furniture.update(dt);
      tunnel.update(dt);
    }
  };
  return api;
}
