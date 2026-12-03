/** Localização na mensagem: a posição do aparelho (GPS no celular; Wi-Fi ou IP no computador). */
export interface Local { lat: number; lng: number; precisao?: number | null }

export const linkMapa = (l: Local) => `https://www.google.com/maps/search/?api=1&query=${l.lat},${l.lng}`;

/** Acima de 1 km a posição não veio do GPS nem do Wi-Fi, e sim do provedor de internet
 *  (o Chrome devolve 50 km nesse caso): serve só para saber a cidade. */
export const aproximada = (l: { precisao?: number | null }) => (l.precisao ?? 0) > 1000;

export const precisaoLegivel = (m?: number | null) =>
  m == null ? '' : m >= 1000 ? `± ${(m / 1000).toFixed(1).replace('.', ',')} km` : `± ${Math.round(m)} m`;

/** Acompanha a posição: primeiro a rápida (pode ser a guardada pelo navegador há até 1 minuto,
 *  sem esperar o Wi-Fi ou o GPS), depois a de alta precisão, que vai substituindo enquanto melhora.
 *  Para sozinha quando chega a 20 m ou depois de 30 s. Devolve a função que para. */
export function acompanharPosicao(aoPosicao: (l: Local, refinando: boolean) => void, aoErro: (msg: string) => void): () => void {
  if (!navigator.geolocation) { aoErro('Este navegador não informa a localização.'); return () => {}; }
  let melhor: Local | null = null, parado = false, vigia: number | null = null;
  const parar = () => {
    parado = true;
    if (vigia != null) navigator.geolocation.clearWatch(vigia);
    window.clearTimeout(fim);
  };
  const receber = (p: GeolocationPosition) => {
    if (parado) return;
    const l = { lat: p.coords.latitude, lng: p.coords.longitude, precisao: Math.round(p.coords.accuracy) };
    if (!melhor || (l.precisao ?? Infinity) <= (melhor.precisao ?? Infinity)) melhor = l;
    const pronto = (melhor.precisao ?? Infinity) <= 20;
    aoPosicao(melhor, !pronto);
    if (pronto) parar();
  };
  const errar = (e: GeolocationPositionError) => {
    if (parado || melhor) return;
    if (e.code === e.PERMISSION_DENIED) { parar(); aoErro('Sem acesso à localização. Libere em Localização, no cadeado ao lado do endereço do site.'); }
  };
  const fim = window.setTimeout(() => {
    if (parado) return;
    parar();
    if (melhor) aoPosicao(melhor, false); else aoErro('Não foi possível achar a localização. Tente de novo.');
  }, 30000);
  navigator.geolocation.getCurrentPosition(receber, errar, { enableHighAccuracy: false, maximumAge: 60000, timeout: 10000 });
  vigia = navigator.geolocation.watchPosition(receber, errar, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  return parar;
}
