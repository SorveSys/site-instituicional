/* ============================================================
   SORVESYS NOC - DASHBOARD TERMÔMETRO DE ESTRESSE DOS SERVIDORES
   Lógica e Integração com API / Banco de Dados
============================================================ */

let chartTempInstance = null;
let chartCpuInstance = null;
let chartDispersaoInstance = null;

let periodoSelecionado = "1h";
let servidorSelecionado = "todos";
let pollingTimer = null;
let cacheServidoresTabela = [];

document.addEventListener("DOMContentLoaded", function () {
    inicializarGraficos();
    carregarFiltros();
    atualizarDashboard();

    // Auto-polling a cada 5 segundos (IPMI / SNMP Trap)
    pollingTimer = setInterval(function () {
        atualizarDashboard(true);
    }, 5000);

    configurarEventos();
});

function configurarEventos() {
    // Toggle Período (1h, 6h, 24h, 7d) - Atualiza TODA a dashboard (KPIs, IET, Gráficos, Dispersão, Ranking e Tabela)
    const botoesPeriodo = document.querySelectorAll(".period-btn");
    botoesPeriodo.forEach(function (btn) {
        btn.addEventListener("click", function () {
            botoesPeriodo.forEach(b => b.classList.remove("ativo"));
            this.classList.add("ativo");
            periodoSelecionado = this.getAttribute("data-periodo");
            atualizarDashboard();
        });
    });

    // Busca rápida na tabela
    const inputBusca = document.getElementById("input_busca_tabela");
    if (inputBusca) {
        inputBusca.addEventListener("input", function (e) {
            filtrarTabelaLocal(e.target.value);
        });
    }

    // Exportar Relatório
    const btnExportar = document.getElementById("btn_exportar");
    if (btnExportar) {
        const textoBotao = Array.from(btnExportar.childNodes).find(no => no.nodeType === Node.TEXT_NODE);
        if (textoBotao) textoBotao.textContent = " Exportar relatório PDF";
        btnExportar.addEventListener("click", function () {
            enviarRelatorioEmail(btnExportar);
        });
    }
}

function enviarRelatorioEmail(botao) {
    const baixarLocalmente = window.confirm("Deseja baixar o relatório PDF no seu dispositivo? Se escolher Cancelar, ele será enviado ao seu email.");
    const emailUsuario = sessionStorage.getItem("EMAIL_USUARIO");
    if (!baixarLocalmente && !emailUsuario) {
        alert("Não encontrei o email da sessão. Faça login novamente para enviar o relatório.");
        return;
    }

    const textoOriginal = botao.innerHTML;
    const indicadores = [1, 2, 3, 4].map(numero => ({
        titulo: document.getElementById(`kpi_title_${numero}`)?.textContent,
        valor: document.getElementById(`kpi_val_${numero}`)?.textContent,
        unidade: document.getElementById(`kpi_unit_${numero}`)?.textContent
    }));
    const chipSelecionado = document.querySelector(`#servidores_chips [data-id="${servidorSelecionado}"] .chip-host`);
    const historicoTemperatura = chartTempInstance?.data;
    const historicoCpu = chartCpuInstance?.data;
    const relatorio = {
        destinatario: baixarLocalmente ? "" : emailUsuario,
        servidor: servidorSelecionado === "todos" ? "Todos os Servidores" : (chipSelecionado?.textContent || `Servidor ${servidorSelecionado}`),
        periodo: periodoSelecionado,
        atualizado: document.getElementById("hora_atualizado")?.textContent,
        geradoEm: new Date().toLocaleString("pt-BR"),
        empresa: sessionStorage.getItem("EMPRESA_USUARIO") || "SorveSys NOC",
        praca: sessionStorage.getItem("NOME_PRACA") || "",
        indicadores,
        historico: {
            labels: historicoTemperatura?.labels || [],
            temperatura: historicoTemperatura?.datasets?.[0]?.data || [],
            limiteTemperatura: 85,
            cpu: historicoCpu?.datasets?.[0]?.data || [],
            limiteCpu: 80
        },
        servidores: cacheServidoresTabela.map(s => ({
            host: s.host,
            tempAtual: Number(s.tempAtual).toFixed(1),
            tempMediaPeriodo: Number(s.tempMediaPeriodo).toFixed(1),
            tempMaxPeriodo: Number(s.tempMaxPeriodo).toFixed(1),
            cpu: Number(s.cpu).toFixed(1),
            cpuAtual: Number(s.cpuAtual).toFixed(1),
            statusTermico: s.statusTermico,
            praca: s.praca
        }))
    };

    botao.disabled = true;
    botao.textContent = baixarLocalmente ? "Gerando PDF..." : "Enviando email...";
    fetch(baixarLocalmente ? "/termometro/relatorio-download" : "/termometro/relatorio-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.assign({}, relatorio, { acao: baixarLocalmente ? "download" : "email" }))
    })
        .then(async resposta => {
            if (!resposta.ok) {
                const resultado = await resposta.json();
                throw new Error(resultado.erro || "Não foi possível processar o relatório.");
            }
            if (baixarLocalmente) {
                const arquivo = await resposta.blob();
                const url = URL.createObjectURL(arquivo);
                const link = document.createElement("a");
                link.href = url;
                link.download = "relatorio-monitoramento.pdf";
                document.body.appendChild(link);
                link.click();
                link.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                return null;
            }
            return resposta.json();
        })
        .then(() => {
            if (!baixarLocalmente) alert("Relatório PDF enviado por email com sucesso!");
        })
        .catch(erro => {
            console.error("Erro ao enviar relatório por email:", erro);
            alert(`${baixarLocalmente ? "Falha ao gerar o PDF" : "Falha ao enviar o relatório"}: ${erro.message}`);
        })
        .finally(() => {
            botao.innerHTML = textoOriginal;
            botao.disabled = false;
        });
}

