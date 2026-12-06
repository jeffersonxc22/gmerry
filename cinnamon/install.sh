#!/usr/bin/env bash
# Instala o GMerry na sessão Cinnamon atual: liga esta pasta em
# ~/.local/share/cinnamon/extensions e acrescenta o uuid a
# org.cinnamon enabled-extensions, preservando as demais. Idempotente; o
# Cinnamon carrega a extensão na hora, sem novo login.
#
# Uso: cinnamon/install.sh
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
uuid=gmerry@jeffersonxc22
dest="$HOME/.local/share/cinnamon/extensions/$uuid"

mkdir -p "$(dirname "$dest")"
ln -sfnT "$here" "$dest"

python3 - "$uuid" <<'PY'
import ast, subprocess, sys

args = ["org.cinnamon", "enabled-extensions"]
raw = subprocess.check_output(["gsettings", "get", *args], text=True).strip()
enabled = ast.literal_eval(raw.removeprefix("@as "))
if sys.argv[1] not in enabled:
    subprocess.run(["gsettings", "set", *args, str(enabled + [sys.argv[1]])], check=True)
PY
