// ASSETS: ctx.assets.tex(name,{srgb,repeat,aniso}) -> THREE.Texture (shared instance, filled when decoded). Files: src/assets/tex/<name>.(webp|jpg|png), auto-inlined.
import * as THREE from 'three';import files from 'virtual:tex';
export class Assets{constructor(renderer){this.c=new Map();this.pending=[];this.maxAniso=renderer?renderer.capabilities.getMaxAnisotropy():8}
  has(n){return!!files[n]} url(n){return files[n]} names(){return Object.keys(files)}
  tex(n,o={}){const k=n+JSON.stringify(o);if(this.c.has(k))return this.c.get(k);const t=new THREE.Texture();t.name=n;t.wrapS=t.wrapT=o.repeat===false?THREE.ClampToEdgeWrapping:THREE.RepeatWrapping;t.anisotropy=Math.min(o.aniso??8,this.maxAniso);t.colorSpace=o.srgb?THREE.SRGBColorSpace:THREE.NoColorSpace;this.c.set(k,t);
    if(files[n]){const im=new Image();const p=new Promise(r=>{im.onload=()=>{t.image=im;t.needsUpdate=true;r()};im.onerror=r});im.src=files[n];this.pending.push(p)}
    else{const c=document.createElement('canvas');c.width=c.height=4;const g=c.getContext('2d');g.fillStyle=/normal/.test(n)?'#8080ff':/orh/.test(n)?'#ffcc80':'#888';g.fillRect(0,0,4,4);t.image=c;t.needsUpdate=true;console.warn('[assets] missing',n)}return t}
  ready(){return Promise.all(this.pending)}}
