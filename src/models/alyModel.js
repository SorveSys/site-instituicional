var database = require("../database/config");

function buscarConfigRedeAtiva(fkConfigInformada) {
  if (fkConfigInformada) {
    var sqlEspecifica = `
            SELECT
                cfg.id AS fk_config,
                s.id AS id_servidor,
                CONCAT('Servidor #', s.id) AS nome_servidor,
                s.tipo AS tipo_servidor,
                s.ip AS ip_servidor,
                con.nome_praca,
                e.razao_social,
                (
                    SELECT u.nome
                    FROM usuario u
                    WHERE u.fk_concessionaria = con.id OR u.fk_empresa = e.id
                    ORDER BY u.fk_concessionaria DESC, u.id ASC
                    LIMIT 1
                ) AS nome_usuario
            FROM config cfg
            INNER JOIN servidor s ON s.id = cfg.fk_servidor
            INNER JOIN concessionaria con ON con.id = s.fk_concessionaria
            INNER JOIN empresa e ON e.id = con.fk_empresa
            WHERE cfg.id = ${Number(fkConfigInformada)}
            LIMIT 1;
        `;
    return database.executar(sqlEspecifica);
  }

  var sqlMaisRecente = `
        SELECT
            cfg.id AS fk_config,
            s.id AS id_servidor,
            CONCAT('Servidor #', s.id) AS nome_servidor,
            s.tipo AS tipo_servidor,
            s.ip AS ip_servidor,
            con.nome_praca,
            e.razao_social,
            (
                SELECT u.nome
                FROM usuario u
                WHERE u.fk_concessionaria = con.id OR u.fk_empresa = e.id
                ORDER BY u.fk_concessionaria DESC, u.id ASC
                LIMIT 1
            ) AS nome_usuario
        FROM config cfg
        INNER JOIN servidor s ON s.id = cfg.fk_servidor
        INNER JOIN concessionaria con ON con.id = s.fk_concessionaria
        INNER JOIN empresa e ON e.id = con.fk_empresa
        LEFT JOIN registro_monitoramento rm ON rm.fk_config = cfg.id
        WHERE cfg.fk_componente = 4
        GROUP BY cfg.id, s.id, s.tipo, s.ip, con.id, con.nome_praca, e.id, e.razao_social
        ORDER BY MAX(rm.id) DESC, cfg.id DESC
        LIMIT 1;
    `;
  return database.executar(sqlMaisRecente);
}

function buscarOperadorPorId(idUsuario) {
  var instrucaoSql = `
        SELECT
            u.nome AS nome_usuario,
            p.tipo AS perfil,
            e.nome_fantasia,
            e.razao_social
        FROM usuario AS u
        LEFT JOIN perfil AS p ON u.fk_tipo_usuario = p.id
        LEFT JOIN concessionaria AS con ON u.fk_concessionaria = con.id
        LEFT JOIN empresa AS e ON COALESCE(u.fk_empresa, con.fk_empresa) = e.id
        WHERE u.id = ?
        LIMIT 1;
    `;
  return database.executar(instrucaoSql, [idUsuario]);
}

function buscarRegistros(fkConfig) {
  var condCritico = `
    (r.fk_metrica = 9 AND r.valor >= 50)
    OR (r.fk_metrica = 6 AND r.valor > 20)
    OR (r.fk_metrica = 7 AND r.valor = 0)
    OR (r.fk_metrica = 8 AND r.valor >= 3)
  `;
  var condModerado = `
    (r.fk_metrica = 9 AND r.valor > 0 AND r.valor < 50)
    OR (r.fk_metrica = 6 AND r.valor > 5 AND r.valor <= 20)
    OR (r.fk_metrica = 8 AND r.valor >= 2 AND r.valor < 3)
  `;

  var instrucaoSql = `
        SELECT
            r.id,
            r.fk_config,
            r.fk_metrica,
            m.tipo AS metrica,
            r.valor,
            DATE_FORMAT(r.dt_hora, '%d/%m/%Y %H:%i:%s') AS dt_hora,
            CASE
                WHEN ${condCritico} THEN 1
                ELSE 0
            END AS critico,
            CASE
                WHEN ${condCritico} THEN 'Critico'
                ELSE 'Moderado'
            END AS estado
        FROM registro_monitoramento r
        LEFT JOIN metrica m ON m.id = r.fk_metrica
        WHERE r.fk_config = ${Number(fkConfig)}
          AND ((${condCritico}) OR (${condModerado}))
        ORDER BY r.dt_hora DESC, r.id DESC
        LIMIT 50;
    `;
  return database.executar(instrucaoSql);
}

function buscarSerieMetrica(fkConfig, fkMetrica) {
  var instrucaoSql = `
        SELECT
            DATE_FORMAT(dt_hora, '%H:%i:%s') AS hora,
            valor
        FROM registro_monitoramento
        WHERE fk_config = ${Number(fkConfig)}
          AND fk_metrica = ${Number(fkMetrica)}
          AND valor IS NOT NULL
        ORDER BY dt_hora DESC, id DESC
        LIMIT 20;
    `;
  return database.executar(instrucaoSql);
}

function buscarAlertas(fkConfig) {
  var instrucaoSql = `
        SELECT
            a.id,
            a.categoria,
            a.descricao,
            a.status,
            a.fk_registro,
            s.tipo AS tipo_servidor,
            con.nome_praca AS praca,
            CONCAT('Servidor #', s.id, ' (', s.tipo, ')') AS servidor,
            DATE_FORMAT(r.dt_hora, '%d/%m/%Y %H:%i:%s') AS dt_hora
        FROM alerta a
        INNER JOIN registro_monitoramento r ON r.id = a.fk_registro
        INNER JOIN config cfg ON cfg.id = r.fk_config
        INNER JOIN servidor s ON s.id = cfg.fk_servidor
        INNER JOIN concessionaria con ON con.id = s.fk_concessionaria
        WHERE cfg.id = ${Number(fkConfig)}
        ORDER BY a.id DESC
        LIMIT 20;
    `;
  return database.executar(instrucaoSql);
}

function listarConfigsRede(idEmpresa) {
  var filtroEmpresa = "";
  var params = [];
  if (idEmpresa && Number(idEmpresa) > 0) {
    filtroEmpresa = "AND con.fk_empresa = ?";
    params.push(Number(idEmpresa));
  }

  var instrucaoSql = `
        SELECT
            cfg.id AS fk_config,
            s.id AS id_servidor,
            CONCAT('Servidor #', s.id) AS nome_servidor,
            s.tipo AS tipo_servidor,
            s.ip AS ip_servidor,
            con.nome_praca,
            con.rodovia
        FROM config cfg
        INNER JOIN servidor s ON s.id = cfg.fk_servidor
        INNER JOIN concessionaria con ON con.id = s.fk_concessionaria
        WHERE cfg.fk_componente = 4
          ${filtroEmpresa}
        ORDER BY s.id ASC;
    `;
  return database.executar(instrucaoSql, params);
}

module.exports = {
  buscarConfigRedeAtiva,
  listarConfigsRede,
  buscarOperadorPorId,
  buscarRegistros,
  buscarSerieMetrica,
  buscarAlertas
};