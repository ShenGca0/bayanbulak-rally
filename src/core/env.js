// ENV: shared time/weather state. Written ONLY by src/sky (stub: src/stubs/sky.js). Everyone else reads.
import {Vector2,Vector3,Color} from 'three';
export const WEATHERS=['clear','cloudy','overcast','rain','storm','fog','snow','blizzard','dust'];
export const env={hour:15.5,day:200,timeScale:60,weather:'clear',nextWeather:null,blend:1, // timeScale = game seconds per real second
  cloud:.15,rain:0,snowfall:0,fog:0,dust:0,wetness:0,puddle:0,snowCover:0,ice:0,temperature:12,lightning:0,
  wind:new Vector2(3,1),sunDir:new Vector3(.4,.7,.2),sunColor:new Color(1,.95,.86),sunIntensity:4,moonDir:new Vector3(-.4,.5,-.2),night:0,exposure:1,
  inTunnel:0, // 0..1, written by main from camera position
  showCol:null, // [r,g,b, r,g,b, metres between arches]: the two colours of the act
  sunSync:false, // film: mountain shadows follow the sun on every frame instead of in strips
  show:0, // 0..1, how far the car is inside one of the tunnel's light shows (written by src/terrain)
  autoCycle:true};
// live uniforms. Put these exact objects into your shaders so they update automatically.
export const U={uTime:{value:0},uWet:{value:0},uPuddle:{value:0},uSnow:{value:0},uIce:{value:0},uRain:{value:0},uSnowfall:{value:0},uDust:{value:0},uWind:{value:env.wind},uSunDir:{value:env.sunDir},uSunColor:{value:env.sunColor},uNight:{value:0},uCarPos:{value:new Vector3()},uLightning:{value:0},uTunnel:{value:0}};
// last frame's picture and its depth for reflections. three clones material uniforms, so textures that are swapped every frame must be read from these exact objects
export const SSR={uSsrCol:{value:null},uSsrDepth:{value:null}};
export function syncUniforms(dt){U.uTime.value+=dt;U.uWet.value=env.wetness;U.uPuddle.value=env.puddle;U.uSnow.value=env.snowCover;U.uIce.value=env.ice;U.uRain.value=env.rain;U.uSnowfall.value=env.snowfall;U.uDust.value=env.dust;U.uNight.value=env.night;U.uLightning.value=env.lightning;U.uTunnel.value=env.inTunnel}
