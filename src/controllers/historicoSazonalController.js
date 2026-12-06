var historicoSazonalModel = require("../models/historicoSazonalModel");
var escopoUsuario = require("../utils/escopoUsuario");

var MESES_CURTOS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
var MESES_COMPLETOS = [
    "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
    "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"
];

var ROTULO_TIPO_SERVIDOR = {
    transito: "Trânsito",
    pagamento: "Pagamento",
    auditoria: "Auditoria"
};

function formatarCodigoServidor(id, tipo) {
    var tipoLimpo = String(tipo || "SRV")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");
    var sufixoId = String(id).padStart(2, "0");
    return "SRV-" + tipoLimpo + "-" + sufixoId;
}

function obterJanelaMeses(qtdMeses) {
    var agora = new Date();
    var anoFim = agora.getFullYear();
    var mesFim = agora.getMonth(); // 0..11

    var lista = [];
    for (var i = qtdMeses - 1; i >= 0; i--) {
        var d = new Date(anoFim, mesFim - i, 1);
        var ano = d.getFullYear();
        var mesIdx = d.getMonth();
        var chave = ano + "-" + String(mesIdx + 1).padStart(2, "0");
        lista.push({
            chave: chave,
            ano: ano,
            mesNumero: mesIdx + 1,
            label: MESES_CURTOS[mesIdx],
            siglaMaiuscula: MESES_CURTOS[mesIdx].toUpperCase(),
            nomeCompleto: MESES_COMPLETOS[mesIdx]
        });
    }

    return {
        dataInicioSql: lista[0].chave + "-01 00:00:00",
        meses: lista
    };
}

