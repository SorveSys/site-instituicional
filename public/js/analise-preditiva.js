const elemento = id => document.getElementById(id);

const idUsuario = Number(sessionStorage.ID_USUARIO);

let graficoPreditivo = null;

let resumoRelatorio = null;

let parametrosRelatorio = null;

let relatorioEmProcessamento = false;

document.addEventListener("DOMContentLoaded", inicializar);

async function inicializar() {

    if (
        !Number.isInteger(idUsuario) ||
        idUsuario <= 0 ||
        !sessionStorage.EMAIL_USUARIO ||
        !sessionStorage.NOME_USUARIO
    ) {
        window.location.href = "/login";
        return;
    }

    preencherOperador();
    elemento("btn_baixar_relatorio")
    .addEventListener("click", baixarRelatorio);

    elemento("btn_enviar_relatorio")
    .addEventListener("click", enviarRelatorio);

    elemento("form_analise").addEventListener("submit", event => {
        event.preventDefault();
        executarAnalise();
    });

    elemento("check_simulacao").addEventListener("change", limparResultados);

    ["select_servidor", "select_metrica", "select_horizonte"].forEach(id => {
        elemento(id).addEventListener("change", limparResultados);
    });

    bloquearFiltros(true);

    try {

        await Promise.all([
            carregarServidores(),
            carregarMetricas()
        ]);

        if (
            elemento("select_servidor").value &&
            elemento("select_metrica").value
        ) {
            await executarAnalise();
        } else {
            exibirAviso("Nenhum servidor ou métrica disponível.");
        }

    } catch (erro) {

        exibirAviso(erro.message, true);

    } finally {

        bloquearFiltros(false);

    }
}

/* ============ SESSÃO ============ */

function preencherOperador() {

    const nome = sessionStorage.NOME_USUARIO;
    const perfil = sessionStorage.PERFIL_USUARIO || "Operador NOC";

    elemento("nome_operador").textContent = nome;
    elemento("perfil_operador").textContent = perfil;

    elemento("avatar_operador").textContent = nome
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(parte => parte.charAt(0).toUpperCase())
        .join("");
}

/* ============ COMUNICAÇÃO COM A API ============ */


async function requisitar(url, opcoes = {}) {

    const resposta = await fetch(url, {

        ...opcoes,

        headers: {
            ...opcoes.headers,
            "x-usuario-id": String(idUsuario)
        },

        cache: "no-store"
    });

    if (resposta.status === 401) {

        limparSessao();

        throw new Error("Sessão inválida.");
    }

    if (!resposta.ok) {

        const dados = await resposta.json()
            .catch(() => ({}));

        throw new Error(
            dados.mensagem ||
            `Erro ao consultar a API (${resposta.status}).`
        );
    }

    return resposta.json();
}


/* ============ FILTROS ============ */

async function carregarServidores() {

    const servidores = await requisitar("/preditiva/servidores");

    const select = elemento("select_servidor");

    select.innerHTML = "";

    elemento("nav_total").textContent = servidores.length;

    if (!servidores.length) {

        select.add(new Option("Nenhum servidor disponível", ""));

        return;
    }

    servidores.forEach(servidor => {

        const codigo = gerarCodigoServidor(servidor);

        const descricao =
            `${codigo} - ${servidor.nome_praca}`;

        select.add(new Option(descricao, servidor.id));

    });

    const idUrl = new URLSearchParams(
        window.location.search
    ).get("srv");

    if (servidores.some(s => String(s.id) === idUrl)) {
        select.value = idUrl;
    }
}

function gerarCodigoServidor(servidor) {

    const tipo = String(servidor.tipo).toLowerCase();

    const prefixos = {
        transito: "TR",
        pagamento: "PG",
        auditoria: "AU"
    };

    const prefixo = prefixos[tipo] || "SV";

    return `SRV-${prefixo}${String(servidor.id).padStart(2, "0")}`;
}

