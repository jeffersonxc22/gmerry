# GMerry no Cinnamon: porte da extensão para o Cinnamon 6.8

Status: Revisada (2026-12-06, `egm-review` completo). A seção "Acréscimos depois da revisão" entrou depois e não passou pelo `egm-review`.

Specs anteriores: [tiling-btree-gnome.md](tiling-btree-gnome.md) (comportamento do tiling) e [gmerry.md](gmerry.md) (repositório, preferências, indicador). As duas continuam valendo para o GNOME. Esta spec acrescenta o Cinnamon; só a seção "Acréscimos depois da revisão" muda também o GNOME. "Plano" é sempre o Implementation Plan do fim deste documento.

Termos:

- **Muffin**: gerenciador de janelas do Cinnamon, derivado do Mutter do GNOME.
- **Strut**: faixa que uma barra reserva na borda do monitor. A **área útil** é o monitor menos os struts.
- **Grupo**: as janelas de uma mesma área de trabalho e de um mesmo monitor. **Repartir** é recalcular e aplicar os retângulos das janelas de um grupo.
- **Monocle**: modo em que todas as janelas do grupo ocupam a área útil inteira.
- **`guard`**: função do `extension.js` que roda um tratador, captura a exceção e a registra no log com o prefixo `gmerry:`.

## Problema

O usuário usa GNOME e Cinnamon na mesma máquina (CachyOS, Cinnamon 6.8.4, Muffin 6.8.6, sessão Wayland). No Cinnamon não há gaps nem tiling: Meta+F maximiza sem folga, Meta+T não faz nada e Meta+setas são as metades de tela nativas. O GMerry não carrega lá por dois motivos:

- O Cinnamon só carrega extensão em módulo legado (`imports.*`, funções `init`/`enable`/`disable`); o GMerry é módulo ES com a classe `Extension` do GNOME Shell.
- A barra, o registro de atalhos e a tela de preferências do GNOME Shell (`PanelMenu`, `Main.wm.addKeybinding`, `prefs.js` com Adw) não existem no Cinnamon.

## Decisão

Acrescentar ao repositório GMerry a pasta `cinnamon/`, com uma segunda extensão de mesmo uuid (`gmerry@jeffersonxc22`) e o mesmo comportamento de gaps, tiling BTree, animação, Monocle e troca de lugar. A extensão do GNOME (arquivos da raiz) não é alterada.

Fora deste trabalho: publicação no cinnamon-spices, outra versão do Cinnamon, sessão X11 (provavelmente funciona; não é conferida). A tela de preferências está em "Alternativas cortadas".

### 1. Arquivos

```
gmerry/
  cinnamon/
    extension.js    módulo legado; cópia adaptada de ../extension.js e de ../btree.js
    metadata.json   uuid, nome, descrição, "cinnamon-version": ["6.8"]
    install.sh      liga a pasta e habilita a extensão
    icons           symlink versionado para ../icons
  README.md         ganha a seção Cinnamon
```

- `cinnamon/extension.js` é um arquivo só. `init(meta)` cria um objeto `GMerry`; `enable()` e `disable()` delegam a ele. Esse objeto guarda o estado e é o dono passado a todo `connectObject`. O `enable()` é síncrono.
- As funções `btreeRects` e `split` do `btree.js` vão copiadas dentro dele, sem `export`, com o cabeçalho de licença.
- O cabeçalho registra o hash do commit do GMerry de onde saíram as cópias (`git rev-parse HEAD` no passo 1 do plano), para que `git log <hash>.. -- extension.js btree.js` liste o que falta portar.
- Antes de montar qualquer coisa, o `enable()` confere três membros privados de `Main.layoutManager._chrome`: `updateRegions` e `_queueUpdateRegions` são funções e `_trackedActors` é lista. Se algum falhar (o `cinnamon-version` é só um mínimo, e uma versão futura pode mudá-los), registra no log e não monta nada.
- `cinnamon/install.sh` (idempotente): liga `cinnamon/` em `~/.local/share/cinnamon/extensions/gmerry@jeffersonxc22` e acrescenta o uuid a `org.cinnamon enabled-extensions`, preservando os demais. Essa chave vale na hora: o Cinnamon carrega a extensão sem novo login.

### 2. O que muda em relação ao `extension.js` do GNOME

