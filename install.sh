#!/usr/bin/env bash
# Instala o GMerry na sessão GNOME atual: compila o schema, liga esta pasta em
# ~/.local/share/gnome-shell/extensions e habilita a extensão. Idempotente.
#
# Uso: ./install.sh
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
uuid=gmerry@jeffersonxc22
dest="$HOME/.local/share/gnome-shell/extensions/$uuid"

glib-compile-schemas "$here/schemas"
mkdir -p "$(dirname "$dest")"
ln -sfn "$here" "$dest"

# `gnome-extensions enable` falha enquanto o Shell não carregou a extensão
# (recém-instalada no Wayland): nesse caso grava direto na lista de habilitadas.
# O extension.js só é relido no próximo login, mesmo com a extensão já ativa.
if ! gnome-extensions enable "$uuid" 2>/dev/null; then
    python3 - "$uuid" <<'PY'
import ast, subprocess, sys

args = ["org.gnome.shell", "enabled-extensions"]
raw = subprocess.check_output(["gsettings", "get", *args], text=True).strip()
enabled = ast.literal_eval(raw.removeprefix("@as "))
if sys.argv[1] not in enabled:
    subprocess.run(["gsettings", "set", *args, str(enabled + [sys.argv[1]])], check=True)
PY
    echo "  habilitada; o GNOME só a carrega no próximo login."
fi
