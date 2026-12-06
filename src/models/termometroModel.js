var database = require("../database/config");

function resolverHorasPeriodo(periodo) {
    switch (periodo) {
        case "6h":
            return 6;
        case "24h":
            return 24;
        case "7d":
            return 168;
        case "1h":
        default:
            return 1;
    }
}

function buscarServidoresComUltimasMedidas(idEmpresa, idServidor, periodo) {
    var horas = resolverHorasPeriodo(periodo);
    var filtroWhere = "WHERE 1=1";
    if (idEmpresa && idEmpresa !== "todas" && !isNaN(Number(idEmpresa))) {
        filtroWhere += ` AND e.id = ${Number(idEmpresa)}`;
    }
    if (idServidor && idServidor !== "todos" && !isNaN(Number(idServidor))) {
        filtroWhere += ` AND s.id = ${Number(idServidor)}`;
    }

    var instrucaoSql = `
        SELECT 
            s.id AS id_servidor,
            s.tipo AS tipo_servidor,
            s.ip,
            con.nome_praca AS praca,
            con.rodovia,
            con.km,
            e.id AS id_empresa,
            e.nome_fantasia AS concessionaria,
            CASE
                WHEN t_atual.dt_hora >= DATE_SUB(NOW(), INTERVAL 2 MINUTE)
                THEN ROUND(t_atual.temp_atual, 1)
                ELSE NULL
            END AS temp_atual,
            CASE
                WHEN c_atual.dt_hora >= DATE_SUB(NOW(), INTERVAL 2 MINUTE)
                THEN ROUND(c_atual.cpu_atual, 1)
                ELSE NULL
            END AS cpu_atual,
            t_atual.dt_hora AS dt_hora_atual,
            ROUND(p_stats.temp_media, 1) AS temp_media_periodo,
            ROUND(p_stats.temp_maxima, 1) AS temp_maxima_periodo,
            ROUND(p_stats.cpu_media, 1) AS cpu_media_periodo,
            ROUND(p_stats.cpu_maxima, 1) AS cpu_maxima_periodo,
            COALESCE(p_stats.qtd_registros, 0) AS qtd_registros_periodo
        FROM servidor s
        JOIN concessionaria con ON s.fk_concessionaria = con.id
        JOIN empresa e ON con.fk_empresa = e.id
        LEFT JOIN (
            SELECT c1.fk_servidor, r1.valor AS temp_atual, r1.dt_hora
            FROM registro_monitoramento r1
            JOIN config c1 ON r1.fk_config = c1.id
            WHERE r1.fk_metrica = 1
              AND r1.id = (
                  SELECT MAX(r_sub.id)
                  FROM registro_monitoramento r_sub
                  JOIN config c_sub ON r_sub.fk_config = c_sub.id
                  WHERE c_sub.fk_servidor = c1.fk_servidor AND r_sub.fk_metrica = 1
              )
        ) t_atual ON t_atual.fk_servidor = s.id
        LEFT JOIN (
            SELECT c2.fk_servidor, r2.valor AS cpu_atual, r2.dt_hora
            FROM registro_monitoramento r2
            JOIN config c2 ON r2.fk_config = c2.id
            WHERE r2.fk_metrica = 2
              AND r2.id = (
                  SELECT MAX(r_sub2.id)
                  FROM registro_monitoramento r_sub2
                  JOIN config c_sub2 ON r_sub2.fk_config = c_sub2.id
                  WHERE c_sub2.fk_servidor = c2.fk_servidor AND r_sub2.fk_metrica = 2
              )
        ) c_atual ON c_atual.fk_servidor = s.id
        LEFT JOIN (
            SELECT 
                cfg.fk_servidor,
                AVG(CASE WHEN rm.fk_metrica = 1 THEN rm.valor END) AS temp_media,
                MAX(CASE WHEN rm.fk_metrica = 1 THEN rm.valor END) AS temp_maxima,
                AVG(CASE WHEN rm.fk_metrica = 2 THEN rm.valor END) AS cpu_media,
                MAX(CASE WHEN rm.fk_metrica = 2 THEN rm.valor END) AS cpu_maxima,
                COUNT(rm.id) AS qtd_registros
            FROM registro_monitoramento rm
            JOIN config cfg ON rm.fk_config = cfg.id
            WHERE rm.fk_metrica IN (1, 2)
              AND rm.dt_hora >= DATE_SUB(NOW(), INTERVAL ${horas} HOUR)
            GROUP BY cfg.fk_servidor
        ) p_stats ON p_stats.fk_servidor = s.id
        ${filtroWhere}
        ORDER BY COALESCE(p_stats.temp_maxima, t_atual.temp_atual) DESC
    `;

    return database.executar(instrucaoSql);
}

