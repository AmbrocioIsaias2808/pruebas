#!/usr/bin/env bash
# Trae el código más reciente, reinstala dependencias si cambiaron,
# recompila el frontend y reinicia el servicio. Úsalo después de
# `git pull` para aplicar cambios en producción.
#
# Uso: sudo ./deploy/update.sh
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

log() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

if [ "$EUID" -ne 0 ]; then
  echo "Corre este script con sudo: sudo $0"
  exit 1
fi

log "Actualizando el código (git pull)..."
cd "$REPO_DIR"
git pull

log "Backend: instalando dependencias..."
cd "$REPO_DIR/server"
npm install --no-audit --no-fund

log "Frontend: instalando dependencias y compilando..."
cd "$REPO_DIR/client"
npm install --no-audit --no-fund
npm run build

log "Reiniciando el servicio..."
systemctl restart cpp-judge
systemctl reload nginx

sleep 1
if curl -sf http://127.0.0.1:4000/api/health >/dev/null; then
  echo "Backend OK tras la actualización."
else
  echo "El backend no respondió. Revisa: journalctl -u cpp-judge -f"
fi
