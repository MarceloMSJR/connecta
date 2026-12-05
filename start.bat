@echo off
cd /d %~dp0
where docker >nul 2>nul && docker compose up -d
if not exist connecta-backend\.env copy connecta-backend\.env.example connecta-backend\.env
if not exist connecta-frontend\.env copy connecta-frontend\.env.example connecta-frontend\.env
start "CONNECTA Backend" cmd /k "cd connecta-backend && npm install && npm run dev"
start "CONNECTA Frontend" cmd /k "cd connecta-frontend && npm install && npm run dev"
