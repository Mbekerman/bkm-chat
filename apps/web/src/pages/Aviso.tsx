export default function Aviso({ titulo, texto, acoes }: { titulo: string; texto?: string; acoes?: { rotulo: string; fazer: () => void }[] }) {
  return (
    <div className="tela-centro">
      <div className="cartao-entrar">
        <img src="/bkm-logo.svg" alt="BKM" className="logo" />
        <h1>{titulo}</h1>
        {texto && <p className="suave">{texto}</p>}
        {acoes && (
          <div className="linha-botoes">
            {acoes.map((a, i) => (
              <button key={a.rotulo} className={i === 0 ? 'btn primario' : 'btn'} onClick={a.fazer}>{a.rotulo}</button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
