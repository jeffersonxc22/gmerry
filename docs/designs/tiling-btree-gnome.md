# Tiling automático em BTree no GNOME

*   **Author:** Jefferson Xenofonte
*   **Status:** Proposed
*   **Date:** 2026-12-02

--------------------------------------------------------------------------------

## Overview

Este documento descreve como dar ao GNOME deste repositório o tiling automático
que o Krohnkite faz no Plasma. O Krohnkite é um script de tiling do KWin; o
BTree é um dos layouts dele, que reparte a tela como uma árvore binária. Com o
tiling ligado, as janelas de cada área de trabalho e de cada monitor são
dispostas sozinhas por essa regra, e mudam de lugar com animação.

O alvo é uma máquina só, de uso pessoal: GNOME Shell 51.1 sobre Wayland, com
vários monitores. O código fica em `desktop/gnome/`, dentro da extensão local
`maximize-gaps@dotfiles`, que hoje já cuida dos gaps em volta da tela e dos
atalhos de metade de tela.

Termos usados neste documento:

*   **Área de trabalho**: o espaço virtual do GNOME (são 10, fixas).
*   **Área útil**: a parte de um monitor em que cabem janelas, isto é, a tela
    menos a barra, a dock e o gap externo de 12 px. É o que o Mutter chama de
    *work area*.
*   **Grupo**: o conjunto de janelas repartidas juntas. Há um grupo por área de
    trabalho e por monitor.
*   **Divisão**: o arranjo geométrico de um grupo, isto é, um retângulo por
    janela.
*   **Super**: a tecla que o resto do repositório também chama de Meta.

## The Problem

O autor trabalha com muitas janelas abertas ao mesmo tempo. No GNOME, hoje, cada
janela precisa ser posta no lugar à mão:

*   Super+F maximiza uma janela. É o maximizar nativo do GNOME; os gaps
    aparecem porque a extensão encolhe a área útil.
*   Super+Esquerda e Super+Direita põem uma janela em cada metade. Esses dois a
    extensão intercepta.

Isso cobre uma e duas janelas e pede um atalho por janela. A partir da terceira
não há atalho que ajude: as janelas ficam sobrepostas, e a janela nova abre por
cima das outras em vez de ganhar um lugar.

No Plasma do mesmo autor esse problema não existe, porque o Krohnkite reparte a
tela a cada janela que abre ou fecha. No GNOME 51 nenhuma extensão pronta faz
isso: o Forge derrubou a sessão nesta máquina, o Pop Shell e o PaperWM não têm
versão para o 51, e a Tiling Assistant e a Tiling Shell não anunciam divisão
automática em árvore (a Tiling Shell não foi testada).

A solução proposta é a extensão local passar a repartir a tela sozinha, pela
mesma regra do BTree do Krohnkite, com animação nas mudanças.

## Goals

*   **Divisão automática.** Com o tiling ligado, toda janela comum que abre,
    fecha ou muda de área de trabalho ou de monitor faz as janelas do grupo se
    repartirem de novo, sem atalho por janela.
*   **Mesma regra do BTree do Krohnkite.** Para qualquer quantidade de janelas,
    os retângulos são os que o Krohnkite calcula, com diferença de no máximo
    1 px em cada borda. A regra está escrita em "A regra do BTree"; o teste do
    cálculo confere de 1 a 8 janelas.
*   **Animação já na primeira versão.** Quando a divisão muda, cada janela que
    já estava na tela vai do lugar antigo ao novo com uma animação de 250 ms,
    inclusive quando várias mudam juntas. O método principal anima posição e
    tamanho; se ele não passar na prova, vale o plano B descrito em "Risks &
    Mitigations".
*   **Monocle.** Com o tiling ligado, Super+F alterna o modo Monocle do grupo da
    janela em foco: todas as janelas do grupo ocupam a área útil inteira,
    sobrepostas, e a janela nova que abrir ali também. Super+F de novo devolve a
    divisão em BTree.
*   **Ligar e desligar.** Super+T liga e desliga o tiling até o fim da sessão.
    Desligado, os atalhos de janela voltam ao comportamento nativo do GNOME.
*   **O código do tiling não derruba a sessão por conta própria.** Ele nunca
    maximiza janelas, e só desmaximiza a pedido direto do usuário (Super+F numa
    janela que já estava maximizada), nunca pede tamanho a uma janela que ainda
    não desenhou, e usa só a API pública do Shell e do Mutter, com uma exceção
    nomeada em "Ligar, desligar e iniciar". Uma exceção de JavaScript num
    tratador é registrada no log e deixa as janelas onde estão. Falhas dentro
    do Mutter não são capturáveis; as regras deste documento reduzem a chance
    delas.
*   **Reordenar pelo teclado.** Dá para trocar a janela em foco de lugar com
    outra sem usar o mouse.

## Non-Goals

*   Mudar a proporção das divisões, definir uma janela "master" e arrastar com o
    mouse para trocar janelas de lugar.
*   Outros layouts do Krohnkite (Tile, Spiral, colunas). Só o BTree.
*   Reproduzir os 500 ms de animação e os 20 px de gap inferior do Plasma. Aqui
    a animação dura 250 ms e o gap é de 12 px em todos os lados.
*   Foco que segue o mouse e ponteiro que segue o foco.
*   Servir a outras máquinas, outras versões do GNOME ou publicar a extensão.
*   Fazer um app aceitar um tamanho que ele recusa, ou reposicioná-lo dentro do
    lugar. No Wayland nem o KWin impõe tamanho.
*   Lembrar entre sessões se o tiling estava ligado.

## Open Questions

*   **A animação por posição e escala funciona?** Sim. Passou na conferência
    visual do autor em 2026-12-02, num Shell isolado (`gnome-shell --devkit`).
    O método principal foi adotado.
*   **Qual modo de Shell visível e isolado o GNOME 51 oferece?** O
    `gnome-shell --devkit`, no GNOME 51.1. Ele abre um Shell visível e
    isolado, com `XDG_RUNTIME_DIR`, `XDG_CONFIG_HOME` e `XDG_DATA_HOME`
    próprios.
*   **Super+T funciona sem janela em foco?** Continua aberta: não foi testado. O atalho reaproveita um atalho de
    janela do Mutter (ver "Atalhos"). Atalhos de janela podem não disparar
    quando nenhuma janela tem foco. Se for assim, numa área de trabalho vazia o
    interruptor não responde, o que é aceitável: não há janela para repartir.

## Critical User Journeys (CUJs)

### CUJ 1: A janela nova ganha lugar sozinha