async function carregarMetricas() {

    const metricas = await requisitar("/preditiva/metricas");

    const select = elemento("select_metrica");

    select.innerHTML = "";

    if (!metricas.length) {
        select.add(new Option("Nenhuma métrica disponível", ""));
        return;
    }

    metricas.forEach(metrica => {

        select.add(new Option(
            metrica.nome,
            metrica.id
        ));

    });
}

/* ============ EXECUTAR ANÁLISE ============ */

async function executarAnalise() {

    const idServidor = elemento("select_servidor").value;
    const idMetrica = elemento("select_metrica").value;
    const horizonte = elemento("select_horizonte").value;
    const simulacao = elemento("check_simulacao").checked;

    if (!idServidor || !idMetrica) {
        exibirAviso("Selecione um servidor e uma métrica.");
        return;
    }

    limparResultados();
    bloquearFiltros(true);

    atualizarModo(simulacao);

    elemento("btn_analisar").textContent = "Analisando...";

    try {
const url =
    `/preditiva/analisar/${idServidor}/${idMetrica}` +
    `?horizonte=${horizonte}&simulacao=${simulacao}`;

        const dados = await requisitar(url);

        // Consultar disponibilidade do relatório consolidado

        await carregarResumoRelatorio(
            idServidor,
            horizonte,
            simulacao
        );

        preencherLimites(dados.metrica);

        preencherQualidade(
            dados.qualidadeHistorico,
            dados.modelo?.r2
        );

        if (!dados.disponivel) {

            exibirAviso(
                dados.mensagem || "Análise indisponível."
            );

            elemento("diagnostico_titulo").textContent =
                "Dados insuficientes";

            elemento("diagnostico_mensagem").textContent =
                dados.mensagem || "Não foi possível gerar a previsão.";

            if (dados.historico?.length) {
                renderizarGrafico(dados);
            }

            return;
        }

        preencherIndicadores(dados);
        preencherModelo(dados);
        preencherDiagnostico(dados.diagnostico);
        preencherEstatisticas(dados);
        renderizarGrafico(dados);

        const avisos = [];

        if (dados.modo === "simulacao") {

            avisos.push(
                "Simulação histórica: a previsão parte da última coleta registrada, não do horário atual."
            );
        }

        if (dados.qualidadeHistorico.historicoIncompleto) {

            avisos.push(
                "O histórico disponível não cobre toda a janela de 24 horas."
            );
        }

        if (dados.modelo.r2 === null || dados.modelo.r2 < 0.3) {

            avisos.push(
                "O modelo apresenta baixa capacidade explicativa. Interprete a previsão com cautela."
            );
        }

        if (dados.indicadores.extrapolacao) {

            avisos.push(
                "Parte da projeção ultrapassou os limites físicos da métrica e foi ajustada."
            );
        }

        if (
            dados.periodo.horizonteHoras * 60 >
            dados.qualidadeHistorico.duracaoMinutos
        ) {

            avisos.push(
                "O horizonte previsto é maior que a duração do histórico disponível."
            );
        }

        if (avisos.length) {
            exibirAviso(avisos.join(" "));
        }

    } catch (erro) {

        limparResultados();

        exibirAviso(erro.message, true);

    } finally {

        bloquearFiltros(false);

        elemento("btn_analisar").textContent = "Gerar análise";
    }
}

/* ============ INDICADORES ============ */

function preencherIndicadores(dados) {

    const i = dados.indicadores;
    const unidade = dados.metrica.unidade;

    const unidadeVariacao =
        unidade === "%" ? "p.p./h" : `${unidade}/h`;

    elemento("kpi_atual").textContent =
        formatarValor(i.valorAtual, unidade);

    elemento("kpi_previsto").textContent =
        formatarValor(i.valorPrevisto, unidade);

    elemento("kpi_variacao").textContent =
        formatarValor(i.variacaoPorHora, unidadeVariacao);

    elemento("kpi_tendencia").textContent =
        `Tendência ${i.tendencia}`;

    definirStatus("status_atual", i.statusAtual);
    definirStatus("status_previsto", i.statusPrevisto);

    preencherTempoAteLimite(i.tempoAteLimite);
}

