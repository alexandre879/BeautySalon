import type { Asset } from "@/lib/types";

type Props = {
  asset: Asset | null | undefined;
  alt?: string;
  sizes?: string;
  className?: string;
  priority?: boolean;
  /** Use the asset's dominant colour as a placeholder background. */
  placeholder?: boolean;
  style?: React.CSSProperties;
};

/** Responsive image from a processed media asset (WebP variants + dominant colour placeholder). */
export default function SmartImage({ asset, alt, sizes = "100vw", className, priority, placeholder = true, style }: Props) {
  if (!asset) return null;
  const candidates: [string, number][] = [
    [asset.sm, Math.min(640, asset.width)],
    [asset.md, Math.min(1280, asset.width)],
    [asset.lg, Math.min(2048, asset.width)],
    [asset.url, asset.width],
  ];
  const seen = new Set<string>();
  const srcSet = candidates
    .filter(([url, w]) => url && w > 0 && !seen.has(url) && seen.add(url))
    .map(([url, w]) => `${url} ${w}w`)
    .join(", ");
  const altText = alt ?? (typeof asset.alt === "string" ? asset.alt : "");
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={asset.md || asset.url}
      srcSet={srcSet}
      sizes={sizes}
      alt={altText}
      width={asset.width || undefined}
      height={asset.height || undefined}
      loading={priority ? "eager" : "lazy"}
      decoding={priority ? "sync" : "async"}
      fetchPriority={priority ? "high" : "auto"}
      className={className}
      style={{ backgroundColor: placeholder ? asset.color : undefined, ...style }}
    />
  );
}
