# Referência técnica — a rede do Sumô × Neurônio

Texto de apoio completo da apresentação. Conferido contra o código do projeto (`sumo/neuronio.py`, `sumo/regras.py`, `sumo/jogo.py`, `sumo/gerar_dados_falsos.py`, `desafio2/…`) e contra o torch 2.15.0+cpu em 26/11/2026. Exemplos numéricos marcados como didáticos não vêm do modelo treinado.

Fatos medidos ao gerar esta apresentação (pasta de dados temporária):

- O gerador sintético (300 partidas, semente 0) produziu **7.382 rodadas**: 2.871 ataques, 2.166 defesas, 2.345 agarrões.
- Um treino apenas com esses dados exibiu **acurácia de treino de 57%** (mesmos dados do treino; não mede generalização).
- `sum(p.numel() for p in MLP().parameters()) == 10243`.

## 1. O problema e o fluxo

O jogo usa uma **MLP, perceptron multicamadas**, para prever o próximo golpe do humano. É classificação supervisionada em três classes:

```text
0 = ataque
1 = defesa
2 = agarrao
```

Embora o projeto use informalmente “neurônio”, há uma rede inteira. A rede aprende padrões no contexto recente. A regra de contra-golpe é programada separadamente. Não é aprendizado por reforço, não há recompensa acumulada sendo otimizada e não há aprendizagem direta da ação ótima da IA.

Regras:

| Ação | Vence | Perde para |
|---|---|---|
| Ataque | Agarrão | Defesa |
| Defesa | Ataque | Agarrão |
| Agarrão | Defesa | Ataque |

Golpes iguais empatam. Cada lado começa com dez vidas. O perdedor de uma rodada perde uma vida. A partida termina quando um lado chega a zero.

```mermaid
flowchart TD
    A["Contexto anterior à rodada"] --> B["Codificação: 26 números"]
    B --> C["MLP: 26 → 64 → 64 → 64 → 3"]
    C --> D["Softmax: probabilidades dos golpes humanos"]
    D --> E["Sorteio ponderado de uma previsão"]
    E --> F["counter: golpe que vence a previsão"]
    F --> G["Ação da IA definida"]
    G --> H["Receber ação atual do humano"]
    H --> I["Resolver rodada e salvar exemplo"]
```

## 2. Entradas e codificação

A rede não recebe imagens, animações ou teclas. Recebe o contexto estruturado `RoundContext`:

- `player_last`: três golpes humanos, mais recente primeiro.
- `ai_last`: três golpes da IA, mais recente primeiro.
- `player_lives`: vidas humanas.
- `ai_lives`: vidas da IA.

Os golpes usam one-hot na ordem `[ataque, defesa, agarrao, nenhum]`:

| Categoria | Vetor |
|---|---|
| Ataque | `[1, 0, 0, 0]` |
| Defesa | `[0, 1, 0, 0]` |
| Agarrão | `[0, 0, 1, 0]` |
| Nenhum | `[0, 0, 0, 1]` |

“Nenhum” preenche rodadas inexistentes no início da partida. Isso permite distinguir o começo da partida de um histórico com golpes efetivos. Todos os seis blocos começam em “nenhum”.

Não codificamos as categorias como 1, 2 e 3 porque isso introduziria ordem e distâncias numéricas artificiais.

As vidas são divididas por `MAX_LIVES = 10`. Não há padronização por média e desvio: as entradas já são indicadores 0/1 ou frações.

$$3\times4 + 3\times4 + 2 = 26$$

| Índices Python | Conteúdo |
|---|---|
| 0–3 | Último golpe humano |
| 4–7 | Penúltimo golpe humano |
| 8–11 | Antepenúltimo golpe humano |
| 12–15 | Último golpe da IA |
| 16–19 | Penúltimo golpe da IA |
| 20–23 | Antepenúltimo golpe da IA |
| 24 | Vidas humanas / 10 |
| 25 | Vidas IA / 10 |

Exemplo (didático: com apenas duas rodadas jogadas, as vidas reais seriam 10 e 8; o vetor abaixo corresponde a vidas 8 e 7, válido para `encode()`):

```text
Humano: ataque, defesa, nenhum
IA: agarrão, ataque, nenhum
Vidas: humano 8, IA 7

x = [1,0,0,0, 0,1,0,0, 0,0,0,1,
     0,0,1,0, 1,0,0,0, 0,0,0,1,
     0.8,0.7]
```

