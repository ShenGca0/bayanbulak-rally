// Public car state (ctx.car). Every field of the stub's makeCarState() plus extras. Pure: no DOM.
import { Vector3, Quaternion } from 'three';

export function makeCarState() {
  return {
    id: '', spec: null,
    pos: new Vector3(), quat: new Quaternion(), vel: new Vector3(), angVel: new Vector3() /* world, rad/s */, accel: new Vector3() /* world, m/s² */,
    speed: 0 /* m/s, always >= 0 */, fwd: 0 /* m/s along car forward, signed */,
    rpm: 1500, gear: 1 /* -1 R, 0 N, 1..6 */, throttle: 0, brake: 0, steer: 0 /* -1..1, + = left */, handbrake: 0,
    clutch: 0 /* 0 engaged .. 1 open */, boost: 0 /* 0..1 */, boostBar: 0 /* bar */, shifting: false, shiftSoon: 0 /* -1..1: a gear change is this close, + up */, rough: 0, impact: 0 /* 0..1 for the one frame of a hit */, impactDir: new Vector3(0, 0, 1) /* body frame, the way the car is pushed */, nitro: 0, limiter: false, ignition: true, lights: false, horn: false,
    s: 0, d: 0, tunnel: false, airborne: false, wrongWay: false, dirt: 0, snowOn: 0, wet: 0,
    abs: false, tc: false, esc: false /* assist currently intervening */, antiLag: false, onRoad: true, upsideDown: false,
    slipAngle: 0 /* body side slip, rad, + = velocity points left of nose */, gForce: new Vector3() /* body frame, g */,
    damage: { total: 0, engine: 0, gearbox: 0, susp: [0, 0, 0, 0], body: 0, lights: 0 },
    wheels: [0, 1, 2, 3].map(i => ({
      i, pos: new Vector3() /* wheel centre, world */, contact: true, contactPos: new Vector3(), contactNormal: new Vector3(0, 1, 0), surf: 0,
      slipRatio: 0, slipAngle: 0, slip: 0 /* 0..1 tyre sliding intensity */, load: 3000 /* N */, angVel: 0 /* rad/s */, spin: 0 /* rad */, steer: 0 /* rad */,
      compression: 0.5 /* 0 full droop .. 1 full bump */, travel: 0 /* m from static ride height, + = bump */, brakeTemp: 60, tireTemp: 60, water: 0 /* 0..1 */, snow: 0 /* 0..1 */,
      slipSpeed: 0 /* m/s of rubber over ground */,
    })),
  };
}
