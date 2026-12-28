import type { PhotoInfo } from "@/lib/photos";

/** A photo with the credit its licence asks for. */
export function Photo({ photo, className = "", eager = false }: { photo: PhotoInfo; className?: string; eager?: boolean }) {
  return (
    <figure className={className}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/photos/${photo.file}.webp`} alt={photo.alt} width={photo.width} height={photo.height} loading={eager ? "eager" : "lazy"} decoding="async" className="w-full rounded-2xl" />
      <figcaption className="mt-2 text-[0.88rem] text-muted"><Credit photo={photo} /></figcaption>
    </figure>
  );
}

export function Credit({ photo }: { photo: PhotoInfo }) {
  return <>Photo: <a href={photo.page} target="_blank" rel="noopener" className="underline underline-offset-2 hover:text-ink">{photo.artist}</a>, {photo.licence_url ? <a href={photo.licence_url} target="_blank" rel="noopener license" className="underline underline-offset-2 hover:text-ink">{photo.licence}</a> : photo.licence}</>;
}
