# GMerry: a extensão de tiling vira repositório próprio, com preferências e indicador

Status: Implemented (2026-12-03), revisada pelos Goldfishes no mesmo dia. Nível SDD: Revisão.

Spec anterior: [tiling-btree-gnome.md](tiling-btree-gnome.md). Ela continua valendo para o comportamento do tiling (regra BTree, grupos, animação, Monocle, troca de lugar). Esta spec **substitui** nela:

- o não-objetivo "servir a outras máquinas ou publicar a extensão";
- a Alternativa N (schema GSettings próprio rejeitado): agora há schema;
- "sempre ligado ao entrar" (Alternativa J): agora há a chave `tile-on-startup`;
- Super+T pelo `toggle-above` do Mutter: agora o atalho é da extensão;
- gap fixo de 12 px e duração fixa de 250 ms: agora são chaves;
- todos os caminhos `desktop/gnome/extensions/maximize-gaps@dotfiles/…`, que passam a ser históricos.

## Problema

A extensão `maximize-gaps@dotfiles` (gaps, tiling BTree, Monocle) mora dentro do dotfiles. O dono quer tratá-la como projeto próprio, com nome, ícone e tela de preferências. Três limites de hoje:

- Não dá para instalar nem versionar a extensão separada do dotfiles.
- Gap e duração da animação são constantes no `extension.js`; mudar exige editar código e fazer login de novo.
- Nada na tela diz se o tiling está ligado, e o atalho de ligar e desligar sequestra o `toggle-above` do Mutter.

## Decisão

Criar o repositório **GMerry** (GNOME + Going Merry) em `~/Áreas/gmerry`, com a extensão `gmerry@jeffersonxc22`. O repositório nasce local. Criar no GitHub e publicar no extensions.gnome.org ficam fora desta spec e dependem de decisão do usuário.

Fora deste trabalho, por ninguém ter pedido: opção para esconder o indicador, gettext, captura de atalho por tecla, atalhos próprios para Monocle e troca.

### 1. Repositório

```
gmerry/
  extension.js  btree.js  prefs.js  metadata.json
  schemas/org.gnome.shell.extensions.gmerry.gschema.xml
  icons/gmerry-symbolic.svg
  tests/btree.test.mjs  tests/devkit.sh
  docs/designs/tiling-btree-gnome.md  docs/designs/gmerry.md
  install.sh  README.md  LICENSE  .gitignore
```

- Licença GPL-2.0-or-later (compatível com o que a loja do GNOME exige). O `btree.js` mantém o cabeçalho MIT do Krohnkite.
- `.gitignore` exclui `schemas/gschemas.compiled`.
- `metadata.json`: uuid `gmerry@jeffersonxc22`, nome `GMerry`, `settings-schema`, `version: 1` (contagem nova, uuid novo), `shell-version` e `session-modes` como hoje, descrição "Tiling BTree automático com gaps, animação e Monocle."
- `install.sh` (idempotente): roda `glib-compile-schemas schemas/`, liga a pasta do repositório em `~/.local/share/gnome-shell/extensions/gmerry@jeffersonxc22` e habilita a extensão. Se `gnome-extensions enable` falhar (extensão ainda não carregada), grava na lista `enabled-extensions`, como o `maximize-gaps.sh` faz hoje.
- No `extension.js`: classe `GMerry`, prefixo de log `gmerry:`, comentário de cabeçalho atualizado.
- Textos da interface e README em português.

### 2. Preferências (schema GSettings)

Schema `org.gnome.shell.extensions.gmerry`, caminho `/org/gnome/shell/extensions/gmerry/`.

| Chave | Tipo | Padrão | Faixa | Efeito |
|---|---|---|---|---|
| `gap` | int | 12 | 0 a 64 | Folga em px nas bordas e entre janelas |
| `animation-duration` | int | 250 | 0 a 1000 | Duração da animação em ms; 0 desliga a animação |
| `tile-on-startup` | bool | true | | Tiling ligado sempre que a extensão é habilitada (login ou recarga) |
| `toggle-tiling` | lista de textos | `['<Super>t']` | | Atalho de ligar e desligar |

