# Guia Completo de Execução Integrada Local — CONNECTA

Este guia detalha o passo a passo completo para configurar, inicializar e validar de forma integrada os três pilares da plataforma acadêmica **CONNECTA**:
1. **Banco de Dados Relacional**: MySQL 8.0 (InnoDB, charset utf8mb4)
2. **Backend**: Node.js + Express + TypeScript + Socket.IO
3. **Frontend**: React 18 + Vite + TypeScript + Tailwind CSS

---

## 1. Pré-requisitos & Versões Obrigatórias

Para garantir compatibilidade total e evitar falhas de execução, verifique as versões instaladas no seu ambiente antes de iniciar:

### 1.1. Matriz de Versões Homologadas

| Software / Dependência | Versão Mínima | Versão Recomendada | Comando de Verificação no Terminal |
| :--- | :--- | :--- | :--- |
| **Node.js** | `>= 18.18.0` | `20.12.x LTS` ou `22.x LTS` | `node -v` |
| **npm** | `>= 9.6.0` | `10.x` | `npm -v` |
| **MySQL Server** | `8.0.28+` | `8.0.36+` (InnoDB obrigatório) | `mysql --version` |
| **Docker Engine** *(opcional)* | `>= 24.0.0` | Versão atual do Docker Desktop | `docker --version` |
| **Docker Compose** *(opcional)*| `>= 2.20.0` | Compose v2 | `docker compose version` |
| **Navegador Web** | Moderno | Chrome 120+, Firefox 120+, Edge 120+ | - |

> ⚠️ **Atenção ao MySQL:** O CONNECTA utiliza recursos nativos do MySQL 8.0 (como índices de ordenação canônica em matches, constraints `CHECK` e funções temporais `TIMESTAMPDIFF`). Versões antigas (como MySQL 5.7) ou MariaDB com modos legados não são suportadas.

---

## 2. Visão Geral da Arquitetura & Portas Locais

A plataforma opera com comunicação desacoplada e reativa entre três portas locais bem definidas:

```text
┌─────────────────────────────────────────────────────────────────┐
│                    NAVEGADOR WEB (CLIENTE)                      │
│        http://localhost:3000 (React 18 + Vite + Tailwind)       │
└────────────────┬───────────────────────────────┬────────────────┘
                 │ REST /api (JSON)              │ WebSocket
                 │ Bearer JWT                    │ Socket.IO (Eventos)
                 ▼                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                    BACKEND (API & REALTIME)                     │
│            http://localhost:3001 (Node.js + Express)            │
│               - Servidor HTTP Express (/api/*)                  │
│               - Servidor Socket.IO (Chat e Notificações)        │
└────────────────────────────────┬────────────────────────────────┘
                                 │ Pool mysql2/promise
                                 │ Porta 3306
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│                   BANCO DE DADOS RELACIONAL                     │
│                     MySQL 8.0 (InnoDB)                          │
│         Database: connecta_db (11 Tabelas Normalizadas)         │
└─────────────────────────────────────────────────────────────────┘
```

### Mapeamento das Portas Locais

- **Porta 3306**: MySQL 8.0 (`connecta_db`)
- **Porta 3001**: API REST e WebSocket Socket.IO (`http://localhost:3001`)
- **Porta 3000**: Interface Web React + Vite (`http://localhost:3000`)

---

## 3. Passo 1: Inicialização do Banco de Dados MySQL 8.0

Escolha uma das duas opções abaixo para provisionar o banco:

### Opção A: Via MySQL Workbench ou CLI Local (Instalação Nativa)

1. Abra o **MySQL Workbench** e conecte-se à sua instância local (`localhost:3306`).
2. Acesse o menu **File** > **Open SQL Script...** e selecione o arquivo `connecta_schema.sql` (na raiz do projeto).
3. Execute o script completo clicando no ícone do **Raio** (`Execute`).
4. No painel esquerdo **Schemas**, clique com o botão direito e selecione **Refresh All**.
5. Confirme a existência do banco `connecta_db`.

*Ou execute diretamente pelo terminal:*
```bash
mysql -u root -p < connecta_schema.sql
```

### Opção B: Via Docker Compose (Sem Instalar MySQL Localmente)

Se você tem o Docker Desktop instalado:
```bash
# Na raiz do projeto onde está o docker-compose.yml:
docker compose up -d
```
*O container `connecta-mysql` inicializará na porta `3306` com usuário `root`, senha `root` e carregará automaticamente o script `connecta_schema.sql`.*

---

## 4. Passo 2: Configuração e Execução do Backend

### 4.1. Configuração do `.env`