*   **Given**: tiling ligado; duas janelas comuns na área de trabalho 1 do
    monitor principal, em metades.
*   **When**: o autor abre uma terceira janela comum.
*   **Then**: a primeira fica com a metade esquerda; a segunda e a nova dividem
    a metade direita, uma em cima da outra, cada uma com metade da altura. As
    duas que já estavam na tela vão ao lugar com animação; a nova aparece
    direto no lugar dela, com a animação de abertura do próprio GNOME. Há 12 px
    entre elas e 12 px até a barra, a dock e as bordas.

### CUJ 2: Fechar uma janela devolve o espaço

*   **Given**: tiling ligado; quatro janelas em quadrantes.
*   **When**: o autor fecha uma delas.
*   **Then**: as três restantes passam para a divisão de três janelas, com
    animação. Nenhum espaço fica vazio.

### CUJ 3: Diálogo não entra na divisão

*   **Given**: tiling ligado; três janelas repartidas.
*   **When**: um app abre um diálogo (salvar arquivo, preferências) ou uma janela
    que não aceita redimensionar.
*   **Then**: o diálogo abre solto por cima, onde o GNOME o colocaria. As três
    janelas não se movem.

### CUJ 4: Monocle

*   **Given**: tiling ligado; três janelas repartidas.
*   **When**: o autor aperta Super+F e depois abre uma quarta janela.
*   **Then**: ao apertar Super+F, as três passam a ocupar a área útil inteira,
    sobrepostas, com a janela em foco na frente. A quarta abre também na área
    inteira, na frente das outras. Apertar Super+F de novo reparte as quatro em
    quadrantes. Outras áreas de trabalho e outros monitores não mudam.

### CUJ 5: Trocar de lugar pelo teclado

*   **Given**: tiling ligado; três janelas repartidas; foco na da esquerda.
*   **When**: o autor aperta Super+Direita.
*   **Then**: a janela em foco troca de lugar com a próxima da ordem; as duas
    deslizam para os lugares novos. O foco continua na mesma janela.

### CUJ 6: Desligar e religar

*   **Given**: tiling ligado; janelas repartidas.
*   **When**: o autor aperta Super+T.
*   **Then**: as janelas ficam onde estão e deixam de ser reposicionadas.
    Super+Esquerda e Super+Direita passam a fazer a metade de tela nativa do
    GNOME. Apertar Super+T de novo reparte as janelas outra vez, na mesma ordem
    de antes.

### CUJ 7: App que não aceita o tamanho

*   **Given**: tiling ligado; um terminal entre as janelas repartidas.
*   **When**: a divisão muda e o terminal assume um tamanho um pouco menor que o
    lugar, por arredondar em caracteres.
*   **Then**: o terminal fica encostado no canto de cima à esquerda do lugar
    dele, com uma sobra menor que um caractere à direita e embaixo. A divisão
    não é refeita por causa disso.

### CUJ 8: Mover a janela para outro monitor

*   **Given**: tiling ligado; três janelas num monitor e uma no outro.
*   **When**: o autor arrasta uma das três para o outro monitor e a solta.
*   **Then**: o grupo de origem passa para a divisão de duas janelas e o de
    destino para a de duas. A janela arrastada entra no destino na posição que
    a ordem dela determina.

## Technical Plan (Architecture)

### Escolhas do autor que este plano segue

| Pergunta | Escolha |
|---|---|
| Estado no login | sempre ligado; o interruptor vale até o fim da sessão |
| Interruptor | Super+T; desligado, os atalhos de janela voltam ao GNOME nativo |
| Super+F | com o tiling ligado, alterna o Monocle do grupo; desligado, maximizar nativo |
| App que não aceita o tamanho | fica no lugar, encostado no canto de cima à esquerda |
| Onde mora o código | dentro da `maximize-gaps@dotfiles` |
| Método de animação | posição e escala da própria janela; plano B: só posição |
| Prova da animação | Shell visível e isolado, conferido à mão |

### Simplificações adotadas

*   Dois arquivos: o cálculo puro e o `extension.js`.
*   A extensão não é renomeada: mantém `maximize-gaps@dotfiles`.
*   `auto-maximize` e `edge-tiling` do Mutter são desligados por linhas fixas no
    `apply.sh`, em vez de ligarem e desligarem junto com o tiling.
*   A troca de lugar é com a anterior ou a próxima da ordem, não com a vizinha
    geométrica.
*   Nenhum schema de configuração: o interruptor reaproveita um atalho do
    Mutter que o repositório não usa.
*   O código atual das metades com gap no meio, e a animação que ele usa, são
    apagados. Com o tiling desligado valem as metades nativas do GNOME.

### Partes

**`btree.js`: o cálculo.** Uma função pura: recebe a quantidade de janelas, o
retângulo da área útil e o gap, e devolve a lista de retângulos, na ordem das
janelas. Não importa nada do GNOME, então roda e é testada fora do Shell.

**`extension.js`: o resto.** Mantém as faixas invisíveis que reservam espaço nas
bordas de cada monitor, que é o mecanismo dos gaps externos de hoje. Ganha três
responsabilidades: saber quais janelas formam cada grupo, aplicar os retângulos
e animar.

```text
 eventos do Mutter                     extension.js                     btree.js
 ─────────────────                     ────────────                     ────────
 primeiro quadro de janela nova  ┐
 janela fechada                  │
 minimizada / restaurada         │    agenda UM recálculo
 tela cheia / maximizada         ├──► antes do próximo quadro
 mudou de área ou de monitor     │           │
 fim de arrasto com o mouse      │           ▼
 área útil ou monitores mudaram  │    todas as janelas elegíveis,
 troca de lugar / Super+T        ┘    agrupadas por (área, monitor),
                                      cada grupo em ordem
                                             │
                                             ├───────────────────────► retângulos
                                             ◄───────────────────────
                                             ▼
                                      pede o retângulo a cada janela
                                      que não está no lugar

 a moldura da janela mudou  ────────► inicia a animação daquela janela
 (resposta do app)                    (nunca agenda recálculo)
```

### A regra do BTree

