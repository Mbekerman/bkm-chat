import random, math
I = {}
I['predio'] = '<rect x="11" y="4" width="18" height="34" rx="1"/><path d="M20 4V0M16 0h8"/>' + ''.join(f'<rect x="{x}" y="{y}" width="3" height="3"/>' for y in (8,14,20,26) for x in (14,19,24)) + '<path d="M18 38v-5h4v5"/>'
I['predios'] = '<rect x="4" y="10" width="14" height="28" rx="1"/><rect x="18" y="2" width="16" height="36" rx="1"/>' + ''.join(f'<path d="M7 {y}h8"/>' for y in (15,20,25,30)) + ''.join(f'<path d="M22 {y}h8"/>' for y in (7,12,17,22,27,32))
I['grua'] = '<path d="M10 39V6M15 39V6M10 6l5 5-5 5 5 5-5 5 5 5-5 5 5 4M2 6h37M2 6l10-5 3 5M2 6v4h7V6M31 6v14m-3 0h6m-3 0c0 3 3 3 3 5"/><path d="M6 39h13"/>'
I['capacete'] = '<path d="M6 27a14 14 0 0 1 28 0"/><path d="M3 27h34v3H3z"/><path d="M17 14v-3h6v3M20 11v6"/><path d="M12 27c0-6 2-10 5-12M28 27c0-6-2-10-5-12"/>'
I['rolo'] = '<ellipse cx="8" cy="20" rx="4" ry="8"/><path d="M8 12h22M8 28h22"/><ellipse cx="30" cy="20" rx="4" ry="8"/><path d="M30 28l6 8H14l-6-8"/><path d="M18 31h8M20 34h10"/>'
I['planta'] = '<rect x="4" y="6" width="32" height="26" rx="1"/><path d="M4 12h32M12 6v26M18 18h12v10H18zM18 23h6M24 18v4"/>'
I['trena'] = '<rect x="4" y="10" width="22" height="22" rx="6"/><circle cx="15" cy="21" r="5"/><path d="M26 28h12v4H26M30 28v2M34 28v2"/>'
I['martelo'] = '<path d="M8 8h16l4 4v5h-8V13H8z"/><path d="M18 17v19a2 2 0 0 0 4 0V17"/>'
I['colher'] = '<path d="M6 30L22 10 32 24z"/><path d="M27 17l6-6 3 3M33 11l3-3"/>'
I['tijolos'] = '<rect x="2" y="8" width="36" height="24"/><path d="M2 16h36M2 24h36M14 8v8M26 8v8M8 16v8M20 16v8M32 16v8M14 24v8M26 24v8"/>'
I['cone'] = '<path d="M16 6h8l8 28H8z"/><path d="M13 16h14M11 24h18M4 34h32v3H4z"/>'
I['esquadro'] = '<path d="M4 36V4l32 32z"/><path d="M10 30V18l12 12z"/><path d="M4 10h3M4 16h3M4 22h3M4 28h3"/>'
I['nivel'] = '<rect x="2" y="14" width="36" height="12" rx="2"/><rect x="15" y="17" width="10" height="6" rx="3"/><circle cx="20" cy="20" r="1.5"/><path d="M8 14v12M32 14v12"/>'
I['betoneira'] = '<path d="M8 12l18-6 8 16-18 6z"/><path d="M26 6l3-3M17 9l3 8"/><path d="M20 26l-4 10M24 25l6 11M10 36h24"/><circle cx="12" cy="36" r="2"/>'
I['casa'] = '<path d="M4 20L20 6l16 14M8 17v19h24V17"/><rect x="16" y="24" width="8" height="12"/><path d="M27 10V5h4v8"/>'
I['chave'] = '<path d="M28 4a7 7 0 0 0-7 9L5 29a3 3 0 0 0 5 5l16-16a7 7 0 0 0 9-7l-5 3-4-1-1-4z"/>'
I['lapis'] = '<path d="M8 32l2-8L28 6l6 6-18 18z"/><path d="M24 10l6 6M10 24l6 6M8 32l4-1"/>'
I['pa'] = '<path d="M20 2v20M16 2h8"/><path d="M14 22h12v8a6 6 0 0 1-12 0z"/>'
I['guindaste'] = '<path d="M6 38h24M10 38V20h16v18M14 20l4-14 20-2M38 4v12m-2 0h4m-2 0c0 2-2 2-2 4M14 26h8"/>'
I['chaves'] = '<circle cx="12" cy="14" r="7"/><circle cx="12" cy="14" r="2"/><path d="M17 19l14 14M25 27l4-4M29 31l3-3"/>'
I['janela'] = '<rect x="6" y="6" width="28" height="28" rx="1"/><path d="M20 6v28M6 20h28"/>'
I['porta'] = '<rect x="10" y="4" width="20" height="34" rx="1"/><circle cx="25" cy="22" r="1.5"/><path d="M6 38h28"/>'
I['carrinho'] = '<path d="M4 14h22l-4 12H10z"/><circle cx="12" cy="31" r="4"/><path d="M26 14l10-4M22 26l12-2"/>'
I['parafuso'] = '<path d="M14 6h12v6H14zM17 12v22l3 4 3-4V12M17 17l6 3M17 22l6 3M17 27l6 3"/>'
filler = ['<circle cx="20" cy="20" r="3"/>','<path d="M16 20h8M20 16v8"/>','<circle cx="20" cy="20" r="1.5"/>',
  '<path d="M4 22c4-6 6-6 8 0s4 6 8 0 4-6 8 0 4 6 8 0"/>',
  '<path d="M20 20m-2 0a2 2 0 1 1 4 0a4 4 0 1 1-8 0a6 6 0 1 1 12 0"/>',
  '<path d="M20 8l3 8 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z"/>',
  '<path d="M10 28h20a6 6 0 0 0 0-12 8 8 0 0 0-15-2 6 6 0 0 0-5 14z"/>',
  '<path d="M20 10v6M20 24v6M10 20h6M24 20h6"/>',
  '<circle cx="12" cy="20" r="1.5"/><circle cx="20" cy="20" r="1.5"/><circle cx="28" cy="20" r="1.5"/>',
  '<path d="M8 26c6-10 18-10 24 0"/>']
