var idConcessionariaAtual = null;
var periodoMesesAtual = 12;
var dadosHistoricoAtual = null;
var sessaoAtual = null;
var chartDistribuicaoMensal = null;
var indiceMesSelecionado = 0;
var indiceMesPico = 0;
var exportandoRelatorio = false;
var timerFeedback = null;
var feedbackFixoRelatorio = false;

var COR_MODERADO = "#FF8A1E";
var COR_CRITICO = "#DC2626";
var COR_MEDIA = "#94A3B8";
var COR_LIMIAR = "#F59E0B";

var pluginSazonalOverlay = {
    id: "pluginSazonalOverlay",
    beforeDatasetsDraw: function (chart, args, opcoes) {
        if (!opcoes || opcoes.selectedIndex === undefined || opcoes.selectedIndex === null) return;
        var meta = chart.getDatasetMeta(0);
        if (!meta || !meta.data || !meta.data[opcoes.selectedIndex]) return;

        var bar = meta.data[opcoes.selectedIndex];
        var area = chart.chartArea;
        var ctx = chart.ctx;
        if (!area || !bar) return;

        var larguraCaixa = Math.max((bar.width || 28) + 18, 42);
        var x = bar.x - larguraCaixa / 2;
        var y = area.top - 16;
        var h = area.bottom - area.top + 16;

        ctx.save();
        ctx.fillStyle = "rgba(255, 247, 237, 0.55)";
        ctx.strokeStyle = "#F59E0B";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        if (ctx.roundRect) {
            ctx.roundRect(x, y, larguraCaixa, h, 8);
        } else {
            ctx.rect(x, y, larguraCaixa, h);
        }
        ctx.fill();
        ctx.stroke();

        // Badge no topo da coluna selecionada ("PICO" no maior mês, ou sigla do mês selecionado)
        var tagTexto = opcoes.selectedIndex === opcoes.peakIndex ? "PICO" : "MÊS";
        var tagW = tagTexto === "PICO" ? 38 : 34;
        var tagH = 16;
        var tagX = bar.x - tagW / 2;
        var tagY = y - 8;

        ctx.fillStyle = opcoes.selectedIndex === opcoes.peakIndex ? "#D97706" : "#FF9716";
        ctx.beginPath();
        if (ctx.roundRect) {
            ctx.roundRect(tagX, tagY, tagW, tagH, 4);
        } else {
            ctx.rect(tagX, tagY, tagW, tagH);
        }
        ctx.fill();

        ctx.fillStyle = "#FFFFFF";
        ctx.font = "700 9.5px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(tagTexto, bar.x, tagY + tagH / 2 + 0.5);
        ctx.restore();
    },
    afterDatasetsDraw: function (chart, args, opcoes) {
        var ctx = chart.ctx;
        var area = chart.chartArea;
        var yScale = chart.scales.y;
        var xScale = chart.scales.x;
        if (!area || !yScale || !xScale) return;

        // Linhas horizontais tracejadas: Média e Limiar
        function desenharLinhaHorizontal(valor, cor) {
            if (valor === null || valor === undefined || valor <= 0) return;
            var y = yScale.getPixelForValue(valor);
            if (y < area.top || y > area.bottom) return;

            ctx.save();
            ctx.setLineDash([5, 5]);
            ctx.strokeStyle = cor;
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(area.left, y);
            ctx.lineTo(area.right, y);
            ctx.stroke();
            ctx.restore();
        }

        if (opcoes) {
            desenharLinhaHorizontal(opcoes.media, COR_MEDIA);
            desenharLinhaHorizontal(opcoes.limiar, COR_LIMIAR);
        }

        // Totais acima de cada barra empilhada
        var metaMod = chart.getDatasetMeta(0);
        var metaCrit = chart.getDatasetMeta(1);
        var serie = (opcoes && opcoes.serie) || [];

        ctx.save();
        ctx.font = "600 11px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";

        serie.forEach(function (item, i) {
            var elTop = (item.criticos > 0 && metaCrit && metaCrit.data[i])
                ? metaCrit.data[i]
                : (metaMod && metaMod.data[i]);
            if (!elTop) return;

            var ehSelecionado = opcoes && i === opcoes.selectedIndex;
            ctx.fillStyle = ehSelecionado ? "#D97706" : "#64748B";
            ctx.font = (ehSelecionado ? "700" : "600") + " 11px 'JetBrains Mono', monospace";
            ctx.fillText(formatarInteiro(item.total), elTop.x, elTop.y - 5);
        });
        ctx.restore();

        // Pill laranja no label X do mês selecionado
        if (opcoes && opcoes.selectedIndex !== undefined && xScale.ticks && xScale.ticks[opcoes.selectedIndex]) {
            var tickX = xScale.getPixelForTick(opcoes.selectedIndex);
            var tickY = area.bottom + 14;
            var labelTxt = String(xScale.ticks[opcoes.selectedIndex].label || "");

            ctx.save();
            ctx.fillStyle = "#FF8A1E";
            ctx.beginPath();
            if (ctx.roundRect) {
                ctx.roundRect(tickX - 18, tickY - 9, 36, 18, 5);
            } else {
                ctx.rect(tickX - 18, tickY - 9, 36, 18);
            }
            ctx.fill();

            ctx.fillStyle = "#FFFFFF";
            ctx.font = "700 11px 'Inter', sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(labelTxt, tickX, tickY + 0.5);
            ctx.restore();
        }
    }
};

