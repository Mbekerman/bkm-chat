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
filler = ['<circle cx="20" cy="20" r="3"/>','<path d="M16 20h8M20 16v8"/>','<path d="M14 24l6-8 6 8"/>','<circle cx="20" cy="20" r="1.5"/>']
W = 640
random.seed(7)
nomes = list(I)
pts = []
# grade com jitter, sem sobrepor
cel = 64
for gy in range(W // cel):
    for gx in range(W // cel):
        x = gx * cel + cel/2 + random.uniform(-14, 14) + (cel/2 if gy % 2 else 0)
        y = gy * cel + cel/2 + random.uniform(-10, 10)
        pts.append((x % W, y))
random.shuffle(nomes)
out = []
k = 0
for (x, y) in pts:
    if random.random() < .22:
        body = random.choice(filler); s = random.uniform(.5, .8)
    else:
        body = I[nomes[k % len(nomes)]]; k += 1; s = random.uniform(1.0, 1.35)
    r = random.uniform(-22, 22)
    for dx in (-W, 0, W):
        for dy in (-W, 0, W):
            X, Y = x + dx, y + dy
            if -40 < X < W + 40 and -40 < Y < W + 40:
                out.append(f'<g transform="translate({X:.1f} {Y:.1f}) rotate({r:.0f}) scale({s:.2f}) translate(-20 -20)">{body}</g>')
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{W}" viewBox="0 0 {W} {W}">
<!-- Desenhos de construção em linha fina, tom sobre tom, para o fundo das conversas (como o fundo do WhatsApp). -->
<g fill="none" stroke="#d3dbe6" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
{chr(10).join(out)}
</g></svg>'''
open(__import__('pathlib').Path(__file__).resolve().parents[2] / 'apps/web/public/grafismo.svg', 'w').write(svg)
print(len(out), len(svg))
