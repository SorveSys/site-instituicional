const database = require("../database/config");

function montarFiltroEscopo(contexto) {
    if (contexto.fk_concessionaria) {
        return {
            clausula: " AND s.fk_concessionaria = ?",
            valores: [contexto.fk_concessionaria]
        };
    }

    if (contexto.fk_empresa) {
        return {
            clausula: " AND con.fk_empresa = ?",
            valores: [contexto.fk_empresa]
        };
    }

    return {
        clausula: " AND 1 = 0",
        valores: []
    };
}

function listarServidores(contexto) {
    const escopo = montarFiltroEscopo(contexto);

    const instrucaoSql = `
        SELECT
            s.id,
            s.tipo,
            s.ip,
            s.fk_concessionaria,
            con.nome_praca
        FROM servidor s
        JOIN concessionaria con
            ON s.fk_concessionaria = con.id
        WHERE 1 = 1
            ${escopo.clausula}
        ORDER BY s.id ASC;
    `;

    return database.executar(
        instrucaoSql,
        escopo.valores
    );
}

function buscarServidor(idServidor, contexto) {
    const escopo = montarFiltroEscopo(contexto);

    const instrucaoSql = `
        SELECT
            s.id,
            s.tipo,
            s.ip,
            con.nome_praca,
            con.fk_empresa,
            s.fk_concessionaria
        FROM servidor s
        JOIN concessionaria con
            ON s.fk_concessionaria = con.id
        WHERE s.id = ?
            ${escopo.clausula};
    `;

    return database.executar(
        instrucaoSql,
        [idServidor, ...escopo.valores]
    );
}


// ========================================
// REFERÊNCIA TEMPORAL CONSOLIDADA
// ========================================

function buscarReferenciaTemporal(
    idServidor,
    contexto,
    simulacao = false
) {
    const escopo = montarFiltroEscopo(contexto);

    if (!simulacao) {
        const instrucaoSql = `
            SELECT NOW() AS data_referencia
            FROM servidor s
            JOIN concessionaria con
                ON s.fk_concessionaria = con.id
            WHERE s.id = ?
                ${escopo.clausula};
        `;

        return database.executar(
            instrucaoSql,
            [idServidor, ...escopo.valores]
        );
    }

    const instrucaoSql = `
        SELECT
            MAX(rm.dt_hora) AS data_referencia
        FROM registro_monitoramento rm
        JOIN config cfg
            ON rm.fk_config = cfg.id
        JOIN servidor s
            ON cfg.fk_servidor = s.id
        JOIN concessionaria con
            ON s.fk_concessionaria = con.id
        WHERE s.id = ?
            AND rm.fk_metrica IN (1, 2, 3, 4, 5, 6)
            ${escopo.clausula};
    `;

    return database.executar(
        instrucaoSql,
        [idServidor, ...escopo.valores]
    );
}


// ========================================
// CONSULTAR HISTÓRICO
// ========================================

function buscarHistorico(
    idServidor,
    idMetrica,
    contexto,
    simulacao = false,
    dataReferencia = null
) {
    const escopo = montarFiltroEscopo(contexto);

    let referenciaTemporal;
    let valores = [];

    if (dataReferencia !== null) {

        referenciaTemporal = "CAST(? AS DATETIME)";

        valores.push(dataReferencia);

    } else if (simulacao) {

        referenciaTemporal = `(
            SELECT MAX(rm2.dt_hora)
            FROM registro_monitoramento rm2
            JOIN config cfg2
                ON rm2.fk_config = cfg2.id
            WHERE cfg2.fk_servidor = ?
                AND rm2.fk_metrica = ?
        )`;

        valores.push(idServidor, idMetrica);

    } else {

        referenciaTemporal = "NOW()";
    }

    const instrucaoSql = `
        SELECT
            rm.id,
            rm.valor,
            rm.dt_hora,
            m.id AS id_metrica,
            m.tipo AS metrica,
            comp.nome AS componente,
            referencia.data_referencia
        FROM registro_monitoramento rm
        JOIN config cfg
            ON rm.fk_config = cfg.id
        JOIN metrica m
            ON rm.fk_metrica = m.id
        JOIN componente comp
            ON cfg.fk_componente = comp.id
        JOIN servidor s
            ON cfg.fk_servidor = s.id
        JOIN concessionaria con
            ON s.fk_concessionaria = con.id
        CROSS JOIN (
            SELECT ${referenciaTemporal} AS data_referencia
        ) AS referencia
        WHERE s.id = ?
            AND m.id = ?
            AND rm.dt_hora >= DATE_SUB(
                referencia.data_referencia,
                INTERVAL 24 HOUR
            )
            AND rm.dt_hora <= referencia.data_referencia
            ${escopo.clausula}
        ORDER BY rm.dt_hora ASC, rm.id ASC;
    `;

    valores.push(idServidor, idMetrica);

    valores = valores.concat(escopo.valores);

    return database.executar(
        instrucaoSql,
        valores
    );
}

module.exports = {
    listarServidores,
    buscarServidor,
    buscarReferenciaTemporal,
    buscarHistorico
};