Acesse a pasta `connecta-backend` e copie o arquivo de exemplo:

```bash
cd connecta-backend
cp .env.example .env
```

Abra o arquivo `.env` e confirme os parâmetros:

```env
# Porta do servidor backend
PORT=3001
NODE_ENV=development

# Conexão MySQL 8.0
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=sua_senha_aqui      # Use 'root' se estiver usando o Docker Compose
DB_NAME=connecta_db

# Segurança JWT (segredo de desenvolvimento)
JWT_SECRET=connecta_jwt_super_secret_key_2026_dev_env
JWT_EXPIRES_IN=7d

# Origens permitidas pelo CORS (Front-end local)
CORS_ORIGIN=http://localhost:3000,http://localhost:5173
```

### 4.2. Instalação e Inicialização

```bash
# Dentro de connecta-backend:
npm install

# Iniciar em modo desenvolvimento com hot-reload:
npm run dev
```

---

## 5. Passo 3: Configuração e Execução do Frontend

Em um **novo terminal**:

### 5.1. Configuração do `.env`

```bash
cd connecta-frontend
cp .env.example .env
```

Conteúdo do `connecta-frontend/.env`:
```env
# URL da API REST
VITE_API_URL=http://localhost:3001/api

# URL do servidor WebSocket (Socket.IO)
VITE_SOCKET_URL=http://localhost:3001
```

### 5.2. Instalação e Inicialização

```bash
# Dentro de connecta-frontend:
npm install

# Iniciar servidor Vite:
npm run dev
```

Abra no navegador: 👉 **`http://localhost:3000`**

---

## 6. Inicialização Unificada (Scripts de 1 Clique)

Para rodar ambos os serviços simultaneamente:

- **No Windows:** Execute com duplo clique o arquivo **`start-dev.bat`**
- **No Linux / macOS:** Execute no terminal:
  ```bash
  chmod +x start-dev.sh
  ./start-dev.sh
  ```

---

## 7. Como Verificar se Tudo Está Funcionando (Validação Completa)

Use os testes práticos abaixo para confirmar o status operacional de cada camada antes da apresentação:

### 7.1. Verificação da Camada 1: Banco de Dados MySQL 8.0

Execute no terminal:

```bash
# 1. Testar se a porta 3306 está aberta e respondendo:
# No Linux/macOS:
nc -zv 127.0.0.1 3306
# No Windows (PowerShell):
Test-NetConnection -Port 3306 -ComputerName localhost

# 2. Verificar a existência das 11 tabelas:
mysql -u root -p -e "USE connecta_db; SHOW TABLES;"
```

**Resultado esperado (11 tabelas):**
`blocks`, `interests`, `matches`, `messages`, `notifications`, `photos`, `profile_interests`, `profiles`, `reports`, `user_likes`, `users`.

```bash
# 3. Confirmar que os usuários de teste (seeds) foram inseridos:
mysql -u root -p -e "USE connecta_db; SELECT id, name, email, role FROM users;"
```
**Resultado esperado:** 7 usuários (1 Admin + 6 perfis comuns).

---

### 7.2. Verificação da Camada 2: Backend (Node.js & Socket.IO)

#### A. Checagem dos Logs de Inicialização
No terminal onde o backend está rodando, certifique-se de ver as 3 linhas de confirmação:
```text
✅ [MySQL] Conexão com o banco de dados 'connecta_db' estabelecida com sucesso!
🚀 [CONNECTA API & WebSocket] Servidor rodando em http://localhost:3001
⚡ WebSocket Socket.IO ativo no mesmo host/porta com autenticação JWT
```

#### B. Checagem do Health Check HTTP
Execute em outro terminal:
```bash
curl -s http://localhost:3001/api/health
```
**Resposta esperada (HTTP 200):**
```json
{"status":"ok","service":"CONNECTA API & WebSocket","version":"1.0.0"}
```

#### C. Checagem da Conexão Backend ↔ Banco (Interesses)
```bash
curl -s http://localhost:3001/api/interests
```
**Resposta esperada (HTTP 200):** Lista JSON com os interesses cadastrados no MySQL (`Tecnologia`, `Música`, `Fotografia`, `Viagens`, etc.). Isso prova que o Express está executando queries com sucesso no MySQL.

#### D. Checagem do Handshake Socket.IO
```bash
curl -s "http://localhost:3001/socket.io/?EIO=4&transport=polling"
```
**Resposta esperada (HTTP 200):** Payload do Engine.IO contendo `"sid"` e `"upgrades":["websocket"]`. Isso prova que o servidor WebSocket está ativo e ouvindo requisições na porta 3001.