if (typeof Chart !== "undefined") {
    Chart.register(pluginSazonalOverlay);
    Chart.defaults.font.family = "'Inter', sans-serif";
    Chart.defaults.color = "#64748B";
}

function pad2(n) {
    return n < 10 ? "0" + n : String(n);
}

function formatarInteiro(valor) {
    var num = Number(valor) || 0;
    return num.toLocaleString("pt-BR");
}

function formatarPctPtBr(valor, casas) {
    if (valor === null || valor === undefined || isNaN(Number(valor))) return "--";
    return Number(valor).toFixed(casas !== undefined ? casas : 1).replace(".", ",") + "%";
}

function formatarKmPtBr(km) {
    if (km === null || km === undefined || isNaN(Number(km))) return "";
    return "Km " + Number(km).toFixed(1).replace(".", ",").replace(",0", "");
}

function exibirFeedback(mensagem, tipo, opcoes) {
    var box = document.getElementById("sazonal_feedback");
    if (!box) return;

    var cfg = opcoes || {};

    if (timerFeedback) {
        clearTimeout(timerFeedback);
        timerFeedback = null;
    }

    if (!mensagem) {
        if (!cfg.forcar && feedbackFixoRelatorio) {
            return;
        }
        feedbackFixoRelatorio = false;
        box.style.display = "none";
        box.innerHTML = "";
        return;
    }

    feedbackFixoRelatorio = Boolean(cfg.persistirNoRefresh);

    var classeTipo = "";
    if (tipo === "erro" || tipo === "sucesso" || tipo === "info" || tipo === "aviso") {
        classeTipo = " " + tipo;
    }

    box.className = "sazonal-feedback" + classeTipo;
    box.innerHTML =
        "<span>" + escaparHtml(mensagem) + "</span>" +
        '<button type="button" class="sazonal-feedback-close" onclick="fecharFeedback()" aria-label="Fechar aviso">&times;</button>';
    box.style.display = "flex";

    if (cfg.autoFecharMs && cfg.autoFecharMs > 0) {
        timerFeedback = setTimeout(function () {
            fecharFeedback();
        }, cfg.autoFecharMs);
    }
}

function fecharFeedback() {
    exibirFeedback("", null, { forcar: true });
}

function atualizarDataImpressao() {
    var el = document.getElementById("print_data_emissao");
    if (!el) return;
    var dt = new Date();
    el.textContent = "Emitido em " + pad2(dt.getDate()) + "/" + pad2(dt.getMonth() + 1) + "/" +
        dt.getFullYear() + " às " + pad2(dt.getHours()) + ":" + pad2(dt.getMinutes());
}

