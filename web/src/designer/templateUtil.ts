import type { Sign, Template } from "../../../src/core/types";
import * as api from "../api";
import { logoVersion } from "../logoVersion";
import type { LogoSource } from "./SignCanvas";

/** key-order-independent fingerprint (server JSON and local objects list keys in different orders) */
const canon = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canon) : v && typeof v === "object"
    ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k, x]) => x !== undefined && k !== "updatedAt").sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, canon(x)]))
    : v;
export const strip = (t: Template | null | undefined) => (t ? JSON.stringify(canon(t)) : "");
const LONG = "Deep Field Chronograph Automatic Edition";

export function slugId(name: string, taken: Template[]) {
  const root = name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 34) || "template";
  if (!taken.some((t) => t.id === root)) return root;
  let n = 2;
  while (taken.some((t) => t.id === `${root}-${n}`)) n++;
  return `${root}-${n}`;
}

export function sampleSign(t: Template, brand: api.BrandWithLogo | undefined, long: boolean): Sign {
  return {
    id: "sample", brandId: brand?.id ?? "sample", kind: t.kind, templateId: t.id, prefix: "SELECT",
    collection: long ? LONG : brand?.collections[0] ?? "Harbor Line", percent: 50, offLabel: "OFF*",
    price: 199, wasPrice: 395, priceLabel: "NOW", footer: "*MSRP", copies: 1,
  };
}
export const logoSource = (b: api.BrandWithLogo | undefined): LogoSource | null =>
  b?.logo ? { url: api.logoUrl(b.id, logoVersion(b)), aspect: b.logo.aspect, scale: b.logoScale } : null;
