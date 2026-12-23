// Sun, moon and star-sphere orientation for Tielimaiti pass. World: +X east, +Y up, +Z south.
// env.hour is LOCAL APPARENT SOLAR time (solar noon = 12:00), not Beijing time.
const D2R = Math.PI / 180, TAU = Math.PI * 2;
export const LAT = 42.48 * D2R, LON = 83.41 * D2R;
const EPS = 23.44 * D2R;

/** direction from hour angle (rad, +west) and declination */
export function eqToDir(ha, dec, out) {
  const cd = Math.cos(dec), sd = Math.sin(dec), ch = Math.cos(ha);
  const E = -cd * Math.sin(ha), N = Math.cos(LAT) * sd - Math.sin(LAT) * cd * ch, U = Math.sin(LAT) * sd + Math.cos(LAT) * cd * ch;
  return out.set(E, U, -N);
}

export function solve(day, hour, out) {
  // sun
  const lon = TAU * (day + hour / 24 - 80.2) / 365.25 + .0167 * 2 * Math.sin(TAU * (day - 3) / 365.25);
  const dec = Math.asin(Math.sin(EPS) * Math.sin(lon)), ra = Math.atan2(Math.cos(EPS) * Math.sin(lon), Math.cos(lon));
  const ha = (hour - 12) * 15 * D2R;
  eqToDir(ha, dec, out.sun);
  // moon: elongation chosen so that day 200 has a waxing gibbous moon lighting the evening and night
  const elong = (132 + (day - 200) * 12.19 + (hour - 21) * .508) * D2R;
  const ml = lon + elong, mb = 3.2 * D2R * Math.sin(ml * 1.7 + 1.1);
  const sm = Math.sin(ml), cm = Math.cos(ml), cb = Math.cos(mb), sb = Math.sin(mb);
  const x = cb * cm, y = cb * sm * Math.cos(EPS) - sb * Math.sin(EPS), z = cb * sm * Math.sin(EPS) + sb * Math.cos(EPS);
  eqToDir(ha + ra - Math.atan2(y, x), Math.asin(z), out.moon);
  out.moonIllum = (1 - Math.cos(elong)) / 2;
  // world -> equatorial rotation (for stars / Milky Way)
  const L = ra + ha, sl = Math.sin(L), cl = Math.cos(L), sf = Math.sin(LAT), cf = Math.cos(LAT);
  // rows of eq->world are [-sl,cl,0],[cf cl,cf sl,sf],[sf cl,sf sl,-cf]; world->eq is its transpose
  out.eq.set(-sl, cf * cl, sf * cl, cl, cf * sl, sf * sl, 0, sf, -cf);
  return out;
}
