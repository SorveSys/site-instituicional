var database = require("../database/config");

function buscarConcessionariaPorId(idConcessionaria) {
    var sql = `
        SELECT
            con.id,
            con.nome_praca,
            con.rodovia,
            con.km,
            con.cidade,
            con.uf,
            con.fk_empresa,
            e.nome_fantasia
        FROM concessionaria con
        JOIN empresa e ON con.fk_empresa = e.id
        WHERE con.id = ?
        LIMIT 1;
    `;
    return database.executar(sql, [Number(idConcessionaria)]);
}

function listarServidoresConcessionaria(idConcessionaria) {
    var sql = `
        SELECT
            s.id,
            s.tipo,
            s.ip,
            s.fk_concessionaria,
            COALESCE((
                SELECT rm.valor
                FROM registro_monitoramento rm
                JOIN config cfg ON rm.fk_config = cfg.id
                WHERE cfg.fk_servidor = s.id
                  AND rm.fk_metrica = 7
                ORDER BY rm.dt_hora DESC, rm.id DESC
                LIMIT 1
            ), 1) AS conectividade_atual
        FROM servidor s
        WHERE s.fk_concessionaria = ?
        ORDER BY s.id ASC;
    `;
    return database.executar(sql, [Number(idConcessionaria)]);
}

function listarAlertasMensaisPorServidor(idConcessionaria, dataInicio) {
    var sql = `
        SELECT
            DATE_FORMAT(rm.dt_hora, '%Y-%m') AS mes_chave,
            s.id AS id_servidor,
            s.tipo AS tipo_servidor,
            s.ip AS ip_servidor,
            COUNT(a.id) AS total_alertas,
            SUM(CASE WHEN a.categoria = 'Critico' THEN 1 ELSE 0 END) AS criticos,
            SUM(CASE WHEN a.categoria = 'Moderado' THEN 1 ELSE 0 END) AS moderados,
            ROUND(SUM(
                CASE
                    WHEN a.dt_resolucao IS NOT NULL AND a.dt_resolucao > rm.dt_hora
                        THEN LEAST(12.0, GREATEST(0.5, TIMESTAMPDIFF(MINUTE, rm.dt_hora, a.dt_resolucao) / 60.0))
                    ELSE 1.0
                END
            ), 1) AS horas_saturacao
        FROM alerta a
        JOIN registro_monitoramento rm ON a.fk_registro = rm.id
        JOIN config cfg ON rm.fk_config = cfg.id
        JOIN servidor s ON cfg.fk_servidor = s.id
        WHERE s.fk_concessionaria = ?
          AND a.categoria IN ('Critico', 'Moderado')
          AND rm.dt_hora >= ?
        GROUP BY DATE_FORMAT(rm.dt_hora, '%Y-%m'), s.id, s.tipo, s.ip
        ORDER BY mes_chave ASC, s.id ASC;
    `;
    return database.executar(sql, [Number(idConcessionaria), dataInicio]);
}

function listarComponentesAfetadosPorMes(idConcessionaria, dataInicio) {
    var sql = `
        SELECT
            DATE_FORMAT(rm.dt_hora, '%Y-%m') AS mes_chave,
            comp.nome AS componente,
            COUNT(a.id) AS total_alertas
        FROM alerta a
        JOIN registro_monitoramento rm ON a.fk_registro = rm.id
        JOIN config cfg ON rm.fk_config = cfg.id
        JOIN componente comp ON cfg.fk_componente = comp.id
        JOIN servidor s ON cfg.fk_servidor = s.id
        WHERE s.fk_concessionaria = ?
          AND a.categoria IN ('Critico', 'Moderado')
          AND rm.dt_hora >= ?
        GROUP BY DATE_FORMAT(rm.dt_hora, '%Y-%m'), comp.id, comp.nome
        ORDER BY mes_chave ASC, total_alertas DESC;
    `;
    return database.executar(sql, [Number(idConcessionaria), dataInicio]);
}

function obterSlaPeriodo(idConcessionaria, dataInicio) {
    var sql = `
        SELECT
            COUNT(*) AS total_leituras,
            SUM(CASE WHEN rm.valor >= 1 THEN 1 ELSE 0 END) AS leituras_online
        FROM registro_monitoramento rm
        JOIN config cfg ON rm.fk_config = cfg.id
        JOIN servidor s ON cfg.fk_servidor = s.id
        WHERE s.fk_concessionaria = ?
          AND rm.fk_metrica = 7
          AND rm.dt_hora >= ?;
    `;
    return database.executar(sql, [Number(idConcessionaria), dataInicio]);
}

module.exports = {
    buscarConcessionariaPorId,
    listarServidoresConcessionaria,
    listarAlertasMensaisPorServidor,
    listarComponentesAfetadosPorMes,
    obterSlaPeriodo
};
