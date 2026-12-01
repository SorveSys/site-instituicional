var executivaModel = require("../models/executivaModel");
var criticidadeService = require("../services/criticidadeService");

var LETRAS_SEMANA = ["D", "S", "T", "Q", "Q", "S", "S"];

var ROTULO_COMPONENTE = {
    "CPU": "CPU",
    "Disco Rigido": "Disco",
    "Rede": "Rede",
    "Memoria RAM": "Memória RAM"
};

function extrairEscopo(req) {
    var ctx = req.usuarioContexto;
    if (ctx) {
        return {
            fk_empresa: ctx.fk_empresa || null,
            fk_concessionaria: ctx.fk_concessionaria || null
        };
    }

    return {
        fk_empresa: req.query.idEmpresa ? Number(req.query.idEmpresa) : null,
        fk_concessionaria: req.query.idConcessionaria ? Number(req.query.idConcessionaria) : null
    };
}

function formatarIsoDiaLocal(data) {
    var ano = data.getFullYear();
    var mes = String(data.getMonth() + 1).padStart(2, "0");
    var dia = String(data.getDate()).padStart(2, "0");
    return ano + "-" + mes + "-" + dia;
}

function montarSerieIncidentes7Dias(linhas14Dias) {
    var mapaPorDia = {};
    (linhas14Dias || []).forEach(function (row) {
        mapaPorDia[row.dia] = {
            total: Number(row.total) || 0,
            criticos: Number(row.criticos) || 0,
            moderados: Number(row.moderados) || 0
        };
    });

    var hoje = new Date();
    hoje.setHours(12, 0, 0, 0);

    var diasAtuais = [];
    var somaSemanaAtual = 0;
    var somaSemanaAnterior = 0;

    for (var i = 13; i >= 0; i--) {
        var d = new Date(hoje.getTime());
        d.setDate(hoje.getDate() - i);
        var chave = formatarIsoDiaLocal(d);
        var registro = mapaPorDia[chave] || { total: 0, criticos: 0, moderados: 0 };

        if (i < 7) {
            somaSemanaAtual += registro.total;
            diasAtuais.push({
                data: chave,
                label: LETRAS_SEMANA[d.getDay()],
                diaMes: String(d.getDate()).padStart(2, "0") + "/" + String(d.getMonth() + 1).padStart(2, "0"),
                total: registro.total,
                criticos: registro.criticos,
                moderados: registro.moderados
            });
        } else {
            somaSemanaAnterior += registro.total;
        }
    }

    var variacaoPct = 0;
    if (somaSemanaAnterior > 0) {
        variacaoPct = Math.round(((somaSemanaAtual - somaSemanaAnterior) / somaSemanaAnterior) * 100);
    } else if (somaSemanaAtual > 0) {
        variacaoPct = 100;
    }

    return {
        variacaoPct: variacaoPct,
        totalSemanaAtual: somaSemanaAtual,
        totalSemanaAnterior: somaSemanaAnterior,
        dias: diasAtuais
    };
}

function normalizarGargalos(linhas) {
    return (linhas || []).map(function (row) {
        var nomeOriginal = row.componente || "Outro";
        return {
            id_componente: Number(row.id_componente),
            componente: nomeOriginal,
            label: ROTULO_COMPONENTE[nomeOriginal] || nomeOriginal,
            componentes_unicos: Number(row.componentes_unicos) || 0,
            total_alertas: Number(row.total_alertas) || 0
        };
    });
}

function calcularDisponibilidadeConsolidada(linhasDisp24h, pracas) {
    var row = linhasDisp24h && linhasDisp24h[0];
    var totalLeituras = row ? Number(row.total_leituras) || 0 : 0;
    var leiturasOnline = row ? Number(row.leituras_online) || 0 : 0;

    if (totalLeituras > 0) {
        return Number(((leiturasOnline / totalLeituras) * 100).toFixed(2));
    }

    if (!pracas || pracas.length === 0) {
        return 100.0;
    }

    var soma = pracas.reduce(function (acc, p) {
        return acc + Number(p.disponibilidade_pct || 0);
    }, 0);
    return Number((soma / pracas.length).toFixed(2));
}