**Gaps.** Como no GNOME, cada monitor recebe quatro faixas invisíveis da espessura do gap (12 px), uma colada a cada borda da área que sobra depois dos painéis. Elas são registradas com `addChrome(faixa, {affectsStruts: true, affectsInputRegion: false})`, então o Muffin as conta como struts e a área útil encolhe 12 px de cada lado. O Cinnamon calcula os struts em `Main.layoutManager._chrome.updateRegions`. A extensão troca esse método por um envoltório que reposiciona as faixas (dentro de `guard`) e depois chama o original.

- O envoltório só reposiciona as faixas se uma marca "ativo" estiver ligada; o original é chamado sempre.
- O `disable()` desliga a marca, devolve o método com `delete _chrome.updateRegions` e só então destrói as faixas. A ordem importa: um `updateRegions` já agendado pelo Cinnamon ainda aponta para o envoltório e, sem a marca, recriaria as faixas depois do `disable()`.
- A função `strutSide` (de que lado a faixa reserva espaço) é copiada. O Cinnamon difere do GNOME num caso, aceito: sobre o teclado virtual a folga não é somada.

**Demais trocas.**

| Peça | GNOME | Cinnamon |
|---|---|---|
| Painéis e recálculo | `Main.layoutManager._trackedActors` e `._queueUpdateRegions` | os mesmos membros em `Main.layoutManager._chrome` |
| Log | `console.error` em `guard` | `global.logError('gmerry: …')`; é o que o Melange mostra |
| Meta+T | `Main.wm.addKeybinding` com chave GSettings | `Main.keybindingManager.addHotKey('gmerry-toggle', '<Super>t', …)`; se devolver `false` (atalho ocupado), registra no log. `removeHotKey('gmerry-toggle')` é a primeira linha do `disable()` |
| Meta+Esquerda/Direita | `toggle-tiled-left/right` | `push-tile-left/right` |
| Desmaximizar | `win.unmaximize()` | `win.unmaximize(Meta.MaximizeFlags.BOTH)` |
| Agendar antes do redesenho | `global.compositor.get_laters()` | `Meta.later_add` / `Meta.later_remove` |
| Início da sessão e bloqueio | `_startingUp`, `startup-complete`, toda leitura e escuta de `Main.sessionMode`, e o estado guardado entre `disable()` e `enable()` | tudo isso sai. No lugar da guarda de bloqueio, a função que agenda a repartição (`_schedule()`) confere `Main.runState`: enquanto não for `Main.RunState.RUNNING`, arma a espera de 500 ms (`SETTLE_DELAY`) em vez de repartir. Depois de 20 esperas seguidas (10 s), reparte de qualquer modo |
| Preferências | GSettings (`getSettings`, `changed::gap`, `get_int`) e `prefs.js` | quatro constantes: gap 12 px, animação 250 ms, tiling ligado no `enable()`, atalho `<Super>t`. Ligado/desligado fica só em memória |
| Indicador | `PanelMenu.Button` com menu (interruptor e Preferências) | um botão com o ícone, posto pela extensão na área direita de cada painel (abaixo); `_syncIcon` e a escuta de `notify::focus-window` são copiados; o menu sai |

- **Atalhos nativos.** `push-tile-left`, `push-tile-right` e `toggle-maximized` (este com o mesmo nome nos dois desktops) são interceptados só com o tiling ligado, por `Meta.keybindings_set_custom_handler`, e devolvidos com `null` ao desligar, como no GNOME.
- **Ícone no painel** (pedido pelo usuário em 2026-12-06). O `enable()` acrescenta à área direita (`_rightBox`) de cada painel de `Main.panelManager.panels` um botão com o ícone do GMerry, e o `disable()` o destrói. O ícone é o mesmo do GNOME: `gmerry-symbolic.svg`, ou `gmerry-monocle-symbolic.svg` quando a janela em foco ocupa a área toda; opacidade inteira com o tiling ligado e metade com ele desligado. Clicar no botão liga ou desliga o tiling, como Meta+T. Os dois SVG chegam à pasta instalada por `cinnamon/icons`, symlink versionado para `../icons`. Limite aceito: painel criado depois do `enable()` (monitor novo, painel acrescentado) fica sem o ícone até recarregar a extensão.
- **Aviso de estado** (decidido pelo usuário em 2026-12-06). A cada troca de estado, por Meta+T ou pelo clique, a extensão mostra um aviso passageiro em todos os monitores, "Tiling ligado" ou "Tiling desligado", com `Main.osdWindowManager.show(-1, <ícone>, <texto>)`. O ícone é o do GMerry (`gmerry-symbolic.svg`) e é obrigatório: sem ele o Cinnamon não mostra o aviso.
- **Copiado sem mudança:** grupos, ordem das janelas, espera pelo primeiro quadro desenhado de cada janela, animação, trava contra repartições em sequência e a estrutura de `guard`. O log temporário `gmerry-diag` não é copiado.
- **Conferido em 2026-12-06** nos typelibs do Muffin 6.8.6 e em `/usr/share/cinnamon/js`: `connectObject`, `actor.ease`, os sinais e métodos de janela que o `extension.js` usa e todas as APIs citadas nesta seção existem no Cinnamon com a assinatura descrita.

