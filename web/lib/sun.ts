// Where the sun stands over the north on the longest day, and the inks that light prints with.
export type Light = { sky: string[]; snow: string[]; rock: string[]; green: string[]; haze: string };
export type Rgb = [number, number, number];
export type Inks = { sky: Rgb[]; snow: Rgb[]; rock: Rgb[]; green: Rgb[]; haze: Rgb };
const RAD = Math.PI / 180, DECLINATION = 23.44 * RAD, NOON = 12.05; // Local solar noon in Pakistan time at Fairy Meadows.

/** Compass direction and height of the sun, in degrees, at an hour of Pakistan time. */
export function sunAt(hour: number, latitude: number) {
  const turn = (hour - NOON) * 15 * RAD, lat = latitude * RAD;
  const height = Math.asin(Math.sin(lat) * Math.sin(DECLINATION) + Math.cos(lat) * Math.cos(DECLINATION) * Math.cos(turn));
  const azimuth = Math.atan2(-Math.sin(turn), Math.tan(DECLINATION) * Math.cos(lat) - Math.sin(lat) * Math.cos(turn));
  return { height: height / RAD, azimuth: ((azimuth / RAD) + 360) % 360 };
}

const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => a.map((v, i) => v + (b[i]! - v) * t) as Rgb;
const read = (l: Light): Inks => ({ sky: l.sky.map(rgb), snow: l.snow.map(rgb), rock: l.rock.map(rgb), green: l.green.map(rgb), haze: rgb(l.haze) });
const blend = (a: Inks, b: Inks, t: number): Inks => {
  const all = (k: "sky" | "snow" | "rock" | "green") => a[k].map((c, i) => mix(c, b[k][i]!, t));
  return { sky: all("sky"), snow: all("snow"), rock: all("rock"), green: all("green"), haze: mix(a.haze, b.haze, t) };
};
const ramp = (v: number, from: number, to: number) => { const t = Math.min(1, Math.max(0, (v - from) / (to - from))); return t * t * (3 - 2 * t); };

/** Night turns to dawn as the sun nears the horizon, dawn to day as it climbs, and back again. */
export function inksAt(hour: number, latitude: number, lights: Record<"dawn" | "day" | "dusk" | "moon", Light>) {
  const sun = sunAt(hour, latitude), low = read(hour < NOON ? lights.dawn : lights.dusk);
  const inks = sun.height < 6 ? blend(read(lights.moon), low, ramp(sun.height, -9, 1)) : blend(low, read(lights.day), ramp(sun.height, 14, 34));
  const night = 1 - ramp(sun.height, -6, 0); // A moon in the south-west takes over the light.
  return { inks, light: { azimuth: night > 0.5 ? 235 : sun.azimuth, height: night > 0.5 ? 32 : Math.max(6, sun.height) }, sun };
}

export const clock = (hour: number) => {
  const minutes = Math.round(hour * 12) * 5, h = Math.floor(minutes / 60) % 24;
  return `${h % 12 || 12}:${String(minutes % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};
