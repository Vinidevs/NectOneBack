export interface Coordenadas {
  lat: number;
  lng: number;
}

const RAIO_TERRA_KM = 6371;
const rad = (graus: number) => (graus * Math.PI) / 180;

/** Distância em linha reta (fórmula de Haversine), em km com uma casa decimal. */
export function distanciaKm(a: Coordenadas, b: Coordenadas): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * RAIO_TERRA_KM * Math.asin(Math.sqrt(h)) * 10) / 10;
}

/**
 * Retângulo que contém o círculo de `raioKm` em volta do ponto. Serve de
 * pré-filtro no banco (índice simples em lat/lng); o corte exato pelo raio é
 * feito depois com `distanciaKm`.
 */
export function caixaEnvolvente({ lat, lng }: Coordenadas, raioKm: number) {
  const dLat = raioKm / 111.32;
  const dLng = raioKm / (111.32 * Math.max(Math.cos(rad(lat)), 0.01));
  return { latMin: lat - dLat, latMax: lat + dLat, lngMin: lng - dLng, lngMax: lng + dLng };
}

/** Lê lat/lng de query string; devolve null se faltar um dos dois ou estiver fora da faixa. */
export function lerCoordenadas(lat: unknown, lng: unknown): Coordenadas | null {
  const la = Number(lat);
  const lo = Number(lng);
  if (lat === undefined || lng === undefined || lat === '' || lng === '') return null;
  if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return null;
  return { lat: la, lng: lo };
}
