# CONNECTA — Plataforma de Relacionamentos Full Stack

Projeto acadêmico (ADS) com front-end **React 18 + TypeScript + Vite + Tailwind**, back-end **Node.js + Express + Socket.IO + TypeScript** e banco **MySQL 8.0** (11 tabelas).

```
connecta/
├── database/connecta_schema.sql   # DDL das 11 tabelas + seeds
├── docker-compose.yml             # MySQL 8.0 pronto (senha root: root)
├── connecta-backend/              # API REST + WebSocket (porta 3001)
├── connecta-frontend/             # Interface web (porta 3000)
├── docs/                          # Documentação técnica original
├── start.sh / start.bat           # Inicialização em 1 clique
```

## Pré-requisitos
Node.js 18+ (recomendado 20 LTS), npm 9+, MySQL 8.0 (ou Docker).

## 1. Banco de dados
**Docker:** `docker compose up -d` (o schema e as seeds são carregados automaticamente).
**Local:** `mysql -u root -p < database/connecta_schema.sql`

Tabelas: users, profiles, photos, interests, user_interests, likes, matches, messages, notifications, blocks, reports.

## 2. Back-end
```bash
cd connecta-backend
cp .env.example .env     # ajuste DB_PASSWORD (use "root" com Docker)
npm install
npm run dev              # http://localhost:3001/api/health
```

## 3. Front-end
```bash
cd connecta-frontend
cp .env.example .env
npm install
npm run dev              # http://localhost:3000
```

## Contas de teste (senha `connecta123`)
| Perfil | E-mail |
| --- | --- |
| Admin | admin@connecta.com |
| Usuário | lucas@exemplo.com (já tem match com Juliana) |
| Usuária | juliana@exemplo.com |
| Outros | rafael@, beatriz@, gabriel@, camila@exemplo.com |

Teste o chat em tempo real abrindo duas janelas (uma anônima): Lucas e Juliana → Conexões → conversa.

## Endpoints principais
`/api/auth` (register, login, me) · `/api/profiles/me` · `/api/photos` · `/api/interests` · `/api/discover` · `/api/likes` · `/api/matches` · `/api/matches/:id/messages` · `/api/notifications` · `/api/blocks` · `/api/reports` · `/api/admin/reports`

## Eventos Socket.IO
Cliente → servidor: `join_match`, `leave_match`, `send_message`, `mark_as_read`, `typing`, `stop_typing`
Servidor → cliente: `new_message`, `new_notification`, `messages_read`, `user_typing`
