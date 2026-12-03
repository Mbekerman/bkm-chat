import { useEffect, useState } from 'react';
import { acompanharPosicao, linkMapa, precisaoLegivel, type Local, aproximada } from '../lib/local';
import Icone from './Icone';
import { Janela } from './Janelas';
import { GMAPS_KEY } from '../lib/config';

const MPX0 = 156543.03392; // metros por pixel no zoom 0, no equador

/** Mapa da posição: o do Google quando há chave e ele aceita; senão o montado com as imagens do OpenStreetMap (sem chave), com o alfinete no centro e
 *  o círculo da precisão. O zoom se ajusta para o círculo caber. O clique abre no Google Maps. */
// O Google recusou a imagem uma vez (chave sem este site ou sem a API): o resto da sessão usa o OpenStreetMap.
let googleRecusou = false;

export function MapaLocal({ local, largura = 280, altura = 150 }: { local: Local; largura?: number; altura?: number }) {
  const [, refazer] = useState(0);
  if (GMAPS_KEY && !googleRecusou) {
    return <MapaGoogle local={local} largura={largura} altura={altura} aoFalhar={() => { googleRecusou = true; refazer((n) => n + 1); }} />;
  }
  return <MapaOsm local={local} largura={largura} altura={altura} />;
}

function MapaOsm({ local, largura, altura }: { local: Local; largura: number; altura: number }) {
  const cos = Math.cos((local.lat * Math.PI) / 180);
  const prec = local.precisao ?? 0;
  const z = Math.max(3, Math.min(17, prec > 0 ? Math.floor(Math.log2((MPX0 * cos * (altura / 2)) / (prec * 1.4))) : 16));
  const n = 2 ** z * 256;
  const x = ((local.lng + 180) / 360) * n;
  const rad = (local.lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  const x0 = x - largura / 2, y0 = y - altura / 2;
  const tiles: { tx: number; ty: number }[] = [];
  for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + largura) / 256); tx++)
    for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + altura) / 256); ty++) tiles.push({ tx, ty });
  const raio = prec > 0 ? prec / ((MPX0 * cos) / 2 ** z) : 0;
  const max = 2 ** z;
  return (
    <div className="mapa-local" style={{ width: largura, height: altura }}>
      {tiles.map(({ tx, ty }) => (
        <img key={`${tx}-${ty}`} alt="" draggable={false} loading="lazy"
          src={`https://tile.openstreetmap.org/${z}/${((tx % max) + max) % max}/${ty}.png`}
          style={{ left: tx * 256 - x0, top: ty * 256 - y0 }} />
      ))}
      {raio > 6 && <span className="mapa-precisao" style={{ width: raio * 2, height: raio * 2, marginLeft: -raio, marginTop: -raio }} />}
      <span className="mapa-pino"><Icone nome="local" tam={32} /></span>
      <span className="mapa-credito">© OpenStreetMap</span>
    </div>
  );
}

/** Mapa do Google (Maps Static), com o alfinete e o círculo da precisão desenhado como polígono.
 *  Mesmo zoom do mapa do OpenStreetMap; imagem em dobro para tela de alta resolução. */
function MapaGoogle({ local, largura, altura, aoFalhar }: { local: Local; largura: number; altura: number; aoFalhar: () => void }) {
  const cos = Math.cos((local.lat * Math.PI) / 180);
  const prec = local.precisao ?? 0;
  const z = Math.max(3, Math.min(18, prec > 0 ? Math.floor(Math.log2((MPX0 * cos * (altura / 2)) / (prec * 1.4))) : 16));
  const p = new URLSearchParams({
    center: `${local.lat},${local.lng}`, zoom: String(z), size: `${Math.round(largura)}x${Math.round(altura)}`, scale: '2',
    language: 'pt-BR', region: 'BR', key: GMAPS_KEY!,
  });
  p.append('markers', `color:red|${local.lat},${local.lng}`);
  if (prec > 0 && prec / ((MPX0 * cos) / 2 ** z) > 6) {
    const pts: string[] = [];
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * 2 * Math.PI;
      pts.push(`${(local.lat + (prec / 111320) * Math.sin(a)).toFixed(6)},${(local.lng + (prec / (111320 * cos)) * Math.cos(a)).toFixed(6)}`);
    }
    p.append('path', `color:0x0b57d080|weight:1|fillcolor:0x0b57d026|${pts.join('|')}`);
  }
  return (
    <div className="mapa-local" style={{ width: largura, height: altura }}>
      <img className="mapa-google" alt="Mapa da localização" draggable={false} loading="lazy"
        src={`https://maps.googleapis.com/maps/api/staticmap?${p}`} onError={aoFalhar} />
    </div>
  );
}

