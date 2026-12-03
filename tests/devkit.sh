#!/usr/bin/env bash
# Sobe um GNOME Shell visível e isolado (gnome-shell --devkit, numa janela da
# sessão atual) com o GMerry carregado, para conferir à mão o
# tiling e a animação sem logout. Nada da sessão em uso é tocado: pasta de
# sessão, configurações (keyfile em vez do dconf), extensões e barramento D-Bus
# são próprios e apagados ao sair.
#
# A pasta de sessão própria (XDG_RUNTIME_DIR) é obrigatória: um Shell de teste
# que use a pasta real deixa nela o arquivo gnome-shell-disable-extensions, e o
# GNOME desliga todas as extensões no login seguinte. Ela precisa de caminho
# curto, porque o socket Wayland tem limite de ~108 caracteres.
#
# Uso: ./tests/devkit.sh [diretório da extensão]
#   Padrão: a raiz deste repositório. Para um protótipo ou cópia de teste,
#   passe o diretório dela (o uuid continua o mesmo).
#   Os apps de teste são abertos de outro terminal com as variáveis que o
#   roteiro imprime ao subir, por exemplo:
#     env XDG_RUNTIME_DIR=/run/user/1000/mg.XXXX WAYLAND_DISPLAY=mgdev DISPLAY= \
#         DBUS_SESSION_BUS_ADDRESS=... kitty
#   (o barramento próprio evita que um app de instância única, como o
#   nautilus, abra a janela na sessão real em vez de no Shell isolado).
#
# As preferências do Shell isolado são lidas e gravadas com o gsettings, usando
# a pasta de configuração e o barramento que o roteiro imprime ao subir:
#     env XDG_CONFIG_HOME=<pasta>/config GSETTINGS_BACKEND=keyfile \
#         GSETTINGS_SCHEMA_DIR=<extensão>/schemas DBUS_SESSION_BUS_ADDRESS=... \
#         gsettings set org.gnome.shell.extensions.gmerry gap 40
#
# Critério de conferência à mão (passo 1 da "Ordem de execução" da spec
# docs/designs/tiling-btree-gnome.md), com kitty, nautilus e um app X11:
#   - casos: quatro janelas mudando de quadrante; abrir uma quinta; minimizar e
#     restaurar uma; interromper uma animação com outra mudança;
#   - em nenhum caso a janela aparece menor que o retângulo antigo nem salta
#     para fora do caminho entre o lugar antigo e o novo;
#   - ao fim de cada animação a janela está com escala um e translação zero
#     (o clique acerta onde ela é desenhada);
#   - o log do Shell (neste terminal) não tem erro com "gmerry:".
# Se o critério falhar, ANIMATE_SCALE = false no extension.js (plano B).
# Limite: o Shell isolado não reproduz os monitores físicos nem a dock.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ext="$(realpath "${1:-$here/..}")"
[[ -f $ext/extension.js ]] || { echo "sem extension.js em $ext" >&2; exit 1; }
real="${XDG_RUNTIME_DIR:?sem XDG_RUNTIME_DIR}"
rwc="$HOME/.local/share/gnome-shell/extensions/rounded-window-corners@fxgn"

r=$(mktemp -d "$real/mg.XXXX")
t=$(mktemp -d)
trap 'rm -rf "$r" "$t"' EXIT
mkdir -p "$t/config/glib-2.0/settings" "$t/data/gnome-shell/extensions"
glib-compile-schemas "$ext/schemas"
ln -s "$ext" "$t/data/gnome-shell/extensions/gmerry@jeffersonxc22"
enabled="'gmerry@jeffersonxc22'"
if [[ -d $rwc ]]; then
    # A spec pede a prova com a Rounded Window Corners ligada, com as opções reais.
    ln -s "$rwc" "$t/data/gnome-shell/extensions/"
    enabled+=", 'rounded-window-corners@fxgn'"
fi
{
    printf '[org/gnome/shell]\nenabled-extensions=[%s]\n\n' "$enabled"
    printf "[org/gnome/desktop/wm/keybindings]\ntoggle-above=[]\n\n"
    printf '[org/gnome/mutter]\nauto-maximize=false\nedge-tiling=false\n\n'
    if [[ -d $rwc ]]; then
        # dconf dump já sai no formato do keyfile; só o nome das seções muda.
        p=org/gnome/shell/extensions/rounded-window-corners-reborn
        dconf dump "/$p/" | sed -e "s|^\[/\]$|[$p]|" -e t -e "s|^\[\([^/].*\)\]$|[$p/\1]|"
    fi
} > "$t/config/glib-2.0/settings/keyfile"

# O barramento D-Bus próprio só existe dentro do dbus-run-session; o Shell o
# imprime aqui ao subir, para os apps de teste usarem o mesmo.
cat <<EOF
Shell isolado subindo. Para abrir um app nele, de outro terminal:
  env XDG_RUNTIME_DIR=$r WAYLAND_DISPLAY=mgdev DISPLAY= DBUS_SESSION_BUS_ADDRESS=<o endereço abaixo> kitty
Pasta de configuração (XDG_CONFIG_HOME): $t/config
EOF
env XDG_RUNTIME_DIR="$r" XDG_CONFIG_HOME="$t/config" XDG_DATA_HOME="$t/data" GSETTINGS_BACKEND=keyfile \
    WAYLAND_DISPLAY="$real/$WAYLAND_DISPLAY" PIPEWIRE_REMOTE="$real/pipewire-0" \
    dbus-run-session -- sh -c 'echo "  DBUS_SESSION_BUS_ADDRESS=$DBUS_SESSION_BUS_ADDRESS"; exec gnome-shell --devkit --wayland-display mgdev'
