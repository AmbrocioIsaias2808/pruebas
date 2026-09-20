#!/usr/bin/env bash
# Instala y levanta cpp-judge en un servidor Ubuntu/Debian: Docker, Node 20,
# nginx, systemd. Es idempotente: puedes volver a correrlo tras un fallo
# (por ejemplo el típico "authentication required" al jalar la imagen base
# de Docker Hub) y solo hace el trabajo que falte.
#
# Uso:
#   sudo ./deploy/install.sh                  # sirve por IP, sin HTTPS
#   sudo ./deploy/install.sh tu-dominio.com    # configura nginx con ese dominio
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DOMAIN="${1:-}"
SERVICE_USER="${SUDO_USER:-$(whoami)}"

log() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }

if [ "$EUID" -ne 0 ]; then
  echo "Corre este script con sudo: sudo $0 ${DOMAIN}"
  exit 1
fi

log "Instalando dependencias del sistema si faltan (docker, node 20, nginx, git)..."
apt-get update -y

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
usermod -aG docker "$SERVICE_USER" 2>/dev/null || true

if ! command -v node >/dev/null 2>&1 || [ "$(node -v | sed 's/v//' | cut -d. -f1)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

command -v nginx >/dev/null 2>&1 || apt-get install -y nginx
command -v git >/dev/null 2>&1 || apt-get install -y git
command -v openssl >/dev/null 2>&1 || apt-get install -y openssl

log "Limpiando credenciales de Docker Hub (evita el error 'authentication required')..."
docker logout >/dev/null 2>&1 || true

log "Configurando server/.env"
cd "$REPO_DIR/server"
if [ ! -f .env ]; then
  cp .env.example .env
  SECRET="$(openssl rand -hex 32)"
  sed -i "s/^JWT_SECRET=.*/JWT_SECRET=${SECRET}/" .env
  sed -i "s/^EXECUTION_MODE=.*/EXECUTION_MODE=docker/" .env
  if [ -n "$DOMAIN" ]; then
    sed -i "s#^CORS_ORIGIN=.*#CORS_ORIGIN=https://${DOMAIN}#" .env
  fi
  echo "Se creó server/.env con un JWT_SECRET aleatorio."
else
  echo "server/.env ya existe, no se toca (bórralo si quieres regenerarlo)."
fi

log "Instalando dependencias del backend..."
npm install --no-audit --no-fund

log "Construyendo la imagen sandbox (cpp-judge-runner)..."
if ! npm run docker:build-runner; then
  echo "Falló. Reintentando una vez tras 'docker logout'..."
  docker logout >/dev/null 2>&1 || true
  npm run docker:build-runner
fi

log "Instalando dependencias y compilando el frontend..."
cd "$REPO_DIR/client"
npm install --no-audit --no-fund
npm run build

log "Instalando el servicio systemd (cpp-judge)..."
cat > /etc/systemd/system/cpp-judge.service <<EOF
[Unit]
Description=cpp-judge backend
After=network.target docker.service
Requires=docker.service

[Service]
Type=simple
WorkingDirectory=${REPO_DIR}/server
ExecStart=$(command -v node) src/index.js
Restart=always
RestartSec=3
User=root
EnvironmentFile=${REPO_DIR}/server/.env

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable cpp-judge
systemctl restart cpp-judge

log "Configurando nginx..."
SERVER_NAME="${DOMAIN:-_}"
cat > /etc/nginx/sites-available/cpp-judge <<EOF
server {
    listen 80;
    server_name ${SERVER_NAME};

    root ${REPO_DIR}/client/dist;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
    }

    location / {
        try_files \$uri /index.html;
    }
}
EOF

ln -sf /etc/nginx/sites-available/cpp-judge /etc/nginx/sites-enabled/cpp-judge
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

log "Verificando..."
sleep 1
if curl -sf http://127.0.0.1:4000/api/health >/dev/null; then
  echo "Backend OK (http://127.0.0.1:4000/api/health)"
else
  echo "El backend no respondió. Revisa: journalctl -u cpp-judge -f"
fi

echo
echo "───────────────────────────────────────────────"
if [ -n "$DOMAIN" ]; then
  echo "Listo. Abre: http://${DOMAIN}"
  echo "Para HTTPS:  sudo certbot --nginx -d ${DOMAIN}"
else
  echo "Listo. Abre: http://<IP-de-este-servidor>"
fi
echo
echo "Para crear tu cuenta docente:"
echo "  1) Regístrate desde la web (botón Regístrate)."
echo "  2) cd ${REPO_DIR}/server && npm run set-role -- tu-correo@ejemplo.com docente"
echo "  3) (opcional) npm run seed -- tu-correo@ejemplo.com"
echo "───────────────────────────────────────────────"
