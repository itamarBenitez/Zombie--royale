# Zumbizin Online

Protótipo de battle royale de apocalipse zumbi — mundo separado do Trucuzin.

Mapa grande, zumbis com IA (perseguem quando avistam, vagam quando não), loot
espalhado em pontos de interesse, inventário, zona segura que encolhe com o
tempo, combate corpo-a-corpo e à distância contra zumbis e outros jogadores
(quem morre derruba tudo que coletou).

## Rodar localmente

```
npm install
npm start
```

Abre em `http://localhost:3300`.

## Arquitetura

- `lib/World.js` — simulação autoritativa do servidor (zumbis, loot, zona,
  combate, fim de partida). O cliente só manda intenção de movimento/mira/ataque.
- `server.js` — Express servindo `public/` + Socket.IO (`join`, `input`,
  `pickup`, `disconnect`) + loop de tick transmitindo `snapshot()`.
- `public/client.js` — renderização three.js (terreno, prédios nos POIs,
  zumbis/jogadores proceduais low-poly, zona visível) + HUD + input
  (teclado/mouse e toque básico no celular).

## Pendências conhecidas (v1 protótipo)

- Prédios dos pontos de interesse são só visuais (sem colisão ainda).
- Não existe mecanismo de aliança/trégua voluntária entre jogadores — hoje é
  livre-para-todos (matar e saquear quem encontrar).
- Sem persistência entre partidas (ranking, contas etc.) — cada partida reinicia
  o mundo do zero.
