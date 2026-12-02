import { useEffect, useState, type ReactNode } from 'react';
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
  const arquivos = anexos.filter((a) => !ehImagem(a.tipo));
  return (
    <div className="anexos">
      {imagens.length > 0 && (
        <div className={`anexos-imagens n${Math.min(imagens.length, 4)}`}>
          {imagens.map((a, i) => <Imagem key={a.id} a={a} aoAbrir={() => setAberta(i)} />)}
        </div>
      )}
      {arquivos.map((a) => <CartaoArquivo key={a.id} a={a} />)}
      {aberta !== null && <Visualizador lista={imagens} inicio={aberta} aoFechar={() => setAberta(null)} />}
    </div>
  );
}