/** Cartão da localização na conversa: o mapa, as coordenadas com a precisão e o link. */
export default function CartaoLocal({ local }: { local: Local }) {
  return (
    <a className="cartao-local" href={linkMapa(local)} target="_blank" rel="noreferrer" title="Abrir no Google Maps">
      <MapaLocal local={local} />
      <span className="cartao-local-rodape">
        <Icone nome="local" tam={18} />
        <span className="espaco">
          <strong className={aproximada(local) ? 'local-aproximada' : undefined}>{aproximada(local) ? 'Localização aproximada' : 'Localização'}</strong>
          <span className="suave pequeno">{local.lat.toFixed(5).replace('.', ',')}; {local.lng.toFixed(5).replace('.', ',')} {precisaoLegivel(local.precisao)}</span>
        </span>
        <span className="pequeno link-mapa">Abrir no mapa</span>
      </span>
    </a>
  );
}

/** Janela de mandar a localização: pede a posição ao abrir, mostra no mapa com a precisão e envia. */
export function EnviarLocal({ aoEnviar, aoFechar }: { aoEnviar: (l: Local) => Promise<boolean>; aoFechar: () => void }) {
  const [local, setLocal] = useState<Local | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [n, setN] = useState(0);
  const [refinando, setRefinando] = useState(false);
  useEffect(() => {
    setErro(null); setLocal(null); setRefinando(true);
    return acompanharPosicao((l, r) => { setLocal(l); setRefinando(r); }, (m) => { setErro(m); setRefinando(false); });
  }, [n]);
  async function enviar() {
    if (!local) return;
    setEnviando(true);
    const ok = await aoEnviar(local);
    setEnviando(false);
    if (ok) aoFechar();
  }
  return (
    <Janela titulo="Enviar localização" aoFechar={aoFechar} largura={440}>
      <div className="local-janela">
        {erro ? <p className="camera-erro">{erro}</p>
          : !local ? <p className="suave local-buscando">Buscando a sua localização…</p>
          : (
            <>
              <MapaLocal local={local} largura={392} altura={220} />
              <p className="suave pequeno">
                Localização atual {precisaoLegivel(local.precisao)}.
                {refinando ? ' Refinando a posição…' : !aproximada(local) && (local.precisao ?? 0) > 100 && ' No computador a posição vem do Wi-Fi e pode errar; no celular, vem do GPS.'}
              </p>
              {!refinando && aproximada(local) && (
                <div className="aviso-local" role="alert">
                  <strong>Posição aproximada: serve só para saber a cidade.</strong> O aparelho não está usando o GPS nem o Wi-Fi.
                  No celular, ligue a localização e a opção "Localização precisa". No computador, ligue os Serviços de localização
                  (Windows: Configurações › Privacidade › Localização; Mac: Ajustes do Sistema › Privacidade › Serviços de Localização)
                  e deixe o navegador usar. Depois clique em Atualizar.
                </div>
              )}
            </>
          )}
      </div>
      <div className="camera-acoes">
        <button className="btn texto" onClick={() => setN((x) => x + 1)} disabled={!local && !erro}>Atualizar</button>
        <button className="btn primario" onClick={enviar} disabled={!local || enviando}>{local && !refinando && aproximada(local) ? 'Enviar mesmo assim' : 'Enviar localização'}</button>
      </div>
    </Janela>
  );
}