function buscarHistoricoMedidas(idServidor, periodo) {
    var horas = resolverHorasPeriodo(periodo);
    var filtroServidor = "";
    if (idServidor && idServidor !== "todos" && !isNaN(Number(idServidor))) {
        filtroServidor = `AND c.fk_servidor = ${Number(idServidor)}`;
    }

    var formatoHora = horas > 24 ? "%d/%m %H:%i" : "%H:%i";

    var instrucaoSql = `
        SELECT 
            DATE_FORMAT(r.dt_hora, '${formatoHora}') AS hora_formatada,
            MIN(r.dt_hora) AS dt_ordem,
            ROUND(AVG(CASE WHEN r.fk_metrica = 1 THEN r.valor END), 1) AS temp_valor,
            ROUND(AVG(CASE WHEN r.fk_metrica = 2 THEN r.valor END), 1) AS cpu_valor
        FROM registro_monitoramento r
        JOIN config c ON r.fk_config = c.id
        JOIN servidor s ON c.fk_servidor = s.id
        WHERE r.fk_metrica IN (1, 2)
          AND r.dt_hora >= DATE_SUB(NOW(), INTERVAL ${horas} HOUR)
          ${filtroServidor}
        GROUP BY DATE_FORMAT(r.dt_hora, '${formatoHora}')
        ORDER BY dt_ordem ASC
        LIMIT 60
    `;

    return database.executar(instrucaoSql);
}

function buscarParesDispersao(idServidor, periodo) {
    var horas = resolverHorasPeriodo(periodo);
    var formatoHora = horas > 24 ? "%d/%m %H:%i" : "%H:%i";

    if (idServidor && idServidor !== "todos" && !isNaN(Number(idServidor))) {
        var instrucaoIndividual = `
            SELECT 
                s.id AS id_servidor,
                s.tipo AS tipo_servidor,
                s.ip,
                con.nome_praca AS praca,
                e.nome_fantasia AS concessionaria,
                DATE_FORMAT(r.dt_hora, '${formatoHora}') AS hora_formatada,
                ROUND(AVG(CASE WHEN r.fk_metrica = 2 THEN r.valor END), 1) AS cpu,
                ROUND(AVG(CASE WHEN r.fk_metrica = 1 THEN r.valor END), 1) AS temperatura
            FROM registro_monitoramento r
            JOIN config c ON r.fk_config = c.id
            JOIN servidor s ON c.fk_servidor = s.id
            JOIN concessionaria con ON s.fk_concessionaria = con.id
            JOIN empresa e ON con.fk_empresa = e.id
            WHERE r.fk_metrica IN (1, 2)
              AND r.dt_hora >= DATE_SUB(NOW(), INTERVAL ${horas} HOUR)
              AND s.id = ${Number(idServidor)}
            GROUP BY s.id, s.tipo, s.ip, con.nome_praca, e.nome_fantasia, DATE_FORMAT(r.dt_hora, '${formatoHora}')
            HAVING cpu IS NOT NULL AND temperatura IS NOT NULL
            ORDER BY MIN(r.dt_hora) DESC
            LIMIT 40
        `;
        return database.executar(instrucaoIndividual);
    }

    var instrucaoFrota = `
        SELECT 
            s.id AS id_servidor,
            s.tipo AS tipo_servidor,
            s.ip,
            con.nome_praca AS praca,
            e.nome_fantasia AS concessionaria,
            ROUND(AVG(CASE WHEN r.fk_metrica = 2 THEN r.valor END), 1) AS cpu,
            ROUND(AVG(CASE WHEN r.fk_metrica = 1 THEN r.valor END), 1) AS temperatura,
            MAX(CASE WHEN r.fk_metrica = 1 THEN r.valor END) AS temp_maxima
        FROM registro_monitoramento r
        JOIN config c ON r.fk_config = c.id
        JOIN servidor s ON c.fk_servidor = s.id
        JOIN concessionaria con ON s.fk_concessionaria = con.id
        JOIN empresa e ON con.fk_empresa = e.id
        WHERE r.fk_metrica IN (1, 2)
          AND r.dt_hora >= DATE_SUB(NOW(), INTERVAL ${horas} HOUR)
        GROUP BY s.id, s.tipo, s.ip, con.nome_praca, e.nome_fantasia
        HAVING cpu IS NOT NULL AND temperatura IS NOT NULL
        ORDER BY temperatura DESC
    `;

    return database.executar(instrucaoFrota);
}

function buscarListaConcessionarias() {
    var instrucaoSql = `SELECT id, nome_praca AS nome FROM concessionaria ORDER BY id ASC`;
    return database.executar(instrucaoSql);
}

function buscarListaServidores() {
    var instrucaoSql = `
        SELECT 
            s.id, 
            s.tipo, 
            s.ip, 
            con.nome_praca AS praca,
            e.nome_fantasia AS concessionaria
        FROM servidor s
        JOIN concessionaria con ON s.fk_concessionaria = con.id
        JOIN empresa e ON con.fk_empresa = e.id
        ORDER BY s.id ASC
    `;
    return database.executar(instrucaoSql);
}

module.exports = {
    resolverHorasPeriodo,
    buscarServidoresComUltimasMedidas,
    buscarHistoricoMedidas,
    buscarParesDispersao,
    buscarListaConcessionarias,
    buscarListaServidores
};
