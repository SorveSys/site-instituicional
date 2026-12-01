var database = require("../database/config");

var cacheSuporteStatusAlerta = null;

function possuiColunaStatusAlerta() {
    if (cacheSuporteStatusAlerta !== null) {
        return Promise.resolve(cacheSuporteStatusAlerta);
    }

    var sql = `
        SELECT COUNT(*) AS total
        FROM INFORMATION_SCHEMA.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'alerta'
          AND COLUMN_NAME = 'status';
    `;

    return database.executar(sql)
        .then(function (linhas) {
            cacheSuporteStatusAlerta = Boolean(linhas && linhas[0] && Number(linhas[0].total) > 0);
            return cacheSuporteStatusAlerta;
        })
        .catch(function () {
            cacheSuporteStatusAlerta = false;
            return false;
        });
}

function montarFiltroEscopo(escopo, aliasConcessionaria) {
    var condicoes = [];
    var valores = [];

    if (escopo && escopo.fk_concessionaria) {
        condicoes.push(aliasConcessionaria + ".id = ?");
        valores.push(Number(escopo.fk_concessionaria));
    } else if (escopo && escopo.fk_empresa) {
        condicoes.push(aliasConcessionaria + ".fk_empresa = ?");
        valores.push(Number(escopo.fk_empresa));
    }

    return {
        clausula: condicoes.length > 0 ? " AND " + condicoes.join(" AND ") : "",
        valores: valores
    };
}

function condicaoAlertaAtivo(temColunaStatus, aliasAlerta, aliasRegistro) {
    if (temColunaStatus) {
        return aliasAlerta + ".status = 'Ativo'";
    }
    return `
        ${aliasRegistro}.dt_hora = (
            SELECT MAX(rm_ult.dt_hora)
            FROM registro_monitoramento rm_ult
            WHERE rm_ult.fk_config = ${aliasRegistro}.fk_config
              AND rm_ult.fk_metrica = ${aliasRegistro}.fk_metrica
        )
    `;
}