---

### 7.3. Verificação da Camada 3: Frontend (React + Vite)

#### A. Acesso Inicial
1. Abra o navegador em `http://localhost:3000`.
2. A tela de **Login** do CONNECTA deve carregar com a identidade visual (gradientes roxo/rosa, logotipo e campos de e-mail/senha).
3. Abra as Ferramentas do Desenvolvedor (**F12** > aba **Console**): não deve haver erros vermelhos de importação, CSS ou scripts.

#### B. Teste Funcional de Autenticação Rápida
1. Na parte inferior da tela de login, clique no botão de acesso rápido **`Lucas F.`** (ele preenche `lucas@exemplo.com` e a senha `connecta123`).
2. Clique no botão **Entrar**.
3. O sistema deve autenticar, salvar o token JWT no `localStorage` e redirecionar imediatamente para a rota protegida **`/discover`** (Descoberta).

#### C. Teste do WebSocket no Navegador
1. Com o DevTools aberto (**F12**), vá para a aba **Network** (Rede) e clique no filtro **WS** (WebSocket).
2. Recarregue a página: você verá uma entrada chamada `socket.io/?EIO=4&transport=websocket`.
3. O status HTTP deve ser **101 Switching Protocols** (verde).
4. Ao clicar nela e abrir a sub-aba **Messages**, você verá os frames de heartbeat (`2` e `3`) trocados periodicamente entre o cliente e o servidor.

#### D. Teste de Troca de Mensagens em Tempo Real (Duas Janelas)
1. **Janela 1 (Normal):** Acesse logado como **Lucas Fernandes** (`lucas@exemplo.com`).
2. **Janela 2 (Guia Anônima):** Acesse `http://localhost:3000` e faça login como **Juliana Costa** (`juliana@exemplo.com`).
3. Em ambas as janelas, vá até a aba **Conversas** no menu superior e abra a conversa entre Lucas e Juliana (match já existente nos dados de teste).
4. Digite uma mensagem na janela de Lucas:
   - Na janela de Juliana, o texto *"digitando..."* aparece instantaneamente.
   - Ao enviar, a mensagem surge na tela de Juliana sem recarregar a página.
   - O indicador de leitura (`✓✓` roxo) é atualizado no remetente quando a conversa é visualizada.

#### E. Teste do Painel Administrativo
1. Faça logout e acesse com a conta **Admin** (`admin@connecta.com` / `connecta123`).
2. Clique no botão **Painel Admin** no canto superior direito (`/admin`).
3. Verifique os cards com métricas reais lidas do MySQL (Total de Usuários, Matches Ativos, Mensagens e Denúncias).

---

## 8. Guia Rápido de Troubleshooting (Resolução de Erros)

| Sintoma / Erro | Causa Mais Provável | Solução Imediata |
| :--- | :--- | :--- |
| `ECONNREFUSED 127.0.0.1:3306` | Serviço do MySQL desligado | Inicie o serviço local do MySQL (`services.msc` no Windows ou `systemctl start mysql` no Linux) ou execute `docker compose up -d`. |
| `ER_ACCESS_DENIED_ERROR for user 'root'` | Senha incorreta no `.env` | Abra `connecta-backend/.env` e ajuste `DB_PASSWORD` para a senha configurada no seu MySQL local. |
| `Port 3001 is already in use` | Instância anterior do backend em execução | Encerre o processo anterior (`lsof -i :3001` e `kill -9 <PID>` no Linux/macOS ou `netstat -ano \| findstr :3001` e `taskkill /PID <PID> /F` no Windows). |
| Handshake Socket.IO falha com 401 | Token JWT ausente ou inválido | Faça logout e login novamente para renovar o token no `localStorage`. |
| Tela em branco no front-end | Dependências não instaladas | Execute `npm install` dentro de `connecta-frontend` e confirme se o Vite gerou a porta 3000. |

---

## 9. Resumo das Credenciais de Teste

| Papel | Nome | E-mail | Senha Universal |
| :--- | :--- | :--- | :--- |
| **Administrador** | Administrador Connecta | `admin@connecta.com` | `connecta123` |
| **Usuário Masc.** | Lucas Fernandes | `lucas@exemplo.com` | `connecta123` |
| **Usuária Fem.** | Juliana Costa | `juliana@exemplo.com` | `connecta123` |
| **Usuário Masc.** | Rafael Silva | `rafael@exemplo.com` | `connecta123` |
| **Usuária Fem.** | Beatriz Souza | `beatriz@exemplo.com` | `connecta123` |
