import { useEffect, useState } from 'react';
import { linkMapa, pegarPosicao, precisaoLegivel, type Local } from '../lib/local';
import Icone from './Icone';
import { Janela } from './Janelas';

const MPX0 = 156543.03392; // metros por pixel no zoom 0, no equador

/** Mapa da posição montado com as imagens do OpenStreetMap (sem chave), com o alfinete no centro e
 *  o círculo da precisão. O zoom se ajusta para o círculo caber. O clique abre no Google Maps. */
export function MapaLocal({ local, largura = 280, altura = 150 }: { local: Local; largura?: number; altura?: number }) {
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

/** Cartão da localização na conversa: o mapa, as coordenadas com a precisão e o link. */
export default function CartaoLocal({ local }: { local: Local }) {
  return (
    <a className="cartao-local" href={linkMapa(local)} target="_blank" rel="noreferrer" title="Abrir no Google Maps">
      <MapaLocal local={local} />
      <span className="cartao-local-rodape">
        <Icone nome="local" tam={18} />
        <span className="espaco">
          <strong>Localização</strong>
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
  useEffect(() => {
    let vivo = true;
    setErro(null); setLocal(null);
    pegarPosicao().then((l) => { if (vivo) setLocal(l); }).catch((e: Error) => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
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
                {(local.precisao ?? 0) > 100 && ' No computador a posição vem do Wi-Fi e pode errar; no celular, vem do GPS.'}
              </p>
            </>
          )}
      </div>
      <div className="camera-acoes">
        <button className="btn texto" onClick={() => setN((x) => x + 1)} disabled={!local && !erro}>Atualizar</button>
        <button className="btn primario" onClick={enviar} disabled={!local || enviando}>Enviar localização</button>
      </div>
    </Janela>
  );
}