function preencherTempoAteLimite(tempo) {

    if (!tempo) return;

    const situacoes = {
        sem_tendencia_de_cruzamento: "Sem cruzamento pela tendência",
        fora_do_horizonte: "Fora do horizonte selecionado",
        sem_previsao: "Não estimado",
        limite_previsto: "Cruzamento estimado",
        modelo_inicia_em_regiao_critica: "Modelo inicia em região crítica"
    };

    if (tempo.horas !== null && tempo.horas !== undefined) {

        const minutos = Math.round(tempo.horas * 60);

        const horasInteiras = Math.floor(minutos / 60);
        const minutosRestantes = minutos % 60;

        elemento("kpi_tempo").textContent =
            `${horasInteiras}h ${minutosRestantes}min`;

    } else {

        elemento("kpi_tempo").textContent = "--";
    }

    elemento("kpi_tempo_desc").textContent =
        situacoes[tempo.situacao] || "Não estimado";
}

/* ============ MODELO MATEMÁTICO ============ */

function preencherModelo(dados) {

    const modelo = dados.modelo;

    const a = Number(modelo.coeficienteAngular);
    const b = Number(modelo.coeficienteLinear);

    const sinal = b >= 0 ? "+" : "−";

    elemento("formula_funcao").textContent =
        `f(t) = ${formatarNumero(a, 4)}t ${sinal} ${formatarNumero(Math.abs(b), 4)}`;

    elemento("formula_derivada").textContent =
        `f'(t) = ${formatarNumero(modelo.derivada, 4)}`;

    elemento("formula_r2").textContent =
        `R² = ${formatarNumero(modelo.r2, 6)}`;

    elemento("grafico_metrica").textContent =
        dados.metrica.nome;

    elemento("periodo_referencia").textContent =
        `Referência: ${formatarData(dados.periodo.dataReferencia)}`;
}

/* ============ DIAGNÓSTICO ============ */

function preencherDiagnostico(diagnostico) {

    if (!diagnostico) return;

    definirStatus(
        "diagnostico_nivel",
        diagnostico.nivel
    );

    elemento("diagnostico_titulo").textContent =
        diagnostico.titulo;

    elemento("diagnostico_mensagem").textContent =
        diagnostico.mensagem;

    elemento("diagnostico_recomendacao").textContent =
        diagnostico.recomendacao;
}

function preencherLimites(metrica) {

    if (!metrica) return;

    const decrescente =
        metrica.direcaoRisco === "decrescente";

    const normal = decrescente ? "≥" : "≤";
    const critico = decrescente ? "<" : ">";

    elemento("limite_normal").textContent =
        `${normal} ${formatarValor(metrica.limiteNormal, metrica.unidade)}`;

    elemento("limite_critico").textContent =
        `${critico} ${formatarValor(metrica.limiteCritico, metrica.unidade)}`;
}

/* ============ QUALIDADE DO HISTÓRICO ============ */

function preencherQualidade(qualidade, r2) {

    if (!qualidade) return;

    elemento("qualidade_coletas").textContent =
        qualidade.quantidade ?? "--";

    elemento("qualidade_duracao").textContent =
        qualidade.duracaoMinutos != null
            ? `${formatarNumero(qualidade.duracaoMinutos, 0)} min`
            : "--";

    elemento("qualidade_cobertura").textContent =
        formatarValor(qualidade.coberturaPercentual, "%");

    elemento("qualidade_ajuste").textContent =
        classificarR2(r2);

    const cobertura = Math.min(
        100,
        Math.max(0, qualidade.coberturaPercentual || 0)
    );

    elemento("barra_cobertura").style.width =
        `${cobertura}%`;

    elemento("qualidade_mensagem").textContent =
        qualidade.motivo ||
        (
            qualidade.historicoIncompleto
                ? "Janela histórica parcialmente preenchida."
                : "Extensão temporal da janela atendida."
        );
}

