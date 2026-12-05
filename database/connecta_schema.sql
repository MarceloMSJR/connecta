-- ==============================================================================
-- PROJETO ACADÊMICO: CONNECTA - PLATAFORMA DE RELACIONAMENTOS FULL STACK
-- CURSO: ANÁLISE E DESENVOLVIMENTO DE SISTEMAS (ADS)
-- BANCO DE DADOS: MySQL 8.0+ | Engine: InnoDB | Charset: utf8mb4
-- ARQUIVO: connecta_schema.sql (DDL + Índices + Restrições + Massa de Testes)
-- ==============================================================================

-- 1. CRIAÇÃO E SELEÇÃO DO BANCO DE DADOS
CREATE DATABASE IF NOT EXISTS connecta_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_0900_ai_ci;

USE connecta_db;

SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS reports;
DROP TABLE IF EXISTS blocks;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS messages;
DROP TABLE IF EXISTS matches;
DROP TABLE IF EXISTS likes;
DROP TABLE IF EXISTS user_interests;
DROP TABLE IF EXISTS interests;
DROP TABLE IF EXISTS photos;
DROP TABLE IF EXISTS profiles;
DROP TABLE IF EXISTS users;

SET FOREIGN_KEY_CHECKS = 1;

-- ==============================================================================
-- 2. DEFINIÇÃO DAS TABELAS (DDL)
-- ==============================================================================

-- 2.1 TABELA: users
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  birth_date DATE NOT NULL,
  gender VARCHAR(30) NOT NULL,
  interested_in VARCHAR(30) NOT NULL,
  role ENUM('ADMIN', 'USER') NOT NULL DEFAULT 'USER',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_email (email),
  INDEX idx_users_active_gender (is_active, gender, interested_in)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 2.2 TABELA: profiles
