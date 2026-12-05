#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"
command -v docker >/dev/null && docker compose up -d || echo "Docker não encontrado: garanta que o MySQL 8.0 está rodando com connecta_db."
[ -f connecta-backend/.env ] || cp connecta-backend/.env.example connecta-backend/.env
[ -f connecta-frontend/.env ] || cp connecta-frontend/.env.example connecta-frontend/.env
(cd connecta-backend && npm install && npm run dev) &
(cd connecta-frontend && npm install && npm run dev) &
wait