function classificarR2(r2) {

    if (r2 === null || r2 === undefined) {
        return "Não definido";
    }

    if (r2 < 0.3) return "Muito baixa";
    if (r2 < 0.5) return "Baixa";
    if (r2 < 0.7) return "Moderada";
    if (r2 < 0.9) return "Alta";

    return "Muito alta";
}

/* ============ ESTATÍSTICAS ============ */

function preencherEstatisticas(dados) {

    const i = dados.indicadores;
    const unidade = dados.metrica.unidade;

    elemento("estatistica_media").textContent =
        formatarValor(i.valorMedio, unidade);

    elemento("estatistica_minimo").textContent =
        formatarValor(i.valorMinimo, unidade);

    elemento("estatistica_maximo").textContent =
        formatarValor(i.valorMaximo, unidade);

    elemento("estatistica_desvio").textContent =
        formatarValor(
            i.desvioPadrao,
            unidade === "%" ? "p.p." : unidade
        );
}

/* ============ GRÁFICO PREDITIVO ============ */

function renderizarGrafico(dados) {

    if (graficoPreditivo) {
        graficoPreditivo.destroy();
    }

    const historico = (dados.historico || []).map(ponto => ({
        x: ponto.tempoHoras,
        y: ponto.valor
    }));

    const previsao = (dados.previsao || []).map(ponto => ({
        x: ponto.tempoHoras,
        y: ponto.valor
    }));

    const metrica = dados.metrica;

    const horizonte =
        dados.periodo?.horizonteHoras ||
        Number(elemento("select_horizonte").value);

    const inicio = -24;
    const fim = dados.disponivel ? horizonte : 0;

    const regressao = [];

    if (dados.modelo && historico.length) {

        const a = dados.modelo.coeficienteAngular;
        const b = dados.modelo.coeficienteLinear;

        const primeiroX = historico[0].x;

        regressao.push(
            {
                x: primeiroX,
                y: a * primeiroX + b
            },
            {
                x: 0,
                y: b
            }
        );
    }

    const datasets = [
        {
            label: "Histórico observado",
            data: historico,
            borderColor: "#ff9a1a",
            backgroundColor: "#ff9a1a",
            borderWidth: 1.8,
            pointRadius: 1.5,
            pointHoverRadius: 5,
            tension: 0,
            spanGaps: false
        },
        {
            label: "Limite normal",
            data: [
                { x: inicio, y: metrica.limiteNormal },
                { x: fim, y: metrica.limiteNormal }
            ],
            borderColor: "#16a34a",
            borderWidth: 1,
            borderDash: [4, 4],
            pointRadius: 0
        },
        {
            label: "Limite crítico",
            data: [
                { x: inicio, y: metrica.limiteCritico },
                { x: fim, y: metrica.limiteCritico }
            ],
            borderColor: "#dc2626",
            borderWidth: 1.5,
            borderDash: [5, 5],
            pointRadius: 0
        }
    ];

    if (regressao.length) {

        datasets.push({
            label: "Regressão ajustada",
            data: regressao,
            borderColor: "#64748b",
            borderWidth: 2,
            borderDash: [3, 3],
            pointRadius: 0
        });
    }

    if (previsao.length) {

        datasets.push({
            label: "Projeção futura",
            data: previsao,
            borderColor: "#2563eb",
            backgroundColor: "#2563eb",
            borderWidth: 2.5,
            borderDash: [7, 4],
            pointRadius: 2,
            pointHoverRadius: 5,
            tension: 0
        });
    }

    const areaPrevisao = {

        id: "areaPrevisao",

        beforeDatasetsDraw(chart) {

            if (!previsao.length) return;

            const { ctx, chartArea, scales } = chart;

            const referencia = scales.x.getPixelForValue(0);

            ctx.save();

            ctx.fillStyle = "rgba(37, 99, 235, 0.045)";

            ctx.fillRect(
                referencia,
                chartArea.top,
                chartArea.right - referencia,
                chartArea.bottom - chartArea.top
            );

            ctx.strokeStyle = "#94a3b8";
            ctx.setLineDash([4, 4]);

            ctx.beginPath();

            ctx.moveTo(referencia, chartArea.top);
            ctx.lineTo(referencia, chartArea.bottom);

            ctx.stroke();

            ctx.restore();
        }
    };

    graficoPreditivo = new Chart(
        elemento("grafico_preditivo"),
        {
            type: "line",

            data: {
                datasets
            },

            plugins: [areaPrevisao],

            options: {

                responsive: true,

                maintainAspectRatio: false,

                animation: false,

                interaction: {
                    mode: "nearest",
                    intersect: false
                },

                plugins: {

                    legend: {
                        position: "bottom",
                        labels: {
                            boxWidth: 15,
                            color: "#475569",
                            font: {
                                family: "JetBrains Mono",
                                size: 10
                            }
                        }
                    },

                    tooltip: {
                        callbacks: {

                            title(contexto) {

                                const horas = contexto[0].parsed.x;

                                return `Referência ${horas >= 0 ? "+" : ""}${formatarNumero(horas, 2)}h`;
                            },

                            label(contexto) {

                                return `${contexto.dataset.label}: ${formatarValor(contexto.parsed.y, metrica.unidade)}`;
                            }
                        }
                    }
                },

                scales: {

                    x: {

                        type: "linear",

                        min: inicio,

                        max: fim,

                        grid: {
                            color: "#f1f5f9"
                        },

                        ticks: {

                            color: "#64748b",

                            callback(valor) {

                                return `${valor > 0 ? "+" : ""}${valor}h`;
                            }
                        },

                        title: {
                            display: true,
                            text: "Horas relativas à referência"
                        }
                    },

                    y: {

                        suggestedMin:
                            metrica.minimo ?? undefined,

                        suggestedMax:
                            metrica.maximo ?? undefined,

                        grid: {
                            color: "#eef1f5"
                        },

                        ticks: {

                            color: "#64748b",

                            callback(valor) {
                                return `${valor} ${metrica.unidade}`;
                            }
                        }
                    }
                }
            }
        }
    );
}

