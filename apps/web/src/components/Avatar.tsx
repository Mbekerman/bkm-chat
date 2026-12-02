export default function Avatar({ nome, foto, tam = 32 }: { nome: string | null; foto?: string | null; tam?: number }) {
  const iniciais = (nome ?? '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('');
  return foto
    ? <img className="avatar" src={foto} alt="" width={tam} height={tam} referrerPolicy="no-referrer" />
    : <span className="avatar" style={{ width: tam, height: tam, fontSize: tam * 0.4 }}>{iniciais}</span>;
}