/* ==================== RENDERIZAÇÃO DE CABEÇALHO E KPIS ==================== */
function renderizarContextoPraca(conc, periodoMeses, operacao) {
    var kmTxt = formatarKmPtBr(conc.km);
    var partesBadge = [conc.nome_praca, conc.rodovia, kmTxt].filter(Boolean);
    document.getElementById("badge_praca_local").textContent = partesBadge.join(" · ");
    document.title = "Histórico Sazonal — " + (conc.nome_praca || "Praça") + " | SorveSys";

    var printSub = document.getElementById("print_subtitulo");
    if (printSub) {
        printSub.textContent = (conc.nome_praca || "") + " (" + (conc.rodovia || "") +
            (kmTxt ? " · " + kmTxt : "") + ") — Janela de " + periodoMeses + " meses";
    }

    var rodapeNoc = document.getElementById("footer_noc_info");
    if (rodapeNoc) {
        rodapeNoc.textContent = "SorveSys NOC · Monitoramento " + (conc.rodovia || conc.nome_praca || "");
    }

    var opTotal = operacao ? Number(operacao.total) || 0 : 0;
    var opOnline = operacao ? Number(operacao.online) || 0 : 0;
    var dot = document.querySelector("#footer_status_op .op-dot");
    var txtOp = document.getElementById("footer_status_txt");
    if (txtOp) {
        if (opTotal === 0) {
            txtOp.textContent = "Nenhum pórtico/servidor cadastrado nesta praça";
            if (dot) dot.classList.add("parcial");
        } else if (opOnline === opTotal) {
            txtOp.textContent = "Todos os pórticos em operação (" + opOnline + "/" + opTotal + ")";
            if (dot) dot.classList.remove("parcial");
        } else {
            txtOp.textContent = opOnline + " de " + opTotal + " pórticos em operação";
            if (dot) dot.classList.add("parcial");
        }
    }
}

function renderizarKpis(kpis, periodoMeses, conc) {
    document.getElementById("kpi_total_alertas").textContent = formatarInteiro(kpis.totalAlertas);
    document.getElementById("kpi_total_moderados").textContent = formatarInteiro(kpis.moderados);
    document.getElementById("kpi_total_criticos").textContent = formatarInteiro(kpis.criticos);
    document.getElementById("kpi_sla_badge").textContent = formatarPctPtBr(kpis.slaPct, 2) + " SLA";

    var tituloSat = periodoMeses === 12 ? "Saturação Anual" : "Saturação (" + periodoMeses + "M)";
    var subSat = periodoMeses === 12
        ? "Consolidado anual em pórticos"
        : "Consolidado de " + periodoMeses + " meses em pórticos";
    document.getElementById("kpi_saturacao_titulo").textContent = tituloSat;
    document.getElementById("kpi_periodo_badge").textContent = periodoMeses + " Meses";
    document.getElementById("kpi_saturacao_horas").textContent = formatarInteiro(kpis.saturacaoHoras);
    document.getElementById("kpi_saturacao_sub").textContent = subSat;

    // KPI 3: Mês Mais Crítico
    var mc = kpis.mesMaisCritico;
    var cardMesCrit = document.getElementById("card_mes_critico");
    cardMesCrit.classList.remove("kpi-destaque-critico", "kpi-destaque-moderado", "kpi-destaque-normal");

    if (mc && mc.total > 0) {
        var deltaPct = Number(mc.variacao_media_pct) || 0;
        var sinal = deltaPct > 0 ? "+" : "";
        document.getElementById("kpi_mes_critico_delta").textContent =
            sinal + deltaPct.toFixed(1).replace(".", ",") + "% média";
        document.getElementById("kpi_mes_critico_total").textContent = formatarInteiro(mc.total);
        document.getElementById("kpi_mes_critico_nome").textContent = String(mc.nome_completo || "").toUpperCase();
        document.getElementById("kpi_mes_critico_crit").textContent = formatarInteiro(mc.criticos);
        document.getElementById("kpi_mes_critico_mod").textContent = formatarInteiro(mc.moderados);
        cardMesCrit.classList.add(mc.criticos > 0 ? "kpi-destaque-critico" : "kpi-destaque-moderado");
    } else {
        document.getElementById("kpi_mes_critico_delta").textContent = "Sem desvios";
        document.getElementById("kpi_mes_critico_total").textContent = "0";
        document.getElementById("kpi_mes_critico_nome").textContent = "NENHUM";
        document.getElementById("kpi_mes_critico_crit").textContent = "0";
        document.getElementById("kpi_mes_critico_mod").textContent = "0";
        cardMesCrit.classList.add("kpi-destaque-normal");
    }

    // KPI 4: Servidor Crítico
    var srv = kpis.servidorCritico;
    var cardSrv = document.getElementById("card_servidor_critico");
    var badgeSrv = document.getElementById("kpi_srv_critico_status");
    cardSrv.classList.remove("kpi-destaque-critico", "kpi-destaque-moderado", "kpi-destaque-normal");
    badgeSrv.classList.remove("critico", "moderado", "normal");

    if (srv) {
        var kmTxt = formatarKmPtBr(conc.km);
        document.getElementById("kpi_srv_critico_nome").textContent = srv.codigo;
        document.getElementById("kpi_srv_critico_sub").textContent =
            (kmTxt ? "Pórtico " + kmTxt + " · " : "") + formatarInteiro(srv.horas_saturacao) + "h saturação";
        badgeSrv.textContent = srv.status_label;
        badgeSrv.classList.add(srv.status);
        cardSrv.classList.add("kpi-destaque-" + srv.status);
    } else {
        document.getElementById("kpi_srv_critico_nome").textContent = "Sem servidores";
        document.getElementById("kpi_srv_critico_sub").textContent = "Cadastre servidores para monitorar";
        badgeSrv.textContent = "Normal";
        badgeSrv.classList.add("normal");
        cardSrv.classList.add("kpi-destaque-normal");
    }
}

