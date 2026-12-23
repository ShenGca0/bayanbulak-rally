// EXT_disjoint_timer_query_webgl2 wrapper. Segments must not overlap. timings[name] = smoothed milliseconds.
export class GpuTimer {
  constructor(renderer) {
    const gl = this.gl = renderer.getContext();
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.timings = {}; this.free = []; this.pending = []; this.active = false;
  }
  begin(name) {
    if (!this.ext || this.active || this.pending.length > 96) return;
    const q = this.free.pop() || this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.pending.push({ q, name }); this.active = true;
  }
  end() {
    if (!this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.active = false;
  }
  poll() {
    if (!this.ext) return;
    const gl = this.gl, disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.pending.length) {
      const p = this.pending[0];
      if (!gl.getQueryParameter(p.q, gl.QUERY_RESULT_AVAILABLE)) break;
      if (!disjoint) {
        const ms = gl.getQueryParameter(p.q, gl.QUERY_RESULT) / 1e6, old = this.timings[p.name];
        this.timings[p.name] = old === undefined ? ms : old + (ms - old) * .1;
      }
      this.free.push(p.q); this.pending.shift();
    }
  }
}