function listarResumoPracas(escopo) {
    return possuiColunaStatusAlerta().then(function (temStatus) {
        var filtro = montarFiltroEscopo(escopo, "con");
        var condAtivo = condicaoAlertaAtivo(temStatus, "a", "rm");

        var sql = `
            SELECT
                con.id AS id_concessionaria,
                con.nome_praca,
                con.rodovia,
                con.km,
                con.cidade,
                con.uf,
                con.fk_empresa,
                e.nome_fantasia,
                (SELECT COUNT(*)
                 FROM servidor s_cnt
                 WHERE s_cnt.fk_concessionaria = con.id) AS total_servidores,
                (SELECT COUNT(*)
                 FROM servidor s_off
                 WHERE s_off.fk_concessionaria = con.id
                   AND COALESCE((
                       SELECT rm_off.valor
                       FROM registro_monitoramento rm_off
                       JOIN config cfg_off ON rm_off.fk_config = cfg_off.id
                       WHERE cfg_off.fk_servidor = s_off.id
                         AND rm_off.fk_metrica = 7
                       ORDER BY rm_off.dt_hora DESC, rm_off.id DESC
                       LIMIT 1
                   ), 1) = 0) AS servidores_offline,
                (SELECT COUNT(*)
                 FROM alerta a
                 JOIN registro_monitoramento rm ON a.fk_registro = rm.id
                 JOIN config cfg ON rm.fk_config = cfg.id
                 JOIN servidor s ON cfg.fk_servidor = s.id
                 WHERE s.fk_concessionaria = con.id
                   AND a.categoria = 'Critico'
                   AND ${condAtivo}) AS alertas_criticos_ativos,
                (SELECT COUNT(*)
                 FROM alerta a
                 JOIN registro_monitoramento rm ON a.fk_registro = rm.id
                 JOIN config cfg ON rm.fk_config = cfg.id
                 JOIN servidor s ON cfg.fk_servidor = s.id
                 WHERE s.fk_concessionaria = con.id
                   AND a.categoria = 'Moderado'
                   AND ${condAtivo}) AS alertas_moderados_ativos,
                (SELECT COUNT(DISTINCT CONCAT(cfg.fk_servidor, '-', cfg.fk_componente))
                 FROM alerta a
                 JOIN registro_monitoramento rm ON a.fk_registro = rm.id
                 JOIN config cfg ON rm.fk_config = cfg.id
                 JOIN servidor s ON cfg.fk_servidor = s.id
                 WHERE s.fk_concessionaria = con.id
                   AND a.categoria IN ('Critico', 'Moderado')
                   AND ${condAtivo}) AS componentes_unicos_afetados,
                (SELECT GROUP_CONCAT(DISTINCT comp.nome ORDER BY comp.nome SEPARATOR ', ')
                 FROM alerta a
                 JOIN registro_monitoramento rm ON a.fk_registro = rm.id
                 JOIN config cfg ON rm.fk_config = cfg.id
                 JOIN componente comp ON cfg.fk_componente = comp.id
                 JOIN servidor s ON cfg.fk_servidor = s.id
                 WHERE s.fk_concessionaria = con.id
                   AND a.categoria IN ('Critico', 'Moderado')
                   AND ${condAtivo}) AS componentes_afetados_lista,
                (SELECT ch.chave_jira
                 FROM chamado ch
                 JOIN servidor s ON ch.fk_servidor = s.id
                 WHERE s.fk_concessionaria = con.id
                   AND UPPER(ch.status_chamado) NOT IN ('DONE', 'CONCLUÍDO', 'CONCLUIDO', 'FECHADO')
                 ORDER BY ch.dt_abertura DESC, ch.id DESC
                 LIMIT 1) AS chave_jira_ativa,
                (SELECT ROUND(
                    CASE
                        WHEN COUNT(*) = 0 THEN NULL
                        ELSE (SUM(CASE WHEN rm_sla.valor >= 1 THEN 1 ELSE 0 END) / COUNT(*)) * 100
                    END, 2)
                 FROM registro_monitoramento rm_sla
                 JOIN config cfg_sla ON rm_sla.fk_config = cfg_sla.id
                 JOIN servidor s_sla ON cfg_sla.fk_servidor = s_sla.id
                 WHERE s_sla.fk_concessionaria = con.id
                   AND rm_sla.fk_metrica = 7
                   AND rm_sla.dt_hora >= NOW() - INTERVAL 24 HOUR) AS disponibilidade_24h_pct
            FROM concessionaria con
            JOIN empresa e ON con.fk_empresa = e.id
            WHERE 1 = 1 ${filtro.clausula}
            ORDER BY con.id ASC;
        `;

        return database.executar(sql, filtro.valores);
    });
}

function contarPracasCriticasOntem(escopo) {
    var filtro = montarFiltroEscopo(escopo, "con");
    var sql = `
        SELECT COUNT(DISTINCT con.id) AS total
        FROM alerta a
        JOIN registro_monitoramento rm ON a.fk_registro = rm.id
        JOIN config cfg ON rm.fk_config = cfg.id
        JOIN servidor s ON cfg.fk_servidor = s.id
        JOIN concessionaria con ON s.fk_concessionaria = con.id
        WHERE a.categoria = 'Critico'
          AND DATE(rm.dt_hora) = CURDATE() - INTERVAL 1 DAY
          ${filtro.clausula};
    `;

    return database.executar(sql, filtro.valores);
}

function listarGargalosHardware(escopo) {
    return possuiColunaStatusAlerta().then(function (temStatus) {
        var filtro = montarFiltroEscopo(escopo, "con");
        var condAtivo = condicaoAlertaAtivo(temStatus, "a", "rm");

        var sql = `
            SELECT
                comp.id AS id_componente,
                comp.nome AS componente,
                COALESCE(agg.componentes_unicos, 0) AS componentes_unicos,
                COALESCE(agg.total_alertas, 0) AS total_alertas
            FROM componente comp
            LEFT JOIN (
                SELECT
                    cfg.fk_componente,
                    COUNT(DISTINCT CONCAT(cfg.fk_servidor, '-', cfg.fk_componente)) AS componentes_unicos,
                    COUNT(a.id) AS total_alertas
                FROM alerta a
                JOIN registro_monitoramento rm ON a.fk_registro = rm.id
                JOIN config cfg ON rm.fk_config = cfg.id
                JOIN servidor s ON cfg.fk_servidor = s.id
                JOIN concessionaria con ON s.fk_concessionaria = con.id
                WHERE a.categoria IN ('Critico', 'Moderado')
                  AND ${condAtivo}
                  ${filtro.clausula}
                GROUP BY cfg.fk_componente
            ) AS agg ON agg.fk_componente = comp.id
            ORDER BY componentes_unicos DESC, total_alertas DESC, comp.id ASC;
        `;

        return database.executar(sql, filtro.valores);
    });
}

