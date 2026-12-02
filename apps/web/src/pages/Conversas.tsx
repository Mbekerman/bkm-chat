import Icone from '../components/Icone';

/** Esqueleto da tela principal: a barra das conversas à esquerda e a conversa aberta à direita.
 *  As conversas de verdade (canais, subcanais e individuais) entram na fase 1. */
export default function Conversas() {
  return (
    <div className="conversas">
      <aside className="lista-conversas" aria-label="Conversas">
        <div className="lista-cab">
          <h2>Conversas</h2>
          <button className="btn-icone" disabled title="Nova conversa (em breve)" aria-label="Nova conversa"><Icone nome="mais" /></button>
        </div>
        <label className="busca">
          <Icone nome="busca" tam={20} />
          <input placeholder="Pesquisar conversas" disabled />
        </label>
        <div className="lista-vazia suave">Nenhuma conversa ainda.</div>
      </aside>
      <section className="conversa-aberta vazio-pagina">
        <img src="/bkm-logo.svg" alt="" className="logo-grande" />
        <h1>BKM Chat</h1>
        <p className="suave">Os canais, os subcanais e as conversas individuais chegam na próxima etapa.</p>
      </section>
    </div>
  );
}