/* ============ FUNÇÕES AUXILIARES ============ */

function formatarNumero(valor, casas = 2) {

    if (
        valor === null ||
        valor === undefined ||
        !Number.isFinite(Number(valor))
    ) {
        return "--";
    }

    return Number(valor).toLocaleString("pt-BR", {
        minimumFractionDigits: casas,
        maximumFractionDigits: casas
    });
}

function formatarValor(valor, unidade) {

    const numero = formatarNumero(valor);

    return numero === "--"
        ? "--"
        : `${numero}${unidade === "%" ? "" : " "}${unidade}`;
}

function formatarData(data) {

    const valor = new Date(data);

    if (!Number.isFinite(valor.getTime())) {
        return "--";
    }

    return valor.toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo"
    });
}

function definirStatus(id, status) {

    const nomes = {
        normal: "Normal",
        moderado: "Moderado",
        critico: "Crítico"
    };

    const item = elemento(id);

    item.className = "pred-status";

    if (nomes[status]) {
        item.classList.add(status);
    }

    item.textContent = nomes[status] || "Indefinido";
}

function atualizarModo(simulacao) {

    const item = elemento("modo_analise");

    item.textContent = simulacao
        ? "Simulação histórica"
        : "Modo operacional";

    item.classList.toggle("simulacao", simulacao);
}

