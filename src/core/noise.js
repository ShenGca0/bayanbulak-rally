// Deterministic value/simplex-like noise shared by CPU code. All functions are pure.
export function rng(seed){let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
export function hash2(ix,iz,seed=0){let h=Math.imul(ix|0,374761393)^Math.imul(iz|0,668265263)^Math.imul(seed|0,1274126177);h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967296}
export function vnoise(x,z,seed=0){const ix=Math.floor(x),iz=Math.floor(z),fx=x-ix,fz=z-iz,u=fx*fx*fx*(fx*(fx*6-15)+10),v=fz*fz*fz*(fz*(fz*6-15)+10);const a=hash2(ix,iz,seed),b=hash2(ix+1,iz,seed),c=hash2(ix,iz+1,seed),d=hash2(ix+1,iz+1,seed);return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v} // 0..1
export function fbm(x,z,oct=4,seed=0){let s=0,a=.5,t=0;for(let i=0;i<oct;i++){s+=a*vnoise(x,z,seed+i*17);t+=a;a*=.5;const nx=x*1.6+z*1.2;z=z*1.6-x*1.2;x=nx}return s/t}
export function ridged(x,z,oct=3,seed=0){let s=0,a=.5,t=0;for(let i=0;i<oct;i++){const n=1-Math.abs(vnoise(x,z,seed+i*31)*2-1);s+=a*n*n;t+=a;a*=.5;const nx=x*1.6+z*1.2;z=z*1.6-x*1.2;x=nx}return s/t}
export const clamp=(x,a,b)=>x<a?a:x>b?b:x,lerp=(a,b,t)=>a+(b-a)*t,smoothstep=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)};
