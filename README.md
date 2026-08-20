# Beat Brothers: Zombie Waves

Jogo HTML5 multiplayer inspirado em um jogo de sobrevivência por ondas.

## Jogar localmente

```bash
npm install
npm start
```

Abra `http://localhost:3000` em até dois dispositivos/navegadores e use o mesmo código de sala.

## Controles

- PC: WASD para mover e Espaço para tocar/atacar.
- Celular: use o direcional e o botão TOCAR!.

## Mecânicas

- Paul entra primeiro na sala; John entra como segundo jogador.
- Cada onda sorteia um instrumento diferente.
- Zumbis perseguem os jogadores.
- Eliminar zumbis dá XP e pontuação.
- Ao subir de nível, o dano, velocidade e vida máxima aumentam.
- Ao acabar a onda, os jogadores recuperam um pouco de vida e começa a próxima.
- Se os dois forem derrotados, a partida reinicia.

## Render

O projeto já usa `process.env.PORT`, então pode ser implantado como um Web Service Node no Render.

Build command: `npm install`
Start command: `npm start`