function obterResumo(req, res) {
    var escopo = extrairEscopo(req);

    Promise.all([
        executivaModel.listarResumoPracas(escopo),
        executivaModel.contarPracasCriticasOntem(escopo),
        executivaModel.listarGargalosHardware(escopo),
        executivaModel.listarIncidentesUltimos14Dias(escopo),
        executivaModel.obterDisponibilidadeGeral24h(escopo)
    ])
        .then(function (resultados) {
            var pracasAvaliadas = (resultados[0] || []).map(criticidadeService.avaliarPraca);
            var ranking = criticidadeService.ordenarRankingPracas(pracasAvaliadas);

            var criticasOntem = resultados[1] && resultados[1][0] ? Number(resultados[1][0].total) || 0 : 0;
            var gargalos = normalizarGargalos(resultados[2]);
            var incidentes7Dias = montarSerieIncidentes7Dias(resultados[3]);
            var disponibilidadePct = calcularDisponibilidadeConsolidada(resultados[4], ranking);

            var pracasCriticas = 0;
            var pracasAlerta = 0;
            var pracasNormal = 0;
            var alertasCriticos = 0;
            var alertasModerados = 0;
            var hardwareAfetadoUnico = 0;

            ranking.forEach(function (p) {
                if (p.status === "critico") pracasCriticas++;
                else if (p.status === "alerta") pracasAlerta++;
                else pracasNormal++;

                alertasCriticos += p.alertas_criticos;
                alertasModerados += p.alertas_moderados;
                hardwareAfetadoUnico += p.componentes_afetados;
            });

            return res.status(200).json({
                kpis: {
                    totalPracas: ranking.length,
                    pracasCriticas: pracasCriticas,
                    pracasCriticasOntem: criticasOntem,
                    deltaCriticasOntem: pracasCriticas - criticasOntem,
                    alertasAtivosTotal: alertasCriticos + alertasModerados,
                    alertasCriticos: alertasCriticos,
                    alertasModerados: alertasModerados,
                    hardwareAfetadoUnico: hardwareAfetadoUnico,
                    disponibilidadePct: disponibilidadePct,
                    metaSlaPct: criticidadeService.META_SLA_PADRAO
                },
                saudePracas: {
                    total: ranking.length,
                    criticas: pracasCriticas,
                    alerta: pracasAlerta,
                    normal: pracasNormal
                },
                gargalosHardware: gargalos,
                incidentes7Dias: incidentes7Dias,
                topPracas: ranking.slice(0, 3),
                totalPracas: ranking.length,
                atualizadoEm: new Date().toISOString()
            });
        })
        .catch(function (erro) {
            console.error("Erro ao carregar resumo executivo:", erro);
            return res.status(500).json({
                mensagem: "Erro ao consultar dados da dashboard executiva.",
                erro: erro.sqlMessage || erro.message
            });
        });
}

function listarRankingCompleto(req, res) {
    var escopo = extrairEscopo(req);
    var filtroStatus = String(req.query.status || "").toLowerCase().trim();
    var filtroRodovia = String(req.query.rodovia || "").toLowerCase().trim();
    var filtroBusca = String(req.query.busca || "").toLowerCase().trim();

    executivaModel.listarResumoPracas(escopo)
        .then(function (linhas) {
            var pracasAvaliadas = (linhas || []).map(criticidadeService.avaliarPraca);
            var rankingCompleto = criticidadeService.ordenarRankingPracas(pracasAvaliadas);

            var filtradas = rankingCompleto.filter(function (p) {
                if (filtroStatus && p.status !== filtroStatus) return false;
                if (filtroRodovia && String(p.rodovia || "").toLowerCase() !== filtroRodovia) return false;
                if (filtroBusca) {
                    var alvo = [p.nome_praca, p.rodovia, p.cidade, p.uf, p.chave_jira || ""].join(" ").toLowerCase();
                    if (alvo.indexOf(filtroBusca) === -1) return false;
                }
                return true;
            });

            var rodoviasUnicas = [];
            rankingCompleto.forEach(function (p) {
                if (p.rodovia && rodoviasUnicas.indexOf(p.rodovia) === -1) {
                    rodoviasUnicas.push(p.rodovia);
                }
            });

            return res.status(200).json({
                pracas: filtradas,
                total: filtradas.length,
                totalGeral: rankingCompleto.length,
                rodovias: rodoviasUnicas.sort(),
                atualizadoEm: new Date().toISOString()
            });
        })
        .catch(function (erro) {
            console.error("Erro ao listar ranking completo de praças:", erro);
            return res.status(500).json({
                mensagem: "Erro ao consultar ranking de praças.",
                erro: erro.sqlMessage || erro.message
            });
        });
}

function obterHistoricoSla(req, res) {
    var escopo = extrairEscopo(req);
    var dias = Number(req.query.dias) || 14;

    Promise.all([
        executivaModel.listarHistoricoSlaDiario(escopo, dias),
        executivaModel.listarResumoPracas(escopo)
    ])
        .then(function (resultados) {
            var serieDiaria = (resultados[0] || []).map(function (row) {
                return {
                    dia: row.dia,
                    label: row.dia_label,
                    total_leituras: Number(row.total_leituras) || 0,
                    leituras_online: Number(row.leituras_online) || 0,
                    disponibilidade_pct: Number(row.disponibilidade_pct) || 0
                };
            });

            var pracas = criticidadeService.ordenarRankingPracas(
                (resultados[1] || []).map(criticidadeService.avaliarPraca)
            );

            return res.status(200).json({
                metaSlaPct: criticidadeService.META_SLA_PADRAO,
                dias: dias,
                serieDiaria: serieDiaria,
                pracas: pracas.map(function (p) {
                    return {
                        id: p.id,
                        nome_praca: p.nome_praca,
                        rodovia: p.rodovia,
                        status: p.status,
                        status_label: p.status_label,
                        disponibilidade_pct: p.disponibilidade_pct,
                        abaixo_meta: p.disponibilidade_pct < criticidadeService.META_SLA_PADRAO
                    };
                }),
                atualizadoEm: new Date().toISOString()
            });
        })
        .catch(function (erro) {
            console.error("Erro ao consultar histórico de SLA:", erro);
            return res.status(500).json({
                mensagem: "Erro ao consultar histórico de SLA.",
                erro: erro.sqlMessage || erro.message
            });
        });
}

module.exports = {
    obterResumo,
    listarRankingCompleto,
    obterHistoricoSla
};