`_one_hot()` codifica uma categoria. `encode()` concatena os seis blocos e as duas vidas. `row_to_example()` reconstrói o contexto de uma linha do CSV e usa `ACTIONS.index(row["acao_jogador"])` como alvo.

## 3. Um neurônio: pesos, viés e ativação

Para o neurônio j:

$$z_j = \sum_{i=1}^{n} w_{ji}x_i + b_j$$
$$h_j = 0{,}5\tanh(z_j)$$

- Entrada `x_i`: informação recebida da camada anterior.
- Peso `w_ji`: influência aprendida da entrada no neurônio.
- Viés `b_j`: deslocamento aprendido da resposta.
- Pré-ativação `z_j`: soma ponderada com viés.
- Ativação `h_j`: valor enviado à camada seguinte.

Cada neurônio oculto recebe todas as saídas da camada anterior. O peso pode aumentar ou diminuir a pré-ativação, dependendo do sinal e da entrada. O viés permite ajustar a resposta mesmo com entradas zero. Pesos e vieses são treináveis; a função de ativação é fixa.

```mermaid
flowchart LR
    X1[x₁] --> P1["× wⱼ₁"]
    X2[x₂] --> P2["× wⱼ₂"]
    XN[xₙ] --> PN["× wⱼₙ"]
    P1 --> S["Σ produtos + bⱼ"]
    P2 --> S
    PN --> S
    B["Viés bⱼ"] --> S
    S --> T["0,5 × tanh"]
    T --> H["hⱼ"]
```

Exemplo numérico didático, não extraído do modelo:

$$x=[1;0;0{,}8],\quad w=[0{,}4;-0{,}2;0{,}5],\quad b=-0{,}1$$
$$z=1(0{,}4)+0(-0{,}2)+0{,}8(0{,}5)-0{,}1=0{,}7$$
$$h=0{,}5\tanh(0{,}7)\approx0{,}3022$$

## 4. Arquitetura e parâmetros

Arquitetura efetiva: **26 → 64 → 64 → 64 → 3**.

São três camadas ocultas de 64 unidades e uma saída de três unidades. `DEPTH = 4` conta as quatro camadas `Linear`, incluindo a saída. A entrada não realiza uma transformação treinável.

```mermaid
flowchart LR
    X["26 entradas"] --> L1["Linear 26 → 64"]
    L1 --> A1["0,5 tanh"]
    A1 --> L2["Linear 64 → 64"]
    L2 --> A2["0,5 tanh"]
    A2 --> L3["Linear 64 → 64"]
    L3 --> A3["0,5 tanh"]
    A3 --> L4["Linear 64 → 3"]
    L4 --> Z["Logits"]
    Z --> S["Softmax na inferência"]
```

| Camada | Pesos | Vieses | Total |
|---|---:|---:|---:|
| Oculta 1 | 26 × 64 = 1.664 | 64 | 1.728 |
| Oculta 2 | 64 × 64 = 4.096 | 64 | 4.160 |
| Oculta 3 | 64 × 64 = 4.096 | 64 | 4.160 |
| Saída | 64 × 3 = 192 | 3 | 195 |
| Total | 10.048 | 195 | **10.243** |

Uma camada opera sobre um lote como `Z = X Wᵀ + b`. No PyTorch, os pesos têm dimensão `[out_features, in_features]`:

```text
W1 = 64 × 26
W2 = 64 × 64
W3 = 64 × 64
W4 = 3 × 64

Lote de 128:
128 × 26 → 128 × 64 → 128 × 64 → 128 × 64 → 128 × 3
```

A primeira camada combina características originais, as intermediárias combinam representações aprendidas e a saída produz pontuações de classe. Os neurônios não têm funções semânticas fixas: nenhum foi explicitamente programado como detector de repetição ou agressividade.

O código não inclui convolução, recorrência, atenção, dropout ou batch normalization nessa MLP.

## 5. Ativação: tangente hiperbólica escalada

Código importado do Desafio 2:

```python
ACTIVATION_SCALE = 0.5

def ativacao(x: torch.Tensor) -> torch.Tensor:
    return ACTIVATION_SCALE * torch.tanh(x)
```