I['sol'] = '<circle cx="20" cy="20" r="7"/><path d="M20 4v5M20 31v5M4 20h5M31 20h5M9 9l3 3M28 28l3 3M9 31l3-3M28 12l3-3"/>'
I['arvore'] = '<path d="M20 38V22"/><path d="M20 24c-10 0-12-8-6-12 0-8 12-8 12 0 6 4 4 12-6 12z"/><path d="M14 38h12"/>'
I['andaime'] = '<path d="M6 38V4M34 38V4M6 12h28M6 24h28M6 36h28M6 12l28 12M34 24L6 36"/>'
I['gancho'] = '<path d="M20 2v14"/><rect x="15" y="16" width="10" height="6" rx="1"/><path d="M20 22v4c0 6 8 6 8 0"/>'
I['rolo_pintura'] = '<rect x="6" y="6" width="24" height="9" rx="3"/><path d="M30 10h4v10H19v6"/><rect x="16" y="26" width="6" height="12" rx="2"/>'
I['predio_alto'] = '<path d="M14 38V8l6-6 6 6v30"/>' + ''.join(f'<path d="M17 {y}h6"/>' for y in (12,17,22,27,32)) + '<path d="M8 38h24"/>'

I['escada'] = '<path d="M12 38L16 2M28 38L24 2M15 10h10M14 18h12M13 26h14M12 34h16"/>'
I['balde'] = '<path d="M8 12h24l-3 24H11z"/><path d="M8 12c0-8 24-8 24 0"/><path d="M10 20h20"/>'
I['furadeira'] = '<path d="M6 10h20a4 4 0 0 1 0 10H6z"/><path d="M30 15h8M14 20l-2 16h8l2-16"/><path d="M10 26h4"/>'
I['prancheta'] = '<rect x="8" y="6" width="24" height="32" rx="2"/><rect x="15" y="3" width="10" height="6" rx="1"/><path d="M13 16h14M13 22h14M13 28h9"/>'
I['lampada'] = '<path d="M14 26a10 10 0 1 1 12 0v4H14z"/><path d="M15 34h10M17 38h6M20 30v-8l-3-3M20 22l3-3"/>'
I['pino'] = '<path d="M20 38s12-12 12-22a12 12 0 0 0-24 0c0 10 12 22 12 22z"/><circle cx="20" cy="16" r="4"/>'
I['calendario'] = '<rect x="5" y="8" width="30" height="28" rx="3"/><path d="M5 16h30M12 4v8M28 4v8M11 22h4M18 22h4M25 22h4M11 29h4M18 29h4"/>'
I['contrato'] = '<path d="M10 4h14l8 8v26H10z"/><path d="M24 4v8h8M15 18h12M15 23h12M15 28h6M22 33c2-3 4-3 5 0s3 0 4-2"/>'
I['placa'] = '<rect x="4" y="6" width="32" height="18" rx="2"/><path d="M12 24v14M28 24v14M10 12h20M10 18h12"/>'
I['lupa'] = '<circle cx="17" cy="17" r="11"/><path d="M25 25l11 11M12 14a6 6 0 0 1 5-4"/>'
I['regua'] = '<path d="M3 28L28 3l9 9-25 25z"/><path d="M10 21l3 3M14 17l2 2M18 13l3 3M22 9l2 2"/>'
I['prumo'] = '<path d="M20 2v20"/><path d="M14 22h12l-6 14z"/><path d="M16 2h8"/>'
I['cifrao'] = '<circle cx="20" cy="20" r="15"/><path d="M25 14c-2-3-10-3-10 1s10 3 10 8-8 4-10 1M20 9v22"/>'
I['telhado'] = '<path d="M2 24L20 8l18 16"/><path d="M6 22h28M9 19h22M13 15h14"/><path d="M8 24v12h24V24"/>'
I['caminhao'] = '<path d="M3 12h20v16H3zM23 18h8l6 6v4H23z"/><circle cx="10" cy="31" r="4"/><circle cx="30" cy="31" r="4"/>'
I['coracao'] = '<path d="M20 34S6 25 6 15a7 7 0 0 1 14-2 7 7 0 0 1 14 2c0 10-14 19-14 19z"/>'
I['balao_msg'] = '<path d="M6 8h28v20H16l-8 6v-6H6z"/><path d="M12 15h16M12 21h10"/>'
I['mapa'] = '<path d="M4 8l10-4 12 4 10-4v28l-10 4-12-4-10 4z"/><path d="M14 4v28M26 8v28"/>'
I['chave_casa'] = '<circle cx="12" cy="20" r="8"/><path d="M8 20h0M20 20h17v5M31 20v4"/><path d="M8 18l4-3 4 3v4H8z"/>'

