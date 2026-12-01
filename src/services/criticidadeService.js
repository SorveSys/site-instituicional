var META_SLA_PADRAO = 99.5;

var PESOS_CRITICIDADE = {
    alertaCritico: 10,
    alertaModerado: 3,
    componenteAfetado: 5,
    servidorOffline: 25
};

function paraNumero(valor, padrao) {
    if (valor === null || valor === undefined || valor === "") {
        return padrao !== undefined ? padrao : 0;
    }
    var n = Number(valor);
    return isNaN(n) ? (padrao !== undefined ? padrao : 0) : n;
}

function montarLinkJira(chaveJira) {
    if (!chaveJira) return null;
    var rawDomain = process.env.JIRA_DOMAIN || "https://sptech-team-ogkh9vns.atlassian.net";
    return rawDomain.replace(/\/+$/, "") + "/browse/" + chaveJira;
}

function avaliarPraca(row) {
    var totalServidores = paraNumero(row.total_servidores, 0);
    var servidoresOffline = paraNumero(row.servidores_offline, 0);
    var alertasCriticos = paraNumero(row.alertas_criticos_ativos, 0);
    var alertasModerados = paraNumero(row.alertas_moderados_ativos, 0);
    var alertasAtivos = alertasCriticos + alertasModerados;
    var componentesAfetados = paraNumero(row.componentes_unicos_afetados, 0);

    var disponibilidade = row.disponibilidade_24h_pct !== null && row.disponibilidade_24h_pct !== undefined
        ? Number(Number(row.disponibilidade_24h_pct).toFixed(2))
        : (totalServidores > 0 && servidoresOffline === 0 ? 100.0 : (totalServidores > 0 ? Number((((totalServidores - servidoresOffline) / totalServidores) * 100).toFixed(2)) : 100.0));

    var score =
        (alertasCriticos * PESOS_CRITICIDADE.alertaCritico) +
        (alertasModerados * PESOS_CRITICIDADE.alertaModerado) +
        (componentesAfetados * PESOS_CRITICIDADE.componenteAfetado) +
        (servidoresOffline * PESOS_CRITICIDADE.servidorOffline);

    var status = "normal";
    var statusLabel = "NORMAL";
    if (servidoresOffline > 0 || alertasCriticos > 0) {
        status = "critico";
        statusLabel = "CRÍTICO";
    } else if (alertasModerados > 0) {
        status = "alerta";
        statusLabel = "ALERTA";
    }

    var chaveJira = row.chave_jira_ativa || null;
    var componentesLista = row.componentes_afetados_lista
        ? String(row.componentes_afetados_lista).split(",").map(function (item) { return item.trim(); }).filter(Boolean)
        : [];

    return {
        id: Number(row.id_concessionaria),
        nome_praca: row.nome_praca || "Praça sem nome",
        rodovia: row.rodovia || "",
        km: row.km !== null && row.km !== undefined ? Number(row.km) : null,
        cidade: row.cidade || "",
        uf: row.uf || "",
        fk_empresa: paraNumero(row.fk_empresa, null),
        nome_fantasia: row.nome_fantasia || "",
        total_servidores: totalServidores,
        servidores_offline: servidoresOffline,
        alertas_criticos: alertasCriticos,
        alertas_moderados: alertasModerados,
        alertas_ativos: alertasAtivos,
        componentes_afetados: componentesAfetados,
        componentes_lista: componentesLista,
        disponibilidade_pct: disponibilidade,
        score_criticidade: score,
        status: status,
        status_label: statusLabel,
        chave_jira: chaveJira,
        link_jira: montarLinkJira(chaveJira)
    };
}

function ordenarRankingPracas(pracas) {
    var ordenadas = pracas.slice().sort(function (a, b) {
        if (b.score_criticidade !== a.score_criticidade) {
            return b.score_criticidade - a.score_criticidade;
        }
        if (b.alertas_criticos !== a.alertas_criticos) {
            return b.alertas_criticos - a.alertas_criticos;
        }
        if (b.alertas_ativos !== a.alertas_ativos) {
            return b.alertas_ativos - a.alertas_ativos;
        }
        if (a.disponibilidade_pct !== b.disponibilidade_pct) {
            return a.disponibilidade_pct - b.disponibilidade_pct;
        }
        return String(a.nome_praca).localeCompare(String(b.nome_praca), "pt-BR");
    });

    return ordenadas.map(function (praca, idx) {
        return Object.assign({}, praca, { posicao: idx + 1 });
    });
}

module.exports = {
    META_SLA_PADRAO,
    PESOS_CRITICIDADE,
    avaliarPraca,
    ordenarRankingPracas,
    montarLinkJira
};
