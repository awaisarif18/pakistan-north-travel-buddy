// Server only in practice: every photo with its credit (tools/get_photos.py). The browser gets only lib/lookup.ts.
import photos from "@/content/photos.json";

export type PhotoInfo = { file: string; width: number; height: number; alt: string; focus: number; artist: string; licence: string; licence_url: string; page: string };
export const allPhotos = photos as Record<string, PhotoInfo[]>;
export const photosOf = (slug: string): PhotoInfo[] => allPhotos[slug] ?? [];