$$\tanh(z)=\frac{e^z-e^{-z}}{e^z+e^{-z}}$$
$$f(z)=0{,}5\tanh(z)$$
$$f'(z)=0{,}5(1-\tanh^2(z))$$

| z | f(z), aproximado |
|---:|---:|
| −3 | −0,4975 |
| −1 | −0,3808 |
| 0 | 0 |
| 1 | 0,3808 |
| 3 | 0,4975 |

A ativação é não linear, centrada em zero e limitada ao intervalo aberto `(−0,5; 0,5)`. Ela permite expressar relações não lineares. Sem ativações, a composição das quatro camadas afins equivaleria a uma única transformação afim.

Perto de zero, a derivada é aproximadamente 0,5. Nos extremos, aproxima-se de zero: saturação. Isso pode enfraquecer gradientes. A inicialização controla escalas iniciais, mas não elimina essa possibilidade.

A saída não recebe tanh: produz logits livres para a entropia cruzada.

## 6. Inicialização ortogonal

`inicializar()` usa `torch.nn.init.orthogonal_(W, gain=gain)` e `b.zero_()`.

Uma matriz quadrada ortogonal preserva normas antes da aplicação do ganho. Em matrizes retangulares, a ortogonalidade corresponde às linhas ou às colunas, conforme a forma. A inicialização usa direções e escalas controladas; não é treinamento.

$$r=\sqrt{\frac{\max(fan_{in},fan_{out})}{fan_{in}}}$$

| Camada | Ganho |
|---|---|
| Primeira, 26 → 64 | `0,5 × sqrt(64/26)` ≈ 0,7845 |
| Oculta intermediária, 64 → 64 | 2,2 |
| Oculta intermediária, 64 → 64 | 2,2 |
| Saída, 64 → 3 | `2 × sqrt(64/64)` = 2,0 |

Perto de zero, nas camadas intermediárias, `2,2 × 0,5 = 1,1`. O ganho compensa parcialmente a redução local da ativação. Essa interpretação é local e inicial, não uma garantia global de estabilidade.

Após atualizações, os pesos não precisam continuar ortogonais. Não confunda inicialização ortogonal dos pesos com a transformação das atualizações feita pelo Muon.

## 7. Forward, logits e softmax

```python
def forward(self, x: torch.Tensor) -> torch.Tensor:
    for layer in self.layers[:-1]:
        x = ativacao(layer(x))
    return self.layers[-1](x)
```

As três primeiras camadas aplicam transformação afim seguida da ativação. A quarta retorna logits, na ordem ataque, defesa, agarrão.

$$p_k=\frac{e^{z_k}}{\sum_{j=1}^{3} e^{z_j}}$$

Exemplo hipotético:

```text
Logits: [2, 1, 0]
Probabilidades aproximadas: [0,6652; 0,2447; 0,0900]
```

As probabilidades somam 1 antes do arredondamento. São estimativas condicionadas ao contexto, não garantias de acerto nem prova de calibração.

Na inferência, `predict_proba()` cria um tensor `[1,26]`, executa a rede sem gradientes e aplica `torch.softmax(logits, dim=1)`. Sem modelo, retorna probabilidades uniformes de 1/3.

No treino, passa logits diretamente para `cross_entropy`; ela calcula o equivalente a log-softmax e perda de log-verossimilhança de forma estável. Não aplicar softmax antes dessa chamada.

## 8. Política de decisão e ausência de acesso ao golpe atual

```python
probabilities = predict_proba(model, ctx)
predicted = rng.choices(ACTIONS, weights=probabilities)[0]
return counter(predicted), probabilities
```

O jogo sorteia uma previsão e aplica a regra fixa:

| Golpe humano previsto | Ação IA |
|---|---|
| Ataque | Defesa |
| Defesa | Agarrão |
| Agarrão | Ataque |

Se `P(humano) = [ataque 70%, defesa 20%, agarrão 10%]`, então `P(IA) = [ataque 10%, defesa 70%, agarrão 20%]`.

A política não usa argmax na partida. O sorteio introduz variação, mas não comprova uma estratégia ótima ou impossibilidade de exploração.

`enter_choosing()` calcula a ação da IA antes de `on_choose()` receber o golpe atual. `RoundContext` contém apenas histórico e vidas anteriores. O golpe atual só aparece posteriormente como alvo de um exemplo de treino.