- As constantes `GAP` e `MOVE_MS` são trocadas por leituras do schema no momento do uso. Com duração 0, a função que anima (`_moved`) sai sem animar. `ANIMATE_SCALE` continua constante: é a contingência da spec anterior (animar só a posição), não uma opção de uso.
- No `enable()`, antes de qualquer leitura, a extensão confere que o schema compilado tem as quatro chaves (`settings_schema.has_key`) e lança um erro de JavaScript se faltar alguma. Motivo: ler uma chave ausente de um schema compilado velho aborta o processo do Shell, o que no Wayland encerra a sessão; o erro de JavaScript só deixa a extensão em estado de erro.
- Mudança de `gap` vale na hora: em `changed::gap` a extensão pede o recálculo das faixas de borda (`Main.layoutManager._queueUpdateRegions()`) e agenda a repartição (`_schedule()`). Segurar a seta do campo reparte a cada passo; aceito.
- O estado ligado/desligado fica só em memória (`this._on`), como hoje. O interruptor do menu e o atalho não gravam `tile-on-startup`.
- `prefs.js`: `ExtensionPreferences.fillPreferencesWindow` com uma `Adw.PreferencesPage` e dois grupos.
  - "Tiling": `Adw.SpinRow` para `gap` e para `animation-duration` (subtítulo "0 desliga a animação"), `Adw.SwitchRow` para `tile-on-startup`, todos ligados com `settings.bind`.
  - "Atalhos": `Adw.EntryRow` com `show-apply-button: true` para `toggle-tiling`. Grava só no sinal `apply`. Texto vazio grava `[]` (sem atalho). Texto não vazio só é gravado se `Gtk.accelerator_parse` devolver sucesso, tecla diferente de 0 e ao menos um modificador (uma letra sozinha capturaria a tecla na sessão inteira); senão a linha ganha a classe `error` e nada é gravado. A descrição do grupo informa que Super+F e Super+Esquerda/Direita seguem os atalhos de janela das Configurações do GNOME.

### 3. Atalho próprio

- Ligar e desligar passa a `Main.wm.addKeybinding('toggle-tiling', settings, Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, Shell.ActionMode.NORMAL, …)`, removido no `disable()` com `Main.wm.removeKeybinding`. O modo `NORMAL` deixa o atalho inerte na tela de bloqueio e na visão geral.
- Super+F (Monocle) e Super+Esquerda/Direita (troca) continuam interceptando `toggle-maximized` e `toggle-tiled-left/right` só com o tiling ligado, para que desligado as mesmas teclas voltem ao comportamento nativo.

### 4. Indicador na barra

- Um `PanelMenu.Button` com um `St.Icon` (`style_class: 'system-status-icon'`, `gicon` carregado de `icons/gmerry-symbolic.svg` na pasta da extensão). O ícone é desenho próprio de um barco a vela, de uma cor; nenhuma arte de One Piece.
- Tiling desligado: `icon.opacity = 128`; ligado: `255`.
- Com a janela em foco ocupando a área toda (janela maximizada de verdade ou, com o tiling ligado, grupo em Monocle), o ícone passa a `icons/gmerry-monocle-symbolic.svg` (vela inteira); nos demais casos, `icons/gmerry-symbolic.svg` (vela em três painéis).
- Aviso na tela, foco seguindo a janela e deslize entre monitores: ver "Acréscimos depois da revisão" em [gmerry-cinnamon.md](gmerry-cinnamon.md).
- Menu: um `PopupSwitchMenuItem` "Tiling" e o item "Preferências" (`this.openPreferences()`).
- Fonte única do estado: `_setTiling(on)` ajusta o interruptor e a opacidade; o sinal `toggled` do interruptor chama `_setTiling(state)`.
- A extensão continua habilitada na tela de bloqueio (`unlock-dialog`), porque o Shell, ao desabilitá-la, apagaria a ordem das janelas e os grupos em Monocle, que só existem em memória. O Shell não esconde no bloqueio os itens que uma extensão põe na barra; a extensão o faz:
  - uma escuta de `Main.sessionMode` `'updated'`, com o **indicador** como dono (não a extensão: `_setTiling(false)` desconecta tudo o que tem a extensão como dono), vale do `enable()` ao `disable()`;
  - bloqueada: fecha o menu e esconde o indicador; desbloqueada: mostra;
  - `_setTiling` não faz nada enquanto `Main.sessionMode.isLocked`, para a proteção não depender só da aparência.

