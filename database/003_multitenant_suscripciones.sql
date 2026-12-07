-- ========================================================
-- SIGEPOR - ESQUEMA MULTI-GRANJA (MULTI-TENANT) Y SUSCRIPCIONES
-- Idempotente: CREATE TABLE IF NOT EXISTS + INSERT IGNORE
-- NO usa DROP TABLE ni TRUNCATE ni borra datos existentes.
-- ========================================================

USE `sigepor`;

-- 1. Tabla: granjas
CREATE TABLE IF NOT EXISTS `granjas` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(150) NOT NULL,
  `nit` VARCHAR(50) DEFAULT NULL,
  `ciudad` VARCHAR(100) DEFAULT NULL,
  `telefono` VARCHAR(30) DEFAULT NULL,
  `email_contacto` VARCHAR(150) DEFAULT NULL,
  `propietario_nombre` VARCHAR(150) DEFAULT NULL,
  `activa` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Tabla: planes
CREATE TABLE IF NOT EXISTS `planes` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `codigo` VARCHAR(30) NOT NULL,
  `nombre` VARCHAR(100) NOT NULL,
  `duracion_dias` INT DEFAULT NULL,
  `duracion_meses` INT DEFAULT NULL,
  `precio` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_planes_codigo` (`codigo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `planes` (`codigo`, `nombre`, `duracion_dias`, `duracion_meses`, `precio`, `activo`) VALUES
('demo', 'Demo 30 días', 30, NULL, 0.00, 1),
('trimestral', 'Plan Trimestral (3 meses)', NULL, 3, 0.00, 1),
('semestral', 'Plan Semestral (6 meses)', NULL, 6, 0.00, 1),
('anual', 'Plan Anual (12 meses)', NULL, 12, 0.00, 1),
('interno', 'Plan Interno (Sin vencimiento)', NULL, NULL, 0.00, 1);

-- 3. Tabla: suscripciones
CREATE TABLE IF NOT EXISTS `suscripciones` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `granja_id` INT NOT NULL,
  `plan_id` INT NOT NULL,
  `estado` ENUM('demo', 'activa', 'vencida', 'suspendida') NOT NULL DEFAULT 'demo',
  `fecha_inicio` DATE NOT NULL,
  `fecha_fin` DATE DEFAULT NULL,
  `notas` TEXT DEFAULT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_suscripciones_granja` (`granja_id`),
  KEY `idx_suscripciones_estado_fin` (`estado`, `fecha_fin`),
  CONSTRAINT `fk_susc_granja` FOREIGN KEY (`granja_id`) REFERENCES `granjas` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_susc_plan` FOREIGN KEY (`plan_id`) REFERENCES `planes` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Tabla: pagos_suscripcion
CREATE TABLE IF NOT EXISTS `pagos_suscripcion` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `granja_id` INT NOT NULL,
  `suscripcion_id` INT DEFAULT NULL,
  `plan_id` INT NOT NULL,
  `monto` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  `metodo_pago` VARCHAR(50) NOT NULL DEFAULT 'Transferencia',
  `referencia` VARCHAR(120) DEFAULT NULL,
  `fecha_pago` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `periodo_inicio` DATE NOT NULL,
  `periodo_fin` DATE DEFAULT NULL,
  `registrado_por` INT DEFAULT NULL,
  `notas` VARCHAR(255) DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_pagos_granja` (`granja_id`, `fecha_pago`),
  CONSTRAINT `fk_pagos_granja` FOREIGN KEY (`granja_id`) REFERENCES `granjas` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pagos_susc` FOREIGN KEY (`suscripcion_id`) REFERENCES `suscripciones` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_pagos_plan` FOREIGN KEY (`plan_id`) REFERENCES `planes` (`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Tabla: suscripcion_avisos (evita recordatorios duplicados)
CREATE TABLE IF NOT EXISTS `suscripcion_avisos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `granja_id` INT NOT NULL,
  `suscripcion_id` INT NOT NULL,
  `dias_aviso` INT NOT NULL,
  `fecha_objetivo` DATE NOT NULL,
  `email_destino` VARCHAR(150) NOT NULL,
  `simulado` TINYINT(1) NOT NULL DEFAULT 0,
  `enviado_en` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_aviso_unico` (`suscripcion_id`, `dias_aviso`, `fecha_objetivo`),
  KEY `idx_avisos_granja` (`granja_id`),
  CONSTRAINT `fk_avisos_granja` FOREIGN KEY (`granja_id`) REFERENCES `granjas` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_avisos_susc` FOREIGN KEY (`suscripcion_id`) REFERENCES `suscripciones` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Granja Principal (ID 1) con suscripción interna activa sin vencimiento
INSERT IGNORE INTO `granjas` (`id`, `nombre`, `activa`) VALUES (1, 'Granja Principal', 1);

INSERT IGNORE INTO `suscripciones` (`granja_id`, `plan_id`, `estado`, `fecha_inicio`, `fecha_fin`, `notas`)
SELECT 1, p.`id`, 'activa', CURDATE(), NULL, 'Suscripción interna principal sin vencimiento'
FROM `planes` p
WHERE p.`codigo` = 'interno'
LIMIT 1;
