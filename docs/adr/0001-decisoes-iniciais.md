# 0001: Construir o BKM Chat como produto isolado

Data: 2/dez/2026. Decisão do Moises.

## Contexto

A BKM conversa hoje no WhatsApp e já tem o Google Workspace (Google Chat incluso). O BKM Terrenos tem um chat simples nas janelas de estudo de massa e de viabilidade (desde 12/nov/2026). O Moises quer um chat com canais por terreno, subcanais por estudo, canais de pessoas e conversas individuais, isolado para servir a outros sistemas.

## Decisão

Construir o próprio chat, em repositório, banco e host próprios. Alternativas descartadas:

- **Google Chat integrado:** sem subcanal, não abre dentro da ficha, não conhece quem vê o terreno, exige app aprovado no Workspace para sincronizar membros.
- **Mattermost ou Rocket.Chat instalados:** visual deles, mais um servidor para cuidar, integração tão difícil quanto no Google Chat.

## Consequências

- Custo estimado de US$ 10 a 15 por mês até a fase 3.
- Maior risco: adoção (a equipe continuar no WhatsApp). Medir o uso antes da fase 3.
- O chat atual do Terrenos migra para cá na fase 2 e é desligado.
- As demais decisões do dia estão em `CLAUDE.md`.