## 9. Dados sintéticos, reais e rótulos

Cada rodada produz `(contexto anterior, ação humana realizada)`. A linha do CSV guarda também timestamp, ID de partida, número de rodada, ação IA e resultado; esses campos não são todos entradas do modelo.

O alvo é `acao_jogador`, não o vencedor da rodada. A ação atual da IA e o resultado não são características desse exemplo.

Na ausência de dados sintéticos previamente salvos, o gerador cria 300 partidas com semente 0. São partidas completas, não apenas 300 linhas. A IA nessas partidas escolhe ações uniformemente ao acaso.

Os humanos artificiais misturam cinco comportamentos:

1. Ação preferida, usada também na abertura.
2. Repetição do último golpe.
3. Ciclo ataque → agarrão → defesa → ataque.
4. Contra-golpe da última ação da IA.
5. Ruído: escolha aleatória.

Cada jogador sintético recebe pesos aleatórios de mistura. O peso de repetição recebe um acréscimo de 0,5. A ação preferida é sorteada com pesos `[0,5; 0,25; 0,25]` para ataque, defesa e agarrão. Esses são pressupostos do gerador, não conclusões empíricas sobre pessoas.

Os dados reais são registrados durante o jogo. Rodadas de partidas abandonadas permanecem salvas, embora a partida abandonada não conte para o gatilho de dez partidas completas.

## 10. Seleção e amostragem dos dados

| Condição | Conjunto usado |
|---|---|
| Pelo menos 200 rodadas reais | Somente reais, pesos iguais |
| Menos de 200 reais e ambos os grupos existem | Sintéticos + reais, massa 50/50 |
| Só um dos grupos existe | Grupo disponível, pesos iguais |
| Nenhum exemplo | Erro “Sem dados para treinar.” |

Na mistura:

$$w_f=0{,}5/N_f,\qquad w_r=0{,}5/N_r$$

Para 1.000 sintéticos e 50 reais: `w_f = 0,0005`, `w_r = 0,01`; cada real pesa 20 vezes mais. Cada grupo soma 0,5.

O código sorteia índices com `torch.multinomial(weights, batch, replacement=True)`. O equilíbrio é probabilístico. Não garante metade de cada lote, permite repetição no lote e não equivale a balancear as três classes.

`X` é `float32`; os alvos são índices inteiros; os pesos de amostragem são `float64`.

## 11. Perda e retropropagação

Para um exemplo:

$$L=-\ln(p_y)$$

Para um lote:

$$L_{lote}=-\frac{1}{B}\sum_{n=1}^{B}\ln(p_{n,y_n})$$

| Probabilidade da classe correta | Perda aproximada |
|---:|---:|
| 0,90 | 0,105 |
| 0,50 | 0,693 |
| 0,10 | 2,303 |

`loss.backward()` usa a regra da cadeia para calcular gradientes. Backpropagation calcula derivadas; o otimizador faz a atualização dos parâmetros.

Para um exemplo:

$$\frac{\partial L}{\partial z_k}=p_k-\mathbb{1}(k=y)$$

Se as probabilidades forem `[0,6; 0,3; 0,1]` e a classe correta for defesa, o gradiente em relação aos logits será `[0,6; −0,7; 0,1]`. Para a perda média do lote, aparece adicionalmente o fator `1/B`.

Nas camadas ocultas:

$$\delta^{(\ell)}=(W^{(\ell+1)T}\delta^{(\ell+1)})\odot0{,}5(1-\tanh^2(z^{(\ell)}))$$
$$\frac{\partial L}{\partial W^{(\ell)}}=\delta^{(\ell)}h^{(\ell-1)T}$$
$$\frac{\partial L}{\partial b^{(\ell)}}=\delta^{(\ell)}$$

Essas duas últimas expressões estão escritas por exemplo, em convenção de vetores coluna. No lote, somam-se ou promediam-se as contribuições conforme a definição da perda. `⊙` significa produto elemento a elemento.

A rede não “apaga o erro” de uma vez: a atualização modifica parâmetros para procurar reduzir a perda; não garante diminuição em todo passo ou acerto de todo exemplo.

## 12. Muon e AdamW

São dois otimizadores de uma mesma rede:

| Grupo | Otimizador | Taxa-base | Weight decay |
|---|---|---:|---:|
| Pesos das três camadas ocultas | Muon | 0,1 | 0,01 |
| Todos os vieses + pesos da saída | AdamW | 0,01 | 0,01 |

Muon recebe `momentum=0.95`, `nesterov=True`, `ns_steps=5`, `adjust_lr_fn="original"`.

Conceito: utiliza momentum e uma transformação matricial da direção de atualização por uma aproximação de ortogonalização com Newton–Schulz. As cinco iterações são internas ao otimizador, não cinco camadas ou cinco passos totais de treinamento.

O ajuste `original` aplica à taxa da direção de atualização:

$$\eta_{ajustada}=\eta\sqrt{\max(1,linhas/colunas)}$$

Na matriz `64 × 26`, o fator é aproximadamente 1,569. Nas `64 × 64`, é 1. Esse ajuste é interno ao Muon e distinto das taxas-base atribuídas pelo código aos grupos. Detalhes internos (por exemplo, como o weight decay é aplicado) dependem da versão do PyTorch.

AdamW usa médias móveis de gradientes e gradientes ao quadrado para adaptar atualizações, com weight decay desacoplado. O código não sobrescreve seus demais hiperparâmetros; no torch 2.15.0 verificado, os padrões são `betas=(0.9, 0.999)` e `eps=1e-8`.

Weight decay tende a reduzir magnitudes e funciona como regularização. Não garante ausência de sobreajuste. Todos os vieses recebem o weight decay do grupo AdamW nesta implementação.

## 13. Loop de treinamento e agenda cosseno

Constantes:

```python
WIDTH = 64
DEPTH = 4
STEPS = 225
BATCH = 128
LR_MUON = 0.1
LR_ADAMW = 0.01
WEIGHT_DECAY = 0.01
REAL_ONLY_THRESHOLD = 200
SEED = 0
```

Cada treinamento cria uma nova MLP após `torch.manual_seed(0)`. A amostragem usa um gerador também com semente 0. A semente controla a aleatoriedade, mas resultados idênticos entre versões e plataformas não são garantidos.

Sequência por passo:

1. Sortear `min(128, N)` índices com reposição.
2. Zerar gradientes anteriores com `model.zero_grad(set_to_none=True)`.
3. Executar forward no lote.
4. Calcular `cross_entropy(logits, targets)`.
5. Executar `loss.backward()`.
6. Calcular o multiplicador cosseno e atribuir taxas aos grupos.
7. Executar `step()` de Muon e AdamW.
8. Informar progresso à interface.

$$c(t)=\frac{1}{2}\left[1+\cos\left(\pi\frac{t-1}{T-1}\right)\right],\qquad T=225$$
$$\eta_M(t)=0{,}1c(t),\qquad\eta_A(t)=0{,}01c(t)$$

| Passo | Fator | Taxa do grupo Muon | Taxa do grupo AdamW |
|---:|---:|---:|---:|
| 1 | 1 | 0,1 | 0,01 |
| 113 | 0,5 | 0,05 | 0,005 |
| 225 | 0 | 0 | 0 |

Não há warmup. São 225 passos, não épocas: o conjunto não é percorrido sequencialmente por completo. No último passo ainda há forward e backward, mas a taxa zero não produz mudança dos parâmetros pela atualização.

```mermaid
flowchart TD
    D["Dados e pesos de amostragem"] --> B["Sortear lote de até 128"]
    B --> Z["Zerar gradientes"]
    Z --> F["Forward"]
    F --> L["Entropia cruzada"]
    L --> G["Backward"]
    G --> C["Taxas pela agenda cosseno"]
    C --> O["Muon + AdamW"]
    O --> Q{"225 passos completos?"}
    Q -- Não --> B
    Q -- Sim --> A["Acurácia de treino e checkpoint"]
```

## 14. Retreinamento, inferência e persistência

O jogo treina quando não consegue carregar um modelo válido, quando o usuário solicita ou após dez partidas completas ao continuar por “Jogar de novo”/“Menu”. O treino roda em thread de fundo para a interface acompanhar o progresso.

Cada rodada adiciona dados, mas não atualiza imediatamente os pesos. Durante a partida, as previsões mudam devido a entradas diferentes. Cada novo treino recomeça os parâmetros do zero e usa os dados selecionados pela regra vigente.

