/** Localização na mensagem: a posição do aparelho (GPS no celular; Wi-Fi ou IP no computador). */
export interface Local { lat: number; lng: number; precisao?: number | null }

export const linkMapa = (l: Local) => `https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}`;

/** Pede a posição ao navegador, com alta precisão; erro em português. */
export function pegarPosicao(): Promise<Local> {
  return new Promise((ok, falha) => {
    if (!navigator.geolocation) { falha(new Error('Este navegador não informa a localização.')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: Math.round(p.coords.accuracy) }),
      (e) => falha(new Error(e.code === e.PERMISSION_DENIED
        ? 'Sem acesso à localização. Libere em Localização, no cadeado ao lado do endereço do site.'
        : e.code === e.TIMEOUT ? 'A localização demorou demais. Tente de novo.' : 'Não foi possível achar a localização.')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}

export const precisaoLegivel = (m?: number | null) =>
  m == null ? '' : m >= 1000 ? `± ${(m / 1000).toFixed(1).replace('.', ',')} km` : `± ${Math.round(m)} m`;