### Contrato com o dotfiles

- `desktop/gnome/maximize-gaps.sh` vira `desktop/gnome/gmerry.sh`, nesta ordem:
  1. grava as opções da Rounded Window Corners (outra extensão, que mantém os cantos da janela maximizada); são as linhas 39 a 51 do script atual, sem mudança;
  2. se `~/Áreas/gmerry` não existe, tenta `GIT_TERMINAL_PROMPT=0 git clone https://github.com/jeffersonxc22/gmerry` (a variável impede o git de parar pedindo senha quando o repositório não existe);
  3. se a pasta continua ausente, avisa que o GMerry não foi instalado e sai com 0, para não derrubar o resto do instalador; o `verify.sh` acusa a falta;
  4. roda `~/Áreas/gmerry/install.sh`.
- `apply.sh`: `toggle-above` volta a `[]`, o padrão do GNOME; o comentário da linha é atualizado. Os demais ajustes ficam.
- `verify.sh`: sai a conferência de que `toggle-above` contém `<Super>t`. Entram: `gmerry@jeffersonxc22` na lista de habilitadas e `ACTIVE`; `gschemas.compiled` existe na pasta instalada e não é mais velho que o `.gschema.xml`; `toggle-above` não contém `<Super>t`. O rótulo "(maximize-gaps.sh)" vira "(gmerry.sh)".
- `install.sh` do dotfiles (rótulo do passo 4, chamada do script, mensagem final), `extensions.sh` (duas menções ao `maximize-gaps.sh`), `desktop/gnome/README.md` e `README.md` da raiz: trocam nome e uuid, e deixam de afirmar "12 px", "250 ms" e "`apply.sh` e extensão local" como origem do Meta+T (passa a ser "GMerry"); as linhas sobre os testes apontam para o repositório GMerry.
- Saem do dotfiles `desktop/gnome/extensions/maximize-gaps@dotfiles/`, `desktop/gnome/tests/` e as duas specs. **Fica** `desktop/gnome/extensions/panel-black-text@dotfiles/`, que é outra extensão em uso.

## Alternativas cortadas

- **Manter no dotfiles e só renomear.** Não dá projeto próprio nem versionamento separado.
- **Botão nas Configurações Rápidas em vez do indicador.** O estado ficaria dentro de um menu; o usuário pediu ícone visível.
- **Chave `animate` separada.** Duração 0 já desliga a animação.
- **Código permanente no `gmerry.sh` para remover a extensão antiga.** A `maximize-gaps@dotfiles` nunca foi commitada e só existe nesta máquina; a remoção é feita uma vez, à mão, no passo 7.
- **Sair com erro quando o clone falha.** Derrubaria o resto do instalador do GNOME enquanto o repositório remoto não existe.
- **Subtree ou submódulo git no dotfiles.** Um clone feito pelo script é mais simples e não prende versões.

## O que pode quebrar

- **Máquina nova sem o remoto.** Até o repositório existir no GitHub, uma instalação nova do dotfiles fica sem gaps e sem tiling; o instalador avisa e o `verify.sh` falha nesse item. Aceito até o usuário decidir sobre o remoto.
- **Sessão sem tiling entre a migração e o login.** Tirar `maximize-gaps@dotfiles` da lista de habilitadas a desliga na hora, e o Shell não carrega a GMerry na sessão em curso (Wayland). Do passo 7 até o próximo login não há gaps, tiling nem Super+T. O passo 7 é o último e termina pedindo o login.
- **Duas extensões ao mesmo tempo.** Se as duas carregassem juntas, as faixas de borda dobrariam e os dois tilings disputariam as janelas. O passo 7 remove a antiga antes de habilitar a nova.
- **Schema compilado velho.** Depois de um `git pull` que acrescente chave, sem rodar o `install.sh`. Coberto pela conferência de chaves no `enable()` e pela conferência de data no `verify.sh`.
- **Indicador acessível na tela de bloqueio.** Coberto pelas três medidas da seção 4; conferido no passo 6, inclusive no caso "desligar o tiling e depois bloquear".
- **Conflito de Super+T.** Se outro atalho usa a tecla, `addKeybinding` não avisa. O `verify.sh` confere só o `toggle-above`, que é o conflito que este trabalho cria; outros conflitos não são procurados.
- **Correções de 2026-12-03 (uso com vários monitores).** Com `workspaces-only-on-primary`, o Mutter põe a janela de um monitor não primário em todas as áreas, e o tiling a tratava como fixada pelo usuário: ela agora entra no tiling, num grupo `all:<monitor>` que não muda com a área ativa. Janela nova que abre já maximizada é desmaximizada no primeiro quadro, para entrar na divisão; a maximizada depois pelo usuário continua maximizada.
- **Correções de 2026-12-04 (retomada e desbloqueio).** Desbloqueio, `monitors-changed` e `workareas-changed` repartem uma vez só, 500 ms depois do último evento, e nada reparte no meio da rajada: antes, repartir sem a dock pedia janelas altas demais e o Mutter as empurrava de monitor. Ordem, Monocle e ligado/desligado atravessam o disable/enable que o Shell faz no primeiro bloqueio. Uma janela que troca de monitor mais de 6 vezes em 2 s deixa de disparar repartição. Fica em aberto: a espera é fixa; uma dock que volte depois de 500 ms causa dois ajustes.

