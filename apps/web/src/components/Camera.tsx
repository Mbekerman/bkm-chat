import { useEffect, useRef, useState } from 'react';
import { Janela } from './Janelas';
import Icone from './Icone';

/** Câmera do aparelho numa janela: mostra a imagem ao vivo, tira a foto, deixa conferir e devolve
 *  o arquivo JPEG para a bandeja dos anexos (dá para escrever um texto antes de enviar). */
export default function Camera({ aoUsar, aoFechar }: { aoUsar: (f: File) => void; aoFechar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [foto, setFoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [frente, setFrente] = useState(false);
  const [cameras, setCameras] = useState(0);

  useEffect(() => {
    let vivo = true, s: MediaStream | null = null;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setErro('Este navegador não abre a câmera.'); return; }
      try {
        s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: frente ? 'user' : 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (!vivo) { s.getTracks().forEach((t) => t.stop()); return; }
        setStream(s); setErro(null);
        const lista = await navigator.mediaDevices.enumerateDevices();
        setCameras(lista.filter((d) => d.kind === 'videoinput').length);
      } catch (e) {
        const nome = (e as DOMException)?.name;
        setErro(nome === 'NotAllowedError' ? 'Sem acesso à câmera. Libere em Câmera, no cadeado ao lado do endereço do site.'
          : nome === 'NotFoundError' ? 'Nenhuma câmera encontrada neste aparelho.' : 'Não foi possível abrir a câmera.');
      }
    })();
    return () => { vivo = false; s?.getTracks().forEach((t) => t.stop()); };
  }, [frente]);
  useEffect(() => { if (video.current && stream) video.current.srcObject = stream; }, [stream, foto]);
  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.url); }, [foto]);

  function tirar() {
    const v = video.current; if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext('2d')!.drawImage(v, 0, 0);
    c.toBlob((b) => { if (b) setFoto({ blob: b, url: URL.createObjectURL(b) }); }, 'image/jpeg', 0.9);
  }
  function usar() {
    if (!foto) return;
    const d = new Date(), p = (n: number) => String(n).padStart(2, '0');
    aoUsar(new File([foto.blob], `Foto ${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}h${p(d.getMinutes())}.jpg`, { type: 'image/jpeg' }));
  }

  return (
    <Janela titulo="Câmera" aoFechar={aoFechar} largura={720}>
      <div className="camera-quadro">
        {erro ? <p className="camera-erro">{erro}</p>
          : foto ? <img src={foto.url} alt="Foto tirada" />
          : <video ref={video} autoPlay playsInline muted />}
      </div>
      <div className="camera-acoes">
        {foto ? (
          <>
            <button className="btn" onClick={() => setFoto(null)}>Tirar outra</button>
            <button className="btn primario" onClick={usar}>Usar foto</button>
          </>
        ) : (
          <>
            {cameras > 1 && <button className="btn-icone" aria-label="Trocar de câmera" title="Trocar de câmera" onClick={() => setFrente((f) => !f)}><Icone nome="trocar" /></button>}
            <button className="camera-disparo" aria-label="Tirar foto" title="Tirar foto" onClick={tirar} disabled={!stream || !!erro} />
          </>
        )}
      </div>
    </Janela>
  );
}
