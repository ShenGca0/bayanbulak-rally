// Nitrous: a bottle that empties in about three and a half seconds. In pop mode it is only refilled by the boxes standing on the road (src/fx/crates.js);
// in plain mode there are no boxes and it fills by itself.
export const BURN = 3.4, START = .5, MIN = .03, REFILL = 40, REST = 1.5; // seconds from empty to full, and how long it waits after a burst
export function createNitro(bus) {
  let on = false, fade = 0, held = false, rest = 0;
  const N = {
    tank: START, k: 0, auto: false, get on() { return on; },
    reset(full) { if (full) N.tank = full === true ? START : full; if (on) { on = false; bus.emit('nitro', { on: false }); } fade = N.k = rest = 0; },
    fill(x) { N.tank = Math.min(1, N.tank + x); },
    update(dt, want, sim, live) {
      const can = live && !sim.hold && sim.controls.throttle > .25 && sim.pt.gear > 0 && sim.fwd > 1;
      const next = !!want && can && N.tank > (on ? 0 : MIN);
      if (next !== on) { on = next; bus.emit('nitro', { on, tank: N.tank }); }
      if (want && !held && live && N.tank <= MIN) bus.emit('nitroempty', {}); held = !!want;
      if (on) N.tank = Math.max(0, N.tank - dt / BURN), rest = REST;
      else if (N.auto && live) { if (rest > 0) rest -= dt; else N.tank = Math.min(1, N.tank + dt / REFILL); }
      fade += ((on ? 1 : 0) - fade) * (1 - Math.exp(-dt * (on ? 11 : 7))); N.k = fade < .004 ? 0 : fade; sim.nos = N.k;
    },
  };
  return N;
}
