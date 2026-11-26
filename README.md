# Sumô × Neurônio — a rede por dentro

Apresentação web interativa sobre a rede neural do jogo **Sumô × Neurônio**: uma MLP `26 → 64 → 64 → 64 → 3` (10.243 parâmetros) que prevê o próximo golpe do jogador. São 25 slides e um apêndice, com notas do apresentador, modo de estudo e demonstrações calculadas no navegador com as mesmas fórmulas do código do jogo.

**Apresentação:** https://leandrojerse.github.io/sumo-neuronio-apresentacao/

## Controles

| Tecla | Ação |
|---|---|
| `→` `Espaço` `PgDn` | Avança: primeiro os passos da animação do slide, depois o próximo slide |
| `←` `PgUp` | Volta um passo ou um slide |
| `Shift + →/←` | Pula direto para o próximo/anterior slide |
| `Home` / `End` | Primeiro / último slide |
| `P` / `R` | Reproduz-pausa / reinicia a animação do slide |
| `T` | Sumário |
| `N` | Notas do apresentador |
| `E` | Modo de estudo (notas com aprofundamento) |
| `F` | Tela cheia |
| `?` | Ajuda |

Os atalhos ficam desligados enquanto um campo, seletor ou controle deslizante está em foco (`Esc` ou `Tab` saem dele). No celular, use os botões ou deslize para os lados. Cada slide tem endereço próprio (`#7`, `#A2`…). `Ctrl+P` imprime um slide por página; no modo de estudo, cada slide vem seguido de uma página de notas.

## Executar localmente

Site estático, sem build e sem dependências em tempo de execução:

```bash
bunx serve .          # ou: python -m http.server
```

Abra `http://localhost:3000` (ou a porta indicada). Abrir `index.html` direto pelo sistema de arquivos não funciona, porque os scripts são módulos ES.

Testes dos cálculos (`assets/js/nn.js` contra valores obtidos executando o código Python do projeto):

```bash
bun test
```

## Estrutura

```text
index.html                 slides, notas e apêndice
assets/css/deck.css        visual (paleta do jogo), modo celular, impressão
assets/js/nn.js            fórmulas: encode, 0,5·tanh, softmax, contra-golpe, entropia cruzada, cosseno…
assets/js/demos.js         demonstrações interativas
assets/js/ui.js            passo a passo, gráficos e diagrama da rede
assets/js/deck.js          navegação, notas, estudo, sumário, tela cheia, impressão
assets/game/*.webp         capturas reais do jogo
assets/fonts, vendor/katex fontes (OFL) e KaTeX (MIT), servidos localmente
docs/referencia-tecnica.md texto técnico completo de apoio
tools/capture_game.py      script que gerou as capturas
tests/nn.test.js           testes dos cálculos
```

## Atualizar as imagens do jogo

As capturas são quadros 1280 × 720 desenhados pelo próprio código Pygame do jogo, sem janela. O script usa uma pasta de dados temporária, então nenhum dado de partida real é lido ou alterado:

```powershell
$env:SUMO_DATA_DIR = "$env:TEMP\sumo-capturas\dados"
cd <projeto>\sumo
.venv\Scripts\python.exe <este-repo>\tools\capture_game.py (Get-Location) "$env:TEMP\sumo-capturas\png"
```

Depois converta para WebP e substitua em `assets/game/` mantendo os nomes (`menu`, `round`, `attack`, `defense`, `grab`, `training`, `training-done`, `match-over`):

```bash
ffmpeg -i menu.png -c:v libwebp -quality 90 menu.webp
```

Se as probabilidades ou a acurácia mudarem nas novas capturas, atualize as legendas e os textos alternativos correspondentes em `index.html`.

## Publicação

O GitHub Pages publica a branch `main`, pasta raiz. Todos os caminhos são relativos, então o site funciona no subdiretório `/sumo-neuronio-apresentacao/`. Para atualizar, basta fazer commit e push na `main`.

## Sobre os números

- Exemplos marcados como **didáticos** (neurônio de 3 entradas, logits editáveis, distribuições 70/20/10) não vêm do modelo treinado.
- Valores **medidos** (7.382 rodadas sintéticas, contagem de classes, 57% de acurácia de treino nas capturas) vêm de executar o código do projeto em 26/11/2026, com torch 2.15.0+cpu, numa pasta temporária.
- Nenhum peso treinado, dado de partida ou modelo `.pt` foi publicado.
