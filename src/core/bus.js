const m=new Map();export const bus={on(t,f){(m.get(t)||m.set(t,[]).get(t)).push(f);return()=>{const a=m.get(t);a.splice(a.indexOf(f),1)}},emit(t,d){const a=m.get(t);if(a)for(const f of a)f(d)}};