## Implementation Plan

Entre os passos 1 e 7 os arquivos do dotfiles não são tocados: a extensão antiga segue rodando na sessão.

1. Criar `~/Áreas/gmerry` com `git init`. **Copiar** do dotfiles `extension.js`, `btree.js`, `metadata.json`, `tests/btree.test.mjs`, `tests/devkit.sh` e as duas specs. Ajustar `metadata.json`; no teste, o import vira `'../btree.js'` e o comentário de uso muda; criar `LICENSE`, `.gitignore`, `README.md` (o que é, instalar, atalhos, preferências, testes, dependência opcional da Rounded Window Corners, recuperação).
2. Schema e `tests/devkit.sh`: caminho padrão `$here/..`, link e `enabled-extensions` com o uuid novo, `glib-compile-schemas "$ext/schemas"` antes de subir o Shell, `toggle-above=[]` no keyfile, comentários atualizados, e imprimir a pasta de configuração temporária junto do endereço D-Bus. Critério: `gjs -m tests/btree.test.mjs` passa e o Shell isolado mostra a extensão `ACTIVE` sem linha `gmerry:` no log.
3. `extension.js`: classe, prefixo de log, conferência das chaves, leituras do schema, atalho próprio, reação a `changed::gap`. Critério no Shell isolado: Super+T liga e desliga; `gsettings set … gap 40` (com as variáveis do Shell isolado) aumenta a folga entre duas janelas e até as bordas sem novo login; `animation-duration 0` tira a animação.
4. Ícone e indicador (seção 4). Critério: o interruptor e Super+T refletem um ao outro; a opacidade muda.
5. `prefs.js`. Critério: "Preferências" no menu do indicador abre a janela; mudar o gap nela muda as janelas; `<Super` na linha do atalho marca erro e `gsettings get … toggle-tiling` continua igual; `<Super><Shift>t` é gravado; `t` sozinho é recusado.
6. `install.sh` do GMerry. Verificação dos passos 2 a 5 por quem não escreveu o código, mais revisão do diff. O bloqueio de tela não é reproduzível no Shell isolado: conferir pela leitura do código que a escuta tem o indicador como dono, e à mão na sessão real depois do passo 7 (bloquear; desligar o tiling e bloquear de novo; em nenhum caso o indicador aparece).
7. Dotfiles e migração, tudo de uma vez: criar `gmerry.sh` e apagar `maximize-gaps.sh`; ajustar `apply.sh`, `verify.sh`, `install.sh`, `extensions.sh` e os dois README; apagar `desktop/gnome/extensions/maximize-gaps@dotfiles/`, `desktop/gnome/tests/` e as duas specs do dotfiles. Depois, à mão: tirar `maximize-gaps@dotfiles` de `enabled-extensions`, apagar o symlink antigo, rodar `gmerry.sh` e gravar `toggle-above` como `[]`. Critério: `rg -n 'maximize-gaps|tiling-btree-gnome' ~/Áreas/dotfiles` não devolve nada fora dos rascunhos da raiz; depois do login, a parte GNOME de `common/verify.sh` passa.
8. Nenhum commit, push ou criação de repositório remoto sem pedido do usuário.
