// GLSL snippets + shader injection helper shared by the props materials.
export const NOISE_GLSL = /* glsl */`
float ph21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float pvn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(ph21(i),ph21(i+vec2(1,0)),f.x),mix(ph21(i+vec2(0,1)),ph21(i+vec2(1,1)),f.x),f.y);}
`;

/** onBeforeCompile wrapper with chaining and a stable cache key */
export function patch(mat, key, fn) {
  const prev = mat.onBeforeCompile, pk = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = function (sh, r) { prev?.call(this, sh, r); fn(sh, r); };
  mat.customProgramCacheKey = () => (pk ? pk() : '') + '|' + key;
  return mat;
}

/** replace and fail loudly (once) if a chunk name moved */
export function rep(src, what, by) {
  if (!src.includes(what)) console.error('[props] shader chunk missing', what);
  return src.replace(what, by);
}
