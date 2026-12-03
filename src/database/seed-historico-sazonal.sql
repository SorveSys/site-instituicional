-- =====================================================================
-- SEED DE DADOS MOCKADOS PARA A DASHBOARD DE HISTÓRICO SAZONAL
-- Compatível com sorvesys_db (não apaga nem altera dados existentes)
-- =====================================================================
USE sorvesys_db;

-- Garante que todas as praças tenham servidores de exemplo caso não existam
INSERT INTO servidor (tipo, ip, fk_concessionaria)
SELECT 'auditoria', '192.168.1.20', 1
WHERE EXISTS (SELECT 1 FROM concessionaria WHERE id = 1)
  AND NOT EXISTS (SELECT 1 FROM servidor WHERE fk_concessionaria = 1 AND tipo = 'auditoria');

INSERT INTO servidor (tipo, ip, fk_concessionaria)
SELECT 'transito', '10.0.0.51', 2
WHERE EXISTS (SELECT 1 FROM concessionaria WHERE id = 2)
  AND NOT EXISTS (SELECT 1 FROM servidor WHERE fk_concessionaria = 2 AND tipo = 'transito');

INSERT INTO servidor (tipo, ip, fk_concessionaria)
SELECT 'pagamento', '10.0.0.52', 2
WHERE EXISTS (SELECT 1 FROM concessionaria WHERE id = 2)
  AND NOT EXISTS (SELECT 1 FROM servidor WHERE fk_concessionaria = 2 AND tipo = 'pagamento');

INSERT INTO servidor (tipo, ip, fk_concessionaria)
SELECT 'transito', '172.16.10.10', 3
WHERE EXISTS (SELECT 1 FROM concessionaria WHERE id = 3)
  AND NOT EXISTS (SELECT 1 FROM servidor WHERE fk_concessionaria = 3 AND tipo = 'transito');

INSERT INTO servidor (tipo, ip, fk_concessionaria)
SELECT 'pagamento', '172.16.10.15', 3
WHERE EXISTS (SELECT 1 FROM concessionaria WHERE id = 3)
  AND NOT EXISTS (SELECT 1 FROM servidor WHERE fk_concessionaria = 3 AND tipo = 'pagamento');

INSERT INTO servidor (tipo, ip, fk_concessionaria)
SELECT 'auditoria', '172.16.10.20', 3
WHERE EXISTS (SELECT 1 FROM concessionaria WHERE id = 3)
  AND NOT EXISTS (SELECT 1 FROM servidor WHERE fk_concessionaria = 3 AND tipo = 'auditoria');

INSERT INTO servidor (tipo, ip, fk_concessionaria)
SELECT 'transito', '172.16.20.10', 4
WHERE EXISTS (SELECT 1 FROM concessionaria WHERE id = 4)
  AND NOT EXISTS (SELECT 1 FROM servidor WHERE fk_concessionaria = 4 AND tipo = 'transito');

INSERT INTO servidor (tipo, ip, fk_concessionaria)
SELECT 'pagamento', '172.16.20.15', 4
WHERE EXISTS (SELECT 1 FROM concessionaria WHERE id = 4)
  AND NOT EXISTS (SELECT 1 FROM servidor WHERE fk_concessionaria = 4 AND tipo = 'pagamento');

INSERT INTO servidor (tipo, ip, fk_concessionaria)
SELECT 'auditoria', '172.16.20.20', 4
WHERE EXISTS (SELECT 1 FROM concessionaria WHERE id = 4)
  AND NOT EXISTS (SELECT 1 FROM servidor WHERE fk_concessionaria = 4 AND tipo = 'auditoria');

-- Garante configs (CPU=1, RAM=2, Disco=3, Rede=4) para todos os servidores
INSERT INTO config (fk_componente, fk_servidor)
SELECT c.id, s.id
FROM servidor s
CROSS JOIN componente c
WHERE NOT EXISTS (
    SELECT 1 FROM config cfg
    WHERE cfg.fk_servidor = s.id AND cfg.fk_componente = c.id
);