Portada de `src/layouts/btreelayout.ts`, `src/layouts/layoutpart.ts` e
`src/layouts/layoututils.ts` do Krohnkite
(<https://github.com/anametologin/krohnkite>, commit `eba5558`, licença MIT).

A árvore é montada só a partir da quantidade `n` de janelas. Cada nó divide seu
retângulo em duas partes, a primária e a secundária, e entrega às duas as
janelas que recebeu, na ordem: as primeiras para a primária, o resto para a
secundária.

*   **Direção.** A raiz divide lado a lado (primária à esquerda). O nível
    seguinte divide em cima e embaixo (primária em cima). A direção alterna a
    cada nível.
*   **Quantas janelas vão para a primária da raiz.** Com `n` de 1 a 2: uma.
    Com `n` maior que 2: seja `nível = teto(log2(n))`, `cap = 2^(nível−1)` e
    `meia = 2^(nível−2)`. Se `n > cap + meia`, a primária recebe `n − cap`;
    senão recebe `meia`.
*   **Quantas vão para a primária de um nó abaixo da raiz.** Um nó que recebeu
    `k` janelas, com `k` maior que 1, entrega `piso(k/2)` à primária. Um nó com
    uma janela só não divide.
*   **Como um retângulo é dividido.** No eixo da divisão, de comprimento `L`: a
    primeira parte fica com `piso((L − gap)/2)`; a segunda começa `gap` depois
    do fim da primeira e vai até o fim do retângulo. Todos os valores são
    inteiros.

Resultado, para a área útil de 1896×1024 com origem em (12, 44) e gap de 12 —
é a área útil do monitor principal a 1920×1080 com a barra de 32 px:

| n | Primária da raiz | Retângulos, na ordem das janelas (`x,y largura×altura`) |
|---|---|---|
| 1 | 1 | `12,44 1896×1024` |
| 2 | 1 | `12,44 942×1024` · `966,44 942×1024` |
| 3 | 1 | `12,44 942×1024` · `966,44 942×506` · `966,562 942×506` |
| 4 | 2 | `12,44 942×506` · `12,562 942×506` · `966,44 942×506` · `966,562 942×506` |
| 5 | 2 | `12,44 942×506` · `12,562 942×506` · `966,44 942×506` · `966,562 465×506` · `1443,562 465×506` |
| 6 | 2 | `12,44 942×506` · `12,562 942×506` · `966,44 465×506` · `1443,44 465×506` · `966,562 465×506` · `1443,562 465×506` |
| 7 | 3 | `12,44 942×506` · `12,562 465×506` · `489,562 465×506` · `966,44 465×506` · `1443,44 465×506` · `966,562 465×506` · `1443,562 465×506` |
| 8 | 4 | `12,44 465×506` · `489,44 465×506` · `12,562 465×506` · `489,562 465×506` · `966,44 465×506` · `1443,44 465×506` · `966,562 465×506` · `1443,562 465×506` |

Com 6 janelas a divisão não é meio a meio: são duas à esquerda e quatro à
direita. Acima de 8 a mesma regra continua valendo, e as janelas ficam cada vez
menores; não há limite imposto pela extensão.

Os valores da tabela foram calculados com um porte fiel do código acima, não
rodando o Krohnkite dentro do KWin.

### Quais janelas entram num grupo

A cada recálculo, uma janela entra se todas estas condições valem naquele
momento:

*   é do tipo normal (não é diálogo, menu, utilitária nem a janela do fundo da
    tela);
*   não tem janela-mãe;
*   aceita redimensionar, ou está maximizada (o Mutter responde que nenhuma
    janela maximizada aceita redimensionar);
*   não está marcada para ficar fora da lista de janelas;
*   não está minimizada nem em tela cheia;
*   não foi fixada pelo usuário em todas as áreas de trabalho;
*   já desenhou seu primeiro quadro.

As demais ficam soltas, onde o GNOME as põe. As condições são reavaliadas a cada
recálculo, então uma janela que passa a aceitar redimensionar depois de aberta
entra no grupo no evento seguinte.

Uma janela maximizada continua no grupo e mantém o lugar dela na divisão, que
fica reservado por baixo dela. A extensão não mexe nela enquanto estiver
maximizada.

### Grupo, chave e ordem

A extensão não guarda listas de janelas. A cada recálculo ela percorre todas as
janelas existentes, separa as elegíveis e as agrupa pela chave de cada uma:

*   se o Mutter diz que a janela está em todas as áreas de trabalho por causa do
    monitor em que está (`is_always_on_all_workspaces()`): ("todas", monitor);
*   senão: (número da área de trabalho, monitor).

A chave vem da própria janela, a cada vez. Por isso conectar ou desconectar um
monitor não deixa estado velho: no recálculo seguinte cada janela informa o
monitor em que está agora. A janela que o usuário fixou em todas as áreas
(`is_on_all_workspaces()` verdadeiro sem ser pelo motivo acima) não entra em
grupo nenhum.

A ordem dentro do grupo vem de um número por janela, guardado só na memória:

*   começa igual ao número de criação que o Mutter dá a cada janela
    (`get_stable_sequence()`), então a ordem inicial é a ordem em que as janelas
    foram criadas;
*   a troca de lugar pelo teclado troca os números das duas janelas;
*   o foco nunca muda a ordem.

Como o número é da janela, e não de uma lista, a janela minimizada que volta
retoma a posição de antes, e a ordem sobrevive a desligar e religar o tiling com
Super+T. O número de uma janela é descartado quando ela é fechada.

### Quando o recálculo é agendado

Só em mudanças de estrutura:

*   uma janela nova desenhou seu primeiro quadro;
*   uma janela foi fechada, minimizada ou restaurada;
*   uma janela entrou ou saiu de tela cheia, foi maximizada ou desmaximizada;
*   uma janela mudou de área de trabalho ou de monitor;
*   terminou um arrasto ou redimensionamento com o mouse;
*   a área útil de um monitor mudou, ou os monitores mudaram;
*   houve uma troca de lugar pelo teclado, ou o tiling foi religado.

Cada evento apenas agenda o recálculo, se ainda não há um agendado. O recálculo
roda uma vez, antes do próximo quadro, e refaz todos os grupos. Vários eventos
no mesmo instante geram um recálculo só. Com as poucas dezenas de janelas de uma
máquina pessoal, refazer tudo custa menos do que controlar o que mudou.

A mudança de tamanho ou de posição de uma janela nunca agenda recálculo. Isso
evita o laço com apps que arredondam o tamanho.

### Como um recálculo é aplicado

1.  Monta os grupos e calcula todos os retângulos, de todos os grupos. Se algo
    falhar aqui, nenhuma janela foi tocada.
2.  Para cada janela, pula se: está maximizada, inclusive só na vertical ou só
    na horizontal; está sendo arrastada; a moldura já é igual ao retângulo
    calculado; ou o retângulo calculado é igual ao último que a extensão pediu
    a ela e a janela continua na posição pedida. Essa última regra evita pedir
    de novo, a cada evento, o tamanho que um terminal já recusou.
3.  Guarda onde a janela aparece na tela neste instante.
4.  Pede o retângulo novo com `move_resize_frame`.

Depois de um erro, o agendamento é limpo e nada é tentado de novo até o próximo
evento de estrutura.

### Animação

A extensão não muda nada no desenho da janela no momento do pedido. A animação
começa quando a moldura da janela muda de fato:

1.  Ao perceber a mudança (sinais de tamanho ou de posição da janela, o
    primeiro depois de um pedido), a extensão aplica ao ator da janela uma
    translação e uma escala que a fazem aparecer exatamente onde ela estava
    antes do pedido.
2.  A translação vai a zero e a escala vai a um, em 250 ms, com a curva
    `EASE_OUT_QUAD`.

Detalhes que a implementação precisa respeitar:

*   **Moldura e ator não têm o mesmo tamanho.** O ator inclui a sombra e a
    margem das decorações desenhadas pelo app. A escala é calculada sobre o
    tamanho da moldura, e o efeito é o de um ponto fixo no canto de cima à
    esquerda da moldura. Na prática o ponto fixo fica no canto do ator e a
    translação compensa a diferença, para não depender do tamanho do ator, que
    pode ainda não estar atualizado.
*   **Animação interrompida.** Se chega um pedido novo no meio de uma animação,
    o ponto de partida da próxima é onde a janela aparece na tela naquele
    instante, calculado da moldura mais a translação e a escala em curso. A
    animação em curso é cancelada.
*   **Só a posição muda.** A escala fica em um e só a translação é animada.
*   **O app não responde.** Nada é animado, porque a moldura não mudou.
*   **O app assume um tamanho diferente do pedido.** A animação vai até a
    moldura que o app assumiu.

A extensão não anima uma janela que o próprio Shell está animando, porque as
duas animações usariam as mesmas propriedades do mesmo ator. Recebem o
retângulo direto, sem animação da extensão:

*   a janela que acabou de desenhar o primeiro quadro (o Shell anima a
    abertura);
*   a janela que acabou de ser restaurada de minimizada;
*   a janela que acabou de ser desmaximizada ou de sair da tela cheia.

Nesses casos as outras janelas do grupo são animadas normalmente.

**Plano B.** Se o método acima não passar na prova, a animação passa a ser só de
posição: a janela desliza até o lugar novo e o tamanho muda de uma vez. Esse
deslize usa a mesma translação, sem escala.

### App que não aceita o tamanho

A extensão pede o tamanho uma vez e aceita o que o app assumir. O app menor que
o lugar fica encostado no canto de cima à esquerda e deixa a sobra à direita e
embaixo. O app maior que o lugar se comporta de outro jeito, observado com a
Calculadora do GNOME, cuja altura mínima passa de um quadrante: o Mutter não a
deixa no canto pedido e a reposiciona para caber na área útil, por cima das
vizinhas. Como ela nunca fica na posição pedida, recebe o mesmo pedido a cada
recálculo, sem efeito. Não há código para esses casos além da regra 2 de "Como
um recálculo é aplicado".

### Monocle

Cada grupo está num de dois modos, BTree ou Monocle, guardado só na memória e
identificado pela mesma chave do grupo. Todo grupo começa em BTree.

*   No Monocle, todas as janelas do grupo recebem o retângulo da área útil
    inteira, em vez dos retângulos do BTree. Nenhuma é maximizada: é o mesmo
    pedido de retângulo do resto do tiling, com a mesma animação.
*   Super+F, com o tiling ligado, alterna o modo do grupo da janela em foco.
*   A janela nova que abre num grupo em Monocle recebe a área inteira e fica na
    frente, porque o GNOME dá o foco à janela nova.
*   Trocar entre as janelas é pelo foco normal do GNOME (Alt+Tab, clique). A
    troca de lugar com Super+Esquerda/Direita continua mudando a ordem, sem
    efeito visível enquanto o grupo está em Monocle.
*   Se a janela em foco está maximizada de verdade (pelo duplo clique no título,
    pelo botão, ou por ter aberto assim), Super+F a desmaximiza e não muda o
    modo. É o único ponto em que o código do tiling chama o desmaximizar, e só
    por ação direta do usuário. Sem isso não haveria atalho para tirar do
    maximizado uma janela que abriu maximizada.
*   Se a janela em foco não está em nenhum grupo (diálogo, janela solta, nenhuma
    janela em foco), Super+F não faz nada.
*   Desligar o tiling com Super+T não muda o modo nem move janelas: um grupo em
    Monocle fica com as janelas sobrepostas, e volta ao Monocle ao religar.
*   A chave usa o número do monitor, que pode mudar quando um monitor é
    conectado ou removido. Nesse caso o modo Monocle pode passar a valer para
    o grupo de outro monitor; Super+F corrige.

### Atalhos

Hoje a extensão intercepta dois atalhos do Mutter, `toggle-tiled-left` e
`toggle-tiled-right`. Com o tiling ligado ela passa a interceptar também o
Super+F (`toggle-maximized`).

| Atalho | Tiling ligado | Tiling desligado |
|---|---|---|
| Super+F | alterna o Monocle do grupo da janela em foco | maximizar nativo |
| Super+Esquerda | troca a janela em foco com a anterior da ordem | metade esquerda nativa do GNOME |
| Super+Direita | troca a janela em foco com a próxima da ordem | metade direita nativa do GNOME |
| Super+T | desliga o tiling | liga o tiling |

*   Ao ligar o tiling, a extensão registra seus tratadores em
    `toggle-tiled-left`, `toggle-tiled-right` e `toggle-maximized`. Ao desligar,
    e em `disable()`, ela os remove, o que devolve os três atalhos ao Mutter.
*   A troca dá a volta: da última posição vai para a primeira.
*   Com o tiling ligado, se a janela em foco não está em nenhum grupo (diálogo,
    janela solta, nenhuma janela em foco) ou está maximizada, Super+Esquerda e
    Super+Direita não fazem nada.
*   Super+T reaproveita `toggle-above`, um atalho do Mutter que alterna "sempre
    no topo" e que o repositório não usa (não tem tecla atribuída). O
    `apply.sh` atribui `<Super>t` a ele e a extensão troca o tratador pelo
    interruptor, enquanto estiver habilitada. Isso dispensa um schema de
    configuração próprio. A combinação Super+T estava livre no GNOME desta
    máquina.

### Arrasto com o mouse

Durante um arrasto ou redimensionamento com o mouse a extensão não mexe na
janela arrastada. Ao soltar, o recálculo roda: se ela continua no mesmo grupo,
volta ao lugar; se foi solta em outro monitor, passa a fazer parte do grupo de
lá, na posição que o número de ordem dela determina.

### Gaps

O gap externo continua vindo das faixas que encolhem a área útil. O cálculo
recebe a área útil do monitor e aplica só o gap entre janelas. Os dois usam a
mesma constante de 12 px.

### Ajustes fora da extensão

Três linhas no `apply.sh`:

*   `auto-maximize` do Mutter desligado. Ligado, ele maximiza janelas grandes
    ao abrir, por cima da divisão.
*   `edge-tiling` do Mutter desligado. Ligado, ele encaixa na metade da tela a
    janela arrastada até a borda e a deixa num estado de meia maximização, que
    a extensão não poderia desfazer sem desmaximizar. Com o tiling, soltar a
    janela já a devolve ao lugar.
*   `toggle-above` com a tecla `<Super>t`.

Os dois primeiros valem também com o tiling desligado: nesse estado o GNOME não
maximiza sozinho janelas grandes nem encaixa por arrasto à borda, ao contrário
de hoje.

### Ligar, desligar e iniciar

*   **Início.** A extensão não move nenhuma janela enquanto o Shell está
    iniciando. Ela lê o campo `Main.layoutManager._startingUp`: se for
    verdadeiro, espera o sinal `startup-complete`; se for falso ou não existir,
    começa na hora. É a única leitura de API interna do código do tiling. As
    janelas que já existem nesse momento contam como já desenhadas.
*   **Tela de bloqueio.** Por padrão o GNOME desabilita as extensões ao bloquear
    a tela e as habilita de novo ao desbloquear. Isso apagaria a ordem das
    janelas e religaria o tiling que o autor tivesse desligado com Super+T. A
    extensão declara que continua ativa na tela de bloqueio (modo
    `unlock-dialog`), então nada é desfeito no bloqueio. Ela não mostra nada lá.
    Com a tela bloqueada nenhum recálculo é agendado: a dock sai durante o
    bloqueio e a área útil muda, e repartir nesse momento moveria todas as
    janelas na ida e na volta. Ao desbloquear, um recálculo é agendado.
*   **Desligar (Super+T ou `disable()`).** Nenhuma janela é movida. A extensão
    cancela o recálculo agendado, cancela as animações que ela mesma iniciou e
    repõe translação zero e escala um nessas janelas, para nenhuma ficar
    desenhada num lugar e recebendo cliques em outro. As animações do próprio
    Shell não são tocadas. Para de escutar eventos de janela.
*   **Religar (Super+T).** As janelas são repartidas de novo, com os números de
    ordem que já tinham.
*   **Janela fechada.** Os sinais daquela janela são desconectados antes de ela
    deixar de existir, e a extensão não a toca depois disso.
*   **Erros.** O recálculo, a animação, a troca de lugar, o interruptor e o
    registro de janela nova rodam dentro de uma proteção. Uma exceção de
    JavaScript é registrada no log com o prefixo `maximize-gaps:` e o recálculo
    daquela vez é abandonado. Os tratadores que só marcam um campo ou agendam o
    recálculo não têm proteção própria.

### O que continua usando API interna

O código novo do tiling usa só API pública, com a exceção do campo de
inicialização acima. A extensão como um todo continua dependendo de três
funções internas do Shell, para as faixas dos gaps: `_updateRegions`,
`_queueUpdateRegions` e `_trackedActors` do gerenciador de layout. As quatro
funções internas que a animação atual das metades usa deixam de ser chamadas,
porque esse código é apagado.

## Risks & Mitigations

*   **Queda do Shell.** No Wayland uma queda do Shell encerra a sessão com tudo
    o que estava aberto. A proteção contra erro só pega exceções de
    JavaScript; uma falha dentro do Mutter, como a que derrubou o Forge, não é
    capturável. Mitigações: o tiling nunca maximiza nem desmaximiza; não pede
    tamanho a janela que ainda não desenhou; não toca em janela fechada; não
    move nada durante a inicialização; não anima janelas que o Shell está
    animando.
*   **Queda repetida a cada login.** O tiling começa sempre ligado e não há
    estado gravado para deixá-lo desligado. Se um defeito derrubar o Shell logo
    após o login, a queda se repete. O GNOME desliga todas as extensões por
    conta própria quando o Shell cai durante a inicialização. Para os demais
    casos, a recuperação é manual, num terminal de texto (Ctrl+Alt+F3):
    `gsettings set org.gnome.shell disable-user-extensions true`. O comando
    `gnome-extensions disable` não serve nessa situação, porque fala com o
    Shell em execução.
*   **Critério de abandono.** Uma queda de sessão atribuída ao tiling leva a
    desabilitar a extensão inteira até a causa ser encontrada. Os gaps ficam
    desligados nesse período.
*   **A animação por posição e escala pode não funcionar.** É o item de maior
    incerteza. Mitigação: é provada antes do resto, e a falha não bloqueia o
    tiling, porque existe o plano B (só posição).
*   **Convivência com a Rounded Window Corners Reborn.** Essa extensão de
    terceiros, já instalada, arredonda os cantos das janelas aplicando um
    efeito ao mesmo ator que a animação escala. Pode haver defeito visual
    durante a transição. Mitigação: a prova roda com ela ligada.
*   **Muitas janelas.** A regra não tem limite, e com mais de 8 janelas num
    monitor elas ficam menores que o tamanho mínimo de vários apps, que então
    invadem as vizinhas. Não há mitigação na primeira versão; o autor distribui
    as janelas pelas 10 áreas de trabalho.
*   **Versões novas do GNOME.** A extensão declara só o GNOME 51. Em cada versão
    nova, ela só passa a declarar suporte depois de a prova no Shell isolado
    ser repetida.
*   **Segurança.** Sem superfície nova: o tiling só chama API local do Shell e
    do Mutter, não usa rede e não grava arquivos.

## Alternatives Considered

### Alternativa A: Não fazer; usar Plasma ou COSMIC quando quiser tiling

*   **Pros**: nenhum código; o comportamento já existe de verdade nas duas
    sessões deste repositório.
*   **Cons**: o autor trabalha no GNOME e continuaria arrumando janelas à mão.
*   **Reason for Rejection**: Rejeitada pelo autor: ele usa muitas janelas no
    GNOME e quer o tiling nesta sessão. O custo aceito é manter um código que
    pode precisar de ajuste a cada versão do GNOME.

### Alternativa B: Quadrantes por atalho dentro da `maximize-gaps`

*   **Pros**: cerca de 30 linhas; não rastreia janelas e não aumenta o risco de
    queda.
*   **Cons**: um atalho por janela; a janela nova não ganha lugar sozinha.
*   **Reason for Rejection**: Rejeitada pelo autor: com muitas janelas, um
    atalho por janela é o trabalho manual que o tiling existe para eliminar.

### Alternativa C: Forge

*   **Pros**: tiling em árvore pronto, com gaps; o repositório declara suporte ao
    GNOME 51.
*   **Cons**: não anima as janelas; está sem mantenedor.
*   **Reason for Rejection**: Rejeitada pelo autor: testada nesta máquina,
    derrubou o Shell 51 com falha de segmentação ao desmaximizar uma janela.

### Alternativa D: Pop Shell, PaperWM, Tiling Assistant e Tiling Shell

*   **Pros**: extensões prontas e mantidas por terceiros.
*   **Cons**: Pop Shell e PaperWM não têm versão publicada para o GNOME 51.
    Tiling Assistant e Tiling Shell têm, mas não anunciam divisão automática em
    árvore; a Tiling Shell não foi testada.
*   **Reason for Rejection**: Rejeitadas pelo autor: nenhuma entrega BTree
    automático no GNOME 51.

### Alternativa E: Extensão nova, separada da `maximize-gaps`

*   **Pros**: dá para desligar o tiling pelo gerenciador de extensões sem perder
    os gaps.
*   **Cons**: as duas disputariam Super+Esquerda/Direita, e cada uma, ao ser
    desligada, apagaria o que a outra registrou; o gap interno dependeria da
    outra estar ligada. O isolamento é parcial, porque as duas rodam no mesmo
    processo do Shell.
*   **Reason for Rejection**: Rejeitada pelo autor: um dono só para atalhos e
    gaps evita coordenar duas extensões. O custo aceito é que desabilitar a
    extensão leva os gaps junto; para desligar só o tiling existe o Super+T.

### Alternativa F: Super+F como maximizar nativo, sem Monocle próprio

*   **Pros**: nenhum código de Monocle; não intercepta o Super+F.
*   **Cons**: só a janela em foco ocupa a área inteira. A janela nova que abre
    enquanto outra está maximizada cai no lugar dela na divisão, por cima da
    maximizada, em vez de abrir empilhada. E o app fechado maximizado grava esse
    estado e reabre maximizado, fora da divisão.
*   **Reason for Rejection**: Foi o que a primeira versão implementou, por
    sugestão da revisão do design. Rejeitada pelo autor depois de um dia de uso
    na sessão real (2026-12-03), pelos dois defeitos acima. O Monocle próprio,
    que era a escolha original do autor, foi adotado.

### Alternativa G: Monocle por maximizar de verdade

*   **Pros**: menos código que redimensionar todas as janelas.
*   **Cons**: a extensão passaria a maximizar e desmaximizar janelas, que é o
    caminho em que o Forge derrubou o Shell.
*   **Reason for Rejection**: Rejeitada por decisão de design: contraria a meta
    de o tiling nunca maximizar nem desmaximizar.

### Alternativa H: Só deslize de posição como método principal

*   **Pros**: usa API pública e já roda hoje; menor risco.
*   **Cons**: o tamanho muda de uma vez; o efeito é mais pobre que o do Plasma.
*   **Reason for Rejection**: Rejeitada pelo autor como método principal: o
    efeito é requisito, e ele prefere arriscar a transição de tamanho. Mantida
    como plano B, para o caso de o método principal não passar na prova.

### Alternativa I: Animar com o método atual das metades

*   **Pros**: é a transição nativa do Shell, com passagem suave entre o conteúdo
    antigo e o novo.
*   **Cons**: depende de quatro funções internas do Shell; só foi validada com
    uma janela por vez; com várias há uma cópia e um temporizador por janela
    sobre o mesmo estado interno, e uma janela pode ficar congelada.
*   **Reason for Rejection**: Rejeitada pelo autor: o método por posição e
    escala não depende de funções internas nem de um temporizador por janela.

### Alternativa J: Estado do tiling que sobrevive ao logout, começar desligado, ou marcador de queda

*   **Pros**: lembrar o estado evita religar. Começar desligado, ou começar
    desligado só depois de uma sessão que não terminou limpa, impede que uma
    queda causada pelo tiling se repita a cada login.
*   **Cons**: lembrar exige estado gravado; começar desligado pede um atalho a
    cada login; o marcador é mais um caminho de código e dá alarme falso depois
    de falta de energia.
*   **Reason for Rejection**: Rejeitadas pelo autor: sempre ligado, sem estado
    gravado. O custo aceito é que uma queda repetida no login exige a
    recuperação manual descrita em "Risks & Mitigations".

### Alternativa K: App que não aceita o tamanho é centralizado, ou sai do grupo

*   **Pros**: centralizar distribui a sobra dos dois lados; sair do grupo evita
    sobreposição.
*   **Cons**: as duas exigem reagir à mudança de tamanho da janela que a
    extensão acabou de mexer. Centralizar pede um segundo movimento e um
    registro de pedidos por janela; sair do grupo refaz a divisão duas vezes.
*   **Reason for Rejection**: Rejeitadas pelo autor depois da revisão do design:
    deixar a janela encostada no canto é o que o Wayland já faz sem código, e a
    sobra num terminal é menor que um caractere.

### Alternativa L: Recalcular a divisão quando uma janela muda de tamanho

*   **Pros**: a divisão se ajustaria ao tamanho real de cada app.
*   **Cons**: terminais arredondam o tamanho em caracteres; cada ajuste geraria
    outra mudança de tamanho e a divisão entraria em laço.
*   **Reason for Rejection**: Rejeitada por decisão de design: a mudança de
    tamanho só dispara a animação da própria janela.

### Alternativa M: Listas de janelas guardadas por grupo

*   **Pros**: cada evento refaz só o grupo afetado.
*   **Cons**: o número do monitor muda quando um monitor é conectado ou
    removido, e a lista de um passaria a valer para outro; o evento de mudança
    de monitor não informa o grupo de origem; minimizar exigiria uma regra para
    devolver a janela à posição de antes.
*   **Reason for Rejection**: Rejeitada por decisão de design depois da revisão:
    era a primeira versão deste plano. Um número de ordem por janela, com
    recálculo completo, resolve os três problemas com menos código.

### Alternativa N: Schema de configuração próprio para o Super+T

*   **Pros**: é a forma documentada de uma extensão registrar um atalho novo.
*   **Cons**: exige o arquivo de schema, compilá-lo no script de instalação,
    ignorar o resultado no Git e uma conferência a mais.
*   **Reason for Rejection**: Rejeitada pelo autor depois da revisão do design:
    reaproveitar um atalho do Mutter que o repositório não usa dá o mesmo
    resultado com uma linha no `apply.sh`.

### Alternativa O: Prova da animação automatizada num Shell sem tela

*   **Pros**: repetível sem ninguém olhando; serve de teste a cada versão do
    GNOME.
*   **Cons**: o defeito a provar é visual e dura um instante; um Shell sem tela
    não o mostra. A automação exigiria uma variável de depuração, um formato de
    log e clientes de teste, sem conseguir observar o que importa.
*   **Reason for Rejection**: Rejeitada pelo autor depois da revisão do design:
    a prova passa a ser num Shell visível e isolado, conferida à mão por um
    critério escrito.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Ordem de execução

1.  **Prova da animação.** Escrever o roteiro do Shell isolado (arquivo 5) e
    um protótipo que só repõe janelas em quadrantes e as anima. O protótipo é
    uma cópia da extensão numa pasta temporária, com outro identificador; o
    `extension.js` do repositório, que está ligado por symlink à sessão em uso,
    não é tocado neste passo.
    *   Casos: quatro janelas já abertas mudando de quadrante; abrir uma quinta;
        minimizar e restaurar uma; interromper uma animação com outra mudança.
    *   Clientes: `kitty` (Wayland, arredonda o tamanho), `nautilus` (Wayland,
        desenha a própria barra) e um app X11 que esteja instalado.
    *   Com a Rounded Window Corners Reborn habilitada no Shell isolado.
    *   Critério para adotar o método principal: em nenhum caso a janela
        aparece menor que o retângulo antigo nem salta para fora do caminho
        entre o lugar antigo e o novo; ao fim de cada animação a janela está
        com escala um e translação zero (conferido clicando nela: o clique
        acerta onde ela é desenhada); o log do Shell não tem erro da extensão.
    *   Se o critério falhar, adota-se o plano B e o trabalho continua. Em
        qualquer dos dois casos o resultado é anotado neste documento.
2.  **Cálculo.** Arquivos 1 e 4. Pronto quando o teste passa.
3.  **Tiling.** Arquivos 2 e 3. Pronto quando, no Shell isolado, os CUJs 1 a 8
    se comportam como descrito e o log não tem erro da extensão.
4.  **Instalação e documentação.** Arquivos 6 a 11. Pronto quando
    `./install.sh verify` passa.
5.  **Sessão real.** Um logout e login, e os CUJs 1 a 8 conferidos à mão pelo
    autor, com a dock e as demais extensões.

### Target Files to Create/Modify

#### 1. `desktop/gnome/extensions/maximize-gaps@dotfiles/btree.js` (Create)

*   **Type / Scope**: módulo JavaScript puro, sem imports do GNOME.
*   **O que muda**: exporta `btreeRects(count, area, gap)`, onde `area` é
    `{x, y, width, height}` em inteiros. Devolve uma lista de `count` objetos no
    mesmo formato, na ordem das janelas, pela regra de "A regra do BTree". Com
    `count` igual a zero devolve lista vazia. Leva no topo o aviso de direitos
    e a licença MIT do Krohnkite, com o endereço e o commit de origem.
*   **Por quê**: é a única parte que dá para testar sem o Shell, e separá-la
    mantém a regra verificável contra a do Plasma.

#### 2. `desktop/gnome/extensions/maximize-gaps@dotfiles/extension.js` (Modify)

*   **Type / Scope**: extensão do GNOME Shell.
*   **O que sai**: o código das metades com gap no meio e a animação que ele usa
    (os retângulos de metade, o redimensionamento com cópia congelada, o
    alternador de metade, o registro de retângulos anteriores, os
    temporizadores de descongelar e as constantes que só eles usam).
*   **O que fica**: as faixas que encolhem a área útil, com a troca do método
    interno do gerenciador de layout, como hoje.
*   **O que entra**:
    *   estado em memória: tiling ligado ou desligado (começa ligado); o número
        de ordem de cada janela; o conjunto de janelas que já desenharam; o
        último retângulo pedido a cada janela; a janela em arrasto, se houver;
        o identificador do recálculo agendado. O estado por janela é indexado
        pelo número de criação da janela, um inteiro, e não pelo objeto dela,
        e é apagado quando a janela é fechada;
    *   a escuta dos eventos de "Quando o recálculo é agendado", mais o sinal de
        janela criada (para ligar os sinais daquela janela e esperar o primeiro
        quadro do ator) e o início de arrasto;
    *   o recálculo único, agendado no ciclo de quadros do compositor
        (`global.compositor.get_laters()`, tipo `BEFORE_REDRAW`), com o
        identificador guardado para cancelamento;
    *   a aplicação dos retângulos e a animação, como descritas no plano
        técnico; `move_resize_frame` é chamado com o primeiro argumento
        verdadeiro, como o código atual faz;
    *   os tratadores de `toggle-tiled-left`, `toggle-tiled-right` (troca de
        lugar), `toggle-maximized` (Monocle) e `toggle-above` (interruptor);
    *   o conjunto de grupos em Monocle, pela chave do grupo;
    *   a espera pelo fim da inicialização do Shell;
    *   proteção contra erro em todo tratador, com registro no log sob o prefixo
        `maximize-gaps:`. O registro de erro que já existe nas faixas ganha o
        mesmo prefixo.
*   **`disable()` passa a**: remover os quatro tratadores de atalho; cancelar o
    recálculo agendado; desconectar todos os sinais; cancelar as animações que
    a extensão iniciou e repor translação zero e escala um nessas janelas; e o
    que já faz hoje com a troca de método e as faixas.
*   **Cabeçalho do arquivo**: reescrito. Hoje diz "Gaps no GNOME sem tiling" e
    lista as funções internas usadas; passa a descrever os gaps e o tiling, e a
    listar só as três funções internas que sobram e o campo de inicialização.
*   **Por quê**: é aqui que o tiling acontece, e é a extensão que já é dona dos
    atalhos e dos gaps.

#### 3. `desktop/gnome/extensions/maximize-gaps@dotfiles/metadata.json` (Modify)

*   **Type / Scope**: metadados da extensão.
*   **O que muda**: `"description"` passa a citar o tiling; entra
    `"session-modes": ["user", "unlock-dialog"]`; `"version"` sobe para 2.
    `"shell-version"` continua `["51"]`.
*   **Por quê**: o modo `unlock-dialog` mantém a extensão ativa na tela de
    bloqueio, como explicado em "Ligar, desligar e iniciar".

#### 4. `desktop/gnome/tests/btree.test.mjs` (Create)

*   **Type / Scope**: teste do cálculo, rodado com `gjs -m`, sem o Shell.
*   **O que muda**: para cada `n` de 1 a 8, compara `btreeRects(n, {x: 12, y:
    44, width: 1896, height: 1024}, 12)` com a linha correspondente da tabela
    de "A regra do BTree", com tolerância de 1 px em cada valor. Confere também,
    para `n` de 1 a 12, que nenhum retângulo se sobrepõe a outro e que nenhum
    sai da área. Confere que `n` igual a zero devolve lista vazia. Em caso de
    diferença, lança uma exceção com o caso que falhou, o que faz o `gjs` sair
    com código de erro.
*   **Por quê**: é a prova de que a regra portada é a escrita neste documento, e
    pega um erro de porte sem precisar de logout. O `gjs` já vem com o GNOME
    Shell.

#### 5. `desktop/gnome/tests/devkit.sh` (Create)

*   **Type / Scope**: roteiro que sobe um GNOME Shell visível e isolado.
*   **O que muda**: cria uma pasta temporária e aponta para ela
    `XDG_RUNTIME_DIR`, `XDG_CONFIG_HOME` e `XDG_DATA_HOME`; liga a extensão (ou
    o protótipo, se receber o caminho dele como argumento) por symlink dentro
    dessa pasta; grava nas configurações isoladas a lista de extensões
    habilitadas; e roda `gnome-shell --devkit` dentro de `dbus-run-session`.
    Ao sair, apaga a pasta. O cabeçalho descreve o critério de conferência à mão
    do passo 1.
*   **Por quê**: cada mudança no `extension.js` exigiria logout e login para
    ser testada na sessão real. A pasta de sessão própria é obrigatória: um
    Shell de teste que use a pasta de sessão real deixa nela o marcador
    `gnome-shell-disable-extensions`, e o GNOME então desliga todas as
    extensões no login seguinte. Isso aconteceu durante o desenvolvimento dos
    gaps.
*   **Limite**: o Shell isolado não reproduz os monitores físicos nem a dock.
    Esses casos ficam para o passo 5.

#### 6. `desktop/gnome/maximize-gaps.sh` (Modify)

*   **Type / Scope**: script de instalação da extensão.
*   **O que muda**: só o cabeçalho, que passa a descrever o tiling, o Super+T e
    onde estão os testes.
*   **Por quê**: o script continua fazendo o mesmo (symlink, habilitar, opções
    da extensão de cantos); a descrição é que ficaria errada.

#### 7. `desktop/gnome/apply.sh` (Modify)

*   **Type / Scope**: script de preferências do GNOME.
*   **O que muda**: no bloco de atalhos de janela, três linhas:
    `gs org.gnome.mutter auto-maximize false`,
    `gs org.gnome.mutter edge-tiling false` e
    `gs "$wm" toggle-above "['<Super>t']"`, cada uma com um comentário de uma
    linha dizendo por quê. O comentário da linha do Super+F não muda.
*   **Por quê**: as duas primeiras evitam que o Mutter mexa nas janelas por cima
    da divisão; a terceira dá a tecla do interruptor.

#### 8. `desktop/gnome/verify.sh` (Modify)

*   **Type / Scope**: conferências chamadas por `./install.sh verify`.
*   **O que muda**: o título da conferência da extensão passa de "Meta+F com
    gaps" para "gaps e tiling". Entram três conferências, no formato das que já
    leem o `gsettings`: `auto-maximize` é `false`; `edge-tiling` é `false`;
    `toggle-above` contém `<Super>t`.
*   **Por quê**: são as três preferências sem as quais o tiling se comporta
    errado numa instalação nova. O teste do cálculo não entra aqui: o
    `verify.sh` confere o estado da instalação, não roda testes.

#### 9. `desktop/gnome/install.sh` (Modify)

*   **Type / Scope**: instalador do GNOME.
*   **O que muda**: o título do passo 4 passa a citar o tiling; a mensagem
    final troca "Tiling ainda não configurado" por uma frase dizendo que o
    tiling liga no próximo login e que Super+T o desliga.
*   **Por quê**: as duas frases ficariam erradas.

#### 10. `desktop/gnome/README.md` (Modify)

*   **Type / Scope**: documentação do GNOME.
*   **O que muda**:
    *   na tabela de scripts: a linha do `maximize-gaps.sh`, e duas linhas novas
        para `tests/btree.test.mjs` e `tests/devkit.sh`;
    *   na seção de diferenças: o item "Tiling", que hoje diz "não configurado",
        passa a descrever o BTree, o Super+T, o Monocle no Super+F, a troca de
        lugar e o que ficou de fora (proporção, master); o item "Gaps" deixa de dizer "não há
        tiling" e de citar as metades com gap no meio; entra a nota de que
        `auto-maximize` e `edge-tiling` ficam desligados;
    *   uma nota curta de recuperação: o comando de "Risks & Mitigations" e a
        regra de repetir a prova antes de declarar suporte a um GNOME novo.
*   **Por quê**: é onde o repositório descreve o que cada script faz e em que o
    GNOME difere do Plasma e do COSMIC.

#### 11. `README.md` (Modify)

*   **Type / Scope**: documentação da raiz.
*   **O que muda**:
    *   na tabela de atalhos, a coluna GNOME da linha do Meta+F volta a dizer
        maximizar nativo com gaps;
    *   duas linhas novas. "Meta+T: liga e desliga o tiling": Plasma "sem
        equivalente configurado"; COSMIC "não usar: Meta+T é o terminal padrão
        de lá"; GNOME "`apply.sh` e extensão local". "Meta+Esquerda/Direita:
        troca a janela de lugar": Plasma e COSMIC "não configurado aqui"; GNOME
        "extensão local, com o tiling ligado; desligado, metade de tela";
    *   a frase que conta as etapas do instalador do GNOME, que hoje diz 4 e
        são 5.
*   **Por quê**: a tabela é a referência dos atalhos nos três desktops. As
    células de Plasma e COSMIC descrevem o que o repositório configura, não o
    que esses desktops poderiam fazer.

### Arquivos que não mudam

*   `.gitignore`: não há mais schema compilado para ignorar.
*   `desktop/gnome/extensions.sh` e `desktop/gnome/panel-text.sh`: o tiling não
    acrescenta extensão de terceiros nem mexe na extensão de texto da barra.
*   `deploy.sh` e o `install.sh` da raiz: quem instala extensões do GNOME é o
    `desktop/gnome/install.sh`.
*   Ficam fora do commit os rascunhos e relatórios de trabalho que estão na raiz
    do repositório: `concepts_brief.md`, `design_draft.md` e os arquivos
    terminados em `_report.md`.