O checkpoint `dados/modelo.pt` guarda `version`, `input_size`, `width`, `depth`, `state_dict` e `meta`. Não inclui o estado dos otimizadores para continuar treinamento.

`save_model()` grava um arquivo temporário e o substitui com `os.replace`. `load_model()` usa `weights_only=True`, verifica compatibilidade e retorna `None` se o arquivo estiver ausente, corrompido ou incompatível.

Após treino/carga, o modelo entra em `eval()`. A inferência usa `torch.no_grad()`, evitando montar grafo de gradientes. Como esta MLP não possui dropout nem batch normalization, `eval()` não altera o cálculo dela.

Metadados incluem data do treinamento, quantidade de exemplos sintéticos/reais, uso de sintéticos, acurácia de treino, contagem de classes e duração.

## 15. Mapa das funções

| Função/classe | Responsabilidade |
|---|---|
| `_one_hot` | Codificar um golpe em quatro posições |
| `encode` | Construir as 26 características |
| `row_to_example` | Transformar CSV em entrada e alvo |
| `MLP.__init__` | Construir e inicializar as quatro camadas |
| `MLP.forward` | Produzir logits a partir das entradas |
| `ativacao` | Aplicar 0,5 × tanh |
| `inicializar` | Inicialização ortogonal escalada e vieses zero |
| `build_training_set` | Selecionar exemplos e pesos de sorteio |
| `_cosine` | Multiplicador da taxa de aprendizado |
| `train_model` | Treinamento completo e metadados |
| `predict_proba` | Probabilidades dos golpes humanos |
| `choose_ai_action` | Sorteio de previsão e contra-golpe |
| `counter` | Ação que vence a ação recebida |
| `save_model` | Persistência do modelo |
| `load_model` | Carga com verificação de compatibilidade |
| `Match.context` | Contexto anterior à rodada |
| `Match.play` | Resultado, alteração de vidas e linha de dados |
| `enter_choosing` | Define a ação IA antes de receber o golpe humano |
| `on_choose` | Recebe o golpe humano e executa a rodada |

## 16. Limitações e perguntas do professor

**É um neurônio ou uma rede?** Rede MLP. “Neurônio” é o nome informal usado pelo jogo.

**Quantas camadas?** Quatro camadas treináveis: três ocultas e uma saída. A entrada tem 26 características.

**Há memória?** Há histórico explícito na entrada, mas não estado recorrente. A arquitetura é feedforward.

**É aprendizado por reforço?** Não. O alvo supervisionado é a próxima ação humana observada, não recompensa de vitória.

**A IA sabe qual golpe foi apertado?** A ação dela é definida antes de processar a escolha atual do jogador.

**Aprende depois de cada golpe?** Registra exemplos a cada rodada, mas atualiza pesos apenas nos treinamentos acionados.

**O treino continua do checkpoint?** Não. Cada treinamento cria uma MLP nova. O checkpoint é usado para carregar o modelo de inferência.

**A métrica da tela mede generalização?** Não. `train_accuracy` é calculada nos mesmos exemplos usados no treino. Não há validação/teste separados nessa rotina.

**A métrica usa o equilíbrio 50/50?** A acurácia final é a média simples sobre as linhas usadas, não uma média ponderada pela distribuição de amostragem. Grupos maiores podem dominar essa métrica.

**Acurácia é taxa de vitória?** Não. A métrica usa argmax da previsão; o jogo sorteia a previsão e aplica o contra-golpe. São medidas diferentes.

**Por que largura 64?** Foi reduzida em relação à largura 256 do Desafio 3 para diminuir capacidade diante de menos exemplos. É uma justificativa de projeto, não prova de que 64 seja ótimo ou de que 256 inevitavelmente memoriza.

**Ela prevê um jogador perfeitamente aleatório?** Se a ação for uniforme e independente do contexto, não existe padrão preditivo a explorar; a distribuição ideal é uniforme.

**As probabilidades são confiança comprovada?** Não há avaliação de calibração nessa implementação.

**Sorteio torna a política ótima?** Não. Introduz variação. Não há prova de optimalidade ou invulnerabilidade estratégica.

**O que melhoraria a avaliação?** Como trabalho futuro (não implementado): separar partidas para avaliação, usar corte temporal, comparar com previsão uniforme e medir taxa de vitória separadamente.