function exibirAviso(mensagem, erro = false) {

    const aviso = elemento("aviso_analise");

    aviso.textContent = mensagem;
    aviso.hidden = false;
    aviso.classList.toggle("erro", erro);
}

function bloquearFiltros(bloquear) {

    [
        "select_servidor",
        "select_metrica",
        "select_horizonte",
        "check_simulacao",
        "btn_analisar"
    ].forEach(id => {

        elemento(id).disabled =
            bloquear || relatorioEmProcessamento;
    });

    atualizarBotoesRelatorio();
}

function limparResultados() {
    limparResumoRelatorio();

    if (graficoPreditivo) {

        graficoPreditivo.destroy();
        graficoPreditivo = null;
    }

    const campos = [
        "kpi_atual",
        "kpi_previsto",
        "kpi_variacao",
        "kpi_tempo",
        "kpi_tendencia",
        "kpi_tempo_desc",
        "grafico_metrica",
        "limite_normal",
        "limite_critico",
        "qualidade_coletas",
        "qualidade_duracao",
        "qualidade_cobertura",
        "qualidade_ajuste",
        "qualidade_mensagem",
        "estatistica_media",
        "estatistica_minimo",
        "estatistica_maximo",
        "estatistica_desvio",
        "diagnostico_recomendacao"
    ];

    campos.forEach(id => {
        elemento(id).textContent = "--";
    });

    [
        "status_atual",
        "status_previsto",
        "diagnostico_nivel"
    ].forEach(id => {

        elemento(id).className = "pred-status";
        elemento(id).textContent = "Aguardando";

    });

    elemento("formula_funcao").textContent = "f(t) = --";
    elemento("formula_derivada").textContent = "f'(t) = --";
    elemento("formula_r2").textContent = "R² = --";

    elemento("diagnostico_titulo").textContent =
        "Aguardando análise";

    elemento("diagnostico_mensagem").textContent =
        "Clique em Gerar análise para consultar os dados.";

    elemento("periodo_referencia").textContent =
        "Aguardando análise";

    elemento("barra_cobertura").style.width = "0%";

    elemento("aviso_analise").hidden = true;

    atualizarModo(elemento("check_simulacao").checked);
}



/* ============ RELATÓRIO CONSOLIDADO ============ */

async function carregarResumoRelatorio(
    idServidor,
    horizonte,
    simulacao
) {

    limparResumoRelatorio();

    exibirFeedbackRelatorio(
        "Verificando disponibilidade das métricas..."
    );

    try {

        const url =
            `/preditiva/consolidado/${idServidor}` +
            `?horizonte=${horizonte}` +
            `&simulacao=${simulacao}`;

        const dados = await requisitar(url);

        resumoRelatorio = dados.resumo || null;

        parametrosRelatorio = {

            idServidor: Number(idServidor),

            horizonte: Number(horizonte),

            simulacao: simulacao
        };

        elemento("relatorio_horizonte").textContent =
            `${horizonte}h`;

        if (!resumoRelatorio) {

            throw new Error(
                "Resumo consolidado indisponível."
            );
        }

        elemento("relatorio_metricas").textContent =
            `${resumoRelatorio.metricasDisponiveis}/` +
            `${resumoRelatorio.totalMetricas}`;

        if (
            !dados.disponivel ||
            resumoRelatorio.metricasDisponiveis === 0
        ) {

            definirStatusRelatorio("indisponivel");

            exibirFeedbackRelatorio(
                "Não existem métricas disponíveis para gerar o relatório.",
                "aviso"
            );

            return;
        }

        definirStatusRelatorio(
            resumoRelatorio.nivelGeral
        );

        const avisos = [];

        if (simulacao) {

            avisos.push(
                "Relatório baseado em simulação histórica."
            );
        }

        if (resumoRelatorio.metricasIndisponiveis > 0) {

            avisos.push(
                `${resumoRelatorio.metricasIndisponiveis} ` +
                "métrica(s) sem dados suficientes."
            );
        }

        if (
            resumoRelatorio.metricasComHistoricoIncompleto > 0
        ) {

            avisos.push(
                "Parte do histórico não cobre toda a janela de 24 horas."
            );
        }

        if (avisos.length) {

            exibirFeedbackRelatorio(
                avisos.join(" "),
                "aviso"
            );

        } else {

            exibirFeedbackRelatorio(
                "Relatório disponível para exportação.",
                "sucesso"
            );
        }

    } catch (erro) {

        limparResumoRelatorio();

        exibirFeedbackRelatorio(
            erro.message ||
            "Não foi possível consultar o relatório.",
            "erro"
        );

    } finally {

        atualizarBotoesRelatorio();
    }
}