### Acréscimos depois da revisão

Pedidos pelo usuário em 2026-12-06, com a extensão já rodando. Valem para o Cinnamon e, salvo nota, foram levados ao `extension.js` do GNOME no mesmo dia.

- **Ícone primeiro da área direita** (só Cinnamon). O botão entra com `_rightBox.insert_child_at_index(button, 0)`.
- **Vela inteira também com o tiling desligado.** O ícone mostra a vela inteira sempre que a janela em foco está maximizada; o Monocle do grupo só conta com o tiling ligado. Para isso as escutas de `notify::focus-window` (em `global.display`) e de `size-changed` (em `global.window_manager`) valem do `enable()` ao `disable()`, fora de `_setTiling`. No GNOME o dono delas é o indicador.
- **Aviso no Meta+F.** Com o tiling ligado, quando a janela em foco passa a ocupar a área toda ou deixa de ocupar, sai o aviso "Monocle" ou "Tiling", com o ícone do estado. Com o tiling desligado não há aviso: o Cinnamon já anima a maximização. No GNOME os avisos usam `Main.osdWindowManager.showAll(<ícone>, <texto>)`.
- **Foco segue a janela para outra área de trabalho** (`_follow`). No `workspace-changed` de uma janela, se ela tem o foco, ou o perdeu há menos de 500 ms, e a área dela não é a ativa, a extensão ativa a janela, o que troca de área. Antes marca a janela como "em movimento" (`Main.wm._movingWindow` no Cinnamon, `Main.wm._workspaceAnimation.movingWindow` no GNOME, ambos privados) para ela ficar parada enquanto as áreas deslizam. Não age com a Expo ou a visão geral abertas. Só vale com o tiling ligado, porque a escuta é da janela acompanhada.
- **Deslize entre monitores** (`_last` e `_jumped`). O Muffin e o Mutter teleportam a janela mandada a outro monitor, e a animação partia do monitor de destino. `_place` guarda em `_last` o último retângulo posto de cada janela; `window-entered-monitor` copia esse retângulo para `_jumped`, e a animação seguinte parte dele. Os dois mapas são limpos ao desligar o tiling e ao fechar a janela.
- **Foco segue o mouse** (dotfiles, só Cinnamon). `apply.sh` grava `org.cinnamon.desktop.wm.preferences focus-mode sloppy`.
- **Cantos na janela maximizada** (dotfiles, só Cinnamon). `apply.sh` grava `disable-maximized = false` na RoundedCorners, para a borda pintada continuar com os gaps.
- **`chrome.updateRegions()` direto no `enable()`** (só Cinnamon). `_queueUpdateRegions` prende o método no momento em que agenda; um pedido já agendado antes do envoltório recalculava sem as faixas e os gaps sumiam depois de recarregar.
- **Cortado:** aviso "Maximizada"/"Restaurada" com o tiling desligado; animação da janela teleportada exatamente para a vaga (não acontece com monitores de áreas úteis diferentes).
- **Pode quebrar:** `_follow` também age quando outro programa manda a janela em foco a outra área; os dois membros privados podem mudar de nome numa versão nova (o erro cai no `guard` e o foco só deixa de seguir).

### Contrato com o dotfiles

O dotfiles é o repositório do usuário em `~/Áreas/dotfiles`, que instala e confere cada desktop.