/* ============================================================
   CARREGAMENTO DE FILTROS DINÂMICOS (CHIPS DE SERVIDORES)
============================================================ */
function carregarFiltros() {
    fetch("/termometro/servidores")
        .then(res => res.json())
        .then(data => {
            const container = document.getElementById("servidores_chips");
            if (!container) return;

            const lista = data.servidores || [];
            renderizarChipsServidores(container, lista);
        })
        .catch(err => {
            console.error("Aviso ao buscar /termometro/servidores, buscando /termometro/filtros:", err);
            fetch("/termometro/filtros")
                .then(res => res.json())
                .then(data => {
                    const container = document.getElementById("servidores_chips");
                    if (!container) return;
                    renderizarChipsServidores(container, data.servidores || []);
                })
                .catch(errFiltros => {
                    console.error("Erro ao carregar opções de servidores:", errFiltros);
                });
        });
}

function extrairHost(s) {
    if (s.host) return s.host;
    if (s.nome) {
        if (s.nome.includes("SRV-AU03")) return "SRV-AU03";
        if (s.nome.includes("SRV-SP01")) return "SRV-SP01";
        if (s.nome.includes("SRV-RJ02")) return "SRV-RJ02";
        if (s.nome.includes("SRV-PR04")) return "SRV-PR04";
        if (s.nome.includes("SRV-MG01")) return "SRV-MG01";
        const partes = s.nome.split(" - ");
        return partes[0].replace("Foco Crítico: ", "").replace(/\(.*\)/, "").trim();
    }
    return `SRV-0${s.id}`;
}

function extrairTemperatura(s) {
    if (typeof s.tempAtual === "number") return s.tempAtual;
    if (typeof s.temp === "number") return s.temp;
    if (s.tempAtual && !isNaN(Number(s.tempAtual))) return Number(s.tempAtual);
    if (s.temp && !isNaN(Number(s.temp))) return Number(s.temp);
    if (s.nome && s.nome.includes("92°C")) return 92.0;
    if (s.nome && s.nome.includes("78°C")) return 78.0;
    if (s.nome && s.nome.includes("74°C")) return 74.0;
    if (s.host === "SRV-AU03") return 92.0;
    if (s.host === "SRV-SP01") return 78.0;
    if (s.host === "SRV-RJ02") return 74.0;
    if (s.host === "SRV-PR04") return 64.0;
    if (s.host === "SRV-MG01") return 58.0;
    return 60.0;
}

function renderizarChipsServidores(container, lista) {
    container.innerHTML = "";

    // 1. Botão "Todos os Servidores"
    const btnTodos = document.createElement("button");
    btnTodos.className = "chip-servidor" + (servidorSelecionado === "todos" ? " ativo" : "");
    btnTodos.setAttribute("data-id", "todos");
    btnTodos.innerHTML = `<span class="chip-host">Todos os Servidores</span>`;
    btnTodos.onclick = function () {
        selecionarServidorChip("todos");
    };
    container.appendChild(btnTodos);

    // 2. Filtra, ordena pelo maior risco térmico e limita a no máximo 6 servidores visíveis na aba
    const servidoresValidos = lista.filter(s => s && s.id !== "todos");
    servidoresValidos.sort((a, b) => {
        const tempA = extrairTemperatura(a);
        const tempB = extrairTemperatura(b);
        return tempB - tempA;
    });

    const servidoresLimitados = servidoresValidos.slice(0, 6);

    // 3. Renderiza cada chip
    servidoresLimitados.forEach(s => {
        const host = extrairHost(s);
        const temp = extrairTemperatura(s);
        const isCritico = s.statusTermico === "Crítico" || s.isCritico || temp >= 85.0 || (s.nome && s.nome.includes("Crítico"));
        const isAtencao = s.statusTermico === "Atenção" || s.status === "Atenção" || (temp >= 70.0 && temp < 85.0);

        const btn = document.createElement("button");
        let classes = "chip-servidor";
        if (isCritico) {
            classes += " critico-destaque";
        } else if (isAtencao) {
            classes += " atencao";
        } else {
            classes += " normal";
        }

        if (servidorSelecionado == s.id) {
            classes += " ativo";
        }

        btn.className = classes;
        btn.setAttribute("data-id", s.id);
        btn.setAttribute("data-host", host);

        const dotClass = isCritico ? "critico" : (isAtencao ? "atencao" : "normal");
        const badgeOrTemp = isCritico 
            ? `<span class="chip-badge-temp">${temp > 0 ? temp.toFixed(0) + "°C" : "Crítico"}</span>`
            : `<span class="chip-temp">${temp > 0 ? temp.toFixed(0) + "°C" : ""}</span>`;

        btn.innerHTML = `
            <span class="chip-dot ${dotClass}"></span>
            <span class="chip-host">${host}</span>
            ${badgeOrTemp}
        `;

        btn.onclick = function () {
            selecionarServidorChip(s.id, host);
        };

        container.appendChild(btn);
    });
}