/* ============ DOWNLOAD DO PDF ============ */

async function baixarRelatorio() {

    if (!podeGerarRelatorio()) return;

    const parametros = { ...parametrosRelatorio };

    iniciarProcessamentoRelatorio("baixar");

    exibirFeedbackRelatorio(
        "Gerando o relatório consolidado. Aguarde..."
    );

    try {

        const url =
            `/preditiva/relatorio/${parametros.idServidor}` +
            `?horizonte=${parametros.horizonte}` +
            `&simulacao=${parametros.simulacao}`;

        const resposta = await fetch(url, {

            method: "GET",

            headers: {
                "x-usuario-id": String(idUsuario)
            },

            cache: "no-store"
        });

        if (resposta.status === 401) {

            limparSessao();

            throw new Error("Sessão inválida.");
        }

        if (!resposta.ok) {

            const erro = await resposta.json()
                .catch(() => ({}));

            throw new Error(
                erro.mensagem ||
                "Não foi possível gerar o relatório."
            );
        }

        const tipoConteudo =
            resposta.headers.get("content-type") || "";

        if (!tipoConteudo.includes("application/pdf")) {

            throw new Error(
                "O servidor não retornou um arquivo PDF."
            );
        }

        const pdf = await resposta.blob();

        const assinatura = await pdf.slice(0, 5).text();

        if (assinatura !== "%PDF-") {

            throw new Error(
                "O arquivo recebido não é um PDF válido."
            );
        }

        const disposicao =
            resposta.headers.get("content-disposition");

        let nomeArquivo =
            `SorveSys_Relatorio_Servidor_${parametros.idServidor}.pdf`;

        const correspondencia = disposicao?.match(
            /filename="([A-Za-z0-9_.-]+\.pdf)"/i
        );

        if (correspondencia) {

            nomeArquivo = correspondencia[1];
        }

        const urlArquivo = URL.createObjectURL(pdf);

        const link = document.createElement("a");

        link.href = urlArquivo;

        link.download = nomeArquivo;

        document.body.appendChild(link);

        link.click();

        link.remove();

        setTimeout(() => {
            URL.revokeObjectURL(urlArquivo);
        }, 1000);

        exibirFeedbackRelatorio(
            "Relatório gerado. Download iniciado com sucesso.",
            "sucesso"
        );

    } catch (erro) {

        exibirFeedbackRelatorio(
            erro.message ||
            "Erro ao baixar o relatório.",
            "erro"
        );

    } finally {

        finalizarProcessamentoRelatorio();
    }
}


/* ============ ENVIO POR E-MAIL ============ */

