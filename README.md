<p align="center"><img src="docs/logo.svg" width="112" alt="GMerry"></p>

# GMerry

Tiling automático para o GNOME Shell. As janelas de cada área de trabalho e
monitor se repartem sozinhas em BTree, pela mesma regra do
[Krohnkite](https://github.com/anametologin/krohnkite) do Plasma, com gaps,
animação e Monocle.

O nome junta GNOME e Going Merry: o barco que leva cada um ao seu lugar.

- **Automático:** abrir, fechar, minimizar ou mover uma janela reparte o grupo
  de novo: duas janelas dividem a tela ao meio, quatro ficam em quadrantes.
- **Com efeito:** as janelas deslizam e mudam de tamanho até o lugar novo.
- **Gaps:** folga nas bordas da tela e entre as janelas, que vale também para o
  maximizar nativo (duplo clique no título, botão da janela).
- **Monocle:** todas as janelas do grupo na área inteira, empilhadas.
- **Por monitor e área de trabalho:** cada combinação é um grupo independente.
- Diálogos e janelas que não redimensionam ficam soltos.

Feito e testado no GNOME Shell 51, em Wayland.

## Ícone na barra

<p align="center"><img src="docs/estados.svg" width="440" alt="Os três estados do ícone"></p>

A vela mostra o estado: em três painéis, o tiling está repartindo; inteira, a
janela em foco está em Monocle ou maximizada; apagado, o tiling está desligado.
O menu do ícone tem o interruptor "Tiling" e as "Preferências".

Ligar, desligar e alternar o Monocle mostram um aviso passageiro na tela.
Com o tiling ligado, a janela em foco mandada a outra área de trabalho leva
você junto, e a mandada a outro monitor desliza até a vaga nova.

## Instalar

```sh
git clone https://github.com/jeffersonxc22/gmerry
cd gmerry
./install.sh
```

O `install.sh` compila o schema, liga esta pasta em
`~/.local/share/gnome-shell/extensions/gmerry@jeffersonxc22` e habilita a
extensão. No Wayland, uma extensão recém-instalada só carrega no próximo login.

Depois de um `git pull`, rode o `install.sh` de novo: um schema compilado velho
deixa a extensão em erro até ser recompilado.

Dois ajustes do GNOME combinam com o tiling e não são feitos pelo instalador:

```sh
gsettings set org.gnome.mutter auto-maximize false
gsettings set org.gnome.mutter edge-tiling false
```

## Atalhos

| Atalho | Tiling ligado | Tiling desligado |
|---|---|---|
| **Super+T** | desliga o tiling | liga o tiling |
| **Super+F** | alterna o Monocle do grupo; numa janela maximizada de verdade, desmaximiza | maximizar nativo, com gap |
| **Super+Esquerda/Direita** | troca a janela em foco com a anterior ou a próxima | metades nativas do GNOME |
| **Arrastar a janela** (Super+arrastar ou pela barra de título) | solta sobre a vaga de outra, as duas trocam de lugar; fora de uma vaga, volta para a dela | move, nativo |

Super+T é da extensão e pode ser trocado nas preferências. Super+F e
Super+Esquerda/Direita são os atalhos de janela das Configurações do GNOME
("maximizar" e "ver divisão à esquerda/direita"); a extensão só muda o que eles
fazem enquanto o tiling está ligado. Se o Super+T não responder, confira se
outro atalho usa a tecla.

O estado ligado ou desligado vale até o fim da sessão.

## Preferências

Pelo item "Preferências" do menu do ícone, ou
`gnome-extensions prefs gmerry@jeffersonxc22`:

| Opção | Padrão | |
|---|---|---|
| Gap | 12 px | folga nas bordas e entre as janelas (0 a 64); vale na hora |
| Duração da animação | 250 ms | 0 desliga a animação |
| Tiling ligado ao habilitar | sim | estado no login ou ao recarregar a extensão |
| Ligar e desligar o tiling | `<Super>t` | formato do GTK, com ao menos um modificador; vazio tira o atalho |

## Rounded Window Corners (opcional)

Maximizada de verdade, a janela perde cantos arredondados e sombra. A extensão
Rounded Window Corners Reborn recorta os cantos por cima; para valer também na
janela maximizada, ligue nela "manter cantos na maximizada" e desligue "pular
apps libadwaita".

## Limites

- Não há como mudar a proporção das divisões nem escolher uma janela master.
- A ordem das janelas e os grupos em Monocle ficam só em memória: recomeçam a
  cada login.
- A extensão sobrescreve um método interno do Shell (`_updateRegions`) para
  reservar os gaps. Por isso declara suporte a uma versão do GNOME por vez.
- Um app cujo tamanho mínimo é maior que a vaga dele não encolhe e fica
  sobreposto às vizinhas.

## Testes

```sh
gjs -m tests/btree.test.mjs   # o cálculo do BTree
./tests/devkit.sh             # Shell isolado, numa janela, para conferir à mão
```

O `devkit.sh` não toca na sessão em uso: pasta de sessão, configurações,
extensões e barramento D-Bus são próprios e apagados ao sair. As specs estão em
`docs/designs/`.

## Recuperação

Se o Shell cair a cada login por causa da extensão, num terminal de texto
(Ctrl+Alt+F3) rode:

```sh
gsettings set org.gnome.shell disable-user-extensions true
```

A extensão só declara suporte a um GNOME novo depois de a conferência no Shell
isolado ser repetida nele.

## Cinnamon

A pasta `cinnamon/` tem uma versão do GMerry para o Cinnamon, com o mesmo
uuid e o mesmo tiling, gaps, animação e Monocle.

```sh
cinnamon/install.sh
```

O `install.sh` liga a pasta em
`~/.local/share/cinnamon/extensions/gmerry@jeffersonxc22` e habilita a
extensão. O Cinnamon a carrega na hora, sem novo login.

- **Meta+T** liga e desliga o tiling e mostra um aviso na tela.
- Com o tiling ligado, **Meta+Esquerda/Direita** trocam a janela de lugar e
  **Meta+F** alterna o Monocle. Desligado, os três voltam ao nativo.
- O **ícone no painel** mostra o estado, como no GNOME: apagado com o tiling
  desligado, cheio quando a janela em foco ocupa a área toda. É o primeiro
  da área direita do painel. Clicar nele liga e desliga o tiling. Não tem menu.
- Avisos, foco seguindo a janela e deslize entre monitores: como no GNOME.
- Os valores são fixos no código: gap de 12 px, animação de 250 ms. Não há
  tela de preferências.

**Recuperação:** se o Cinnamon cair por causa da extensão, num terminal de
texto (Ctrl+Alt+F3) apague o link
`~/.local/share/cinnamon/extensions/gmerry@jeffersonxc22` e entre de novo na
sessão.

**Limitações:**

- Conferido só no Cinnamon 6.8, em Wayland.
- Meta+Cima/Baixo e o encaixe ao arrastar a janela até a borda continuam do
  Muffin.

**Arrastar:** soltar uma janela sobre a vaga de outra troca as duas de lugar;
solta fora de uma vaga, ela volta para a dela, como no GNOME.

**Duas cópias:** o `cinnamon/extension.js` é uma cópia adaptada do
`extension.js` e do `btree.js` da raiz. Uma correção de tiling feita na raiz
precisa ser repetida nele. O cabeçalho dele guarda o hash da base; o comando
de lá lista o que falta portar.

## Licença

GPL-2.0-or-later (`LICENSE`). O `btree.js` é portado do Krohnkite e mantém o
cabeçalho MIT. O ícone é desenho original deste projeto.
