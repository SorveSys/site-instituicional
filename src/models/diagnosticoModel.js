var database = require("../database/config");

/**
 * Model exclusivo para a dashboard secundária de Diagnóstico Estatístico de Servidores.
 * Consulta informações de servidores e metadados para integração com o script Python.
 */

function buscarServidorPorId(idServidor) {
    var instrucaoSql = `
        SELECT 
            s.id AS id_servidor,
            s.tipo AS tipo_servidor,
            s.ip AS ip_servidor,
            s.fk_concessionaria,
            c.nome_praca,
            c.rodovia,
            c.km,
            c.cidade,
            c.uf,
            c.fk_empresa,
            e.nome_fantasia,
            e.razao_social
        FROM servidor AS s
        LEFT JOIN concessionaria AS c ON s.fk_concessionaria = c.id
        LEFT JOIN empresa AS e ON c.fk_empresa = e.id
        WHERE s.id = ?;
    `;
    return database.executar(instrucaoSql, [idServidor]);
}

function buscarIdPorCodigoOuIp(identificador) {
    var texto = String(identificador || "").trim();

    // Compatibilidade com código no padrão SRV-TR01 / SRV-PG02 / SRV-AU03
    var matchCodigo = /^SRV-[A-Z]{2}0*(\d+)$/i.exec(texto);
    if (matchCodigo) {
        var idExtraido = Number(matchCodigo[1]);
        return Promise.resolve([{ id: idExtraido }]);
    }

    var idNumerico = Number(texto);
    if (!isNaN(idNumerico) && Number.isInteger(idNumerico) && idNumerico > 0) {
        return Promise.resolve([{ id: idNumerico }]);
    }

    var instrucaoSql = `
        SELECT id FROM servidor 
        WHERE ip = ?
        LIMIT 1;
    `;
    return database.executar(instrucaoSql, [texto]);
}

function listarServidoresDisponiveis() {
    var instrucaoSql = `
        SELECT 
            s.id AS id_servidor,
            s.tipo AS tipo_servidor,
            s.ip AS ip_servidor,
            s.fk_concessionaria,
            c.nome_praca,
            c.rodovia,
            c.km,
            c.cidade,
            c.uf,
            c.fk_empresa,
            e.nome_fantasia,
            e.razao_social
        FROM servidor AS s
        LEFT JOIN concessionaria AS c ON s.fk_concessionaria = c.id
        LEFT JOIN empresa AS e ON c.fk_empresa = e.id
        ORDER BY s.id ASC;
    `;
    return database.executar(instrucaoSql);
}

function listarServidoresComAlertasRecentes() {
    var instrucaoSql = `
        SELECT 
            s.id AS id_servidor,
            s.tipo AS tipo_servidor,
            s.ip AS ip_servidor,
            s.fk_concessionaria,
            c.nome_praca,
            c.rodovia,
            c.km,
            m.tipo AS metrica,
            comp.nome AS componente,
            a.id AS id_alerta,
            a.categoria,
            r.valor,
            r.dt_hora,
            max_srv.max_dt
        FROM servidor s
        LEFT JOIN concessionaria c ON s.fk_concessionaria = c.id
        INNER JOIN config cfg ON cfg.fk_servidor = s.id
        INNER JOIN componente comp ON comp.id = cfg.fk_componente
        INNER JOIN registro_monitoramento r ON r.fk_config = cfg.id
        INNER JOIN metrica m ON m.id = r.fk_metrica
        INNER JOIN alerta a ON a.fk_registro = r.id
        WHERE LOWER(TRIM(a.categoria)) IN ('critico', 'crítico', 'moderado')
          AND r.dt_hora >= DATE_SUB(NOW(), INTERVAL 30 MINUTE)
          AND r.dt_hora <= NOW()
        ORDER BY s.id, r.dt_hora DESC;
    `;
    return database.executar(instrucaoSql);
}

module.exports = {
    buscarServidorPorId,
    buscarIdPorCodigoOuIp,
    listarServidoresDisponiveis,
    listarServidoresComAlertasRecentes
};
