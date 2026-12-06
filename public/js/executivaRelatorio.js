/**
 * executivaRelatorio.js
 * Módulo para geração de Relatórios Executivos (PDF e CSV) da tela dashboard-executiva.html (SorveSys)
 * Utiliza jsPDF e jspdf-autotable com identidade visual oficial (Laranja, Branco, Slate).
 */

(function (window) {
    "use strict";

    var CORES = {
        laranjaPrimario: [234, 88, 12],    // #EA580C
        laranjaClaro: [255, 247, 237],     // #FFF7ED
        textoEscuro: [15, 23, 42],         // #0F172A
        textoSecundario: [71, 85, 105],    // #475569
        textoSuave: [148, 163, 184],       // #94A3B8
        fundoCard: [248, 250, 252],        // #F8FAFC
        borda: [226, 232, 240],            // #E2E8F0
        critico: [220, 38, 38],            // #DC2626
        criticoFundo: [254, 242, 242],     // #FEF2F2
        moderado: [217, 119, 6],           // #D97706
        moderadoFundo: [255, 251, 235],    // #FFFBEB
        sucesso: [5, 150, 105],            // #059669
        sucessoFundo: [236, 253, 245]      // #ECFDF5
    };

    function pad2(n) {
        return n < 10 ? "0" + n : String(n);
    }

    function gerarCarimboArquivo() {
        var agora = new Date();
        return (
            agora.getFullYear() +
            pad2(agora.getMonth() + 1) +
            pad2(agora.getDate()) +
            "-" +
            pad2(agora.getHours()) +
            pad2(agora.getMinutes())
        );
    }

    function formatarDataHoraAtual() {
        var agora = new Date();
        return (
            pad2(agora.getDate()) + "/" +
            pad2(agora.getMonth() + 1) + "/" +
            agora.getFullYear() + " às " +
            pad2(agora.getHours()) + ":" +
            pad2(agora.getMinutes()) + ":" +
            pad2(agora.getSeconds())
        );
    }

    function formatarPctPtBr(valor, casas) {
        if (valor === null || valor === undefined || isNaN(Number(valor))) {
            return "--";
        }
        return Number(valor).toFixed(casas !== undefined ? casas : 1).replace(".", ",") + "%";
    }

    function limparCelulaCsv(valor) {
        return String(valor === null || valor === undefined ? "" : valor)
            .replace(/[\r\n;]+/g, " ")
            .trim();
    }

    function verificarJsPdfDisponivel() {
        return Boolean(window.jspdf && window.jspdf.jsPDF);
    }

    /* ==================== GERAÇÃO DE CSV ==================== */
    function gerarCsv(dadosResumo, pracasRanking) {
        if (!dadosResumo) {
            throw new Error("Aguarde o carregamento dos dados antes de exportar.");
        }

        var k = dadosResumo.kpis || {};
        var pracas = Array.isArray(pracasRanking) && pracasRanking.length > 0
            ? pracasRanking
            : (Array.isArray(dadosResumo.topPracas) ? dadosResumo.topPracas : []);

        var linhas = [
            "RESUMO EXECUTIVO SORVESYS",
            "Pracas_Criticas;Total_Pracas;Delta_vs_Ontem;Alertas_Ativos;Alertas_Criticos;Alertas_Moderados;Hardware_Afetado_Unico;Disponibilidade_SLA(%);Meta_SLA(%)",
            [
                k.pracasCriticas || 0,
                k.totalPracas || 0,
                k.deltaCriticasOntem || 0,
                k.alertasAtivosTotal || 0,
                k.alertasCriticos || 0,
                k.alertasModerados || 0,
                k.hardwareAfetadoUnico || 0,
                String(k.disponibilidadePct || 0).replace(".", ","),
                String(k.metaSlaPct || 99.5).replace(".", ",")
            ].join(";"),
            "",
            "RANKING DE CRITICIDADE POR PRACA",
            "Posicao;Praca;Rodovia;Km;Cidade;UF;Status;Score_Criticidade;Alertas_Ativos;Criticos;Moderados;Hardware_Afetado;Disponibilidade_24h(%);Ticket_Jira"
        ];

        pracas.forEach(function (p) {
            linhas.push([
                "#" + p.posicao,
                limparCelulaCsv(p.nome_praca),
                limparCelulaCsv(p.rodovia),
                p.km !== null && p.km !== undefined ? String(p.km).replace(".", ",") : "",
                limparCelulaCsv(p.cidade),
                limparCelulaCsv(p.uf),
                limparCelulaCsv(p.status_label),
                p.score_criticidade || 0,
                p.alertas_ativos || 0,
                p.alertas_criticos || 0,
                p.alertas_moderados || 0,
                p.componentes_afetados || 0,
                String(p.disponibilidade_pct || 0).replace(".", ","),
                limparCelulaCsv(p.chave_jira || "-")
            ].join(";"));
        });

        var nomeArquivo = "sorvesys-overview-executivo-" + gerarCarimboArquivo() + ".csv";
        var csvConteudo = linhas.join("\n");

        return {
            nomeArquivo: nomeArquivo,
            csvConteudo: csvConteudo
        };
    }

    function baixarCsv(dadosResumo, pracasRanking) {
        var resultado = gerarCsv(dadosResumo, pracasRanking);
        var blob = new Blob(["\uFEFF" + resultado.csvConteudo], { type: "text/csv;charset=utf-8;" });
        var url = URL.createObjectURL(blob);
        var link = document.createElement("a");

        link.href = url;
        link.download = resultado.nomeArquivo;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);

        return resultado;
    }

    /* ==================== HELPERS DE LAYOUT PDF ==================== */
    function desenharTituloSecao(doc, titulo, x, y) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10.5);
        doc.setTextColor(CORES.textoEscuro[0], CORES.textoEscuro[1], CORES.textoEscuro[2]);
        doc.text(titulo, x, y);

        doc.setDrawColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
        doc.setLineWidth(1);
        doc.line(x, y + 3, x + doc.getTextWidth(titulo), y + 3);
    }

    function desenharCardKpi(doc, x, y, w, h, titulo, valor, detalhe, corValor, corFundo) {
        doc.setFillColor(corFundo[0], corFundo[1], corFundo[2]);
        doc.setDrawColor(CORES.borda[0], CORES.borda[1], CORES.borda[2]);
        doc.setLineWidth(0.8);
        doc.roundedRect(x, y, w, h, 4, 4, "FD");

        doc.setFillColor(corValor[0], corValor[1], corValor[2]);
        doc.rect(x, y + 2, 3, h - 4, "F");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.5);
        doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
        doc.text(titulo, x + 10, y + 14);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(16);
        doc.setTextColor(corValor[0], corValor[1], corValor[2]);
        doc.text(String(valor), x + 10, y + 33);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
        var linhasDetalhe = doc.splitTextToSize(String(detalhe || ""), w - 16);
        doc.text(linhasDetalhe, x + 10, y + 46);
    }

    function capturarCanvasImagem(idCanvas) {
        try {
            var canvas = document.getElementById(idCanvas);
            if (!canvas || !canvas.width || !canvas.height) return null;
            return canvas.toDataURL("image/png", 1.0);
        } catch (e) {
            return null;
        }
    }

    /* ==================== GERAÇÃO DE PDF ==================== */
    function gerarPdf(dadosResumo, pracasRanking, sessao) {
        if (!dadosResumo) {
            throw new Error("Aguarde o carregamento dos dados antes de exportar.");
        }
        if (!verificarJsPdfDisponivel()) {
            throw new Error("A biblioteca de geração de PDF não está disponível no momento.");
        }

        var jsPDF = window.jspdf.jsPDF;
        if (jsPDF && jsPDF.API && typeof jsPDF.API.autoTable !== "function" && window.jspdfAutoTable) {
            window.jspdfAutoTable.applyPlugin(jsPDF);
        }

        var doc = new jsPDF({
            orientation: "portrait",
            unit: "pt",
            format: "a4"
        });

        var larguraPagina = doc.internal.pageSize.getWidth();
        var alturaPagina = doc.internal.pageSize.getHeight();
        var margemEsq = 36;
        var margemDir = 36;
        var larguraConteudo = larguraPagina - margemEsq - margemDir;

        var k = dadosResumo.kpis || {};
        var saude = dadosResumo.saudePracas || {};
        var gargalos = Array.isArray(dadosResumo.gargalosHardware) ? dadosResumo.gargalosHardware : [];
        var incidentes = dadosResumo.incidentes7Dias || {};
        var pracas = Array.isArray(pracasRanking) && pracasRanking.length > 0
            ? pracasRanking
            : (Array.isArray(dadosResumo.topPracas) ? dadosResumo.topPracas : []);

        var nomeEmpresa = (sessao && sessao.empresa) ? sessao.empresa : "SorveSys";
        var nomeGestor = (sessao && sessao.nome) ? sessao.nome : "Gestor";
        var dataGeracao = formatarDataHoraAtual();
        var yCursor = 42;

        // 1. BANNER DE CABEÇALHO
        doc.setFillColor(CORES.laranjaClaro[0], CORES.laranjaClaro[1], CORES.laranjaClaro[2]);
        doc.roundedRect(margemEsq, yCursor, larguraConteudo, 66, 6, 6, "F");

        doc.setDrawColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
        doc.setLineWidth(3);
        doc.line(margemEsq, yCursor, margemEsq, yCursor + 66);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(15);
        doc.setTextColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
        doc.text("SorveSys · Visão Executiva Consolidada", margemEsq + 14, yCursor + 22);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(10.5);
        doc.setTextColor(CORES.textoEscuro[0], CORES.textoEscuro[1], CORES.textoEscuro[2]);
        doc.text("Relatório Executivo de Criticidade, Hardware e SLA de Praças de Pedágio", margemEsq + 14, yCursor + 39);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.5);
        doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
        doc.text(
            "Empresa: " + nomeEmpresa + "  ·  Gestor: " + nomeGestor + "  ·  Emitido em: " + dataGeracao,
            margemEsq + 14,
            yCursor + 54
        );

        yCursor += 84;

        // 2. INDICADORES PRINCIPAIS (4 CARDS KPI)
        desenharTituloSecao(doc, "1. Indicadores Principais", margemEsq, yCursor);
        yCursor += 14;

        var gapCard = 10;
        var larguraCard = (larguraConteudo - gapCard * 3) / 4;
        var alturaCard = 58;

        var delta = Number(k.deltaCriticasOntem) || 0;
        var textoDelta = "Estável vs. ontem";
        if (delta > 0) textoDelta = "+" + delta + " vs. ontem";
        else if (delta < 0) textoDelta = delta + " vs. ontem";

        var disp = Number(k.disponibilidadePct);
        var meta = Number(k.metaSlaPct) || 99.5;
        var corSla = CORES.sucesso;
        var fundoSla = CORES.sucessoFundo;
        if (!isNaN(disp)) {
            if (disp < meta - 1.5) {
                corSla = CORES.critico;
                fundoSla = CORES.criticoFundo;
            } else if (disp < meta) {
                corSla = CORES.moderado;
                fundoSla = CORES.moderadoFundo;
            }
        }

        desenharCardKpi(
            doc,
            margemEsq,
            yCursor,
            larguraCard,
            alturaCard,
            "PRAÇAS CRÍTICAS",
            String(Number(k.pracasCriticas) || 0) + " / " + String(Number(k.totalPracas) || 0),
            textoDelta,
            CORES.critico,
            CORES.criticoFundo
        );

        desenharCardKpi(
            doc,
            margemEsq + (larguraCard + gapCard),
            yCursor,
            larguraCard,
            alturaCard,
            "ALERTAS ATIVOS",
            String(Number(k.alertasAtivosTotal) || 0),
            (Number(k.alertasCriticos) || 0) + " Críticos · " + (Number(k.alertasModerados) || 0) + " Alertas",
            CORES.moderado,
            CORES.moderadoFundo
        );

        desenharCardKpi(
            doc,
            margemEsq + (larguraCard + gapCard) * 2,
            yCursor,
            larguraCard,
            alturaCard,
            "HARDWARE AFETADO",
            String(Number(k.hardwareAfetadoUnico) || 0),
            "Componentes únicos",
            CORES.laranjaPrimario,
            CORES.laranjaClaro
        );

        desenharCardKpi(
            doc,
            margemEsq + (larguraCard + gapCard) * 3,
            yCursor,
            larguraCard,
            alturaCard,
            "DISPONIBILIDADE SLA",
            formatarPctPtBr(disp, 1),
            "Meta: " + formatarPctPtBr(meta, 1),
            corSla,
            fundoSla
        );

        yCursor += alturaCard + 22;

        // 3. ANÁLISE CONSOLIDADA (SAÚDE, GARGALOS E INCIDENTES 7D)
        desenharTituloSecao(doc, "2. Análise Consolidada — Saúde, Gargalos e Incidentes (7 Dias)", margemEsq, yCursor);
        yCursor += 14;

        var totalSaude = Number(saude.total) || 0;
        var imgSaude = capturarCanvasImagem("grafico_saude_pracas");
        var imgIncidentes = capturarCanvasImagem("grafico_incidentes_7d");

        if (imgSaude || imgIncidentes) {
            var alturaBoxGrafico = 104;
            var metade = (larguraConteudo - 12) / 2;

            // Box Esquerdo: Saúde das Praças
            doc.setFillColor(CORES.fundoCard[0], CORES.fundoCard[1], CORES.fundoCard[2]);
            doc.setDrawColor(CORES.borda[0], CORES.borda[1], CORES.borda[2]);
            doc.setLineWidth(0.8);
            doc.roundedRect(margemEsq, yCursor, metade, alturaBoxGrafico, 4, 4, "FD");

            doc.setFont("helvetica", "bold");
            doc.setFontSize(8.5);
            doc.setTextColor(CORES.textoEscuro[0], CORES.textoEscuro[1], CORES.textoEscuro[2]);
            doc.text("Saúde das Praças (" + totalSaude + " total)", margemEsq + 10, yCursor + 15);

            if (imgSaude) {
                doc.addImage(imgSaude, "PNG", margemEsq + 14, yCursor + 22, 72, 72);
            }

            var xLeg = imgSaude ? margemEsq + 102 : margemEsq + 14;
            doc.setFont("helvetica", "normal");
            doc.setFontSize(8.5);
            doc.setTextColor(CORES.critico[0], CORES.critico[1], CORES.critico[2]);
            doc.text("• Críticas: " + (Number(saude.criticas) || 0), xLeg, yCursor + 42);
            doc.setTextColor(CORES.moderado[0], CORES.moderado[1], CORES.moderado[2]);
            doc.text("• Em Alerta: " + (Number(saude.alerta) || 0), xLeg, yCursor + 58);
            doc.setTextColor(CORES.sucesso[0], CORES.sucesso[1], CORES.sucesso[2]);
            doc.text("• Normais: " + (Number(saude.normal) || 0), xLeg, yCursor + 74);

            // Box Direito: Incidentes 7 dias
            var xDir = margemEsq + metade + 12;
            doc.setFillColor(CORES.fundoCard[0], CORES.fundoCard[1], CORES.fundoCard[2]);
            doc.setDrawColor(CORES.borda[0], CORES.borda[1], CORES.borda[2]);
            doc.roundedRect(xDir, yCursor, metade, alturaBoxGrafico, 4, 4, "FD");

            var variacao7d = Number(incidentes.variacaoPct) || 0;
            var txtVar = (variacao7d > 0 ? "+" : "") + variacao7d + "% vs. semana anterior";
            doc.setFont("helvetica", "bold");
            doc.setFontSize(8.5);
            doc.setTextColor(CORES.textoEscuro[0], CORES.textoEscuro[1], CORES.textoEscuro[2]);
            doc.text("Incidentes — Últimos 7 Dias (" + txtVar + ")", xDir + 10, yCursor + 15);

            if (imgIncidentes) {
                doc.addImage(imgIncidentes, "PNG", xDir + 10, yCursor + 22, metade - 20, 74);
            } else {
                doc.setFont("helvetica", "normal");
                doc.setFontSize(8.5);
                doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
                doc.text(
                    "Semana atual: " + (incidentes.totalSemanaAtual || 0) +
                    " incidentes · Semana anterior: " + (incidentes.totalSemanaAnterior || 0),
                    xDir + 10,
                    yCursor + 46
                );
            }

            yCursor += alturaBoxGrafico + 14;
        }

        // Tabela compacta de Gargalos por Hardware
        var linhasGargalos = gargalos.map(function (g) {
            return [
                g.label || g.componente || "-",
                String(Number(g.componentes_unicos) || 0),
                String(Number(g.total_alertas) || 0)
            ];
        });

        if (linhasGargalos.length > 0 && typeof doc.autoTable === "function") {
            doc.autoTable({
                startY: yCursor,
                margin: { left: margemEsq, right: margemDir },
                head: [["Componente de Hardware", "Componentes Únicos Afetados", "Total de Alertas"]],
                body: linhasGargalos,
                theme: "grid",
                headStyles: {
                    fillColor: CORES.textoEscuro,
                    textColor: [255, 255, 255],
                    fontSize: 8.5,
                    fontStyle: "bold"
                },
                bodyStyles: {
                    fontSize: 8.5,
                    textColor: CORES.textoSecundario
                },
                columnStyles: {
                    1: { halign: "center", cellWidth: 150 },
                    2: { halign: "center", cellWidth: 110 }
                }
            });
            yCursor = doc.lastAutoTable.finalY + 18;
        }

        // 4. RANKING COMPLETO DE CRITICIDADE POR PRAÇA
        if (yCursor > alturaPagina - 130) {
            doc.addPage();
            yCursor = 50;
        }

        desenharTituloSecao(
            doc,
            "3. Ranking de Criticidade por Praça (" + pracas.length + (pracas.length === 1 ? " praça" : " praças") + ")",
            margemEsq,
            yCursor
        );
        yCursor += 12;

        if (typeof doc.autoTable === "function") {
            var linhasRanking = pracas.length > 0
                ? pracas.map(function (p) {
                    var local = [
                        p.rodovia || "",
                        p.km !== null && p.km !== undefined && !isNaN(Number(p.km))
                            ? "Km " + Number(p.km).toFixed(1).replace(".", ",")
                            : "",
                        p.cidade ? (p.cidade + (p.uf ? "/" + p.uf : "")) : ""
                    ].filter(Boolean).join(" · ");

                    var nomeCompleto = (p.nome_praca || "Praça") + (local ? "\n" + local : "");
                    var hw = (Number(p.componentes_afetados) || 0) > 0
                        ? p.componentes_afetados + " (" + (p.componentes_lista || []).join(", ") + ")"
                        : "Nenhum";
                    var alertasTxt = (Number(p.alertas_ativos) || 0) +
                        " (" + (Number(p.alertas_criticos) || 0) + "C / " + (Number(p.alertas_moderados) || 0) + "M)";

                    return [
                        "#" + p.posicao,
                        nomeCompleto,
                        p.status_label || "-",
                        hw,
                        alertasTxt,
                        formatarPctPtBr(p.disponibilidade_pct, 1),
                        p.chave_jira ? ("#" + p.chave_jira) : "-"
                    ];
                })
                : [["-", "Nenhuma praça de pedágio cadastrada para esta empresa.", "-", "-", "-", "-", "-"]];

            doc.autoTable({
                startY: yCursor,
                margin: { left: margemEsq, right: margemDir, top: 44, bottom: 40 },
                head: [["Pos.", "Praça / Localização", "Status", "Hardware", "Alertas", "SLA 24h", "Jira"]],
                body: linhasRanking,
                theme: "striped",
                headStyles: {
                    fillColor: CORES.laranjaPrimario,
                    textColor: [255, 255, 255],
                    fontSize: 8,
                    fontStyle: "bold"
                },
                bodyStyles: {
                    fontSize: 8,
                    textColor: CORES.textoEscuro,
                    valign: "middle"
                },
                alternateRowStyles: {
                    fillColor: CORES.fundoCard
                },
                columnStyles: {
                    0: { cellWidth: 34, halign: "center", fontStyle: "bold" },
                    1: { cellWidth: "auto" },
                    2: { cellWidth: 58, halign: "center", fontStyle: "bold" },
                    3: { cellWidth: 86 },
                    4: { cellWidth: 74, halign: "center" },
                    5: { cellWidth: 56, halign: "right" },
                    6: { cellWidth: 56, halign: "center" }
                },
                didParseCell: function (hookData) {
                    if (hookData.section === "body" && hookData.column.index === 2) {
                        var val = String(hookData.cell.raw || "").toLowerCase();
                        if (val.indexOf("crít") !== -1 || val.indexOf("crit") !== -1) {
                            hookData.cell.styles.textColor = CORES.critico;
                        } else if (val.indexOf("alert") !== -1) {
                            hookData.cell.styles.textColor = CORES.moderado;
                        } else if (val.indexOf("norm") !== -1) {
                            hookData.cell.styles.textColor = CORES.sucesso;
                        }
                    }
                }
            });
        }

        // 5. CABEÇALHOS DAS PÁGINAS INTERNAS E RODAPÉS COM PAGINAÇÃO
        var totalPaginas = doc.internal.getNumberOfPages();
        for (var i = 1; i <= totalPaginas; i++) {
            doc.setPage(i);

            if (i > 1) {
                doc.setDrawColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
                doc.setLineWidth(1.2);
                doc.line(margemEsq, 30, margemEsq + larguraConteudo, 30);

                doc.setFont("helvetica", "bold");
                doc.setFontSize(8);
                doc.setTextColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
                doc.text("SorveSys · Relatório Executivo Consolidado — " + nomeEmpresa, margemEsq, 24);

                doc.setFont("helvetica", "normal");
                doc.setFontSize(7.5);
                doc.setTextColor(CORES.textoSuave[0], CORES.textoSuave[1], CORES.textoSuave[2]);
                var txtDataCab = "Emissão: " + dataGeracao;
                doc.text(txtDataCab, margemEsq + larguraConteudo - doc.getTextWidth(txtDataCab), 24);
            }

            var yRodape = alturaPagina - 22;
            doc.setDrawColor(CORES.borda[0], CORES.borda[1], CORES.borda[2]);
            doc.setLineWidth(0.7);
            doc.line(margemEsq, yRodape - 9, margemEsq + larguraConteudo, yRodape - 9);

            doc.setFont("helvetica", "normal");
            doc.setFontSize(7.5);
            doc.setTextColor(CORES.textoSuave[0], CORES.textoSuave[1], CORES.textoSuave[2]);
            doc.text("SorveSys Telemetria Rodoviária · Relatório Executivo Gerado Automaticamente", margemEsq, yRodape);

            var textoPagina = "Página " + i + " de " + totalPaginas;
            doc.setFont("helvetica", "bold");
            doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
            doc.text(textoPagina, margemEsq + larguraConteudo - doc.getTextWidth(textoPagina), yRodape);
        }

        var nomeArquivo = "sorvesys-overview-executivo-" + gerarCarimboArquivo() + ".pdf";
        return {
            doc: doc,
            nomeArquivo: nomeArquivo
        };
    }

    function extrairPdfBase64(resultadoPdf) {
        if (!resultadoPdf || !resultadoPdf.doc) {
            throw new Error("Documento PDF inválido para serialização.");
        }
        var dataUri = resultadoPdf.doc.output("datauristring");
        var partes = String(dataUri || "").split(",");
        if (partes.length < 2 || !partes[1]) {
            throw new Error("Falha ao serializar o relatório PDF para envio por e-mail.");
        }
        return {
            nomeArquivo: resultadoPdf.nomeArquivo,
            pdfBase64: partes[1]
        };
    }

    function baixarPdf(dadosResumo, pracasRanking, sessao) {
        var resultado = gerarPdf(dadosResumo, pracasRanking, sessao);
        resultado.doc.save(resultado.nomeArquivo);
        return extrairPdfBase64(resultado);
    }

    window.ExecutivaRelatorio = {
        gerarCsv: gerarCsv,
        baixarCsv: baixarCsv,
        gerarPdf: gerarPdf,
        extrairPdfBase64: extrairPdfBase64,
        baixarPdf: baixarPdf
    };

})(window);
