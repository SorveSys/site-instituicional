/**
 * diagnosticoRelatorio.js
 * Módulo para exportação de Relatório Técnico em PDF da tela diagnostico.html (SorveSys)
 * Utiliza jsPDF e jspdf-autotable com identidade visual oficial (Laranja, Branco, Slate).
 */

(function (window) {
    "use strict";

    // Cores da identidade visual SorveSys
    var CORES = {
        laranjaPrimario: [234, 88, 12],    // #EA580C
        laranjaGradiente: [249, 115, 22],  // #F97316
        laranjaClaro: [255, 247, 237],     // #FFF7ED
        laranjaBorda: [254, 215, 170],     // #FED7AA
        textoEscuro: [15, 23, 42],         // #0F172A
        textoSecundario: [71, 85, 105],    // #475569
        textoSuave: [148, 163, 184],       // #94A3B8
        fundoCard: [248, 250, 252],        // #F8FAFC
        borda: [226, 232, 240],            // #E2E8F0
        critico: [220, 38, 38],            // #DC2626
        criticoFundo: [254, 242, 242],     // #FEF2F2
        moderado: [217, 119, 6],           // #D97706
        moderadoFundo: [255, 251, 235],    // #FFFBEB
        sucesso: [22, 163, 74],            // #16A34A
        sucessoFundo: [240, 253, 244]      // #F0FDF4
    };

    function formatarDataAtual() {
        var agora = new Date();
        var dia = String(agora.getDate()).padStart(2, "0");
        var mes = String(agora.getMonth() + 1).padStart(2, "0");
        var ano = agora.getFullYear();
        var hora = String(agora.getHours()).padStart(2, "0");
        var min = String(agora.getMinutes()).padStart(2, "0");
        var seg = String(agora.getSeconds()).padStart(2, "0");
        return dia + "/" + mes + "/" + ano + " às " + hora + ":" + min + ":" + seg;
    }

    function formatarDataArquivo() {
        var agora = new Date();
        var dia = String(agora.getDate()).padStart(2, "0");
        var mes = String(agora.getMonth() + 1).padStart(2, "0");
        var ano = agora.getFullYear();
        return ano + "-" + mes + "-" + dia;
    }

    function verificarBibliotecaDisponivel() {
        return Boolean(window.jspdf && window.jspdf.jsPDF);
    }

    function exportarRelatorioPDF() {
        var dados = window.dadosDiagnosticoAtual;
        if (!dados || !dados.servidor) {
            alert("Aguarde o carregamento completo dos dados do servidor para exportar o relatório.");
            return;
        }

        if (!verificarBibliotecaDisponivel()) {
            alert("A biblioteca de geração de PDF está carregando. Por favor, aguarde alguns instantes.");
            return;
        }

        var btn = document.getElementById("btn_exportar_relatorio");
        var textoOriginal = "";
        if (btn) {
            textoOriginal = btn.innerHTML;
            btn.disabled = true;
            btn.innerHTML = `
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="animation: spin 1s linear infinite;">
                    <line x1="12" y1="2" x2="12" y2="6"></line>
                    <line x1="12" y1="18" x2="12" y2="22"></line>
                    <line x1="4.93" y1="4.93" x2="7.76" y2="7.76"></line>
                    <line x1="16.24" y1="16.24" x2="19.07" y2="19.07"></line>
                    <line x1="2" y1="12" x2="6" y2="12"></line>
                    <line x1="18" y1="12" x2="22" y2="12"></line>
                    <line x1="4.93" y1="19.07" x2="7.76" y2="16.24"></line>
                    <line x1="16.24" y1="7.76" x2="19.07" y2="4.93"></line>
                </svg>
                <span>Gerando PDF...</span>
            `;
        }

        // Executa geração assíncrona para permitir renderização do spinner
        setTimeout(function () {
            try {
                var resultado = construirDocumentoPDF(dados);
                resultado.doc.save(resultado.nomeArquivo);
            } catch (erro) {
                console.error("Erro ao gerar PDF de diagnóstico:", erro);
                if (typeof alert === "function") {
                    alert("Ocorreu um erro ao gerar o relatório em PDF: " + erro.message);
                }
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = textoOriginal;
                }
            }
        }, 100);
    }

    function gerarRelatorioPDFBase64(dados) {
        var dadosAlvo = dados || window.dadosDiagnosticoAtual;
        if (!dadosAlvo || !dadosAlvo.servidor) {
            throw new Error("Os dados reais do servidor ainda não foram carregados.");
        }
        if (!verificarBibliotecaDisponivel()) {
            throw new Error("A biblioteca de geração de PDF não está disponível no momento.");
        }

        var resultado = construirDocumentoPDF(dadosAlvo);
        var dataUri = resultado.doc.output("datauristring");
        var partes = String(dataUri || "").split(",");
        if (partes.length < 2 || !partes[1]) {
            throw new Error("Falha ao serializar o relatório PDF para envio.");
        }

        return {
            nomeArquivo: resultado.nomeArquivo,
            pdfBase64: partes[1]
        };
    }

    function construirDocumentoPDF(dados) {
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
        var margemEsq = 40;
        var margemDir = 40;
        var larguraConteudo = larguraPagina - margemEsq - margemDir; // 515.28 pt

        var servidor = dados.servidor || {};
        var diag = dados.diagnostico || {};
        var possuiCorrelacao = Boolean(dados.possui_correlacao && Array.isArray(dados.correlacoes) && dados.correlacoes.length > 0);
        var dadosPy = dados.dadosPython || {};
        var resumoAlertas = dadosPy.resumo_alertas || {};
        var resultadosHistoricos = dadosPy.resultados_historicos || [];

        var codigoSrv = servidor.nome || "Não informado";
        var tipoSrv = servidor.funcao || "Não informado";
        var ipSrv = servidor.ip || "Não informado";
        var localSrv = servidor.localizacao || "Não informado";
        var concessionariaSrv = servidor.concessionaria || "Não informado";
        var pracaSrv = servidor.nome_praca || "Não informado";
        var rodoviaSrv = servidor.rodovia || "Não informado";
        if (servidor.rodovia && servidor.km != null) {
            rodoviaSrv += " Km " + Number(servidor.km).toFixed(1);
        }

        var totalAlertasJanela = resumoAlertas.total_registros_alerta || 0;
        var totalCriticosJanela = resumoAlertas.qtd_criticos || 0;
        var totalModeradosJanela = resumoAlertas.qtd_moderados || 0;

        // Se resumoAlertas não tiver contabilizado por métrica, calcula a partir dos incidentes formatados
        if (totalAlertasJanela === 0 && possuiCorrelacao) {
            dados.correlacoes.forEach(function (c) {
                if (Array.isArray(c.evidencias)) {
                    totalAlertasJanela += c.evidencias.length;
                    c.evidencias.forEach(function (ev) {
                        if (ev.indexOf("Crítico") !== -1) totalCriticosJanela++;
                        else totalModeradosJanela++;
                    });
                }
            });
        }

        var dataGeracao = formatarDataAtual();
        var yCursor = 50;

        // ==========================================
        // 1. BANNER / CABEÇALHO DA PRIMEIRA PÁGINA
        // ==========================================
        doc.setFillColor(CORES.laranjaClaro[0], CORES.laranjaClaro[1], CORES.laranjaClaro[2]);
        doc.roundedRect(margemEsq, yCursor, larguraConteudo, 68, 6, 6, "F");

        doc.setDrawColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
        doc.setLineWidth(3);
        doc.line(margemEsq, yCursor, margemEsq, yCursor + 68);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(16);
        doc.setTextColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
        doc.text("SorveSys · Telemetria Rodoviária", margemEsq + 14, yCursor + 24);

        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.setTextColor(CORES.textoEscuro[0], CORES.textoEscuro[1], CORES.textoEscuro[2]);
        doc.text("Relatório Técnico de Diagnóstico e Correlação Estatística", margemEsq + 14, yCursor + 42);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(9);
        doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
        doc.text("Emitido em: " + dataGeracao + " · Ambiente de Monitoramento de Borda", margemEsq + 14, yCursor + 56);

        yCursor += 85;

        // ==========================================
        // 2. SEÇÃO DE IDENTIFICAÇÃO DO SERVIDOR
        // ==========================================
        desenharTituloSecao(doc, "1. Identificação do Ativo e Localização Operacional", margemEsq, yCursor);
        yCursor += 16;

        var tabelaIdentificacao = [
            [
                { content: "Código do Servidor:", styles: { fontStyle: "bold", textColor: CORES.textoEscuro } },
                { content: codigoSrv, styles: { fontStyle: "bold", textColor: CORES.laranjaPrimario } },
                { content: "Tipo / Função:", styles: { fontStyle: "bold", textColor: CORES.textoEscuro } },
                { content: tipoSrv }
            ],
            [
                { content: "Endereço IP:", styles: { fontStyle: "bold", textColor: CORES.textoEscuro } },
                { content: ipSrv },
                { content: "Concessionária:", styles: { fontStyle: "bold", textColor: CORES.textoEscuro } },
                { content: concessionariaSrv }
            ],
            [
                { content: "Praça de Pedágio:", styles: { fontStyle: "bold", textColor: CORES.textoEscuro } },
                { content: pracaSrv },
                { content: "Rodovia / Marco:", styles: { fontStyle: "bold", textColor: CORES.textoEscuro } },
                { content: rodoviaSrv }
            ]
        ];

        doc.autoTable({
            startY: yCursor,
            margin: { left: margemEsq, right: margemDir },
            body: tabelaIdentificacao,
            theme: "plain",
            styles: {
                fontSize: 9,
                cellPadding: 4,
                textColor: CORES.textoSecundario,
                font: "helvetica"
            },
            columnStyles: {
                0: { cellWidth: 105 },
                1: { cellWidth: 145 },
                2: { cellWidth: 100 },
                3: { cellWidth: 165.28 }
            }
        });

        yCursor = doc.lastAutoTable.finalY + 18;

        // ==========================================
        // 3. RESUMO EXECUTIVO (JANELA OPERACIONAL 30 MIN)
        // ==========================================
        desenharTituloSecao(doc, "2. Resumo Executivo da Janela Operacional (Últimos 30 minutos)", margemEsq, yCursor);
        yCursor += 16;

        var kpiWidth = (larguraConteudo - 24) / 3;
        var kpiHeight = 52;

        // Card 1: Alertas Críticos
        desenharCardKpi(
            doc,
            margemEsq,
            yCursor,
            kpiWidth,
            kpiHeight,
            String(totalCriticosJanela),
            "Alertas Críticos (30 min)",
            totalCriticosJanela > 0 ? CORES.critico : CORES.sucesso,
            totalCriticosJanela > 0 ? CORES.criticoFundo : CORES.sucessoFundo
        );

        // Card 2: Alertas Moderados
        desenharCardKpi(
            doc,
            margemEsq + kpiWidth + 12,
            yCursor,
            kpiWidth,
            kpiHeight,
            String(totalModeradosJanela),
            "Alertas Moderados (30 min)",
            totalModeradosJanela > 0 ? CORES.moderado : CORES.sucesso,
            totalModeradosJanela > 0 ? CORES.moderadoFundo : CORES.sucessoFundo
        );

        // Card 3: Pares Correlacionados Ativos
        desenharCardKpi(
            doc,
            margemEsq + (kpiWidth + 12) * 2,
            yCursor,
            kpiWidth,
            kpiHeight,
            String(dados.total_correlacoes || 0),
            "Pares com Correlação Ativa",
            possuiCorrelacao ? CORES.laranjaPrimario : CORES.textoSuave,
            CORES.fundoCard
        );

        yCursor += kpiHeight + 14;

        // Nota Metodológica de Regra de Negócio
        doc.setFillColor(CORES.fundoCard[0], CORES.fundoCard[1], CORES.fundoCard[2]);
        doc.setDrawColor(CORES.borda[0], CORES.borda[1], CORES.borda[2]);
        doc.setLineWidth(1);
        doc.roundedRect(margemEsq, yCursor, larguraConteudo, 34, 4, 4, "FD");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        doc.setTextColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
        doc.text("REGRA TEMPORAL DE ELEGIBILIDADE:", margemEsq + 10, yCursor + 14);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.2);
        doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
        var textoRegra = "Os alertas apresentados nesta página correspondem estritamente aos registros ocorridos nos últimos 30 minutos. A validação e o cálculo do coeficiente de correlação (Pearson) utilizam todo o histórico disponível no modelo Python.";
        var linhasRegra = doc.splitTextToSize(textoRegra, larguraConteudo - 20);
        doc.text(linhasRegra, margemEsq + 10, yCursor + 25);

        yCursor += 46;

        // ==========================================
        // 4. INCIDENTES IDENTIFICADOS E EVIDÊNCIAS
        // ==========================================
        desenharTituloSecao(doc, "3. Incidentes Identificados e Evidências Reais dos Alertas", margemEsq, yCursor);
        yCursor += 16;

        if (!possuiCorrelacao) {
            // Estado Vazio com mensagem clara
            doc.setFillColor(CORES.sucessoFundo[0], CORES.sucessoFundo[1], CORES.sucessoFundo[2]);
            doc.setDrawColor(CORES.sucesso[0], CORES.sucesso[1], CORES.sucesso[2]);
            doc.setLineWidth(1);
            doc.roundedRect(margemEsq, yCursor, larguraConteudo, 50, 4, 4, "FD");

            doc.setFont("helvetica", "bold");
            doc.setFontSize(10);
            doc.setTextColor(CORES.sucesso[0], CORES.sucesso[1], CORES.sucesso[2]);
            doc.text("Nenhum incidente correlacionado detectado nos últimos 30 minutos", margemEsq + 12, yCursor + 18);

            doc.setFont("helvetica", "normal");
            doc.setFontSize(8.5);
            doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
            var msgSemIncidente = "Para que um diagnóstico seja exibido, as duas métricas que formam o par precisam registrar alertas Moderados ou Críticos nos últimos 30 minutos e possuir histórico estatístico de correlação validado pelo Python. No momento, o servidor opera em normalidade ou sem alertas simultâneos.";
            var linhasSemIncidente = doc.splitTextToSize(msgSemIncidente, larguraConteudo - 24);
            doc.text(linhasSemIncidente, margemEsq + 12, yCursor + 32);

            yCursor += 64;
        } else {
            // Itera sobre as correlações ativas / diagnósticos encontrados
            dados.correlacoes.forEach(function (corr, index) {
                // Checa se há espaço na página atual antes de renderizar o incidente
                if (yCursor > alturaPagina - 170) {
                    doc.addPage();
                    yCursor = 50;
                }

                // Cabeçalho do Card do Incidente
                doc.setFillColor(CORES.fundoCard[0], CORES.fundoCard[1], CORES.fundoCard[2]);
                doc.setDrawColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
                doc.setLineWidth(1.5);
                doc.roundedRect(margemEsq, yCursor, larguraConteudo, 26, 4, 4, "FD");

                doc.setFont("helvetica", "bold");
                doc.setFontSize(9.5);
                doc.setTextColor(CORES.textoEscuro[0], CORES.textoEscuro[1], CORES.textoEscuro[2]);
                doc.text("Incidente #" + (index + 1) + ": " + (corr.titulo || "Diagnóstico Identificado"), margemEsq + 10, yCursor + 17);

                var badgeConfianca = (corr.confianca != null ? corr.confianca + "% de Confiança" : "Confiança Estatística Alta");
                doc.setFont("helvetica", "bold");
                doc.setFontSize(8.5);
                doc.setTextColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
                doc.text(badgeConfianca, margemEsq + larguraConteudo - doc.getTextWidth(badgeConfianca) - 10, yCursor + 17);

                yCursor += 32;

                // Tabela de Evidências Reais dos Alertas
                var linhasEvidencias = [];
                if (Array.isArray(corr.evidencias) && corr.evidencias.length > 0) {
                    corr.evidencias.forEach(function (evid) {
                        linhasEvidencias.push([evid]);
                    });
                } else {
                    linhasEvidencias.push(["Nenhum alerta recente registrado isoladamente para as métricas deste par."]);
                }

                doc.autoTable({
                    startY: yCursor,
                    margin: { left: margemEsq, right: margemDir },
                    head: [["Evidências Reais dos Alertas Recentes (Janela de 30 minutos)"]],
                    body: linhasEvidencias,
                    theme: "grid",
                    headStyles: {
                        fillColor: [241, 245, 249],
                        textColor: CORES.textoEscuro,
                        fontStyle: "bold",
                        fontSize: 8.5
                    },
                    styles: {
                        fontSize: 8.5,
                        textColor: CORES.textoSecundario,
                        cellPadding: 4.5,
                        font: "helvetica"
                    }
                });

                yCursor = doc.lastAutoTable.finalY + 8;

                // Causa Provável & Descrição Técnica
                doc.setFont("helvetica", "bold");
                doc.setFontSize(8.5);
                doc.setTextColor(CORES.textoEscuro[0], CORES.textoEscuro[1], CORES.textoEscuro[2]);
                doc.text("Hipótese Diagnóstica:", margemEsq, yCursor);

                doc.setFont("helvetica", "normal");
                doc.setFontSize(8.2);
                doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
                var linhasDesc = doc.splitTextToSize(corr.descricao || "", larguraConteudo - 110);
                doc.text(linhasDesc, margemEsq + 110, yCursor);
                yCursor += Math.max(linhasDesc.length * 10.5, 14) + 6;

                // Ações Técnicas Recomendadas
                if (Array.isArray(corr.acoes) && corr.acoes.length > 0) {
                    doc.setFont("helvetica", "bold");
                    doc.setFontSize(8.5);
                    doc.setTextColor(CORES.textoEscuro[0], CORES.textoEscuro[1], CORES.textoEscuro[2]);
                    doc.text("Ações Recomendadas:", margemEsq, yCursor);
                    yCursor += 12;

                    corr.acoes.forEach(function (acao, iAcao) {
                        doc.setFont("helvetica", "normal");
                        doc.setFontSize(8);
                        doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
                        var itemAcao = (iAcao + 1) + ". " + acao;
                        var linhasAcao = doc.splitTextToSize(itemAcao, larguraConteudo - 16);
                        doc.text(linhasAcao, margemEsq + 10, yCursor);
                        yCursor += linhasAcao.length * 10 + 2;
                    });
                }

                yCursor += 10;
            });
        }

        // ==========================================
        // 5. ANÁLISE ESTATÍSTICA HISTÓRICA (PEARSON)
        // ==========================================
        // Força nova página para a tabela estatística completa se o espaço restante for curto
        if (yCursor > alturaPagina - 220) {
            doc.addPage();
            yCursor = 50;
        }

        desenharTituloSecao(doc, "4. Análise Estatística Histórica de Correlação (Pearson)", margemEsq, yCursor);
        yCursor += 16;

        var linhasTabelaEstatistica = [];

        if (Array.isArray(resultadosHistoricos) && resultadosHistoricos.length > 0) {
            resultadosHistoricos.forEach(function (item) {
                var parFormatado = item.titulo || (item.metrica_x + " x " + item.metrica_y);
                var rFormatado = (item.correlacao !== null && !isNaN(Number(item.correlacao)))
                    ? Number(item.correlacao).toFixed(2)
                    : "N/A";

                var intensidade = (item.direcao && item.intensidade)
                    ? item.direcao + " (" + item.intensidade + ")"
                    : "Sem correlação linear";

                var qtdPares = (item.qtd_pares != null) ? String(item.qtd_pares) + " pares" : "0 pares";

                var validade = item.diagnostico_valido
                    ? "Válida (n >= 30)"
                    : (item.motivo_indisponibilidade ? "Insuficiente (" + item.motivo_indisponibilidade.substring(0, 30) + "...)" : "Insuficiente");

                var interpretacaoCurta = item.interpretacao || item.motivo_indisponibilidade || "Sem dados suficientes.";

                linhasTabelaEstatistica.push([
                    parFormatado,
                    rFormatado,
                    intensidade,
                    qtdPares,
                    validade,
                    interpretacaoCurta
                ]);
            });
        } else {
            linhasTabelaEstatistica.push([
                "Nenhum par analisado",
                "N/A",
                "Indisponível",
                "0 pares",
                "Indisponível",
                "Nenhum resultado estatístico histórico foi retornado para este servidor no momento."
            ]);
        }

        doc.autoTable({
            startY: yCursor,
            margin: { left: margemEsq, right: margemDir },
            head: [["Par de Métricas", "Coef. (r)", "Direção e Intensidade", "Amostras", "Validade", "Interpretação Técnica"]],
            body: linhasTabelaEstatistica,
            theme: "grid",
            headStyles: {
                fillColor: CORES.laranjaPrimario,
                textColor: [255, 255, 255],
                fontStyle: "bold",
                fontSize: 8,
                halign: "center"
            },
            styles: {
                fontSize: 7.5,
                textColor: CORES.textoSecundario,
                cellPadding: 4,
                font: "helvetica",
                valign: "middle"
            },
            columnStyles: {
                0: { cellWidth: 105, fontStyle: "bold", textColor: CORES.textoEscuro },
                1: { cellWidth: 42, halign: "center" },
                2: { cellWidth: 85 },
                3: { cellWidth: 50, halign: "center" },
                4: { cellWidth: 70, halign: "center" },
                5: { cellWidth: 163.28 }
            }
        });

        yCursor = doc.lastAutoTable.finalY + 12;

        // Nota Técnica dos Critérios de Pearson
        doc.setFont("helvetica", "italic");
        doc.setFontSize(7.5);
        doc.setTextColor(CORES.textoSuave[0], CORES.textoSuave[1], CORES.textoSuave[2]);
        var notaPearson = "Critérios matemáticos: Coeficiente de Pearson r em [-1, 1]. Tolerância temporal máxima de pareamento de 30 segundos. Mínimo estatístico obrigatório de 30 pares sincronizados no histórico para validação.";
        doc.text(notaPearson, margemEsq, yCursor);

        yCursor += 22;

        // ==========================================
        // 6. CONCLUSÃO TÉCNICA E RECOMENDAÇÕES
        // ==========================================
        if (yCursor > alturaPagina - 140) {
            doc.addPage();
            yCursor = 50;
        }

        desenharTituloSecao(doc, "5. Conclusão Técnica e Próximos Passos", margemEsq, yCursor);
        yCursor += 16;

        var textoConclusao = "";
        if (possuiCorrelacao) {
            textoConclusao = "Com base na telemetria coletada na janela de 30 minutos e na validação estatística histórica, o servidor " + codigoSrv + " requer atenção imediata da equipe de suporte técnico e NOC. Os incidentes identificados mostram forte associação temporal, indicando que os alertas não são ruídos aleatórios, mas manifestações de um mesmo fenômeno sistêmico. Recomenda-se executar as ações prioritárias indicadas na seção 3 e checar a integridade dos módulos operacionais da praça.";
        } else {
            textoConclusao = "A análise estatística indica que o servidor " + codigoSrv + " não apresenta correlações ativas com alertas recentes nos últimos 30 minutos. Recomenda-se manter a rotina de monitoramento preventivo, acompanhar a evolução dos gauges operacionais na dashboard principal e aguardar novos ciclos de telemetria.";
        }

        doc.setFillColor(CORES.fundoCard[0], CORES.fundoCard[1], CORES.fundoCard[2]);
        doc.setDrawColor(CORES.borda[0], CORES.borda[1], CORES.borda[2]);
        doc.setLineWidth(1);
        doc.roundedRect(margemEsq, yCursor, larguraConteudo, 50, 4, 4, "FD");

        doc.setFont("helvetica", "normal");
        doc.setFontSize(8.2);
        doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
        var linhasConc = doc.splitTextToSize(textoConclusao, larguraConteudo - 20);
        doc.text(linhasConc, margemEsq + 10, yCursor + 16);

        // ==========================================
        // 7. RODAPÉ E NUMERAÇÃO DE PÁGINAS EM TODAS AS PÁGINAS
        // ==========================================
        var totalPaginas = doc.internal.getNumberOfPages();
        for (var i = 1; i <= totalPaginas; i++) {
            doc.setPage(i);

            // Cabeçalho de página contínua (a partir da página 2)
            if (i > 1) {
                doc.setDrawColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
                doc.setLineWidth(1.5);
                doc.line(margemEsq, 30, margemEsq + larguraConteudo, 30);

                doc.setFont("helvetica", "bold");
                doc.setFontSize(8);
                doc.setTextColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
                doc.text("SorveSys · Relatório Técnico: " + codigoSrv + " (" + tipoSrv + ")", margemEsq, 24);

                doc.setFont("helvetica", "normal");
                doc.setFontSize(7.5);
                doc.setTextColor(CORES.textoSuave[0], CORES.textoSuave[1], CORES.textoSuave[2]);
                var txtDataCab = "Emissão: " + dataGeracao;
                doc.text(txtDataCab, margemEsq + larguraConteudo - doc.getTextWidth(txtDataCab), 24);
            }

            // Rodapé em todas as páginas
            var yRodape = alturaPagina - 25;
            doc.setDrawColor(CORES.borda[0], CORES.borda[1], CORES.borda[2]);
            doc.setLineWidth(0.8);
            doc.line(margemEsq, yRodape - 10, margemEsq + larguraConteudo, yRodape - 10);

            doc.setFont("helvetica", "normal");
            doc.setFontSize(7.5);
            doc.setTextColor(CORES.textoSuave[0], CORES.textoSuave[1], CORES.textoSuave[2]);
            doc.text("SorveSys Telemetria Rodoviária · Documento Confidencial Gerado Automaticamente", margemEsq, yRodape);

            var textoNumPagina = "Página " + i + " de " + totalPaginas;
            doc.setFont("helvetica", "bold");
            doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
            doc.text(textoNumPagina, margemEsq + larguraConteudo - doc.getTextWidth(textoNumPagina), yRodape);
        }

        // ==========================================
        // 8. RETORNA O DOCUMENTO PDF E O NOME DO ARQUIVO
        // ==========================================
        var nomeArquivo = "relatorio_diagnostico_" + codigoSrv.replace(/[^A-Za-z0-9_-]/g, "_") + "_" + formatarDataArquivo() + ".pdf";
        return {
            doc: doc,
            nomeArquivo: nomeArquivo
        };
    }

    function desenharTituloSecao(doc, titulo, x, y) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(10.5);
        doc.setTextColor(CORES.textoEscuro[0], CORES.textoEscuro[1], CORES.textoEscuro[2]);
        doc.text(titulo, x, y);

        doc.setDrawColor(CORES.laranjaPrimario[0], CORES.laranjaPrimario[1], CORES.laranjaPrimario[2]);
        doc.setLineWidth(1);
        doc.line(x, y + 3, x + doc.getTextWidth(titulo), y + 3);
    }

    function desenharCardKpi(doc, x, y, w, h, valor, rotulo, corValor, corFundo) {
        doc.setFillColor(corFundo[0], corFundo[1], corFundo[2]);
        doc.setDrawColor(CORES.borda[0], CORES.borda[1], CORES.borda[2]);
        doc.setLineWidth(1);
        doc.roundedRect(x, y, w, h, 4, 4, "FD");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(18);
        doc.setTextColor(corValor[0], corValor[1], corValor[2]);
        doc.text(valor, x + 12, y + 24);

        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(CORES.textoSecundario[0], CORES.textoSecundario[1], CORES.textoSecundario[2]);
        var linhasRotulo = doc.splitTextToSize(rotulo, w - 24);
        doc.text(linhasRotulo, x + 12, y + 38);
    }

    // Exporta globalmente
    window.exportarRelatorioPDF = exportarRelatorioPDF;
    window.gerarRelatorioPDFBase64 = gerarRelatorioPDFBase64;

})(window);