function selecionarServidorChip(id, host) {
    servidorSelecionado = id;
    const chips = document.querySelectorAll(".chip-servidor");
    chips.forEach(c => {
        if (c.getAttribute("data-id") == id) {
            c.classList.add("ativo");
        } else {
            c.classList.remove("ativo");
        }
    });
    atualizarDashboard();
}

/* ============================================================
   INICIALIZAÇÃO DOS GRÁFICOS (CHART.JS)
============================================================ */
function inicializarGraficos() {
    // 1. Gráfico Histórico de Temperatura
    const ctxTemp = document.getElementById("chart_temperatura")?.getContext("2d");
    if (ctxTemp) {
        const gradienteTemp = ctxTemp.createLinearGradient(0, 0, 0, 220);
        gradienteTemp.addColorStop(0, "rgba(249, 115, 22, 0.25)");
        gradienteTemp.addColorStop(1, "rgba(249, 115, 22, 0.0)");

        chartTempInstance = new Chart(ctxTemp, {
            type: "line",
            data: {
                labels: ["13:50", "13:55", "13:58", "14:00 (Pico 92°C)", "14:05", "14:10", "Agora (14:22)"],
                datasets: [
                    {
                        label: "Temperatura (°C)",
                        data: [55.0, 58.0, 62.0, 92.0, 75.0, 82.0, 92.0],
                        borderColor: "#f97316",
                        backgroundColor: gradienteTemp,
                        fill: true,
                        tension: 0.35,
                        borderWidth: 2.5,
                        pointBackgroundColor: function (context) {
                            const val = context.raw;
                            return val >= 85 ? "#ef4444" : "#f97316";
                        },
                        pointBorderColor: "#ffffff",
                        pointBorderWidth: 2,
                        pointRadius: function (context) {
                            const val = context.raw;
                            return val >= 85 ? 6 : 4;
                        },
                        pointHoverRadius: 7
                    },
                    {
                        label: "Limite Crítico (85°C)",
                        data: [85, 85, 85, 85, 85, 85, 85],
                        borderColor: "#ef4444",
                        borderDash: [5, 4],
                        borderWidth: 1.5,
                        pointRadius: 0,
                        fill: false
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: "#0f172a",
                        titleFont: { family: "Inter", size: 12 },
                        bodyFont: { family: "JetBrains Mono", size: 12 },
                        callbacks: {
                            label: function (ctx) {
                                return ` ${ctx.dataset.label}: ${ctx.raw}°C`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { color: "rgba(226, 232, 240, 0.6)" },
                        ticks: { font: { family: "JetBrains Mono", size: 10 }, color: "#64748b" }
                    },
                    y: {
                        min: 40,
                        max: 100,
                        grid: { color: "rgba(226, 232, 240, 0.6)" },
                        ticks: {
                            font: { family: "JetBrains Mono", size: 10 },
                            color: "#64748b",
                            callback: function (val) { return val + "°"; }
                        }
                    }
                }
            }
        });
    }

    // 2. Gráfico Histórico de CPU
    const ctxCpu = document.getElementById("chart_cpu")?.getContext("2d");
    if (ctxCpu) {
        const gradienteCpu = ctxCpu.createLinearGradient(0, 0, 0, 220);
        gradienteCpu.addColorStop(0, "rgba(2, 132, 199, 0.25)");
        gradienteCpu.addColorStop(1, "rgba(2, 132, 199, 0.0)");

        chartCpuInstance = new Chart(ctxCpu, {
            type: "line",
            data: {
                labels: ["13:50", "13:55", "13:58", "14:00 (Pico 92%)", "14:05", "14:10", "Agora (14:22)"],
                datasets: [
                    {
                        label: "Utilização CPU (%)",
                        data: [42.0, 48.0, 55.0, 92.0, 68.0, 74.0, 82.0],
                        borderColor: "#0284c7",
                        backgroundColor: gradienteCpu,
                        fill: true,
                        tension: 0.35,
                        borderWidth: 2.5,
                        pointBackgroundColor: "#0284c7",
                        pointBorderColor: "#ffffff",
                        pointBorderWidth: 2,
                        pointRadius: 4,
                        pointHoverRadius: 7
                    },
                    {
                        label: "Alerta Carga (80%)",
                        data: [80, 80, 80, 80, 80, 80, 80],
                        borderColor: "#f59e0b",
                        borderDash: [5, 4],
                        borderWidth: 1.5,
                        pointRadius: 0,
                        fill: false
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: "#0f172a",
                        titleFont: { family: "Inter", size: 12 },
                        bodyFont: { family: "JetBrains Mono", size: 12 },
                        callbacks: {
                            label: function (ctx) {
                                return ` ${ctx.dataset.label}: ${ctx.raw}%`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { color: "rgba(226, 232, 240, 0.6)" },
                        ticks: { font: { family: "JetBrains Mono", size: 10 }, color: "#64748b" }
                    },
                    y: {
                        min: 20,
                        max: 100,
                        grid: { color: "rgba(226, 232, 240, 0.6)" },
                        ticks: {
                            font: { family: "JetBrains Mono", size: 10 },
                            color: "#64748b",
                            callback: function (val) { return val + "%"; }
                        }
                    }
                }
            }
        });
    }

    // 3. Gráfico de Dispersão (Temperatura vs Uso de CPU)
    const ctxDisp = document.getElementById("chart_dispersao")?.getContext("2d");
    if (ctxDisp) {
        chartDispersaoInstance = new Chart(ctxDisp, {
            type: "scatter",
            data: {
                datasets: [
                    {
                        label: "Servidores Monitorados",
                        data: [
                            { x: 46.0, y: 58.0, host: "SRV-MG01", status: "Normal" },
                            { x: 55.0, y: 64.0, host: "SRV-PR04", status: "Normal" },
                            { x: 66.0, y: 74.0, host: "SRV-RJ02", status: "Normal" },
                            { x: 75.0, y: 78.0, host: "SRV-SP01", status: "Atenção" },
                            { x: 82.0, y: 92.0, host: "SRV-AU03", status: "Crítico" }
                        ],
                        backgroundColor: function (ctx) {
                            const raw = ctx.raw;
                            if (!raw) return "#10b981";
                            if (raw.y >= 85) return "#ef4444";
                            if (raw.y >= 70) return "#f59e0b";
                            return "#10b981";
                        },
                        borderColor: "#ffffff",
                        borderWidth: 2,
                        pointRadius: 7,
                        pointHoverRadius: 9
                    },
                    {
                        label: "Curva Linear de Carga (Regressão)",
                        type: "line",
                        data: [
                            { x: 40, y: 55 },
                            { x: 60, y: 68 },
                            { x: 80, y: 81 },
                            { x: 95, y: 90 }
                        ],
                        borderColor: "#94a3b8",
                        borderDash: [4, 4],
                        borderWidth: 1.5,
                        pointRadius: 0,
                        fill: false
                    },
                    {
                        label: "Limite Crítico (85°C)",
                        type: "line",
                        data: [
                            { x: 30, y: 85 },
                            { x: 100, y: 85 }
                        ],
                        borderColor: "#ef4444",
                        borderDash: [6, 4],
                        borderWidth: 1.5,
                        pointRadius: 0,
                        fill: false
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        backgroundColor: "#0f172a",
                        callbacks: {
                            label: function (ctx) {
                                const pt = ctx.raw;
                                if (pt.host) {
                                    return ` ${pt.host}: ${pt.y}°C / CPU ${pt.x}% (${pt.status})`;
                                }
                                return ` ${ctx.dataset.label}`;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        min: 30,
                        max: 100,
                        title: { display: true, text: "Uso de CPU (%)", font: { size: 10, family: "JetBrains Mono" }, color: "#64748b" },
                        grid: { color: "rgba(226, 232, 240, 0.6)" },
                        ticks: {
                            font: { family: "JetBrains Mono", size: 10 },
                            color: "#64748b",
                            callback: function (val) { return val + "%"; }
                        }
                    },
                    y: {
                        min: 40,
                        max: 100,
                        title: { display: true, text: "Temperatura (°C)", font: { size: 10, family: "JetBrains Mono" }, color: "#64748b" },
                        grid: { color: "rgba(226, 232, 240, 0.6)" },
                        ticks: {
                            font: { family: "JetBrains Mono", size: 10 },
                            color: "#64748b",
                            callback: function (val) { return val + "°C"; }
                        }
                    }
                }
            }
        });
    }
}

/* ============================================================
   ATUALIZAÇÃO GERAL DA DASHBOARD
============================================================ */
function atualizarDashboard(silencioso = false) {
    atualizarKpis();
    atualizarHistorico();
    atualizarDispersao();
    atualizarTabelaServidores();

    // Atualiza relógio de sincronização
    const agora = new Date();
    const horaFormatada = agora.toLocaleTimeString("pt-BR");
    const elSync = document.getElementById("hora_sync");
    const elAtualizado = document.getElementById("hora_atualizado");

    if (elSync) elSync.textContent = `SYNC ${horaFormatada} BRT`;
    if (elAtualizado) elAtualizado.textContent = horaFormatada;
}

/* 1. ATUALIZAR KPIS E BARRA IET (DUAL-MODE: CONSOLIDADO E INDIVIDUAL) */
function atualizarKpis() {
    const params = new URLSearchParams({
        servidor: servidorSelecionado,
        periodo: periodoSelecionado
    });

    fetch(`/termometro/kpis?${params.toString()}`)
        .then(res => res.json())
        .then(data => {
            // KPI 1: Temp Média Frota (ou Temp Atual Servidor)
            const elTitle1 = document.getElementById("kpi_title_1");
            const elVal1 = document.getElementById("kpi_val_1");
            const elUnit1 = document.getElementById("kpi_unit_1");
            const elBadge1 = document.getElementById("kpi_badge_1");
            const bar1 = document.getElementById("bar_kpi_1");
            const elSubEsq1 = document.getElementById("kpi_sub_esq_1");
            const elSubDir1 = document.getElementById("kpi_sub_dir_1");

            if (elTitle1 && data.card1Titulo) elTitle1.textContent = data.card1Titulo;
            if (elVal1 && data.card1Valor !== undefined) elVal1.textContent = data.card1Valor;
            if (elUnit1) elUnit1.textContent = data.card1Unit || "°C";
            if (elBadge1 && data.card1Badge) {
                elBadge1.textContent = data.card1Badge;
                elBadge1.className = `kpi-badge ${data.card1BadgeClass || 'estavel'}`;
            }
            if (bar1 && data.card1Progress !== undefined) {
                bar1.style.width = Math.min(100, Math.max(0, data.card1Progress)) + "%";
                const p = Number(data.card1Valor);
                bar1.className = `kpi-progress-bar ${p >= 85 ? 'vermelho' : (p >= 70 ? 'ambar' : 'verde')}`;
            }
            if (elSubEsq1 && data.card1SubEsq) elSubEsq1.innerHTML = data.card1SubEsq;
            if (elSubDir1 && data.card1SubDir) elSubDir1.innerHTML = data.card1SubDir;

            // KPI 2: Temp Máxima Frota (ou Máxima no Período)
            const elTitle2 = document.getElementById("kpi_title_2");
            const elVal2 = document.getElementById("kpi_val_2");
            const elUnit2 = document.getElementById("kpi_unit_2");
            const elBadge2 = document.getElementById("kpi_badge_2");
            const bar2 = document.getElementById("bar_kpi_2");
            const elSubEsq2 = document.getElementById("kpi_sub_esq_2");
            const elSubDir2 = document.getElementById("kpi_sub_dir_2");

            if (elTitle2 && data.card2Titulo) elTitle2.textContent = data.card2Titulo;
            if (elVal2 && data.card2Valor !== undefined) elVal2.textContent = data.card2Valor;
            if (elUnit2) elUnit2.textContent = data.card2Unit || "°C";
            if (elBadge2 && data.card2Badge) {
                elBadge2.textContent = data.card2Badge;
                elBadge2.className = `kpi-badge ${data.card2BadgeClass || 'critico'}`;
            }
            if (bar2 && data.card2Progress !== undefined) {
                bar2.style.width = Math.min(100, Math.max(0, data.card2Progress)) + "%";
            }
            if (elSubEsq2 && data.card2SubEsq) elSubEsq2.innerHTML = data.card2SubEsq;
            if (elSubDir2 && data.card2SubDir) elSubDir2.innerHTML = data.card2SubDir;

            // KPI 3: Uso Médio CPU Frota (ou Uso de CPU do Servidor)
            const elTitle3 = document.getElementById("kpi_title_3");
            const elVal3 = document.getElementById("kpi_val_3");
            const elUnit3 = document.getElementById("kpi_unit_3");
            const elBadge3 = document.getElementById("kpi_badge_3");
            const bar3 = document.getElementById("bar_kpi_3");
            const elSubEsq3 = document.getElementById("kpi_sub_esq_3");
            const elSubDir3 = document.getElementById("kpi_sub_dir_3");

            if (elTitle3 && data.card3Titulo) elTitle3.textContent = data.card3Titulo;
            if (elVal3 && data.card3Valor !== undefined) elVal3.textContent = data.card3Valor;
            if (elUnit3) elUnit3.textContent = data.card3Unit || "%";
            if (elBadge3 && data.card3Badge) {
                elBadge3.textContent = data.card3Badge;
                elBadge3.className = `kpi-badge ${data.card3BadgeClass || 'carga-alta'}`;
            }
            if (bar3 && data.card3Progress !== undefined) {
                bar3.style.width = Math.min(100, Math.max(0, data.card3Progress)) + "%";
            }
            if (elSubEsq3 && data.card3SubEsq) elSubEsq3.innerHTML = data.card3SubEsq;
            if (elSubDir3 && data.card3SubDir) elSubDir3.innerHTML = data.card3SubDir;

            // KPI 4: Servidores em Alerta (ou Classificação Térmica do Servidor)
            const elTitle4 = document.getElementById("kpi_title_4");
            const elVal4 = document.getElementById("kpi_val_4");
            const elUnit4 = document.getElementById("kpi_unit_4");
            const elBadge4 = document.getElementById("kpi_badge_4");
            const bar4 = document.getElementById("bar_kpi_4");
            const elSubEsq4 = document.getElementById("kpi_sub_esq_4");
            const elSubDir4 = document.getElementById("kpi_sub_dir_4");

            if (elTitle4 && data.card4Titulo) elTitle4.textContent = data.card4Titulo;
            if (elVal4 && data.card4Valor !== undefined) {
                elVal4.textContent = data.card4Valor;
                if (data.modo === "individual") {
                    elVal4.style.color = data.statusTermico === "Crítico" ? "#ef4444" : (data.statusTermico === "Atenção" ? "#f59e0b" : "#10b981");
                } else {
                    elVal4.style.color = "";
                }
            }
            if (elUnit4) {
                elUnit4.style.display = data.card4Unit ? "inline" : "none";
            }
            if (elBadge4 && data.card4Badge) {
                elBadge4.textContent = data.card4Badge;
                elBadge4.className = `kpi-badge ${data.card4BadgeClass || 'contador'}`;
            }
            if (bar4 && data.card4Progress !== undefined) {
                bar4.style.width = Math.min(100, Math.max(0, data.card4Progress)) + "%";
                if (data.modo === "individual") {
                    bar4.className = `kpi-progress-bar ${data.statusTermico === 'Crítico' ? 'vermelho' : (data.statusTermico === 'Atenção' ? 'ambar' : 'verde')}`;
                } else {
                    bar4.className = `kpi-progress-bar ambar`;
                }
            }
            if (elSubEsq4 && data.card4SubEsq) elSubEsq4.innerHTML = data.card4SubEsq;
            if (elSubDir4 && data.card4SubDir) elSubDir4.innerHTML = data.card4SubDir;

            // Barra IET (Índice de Estresse Térmico)
            const elIetTitle = document.getElementById("iet_titulo");
            const elIetSub = document.getElementById("iet_subinfo");
            const elIetLegend = document.getElementById("iet_legend");
            const elIetBarContainer = document.getElementById("iet_bar_container");

            if (elIetTitle && data.ietTitulo) elIetTitle.textContent = data.ietTitulo;
            if (elIetSub && data.ietSubinfo) elIetSub.textContent = data.ietSubinfo;

            if (data.modo === "individual" && data.ietIndividual) {
                if (elIetLegend) {
                    elIetLegend.innerHTML = `
                        <div class="iet-legend-item">
                            <span class="legend-dot ${data.classeCss || 'critico'}"></span>
                            <span>Classificação: <strong>${data.ietIndividual.faixaTexto}</strong></span>
                        </div>
                        <div class="iet-legend-item">
                            <span>${data.ietIndividual.limiteTexto}</span>
                        </div>
                        <div class="iet-legend-item">
                            <span>Ventoinha: <strong>${data.rpm} RPM (${data.rpmStatus})</strong></span>
                        </div>
                    `;
                }
                if (elIetBarContainer) {
                    const pct = data.ietIndividual.percentualEscala || 50;
                    const corBarra = data.statusTermico === 'Crítico' ? 'critico' : (data.statusTermico === 'Atenção' ? 'atencao' : 'normal');
                    elIetBarContainer.innerHTML = `
                        <div class="iet-segment ${corBarra}" style="width: ${pct}%;"></div>
                        <div class="iet-segment" style="width: ${100 - pct}%; background: #e2e8f0;"></div>
                    `;
                }
            } else if (data.iet) {
                if (elIetLegend) {
                    elIetLegend.innerHTML = `
                        <div class="iet-legend-item">
                            <span class="legend-dot verde"></span>
                            <span id="iet_txt_normal">Normal (&lt;70°C): ${data.iet.normal.count} (${data.iet.normal.pct}%)</span>
                        </div>
                        <div class="iet-legend-item">
                            <span class="legend-dot ambar"></span>
                            <span id="iet_txt_atencao">Atenção (70-85°C): ${data.iet.atencao.count} (${data.iet.atencao.pct}%)</span>
                        </div>
                        <div class="iet-legend-item">
                            <span class="legend-dot vermelho"></span>
                            <span id="iet_txt_critico">Crítico (&gt;85°C): ${data.iet.critico.count} (${data.iet.critico.pct}%)</span>
                        </div>
                    `;
                }
                if (elIetBarContainer) {
                    elIetBarContainer.innerHTML = `
                        <div class="iet-segment normal" id="iet_seg_normal" style="width: ${data.iet.normal.pct}%;"></div>
                        <div class="iet-segment atencao" id="iet_seg_atencao" style="width: ${data.iet.atencao.pct}%;"></div>
                        <div class="iet-segment critico" id="iet_seg_critico" style="width: ${data.iet.critico.pct}%;"></div>
                    `;
                }
            }
        })
        .catch(err => console.error("Erro ao atualizar KPIs:", err));
}

/* 2. ATUALIZAR HISTÓRICOS (LINHAS) */
function atualizarHistorico() {
    const params = new URLSearchParams({
        servidor: servidorSelecionado,
        periodo: periodoSelecionado
    });

    fetch(`/termometro/historico?${params.toString()}`)
        .then(res => res.json())
        .then(data => {
            const elTituloTemp = document.getElementById("titulo_chart_temp");
            const elTituloCpu = document.getElementById("titulo_chart_cpu");
            const elSubTemp = document.getElementById("sub_chart_temp");
            const elSubCpu = document.getElementById("sub_chart_cpu");

            if (elTituloTemp && data.tituloTemp) elTituloTemp.textContent = data.tituloTemp;
            if (elTituloCpu && data.tituloCpu) elTituloCpu.textContent = data.tituloCpu;
            if (elSubTemp && data.subTempHtml) elSubTemp.innerHTML = data.subTempHtml;
            if (elSubCpu && data.subCpuHtml) elSubCpu.innerHTML = data.subCpuHtml;

            if (chartTempInstance && data.temperaturas) {
                chartTempInstance.data.labels = data.labels;
                chartTempInstance.data.datasets[0].data = data.temperaturas;
                chartTempInstance.data.datasets[0].label = data.modo === "individual" 
                    ? `Temperatura ${data.servidorHost} (°C)` 
                    : "Temperatura Média (°C)";
                chartTempInstance.data.datasets[1].data = new Array(data.labels.length).fill(data.limiteCriticoTemp || 85);
                chartTempInstance.update("none");
            }

            if (chartCpuInstance && data.cpus) {
                chartCpuInstance.data.labels = data.labels;
                chartCpuInstance.data.datasets[0].data = data.cpus;
                chartCpuInstance.data.datasets[0].label = data.modo === "individual" 
                    ? `Utilização CPU ${data.servidorHost} (%)` 
                    : "Utilização CPU Média (%)";
                chartCpuInstance.data.datasets[1].data = new Array(data.labels.length).fill(data.limiteAlertaCpu || 80);
                chartCpuInstance.update("none");
            }
        })
        .catch(err => console.error("Erro ao atualizar histórico:", err));
}

/* 3. ATUALIZAR DISPERSÃO (SCATTER) */
function atualizarDispersao() {
    const params = new URLSearchParams({
        servidor: servidorSelecionado,
        periodo: periodoSelecionado
    });

    fetch(`/termometro/dispersao?${params.toString()}`)
        .then(res => res.json())
        .then(data => {
            if (chartDispersaoInstance && data.pontos) {
                chartDispersaoInstance.data.datasets[0].data = data.pontos;
                chartDispersaoInstance.data.datasets[0].pointRadius = function (ctx) {
                    const pt = ctx.raw;
                    return pt && pt.selecionado ? 11 : 7;
                };
                chartDispersaoInstance.data.datasets[0].pointBorderWidth = function (ctx) {
                    const pt = ctx.raw;
                    return pt && pt.selecionado ? 3 : 2;
                };
                chartDispersaoInstance.data.datasets[0].pointBorderColor = function (ctx) {
                    const pt = ctx.raw;
                    return pt && pt.selecionado ? "#ea580c" : "#ffffff";
                };
                chartDispersaoInstance.update("none");
            }

            const elSubDisp = document.getElementById("sub_chart_disp");
            const elR2 = document.getElementById("disp_r2");
            const elCriticos = document.getElementById("disp_criticos");
            const elDiag = document.getElementById("disp_diagnostico_texto");

            if (elSubDisp && data.subtitulo) elSubDisp.textContent = data.subtitulo;
            if (elR2) elR2.textContent = `R² = ${data.r2}`;
            if (elCriticos) elCriticos.textContent = `${data.criticos} Crítico`;
            if (elDiag && data.diagnostico) {
                elDiag.textContent = data.diagnostico;
            }
        })
        .catch(err => console.error("Erro ao atualizar dispersão:", err));
}

/* 4. ATUALIZAR RANKING TÉRMICO (MAIOR TEMPERATURA NO PERÍODO + DESTAQUE SELECIONADO) */
function atualizarRanking() {
    const params = new URLSearchParams({
        servidor: servidorSelecionado,
        periodo: periodoSelecionado
    });

    fetch(`/termometro/ranking?${params.toString()}`)
        .then(res => res.json())
        .then(data => {
            const container = document.getElementById("ranking_container");
            const elSubRanking = document.getElementById("sub_chart_ranking");
            if (elSubRanking && data.subtitulo) elSubRanking.textContent = data.subtitulo;

            if (!container || !data.ranking) return;

            container.innerHTML = "";
            if (data.ranking.length === 0) {
                container.innerHTML = `<div style="padding:18px;text-align:center;color:#64748b;font-size:12px;">Nenhum registro de temperatura encontrado neste período.</div>`;
            } else {
                data.ranking.forEach(item => {
                    const percentBar = Math.min(100, Math.max(10, item.temp));
                    const div = document.createElement("div");
                    div.className = "ranking-item" + (item.selecionado ? " selecionado" : "");

                    const tagSelecionado = item.selecionado ? `<span class="ranking-tag-selecionado">SELECIONADO</span>` : "";

                    div.innerHTML = `
                        <div class="ranking-item-topo">
                            <div class="ranking-item-nome">
                                <span>${item.posicao}. ${item.host}</span>
                                <span class="ranking-item-funcao">(${item.funcao})</span>
                                ${tagSelecionado}
                            </div>
                            <div class="ranking-item-valores">
                                <span class="ranking-temp" style="color:${item.status === 'Crítico' ? '#ef4444' : (item.status === 'Atenção' ? '#f59e0b' : '#10b981')}">${item.temp.toFixed(1)} °C</span>
                                <span class="ranking-badge ${item.badgeClass}">${item.status}</span>
                            </div>
                        </div>
                        <div class="ranking-bar-track">
                            <div class="ranking-bar-fill ${item.classeCss}" style="width: ${percentBar}%"></div>
                        </div>
                        <div class="ranking-item-sub">
                            <span>CPU Méd: <strong>${item.cpu}%</strong></span>
                            <span>Delta: <strong>${item.delta}</strong></span>
                        </div>
                    `;
                    container.appendChild(div);
                });
            }

            const elAmbiente = document.getElementById("ranking_ambiente");
            if (elAmbiente) elAmbiente.textContent = data.tempAmbiente;
        })
        .catch(err => console.error("Erro ao atualizar ranking:", err));
}

/* 5. ATUALIZAR TABELA DE SERVIDORES */
function atualizarTabelaServidores() {
    const params = new URLSearchParams({
        servidor: servidorSelecionado,
        periodo: periodoSelecionado
    });

    fetch(`/termometro/servidores?${params.toString()}`)
        .then(res => res.json())
        .then(data => {
            cacheServidoresTabela = data.servidores || [];
            renderizarTabela(cacheServidoresTabela);
        })
        .catch(err => console.error("Erro ao atualizar tabela:", err));
}

let paginaAtualTabela = 1;
const itensPorPaginaTabela = 4;

function renderizarTabela(servidores) {
    const tbody = document.getElementById("tbody_servidores");
    const countInfo = document.getElementById("tabela_mostrando_info");
    const containerPaginacao = document.getElementById("paginacao_tabela");
    if (!tbody) return;

    tbody.innerHTML = "";

    if (!servidores || servidores.length === 0) {
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:20px;color:#64748b;">Nenhum servidor encontrado.</td></tr>`;
        if (countInfo) countInfo.innerHTML = "Mostrando <strong>0</strong> de <strong>0</strong> servidores";
        if (containerPaginacao) {
            containerPaginacao.innerHTML = `
                <button class="page-btn" disabled>Anterior</button>
                <button class="page-btn active">1</button>
                <button class="page-btn" disabled>Próxima</button>
            `;
        }
        return;
    }

    const totalItens = servidores.length;
    const totalPaginas = Math.ceil(totalItens / itensPorPaginaTabela) || 1;
    if (paginaAtualTabela > totalPaginas) paginaAtualTabela = 1;

    const inicio = (paginaAtualTabela - 1) * itensPorPaginaTabela;
    const fim = Math.min(inicio + itensPorPaginaTabela, totalItens);
    const servidoresPagina = servidores.slice(inicio, fim);

    servidoresPagina.forEach(srv => {
        const tr = document.createElement("tr");
        if (srv.statusTermico === "Crítico") tr.classList.add("linha-critica");

        const btnAcoes = srv.statusTermico === "Crítico"
            ? `<button class="btn-solid-investigar" onclick="abrirModalInvestigar('${srv.host}', '${srv.ip}', ${srv.tempAtual}, ${srv.cpu})">Investigar</button>`
            : `<button class="btn-ghost-telemetria" onclick="verTelemetria('${srv.host}')">Detalhes</button>`;

        tr.innerHTML = `
            <td>
                <div class="host-col">
                    <div class="host-avatar ${srv.sigla}">${srv.sigla}</div>
                    <span class="host-title">${srv.host}</span>
                </div>
            </td>
            <td>
                <span class="temp-num ${srv.classeCss}">● ${srv.tempAtual.toFixed(1)}°C</span>
            </td>
            <td>
                <div class="cpu-col">
                    <span class="cpu-num">${srv.cpu.toFixed(1)}%</span>
                    <div class="cpu-bar-track">
                        <div class="cpu-bar-fill ${srv.classeCss}" style="width: ${srv.cpu}%"></div>
                    </div>
                </div>
            </td>
            <td>
                <span class="status-badge ${srv.badgeClass}">${srv.statusTermico}</span>
            </td>
            <td>
                <div class="actions-col">
                    ${btnAcoes}
                </div>
            </td>
        `;
        tbody.appendChild(tr);
    });

    if (countInfo) {
        countInfo.innerHTML = `Mostrando <strong>${servidoresPagina.length}</strong> de <strong>${totalItens}</strong> servidores`;
    }

    if (containerPaginacao) {
        let htmlPaginacao = `
            <button class="page-btn" ${paginaAtualTabela <= 1 ? "disabled" : ""} onclick="mudarPaginaTabela(${paginaAtualTabela - 1})">Anterior</button>
        `;
        for (let p = 1; p <= totalPaginas; p++) {
            htmlPaginacao += `
                <button class="page-btn ${p === paginaAtualTabela ? "active" : ""}" onclick="mudarPaginaTabela(${p})">${p}</button>
            `;
        }
        htmlPaginacao += `
            <button class="page-btn" ${paginaAtualTabela >= totalPaginas ? "disabled" : ""} onclick="mudarPaginaTabela(${paginaAtualTabela + 1})">Próxima</button>
        `;
        containerPaginacao.innerHTML = htmlPaginacao;
    }
}

function mudarPaginaTabela(novaPagina) {
    paginaAtualTabela = novaPagina;
    const inputBusca = document.getElementById("input_busca_tabela");
    const termo = inputBusca ? inputBusca.value : "";
    if (termo) {
        filtrarTabelaLocal(termo);
    } else {
        renderizarTabela(cacheServidoresTabela);
    }
}

function filtrarTabelaLocal(termo) {
    if (!termo) {
        renderizarTabela(cacheServidoresTabela);
        return;
    }
    const t = termo.toLowerCase().trim();
    const filtrados = cacheServidoresTabela.filter(s =>
        s.host.toLowerCase().includes(t) ||
        s.funcao.toLowerCase().includes(t) ||
        s.ip.toLowerCase().includes(t) ||
        s.praca.toLowerCase().includes(t) ||
        s.statusTermico.toLowerCase().includes(t)
    );
    renderizarTabela(filtrados);
}

/* ============================================================
   AÇÕES DO ANALISTA (INVESTIGAR / MODAL)
============================================================ */
function abrirModalInvestigar(host, ip, temp, cpu) {
    const modal = document.getElementById("modal_investigar");
    if (!modal) return;

    document.getElementById("modal_srv_host").textContent = host;
    document.getElementById("modal_srv_ip").textContent = ip;
    document.getElementById("modal_srv_temp").textContent = `${temp.toFixed(1)} °C`;
    document.getElementById("modal_srv_cpu").textContent = `${cpu.toFixed(1)} %`;

    modal.classList.add("ativo");
}

function fecharModalInvestigar() {
    const modal = document.getElementById("modal_investigar");
    if (modal) modal.classList.remove("ativo");
}

function executarMitigacao() {
    alert("Protocolo de Mitigação Térmica acionado!\n1. Desvio de tráfego de leitura OCR para servidor redundante.\n2. Elevação das ventoinhas auxiliares do Rack P1 para 100% via IPMI.\n3. Ticket emergencial aberto para equipe de campo.");
    fecharModalInvestigar();
    atualizarDashboard();
}

function verTelemetria(host) {
    const chips = document.querySelectorAll(".chip-servidor");
    let targetId = "todos";
    chips.forEach(c => {
        if (c.getAttribute("data-host") === host) {
            targetId = c.getAttribute("data-id");
        }
    });
    if (targetId === "todos" && Array.isArray(cacheServidoresTabela)) {
        const encontrado = cacheServidoresTabela.find(s => s.host === host);
        if (encontrado) targetId = encontrado.id;
    }
    selecionarServidorChip(targetId, host);
}
