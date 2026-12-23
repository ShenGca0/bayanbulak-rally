// CARS dispatcher: build(id, ctx) -> CarVisual.
import * as polo from './polo.js';
import * as quattro from './quattro.js';
import * as delta from './delta.js';
import * as impreza from './impreza.js';

const BUILDERS = { polo, quattro, delta, impreza };
export async function create(ctx) {
  return {
    build(id, c = ctx) { const spec = c.CARS[id] || c.CARS.polo; return BUILDERS[spec.id].build(c, spec); },
    update() {},
  };
}