/* ==================== GRÁFICO SAZONAL INTERATIVO ==================== */
function selecionarMesNoGrafico(indice) {
    if (!dadosHistoricoAtual || !Array.isArray(dadosHistoricoAtual.serieMensal)) return;
    if (indice < 0 || indice >= dadosHistoricoAtual.serieMensal.length) return;

    indiceMesSelecionado = indice;
    renderizarDetalhesMesSelecionado();

    if (chartDistribuicaoMensal) {
        chartDistribuicaoMensal.options.plugins.pluginSazonalOverlay.selectedIndex = indiceMesSelecionado;
        chartDistribuicaoMensal.update("none");
    }
}

function renderizarDetalhesMesSelecionado() {
    if (!dadosHistoricoAtual || !Array.isArray(dadosHistoricoAtual.serieMensal)) return;
    var mes = dadosHistoricoAtual.serieMensal[indiceMesSelecionado];
    if (!mes) return;

    var conc = dadosHistoricoAtual.concessionaria || {};
    var kmTxt = formatarKmPtBr(conc.km);

    document.getElementById("det_mes_sigla").textContent = mes.sigla || "--";
    document.getElementById("det_mes_titulo").textContent =
        (mes.nome_completo || "") + " " + (mes.ano || "") + " — " + formatarInteiro(mes.total) + " Alertas Críticos/Mod.";
    document.getElementById("det_mes_mod").textContent = formatarInteiro(mes.moderados);
    document.getElementById("det_mes_crit").textContent = formatarInteiro(mes.criticos);
    document.getElementById("det_mes_horas").textContent = formatarInteiro(mes.horas_saturacao) + "h saturação";

    var elComp = document.getElementById("det_mes_comp");
    if (elComp) {
        if (mes.componente_principal) {
            elComp.textContent = "Principal: " + mes.componente_principal;
            elComp.style.display = "inline-block";
        } else {
            elComp.style.display = "none";
        }
    }

    var elGargalo = document.getElementById("det_mes_gargalo");
    if (mes.gargalo) {
        elGargalo.textContent = mes.gargalo.codigo + (kmTxt ? " (" + kmTxt + ")" : "");
    } else {
        elGargalo.textContent = "Sem gargalo registrado";
    }

    var elVariacao = document.getElementById("det_mes_variacao");
    elVariacao.classList.remove("critico", "moderado", "normal", "neutro");
    if (mes.total === 0) {
        elVariacao.classList.add("neutro");
        elVariacao.textContent = "Sem alertas";
    } else {
        var delta = Number(mes.variacao_media_pct) || 0;
        var sinal = delta > 0 ? "+" : "";
        elVariacao.classList.add(mes.status || "normal");
        elVariacao.textContent = (mes.status_label || "Normal") + " (" + sinal + delta.toFixed(1).replace(".", ",") + "% média)";
    }
}

