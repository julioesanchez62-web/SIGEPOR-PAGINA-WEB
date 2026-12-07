-- ========================================================
-- SIGEPOR - SCRIPT DE BASE DE DATOS DEFINITIVA Y UNIFICADA
-- Compatible con Backend Node.js / Express y Frontend React
-- Motor: MySQL 8.0+ / MariaDB 10.4+
-- Base de Datos: sigepor
-- ========================================================

CREATE DATABASE IF NOT EXISTS `sigepor` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `sigepor`;

SET FOREIGN_KEY_CHECKS = 0;

-- --------------------------------------------------------
-- 1. Tabla: roles
-- --------------------------------------------------------
DROP TABLE IF EXISTS `roles`;
CREATE TABLE `roles` (
  `id_rol` INT NOT NULL AUTO_INCREMENT,
  `nombre_rol` VARCHAR(100) NOT NULL,
  PRIMARY KEY (`id_rol`),
  UNIQUE KEY `uk_nombre_rol` (`nombre_rol`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `roles` (`id_rol`, `nombre_rol`) VALUES
(1, 'Administrador'),
(2, 'Empleado'),
(3, 'Veterinario'),
(4, 'Cliente');

-- --------------------------------------------------------
-- 2. Tabla: usuarios
-- --------------------------------------------------------
DROP TABLE IF EXISTS `usuarios`;
CREATE TABLE `usuarios` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(255) NOT NULL,
  `telefono` VARCHAR(20) NOT NULL,
  `email` VARCHAR(255) NOT NULL,
  `usuario` VARCHAR(100) NOT NULL,
  `contraseña` VARCHAR(255) NOT NULL,
  `idRol` INT DEFAULT 2,
  `fecha_registro` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_usuarios_email` (`email`),
  UNIQUE KEY `uk_usuarios_usuario` (`usuario`),
  KEY `fk_usuarios_roles` (`idRol`),
  CONSTRAINT `fk_usuarios_roles` FOREIGN KEY (`idRol`) REFERENCES `roles` (`id_rol`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Usuarios iniciales con contraseñas encriptadas con Bcrypt (Salt 10)
-- admin123, vet123, empleado123, cliente123
INSERT INTO `usuarios` (`id`, `nombre`, `email`, `usuario`, `contraseña`, `idRol`, `fecha_registro`, `activo`) VALUES
(1, 'Administrador Principal', 'admin@sigepor.com', 'admin', '$2a$10$VfO8qri6CKCbwszTGYd8.ewEp4DZUOV9DSsMKLjNwf14ty9IT3lmK', 1, NOW(), 1),
(2, 'Carlos Mendoza', 'vet@sigepor.com', 'cmendoza', '$2a$10$UGZ4rGTYxV9FG3GDTPf76ez/IYpHZl/dC5ZbcGNfH8QpSB89G0xXS', 3, NOW(), 1),
(3, 'Operario Juan Pérez', 'operario@sigepor.com', 'jperez', '$2a$10$1YJEauqshonpMs/gCkk3E.jJCj0ONWla5Oz9/dXLJxDLui6165jxS', 2, NOW(), 1),
(4, 'Cliente Porcícola', 'cliente@sigepor.com', 'cliente', '$2a$10$cU80gPB0nR3wIEACs1uvyOoVQTFPwuxdCI9aYaDL63BPXd15kSWKu', 4, NOW(), 1);

-- --------------------------------------------------------
-- 3. Tabla: veterinarios
-- --------------------------------------------------------
DROP TABLE IF EXISTS `veterinarios`;
CREATE TABLE `veterinarios` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(100) NOT NULL,
  `email` VARCHAR(100) NOT NULL,
  `usuario` VARCHAR(50) NOT NULL,
  `contraseña` VARCHAR(255) NOT NULL,
  `fecha_registro` DATE NOT NULL,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_veterinarios_email` (`email`),
  UNIQUE KEY `uk_veterinarios_usuario` (`usuario`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `veterinarios` (`id`, `nombre`, `email`, `usuario`, `contraseña`, `fecha_registro`, `activo`) VALUES
(1, 'Dr. Carlos Mendoza', 'vet@sigepor.com', 'cmendoza', '$2a$10$UGZ4rGTYxV9FG3GDTPf76ez/IYpHZl/dC5ZbcGNfH8QpSB89G0xXS', CURDATE(), 1);

-- --------------------------------------------------------
-- 4. Tabla: porcinos
-- --------------------------------------------------------
DROP TABLE IF EXISTS `porcinos`;
CREATE TABLE `porcinos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `identificacion` VARCHAR(50) NOT NULL,
  `raza` VARCHAR(50) NOT NULL,
  `peso` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `estado_salud` VARCHAR(50) NOT NULL DEFAULT 'Saludable',
  `fecha_nacimiento` DATE NOT NULL,
  `genero` VARCHAR(20) NOT NULL DEFAULT 'Macho',
  `veterinario_id` INT DEFAULT NULL,
  `fecha_registro` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_porcinos_identificacion` (`identificacion`),
  KEY `fk_porcinos_veterinarios` (`veterinario_id`),
  CONSTRAINT `fk_porcinos_veterinarios` FOREIGN KEY (`veterinario_id`) REFERENCES `veterinarios` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `porcinos` (`id`, `identificacion`, `raza`, `peso`, `estado_salud`, `fecha_nacimiento`, `genero`, `veterinario_id`, `fecha_registro`) VALUES
(1, 'POR-1001', 'Landrace', 85.50, 'Saludable', '2025-08-10', 'Macho', 1, NOW()),
(2, 'POR-1002', 'Yorkshire', 92.00, 'Saludable', '2025-07-15', 'Hembra', 1, NOW()),
(3, 'POR-1003', 'Duroc', 78.20, 'En Tratamiento', '2025-09-01', 'Macho', 1, NOW());

-- --------------------------------------------------------
-- 5. Tabla: eventos_reproductivos
-- --------------------------------------------------------
DROP TABLE IF EXISTS `eventos_reproductivos`;
CREATE TABLE `eventos_reproductivos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `porcino_id` INT NOT NULL,
  `tipo_evento` VARCHAR(50) NOT NULL,
  `fecha_evento` DATE NOT NULL,
  `fecha_probable_parto` DATE DEFAULT NULL,
  `lechones_nacidos` INT DEFAULT 0,
  `observaciones` TEXT,
  PRIMARY KEY (`id`),
  KEY `fk_eventos_porcinos` (`porcino_id`),
  CONSTRAINT `fk_eventos_porcinos` FOREIGN KEY (`porcino_id`) REFERENCES `porcinos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `eventos_reproductivos` (`id`, `porcino_id`, `tipo_evento`, `fecha_evento`, `fecha_probable_parto`, `lechones_nacidos`, `observaciones`) VALUES
(1, 2, 'Inseminación Artificial', '2026-01-10', '2026-05-04', 0, 'Inseminación con semen Duroc de alto rendimiento.');

-- --------------------------------------------------------
-- 6. Tabla: vacunacion
-- --------------------------------------------------------
DROP TABLE IF EXISTS `vacunacion`;
CREATE TABLE `vacunacion` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `porcino_id` INT NOT NULL,
  `nombre_vacuna` VARCHAR(100) NOT NULL,
  `fecha_aplicacion` DATE NOT NULL,
  `estado` VARCHAR(50) NOT NULL DEFAULT 'Aplicada',
  `dosis` DECIMAL(5,2) NOT NULL DEFAULT 2.00,
  `proxima_vacuna_dias` INT DEFAULT 14,
  `notas` TEXT,
  PRIMARY KEY (`id`),
  KEY `fk_vacunacion_porcinos` (`porcino_id`),
  CONSTRAINT `fk_vacunacion_porcinos` FOREIGN KEY (`porcino_id`) REFERENCES `porcinos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `vacunacion` (`id`, `porcino_id`, `nombre_vacuna`, `fecha_aplicacion`, `estado`, `dosis`, `proxima_vacuna_dias`, `notas`) VALUES
(1, 1, 'Peste Porcina Clásica (PPC)', '2026-02-15', 'Aplicada', 2.00, 21, 'Lote VAC-992. Sin efectos adversos.');

-- --------------------------------------------------------
-- 7. Tabla: enfermedades
-- --------------------------------------------------------
DROP TABLE IF EXISTS `enfermedades`;
CREATE TABLE `enfermedades` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `porcino_id` INT NOT NULL,
  `tipo_enfermedad` VARCHAR(100) NOT NULL,
  `fecha_diagnostico` DATE NOT NULL,
  `tratamiento` TEXT NOT NULL,
  `estado` VARCHAR(50) NOT NULL DEFAULT 'En Tratamiento',
  PRIMARY KEY (`id`),
  KEY `fk_enfermedades_porcinos` (`porcino_id`),
  CONSTRAINT `fk_enfermedades_porcinos` FOREIGN KEY (`porcino_id`) REFERENCES `porcinos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `enfermedades` (`id`, `porcino_id`, `tipo_enfermedad`, `fecha_diagnostico`, `tratamiento`, `estado`) VALUES
(1, 3, 'Neumonía Enzoótica', '2026-02-20', 'Tilosina 10mg/kg intramuscular por 5 días.', 'En Tratamiento');

-- --------------------------------------------------------
-- 8. Tabla: alimentacion
-- --------------------------------------------------------
DROP TABLE IF EXISTS `alimentacion`;
CREATE TABLE `alimentacion` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `tipo_alimento` VARCHAR(100) NOT NULL,
  `cantidad` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `fecha_suministro` DATE NOT NULL,
  `proveedor` VARCHAR(100) DEFAULT NULL,
  `corral` VARCHAR(50) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `alimentacion` (`id`, `tipo_alimento`, `cantidad`, `fecha_suministro`, `proveedor`, `corral`) VALUES
(1, 'Concentrado Crecimiento', 250.00, '2026-02-28', 'Agroinsumos del Llano', 'Corral 1'),
(2, 'Concentrado Gestación', 180.00, '2026-03-01', 'Nutripig Colombia', 'Corral 2');

-- --------------------------------------------------------
-- 9. Tabla: corrales
-- --------------------------------------------------------
DROP TABLE IF EXISTS `corrales`;
CREATE TABLE `corrales` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(50) NOT NULL,
  `capacidad` INT NOT NULL DEFAULT 10,
  `tipo_alimentacion` VARCHAR(50) NOT NULL,
  `estado_limpieza` VARCHAR(50) DEFAULT 'Limpio',
  `ubicacion` VARCHAR(100) DEFAULT 'Granja Principal',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_corrales_nombre` (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `corrales` (`id`, `nombre`, `capacidad`, `tipo_alimentacion`, `estado_limpieza`, `ubicacion`) VALUES
(1, 'Corral 1 - Crecimiento', 15, 'Concentrado Crecimiento', 'Limpio', 'Nave A'),
(2, 'Corral 2 - Maternidad', 8, 'Concentrado Lactancia', 'Limpio', 'Nave B');

-- --------------------------------------------------------
-- 10. Tabla: proveedores
-- --------------------------------------------------------
DROP TABLE IF EXISTS `proveedores`;
CREATE TABLE `proveedores` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(100) NOT NULL,
  `telefono` VARCHAR(50) DEFAULT NULL,
  `email` VARCHAR(100) DEFAULT NULL,
  `direccion` VARCHAR(150) DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_proveedores_nombre` (`nombre`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `proveedores` (`id`, `nombre`, `telefono`, `email`, `direccion`) VALUES
(1, 'Agroinsumos del Llano', '3104567890', 'ventas@agroinsumos.com', 'Km 5 Vía Principal'),
(2, 'Nutripig Colombia', '3201234567', 'contacto@nutripig.com', 'Zona Industrial Manzana 4');

-- --------------------------------------------------------
-- 11. Tabla: logs_actividad
-- --------------------------------------------------------
DROP TABLE IF EXISTS `logs_actividad`;
CREATE TABLE `logs_actividad` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `veterinario_id` INT DEFAULT NULL,
  `accion` VARCHAR(255) NOT NULL,
  `descripcion` TEXT,
  `fecha_hora` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `fk_logs_veterinarios` (`veterinario_id`),
  CONSTRAINT `fk_logs_veterinarios` FOREIGN KEY (`veterinario_id`) REFERENCES `veterinarios` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `logs_actividad` (`id`, `veterinario_id`, `accion`, `descripcion`, `fecha_hora`) VALUES
(1, 1, 'Registro Sanitario', 'Aplicación de vacuna PPC y chequeo general del lote 1', NOW()),
(2, 1, 'Diagnóstico Clínico', 'Diagnóstico de neumonía en porcino POR-1003 e inicio de tratamiento', NOW());

-- --------------------------------------------------------
-- 12. Tablas: lotes y lote_porcinos
--     FKs hacia corrales(id) y porcinos(id)
-- --------------------------------------------------------
DROP TABLE IF EXISTS `lote_porcinos`;
DROP TABLE IF EXISTS `lotes`;
CREATE TABLE `lotes` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `codigo` VARCHAR(50) NOT NULL,
  `nombre` VARCHAR(100) NOT NULL,
  `etapa` ENUM('Lactancia', 'Precebo', 'Levante', 'Ceba', 'Reproducción') NOT NULL DEFAULT 'Levante',
  `corral_id` INT DEFAULT NULL,
  `fecha_inicio` DATE NOT NULL,
  `fecha_cierre` DATE DEFAULT NULL,
  `estado` ENUM('Activo', 'Cerrado') NOT NULL DEFAULT 'Activo',
  `notas` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_lotes_codigo` (`codigo`),
  KEY `idx_lotes_corral` (`corral_id`),
  CONSTRAINT `fk_lotes_corrales` FOREIGN KEY (`corral_id`) REFERENCES `corrales` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `lote_porcinos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `lote_id` INT NOT NULL,
  `porcino_id` INT NOT NULL,
  `fecha_ingreso` DATE NOT NULL,
  `fecha_salida` DATE DEFAULT NULL,
  `peso_ingreso` DECIMAL(10,2) DEFAULT NULL,
  `peso_salida` DECIMAL(10,2) DEFAULT NULL,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  KEY `idx_lp_lote` (`lote_id`),
  KEY `idx_lp_porcino_activo` (`porcino_id`, `activo`),
  CONSTRAINT `fk_lp_lote` FOREIGN KEY (`lote_id`) REFERENCES `lotes` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_lp_porcino` FOREIGN KEY (`porcino_id`) REFERENCES `porcinos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------
-- 13. Tabla: pesajes (con UNIQUE por día y carga inicial)
--     FK hacia porcinos(id)
-- --------------------------------------------------------
DROP TABLE IF EXISTS `pesajes`;
CREATE TABLE `pesajes` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `porcino_id` INT NOT NULL,
  `fecha_pesaje` DATE NOT NULL,
  `peso_kg` DECIMAL(10,2) NOT NULL,
  `notas` VARCHAR(255) DEFAULT NULL,
  `registrado_por` INT DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_pesaje_dia` (`porcino_id`, `fecha_pesaje`),
  KEY `idx_pesajes_porcino_fecha` (`porcino_id`, `fecha_pesaje`),
  CONSTRAINT `fk_pesajes_porcino` FOREIGN KEY (`porcino_id`) REFERENCES `porcinos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `pesajes` (`porcino_id`, `fecha_pesaje`, `peso_kg`, `notas`)
SELECT
  `id`,
  COALESCE(DATE(`fecha_registro`), CURDATE()),
  `peso`,
  'Peso inicial migrado desde porcinos'
FROM `porcinos`
WHERE `peso` > 0;

-- --------------------------------------------------------
-- 14. Tabla: ciclos_reproductivos
--     FKs porcino_id y verraco_id hacia porcinos(id)
-- --------------------------------------------------------
DROP TABLE IF EXISTS `ciclos_reproductivos`;
CREATE TABLE `ciclos_reproductivos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `porcino_id` INT NOT NULL,
  `verraco_id` INT DEFAULT NULL,
  `tipo_servicio` ENUM('Monta Natural', 'Inseminación Artificial') NOT NULL DEFAULT 'Inseminación Artificial',
  `fecha_servicio` DATE NOT NULL,
  `fecha_probable_parto` DATE NOT NULL,
  `fecha_parto` DATE DEFAULT NULL,
  `fecha_destete` DATE DEFAULT NULL,
  `nacidos_vivos` INT NOT NULL DEFAULT 0,
  `nacidos_muertos` INT NOT NULL DEFAULT 0,
  `destetados` INT NOT NULL DEFAULT 0,
  `estado` ENUM('Gestante', 'Lactancia', 'Destetada', 'Fallida', 'Cerrado') NOT NULL DEFAULT 'Gestante',
  `observaciones` TEXT DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ciclos_porcino` (`porcino_id`),
  KEY `idx_ciclos_verraco` (`verraco_id`),
  KEY `idx_ciclos_estado_parto` (`estado`, `fecha_probable_parto`),
  CONSTRAINT `fk_ciclos_madre` FOREIGN KEY (`porcino_id`) REFERENCES `porcinos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_ciclos_verraco` FOREIGN KEY (`verraco_id`) REFERENCES `porcinos` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- --------------------------------------------------------
-- 15. Tablas: insumos y movimientos_insumos
--     FK proveedor_id -> proveedores(id)
-- --------------------------------------------------------
DROP TABLE IF EXISTS `movimientos_insumos`;
DROP TABLE IF EXISTS `insumos`;
CREATE TABLE `insumos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `nombre` VARCHAR(100) NOT NULL,
  `categoria` ENUM('Alimento', 'Medicamento', 'Vacuna', 'Suplemento', 'Otro') NOT NULL DEFAULT 'Alimento',
  `unidad_medida` VARCHAR(20) NOT NULL DEFAULT 'kg',
  `stock_actual` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `stock_minimo` DECIMAL(10,2) NOT NULL DEFAULT 50.00,
  `costo_unitario` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `proveedor_id` INT DEFAULT NULL,
  `activo` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_insumos_nombre` (`nombre`),
  KEY `idx_insumos_proveedor` (`proveedor_id`),
  CONSTRAINT `fk_insumos_proveedor` FOREIGN KEY (`proveedor_id`) REFERENCES `proveedores` (`id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `movimientos_insumos` (
  `id` INT NOT NULL AUTO_INCREMENT,
  `insumo_id` INT NOT NULL,
  `tipo` ENUM('Entrada', 'Salida', 'Ajuste') NOT NULL,
  `cantidad` DECIMAL(10,2) NOT NULL,
  `costo_unitario` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `fecha` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `referencia` VARCHAR(150) DEFAULT NULL,
  `usuario_id` INT DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_mov_insumo` (`insumo_id`, `fecha`),
  CONSTRAINT `fk_mov_insumo` FOREIGN KEY (`insumo_id`) REFERENCES `insumos` (`id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO `insumos` (`nombre`, `categoria`, `unidad_medida`, `stock_actual`, `stock_minimo`, `costo_unitario`)
SELECT DISTINCT
  TRIM(`tipo_alimento`),
  'Alimento',
  'kg',
  0.00,
  50.00,
  0.00
FROM `alimentacion`
WHERE `tipo_alimento` IS NOT NULL AND TRIM(`tipo_alimento`) <> '';

-- --------------------------------------------------------
-- 16. Extensión de tabla alimentacion (stock, lotes y costos)
-- --------------------------------------------------------
ALTER TABLE `alimentacion`
  ADD COLUMN `id_insumo` INT DEFAULT NULL,
  ADD COLUMN `id_lote` INT DEFAULT NULL,
  ADD COLUMN `costo_total` DECIMAL(12,2) NOT NULL DEFAULT 0.00,
  ADD INDEX `idx_alim_lote` (`id_lote`),
  ADD INDEX `idx_alim_insumo` (`id_insumo`),
  ADD CONSTRAINT `fk_alim_insumo` FOREIGN KEY (`id_insumo`) REFERENCES `insumos` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_alim_lote` FOREIGN KEY (`id_lote`) REFERENCES `lotes` (`id`) ON DELETE SET NULL ON UPDATE CASCADE;

SET @prev_safe_updates = @@SQL_SAFE_UPDATES;
SET SQL_SAFE_UPDATES = 0;

UPDATE `alimentacion` a
INNER JOIN `insumos` i ON LOWER(TRIM(a.`tipo_alimento`)) = LOWER(TRIM(i.`nombre`))
SET a.`id_insumo` = i.`id`
WHERE a.`id_insumo` IS NULL;

SET SQL_SAFE_UPDATES = @prev_safe_updates;

SET FOREIGN_KEY_CHECKS = 1;

-- --------------------------------------------------------
-- 17. Tablas Multi-Granja (Multi-Tenant) y Suscripciones
-- --------------------------------------------------------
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

INSERT IGNORE INTO `granjas` (`id`, `nombre`, `activa`) VALUES (1, 'Granja Principal', 1);

INSERT IGNORE INTO `suscripciones` (`granja_id`, `plan_id`, `estado`, `fecha_inicio`, `fecha_fin`, `notas`)
SELECT 1, p.`id`, 'activa', CURDATE(), NULL, 'Suscripción interna principal sin vencimiento'
FROM `planes` p
WHERE p.`codigo` = 'interno'
LIMIT 1;

-- ========================================================
-- FIN DEL SCRIPT DEFINITIVO SIGEPOR
-- ========================================================
