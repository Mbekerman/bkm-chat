import { useEffect, useRef, useState, type ReactNode } from 'react';
import Icone from './Icone';
import { ehImagem, tamanhoLegivel, urlAnexo, type Anexo } from '../lib/chat';

export function useUrl(caminho: string | null, baixar?: string, bucket?: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!caminho) { setUrl(null); return; }
    let vivo = true; urlAnexo(caminho, baixar, bucket).then((u) => { if (vivo) setUrl(u); }); return () => { vivo = false; };
  }, [caminho, baixar, bucket]);
  return url;
}

const extensao = (nome: string) => (nome.includes('.') ? nome.split('.').pop()!.toUpperCase().slice(0, 4) : 'ARQ');

async function baixar(a: Anexo) {
  const u = await urlAnexo(a.caminho, a.nome);
  if (u) window.location.href = u;
}

function Imagem({ a, aoAbrir }: { a: Anexo; aoAbrir: () => void }) {
  const url = useUrl(a.caminho);
  const prop = a.largura && a.altura ? `${a.largura} / ${a.altura}` : '4 / 3';
  return (
    <button className="anexo-imagem" onClick={aoAbrir} aria-label={`Abrir ${a.nome}`} style={{ aspectRatio: prop }}>
      {url ? <img src={url} alt={a.nome} loading="lazy" /> : <span className="suave pequeno">Carregando…</span>}
    </button>
  );
}

export function CartaoArquivo({ a }: { a: Anexo }) {
  return (
    <button className="anexo-arquivo" onClick={() => baixar(a)} title={`Baixar ${a.nome}`}>
      <span className="anexo-ext">{extensao(a.nome)}</span>
      <span className="anexo-info"><span className="anexo-nome">{a.nome}</span><span className="suave pequeno">{tamanhoLegivel(a.tamanho)}</span></span>
      <Icone nome="baixar" tam={20} />
    </button>
  );
}

const relogio = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '–:––');
const VELOCIDADES = [1, 1.5, 2];

/** Mensagem de áudio: tocar e pausar, barra para pular, tempo e velocidade (1x, 1,5x, 2x). */
export function Audio({ a }: { a: Anexo }) {
  const url = useUrl(a.caminho);
  const el = useRef<HTMLAudioElement>(null);
  const [tocando, setTocando] = useState(false);
  const [agora, setAgora] = useState(0);
  const [dur, setDur] = useState(NaN);
  const [vel, setVel] = useState(0);
  const acertando = useRef(false);

  // WebM gravado pelo navegador vem sem duração: pula para o fim uma vez para o navegador medir.
  function medir() {
    const x = el.current!;
    if (Number.isFinite(x.duration)) { setDur(x.duration); return; }
    acertando.current = true; x.currentTime = 1e7;
  }
  function andou() {
    const x = el.current!;
    if (acertando.current) { acertando.current = false; setDur(x.duration); x.currentTime = 0; return; }
    setAgora(x.currentTime);
  }
  const alternar = () => { const x = el.current; if (!x) return; if (x.paused) x.play().catch(() => undefined); else x.pause(); };
  const trocarVel = () => { const n = (vel + 1) % VELOCIDADES.length; setVel(n); if (el.current) el.current.playbackRate = VELOCIDADES[n]!; };

  return (
    <div className="anexo-audio">
      <button className="audio-tocar" onClick={alternar} disabled={!url} aria-label={tocando ? 'Pausar' : 'Tocar'}><Icone nome={tocando ? 'pausa' : 'tocar'} /></button>
      <div className="audio-meio">
        <input type="range" min={0} max={Number.isFinite(dur) ? dur : 0} step={0.1} value={agora} aria-label="Posição do áudio"
          onChange={(e) => { if (el.current) el.current.currentTime = Number(e.target.value); setAgora(Number(e.target.value)); }} />
        <span className="suave pequeno">{tocando || agora > 0 ? relogio(agora) : relogio(dur)}</span>
      </div>
      <button className="audio-vel" onClick={trocarVel} aria-label="Velocidade">{String(VELOCIDADES[vel]).replace('.', ',')}x</button>
      <button className="btn-icone" aria-label="Baixar" title="Baixar" onClick={() => baixar(a)}><Icone nome="baixar" tam={20} /></button>
      {url && <audio ref={el} src={url} preload="metadata" onLoadedMetadata={medir} onDurationChange={() => { const d = el.current!.duration; if (Number.isFinite(d)) setDur(d); }}
        onTimeUpdate={andou} onPlay={() => setTocando(true)} onPause={() => setTocando(false)} onEnded={() => { setTocando(false); setAgora(0); }} />}
    </div>
  );
}

/** Imagem em tela cheia, com Baixar; fecha no X, no Esc ou no clique fora; setas trocam a imagem. */
export function Visualizador({ lista, inicio, aoFechar, extra }: {
  lista: Anexo[]; inicio: number; aoFechar: () => void; extra?: (i: number) => ReactNode;
}) {
  const [i, setI] = useState(inicio);
  const a = lista[i]!;
  const url = useUrl(a.caminho);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') aoFechar();
      if (e.key === 'ArrowRight') setI((x) => Math.min(x + 1, lista.length - 1));
      if (e.key === 'ArrowLeft') setI((x) => Math.max(x - 1, 0));
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [aoFechar, lista.length]);
  return (
    <div className="visualizador" role="dialog" aria-label={a.nome} onClick={aoFechar}>
      <div className="visualizador-barra" onClick={(e) => e.stopPropagation()}>
        <span className="visualizador-nome">{a.nome}{lista.length > 1 && ` · ${i + 1} de ${lista.length}`}</span>
        {extra?.(i)}
        <button className="btn-icone" aria-label="Baixar" title="Baixar" onClick={() => baixar(a)}><Icone nome="baixar" /></button>
        <button className="btn-icone" aria-label="Fechar" onClick={aoFechar}><Icone nome="fechar" /></button>
      </div>
      {url && <img src={url} alt={a.nome} onClick={(e) => e.stopPropagation()} />}
    </div>
  );
}

/** Anexos de uma mensagem: imagens em grade (abrem grandes) e os demais como cartões para baixar. */
export default function Anexos({ anexos }: { anexos: Anexo[] }) {
  const [aberta, setAberta] = useState<number | null>(null);
  if (!anexos.length) return null;
  const imagens = anexos.filter((a) => ehImagem(a.tipo));
  const audios = anexos.filter((a) => a.tipo.startsWith('audio/'));
  const arquivos = anexos.filter((a) => !ehImagem(a.tipo) && !a.tipo.startsWith('audio/'));
  return (
    <div className="anexos">
      {imagens.length > 0 && (
        <div className={`anexos-imagens n${Math.min(imagens.length, 4)}`}>
          {imagens.map((a, i) => <Imagem key={a.id} a={a} aoAbrir={() => setAberta(i)} />)}
        </div>
      )}
      {audios.map((a) => <Audio key={a.id} a={a} />)}
      {arquivos.map((a) => <CartaoArquivo key={a.id} a={a} />)}
      {aberta !== null && <Visualizador lista={imagens} inicio={aberta} aoFechar={() => setAberta(null)} />}
    </div>
  );
}
