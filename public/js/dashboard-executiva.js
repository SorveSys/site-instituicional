var dadosResumoAtual = null;
var listaRankingCompleto = [];
var sessaoAtual = null;
var chartSaude = null;
var chartIncidentes7d = null;
var chartHistoricoSla = null;
var carregandoResumo = false;
var exportandoRelatorio = false;
var timerFeedback = null;
var feedbackFixoRelatorio = false;

var COR_CRITICO = "#DC2626";
var COR_ALERTA = "#D97706";
var COR_NORMAL = "#059669";
var COR_LARANJA = "#FF9716";
var COR_AZUL = "#1D4ED8";

var pluginTextoCentroDonut = {
    id: "textoCentroDonut",
    afterDraw: function (chart, args, opcoes) {
        if (!opcoes || opcoes.total === undefined) return;
        var ctx = chart.ctx;
        var a = chart.chartArea;
        if (!a) return;
        var cx = (a.left + a.right) / 2;
        var cy = (a.top + a.bottom) / 2;

        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";

        ctx.font = "700 20px 'Space Grotesk', sans-serif";
        ctx.fillStyle = "#0F172A";
        ctx.fillText(String(opcoes.total), cx, cy - 7);

        ctx.font = "500 10.5px 'Inter', sans-serif";
        ctx.fillStyle = "#64748B";
        ctx.fillText(opcoes.subtitulo || "Total", cx, cy + 10);
        ctx.restore();
    }
};

var pluginLinhaMetaSla = {
    id: "linhaMetaSla",
    afterDatasetsDraw: function (chart, args, opcoes) {
        if (!opcoes || opcoes.valor == null) return;
        var ctx = chart.ctx;
        var a = chart.chartArea;
        var y = chart.scales.y.getPixelForValue(opcoes.valor);
        if (y < a.top || y > a.bottom) return;

        ctx.save();
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = COR_CRITICO;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(a.left, y);
        ctx.lineTo(a.right, y);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(220, 38, 38, 0.12)";
        ctx.fillRect(a.right - 84, y - 18, 84, 16);
        ctx.fillStyle = COR_CRITICO;
        ctx.font = "600 10px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Meta " + Number(opcoes.valor).toFixed(1).replace(".", ",") + "%", a.right - 42, y - 10);
        ctx.restore();
    }
};

if (typeof Chart !== "undefined") {
    Chart.register(pluginTextoCentroDonut, pluginLinhaMetaSla);
    Chart.defaults.font.family = "'JetBrains Mono', monospace";
    Chart.defaults.color = "#64748B";
}

function pad2(n) {
    return n < 10 ? "0" + n : String(n);
}

function formatarPctPtBr(valor, casas) {
    if (valor === null || valor === undefined || isNaN(Number(valor))) return "--";
    return Number(valor).toFixed(casas !== undefined ? casas : 1).replace(".", ",") + "%";
}

function atualizarHoraDisplay(isoData) {
    var dt = isoData ? new Date(isoData) : new Date();
    if (isNaN(dt.getTime())) dt = new Date();
    var horaFmt = pad2(dt.getHours()) + ":" + pad2(dt.getMinutes());
    var el = document.getElementById("hora_atualizado");
    if (el) el.textContent = horaFmt;

    var elPrint = document.getElementById("print_data_emissao");
    if (elPrint) {
        elPrint.textContent = "Emitido em " + pad2(dt.getDate()) + "/" + pad2(dt.getMonth() + 1) + "/" +
            dt.getFullYear() + " às " + horaFmt;
    }
}