function renderizarGraficoMensal(dados, animar) {
    var serie = Array.isArray(dados.serieMensal) ? dados.serieMensal : [];
    var kpis = dados.kpis || {};
    var media = Number(kpis.mediaMensal) || 0;
    var limiar = Number(kpis.limiarMensal) || 0;

    document.getElementById("leg_media_txt").textContent = "Média (" + formatarInteiro(media) + ")";
    document.getElementById("leg_limiar_txt").textContent = "Limiar (" + formatarInteiro(limiar) + ")";

    // Encontrar o índice do pico no período atual
    indiceMesPico = 0;
    serie.forEach(function (m, idx) {
        var atual = serie[indiceMesPico];
        if (m.total > atual.total || (m.total === atual.total && m.criticos > atual.criticos)) {
            indiceMesPico = idx;
        }
    });
    indiceMesSelecionado = indiceMesPico;
    renderizarDetalhesMesSelecionado();

    var canvas = document.getElementById("grafico_distribuicao_mensal");
    if (!canvas || typeof Chart === "undefined") return;

    if (chartDistribuicaoMensal) {
        chartDistribuicaoMensal.destroy();
        chartDistribuicaoMensal = null;
    }

    var labels = serie.map(function (m) { return m.label; });
    var dadosModerados = serie.map(function (m) { return m.moderados; });
    var dadosCriticos = serie.map(function (m) { return m.criticos; });
    var maiorValor = Math.max.apply(null, [10, limiar].concat(serie.map(function (m) { return m.total; })));

    chartDistribuicaoMensal = new Chart(canvas, {
        type: "bar",
        data: {
            labels: labels,
            datasets: [
                {
                    label: "Moderado",
                    data: dadosModerados,
                    backgroundColor: COR_MODERADO,
                    borderRadius: function (ctx) {
                        var item = serie[ctx.dataIndex];
                        return (item && item.criticos === 0) ? { topLeft: 4, topRight: 4 } : 0;
                    },
                    borderSkipped: false,
                    maxBarThickness: 36
                },
                {
                    label: "Crítico",
                    data: dadosCriticos,
                    backgroundColor: COR_CRITICO,
                    borderRadius: { topLeft: 4, topRight: 4 },
                    borderSkipped: false,
                    maxBarThickness: 36
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: {
                padding: { top: 28, right: 8, left: 4, bottom: 4 }
            },
            animation: { duration: animar ? 500 : 0 },
            interaction: {
                mode: "index",
                intersect: false
            },
            onHover: function (event, elements) {
                var target = event && event.native && event.native.target;
                if (target) {
                    target.style.cursor = elements && elements.length > 0 ? "pointer" : "default";
                }
            },
            onClick: function (event, elements) {
                if (elements && elements.length > 0) {
                    selecionarMesNoGrafico(elements[0].index);
                }
            },
            scales: {
                x: {
                    stacked: true,
                    grid: { display: false },
                    border: { color: "#E2E8F0" },
                    ticks: {
                        padding: 8,
                        font: { size: 11.5, weight: "600" },
                        color: "#64748B"
                    }
                },
                y: {
                    stacked: true,
                    beginAtZero: true,
                    suggestedMax: Math.ceil(maiorValor * 1.15),
                    grid: { color: "#F1F5F9" },
                    border: { display: false },
                    ticks: {
                        precision: 0,
                        maxTicksLimit: 6,
                        font: { size: 11, family: "'JetBrains Mono', monospace" },
                        color: "#94A3B8"
                    }
                }
            },
            plugins: {
                legend: { display: false },
                pluginSazonalOverlay: {
                    selectedIndex: indiceMesSelecionado,
                    peakIndex: indiceMesPico,
                    media: media,
                    limiar: limiar,
                    serie: serie
                },
                tooltip: {
                    backgroundColor: "#0B1324",
                    titleFont: { family: "'Inter', sans-serif", size: 12.5, weight: "700" },
                    bodyFont: { family: "'JetBrains Mono', monospace", size: 11.5 },
                    padding: 10,
                    callbacks: {
                        title: function (items) {
                            var idx = items[0] ? items[0].dataIndex : 0;
                            var m = serie[idx];
                            return m ? m.nome_completo + " " + m.ano + " (clique para fixar)" : "";
                        },
                        afterBody: function (items) {
                            var idx = items[0] ? items[0].dataIndex : 0;
                            var m = serie[idx];
                            if (!m) return [];
                            var linhas = ["Total: " + formatarInteiro(m.total) + " alertas", "Saturação: " + m.horas_saturacao + "h"];
                            if (m.gargalo) linhas.push("Gargalo: " + m.gargalo.codigo);
                            return linhas;
                        }
                    }
                }
            }
        }
    });
}

/* ==================== TABELA: COMPORTAMENTO HISTÓRICO DOS SERVIDORES ==================== */
function renderizarTabelaServidores(servidores, periodoMeses) {
    document.getElementById("tbl_badge_consolidado").textContent = "Consolidado " + periodoMeses + " Meses";
    document.getElementById("tbl_metricas_label").textContent = "Métricas Acumuladas nos " + periodoMeses + " Meses";

    var tbody = document.getElementById("corpo_tabela_servidores");
    if (!tbody) return;

    if (!Array.isArray(servidores) || servidores.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="tabela-vazia">Nenhum servidor vinculado a esta concessionária.</td></tr>';
        return;
    }

    tbody.innerHTML = servidores.map(function (srv) {
        var trClasse = srv.is_gargalo ? ' class="linha-gargalo"' : "";
        var badgeGargalo = srv.is_gargalo ? '<span class="badge-gargalo">Gargalo</span>' : "";

        var mesesCriticosTxt = srv.meses_criticos_qtd === 0
            ? "0 meses"
            : srv.meses_criticos_qtd + (srv.meses_criticos_qtd === 1 ? " mês" : " meses") +
            " (" + escaparHtml(srv.meses_criticos_lista.join(", ")) + ")";

        var mesesCritClasse = srv.meses_criticos_qtd > 0 ? "meses-crit-txt alerta" : "meses-crit-txt";

        return (
            "<tr" + trClasse + ">" +
            "<td>" +
            '<span class="srv-codigo-cell">' + escaparHtml(srv.codigo) + badgeGargalo + "</span>" +
            '<span class="srv-sub-ip">' + escaparHtml(srv.tipo_label) + " · IP " + escaparHtml(srv.ip) + "</span>" +
            "</td>" +
            '<td><span class="sat-texto ' + escaparHtml(srv.status) + '">' + formatarInteiro(srv.horas_saturacao) + "h em saturação</span></td>" +
            '<td><span class="' + mesesCritClasse + '">' + mesesCriticosTxt + "</span></td>" +
            '<td><strong class="mono">' + formatarInteiro(srv.alertas_totais) + "</strong> alertas</td>" +
            "<td>" +
            '<span class="dist-alertas-cell">' +
            '<span class="txt-mod">' + formatarInteiro(srv.moderados) + " Moderados</span>" +
            '<span class="txt-crit">' + formatarInteiro(srv.criticos) + " Críticos</span>" +
            "</span>" +
            "</td>" +
            '<td class="col-status"><span class="status-hist-pill ' + escaparHtml(srv.status) + '">' +
            escaparHtml(srv.status_label) +
            "</span></td>" +
            "</tr>"
        );
    }).join("");
}

/* ==================== CARREGAMENTO DA API ==================== */
function atualizarBotoesPeriodo(meses) {
    var botoes = document.querySelectorAll(".periodo-btn");
    botoes.forEach(function (btn) {
        var m = Number(btn.getAttribute("data-meses"));
        btn.classList.toggle("ativo", m === meses);
    });
}

function selecionarPeriodo(meses) {
    if (meses === periodoMesesAtual && dadosHistoricoAtual) return;
    periodoMesesAtual = meses;
    atualizarBotoesPeriodo(meses);
    carregarHistoricoSazonal(true);
}

function carregarHistoricoSazonal(animar) {
    if (!idConcessionariaAtual) return;

    var url = "/monitoramento/executiva/historico-sazonal?idConcessionaria=" +
        encodeURIComponent(idConcessionariaAtual) +
        "&meses=" + encodeURIComponent(periodoMesesAtual);

    apiGerenciamento(url)
        .then(function (dados) {
            dadosHistoricoAtual = dados;
            exibirFeedback("");
            atualizarDataImpressao();
            renderizarContextoPraca(dados.concessionaria || {}, dados.periodoMeses || periodoMesesAtual, dados.operacaoServidores);
            renderizarKpis(dados.kpis || {}, dados.periodoMeses || periodoMesesAtual, dados.concessionaria || {});
            renderizarGraficoMensal(dados, animar);
            renderizarTabelaServidores(dados.servidores || [], dados.periodoMeses || periodoMesesAtual);
        })
        .catch(function (erro) {
            console.error("Erro ao carregar histórico sazonal:", erro);
            exibirFeedback("Não foi possível carregar o histórico sazonal: " + erro.message, "erro");
            document.getElementById("corpo_tabela_servidores").innerHTML =
                '<tr><td colspan="6" class="tabela-vazia">Erro ao consultar o banco de dados: ' + escaparHtml(erro.message) + "</td></tr>";
        });
}

/* ==================== EXPORTAÇÃO PDF / CSV ==================== */
function alternarMenuExportacao(event) {
    if (event) event.stopPropagation();
    var dropdown = document.getElementById("export_dropdown");
    var btn = document.getElementById("btn_exportar_menu");
    if (!dropdown) return;
    var aberto = dropdown.classList.toggle("aberto");
    if (btn) btn.setAttribute("aria-expanded", String(aberto));
}

function definirEstadoExportacao(emAndamento, textoBotao) {
    exportandoRelatorio = emAndamento;
    var btn = document.getElementById("btn_exportar_menu");
    if (!btn) return;

    if (!btn.dataset.htmlOriginal) {
        btn.dataset.htmlOriginal = btn.innerHTML;
    }

    btn.disabled = emAndamento;
    if (emAndamento) {
        btn.innerHTML =
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">' +
                '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 20h16" />' +
            "</svg>" +
            escaparHtml(textoBotao || "Exportando...");
    } else if (btn.dataset.htmlOriginal) {
        btn.innerHTML = btn.dataset.htmlOriginal;
    }
}

function montarContextoEmailSazonal() {
    var d = dadosHistoricoAtual || {};
    var c = d.concessionaria || {};
    var k = d.kpis || {};
    var mc = k.mesMaisCritico;
    var srv = k.servidorCritico;

    return {
        nomePraca: c.nome_praca || "",
        rodovia: c.rodovia || "",
        km: c.km,
        periodoMeses: d.periodoMeses || periodoMesesAtual,
        totalAlertas: k.totalAlertas || 0,
        moderados: k.moderados || 0,
        criticos: k.criticos || 0,
        slaPct: k.slaPct,
        saturacaoHoras: k.saturacaoHoras || 0,
        mesMaisCritico: mc && mc.total > 0 ? (mc.nome_completo + " (" + mc.total + " alertas)") : "Nenhum",
        servidorCritico: srv ? (srv.codigo + " (" + (srv.status_label || "-") + ")") : "Nenhum"
    };
}

function enviarCopiaRelatorioEmail(formato, payloadArquivo) {
    var formatoLabel = String(formato || "").toUpperCase();

    exibirFeedback(
        "Relatório " + formatoLabel + " baixado com sucesso! Enviando cópia automaticamente para o e-mail do grupo...",
        "info",
        { persistirNoRefresh: true }
    );

    var corpo = {
        formato: String(formato || "").toLowerCase(),
        nomeArquivo: payloadArquivo.nomeArquivo,
        contexto: montarContextoEmailSazonal()
    };

    if (corpo.formato === "pdf") {
        corpo.pdfBase64 = payloadArquivo.pdfBase64;
    } else {
        corpo.csvConteudo = payloadArquivo.csvConteudo;
    }

    return apiGerenciamento("/relatorios/historico-sazonal/enviar-email", {
        method: "POST",
        body: JSON.stringify(corpo)
    })
        .then(function (resposta) {
            var destino = resposta && resposta.destinatario ? " (" + resposta.destinatario + ")" : "";
            exibirFeedback(
                "Relatório " + formatoLabel + " baixado localmente e cópia enviada para o e-mail do grupo" + destino + ".",
                "sucesso",
                { persistirNoRefresh: true, autoFecharMs: 12000 }
            );
        })
        .catch(function (erroEnvio) {
            console.error("Erro ao enviar cópia do relatório sazonal por e-mail:", erroEnvio);
            exibirFeedback(
                "Relatório " + formatoLabel + " baixado localmente, mas não foi possível enviar a cópia por e-mail: " +
                (erroEnvio && erroEnvio.message ? erroEnvio.message : "verifique a configuração SMTP."),
                "aviso",
                { persistirNoRefresh: true }
            );
        });
}

function exportarCsv() {
    var dropdown = document.getElementById("export_dropdown");
    if (dropdown) dropdown.classList.remove("aberto");

    if (exportandoRelatorio) return;

    if (!dadosHistoricoAtual) {
        exibirFeedback("Aguarde o carregamento do histórico antes de exportar.", "aviso", { persistirNoRefresh: true });
        return;
    }

    if (!window.HistoricoSazonalRelatorio || typeof window.HistoricoSazonalRelatorio.baixarCsv !== "function") {
        exibirFeedback("Módulo de exportação indisponível. Recarregue a página e tente novamente.", "erro", { persistirNoRefresh: true });
        return;
    }

    definirEstadoExportacao(true, "Gerando CSV...");

    Promise.resolve()
        .then(function () {
            var resultadoCsv = window.HistoricoSazonalRelatorio.baixarCsv(
                dadosHistoricoAtual,
                idConcessionariaAtual,
                periodoMesesAtual
            );
            definirEstadoExportacao(true, "Enviando e-mail...");
            return enviarCopiaRelatorioEmail("csv", resultadoCsv);
        })
        .catch(function (erro) {
            console.error("Erro ao exportar CSV do histórico sazonal:", erro);
            exibirFeedback("Erro ao exportar CSV: " + (erro.message || "tente novamente."), "erro", { persistirNoRefresh: true });
        })
        .finally(function () {
            definirEstadoExportacao(false);
        });
}

function exportarPdf() {
    var dropdown = document.getElementById("export_dropdown");
    if (dropdown) dropdown.classList.remove("aberto");

    if (exportandoRelatorio) return;

    if (!dadosHistoricoAtual) {
        exibirFeedback("Aguarde o carregamento do histórico antes de exportar.", "aviso", { persistirNoRefresh: true });
        return;
    }

    if (!window.HistoricoSazonalRelatorio || typeof window.HistoricoSazonalRelatorio.baixarPdf !== "function") {
        exibirFeedback("Módulo de geração de PDF indisponível. Recarregue a página e tente novamente.", "erro", { persistirNoRefresh: true });
        return;
    }

    atualizarDataImpressao();
    definirEstadoExportacao(true, "Gerando PDF...");

    Promise.resolve()
        .then(function () {
            var resultadoPdf = window.HistoricoSazonalRelatorio.baixarPdf(
                dadosHistoricoAtual,
                idConcessionariaAtual,
                periodoMesesAtual,
                sessaoAtual
            );
            definirEstadoExportacao(true, "Enviando e-mail...");
            return enviarCopiaRelatorioEmail("pdf", resultadoPdf);
        })
        .catch(function (erro) {
            console.error("Erro ao exportar PDF do histórico sazonal:", erro);
            exibirFeedback("Erro ao exportar PDF: " + (erro.message || "tente novamente."), "erro", { persistirNoRefresh: true });
        })
        .finally(function () {
            definirEstadoExportacao(false);
        });
}

document.addEventListener("click", function () {
    var dropdown = document.getElementById("export_dropdown");
    if (dropdown) dropdown.classList.remove("aberto");
});

/* ==================== INICIALIZAÇÃO ==================== */
(function iniciarHistoricoSazonal() {
    var sessao = exigirSessaoGestor();
    if (!sessao) return;
    sessaoAtual = sessao;

    var params = new URLSearchParams(window.location.search);
    var idUrl = params.get("idConcessionaria");
    var mesesUrl = Number(params.get("meses"));
    if ([3, 6, 12].indexOf(mesesUrl) !== -1) {
        periodoMesesAtual = mesesUrl;
        atualizarBotoesPeriodo(periodoMesesAtual);
    }

    if (idUrl && /^\d+$/.test(idUrl)) {
        idConcessionariaAtual = Number(idUrl);
        carregarHistoricoSazonal(true);
        return;
    }

    // Fallback seguro caso acessem sem querystring: busca primeira concessionária do gestor
    apiGerenciamento("/concessionarias/listar")
        .then(function (lista) {
            if (Array.isArray(lista) && lista.length > 0) {
                idConcessionariaAtual = Number(lista[0].id);
                carregarHistoricoSazonal(true);
            } else {
                exibirFeedback("Nenhuma concessionária encontrada para exibir histórico. Retorne ao Overview Executivo.", "erro");
            }
        })
        .catch(function () {
            window.location.replace("dashboard-executiva.html");
        });
})();