-- Procedure temporária para gerar 12 meses de histórico realista de monitoramento e alertas
DROP PROCEDURE IF EXISTS sp_seed_historico_sazonal;
DELIMITER $$
CREATE PROCEDURE sp_seed_historico_sazonal()
BEGIN
    DECLARE v_done INT DEFAULT 0;
    DECLARE v_srv_id INT;
    DECLARE v_conc_id INT;
    DECLARE v_srv_tipo VARCHAR(100);
    DECLARE v_mes_offset INT;
    DECLARE v_dt_base DATETIME;
    DECLARE v_cfg_cpu INT;
    DECLARE v_cfg_ram INT;
    DECLARE v_cfg_disco INT;
    DECLARE v_cfg_rede INT;
    DECLARE v_qtd_mod INT;
    DECLARE v_qtd_crit INT;
    DECLARE v_i INT;
    DECLARE v_dt_evento DATETIME;
    DECLARE v_duracao_min INT;
    DECLARE v_reg_id INT;

    DECLARE cur_srv CURSOR FOR
        SELECT id, fk_concessionaria, tipo FROM servidor ORDER BY id ASC;
    DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;

    -- Evita duplicar se já houver histórico sazonal resolvido em múltiplos meses
    IF (SELECT COUNT(DISTINCT DATE_FORMAT(rm.dt_hora, '%Y-%m'))
        FROM alerta a
        JOIN registro_monitoramento rm ON a.fk_registro = rm.id
        WHERE a.status = 'Resolvido') >= 6 THEN
        SET v_done = 1;
    END IF;

    OPEN cur_srv;
    read_loop: LOOP
        FETCH cur_srv INTO v_srv_id, v_conc_id, v_srv_tipo;
        IF v_done = 1 THEN
            LEAVE read_loop;
        END IF;

        SELECT id INTO v_cfg_cpu FROM config WHERE fk_servidor = v_srv_id AND fk_componente = 1 LIMIT 1;
        SELECT id INTO v_cfg_ram FROM config WHERE fk_servidor = v_srv_id AND fk_componente = 2 LIMIT 1;
        SELECT id INTO v_cfg_disco FROM config WHERE fk_servidor = v_srv_id AND fk_componente = 3 LIMIT 1;
        SELECT id INTO v_cfg_rede FROM config WHERE fk_servidor = v_srv_id AND fk_componente = 4 LIMIT 1;

        SET v_mes_offset = 11;
        WHILE v_mes_offset >= 0 DO
            SET v_dt_base = DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01 09:00:00'), INTERVAL v_mes_offset MONTH);

            -- Curva diferenciada por papel do servidor para refletir gargalo real, moderado e normal
            IF v_srv_tipo = 'pagamento' THEN
                -- Gargalo com picos acentuados em Julho (offset 5), Novembro (offset 1) e Dezembro (offset 0)
                CASE v_mes_offset
                    WHEN 11 THEN SET v_qtd_mod = 14; SET v_qtd_crit = 5;
                    WHEN 10 THEN SET v_qtd_mod = 15; SET v_qtd_crit = 6;
                    WHEN 9  THEN SET v_qtd_mod = 16; SET v_qtd_crit = 7;
                    WHEN 8  THEN SET v_qtd_mod = 17; SET v_qtd_crit = 7;
                    WHEN 7  THEN SET v_qtd_mod = 16; SET v_qtd_crit = 6;
                    WHEN 6  THEN SET v_qtd_mod = 18; SET v_qtd_crit = 8;
                    WHEN 5  THEN SET v_qtd_mod = 26; SET v_qtd_crit = 16;
                    WHEN 4  THEN SET v_qtd_mod = 15; SET v_qtd_crit = 6;
                    WHEN 3  THEN SET v_qtd_mod = 17; SET v_qtd_crit = 7;
                    WHEN 2  THEN SET v_qtd_mod = 18; SET v_qtd_crit = 8;
                    WHEN 1  THEN SET v_qtd_mod = 25; SET v_qtd_crit = 14;
                    ELSE         SET v_qtd_mod = 36; SET v_qtd_crit = 24;
                END CASE;
                SET v_duracao_min = 90;
            ELSEIF v_srv_tipo = 'transito' THEN
                -- Moderado: estável na maior parte do ano com 1 pico claro em Julho (offset 5)
                CASE v_mes_offset
                    WHEN 11 THEN SET v_qtd_mod = 10; SET v_qtd_crit = 2;
                    WHEN 10 THEN SET v_qtd_mod = 11; SET v_qtd_crit = 2;
                    WHEN 9  THEN SET v_qtd_mod = 11; SET v_qtd_crit = 3;
                    WHEN 8  THEN SET v_qtd_mod = 12; SET v_qtd_crit = 3;
                    WHEN 7  THEN SET v_qtd_mod = 11; SET v_qtd_crit = 2;
                    WHEN 6  THEN SET v_qtd_mod = 12; SET v_qtd_crit = 3;
                    WHEN 5  THEN SET v_qtd_mod = 20; SET v_qtd_crit = 9;
                    WHEN 4  THEN SET v_qtd_mod = 11; SET v_qtd_crit = 2;
                    WHEN 3  THEN SET v_qtd_mod = 12; SET v_qtd_crit = 3;
                    WHEN 2  THEN SET v_qtd_mod = 12; SET v_qtd_crit = 3;
                    WHEN 1  THEN SET v_qtd_mod = 13; SET v_qtd_crit = 3;
                    ELSE         SET v_qtd_mod = 14; SET v_qtd_crit = 3;
                END CASE;
                SET v_duracao_min = 45;
            ELSE
                -- Auditoria: operação normal e estável (0 meses críticos)
                CASE v_mes_offset
                    WHEN 11 THEN SET v_qtd_mod = 5; SET v_qtd_crit = 0;
                    WHEN 10 THEN SET v_qtd_mod = 5; SET v_qtd_crit = 1;
                    WHEN 9  THEN SET v_qtd_mod = 6; SET v_qtd_crit = 0;
                    WHEN 8  THEN SET v_qtd_mod = 6; SET v_qtd_crit = 1;
                    WHEN 7  THEN SET v_qtd_mod = 5; SET v_qtd_crit = 0;
                    WHEN 6  THEN SET v_qtd_mod = 6; SET v_qtd_crit = 0;
                    WHEN 5  THEN SET v_qtd_mod = 6; SET v_qtd_crit = 1;
                    WHEN 4  THEN SET v_qtd_mod = 5; SET v_qtd_crit = 0;
                    WHEN 3  THEN SET v_qtd_mod = 6; SET v_qtd_crit = 0;
                    WHEN 2  THEN SET v_qtd_mod = 6; SET v_qtd_crit = 1;
                    WHEN 1  THEN SET v_qtd_mod = 6; SET v_qtd_crit = 0;
                    ELSE         SET v_qtd_mod = 6; SET v_qtd_crit = 1;
                END CASE;
                SET v_duracao_min = 30;
            END IF;

            -- Leituras de conectividade (SLA) no mês
            SET v_i = 1;
            WHILE v_i <= 25 DO
                INSERT INTO registro_monitoramento (fk_config, fk_metrica, valor, dt_hora)
                VALUES (
                    v_cfg_rede,
                    7,
                    IF(v_i = 1 AND v_qtd_crit >= 14 AND v_srv_tipo = 'pagamento', 0.00, 1.00),
                    DATE_ADD(v_dt_base, INTERVAL v_i DAY)
                );
                SET v_i = v_i + 1;
            END WHILE;

            -- Alertas moderados históricos (Resolvido)
            SET v_i = 1;
            WHILE v_i <= v_qtd_mod DO
                SET v_dt_evento = DATE_ADD(v_dt_base, INTERVAL ((v_i * 7) MOD 26) DAY);
                SET v_dt_evento = DATE_ADD(v_dt_evento, INTERVAL (v_i MOD 12) HOUR);
                IF v_dt_evento >= NOW() THEN
                    SET v_dt_evento = DATE_SUB(NOW(), INTERVAL (v_i + 2) HOUR);
                END IF;

                IF (v_i MOD 3) = 0 THEN
                    INSERT INTO registro_monitoramento (fk_config, fk_metrica, valor, dt_hora)
                    VALUES (v_cfg_ram, 3, 81.50, v_dt_evento);
                    SET v_reg_id = LAST_INSERT_ID();
                    INSERT INTO alerta (categoria, descricao, status, dt_resolucao, fk_registro)
                    VALUES ('Moderado', 'Alerta Sazonal: Uso da Memoria RAM Moderado', 'Resolvido', DATE_ADD(v_dt_evento, INTERVAL v_duracao_min MINUTE), v_reg_id);
                ELSEIF (v_i MOD 3) = 1 THEN
                    INSERT INTO registro_monitoramento (fk_config, fk_metrica, valor, dt_hora)
                    VALUES (v_cfg_cpu, 2, 79.00, v_dt_evento);
                    SET v_reg_id = LAST_INSERT_ID();
                    INSERT INTO alerta (categoria, descricao, status, dt_resolucao, fk_registro)
                    VALUES ('Moderado', 'Alerta Sazonal: Uso da CPU Moderado', 'Resolvido', DATE_ADD(v_dt_evento, INTERVAL v_duracao_min MINUTE), v_reg_id);
                ELSE
                    INSERT INTO registro_monitoramento (fk_config, fk_metrica, valor, dt_hora)
                    VALUES (v_cfg_rede, 6, 22.40, v_dt_evento);
                    SET v_reg_id = LAST_INSERT_ID();
                    INSERT INTO alerta (categoria, descricao, status, dt_resolucao, fk_registro)
                    VALUES ('Moderado', 'Alerta Sazonal: Latencia de Rede Moderada', 'Resolvido', DATE_ADD(v_dt_evento, INTERVAL v_duracao_min MINUTE), v_reg_id);
                END IF;

                SET v_i = v_i + 1;
            END WHILE;

            -- Alertas críticos históricos (Resolvido)
            SET v_i = 1;
            WHILE v_i <= v_qtd_crit DO
                SET v_dt_evento = DATE_ADD(v_dt_base, INTERVAL ((v_i * 5) MOD 25) DAY);
                SET v_dt_evento = DATE_ADD(v_dt_evento, INTERVAL ((v_i + 3) MOD 14) HOUR);
                IF v_dt_evento >= NOW() THEN
                    SET v_dt_evento = DATE_SUB(NOW(), INTERVAL (v_i + 1) HOUR);
                END IF;

                IF (v_i MOD 2) = 0 THEN
                    INSERT INTO registro_monitoramento (fk_config, fk_metrica, valor, dt_hora)
                    VALUES (v_cfg_cpu, 2, 93.20, v_dt_evento);
                    SET v_reg_id = LAST_INSERT_ID();
                    INSERT INTO alerta (categoria, descricao, status, dt_resolucao, fk_registro)
                    VALUES ('Critico', 'Alerta Sazonal: Sobrecarga de CPU Critica', 'Resolvido', DATE_ADD(v_dt_evento, INTERVAL (v_duracao_min * 2) MINUTE), v_reg_id);
                ELSE
                    INSERT INTO registro_monitoramento (fk_config, fk_metrica, valor, dt_hora)
                    VALUES (v_cfg_disco, 4, 91.80, v_dt_evento);
                    SET v_reg_id = LAST_INSERT_ID();
                    INSERT INTO alerta (categoria, descricao, status, dt_resolucao, fk_registro)
                    VALUES ('Critico', 'Alerta Sazonal: Uso de Disco Critico', 'Resolvido', DATE_ADD(v_dt_evento, INTERVAL (v_duracao_min * 2) MINUTE), v_reg_id);
                END IF;

                SET v_i = v_i + 1;
            END WHILE;

            SET v_mes_offset = v_mes_offset - 1;
        END WHILE;

        -- Leitura atual online recente para manter disponibilidade 24h consistente
        INSERT INTO registro_monitoramento (fk_config, fk_metrica, valor, dt_hora)
        VALUES
            (v_cfg_rede, 7, 1.00, NOW() - INTERVAL 10 MINUTE),
            (v_cfg_cpu, 2, 48.00, NOW() - INTERVAL 10 MINUTE),
            (v_cfg_ram, 3, 62.00, NOW() - INTERVAL 10 MINUTE);
    END LOOP;
    CLOSE cur_srv;
END$$
DELIMITER ;

CALL sp_seed_historico_sazonal();
DROP PROCEDURE IF EXISTS sp_seed_historico_sazonal;
