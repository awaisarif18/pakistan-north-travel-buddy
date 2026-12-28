const line = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const LINKS: [label: string, href: string, icon: React.ReactNode][] = [
  ["Website", "https://awaisarif.tech", <g key="i" {...line}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 2.500 4 5.500 4 9s-1 6.500-4 9c-3-2.500-4-5.500-4-9s1-6.500 4-9Z" /></g>],
  ["LinkedIn", "https://www.linkedin.com/in/muhammadawaisarif/", <path key="i" fill="currentColor" d="M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Zm2 7v8h2.700v-8Zm1.350-4.200a1.550 1.550 0 1 0 0 3.100 1.550 1.550 0 0 0 0-3.100ZM10.300 10v8H13v-4.300c0-1.200.6-1.900 1.600-1.900s1.500.7 1.500 1.900V18h2.700v-4.800c0-2.200-1.200-3.400-3-3.400-1.200 0-2.200.5-2.800 1.500V10Z" />],
  ["GitHub", "https://github.com/awaisarif18", <path key="i" fill="currentColor" d="M12 1.500a10.500 10.500 0 0 0-3.320 20.460c.53.100.72-.23.72-.5v-1.780c-2.920.63-3.540-1.410-3.540-1.410-.48-1.210-1.170-1.540-1.170-1.540-.95-.65.07-.64.07-.64 1.060.07 1.610 1.090 1.610 1.090.94 1.610 2.460 1.140 3.060.87.1-.68.37-1.140.67-1.400-2.330-.27-4.780-1.170-4.780-5.190 0-1.150.41-2.080 1.080-2.820-.11-.26-.47-1.330.1-2.780 0 0 .88-.28 2.890 1.080a10 10 0 0 1 5.260 0c2-1.360 2.890-1.080 2.890-1.080.57 1.450.21 2.520.1 2.780.67.74 1.080 1.670 1.080 2.820 0 4.030-2.460 4.920-4.800 5.180.38.32.71.96.71 1.940v2.880c0 .28.19.61.73.5A10.500 10.500 0 0 0 12 1.500Z" />],
  ["Instagram", "https://www.instagram.com/m.awais_arif", <g key="i" {...line}><rect x="3.500" y="3.500" width="17" height="17" rx="5" /><circle cx="12" cy="12" r="4" /><path d="M17 7h.01" /></g>],
  ["Email", "mailto:m.awaisarif17@gmail.com", <g key="i" {...line}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m4 7 8 6 8-6" /></g>],
];

/** Who made the site, and where to find them. */
export const Maker = () => (
  <section aria-labelledby="maker" className="mx-auto flex max-w-[80rem] flex-wrap items-center justify-between gap-x-10 gap-y-5 border-t border-white/15 px-5 py-7 sm:px-8">
    <div>
      <h2 id="maker"><span className="block text-[0.95rem] text-white/80">Designed and built by</span> <span className="lettered mt-1 text-[clamp(1.3rem,6.6vw,1.7rem)] leading-tight" data-c="Muhammad Awais Arif">Muhammad Awais Arif</span></h2>
      <p className="mt-1.5 text-[0.95rem] text-white/80">Lahore, Pakistan</p>
    </div>
    <ul className="-mx-2 flex flex-wrap gap-1">
      {LINKS.map(([label, href, icon]) => (
        <li key={label}><a href={href} {...(href.startsWith("http") && { target: "_blank", rel: "me noopener" })} className="flex min-h-11 items-center gap-2 rounded-lg px-2.5 font-semibold hover:bg-white/15"><svg viewBox="0 0 24 24" className="size-5 shrink-0 text-glow" aria-hidden>{icon}</svg>{label}</a></li>
      ))}
    </ul>
  </section>
);
