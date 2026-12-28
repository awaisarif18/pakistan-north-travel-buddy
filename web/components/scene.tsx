import photographed from "@/content/photographed.json";
import { View } from "./view";

const FOCUS = photographed as Record<string, number>;

/** A place in a list or on a card: its photo, or its drawn view when we have no photo we are sure of. */
export function Scene({ slug, small = false, className = "", children }: { slug: string; small?: boolean; className?: string; children?: React.ReactNode }) {
  if (!(slug in FOCUS)) return <View slug={slug} small={small} className={className}>{children}</View>;
  return (
    <div className={`relative overflow-hidden bg-night ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/photos/${slug}${small ? "-small" : ""}.webp`} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-out-soft group-hover:scale-[1.04] motion-reduce:transition-none" style={{ objectPosition: `50% ${FOCUS[slug]}%` }} />
      {children}
    </div>
  );
}
export const pictured = (slug: string) => slug in FOCUS;