function obterHistoricoSazonal(req, res) {
    var idConcessionaria = escopoUsuario.inteiroPositivo(req.query.idConcessionaria);
    if (!idConcessionaria) {
        return res.status(400).json({
            mensagem: "Informe um idConcessionaria válido para consultar o histórico sazonal."
        });
    }

    var mesesParam = Number(req.query.meses);
    var qtdMeses = [3, 6, 12].indexOf(mesesParam) !== -1 ? mesesParam : 12;

    historicoSazonalModel.buscarConcessionariaPorId(idConcessionaria)
        .then(function (linhasConc) {
            if (!linhasConc || linhasConc.length === 0) {
                return res.status(404).json({ mensagem: "Concessionária não encontrada." });
            }

            var concessionaria = linhasConc[0];
            if (!escopoUsuario.concessionariaNoEscopo(req.usuarioContexto, concessionaria)) {
                return res.status(403).json({
                    mensagem: "Você não tem permissão para visualizar o histórico desta concessionária."
                });
            }

            var janela = obterJanelaMeses(qtdMeses);

            return Promise.all([
                historicoSazonalModel.listarServidoresConcessionaria(idConcessionaria),
                historicoSazonalModel.listarAlertasMensaisPorServidor(idConcessionaria, janela.dataInicioSql),
                historicoSazonalModel.listarComponentesAfetadosPorMes(idConcessionaria, janela.dataInicioSql),
                historicoSazonalModel.obterSlaPeriodo(idConcessionaria, janela.dataInicioSql)
            ]).then(function (resultados) {
                var servidoresDb = resultados[0] || [];
                var alertasSrvMes = resultados[1] || [];
                var compMes = resultados[2] || [];
                var slaRows = resultados[3] || [];

                // Mapear componentes por mês
                var mapaComponentesMes = {};
                compMes.forEach(function (row) {
                    if (!mapaComponentesMes[row.mes_chave]) {
                        mapaComponentesMes[row.mes_chave] = [];
                    }
                    mapaComponentesMes[row.mes_chave].push({
                        componente: row.componente,
                        total: Number(row.total_alertas) || 0
                    });
                });

                // Mapear servidores base
                var mapaServidores = {};
                servidoresDb.forEach(function (srv) {
                    var codigo = formatarCodigoServidor(srv.id, srv.tipo);
                    mapaServidores[srv.id] = {
                        id: Number(srv.id),
                        codigo: codigo,
                        tipo: srv.tipo,
                        tipo_label: ROTULO_TIPO_SERVIDOR[srv.tipo] || srv.tipo,
                        ip: srv.ip || "--",
                        online: Number(srv.conectividade_atual) >= 1,
                        total_alertas: 0,
                        moderados: 0,
                        criticos: 0,
                        horas_saturacao: 0,
                        alertas_por_mes: {}
                    };
                });

                // Mapear dados por mês e por servidor
                var mapaMeses = {};
                janela.meses.forEach(function (m) {
                    mapaMeses[m.chave] = {
                        chave: m.chave,
                        ano: m.ano,
                        label: m.label,
                        siglaMaiuscula: m.siglaMaiuscula,
                        nomeCompleto: m.nomeCompleto,
                        total: 0,
                        moderados: 0,
                        criticos: 0,
                        horas_saturacao: 0,
                        por_servidor: []
                    };
                });

                alertasSrvMes.forEach(function (row) {
                    var m = mapaMeses[row.mes_chave];
                    if (!m) return;

                    var total = Number(row.total_alertas) || 0;
                    var crit = Number(row.criticos) || 0;
                    var mod = Number(row.moderados) || 0;
                    var horas = Number(row.horas_saturacao) || 0;

                    m.total += total;
                    m.criticos += crit;
                    m.moderados += mod;
                    m.horas_saturacao = Number((m.horas_saturacao + horas).toFixed(1));

                    var srvInfo = mapaServidores[row.id_servidor];
                    var codigoSrv = srvInfo ? srvInfo.codigo : formatarCodigoServidor(row.id_servidor, row.tipo_servidor);

                    m.por_servidor.push({
                        id: Number(row.id_servidor),
                        codigo: codigoSrv,
                        tipo: row.tipo_servidor,
                        total: total,
                        criticos: crit,
                        moderados: mod,
                        horas_saturacao: horas
                    });

                    if (srvInfo) {
                        srvInfo.total_alertas += total;
                        srvInfo.criticos += crit;
                        srvInfo.moderados += mod;
                        srvInfo.horas_saturacao = Number((srvInfo.horas_saturacao + horas).toFixed(1));
                        srvInfo.alertas_por_mes[row.mes_chave] = total;
                    }
                });

                var totalAlertas = 0;
                var totalModerados = 0;
                var totalCriticos = 0;
                var totalHorasSaturacao = 0;

                janela.meses.forEach(function (m) {
                    var reg = mapaMeses[m.chave];
                    totalAlertas += reg.total;
                    totalModerados += reg.moderados;
                    totalCriticos += reg.criticos;
                    totalHorasSaturacao += reg.horas_saturacao;
                });

                var mediaMensal = qtdMeses > 0 ? totalAlertas / qtdMeses : 0;
                var limiarMensal = Math.round(mediaMensal * 1.2);
                var mediaArredondada = Math.round(mediaMensal);

                // Construir série mensal completa com gargalo e desvio vs média
                var mesMaisCritico = null;
                var serieMensal = janela.meses.map(function (m) {
                    var reg = mapaMeses[m.chave];
                    var variacaoMediaPct = mediaMensal > 0
                        ? Number((((reg.total - mediaMensal) / mediaMensal) * 100).toFixed(1))
                        : 0;

                    var servidoresOrdenados = reg.por_servidor.slice().sort(function (a, b) {
                        if (b.criticos !== a.criticos) return b.criticos - a.criticos;
                        if (b.total !== a.total) return b.total - a.total;
                        return b.horas_saturacao - a.horas_saturacao;
                    });
                    var gargaloMes = servidoresOrdenados.length > 0 ? servidoresOrdenados[0] : null;
                    var componentesMes = mapaComponentesMes[m.chave] || [];

                    var statusMes = "normal";
                    var statusMesLabel = "Normal";
                    if (reg.total > 0 && (reg.total > limiarMensal || variacaoMediaPct > 20)) {
                        statusMes = "critico";
                        statusMesLabel = "Crítico";
                    } else if (reg.total > 0 && (reg.total >= mediaMensal || reg.criticos > 0)) {
                        statusMes = "moderado";
                        statusMesLabel = "Moderado";
                    }

                    var item = {
                        chave: reg.chave,
                        ano: reg.ano,
                        label: reg.label,
                        sigla: reg.siglaMaiuscula,
                        nome_completo: reg.nomeCompleto,
                        total: reg.total,
                        moderados: reg.moderados,
                        criticos: reg.criticos,
                        horas_saturacao: Math.round(reg.horas_saturacao),
                        variacao_media_pct: variacaoMediaPct,
                        acima_limiar: limiarMensal > 0 && reg.total > limiarMensal,
                        status: statusMes,
                        status_label: statusMesLabel,
                        gargalo: gargaloMes ? {
                            id: gargaloMes.id,
                            codigo: gargaloMes.codigo,
                            tipo: gargaloMes.tipo,
                            total: gargaloMes.total,
                            criticos: gargaloMes.criticos
                        } : null,
                        componente_principal: componentesMes.length > 0 ? componentesMes[0].componente : null
                    };

                    if (!mesMaisCritico || item.total > mesMaisCritico.total ||
                        (item.total === mesMaisCritico.total && item.criticos > mesMaisCritico.criticos)) {
                        mesMaisCritico = item;
                    }

                    return item;
                });

                // Calcular SLA no período
                var slaRow = slaRows[0] || {};
                var totalLeituras = Number(slaRow.total_leituras) || 0;
                var leiturasOnline = Number(slaRow.leituras_online) || 0;
                var slaPct = totalLeituras > 0
                    ? Number(((leiturasOnline / totalLeituras) * 100).toFixed(2))
                    : 100.0;

                // Construir comportamento histórico por servidor
                var listaServidores = Object.keys(mapaServidores).map(function (idKey) {
                    return mapaServidores[idKey];
                });

                listaServidores.sort(function (a, b) {
                    if (b.horas_saturacao !== a.horas_saturacao) return b.horas_saturacao - a.horas_saturacao;
                    if (b.criticos !== a.criticos) return b.criticos - a.criticos;
                    return b.total_alertas - a.total_alertas;
                });

                var idServidorGargalo = (listaServidores.length > 0 && listaServidores[0].total_alertas > 0)
                    ? listaServidores[0].id
                    : null;

                var servidoresComportamento = listaServidores.map(function (srv) {
                    var mediaSrv = qtdMeses > 0 ? srv.total_alertas / qtdMeses : 0;
                    var mesesCriticosLista = [];

                    janela.meses.forEach(function (m) {
                        var qtdMes = srv.alertas_por_mes[m.chave] || 0;
                        if (qtdMes > 0 && mediaSrv > 0 && qtdMes > mediaSrv * 1.2) {
                            mesesCriticosLista.push(m.label);
                        }
                    });

                    var isGargalo = srv.id === idServidorGargalo;
                    var statusHist = "normal";
                    var statusHistLabel = "Normal";
                    var ratioCritico = srv.total_alertas > 0 ? (srv.criticos / srv.total_alertas) : 0;

                    if (srv.total_alertas > 0) {
                        if (isGargalo || mesesCriticosLista.length >= 2 || ratioCritico >= 0.35) {
                            statusHist = "critico";
                            statusHistLabel = "Crítico";
                        } else if (mesesCriticosLista.length >= 1 || ratioCritico >= 0.15 || srv.horas_saturacao >= 60) {
                            statusHist = "moderado";
                            statusHistLabel = "Moderado";
                        }
                    }

                    return {
                        id: srv.id,
                        codigo: srv.codigo,
                        tipo: srv.tipo,
                        tipo_label: srv.tipo_label,
                        ip: srv.ip,
                        online: srv.online,
                        is_gargalo: isGargalo,
                        horas_saturacao: Math.round(srv.horas_saturacao),
                        meses_criticos_qtd: mesesCriticosLista.length,
                        meses_criticos_lista: mesesCriticosLista,
                        alertas_totais: srv.total_alertas,
                        moderados: srv.moderados,
                        criticos: srv.criticos,
                        status: statusHist,
                        status_label: statusHistLabel
                    };
                });

                // Reordenar exibição da tabela por ID crescente (ou manter consistência visual: 01, 02, 03)
                servidoresComportamento.sort(function (a, b) {
                    return a.id - b.id;
                });

                var servidorCritico = listaServidores.length > 0 && listaServidores[0].total_alertas > 0
                    ? servidoresComportamento.find(function (s) { return s.id === listaServidores[0].id; })
                    : (servidoresComportamento[0] || null);

                var servidoresOnline = servidoresComportamento.filter(function (s) { return s.online; }).length;

                return res.status(200).json({
                    concessionaria: {
                        id: Number(concessionaria.id),
                        nome_praca: concessionaria.nome_praca,
                        rodovia: concessionaria.rodovia,
                        km: concessionaria.km !== null ? Number(concessionaria.km) : null,
                        cidade: concessionaria.cidade,
                        uf: concessionaria.uf,
                        empresa: concessionaria.nome_fantasia
                    },
                    periodoMeses: qtdMeses,
                    kpis: {
                        totalAlertas: totalAlertas,
                        moderados: totalModerados,
                        criticos: totalCriticos,
                        slaPct: slaPct,
                        saturacaoHoras: Math.round(totalHorasSaturacao),
                        mediaMensal: mediaArredondada,
                        limiarMensal: limiarMensal,
                        mesMaisCritico: mesMaisCritico,
                        servidorCritico: servidorCritico
                    },
                    serieMensal: serieMensal,
                    servidores: servidoresComportamento,
                    operacaoServidores: {
                        total: servidoresComportamento.length,
                        online: servidoresOnline
                    },
                    atualizadoEm: new Date().toISOString()
                });
            });
        })
        .catch(function (erro) {
            console.error("Erro ao consultar histórico sazonal:", erro);
            return res.status(500).json({
                mensagem: "Erro ao consultar histórico sazonal da concessionária.",
                erro: erro.sqlMessage || erro.message
            });
        });
}

module.exports = {
    obterHistoricoSazonal
};