async function enviarRelatorio() {

    if (!podeGerarRelatorio()) return;

    const confirmar = window.confirm(
        "Deseja enviar o relatório consolidado " +
        "para o e-mail cadastrado na sua conta?"
    );

    if (!confirmar) return;

    const parametros = { ...parametrosRelatorio };

    iniciarProcessamentoRelatorio("enviar");

    exibirFeedbackRelatorio(
        "Gerando o PDF e enviando por e-mail. Aguarde..."
    );

    try {

        const url =
            `/preditiva/relatorio/${parametros.idServidor}/enviar` +
            `?horizonte=${parametros.horizonte}` +
            `&simulacao=${parametros.simulacao}`;

        const resultado = await requisitar(url, {

            method: "POST"
        });

        if (resultado.sucesso !== true) {

            throw new Error(
                resultado.mensagem ||
                "O envio não foi confirmado."
            );
        }

        exibirFeedbackRelatorio(
            `Relatório aceito pelo servidor de e-mail. ` +
            `Destinatário: ${resultado.destinatario}. ` +
            "Confira sua caixa de entrada e a pasta de spam.",
            "sucesso"
        );

    } catch (erro) {

        exibirFeedbackRelatorio(
            erro.message ||
            "Não foi possível enviar o relatório.",
            "erro"
        );

    } finally {

        finalizarProcessamentoRelatorio();
    }
}


/* ============ CONTROLE DOS BOTÕES ============ */

function podeGerarRelatorio() {

    return Boolean(

        !relatorioEmProcessamento &&

        !elemento("btn_analisar").disabled &&

        parametrosRelatorio &&

        resumoRelatorio &&

        resumoRelatorio.metricasDisponiveis > 0 &&

        parametrosRelatorio.idServidor ===
            Number(elemento("select_servidor").value) &&

        parametrosRelatorio.horizonte ===
            Number(elemento("select_horizonte").value) &&

        parametrosRelatorio.simulacao ===
            elemento("check_simulacao").checked
    );
}


function atualizarBotoesRelatorio() {

    const habilitar = podeGerarRelatorio();

    elemento("btn_baixar_relatorio").disabled =
        !habilitar;

    elemento("btn_enviar_relatorio").disabled =
        !habilitar;
}


function iniciarProcessamentoRelatorio(acao) {

    relatorioEmProcessamento = true;

    bloquearFiltros(true);

    if (acao === "baixar") {

        elemento("btn_baixar_relatorio")
            .classList.add("carregando");

        elemento("texto_btn_baixar").textContent =
            "Gerando PDF...";

    } else {

        elemento("btn_enviar_relatorio")
            .classList.add("carregando");

        elemento("texto_btn_enviar").textContent =
            "Enviando...";
    }

    atualizarBotoesRelatorio();
}


function finalizarProcessamentoRelatorio() {

    relatorioEmProcessamento = false;

    elemento("btn_baixar_relatorio")
        .classList.remove("carregando");

    elemento("btn_enviar_relatorio")
        .classList.remove("carregando");

    elemento("texto_btn_baixar").textContent =
        "Baixar PDF";

    elemento("texto_btn_enviar").textContent =
        "Enviar por e-mail";

    bloquearFiltros(false);
}


/* ============ STATUS E FEEDBACK ============ */

function definirStatusRelatorio(nivel) {

    const status = elemento("relatorio_status");

    const nomes = {

        normal: "Normal",

        moderado: "Moderado",

        critico: "Crítico",

        indisponivel: "Indisponível"
    };

    status.className = "pred-status";

    if (
        ["normal", "moderado", "critico"].includes(nivel)
    ) {

        status.classList.add(nivel);
    }

    status.textContent =
        nomes[nivel] || "Aguardando";
}


function exibirFeedbackRelatorio(
    mensagem,
    tipo = "info"
) {

    const feedback =
        elemento("relatorio_feedback");

    feedback.className =
        `pred-relatorio-feedback ${tipo}`;

    feedback.textContent = mensagem;

    feedback.hidden = false;
}


function limparResumoRelatorio() {

    resumoRelatorio = null;

    parametrosRelatorio = null;

    elemento("relatorio_horizonte").textContent =
        `${elemento("select_horizonte").value}h`;

    elemento("relatorio_metricas").textContent =
        "--";

    definirStatusRelatorio(null);

    elemento("relatorio_feedback").hidden = true;

    atualizarBotoesRelatorio();
}