CREATE TABLE profiles (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL UNIQUE,
  bio TEXT NULL,
  profession VARCHAR(100) NULL,
  city VARCHAR(100) NOT NULL,
  state VARCHAR(50) NOT NULL,
  latitude DECIMAL(10, 8) NULL,
  longitude DECIMAL(11, 8) NULL,
  relationship_goal VARCHAR(50) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_profiles_users FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_profiles_location (state, city)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 2.3 TABELA: photos
CREATE TABLE photos (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  photo_url VARCHAR(255) NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_photos_users FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_photos_user_primary (user_id, is_primary)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 2.4 TABELA: interests
CREATE TABLE interests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL UNIQUE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 2.5 TABELA: user_interests
CREATE TABLE user_interests (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  interest_id INT NOT NULL,
  CONSTRAINT uk_user_interest UNIQUE (user_id, interest_id),
  CONSTRAINT fk_user_interests_users FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_user_interests_interests FOREIGN KEY (interest_id) REFERENCES interests(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_user_interests_user (user_id),
  INDEX idx_user_interests_interest (interest_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 2.6 TABELA: likes
CREATE TABLE likes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sender_id INT NOT NULL,
  receiver_id INT NOT NULL,
  action ENUM('LIKE', 'PASS') NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_likes_sender_receiver UNIQUE (sender_id, receiver_id),
  CONSTRAINT fk_likes_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_likes_receiver FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_likes_receiver_action (receiver_id, action),
  INDEX idx_likes_sender (sender_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 2.7 TABELA: matches
CREATE TABLE matches (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_one_id INT NOT NULL,
  user_two_id INT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_matches_users UNIQUE (user_one_id, user_two_id),
  CONSTRAINT fk_matches_user_one FOREIGN KEY (user_one_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_matches_user_two FOREIGN KEY (user_two_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_matches_users (user_one_id, user_two_id, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 2.8 TABELA: messages
CREATE TABLE messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  match_id INT NOT NULL,
  sender_id INT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_messages_matches FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_messages_sender FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_messages_match_created (match_id, created_at),
  INDEX idx_messages_unread (match_id, is_read)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 2.9 TABELA: notifications
CREATE TABLE notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  type VARCHAR(50) NOT NULL,
  content VARCHAR(255) NOT NULL,
  reference_id INT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_notifications_users FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_notifications_user_read (user_id, is_read, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 2.10 TABELA: blocks
CREATE TABLE blocks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  blocker_id INT NOT NULL,
  blocked_id INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uk_blocks_pair UNIQUE (blocker_id, blocked_id),
  CONSTRAINT fk_blocks_blocker FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_blocks_blocked FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_blocks_lookup (blocker_id, blocked_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- 2.11 TABELA: reports
CREATE TABLE reports (
  id INT AUTO_INCREMENT PRIMARY KEY,
  reporter_id INT NOT NULL,
  reported_user_id INT NOT NULL,
  reason VARCHAR(100) NOT NULL,
  description TEXT NULL,
  status ENUM('PENDING', 'REVIEWED', 'DISMISSED', 'RESOLVED') NOT NULL DEFAULT 'PENDING',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reports_reporter FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_reports_reported FOREIGN KEY (reported_user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  INDEX idx_reports_status (status, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- ==============================================================================
-- 3. MASSA DE DADOS FICTÍCIOS PARA TESTES (SEEDS)
-- ==============================================================================

INSERT INTO interests (name) VALUES
('Música'), ('Viagens'), ('Tecnologia'), ('Esportes'), ('Filmes & Séries'),
('Gastronomia'), ('Leitura'), ('Fotografia'), ('Arte & Design'), ('Fitness');

INSERT INTO users (id, name, email, password_hash, birth_date, gender, interested_in, role, is_active) VALUES
(1, 'Administrador Connecta', 'admin@connecta.com', '$2b$10$8PmCyqKuVQqAjS6gC.p7WO5BdR1XH391C.sbJHwkO4KxqpMbY5nMK', '1995-05-15', 'Outro', 'Todos', 'ADMIN', TRUE),
(2, 'Lucas Fernandes', 'lucas@exemplo.com', '$2b$10$8PmCyqKuVQqAjS6gC.p7WO5BdR1XH391C.sbJHwkO4KxqpMbY5nMK', '1998-03-22', 'Masculino', 'Feminino', 'USER', TRUE),
(3, 'Juliana Costa', 'juliana@exemplo.com', '$2b$10$8PmCyqKuVQqAjS6gC.p7WO5BdR1XH391C.sbJHwkO4KxqpMbY5nMK', '1999-07-10', 'Feminino', 'Masculino', 'USER', TRUE),
(4, 'Rafael Silva', 'rafael@exemplo.com', '$2b$10$8PmCyqKuVQqAjS6gC.p7WO5BdR1XH391C.sbJHwkO4KxqpMbY5nMK', '1996-11-04', 'Masculino', 'Feminino', 'USER', TRUE),
(5, 'Beatriz Souza', 'beatriz@exemplo.com', '$2b$10$8PmCyqKuVQqAjS6gC.p7WO5BdR1XH391C.sbJHwkO4KxqpMbY5nMK', '2001-09-18', 'Feminino', 'Masculino', 'USER', TRUE),
(6, 'Gabriel Rocha', 'gabriel@exemplo.com', '$2b$10$8PmCyqKuVQqAjS6gC.p7WO5BdR1XH391C.sbJHwkO4KxqpMbY5nMK', '1997-01-30', 'Masculino', 'Feminino', 'USER', TRUE),
(7, 'Camila Martins', 'camila@exemplo.com', '$2b$10$8PmCyqKuVQqAjS6gC.p7WO5BdR1XH391C.sbJHwkO4KxqpMbY5nMK', '2000-12-05', 'Feminino', 'Masculino', 'USER', TRUE);

INSERT INTO profiles (user_id, bio, profession, city, state, latitude, longitude, relationship_goal) VALUES
(1, 'Conta oficial de moderação e suporte do CONNECTA.', 'Gestor da Plataforma', 'São Paulo', 'SP', -23.550520, -46.633308, 'Suporte'),
(2, 'Apaixonado por café, tecnologia e trilhas de fim de semana. Busco boas conversas!', 'Engenheiro de Software', 'São Paulo', 'SP', -23.550520, -46.633308, 'Relacionamento sério'),
(3, 'Arquiteta, amante de arte moderna e culinária italiana. Adoro viajar e descobrir novos lugares.', 'Arquiteta & Designer', 'São Paulo', 'SP', -23.558500, -46.641200, 'Relacionamento sério'),
(4, 'Músico nas horas vagas e fã de cinema cult. Sempre pronto para um show ou festival.', 'Produtor Musical', 'Rio de Janeiro', 'RJ', -22.906847, -43.172896, 'Amizade e novas conexões'),
(5, 'Estudante de Medicina, corredora e apaixonada por pets. Alguém para dividir uma pizza?', 'Estudante de Medicina', 'São Paulo', 'SP', -23.561400, -46.655900, 'Algo casual'),
(6, 'Fotógrafo freelancer explorando o mundo. Procurando boas companhias para um roteiro espontâneo.', 'Fotógrafo', 'Curitiba', 'PR', -25.428954, -49.267137, 'Ainda descobrindo'),
(7, 'Psicóloga, fã de livros, praia e dias ensolarados. Valorizo empatia e bom humor.', 'Psicóloga Clínica', 'Rio de Janeiro', 'RJ', -22.971100, -43.182500, 'Relacionamento sério');

INSERT INTO photos (user_id, photo_url, is_primary) VALUES
(2, 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=800&q=80', TRUE),
(2, 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?auto=format&fit=crop&w=800&q=80', FALSE),
(3, 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=800&q=80', TRUE),
(3, 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=800&q=80', FALSE),
(4, 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=800&q=80', TRUE),
(5, 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=800&q=80', TRUE),
(6, 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?auto=format&fit=crop&w=800&q=80', TRUE),
(7, 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=800&q=80', TRUE);

INSERT INTO user_interests (user_id, interest_id) VALUES
(2, 3), (2, 6), (2, 2), (2, 4),
(3, 9), (3, 6), (3, 2), (3, 1),
(4, 1), (4, 5), (4, 8),
(5, 10), (5, 6), (5, 2),
(6, 8), (6, 2), (6, 9),
(7, 7), (7, 1), (7, 5);

INSERT INTO likes (sender_id, receiver_id, action) VALUES (2, 3, 'LIKE');
INSERT INTO likes (sender_id, receiver_id, action) VALUES (3, 2, 'LIKE');
INSERT INTO likes (sender_id, receiver_id, action) VALUES (2, 5, 'LIKE');

INSERT INTO matches (user_one_id, user_two_id, is_active) VALUES (2, 3, TRUE);

INSERT INTO messages (match_id, sender_id, message, is_read, created_at) VALUES
(1, 2, 'Olá Juliana, tudo bem? Vi que você também adora culinária italiana e viagens!', TRUE, DATE_SUB(NOW(), INTERVAL 2 HOUR)),
(1, 3, 'Oi Lucas! Tudo ótimo por aqui. Sim, sou apaixonada por massas e conheci a Itália ano passado!', TRUE, DATE_SUB(NOW(), INTERVAL 1 HOUR)),
(1, 2, 'Que incrível! Tem algum restaurante favorito para indicar por São Paulo?', FALSE, DATE_SUB(NOW(), INTERVAL 20 MINUTE));

INSERT INTO notifications (user_id, type, content, reference_id, is_read) VALUES
(2, 'MATCH', 'Você e Juliana Costa formaram um MATCH!', 1, TRUE),
(3, 'MATCH', 'Você e Lucas Fernandes formaram um MATCH!', 1, TRUE),
(3, 'MESSAGE', 'Lucas Fernandes enviou uma nova mensagem.', 1, FALSE);

INSERT INTO reports (reporter_id, reported_user_id, reason, description, status) VALUES
(3, 4, 'Comportamento inadequado', 'Perfil utilizando fotos com conteúdo duvidoso.', 'PENDING');