- Novo `desktop/cinnamon/gmerry.sh`, com a parte de clone e instalação do `desktop/gnome/gmerry.sh` (o bloco dconf da Rounded Window Corners não é copiado): clona `~/Áreas/gmerry` se faltar; se `cinnamon/install.sh` não existir ou não for executável, avisa e sai com 0; senão o roda. O clone fica duplicado nos dois scripts: são cinco linhas, e extraí-lo mexeria no script do GNOME.
- `desktop/cinnamon/install.sh` chama o `gmerry.sh` logo depois da linha que chama o `spices.sh`, e o título dessa etapa passa a citar o GMerry.
- `desktop/cinnamon/verify.sh` ganha duas checagens. "GMerry instalado e habilitado": o link existe e o uuid está em `enabled-extensions`. "Meta+T livre": o elemento exato `'<Super>t'` (sem diferenciar maiúsculas) não aparece em `org.cinnamon.desktop.keybindings` (recursivo) nem nos atalhos personalizados listados em `custom-list`. Atalhos de outros applets não são conferidos.
- `desktop/cinnamon/README.md` (tabela de arquivos e o item "Sem tiling") e as linhas Meta+F, Meta+T e Meta+setas do `README.md` da raiz do dotfiles passam a descrever o GMerry no Cinnamon.

## Alternativas cortadas

- **Preferências no Cinnamon** (`settings-schema.json` e `ExtensionSettings`). Ninguém pediu; os quatro valores viram constantes. Entram se o usuário quiser mudar o gap sem editar o arquivo.
- **Carregar o `btree.js` compartilhado com `import()` dinâmico.** Funciona no `cjs` isolado, mas exige symlink, `enable()` assíncrono com proteção contra corrida e um arquivo que só é relido em nova sessão, tudo para não copiar 28 linhas.
- **Núcleo de tiling comum às duas extensões** (um módulo ES que recebe um adaptador por desktop). Evitaria cerca de 300 linhas duplicadas, mas cria um contrato entre dois consumidores e reescreve a extensão do GNOME, que está em uso. Gatilho para fazê-lo: a segunda correção que precisar ser aplicada nas duas cópias.
- **Repositório ou uuid separado para o Cinnamon.** Duplicaria testes, licença e specs. As pastas de instalação dos dois desktops são diferentes, então o mesmo uuid não colide.
- **Applet de painel como indicador.** É outro componente (pasta, uuid e instalação próprios) e precisaria de um canal entre applet e extensão. A extensão põe o próprio botão no painel, sem applet.
- **Extensão pronta do cinnamon-spices (gTile e similares).** São grades manuais, sem repartição automática BTree, gaps na área útil nem as mesmas teclas.
- **Desenvolver primeiro numa sessão X11.** Lá um erro custa só reiniciar o Cinnamon, mas seria uma segunda sessão a manter, e o Wayland teria de ser conferido de qualquer modo.

## O que pode quebrar

Cada item diz o sintoma, o passo do plano que o confere e a saída prevista.

- **Erro dentro do `updateRegions` trocado** derruba o painel, numa sessão Wayland que o Cinnamon ainda chama de experimental. Por isso a parte do GMerry roda dentro de `guard` e o original é sempre chamado. Recuperação, num terminal de texto: apagar o link `~/.local/share/cinnamon/extensions/gmerry@jeffersonxc22` e entrar de novo na sessão.
- **`null` não devolver o atalho nativo:** com o tiling desligado, Meta+setas ou Meta+F não fazem nada (passo 5). Não foi testado; nenhum JavaScript do Cinnamon registra tratador para esses atalhos. Saída: quem implementa para e devolve a decisão ao usuário.
- **Tiles nativos não interceptados** (Meta+Cima/Baixo, quartos de tela, encaixe ao arrastar até a borda): a janela pisca ou muda de tamanho repetidamente, disputada pelo GMerry e pelo Muffin (passo 5). Saída para as teclas: `push-tile-up/down` passam a ser interceptados com o tiling ligado e não fazem nada. O encaixe por arrasto fica como limitação conhecida, descrita no README.
- **Bloqueio de tela:** no GNOME, repartir com a área útil do bloqueio empurrava janelas para outro monitor ([gmerry.md](gmerry.md), "Correções de 2026-12-04"). Não se sabe se o bloqueio do Cinnamon muda a área útil (passo 5). Saída: `_schedule()` ignora eventos enquanto `Main.screensaverController.locked` for verdadeiro.
- **Início da sessão:** janela mal posicionada logo após o login, se o Cinnamon levar mais de 10 s para chegar a `RUNNING` (passo 5). Corrige-se sozinha na repartição seguinte.
- **RoundedCorners@klangman** (extensão que o dotfiles instala e que arredonda os cantos das janelas): os cantos se soltam da janela durante a animação por escala (passo 5). Saída: a constante `ANIMATE_SCALE` vai para `false` e a animação fica só de posição.
- **Divergência entre as cópias:** uma correção feita só no GNOME não chega ao Cinnamon. O hash no cabeçalho lista o que falta; o README do GMerry avisa.

