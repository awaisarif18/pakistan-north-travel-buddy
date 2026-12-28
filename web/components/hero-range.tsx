"use client";
import { useEffect, useRef, useState } from "react";
import hero from "@/content/hero.json";
import { clock, inksAt, type Rgb } from "@/lib/sun";

const VERTEX = `attribute vec2 p; varying vec2 v; void main(){ v = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0.,1.); }`;
// Six grey pictures in one file: direction east, direction south, snow, green, haze, land. Inks are chosen in flat steps.
const FRAGMENT = `precision highp float; varying vec2 v; uniform sampler2D data; uniform float top, px; uniform vec3 sun, haze;
uniform vec3 sky[8], snow[4], rock[4], green[4];
float layer(float n, vec2 q){ return texture2D(data, vec2(q.x, (n + clamp(q.y, .002, .998)) / 6.)).r; }
vec3 pick(vec3 a, vec3 b, vec3 c, vec3 d, float t){ return t < 1. ? mix(a,b,t) : t < 2. ? mix(b,c,t-1.) : mix(c,d,t-2.); }
float over(float edge, float x, float w){ return smoothstep(edge-w, edge+w, x); }
void main(){
  float band = floor(clamp(v.y/.80, 0., .9999)*16.)*.5; vec3 back = sky[7];
  for (int i=0;i<7;i++) if (band >= float(i) && band < float(i+1)) back = mix(sky[i], sky[i+1], band-float(i));
  vec2 q = vec2(v.x, (v.y-top)/(1.-top)); float land = q.y < 0. ? 0. : smoothstep(.42,.58, layer(5.,q));
  vec3 n = vec3(layer(0.,q)*2.-1., layer(1.,q)*2.-1., 0.); n.z = sqrt(max(.01, 1.-dot(n.xy,n.xy)));
  vec3 s = normalize(vec3(n.xy*1.5, n.z)); float lit = dot(s, sun), w = .02;
  float t = .5*(over(-.1,lit,w)+over(.08,lit,w)+over(.24,lit,w)+over(.4,lit,w)+over(.56,lit,w)+over(.74,lit,w));
  vec3 c = mix(pick(rock[0],rock[1],rock[2],rock[3],t), pick(green[0],green[1],green[2],green[3],t), over(.5, layer(3.,q), .16));
  c = mix(c, pick(snow[0],snow[1],snow[2],snow[3],t), over(.5, layer(2.,q), .16));
  float far = floor(clamp((layer(4.,q)-.1)/.8, 0., 1.)*6.+.5)*.12; c = mix(c, haze, far);
  gl_FragColor = vec4(mix(back, c, land), 1.);
}`;

function painter(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const gl = canvas.getContext("webgl", { antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null; // The still picture stays.
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(program, 0, "p");
  gl.vertexAttribPointer(gl.getAttribLocation(program, "p"), 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, image);
  for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, key, value);
  const at = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform1f(at("top"), hero.top);
  const places = { sun: at("sun"), haze: at("haze"), sky: at("sky"), snow: at("snow"), rock: at("rock"), green: at("green") };
  const flat = (colours: Rgb[]) => new Float32Array(colours.flat());
  return (hour: number) => {
    const { inks, light } = inksAt(hour, hero.latitude, hero.light), a = (light.azimuth * Math.PI) / 180, b = (light.height * Math.PI) / 180;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform3f(places.sun, Math.sin(a) * Math.cos(b), -Math.cos(a) * Math.cos(b), Math.sin(b));
    gl.uniform3fv(places.haze, inks.haze);
    gl.uniform3fv(places.sky, flat(inks.sky)); gl.uniform3fv(places.snow, flat(inks.snow)); gl.uniform3fv(places.rock, flat(inks.rock)); gl.uniform3fv(places.green, flat(inks.green));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

const START = 4.2, REST = 18.75;

/** Nanga Parbat from Fairy Meadows. The slider moves the sun over the real shape of the mountain. */
export function HeroRange({ children }: { children: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null), paint = useRef<((hour: number) => void) | null>(null), frame = useRef(0);
  const [hour, setHour] = useState(REST), [live, setLive] = useState(false);

  useEffect(() => {
    let gone = false;
    const image = new Image();
    image.src = "/views/hero-data.webp";
    image.decode().then(() => {
      if (gone || !canvas.current) return;
      paint.current = painter(canvas.current, image);
      if (!paint.current) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) { paint.current(REST); setLive(true); return; }
      paint.current(START); // One day passes as the page opens, then it rests at sunset.
      setLive(true);
      const began = performance.now(), LENGTH = 6500;
      const step = (now: number) => {
        const t = Math.min(1, (now - began) / LENGTH), eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
        setHour(START + (REST - START) * eased);
        if (t < 1) frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    }).catch(() => { /* The still picture stays. */ });
    return () => { gone = true; cancelAnimationFrame(frame.current); };
  }, []);
  useEffect(() => { paint.current?.(hour); }, [hour]);

  return (
    <section data-sky className="view peak-quiet h-svh max-h-[70rem] min-h-[42rem]">
      <div className="view-frame" style={{ "--ratio": 16 / 9, "--focus": 0.6, "--rise": 1 } as React.CSSProperties}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/views/hero.webp" alt="Nanga Parbat seen from Fairy Meadows, drawn from terrain heights" width={1600} height={900} fetchPriority="high" />
        <canvas ref={canvas} width={1920} height={1080} aria-hidden className={`transition-opacity duration-700 ${live ? "" : "opacity-0"}`} />
        {hero.peaks.map((p) => <span key={p.name} className="peak" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>{p.name}</span>)}
      </div>
      <div className="absolute inset-0 bg-linear-[115deg] from-night-deep/55 via-night-deep/15 via-45% to-transparent to-65%" />
      {children}
      {live && (
        <div className="arrive absolute inset-x-0 bottom-0 bg-linear-to-t from-night-deep/80 to-transparent px-5 pb-5 pt-16 text-white sm:px-8">
          <label className="mx-auto flex max-w-[80rem] flex-col gap-1 sm:flex-row sm:items-center sm:gap-5">
            <span className="shrink-0 text-[0.95rem] font-semibold">Fairy Meadows, <span className="inline-block min-w-[4.4rem] tabular-nums">{clock(hour)}</span></span>
            <input type="range" className="time w-full sm:max-w-md" min={3} max={21.5} step={0.05} value={hour} aria-label="Time of day" aria-valuetext={clock(hour)}
              onChange={(e) => { cancelAnimationFrame(frame.current); setHour(Number(e.target.value)); }} />
            <span className="hidden text-[0.95rem] text-white/80 lg:inline">Move the sun across the mountain</span>
          </label>
        </div>
      )}
    </section>
  );
}