function exibirFeedback(mensagem, tipo, opcoes) {
    var box = document.getElementById("exec_feedback");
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

    box.className = "exec-feedback" + classeTipo;
    box.innerHTML =
        "<span>" + escaparHtml(mensagem) + "</span>" +
        '<button type="button" class="exec-feedback-close" onclick="fecharFeedback()" aria-label="Fechar aviso">&times;</button>';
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

function montarTextoPraca(p) {
    var base = escaparHtml(p.nome_praca || "Praça");
    var rod = p.rodovia ? " — " + escaparHtml(p.rodovia) : "";
    var detalhes = [];
    if (p.km !== null && p.km !== undefined && !isNaN(Number(p.km))) {
        detalhes.push("Km " + Number(p.km).toFixed(1).replace(".", ","));
    }
    if (p.cidade) {
        detalhes.push(p.cidade + (p.uf ? "/" + p.uf : ""));
    }
    var sub = detalhes.length > 0
        ? '<span class="praca-sub">' + escaparHtml(detalhes.join(" • ")) + "</span>"
        : "";
    return '<span class="praca-nome">' + base + rod + "</span>" + sub;
}

function montarCelulaJira(p) {
    if (!p.chave_jira) {
        return '<span class="jira-vazio">—</span>';
    }
    var chaveFmt = escaparHtml(p.chave_jira);
    if (p.link_jira) {
        return '<a href="' + escaparHtml(p.link_jira) + '" target="_blank" rel="noopener noreferrer" class="jira-link">#' + chaveFmt + "</a>";
    }
    return '<span class="jira-link">#' + chaveFmt + "</span>";
}

function verHistoricoPraca(idConcessionaria, nomePraca) {
    var params = new URLSearchParams();
    params.set("idConcessionaria", String(idConcessionaria));
    if (nomePraca) params.set("praca", nomePraca);
    window.location.href = "/historico-sazonal?" + params.toString();
}

function abrirPainelPraca(idConcessionaria, nomePraca) {
    verHistoricoPraca(idConcessionaria, nomePraca);
}

/* ==================== RENDERIZAÇÃO DOS KPIS ==================== */
function renderizarKpis(kpis) {
    var totalPracas = Number(kpis.totalPracas) || 0;
    var criticas = Number(kpis.pracasCriticas) || 0;
    var delta = Number(kpis.deltaCriticasOntem) || 0;

    document.getElementById("badge_total_pracas").textContent =
        totalPracas + (totalPracas === 1 ? " Praça" : " Praças");
    document.getElementById("lbl_ranking_total").textContent = String(totalPracas);

    document.getElementById("kpi_pracas_criticas").textContent = String(criticas);
    document.getElementById("kpi_pracas_total").textContent = String(totalPracas);

    var textoDelta = "Estável vs. ontem";
    if (delta > 0) textoDelta = "+" + delta + " vs. ontem";
    else if (delta < 0) textoDelta = delta + " vs. ontem";
    document.getElementById("kpi_criticas_delta").textContent = textoDelta;

    var alertasTotal = Number(kpis.alertasAtivosTotal) || 0;
    var alertasCrit = Number(kpis.alertasCriticos) || 0;
    var alertasMod = Number(kpis.alertasModerados) || 0;
    document.getElementById("kpi_alertas_ativos").textContent = String(alertasTotal);
    document.getElementById("kpi_alertas_detalhe").textContent =
        alertasCrit + " Críticos • " + alertasMod + " Alertas";

    document.getElementById("kpi_hardware_afetado").textContent =
        String(Number(kpis.hardwareAfetadoUnico) || 0);

    var disp = Number(kpis.disponibilidadePct);
    var meta = Number(kpis.metaSlaPct) || 99.5;
    document.getElementById("kpi_disponibilidade").textContent = formatarPctPtBr(disp, 1);
    document.getElementById("kpi_sla_meta").textContent = "Meta: " + formatarPctPtBr(meta, 1);

    var cardSla = document.getElementById("card_kpi_sla");
    cardSla.classList.remove("sla-alerta", "sla-critico");
    if (!isNaN(disp)) {
        if (disp < meta - 1.5) cardSla.classList.add("sla-critico");
        else if (disp < meta) cardSla.classList.add("sla-alerta");
    }
}

/* ==================== GRÁFICO 1: SAÚDE DAS PRAÇAS ==================== */
function renderizarSaudePracas(saude, animar) {
    var total = Number(saude.total) || 0;
    var criticas = Number(saude.criticas) || 0;
    var alerta = Number(saude.alerta) || 0;
    var normal = Number(saude.normal) || 0;

    document.getElementById("leg_criticas").textContent = String(criticas);
    document.getElementById("leg_alerta").textContent = String(alerta);
    document.getElementById("leg_normal").textContent = String(normal);

    var canvas = document.getElementById("grafico_saude_pracas");
    if (!canvas || typeof Chart === "undefined") return;

    if (chartSaude) {
        chartSaude.destroy();
        chartSaude = null;
    }

    var semDados = total === 0;
    var valores = semDados ? [1] : [criticas, alerta, normal];
    var cores = semDados ? ["#E2E8F0"] : [COR_CRITICO, COR_ALERTA, COR_NORMAL];
    var labels = semDados ? ["Sem praças"] : ["Críticas", "Alerta", "Normal"];

    chartSaude = new Chart(canvas, {
        type: "doughnut",
        data: {
            labels: labels,
            datasets: [{
                data: valores,
                backgroundColor: cores,
                borderWidth: 0,
                hoverOffset: 4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: "68%",
            animation: { duration: animar ? 600 : 0 },
            plugins: {
                legend: { display: false },
                textoCentroDonut: { total: total, subtitulo: "Total" },
                tooltip: {
                    enabled: !semDados,
                    backgroundColor: "#0B1324",
                    titleFont: { family: "'Inter', sans-serif", size: 12 },
                    bodyFont: { family: "'JetBrains Mono', monospace", size: 12 },
                    callbacks: {
                        label: function (ctx) {
                            var pct = total > 0 ? ((ctx.parsed / total) * 100).toFixed(1).replace(".", ",") : "0,0";
                            return " " + ctx.label + ": " + ctx.parsed + " (" + pct + "%)";
                        }
                    }
                }
            }
        }
    });
}

/* ==================== GRÁFICO 2: GARGALOS POR HARDWARE ==================== */
function renderizarGargalosHardware(gargalos) {
    var container = document.getElementById("lista_gargalos_hardware");
    if (!container) return;

    if (!Array.isArray(gargalos) || gargalos.length === 0) {
        container.innerHTML = '<p class="estado-vazio-inline">Nenhum componente de hardware monitorado.</p>';
        return;
    }

    var maximo = gargalos.reduce(function (acc, item) {
        return Math.max(acc, Number(item.componentes_unicos) || 0);
    }, 0);

    var cores = [COR_CRITICO, COR_LARANJA, COR_AZUL, COR_ALERTA];

    container.innerHTML = gargalos.map(function (item, idx) {
        var qtd = Number(item.componentes_unicos) || 0;
        var largura = maximo > 0 ? Math.max(qtd > 0 ? 8 : 0, Math.round((qtd / maximo) * 100)) : 0;
        var cor = qtd === 0 ? "#CBD5E1" : cores[idx % cores.length];

        return (
            '<div class="gargalo-item" title="' + escaparHtml(item.label) + ": " + qtd + ' componente(s) único(s) afetado(s)">' +
            '<span class="gargalo-nome">' + escaparHtml(item.label) + "</span>" +
            '<div class="gargalo-trilha"><div class="gargalo-barra" style="width:' + largura + "%;background:" + cor + ';"></div></div>' +
            '<span class="gargalo-valor">' + qtd + "</span>" +
            "</div>"
        );
    }).join("");
}

/* ==================== GRÁFICO 3: INCIDENTES (7 DIAS) ==================== */
function renderizarIncidentes7Dias(incidentes, animar) {
    var variacao = Number(incidentes.variacaoPct) || 0;
    var badge = document.getElementById("badge_variacao_7d");
    if (badge) {
        badge.className = "delta-badge " + (variacao < 0 ? "positivo" : (variacao > 0 ? "negativo" : "neutro"));
        badge.textContent = (variacao > 0 ? "+" : "") + variacao + "%";
        badge.title = "Comparativo com os 7 dias anteriores (" +
            (incidentes.totalSemanaAtual || 0) + " vs. " + (incidentes.totalSemanaAnterior || 0) + ")";
    }

    var canvas = document.getElementById("grafico_incidentes_7d");
    if (!canvas || typeof Chart === "undefined") return;

    if (chartIncidentes7d) {
        chartIncidentes7d.destroy();
        chartIncidentes7d = null;
    }

    var dias = Array.isArray(incidentes.dias) ? incidentes.dias : [];
    var labels = dias.map(function (d) { return d.label; });
    var valores = dias.map(function (d) { return Number(d.total) || 0; });

    var cores = dias.map(function (d) {
        if ((Number(d.criticos) || 0) > 0) return COR_CRITICO;
        if ((Number(d.moderados) || 0) > 0) return COR_ALERTA;
        return COR_NORMAL;
    });

    var maxVal = Math.max.apply(null, [4].concat(valores));

    chartIncidentes7d = new Chart(canvas, {
        type: "bar",
        data: {
            labels: labels,
            datasets: [{
                label: "Incidentes",
                data: valores,
                backgroundColor: cores,
                borderRadius: 6,
                borderSkipped: false,
                maxBarThickness: 28
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: { duration: animar ? 600 : 0 },
            scales: {
                x: {
                    grid: { display: false },
                    border: { color: "#E2E8F0" },
                    ticks: { font: { size: 11, weight: "600" }, color: "#64748B" }
                },
                y: {
                    beginAtZero: true,
                    suggestedMax: maxVal + 1,
                    grid: { color: "#F1F5F9" },
                    border: { display: false },
                    ticks: { precision: 0, maxTicksLimit: 4, font: { size: 10 }, color: "#94A3B8" }
                }
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: "#0B1324",
                    titleFont: { family: "'Inter', sans-serif", size: 12 },
                    bodyFont: { family: "'JetBrains Mono', monospace", size: 11 },
                    callbacks: {
                        title: function (items) {
                            var idx = items[0] ? items[0].dataIndex : 0;
                            var d = dias[idx];
                            return d ? "Dia " + d.diaMes : "";
                        },
                        label: function (ctx) {
                            var d = dias[ctx.dataIndex];
                            if (!d) return ctx.parsed.y + " incidentes";
                            return " " + d.total + " incidentes (" + d.criticos + " críticos, " + d.moderados + " alertas)";
                        }
                    }
                }
            }
        }
    });
}

/* ==================== TABELA TOP 3 PRAÇAS PRIORITÁRIAS ==================== */
function renderizarTopPracas(topPracas) {
    var tbody = document.getElementById("corpo_ranking_top");
    if (!tbody) return;

    if (!Array.isArray(topPracas) || topPracas.length === 0) {
        tbody.innerHTML =
            '<tr><td colspan="6" class="tabela-vazia">Nenhuma praça de pedágio cadastrada para esta empresa. <a href="concessionarias.html" style="color:var(--laranja-hover);font-weight:600;text-decoration:underline;">Cadastrar praça</a></td></tr>';
        return;
    }

    tbody.innerHTML = topPracas.map(function (p) {
        var posClasse = p.posicao === 1 ? "top1" : (p.posicao === 2 ? "top2" : "");
        var alertasTexto = p.alertas_ativos + (p.alertas_ativos === 1 ? " ativo" : " ativos");

        return (
            "<tr>" +
            '<td><span class="pos-rank ' + posClasse + '">#' + p.posicao + "</span></td>" +
            "<td>" + montarTextoPraca(p) + "</td>" +
            '<td><span class="status-pill ' + escaparHtml(p.status) + '">' + escaparHtml(p.status_label) + "</span></td>" +
            '<td><span class="alertas-count">' + escaparHtml(alertasTexto) + "</span></td>" +
            "<td>" + montarCelulaJira(p) + "</td>" +
            '<td class="col-acoes"><button type="button" class="btn-abrir-painel" onclick="verHistoricoPraca(' + p.id + ", '" + escaparHtml(p.nome_praca).replace(/'/g, "\\'") + "')\">Ver Histórico</button></td>" +
            "</tr>"
        );
    }).join("");
}

/* ==================== CARREGAMENTO PRINCIPAL ==================== */
function carregarResumoExecutivo(primeiraCarga) {
    if (carregandoResumo) return;
    carregandoResumo = true;

    apiGerenciamento("/monitoramento/executiva/resumo")
        .then(function (dados) {
            dadosResumoAtual = dados;
            exibirFeedback("");
            atualizarHoraDisplay(dados.atualizadoEm);
            renderizarKpis(dados.kpis || {});
            renderizarSaudePracas(dados.saudePracas || {}, primeiraCarga);
            renderizarGargalosHardware(dados.gargalosHardware || []);
            renderizarIncidentes7Dias(dados.incidentes7Dias || {}, primeiraCarga);
            renderizarTopPracas(dados.topPracas || []);
        })
        .catch(function (erro) {
            console.error("Erro ao carregar resumo executivo:", erro);
            exibirFeedback("Não foi possível carregar os indicadores consolidados: " + erro.message, "erro");
            if (!dadosResumoAtual) {
                document.getElementById("corpo_ranking_top").innerHTML =
                    '<tr><td colspan="6" class="tabela-vazia">Erro ao conectar com o servidor. Verifique a conexão com o banco de dados.</td></tr>';
            }
        })
        .finally(function () {
            carregandoResumo = false;
        });
}

/* ==================== MODAL: RANKING COMPLETO ==================== */
function abrirModalRanking() {
    var modal = document.getElementById("modal_ranking");
    if (!modal) return;
    modal.classList.add("aberto");
    document.getElementById("corpo_ranking_completo").innerHTML =
        '<tr><td colspan="8" class="tabela-vazia">Carregando ranking completo...</td></tr>';

    apiGerenciamento("/monitoramento/executiva/ranking")
        .then(function (dados) {
            listaRankingCompleto = Array.isArray(dados.pracas) ? dados.pracas : [];
            preencherSelectRodovias(dados.rodovias || []);
            renderizarTabelaRankingCompleto();
        })
        .catch(function (erro) {
            document.getElementById("corpo_ranking_completo").innerHTML =
                '<tr><td colspan="8" class="tabela-vazia">Erro ao carregar ranking: ' + escaparHtml(erro.message) + "</td></tr>";
        });
}

function preencherSelectRodovias(rodovias) {
    var slt = document.getElementById("slt_rodovia_ranking");
    if (!slt) return;
    var valorAtual = slt.value;
    slt.innerHTML = '<option value="">Todas as Rodovias</option>' +
        rodovias.map(function (r) {
            return '<option value="' + escaparHtml(r) + '">' + escaparHtml(r) + "</option>";
        }).join("");
    slt.value = valorAtual;
}

function renderizarTabelaRankingCompleto() {
    var tbody = document.getElementById("corpo_ranking_completo");
    if (!tbody) return;

    var busca = String((document.getElementById("ipt_busca_ranking") || {}).value || "").toLowerCase().trim();
    var status = String((document.getElementById("slt_status_ranking") || {}).value || "").toLowerCase().trim();
    var rodovia = String((document.getElementById("slt_rodovia_ranking") || {}).value || "").toLowerCase().trim();

    var filtradas = listaRankingCompleto.filter(function (p) {
        if (status && p.status !== status) return false;
        if (rodovia && String(p.rodovia || "").toLowerCase() !== rodovia) return false;
        if (busca) {
            var texto = [p.nome_praca, p.rodovia, p.cidade, p.uf, p.chave_jira || ""].join(" ").toLowerCase();
            if (texto.indexOf(busca) === -1) return false;
        }
        return true;
    });

    if (filtradas.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="tabela-vazia">Nenhuma praça corresponde aos filtros selecionados.</td></tr>';
        return;
    }

    tbody.innerHTML = filtradas.map(function (p) {
        var posClasse = p.posicao === 1 ? "top1" : (p.posicao === 2 ? "top2" : "");
        var hwTexto = p.componentes_afetados > 0
            ? p.componentes_afetados + " (" + escaparHtml((p.componentes_lista || []).join(", ")) + ")"
            : "Nenhum afetado";

        return (
            "<tr>" +
            '<td><span class="pos-rank ' + posClasse + '">#' + p.posicao + "</span></td>" +
            "<td>" + montarTextoPraca(p) + "</td>" +
            '<td><span class="status-pill ' + escaparHtml(p.status) + '">' + escaparHtml(p.status_label) + "</span></td>" +
            "<td>" + hwTexto + "</td>" +
            '<td><span class="alertas-count">' + p.alertas_ativos + '</span> <small style="color:var(--text-muted)">(' + p.alertas_criticos + "C / " + p.alertas_moderados + "M)</small></td>" +
            '<td><span class="mono">' + formatarPctPtBr(p.disponibilidade_pct, 1) + "</span></td>" +
            "<td>" + montarCelulaJira(p) + "</td>" +
            '<td class="col-acoes"><button type="button" class="btn-abrir-painel" onclick="verHistoricoPraca(' + p.id + ", '" + escaparHtml(p.nome_praca).replace(/'/g, "\\'") + "')\">Ver Histórico</button></td>" +
            "</tr>"
        );
    }).join("");
}

/* ==================== MODAL: HISTÓRICO SLA ==================== */
function abrirModalSla() {
    var modal = document.getElementById("modal_sla");
    if (!modal) return;
    modal.classList.add("aberto");
    carregarHistoricoSla();
}

function carregarHistoricoSla() {
    var dias = Number((document.getElementById("slt_dias_sla") || {}).value) || 14;
    var tbody = document.getElementById("corpo_tabela_sla");
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="4" class="tabela-vazia">Consultando histórico de SLA...</td></tr>';
    }

    apiGerenciamento("/monitoramento/executiva/sla?dias=" + dias)
        .then(function (dados) {
            renderizarGraficoSla(dados.serieDiaria || [], dados.metaSlaPct || 99.5);
            renderizarTabelaSla(dados.pracas || [], dados.metaSlaPct || 99.5);
        })
        .catch(function (erro) {
            if (tbody) {
                tbody.innerHTML = '<tr><td colspan="4" class="tabela-vazia">Erro ao carregar SLA: ' + escaparHtml(erro.message) + "</td></tr>";
            }
        });
}

function renderizarGraficoSla(serie, meta) {
    var canvas = document.getElementById("grafico_historico_sla");
    if (!canvas || typeof Chart === "undefined") return;

    if (chartHistoricoSla) {
        chartHistoricoSla.destroy();
        chartHistoricoSla = null;
    }

    var labels = serie.length > 0 ? serie.map(function (s) { return s.label; }) : ["Sem leituras"];
    var valores = serie.length > 0 ? serie.map(function (s) { return s.disponibilidade_pct; }) : [100];
    var minimo = Math.min.apply(null, [95].concat(valores));

    chartHistoricoSla = new Chart(canvas, {
        type: "line",
        data: {
            labels: labels,
            datasets: [{
                label: "Disponibilidade (%)",
                data: valores,
                borderColor: COR_NORMAL,
                backgroundColor: "rgba(5, 150, 105, 0.12)",
                borderWidth: 2.5,
                fill: true,
                tension: 0.3,
                pointRadius: 4,
                pointBackgroundColor: valores.map(function (v) { return v < meta ? COR_CRITICO : COR_NORMAL; })
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    min: Math.max(0, Math.floor(minimo - 2)),
                    max: 100,
                    ticks: {
                        callback: function (v) { return v + "%"; }
                    },
                    grid: { color: "#F1F5F9" }
                },
                x: {
                    grid: { display: false }
                }
            },
            plugins: {
                legend: { display: false },
                linhaMetaSla: { valor: meta }
            }
        }
    });
}

function renderizarTabelaSla(pracas, meta) {
    var tbody = document.getElementById("corpo_tabela_sla");
    if (!tbody) return;

    if (!pracas.length) {
        tbody.innerHTML = '<tr><td colspan="4" class="tabela-vazia">Nenhuma praça encontrada.</td></tr>';
        return;
    }

    tbody.innerHTML = pracas.map(function (p) {
        var conforme = Number(p.disponibilidade_pct) >= Number(meta);
        var selo = conforme
            ? '<span class="status-pill normal">Dentro da Meta</span>'
            : '<span class="status-pill critico">Abaixo da Meta</span>';
        return (
            "<tr>" +
            "<td>" + montarTextoPraca(p) + "</td>" +
            '<td><span class="status-pill ' + escaparHtml(p.status) + '">' + escaparHtml(p.status_label) + "</span></td>" +
            '<td><strong class="mono">' + formatarPctPtBr(p.disponibilidade_pct, 2) + "</strong></td>" +
            "<td>" + selo + "</td>" +
            "</tr>"
        );
    }).join("");
}

/* ==================== CONTROLES DE MODAL & EXPORTAÇÃO ==================== */
function fecharModal(id) {
    var el = document.getElementById(id);
    if (el) el.classList.remove("aberto");
}

function fecharModalPorOverlay(event, id) {
    if (event.target && event.target.id === id) {
        fecharModal(id);
    }
}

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
                '<path d="M12 3v12m0 0-4-4m4 4 4-4M4 20h16"/>' +
            "</svg>" +
            escaparHtml(textoBotao || "Exportando...");
    } else if (btn.dataset.htmlOriginal) {
        btn.innerHTML = btn.dataset.htmlOriginal;
    }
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
        resumo: dadosResumoAtual && dadosResumoAtual.kpis ? dadosResumoAtual.kpis : {}
    };

    if (corpo.formato === "pdf") {
        corpo.pdfBase64 = payloadArquivo.pdfBase64;
    } else {
        corpo.csvConteudo = payloadArquivo.csvConteudo;
    }

    return apiGerenciamento("/relatorios/executiva/enviar-email", {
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
            console.error("Erro ao enviar cópia do relatório executivo por e-mail:", erroEnvio);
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

    if (!dadosResumoAtual) {
        exibirFeedback("Aguarde o carregamento dos dados antes de exportar.", "aviso", { persistirNoRefresh: true });
        return;
    }

    if (!window.ExecutivaRelatorio || typeof window.ExecutivaRelatorio.baixarCsv !== "function") {
        exibirFeedback("Módulo de exportação indisponível. Recarregue a página e tente novamente.", "erro", { persistirNoRefresh: true });
        return;
    }

    definirEstadoExportacao(true, "Gerando CSV...");

    apiGerenciamento("/monitoramento/executiva/ranking")
        .then(function (dadosRanking) {
            var pracas = Array.isArray(dadosRanking.pracas) ? dadosRanking.pracas : (dadosResumoAtual.topPracas || []);
            var resultadoCsv = window.ExecutivaRelatorio.baixarCsv(dadosResumoAtual, pracas);
            definirEstadoExportacao(true, "Enviando e-mail...");
            return enviarCopiaRelatorioEmail("csv", resultadoCsv);
        })
        .catch(function (erro) {
            console.error("Erro ao exportar CSV:", erro);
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

    if (!dadosResumoAtual) {
        exibirFeedback("Aguarde o carregamento dos dados antes de exportar.", "aviso", { persistirNoRefresh: true });
        return;
    }

    if (!window.ExecutivaRelatorio || typeof window.ExecutivaRelatorio.baixarPdf !== "function") {
        exibirFeedback("Módulo de geração de PDF indisponível. Recarregue a página e tente novamente.", "erro", { persistirNoRefresh: true });
        return;
    }

    atualizarHoraDisplay();
    definirEstadoExportacao(true, "Gerando PDF...");

    apiGerenciamento("/monitoramento/executiva/ranking")
        .then(function (dadosRanking) {
            var pracas = Array.isArray(dadosRanking.pracas) ? dadosRanking.pracas : (dadosResumoAtual.topPracas || []);
            var resultadoPdf = window.ExecutivaRelatorio.baixarPdf(dadosResumoAtual, pracas, sessaoAtual);
            definirEstadoExportacao(true, "Enviando e-mail...");
            return enviarCopiaRelatorioEmail("pdf", resultadoPdf);
        })
        .catch(function (erro) {
            console.error("Erro ao exportar PDF:", erro);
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

document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") {
        fecharModal("modal_ranking");
        fecharModal("modal_sla");
    }
});

/* ==================== INICIALIZAÇÃO ==================== */
(function iniciarDashboardExecutiva() {
    var sessao = exigirSessaoGestor();
    if (!sessao) return;
    sessaoAtual = sessao;

    var elSubPrint = document.getElementById("print_subtitulo");
    if (elSubPrint && sessao.empresa) {
        elSubPrint.textContent = "Empresa: " + sessao.empresa + " • Gestor: " + sessao.nome;
    }

    carregarResumoExecutivo(true);
    setInterval(function () {
        carregarResumoExecutivo(false);
    }, 15000);
})();