## Implementation Plan

Quem implementa precisa rodar dentro da sessão Cinnamon do usuário (`XDG_CURRENT_DESKTOP` contém `Cinnamon`); fora dela, para e avisa. Não há Shell isolado como o `tests/devkit.sh` do GNOME. Nada no dotfiles é tocado antes do passo 6. Dois comandos servem a todos os passos:

```bash
gdbus call --session --dest org.Cinnamon --object-path /org/Cinnamon --method org.Cinnamon.ReloadXlet gmerry@jeffersonxc22 EXTENSION
```

```bash
gdbus call --session --dest org.Cinnamon --object-path /org/Cinnamon --method org.Cinnamon.Eval "<expressão JavaScript>"
```

O primeiro recarrega o código depois de editar; o segundo avalia uma expressão dentro do Cinnamon e devolve o resultado.

1. Base. Quem implementa confere `git status -- extension.js btree.js` no repositório GMerry: se houver alteração não commitada, interrompe e pede o commit ao usuário. O hash do cabeçalho é `git rev-parse HEAD` depois dessa conferência. Depois cria `cinnamon/metadata.json`, `cinnamon/install.sh` e um `cinnamon/extension.js` só com `btreeRects`, `split` e um `enable()` que registra com `global.log` o valor de `JSON.stringify(btreeRects(3, {x: 0, y: 0, width: 1000, height: 600}, 12))`. Também descobre onde o `global.log` desta sessão é gravado (journal do usuário ou `~/.xsession-errors`) e anota o comando no relatório; é "o log" dos passos seguintes. Critério: depois do `cinnamon/install.sh`, o uuid está em `enabled-extensions` e o log mostra, sem erro, `[{"x":0,"y":0,"width":494,"height":600},{"x":506,"y":0,"width":494,"height":294},{"x":506,"y":306,"width":494,"height":294}]`.
2. Gaps: as faixas, a troca do `updateRegions` e a conferência dos três membros de `_chrome` (seção 1). Critério, medido com `Eval` sobre `get_work_area_for_monitor(i)` da área de trabalho ativa: com a extensão habilitada, a área útil de cada monitor é 12 px menor de cada lado do que com ela desabilitada; depois de desabilitar, a área útil volta ao valor original e continua nele 5 s depois; nenhum erro no log.
3. Tiling: cópia adaptada conforme a seção 2, atalho Meta+T com o aviso e interceptação dos três atalhos nativos. Critério: recarregar a extensão três vezes seguidas não deixa erro no log; com três janelas abertas num monitor, os retângulos lidos com `Eval` (`get_frame_rect()` de cada janela) são um à esquerda e dois empilhados à direita, separados por 12 px.
4. Revisão por um agente que não escreveu o código: lê o diff de `cinnamon/` contra esta spec. Critério: nenhum achado bloqueante.
5. Conferências à mão, pelo usuário:
   - janela maximizada fica com folga em todos os lados; desabilitar a extensão tira a folga e o painel continua respondendo;
   - Meta+T desliga e liga o tiling e mostra o aviso;
   - com o tiling ligado, Meta+Esquerda/Direita trocam a janela em foco com a vizinha daquele lado e Meta+F alterna o Monocle; desligado, os três atalhos interceptados voltam ao comportamento nativo;
   - com o tiling ligado, Meta+Cima, Meta+Baixo e arrastar uma janela até a borda não fazem a janela piscar;
   - com dois monitores, levar uma janela de um ao outro reparte os dois grupos, e bloquear e desbloquear a tela não muda nenhuma janela de monitor;
   - sair e entrar na sessão: o tiling liga sozinho e as janelas ficam nos lugares certos;
   - durante a animação, os cantos da RoundedCorners acompanham a janela.

   Qualquer mudança de código que saia dessas conferências refaz o passo 4 sobre o diff novo.
6. Documentação e dotfiles. No GMerry: seção Cinnamon no `README.md` (instalar, atalhos, recuperação, limitações, aviso das duas cópias). No dotfiles: novo `desktop/cinnamon/gmerry.sh`; mudanças em `desktop/cinnamon/install.sh`, `desktop/cinnamon/verify.sh`, `desktop/cinnamon/README.md` e no `README.md` da raiz. Critério: `common/verify.sh`, que carrega o `desktop/cinnamon/verify.sh`, aprova as linhas "GMerry instalado e habilitado" e "Meta+T livre".
7. Nenhum commit, push ou publicação sem pedido do usuário.