function listarIncidentesUltimos14Dias(escopo) {
    var filtro = montarFiltroEscopo(escopo, "con");
    var sql = `
        SELECT
            DATE_FORMAT(rm.dt_hora, '%Y-%m-%d') AS dia,
            COUNT(*) AS total,
            SUM(CASE WHEN a.categoria = 'Critico' THEN 1 ELSE 0 END) AS criticos,
            SUM(CASE WHEN a.categoria = 'Moderado' THEN 1 ELSE 0 END) AS moderados
        FROM alerta a
        JOIN registro_monitoramento rm ON a.fk_registro = rm.id
        JOIN config cfg ON rm.fk_config = cfg.id
        JOIN servidor s ON cfg.fk_servidor = s.id
        JOIN concessionaria con ON s.fk_concessionaria = con.id
        WHERE a.categoria IN ('Critico', 'Moderado')
          AND rm.dt_hora >= CURDATE() - INTERVAL 13 DAY
          ${filtro.clausula}
        GROUP BY DATE_FORMAT(rm.dt_hora, '%Y-%m-%d')
        ORDER BY dia ASC;
    `;

    return database.executar(sql, filtro.valores);
}

function listarHistoricoSlaDiario(escopo, dias) {
    var janela = Math.min(Math.max(Number(dias) || 14, 7), 90);
    var filtro = montarFiltroEscopo(escopo, "con");
    var valores = [janela - 1].concat(filtro.valores);

    var sql = `
        SELECT
            DATE_FORMAT(rm.dt_hora, '%Y-%m-%d') AS dia,
            DATE_FORMAT(rm.dt_hora, '%d/%m') AS dia_label,
            COUNT(*) AS total_leituras,
            SUM(CASE WHEN rm.valor >= 1 THEN 1 ELSE 0 END) AS leituras_online,
            ROUND((SUM(CASE WHEN rm.valor >= 1 THEN 1 ELSE 0 END) / COUNT(*)) * 100, 2) AS disponibilidade_pct
        FROM registro_monitoramento rm
        JOIN config cfg ON rm.fk_config = cfg.id
        JOIN servidor s ON cfg.fk_servidor = s.id
        JOIN concessionaria con ON s.fk_concessionaria = con.id
        WHERE rm.fk_metrica = 7
          AND rm.dt_hora >= CURDATE() - INTERVAL ? DAY
          ${filtro.clausula}
        GROUP BY DATE_FORMAT(rm.dt_hora, '%Y-%m-%d'), DATE_FORMAT(rm.dt_hora, '%d/%m')
        ORDER BY dia ASC;
    `;

    return database.executar(sql, valores);
}

function obterDisponibilidadeGeral24h(escopo) {
    var filtro = montarFiltroEscopo(escopo, "con");
    var sql = `
        SELECT
            COUNT(*) AS total_leituras,
            SUM(CASE WHEN rm.valor >= 1 THEN 1 ELSE 0 END) AS leituras_online
        FROM registro_monitoramento rm
        JOIN config cfg ON rm.fk_config = cfg.id
        JOIN servidor s ON cfg.fk_servidor = s.id
        JOIN concessionaria con ON s.fk_concessionaria = con.id
        WHERE rm.fk_metrica = 7
          AND rm.dt_hora >= NOW() - INTERVAL 24 HOUR
          ${filtro.clausula};
    `;

    return database.executar(sql, filtro.valores);
}

module.exports = {
    listarResumoPracas,
    contarPracasCriticasOntem,
    listarGargalosHardware,
    listarIncidentesUltimos14Dias,
    listarHistoricoSlaDiario,
    obterDisponibilidadeGeral24h
};
