/**
 * historicoSazonalRelatorio.js
 * Módulo para geração de Relatórios de Histórico Sazonal (PDF e CSV) da tela historico-sazonal.html (SorveSys)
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

    function formatarInteiro(valor) {
        return (Number(valor) || 0).toLocaleString("pt-BR");
    }

    function formatarPctPtBr(valor, casas) {
        if (valor === null || valor === undefined || isNaN(Number(valor))) {
            return "--";
        }
        return Number(valor).toFixed(casas !== undefined ? casas : 1).replace(".", ",") + "%";
    }

    function formatarKmPtBr(km) {
        if (km === null || km === undefined || km === "" || isNaN(Number(km))) return "";
        return "Km " + Number(km).toFixed(1).replace(".", ",").replace(",0", "");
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
    function gerarCsv(dadosHistorico, idConcessionaria, periodoMeses) {
        if (!dadosHistorico) {
            throw new Error("Aguarde o carregamento do histórico antes de exportar.");
        }

        var d = dadosHistorico;
        var c = d.concessionaria || {};
        var k = d.kpis || {};
        var serie = Array.isArray(d.serieMensal) ? d.serieMensal : [];
        var servidores = Array.isArray(d.servidores) ? d.servidores : [];
        var meses = d.periodoMeses || periodoMeses || 12;

        var linhas = [
            "HISTORICO SAZONAL SORVESYS",
            "Praca;Rodovia;Km;Cidade;UF;Periodo_Meses;Total_Alertas;Moderados;Criticos;SLA(%);Saturacao_Total_Horas;Media_Mensal;Limiar_Mensal",
            [
                limparCelulaCsv(c.nome_praca),
                limparCelulaCsv(c.rodovia),
                c.km !== null && c.km !== undefined ? String(c.km).replace(".", ",") : "",
                limparCelulaCsv(c.cidade),
                limparCelulaCsv(c.uf),
                meses,
                k.totalAlertas || 0,
                k.moderados || 0,
                k.criticos || 0,
                String(k.slaPct || 0).replace(".", ","),
                k.saturacaoHoras || 0,
                k.mediaMensal || 0,
                k.limiarMensal || 0
            ].join(";"),
            "",
            "DISTRIBUICAO MENSAL DE ALERTAS",
            "Mes;Ano;Total_Alertas;Moderados;Criticos;Horas_Saturacao;Variacao_Media(%);Gargalo;Status"
        ];

        serie.forEach(function (m) {
            linhas.push([
                limparCelulaCsv(m.nome_completo),
                m.ano || "",
                m.total || 0,
                m.moderados || 0,
                m.criticos || 0,
                m.horas_saturacao || 0,
                String(m.variacao_media_pct || 0).replace(".", ","),
                m.gargalo ? limparCelulaCsv(m.gargalo.codigo) : "-",
                limparCelulaCsv(m.status_label)
            ].join(";"));
        });

        linhas.push("");
        linhas.push("COMPORTAMENTO HISTORICO DOS SERVIDORES");
        linhas.push("Servidor;Tipo;IP;Gargalo;Horas_Saturacao;Meses_Criticos_Qtd;Meses_Criticos_Lista;Alertas_Totais;Moderados;Criticos;Status_Historico");

        servidores.forEach(function (s) {
            linhas.push([
                limparCelulaCsv(s.codigo),
                limparCelulaCsv(s.tipo_label),
                limparCelulaCsv(s.ip),
                s.is_gargalo ? "Sim" : "Nao",
                s.horas_saturacao || 0,
                s.meses_criticos_qtd || 0,
                limparCelulaCsv((s.meses_criticos_lista || []).join(", ") || "-"),
                s.alertas_totais || 0,
                s.moderados || 0,
                s.criticos || 0,
                limparCelulaCsv(s.status_label)
            ].join(";"));
        });

        var sufixoPraca = idConcessionaria || c.id || "geral";
        var nomeArquivo = "sorvesys-historico-sazonal-praca-" + sufixoPraca + "-" + gerarCarimboArquivo() + ".csv";

        return {
            nomeArquivo: nomeArquivo,
            csvConteudo: linhas.join("\n")
        };
    }

    function baixarCsv(dadosHistorico, idConcessionaria, periodoMeses) {
        var resultado = gerarCsv(dadosHistorico, idConcessionaria, periodoMeses);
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
        doc.setFontSize(7.2);
        doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
        doc.text(titulo, x + 9, y + 14);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(14);
        doc.setTextColor(corValor[0], corValor[1], corValor[2]);
        var linhasValor = doc.splitTextToSize(String(valor || "--"), w - 16);
        doc.text(linhasValor[0], x + 9, y + 31);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.2);
        doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
        var linhasDetalhe = doc.splitTextToSize(String(detalhe || ""), w - 16);
        doc.text(linhasDetalhe.slice(0, 2), x + 9, y + 43);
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
    function gerarPdf(dadosHistorico, idConcessionaria, periodoMeses, sessao) {
        if (!dadosHistorico) {
            throw new Error("Aguarde o carregamento do histórico antes de exportar.");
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

        var d = dadosHistorico;
        var c = d.concessionaria || {};
        var k = d.kpis || {};
        var serie = Array.isArray(d.serieMensal) ? d.serieMensal : [];
        var servidores = Array.isArray(d.servidores) ? d.servidores : [];
        var meses = d.periodoMeses || periodoMeses || 12;

        var nomePraca = c.nome_praca || "Praça de Pedágio";
        var kmTxt = formatarKmPtBr(c.km);
        var localPraca = [nomePraca, c.rodovia, kmTxt, c.cidade ? (c.cidade + (c.uf ? "/" + c.uf : "")) : ""].filter(Boolean).join(" · ");
        var nomeEmpresa = (sessao && sessao.empresa) ? sessao.empresa : "SorveSys";
        var nomeGestor = (sessao && sessao.nome) ? sessao.nome : "Gestor";
        var dataGeracao = formatarDataHoraAtual();
        var yCursor = 42;

        // 1. BANNER DE CABEÇALHO
        doc.setFillColor(CORES.laranjaClaro[0], CORES.laranjaClaro[1], CORES.laranjaClaro[2]);
        doc.roundedRect(margemEsq, yCursor, larguraConteudo, 72, 6, 6, "F");

        doc.setDrawColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
        doc.setLineWidth(3);
        doc.line(margemEsq, yCursor, margemEsq, yCursor + 72);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(15);
        doc.setTextColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
        doc.text("SorveSys · Histórico Sazonal (" + meses + " Meses)", margemEsq + 14, yCursor + 22);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(10);
        doc.setTextColor(CORES.textoEscuro[0], CORES.textoEscuro[1], CORES.textoEscuro[2]);
        doc.text(localPraca, margemEsq + 14, yCursor + 39);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.2);
        doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
        doc.text(
            "Empresa: " + nomeEmpresa + "  ·  Gestor: " + nomeGestor + "  ·  Emitido em: " + dataGeracao,
            margemEsq + 14,
            yCursor + 56
        );

        yCursor += 90;

        // 2. INDICADORES SAZONAIS (4 CARDS KPI)
        desenharTituloSecao(doc, "1. Indicadores Sazonais Consolidados", margemEsq, yCursor);
        yCursor += 14;

        var gapCard = 10;
        var larguraCard = (larguraConteudo - gapCard * 3) / 4;
        var alturaCard = 60;

        var mc = k.mesMaisCritico;
        var mesCritValor = mc && mc.total > 0 ? String(mc.nome_completo || "").toUpperCase() : "NENHUM";
        var mesCritDetalhe = mc && mc.total > 0
            ? formatarInteiro(mc.total) + " alertas (" + formatarInteiro(mc.criticos) + "C / " + formatarInteiro(mc.moderados) + "M)"
            : "Sem desvios no período";

        var srv = k.servidorCritico;
        var srvValor = srv ? srv.codigo : "Sem dados";
        var srvDetalhe = srv
            ? (srv.status_label || "-") + " · " + formatarInteiro(srv.horas_saturacao) + "h saturação"
            : "Nenhum servidor cadastrado";

        desenharCardKpi(
            doc,
            margemEsq,
            yCursor,
            larguraCard,
            alturaCard,
            "TOTAL DE ALERTAS",
            formatarInteiro(k.totalAlertas),
            formatarInteiro(k.criticos) + " críticos · " + formatarInteiro(k.moderados) + " mod. · " + formatarPctPtBr(k.slaPct, 2) + " SLA",
            CORES.textoEscuro,
            CORES.fundoCard
        );

        desenharCardKpi(
            doc,
            margemEsq + (larguraCard + gapCard),
            yCursor,
            larguraCard,
            alturaCard,
            meses === 12 ? "SATURAÇÃO ANUAL" : "SATURAÇÃO (" + meses + "M)",
            formatarInteiro(k.saturacaoHoras) + " h",
            "Média: " + formatarInteiro(k.mediaMensal) + "/mês · Limiar: " + formatarInteiro(k.limiarMensal),
            CORES.laranjaPrimario,
            CORES.laranjaClaro
        );

        desenharCardKpi(
            doc,
            margemEsq + (larguraCard + gapCard) * 2,
            yCursor,
            larguraCard,
            alturaCard,
            "MÊS MAIS CRÍTICO",
            mesCritValor,
            mesCritDetalhe,
            mc && mc.criticos > 0 ? CORES.critico : CORES.moderado,
            mc && mc.criticos > 0 ? CORES.criticoFundo : CORES.moderadoFundo
        );

        desenharCardKpi(
            doc,
            margemEsq + (larguraCard + gapCard) * 3,
            yCursor,
            larguraCard,
            alturaCard,
            "SERVIDOR CRÍTICO",
            srvValor,
            srvDetalhe,
            srv && srv.status === "critico" ? CORES.critico : CORES.sucesso,
            srv && srv.status === "critico" ? CORES.criticoFundo : CORES.sucessoFundo
        );

        yCursor += alturaCard + 20;

        // 3. DISTRIBUIÇÃO MENSAL DE ALERTAS (GRÁFICO + TABELA)
        desenharTituloSecao(doc, "2. Distribuição Mensal de Alertas", margemEsq, yCursor);
        yCursor += 12;

        var imgGrafico = capturarCanvasImagem("grafico_distribuicao_mensal");
        if (imgGrafico) {
            var alturaImg = 126;
            doc.setFillColor(255, 255, 255);
            doc.setDrawColor(CORES.borda[0], CORES.borda[1], CORES.borda[2]);
            doc.setLineWidth(0.8);
            doc.roundedRect(margemEsq, yCursor, larguraConteudo, alturaImg + 12, 4, 4, "FD");
            doc.addImage(imgGrafico, "PNG", margemEsq + 8, yCursor + 6, larguraConteudo - 16, alturaImg);
            yCursor += alturaImg + 22;
        }

        if (typeof doc.autoTable === "function") {
            var linhasMeses = serie.length > 0
                ? serie.map(function (m) {
                    var deltaM = Number(m.variacao_media_pct) || 0;
                    var varTxt = (deltaM > 0 ? "+" : "") + deltaM.toFixed(1).replace(".", ",") + "%";
                    return [
                        (m.nome_completo || "-") + "/" + (m.ano || ""),
                        formatarInteiro(m.total),
                        formatarInteiro(m.moderados),
                        formatarInteiro(m.criticos),
                        formatarInteiro(m.horas_saturacao) + "h",
                        varTxt,
                        m.gargalo ? m.gargalo.codigo : "-",
                        m.status_label || "-"
                    ];
                })
                : [["-", "0", "0", "0", "0h", "0,0%", "-", "Sem dados"]];

            doc.autoTable({
                startY: yCursor,
                margin: { left: margemEsq, right: margemDir, top: 44, bottom: 40 },
                head: [["Mês/Ano", "Total", "Mod.", "Crít.", "Saturação", "Var. Média", "Gargalo", "Status"]],
                body: linhasMeses,
                theme: "striped",
                headStyles: {
                    fillColor: CORES.textoEscuro,
                    textColor: [255, 255, 255],
                    fontSize: 7.8,
                    fontStyle: "bold"
                },
                bodyStyles: {
                    fontSize: 7.8,
                    textColor: CORES.textoEscuro,
                    valign: "middle"
                },
                alternateRowStyles: {
                    fillColor: CORES.fundoCard
                },
                columnStyles: {
                    0: { cellWidth: "auto" },
                    1: { cellWidth: 44, halign: "center", fontStyle: "bold" },
                    2: { cellWidth: 42, halign: "center" },
                    3: { cellWidth: 42, halign: "center" },
                    4: { cellWidth: 56, halign: "right" },
                    5: { cellWidth: 58, halign: "right" },
                    6: { cellWidth: 74, halign: "center" },
                    7: { cellWidth: 68, halign: "center", fontStyle: "bold" }
                },
                didParseCell: function (hookData) {
                    if (hookData.section === "body" && hookData.column.index === 7) {
                        var val = String(hookData.cell.raw || "").toLowerCase();
                        if (val.indexOf("crít") !== -1 || val.indexOf("crit") !== -1) {
                            hookData.cell.styles.textColor = CORES.critico;
                        } else if (val.indexOf("mod") !== -1 || val.indexOf("alert") !== -1) {
                            hookData.cell.styles.textColor = CORES.moderado;
                        } else if (val.indexOf("norm") !== -1) {
                            hookData.cell.styles.textColor = CORES.sucesso;
                        }
                    }
                }
            });

            yCursor = doc.lastAutoTable.finalY + 20;
        }

        // 4. COMPORTAMENTO HISTÓRICO DOS SERVIDORES
        if (yCursor > alturaPagina - 130) {
            doc.addPage();
            yCursor = 50;
        }

        desenharTituloSecao(
            doc,
            "3. Comportamento Histórico dos Servidores (" + servidores.length + ")",
            margemEsq,
            yCursor
        );
        yCursor += 12;

        if (typeof doc.autoTable === "function") {
            var linhasServidores = servidores.length > 0
                ? servidores.map(function (s) {
                    var infoSrv = (s.codigo || "-") + (s.is_gargalo ? " [GARGALO]" : "") +
                        "\n" + [s.tipo_label, s.ip].filter(Boolean).join(" · ");
                    var mesesLista = (s.meses_criticos_lista || []).length > 0
                        ? s.meses_criticos_qtd + " (" + s.meses_criticos_lista.join(", ") + ")"
                        : "0";
                    var alertasTxt = formatarInteiro(s.alertas_totais) +
                        " (" + formatarInteiro(s.criticos) + "C / " + formatarInteiro(s.moderados) + "M)";

                    return [
                        infoSrv,
                        formatarInteiro(s.horas_saturacao) + "h",
                        mesesLista,
                        alertasTxt,
                        s.status_label || "-"
                    ];
                })
                : [["Nenhum servidor cadastrado para esta praça.", "-", "-", "-", "-"]];

            doc.autoTable({
                startY: yCursor,
                margin: { left: margemEsq, right: margemDir, top: 44, bottom: 40 },
                head: [["Servidor / Tipo / IP", "Tempo Acima Limite", "Meses Críticos (>20%)", "Alertas Totais", "Status Histórico"]],
                body: linhasServidores,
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
                    0: { cellWidth: "auto" },
                    1: { cellWidth: 82, halign: "right" },
                    2: { cellWidth: 112 },
                    3: { cellWidth: 88, halign: "center" },
                    4: { cellWidth: 78, halign: "center", fontStyle: "bold" }
                },
                didParseCell: function (hookData) {
                    if (hookData.section === "body" && hookData.column.index === 4) {
                        var val = String(hookData.cell.raw || "").toLowerCase();
                        if (val.indexOf("crít") !== -1 || val.indexOf("crit") !== -1) {
                            hookData.cell.styles.textColor = CORES.critico;
                        } else if (val.indexOf("mod") !== -1 || val.indexOf("aten") !== -1) {
                            hookData.cell.styles.textColor = CORES.moderado;
                        } else if (val.indexOf("est") !== -1 || val.indexOf("norm") !== -1) {
                            hookData.cell.styles.textColor = CORES.sucesso;
                        }
                    }
                }
            });
        }

        // 5. CABEÇALHOS INTERNOS E RODAPÉS COM PAGINAÇÃO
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
                doc.text("SorveSys · Histórico Sazonal — " + nomePraca + " (" + meses + "M)", margemEsq, 24);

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
            doc.text("SorveSys Telemetria Rodoviária · Relatório de Histórico Sazonal Gerado Automaticamente", margemEsq, yRodape);

            var textoPagina = "Página " + i + " de " + totalPaginas;
            doc.setFont("helvetica", "bold");
            doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
            doc.text(textoPagina, margemEsq + larguraConteudo - doc.getTextWidth(textoPagina), yRodape);
        }

        var sufixoPraca = idConcessionaria || c.id || "geral";
        var nomeArquivo = "sorvesys-historico-sazonal-praca-" + sufixoPraca + "-" + gerarCarimboArquivo() + ".pdf";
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

    function baixarPdf(dadosHistorico, idConcessionaria, periodoMeses, sessao) {
        var resultado = gerarPdf(dadosHistorico, idConcessionaria, periodoMeses, sessao);
        resultado.doc.save(resultado.nomeArquivo);
        return extrairPdfBase64(resultado);
    }

    window.HistoricoSazonalRelatorio = {
        gerarCsv: gerarCsv,
        baixarCsv: baixarCsv,
        gerarPdf: gerarPdf,
        extrairPdfBase64: extrairPdfBase64,
        baixarPdf: baixarPdf
    };

})(window);
