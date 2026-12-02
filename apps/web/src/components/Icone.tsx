const CAMINHOS = {
  conversas: 'M4 4h16v12H7l-3 3V4zm2 2v8.2L6.2 14H18V6H6z',
  pessoas: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm0 2c-3 0-6 1.5-6 4v2h12v-2c0-2.5-3-4-6-4zm7.5-2a3 3 0 1 0 0-6v6zm1.5 2.2c1.8.6 3 1.7 3 3.3V19h-4v-2c0-1.5-.7-2.8-2-3.6.9-.2 2-.3 3-.2z',
  busca: 'M10 4a6 6 0 0 1 4.8 9.6l5.3 5.3-1.4 1.4-5.3-5.3A6 6 0 1 1 10 4zm0 2a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  mais: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
  sair: 'M10 4H5v16h5v-2H7V6h3V4zm6.6 3.4L15.2 8.8l2.2 2.2H9v2h8.4l-2.2 2.2 1.4 1.4L21.2 12l-4.6-4.6z',
} as const;

export type NomeIcone = keyof typeof CAMINHOS;

export default function Icone({ nome, tam = 24 }: { nome: NomeIcone; tam?: number }) {
  return (
    <svg width={tam} height={tam} viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d={CAMINHOS[nome]} />
    </svg>
  );
}
