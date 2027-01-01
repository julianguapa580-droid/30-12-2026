import { DEFAULT_FOOTER_CONTENT } from "../constants/footerContent";

export const SITE_TITLE_SUFFIX = "Transporte Interprovincial · Perú";
export const SITE_BRAND_TAGLINE = "TRANSPORTE INTERPROVINCIAL · PERÚ";
export const SITE_HERO_TAGLINE = "VIAJES POR EL PERÚ";

export function getSiteName(content) {
  const raw = typeof content === "string" ? content : content?.brand_name;
  const name = typeof raw === "string" ? raw.trim() : "";
  return name || DEFAULT_FOOTER_CONTENT.brand_name;
}

export function buildSiteTitle(content) {
  return `${getSiteName(content)} | ${SITE_TITLE_SUFFIX}`;
}

export function buildSiteKicker(content) {
  return `${getSiteName(content)} · ${SITE_HERO_TAGLINE}`;
}

function upsertMeta(attribute, key, value) {
  if (typeof document === "undefined") return;
  let meta = document.head.querySelector(`meta[${attribute}="${key}"]`);
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute(attribute, key);
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", value);
}

export function buildSiteDescription(content) {
  const name = getSiteName(content);
  return `Reserva pasajes interprovinciales con ${name}. Consulta salidas, elige asientos y organiza tu viaje por el Perú.`;
}

export function applySiteBranding(content) {
  if (typeof document === "undefined") return;
  const name = getSiteName(content);
  const title = buildSiteTitle(name);
  document.title = title;
  upsertMeta("name", "application-name", name);
  upsertMeta("property", "og:site_name", name);
  upsertMeta("name", "description", buildSiteDescription(name));
  upsertMeta("property", "og:title", title);
}