W = 480
random.seed(7)
nomes = list(I)
pts = []
def livre(x, y, r, gap):
    for (px, py, pr, *_) in pts:
        dx = abs(px - x); dx = min(dx, W - dx)
        dy = abs(py - y); dy = min(dy, W - dy)
        if dx * dx + dy * dy < (r + pr + gap) ** 2: return False
    return True
k = 0
random.shuffle(nomes)
def poe(s, r, body, tent=6000, gap=2.5):
    for _ in range(tent):
        x, y = random.uniform(0, W), random.uniform(0, W)
        if livre(x, y, r, gap):
            pts.append((x, y, r, s, random.uniform(-35, 35), body)); return True
    return False
# Tamanhos contínuos, do grande ao pequeno (como no WhatsApp): poucos grandes, muitos médios

escalas = [random.uniform(1.55, 2.0) for _ in range(9)] + [random.uniform(1.0, 1.5) for _ in range(40)] + \
          [random.uniform(.65, 1.0) for _ in range(110)] + [random.uniform(.4, .65) for _ in range(260)]
for s in escalas:
    body = I[nomes[k % len(nomes)]]; k += 1
    poe(s, 16.5 * s, body, gap=1.5)
# enfeites até encher: estrelas, bolinhas, nuvens, ondas, cruzes
for s in [random.uniform(.5, .9) for _ in range(900)]:
    poe(s, 9 * s, random.choice(filler), tent=1500, gap=2)
for s in [random.uniform(.6, 1.0) for _ in range(1200)]:
    poe(s, 3.5 * s, random.choice(filler[:3]), tent=800, gap=1.5)
out = []
for (x, y, rr, s, rot, body) in pts:
    for dx in (-W, 0, W):
        for dy in (-W, 0, W):
            X, Y = x + dx, y + dy
            if -45 < X < W + 45 and -45 < Y < W + 45:
                out.append(f'<g transform="translate({X:.1f} {Y:.1f}) rotate({rot:.0f}) scale({s:.2f}) translate(-20 -20)" stroke-width="{1.1/s:.2f}">{body}</g>')
import sys
cor = sys.argv[1] if len(sys.argv) > 1 else '#d8dfe9'
svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{W}" viewBox="0 0 {W} {W}">
<filter id="mao" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="3" seed="3"/><feDisplacementMap in="SourceGraphic" scale="2"/></filter>
<g fill="none" stroke="{cor}" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" filter="url(#mao)">
{chr(10).join(out)}
</g></svg>"""
open(sys.argv[2] if len(sys.argv) > 2 else __import__('pathlib').Path(__file__).resolve().parents[2] / 'apps/web/public/grafismo.svg', 'w').write(svg)
print(len(pts), len(svg))
