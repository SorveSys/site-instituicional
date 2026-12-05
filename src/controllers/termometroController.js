var termometroModel = require("../models/termometroModel");

function resolverPeriodo(periodoParam) {
    switch (periodoParam) {
        case "6h":
            return { codigo: "6h", horas: 6, rotulo: "Últimas 6h", rotuloLongo: "Últimas 6 horas" };
        case "24h":
            return { codigo: "24h", horas: 24, rotulo: "Últimas 24h", rotuloLongo: "Últimas 24 horas" };
        case "7d":
            return { codigo: "7d", horas: 168, rotulo: "Últimos 7d", rotuloLongo: "Últimos 7 dias" };
        case "1h":
        default:
            return { codigo: "1h", horas: 1, rotulo: "Última 1h", rotuloLongo: "Última 1 hora" };
    }
}

function mapearServidor(srv) {
    var tipo = (srv.tipo_servidor || srv.tipo || "").toLowerCase();
    var id = srv.id_servidor || srv.id;
    var sigla = tipo ? tipo.slice(0, 2).toUpperCase() : "SR";
    return Object.assign({}, srv, {
        host: srv.host || srv.ip || `ID ${id}`,
        sigla: srv.sigla || sigla,
        funcao: srv.funcao || (tipo ? tipo.charAt(0).toUpperCase() + tipo.slice(1) : ""),
        praca: srv.praca || "",
        latencia: srv.latencia || null,
        link: srv.link || null
    });
}

function classificarTemperatura(temp) {
    var t = Number(temp);
    if (t >= 85.0) {
        return {
            status: "Crítico",
            classeCss: "critico",
            mensagem: "Throttling / Crítico",
            badgeClass: "badge-critico",
            rpm: null,
            rpmStatus: "Não coletado",
            delta: `+${(t - 85).toFixed(1)}°C acima do limite`
        };
    } else if (t >= 70.0) {
        return {
            status: "Atenção",
            classeCss: "atencao",
            mensagem: "Margem: " + Math.max(1, (85 - t)).toFixed(0) + "°C",
            badgeClass: "badge-atencao",
            rpm: null,
            rpmStatus: "Não coletado",
            delta: `${(t - 70).toFixed(1)}°C acima da faixa normal`
        };
    } else {
        var msg = t < 60 ? "Frio / Nominal" : (t < 66 ? "Ideal" : "Estável");
        return {
            status: "Normal",
            classeCss: "normal",
            mensagem: msg,
            badgeClass: "badge-normal",
            rpm: null,
            rpmStatus: "Não coletado",
            delta: `${(70 - t).toFixed(1)}°C até a faixa de atenção`
        };
    }
}

function formatarHora(dt) {
    return String(dt.getHours()).padStart(2, "0") + ":" + String(dt.getMinutes()).padStart(2, "0");
}

function localizarServidor(lista, idServidor) {
    return lista.find(function (s) {
        return String(s.id_servidor) === String(idServidor) ||
               String(s.id) === String(idServidor) ||
               s.host === idServidor;
    });
}

function normalizarDadosBanco(resultadosBanco, codigoPeriodo) {
    return resultadosBanco.map(function (row) {
        var servidor = mapearServidor(row);
        var temRegistrosNoPeriodo = Number(row.qtd_registros_periodo) > 0;
        return Object.assign({}, servidor, {
            temp_atual: row.temp_atual === null || row.temp_atual === undefined ? null : Number(row.temp_atual),
            cpu_atual: row.cpu_atual === null || row.cpu_atual === undefined ? null : Number(row.cpu_atual),
            temp_media_periodo: temRegistrosNoPeriodo && row.temp_media_periodo !== null ? Number(row.temp_media_periodo) : null,
            temp_maxima_periodo: temRegistrosNoPeriodo && row.temp_maxima_periodo !== null ? Number(row.temp_maxima_periodo) : null,
            cpu_media_periodo: temRegistrosNoPeriodo && row.cpu_media_periodo !== null ? Number(row.cpu_media_periodo) : null,
            qtd_registros_periodo: Number(row.qtd_registros_periodo) || 0,
            codigoPeriodo: codigoPeriodo
        });
    });
}

/* ============================================================
   1. KPIs + IET (FILTRADOS POR SERVIDOR E PERÍODO)
============================================================ */
function obterKpis(req, res) {
    var idServidor = req.query.servidor || "todos";
    var periodo = resolverPeriodo(req.query.periodo);

    termometroModel.buscarServidoresComUltimasMedidas(null, null, periodo.codigo)
        .then(function (resultados) {
            if (resultados && resultados.length > 0) {
                var dadosBanco = normalizarDadosBanco(resultados, periodo.codigo);
                return processarKpis(dadosBanco, idServidor, periodo, res);
            }
            return processarKpis([], idServidor, periodo, res);
        })
        .catch(function (erro) {
            console.error("Erro ao consultar KPIs no banco:", erro.message || erro);
            return res.status(503).json({ erro: "Não foi possível consultar os dados do banco." });
        });
}

function processarKpis(servidores, idServidor, periodo, res) {
    var now = new Date();
    var horaAtual = now.toTimeString().split(" ")[0];

    // ==========================================
    // MODO INDIVIDUAL: Servidor específico + Período
    // ==========================================
    if (idServidor && idServidor !== "todos") {
        var srv = localizarServidor(servidores, idServidor);
        if (srv) {
            var tempAtual = srv.temp_atual === null || srv.temp_atual === undefined ? null : Number(srv.temp_atual);
            var temDadosNoPeriodo = Number(srv.qtd_registros_periodo) > 0 && srv.temp_media_periodo !== null;
            var temDadosCpuNoPeriodo = Number(srv.qtd_registros_periodo) > 0 && srv.cpu_media_periodo !== null && srv.cpu_media_periodo !== undefined;

            var tempMedia = temDadosNoPeriodo ? Number(srv.temp_media_periodo) : 0;
            var tempMax = temDadosNoPeriodo ? Number(srv.temp_maxima_periodo) : 0;
            var cpuMedia = temDadosCpuNoPeriodo ? Number(srv.cpu_media_periodo) : 0;

            var infoPeriodo = temDadosNoPeriodo
                ? classificarTemperatura(tempMedia)
                : { status: "Sem Dados", classeCss: "normal", badgeClass: "badge-normal", rpm: null, rpmStatus: "Não coletado", delta: "-" };
            var infoAtual = tempAtual === null
                ? { status: "Sem Dados", classeCss: "normal", badgeClass: "badge-normal", rpm: null, rpmStatus: "Não coletado", delta: "-" }
                : classificarTemperatura(tempAtual);

            var picoHorario = srv.pico_horario_periodo || formatarHora(now);

            return res.status(200).json({
                modo: "individual",
                periodo: periodo.codigo,
                periodoRotulo: periodo.rotulo,
                periodoRotuloLongo: periodo.rotuloLongo,
                servidorId: srv.id_servidor || srv.id,
                servidorHost: srv.host,
                servidorFuncao: srv.funcao,
                servidorPraca: srv.praca,
                servidorIp: srv.ip,
                tempAtualServidor: tempAtual,
                statusTermico: infoPeriodo.status,
                classeCss: infoPeriodo.classeCss,
                badgeClass: infoPeriodo.badgeClass,
                rpm: infoAtual.rpm,
                rpmStatus: infoAtual.rpmStatus,

                // Card 1: Temperatura Média no Período (preservando Temp Atual no subtexto)
                card1Titulo: `TEMP. MÉDIA DO SERVIDOR`,
                card1Valor: temDadosNoPeriodo ? tempMedia.toFixed(1) : "--",
                card1Unit: temDadosNoPeriodo ? "°C" : "",
                card1Badge: infoPeriodo.status,
                card1BadgeClass: infoPeriodo.badgeClass,
                card1Progress: temDadosNoPeriodo ? Math.min(100, (tempMedia / 100) * 100) : 0,
                card1SubEsq: `Temp. atual: <strong>${tempAtual === null ? "--" : tempAtual.toFixed(1) + "°C"}</strong> (${periodo.rotulo})`,
                card1SubDir: "",

                // Card 2: Temperatura Máxima no Período
                card2Titulo: "TEMP. MÁXIMA NO PERÍODO",
                card2Valor: temDadosNoPeriodo ? tempMax.toFixed(1) : "--",
                card2Unit: temDadosNoPeriodo ? "°C" : "",
                card2Badge: !temDadosNoPeriodo ? "Sem Dados" : (tempMax >= 85 ? "Crítico" : (tempMax >= 70 ? "Atenção" : "Seguro")),
                card2BadgeClass: !temDadosNoPeriodo ? "estavel" : (tempMax >= 85 ? "critico" : (tempMax >= 70 ? "carga-alta" : "estavel")),
                card2Progress: temDadosNoPeriodo ? Math.min(100, (tempMax / 100) * 100) : 0,
                card2SubEsq: temDadosNoPeriodo ? `Pico às ${picoHorario}` : `Sem registros`,
                card2SubDir: "",

                // Card 3: Uso Médio da CPU no Período
                card3Titulo: `USO MÉDIO DA CPU`,
                card3Valor: temDadosCpuNoPeriodo ? cpuMedia.toFixed(1) : "--",
                card3Unit: temDadosCpuNoPeriodo ? "%" : "",
                card3Badge: !temDadosCpuNoPeriodo ? "Sem Dados" : (cpuMedia >= 80 ? "Carga Alta" : (cpuMedia >= 60 ? "Moderada" : "Normal")),
                card3BadgeClass: cpuMedia >= 80 ? "carga-alta" : "estavel",
                card3Progress: temDadosCpuNoPeriodo ? cpuMedia : 0,
                card3SubEsq: `CPU atual: <strong>${srv.cpu_atual === null || srv.cpu_atual === undefined ? "--" : Number(srv.cpu_atual).toFixed(1) + "%"}</strong>`,
                card3SubDir: "",

                // Card 4: Classificação Térmica no Período
                card4Titulo: "CLASSIFICAÇÃO TÉRMICA",
                card4Valor: infoPeriodo.status,
                card4Badge: periodo.rotulo,
                card4BadgeClass: infoPeriodo.badgeClass,
                card4Progress: infoPeriodo.status === "Crítico" ? 100 : (infoPeriodo.status === "Atenção" ? 75 : (temDadosNoPeriodo ? 45 : 0)),
                card4SubEsq: `${srv.host} • ${srv.praca}`,
                card4SubDir: "",

                // Banner Térmico Individual
                ietTitulo: `Termômetro Térmico (${periodo.rotuloLongo}): ${srv.host} (${srv.funcao})`,
                ietSubinfo: `Temp. Atual: ${tempAtual === null ? "--" : tempAtual.toFixed(1) + "°C"} • IP ${srv.ip || "--"} • ${srv.praca || ""}`,
                ietIndividual: {
                    temp: temDadosNoPeriodo ? tempMedia : tempAtual,
                    tempMax: tempMax,
                    status: infoPeriodo.status,
                    percentualEscala: Math.min(100, Math.max(0, (((temDadosNoPeriodo ? tempMedia : tempAtual) - 30) / 70) * 100)),
                    faixaTexto: temDadosNoPeriodo
                        ? `Média ${periodo.rotulo}: ${tempMedia.toFixed(1)}°C (${infoPeriodo.status})`
                        : `Sem coletas em ${periodo.rotulo}`,
                    limiteTexto: !temDadosNoPeriodo
                        ? `Nenhum registro encontrado na janela de ${periodo.rotuloLongo}`
                        : (tempMedia >= 85
                            ? `Alerta Crítico: média +${(tempMedia - 85).toFixed(1)}°C acima do limite seguro de 85°C`
                            : `Margem média: ${(85 - tempMedia).toFixed(1)}°C até o limite crítico (Pico: ${tempMax.toFixed(1)}°C)`)
                },
                horaAtualizacao: horaAtual
            });
        }
    }

    // ==========================================
    // MODO CONSOLIDADO: Todos os Servidores + Período
    // ==========================================
    var comRegistros = servidores.filter(function (s) {
        return Number(s.qtd_registros_periodo) > 0 && s.temp_media_periodo !== null;
    });
    var servidoresComCpu = servidores.filter(function (s) {
        return Number(s.qtd_registros_periodo) > 0 && s.cpu_media_periodo !== null && s.cpu_media_periodo !== undefined;
    });

    var total = servidores.length;
    var somaTemp = 0;
    var maxTemp = 0;
    var picoHost = "-";
    var picoHorarioFrota = formatarHora(now);
    var criticos = 0;
    var atencao = 0;
    var normal = 0;

    if (comRegistros.length > 0) {
        servidores.forEach(function (s) {
            var temReg = Number(s.qtd_registros_periodo) > 0 && s.temp_media_periodo !== null;
            if (!temReg) return;

            var tMedia = Number(s.temp_media_periodo);
            var tMax = Number(s.temp_maxima_periodo);

            somaTemp += tMedia;

            if (tMax > maxTemp) {
                maxTemp = tMax;
                picoHost = s.host;
                picoHorarioFrota = s.pico_horario_periodo || formatarHora(now);
            }

            // Classificação no período pelo comportamento máximo/médio do servidor na janela
            if (tMax >= 85.0 && tMedia >= 70.0) {
                criticos++;
            } else if (tMax >= 85.0 || tMedia >= 70.0 || tMax >= 72.0) {
                atencao++;
            } else {
                normal++;
            }
        });
    }

    var qtdBase = comRegistros.length;
    var mediaTemp = qtdBase > 0 ? (somaTemp / qtdBase).toFixed(1) : "--";
    var mediaCpu = servidoresComCpu.length > 0
        ? (servidoresComCpu.reduce(function (soma, servidor) {
            return soma + Number(servidor.cpu_media_periodo);
        }, 0) / servidoresComCpu.length).toFixed(1)
        : "--";
    var emAlerta = criticos + atencao;

    var baseIet = qtdBase > 0 ? qtdBase : 1;
    var ietNormalPct = qtdBase > 0 ? ((normal / baseIet) * 100).toFixed(1) : "0.0";
    var ietAtencaoPct = qtdBase > 0 ? ((atencao / baseIet) * 100).toFixed(1) : "0.0";
    var ietCriticoPct = qtdBase > 0 ? ((criticos / baseIet) * 100).toFixed(1) : "0.0";

    return res.status(200).json({
        modo: "consolidado",
        periodo: periodo.codigo,
        periodoRotulo: periodo.rotulo,
        periodoRotuloLongo: periodo.rotuloLongo,
        totalServidores: total,
        servidoresAlerta: emAlerta,
        servidoresCriticos: criticos,
        servidoresAtencao: atencao,

        // Card 1: Temperatura Média da Frota no Período
        card1Titulo: `TEMP. MÉDIA FROTA`,
        card1Valor: mediaTemp,
        card1Unit: qtdBase > 0 ? "°C" : "",
        card1Badge: qtdBase === 0 ? "Sem Dados" : (Number(mediaTemp) >= 75 ? "Elevada" : "Estável"),
        card1BadgeClass: Number(mediaTemp) >= 75 ? "carga-alta" : "estavel",
        card1Progress: qtdBase > 0 ? Math.min(100, (Number(mediaTemp) / 100) * 100) : 0,
        card1SubEsq: `${qtdBase} servidores • ${periodo.rotulo}`,
        card1SubDir: "",

        // Card 2: Temperatura Máxima da Frota no Período
        card2Titulo: `TEMP. MÁXIMA`,
        card2Valor: qtdBase > 0 ? maxTemp.toFixed(1) : "--",
        card2Unit: qtdBase > 0 ? "°C" : "",
        card2Badge: qtdBase === 0 ? "Sem Dados" : (maxTemp >= 85 ? "Crítico" : (maxTemp >= 70 ? "Atenção" : "Normal")),
        card2BadgeClass: maxTemp >= 85 ? "critico" : (maxTemp >= 70 ? "carga-alta" : "estavel"),
        card2Progress: qtdBase > 0 ? Math.min(100, (maxTemp / 100) * 100) : 0,
        card2SubEsq: qtdBase > 0 ? `${picoHost} • ${picoHorarioFrota}` : `Sem registros`,
        card2SubDir: "",

        // Card 3: Uso Médio de CPU da Frota no Período
        card3Titulo: `USO MÉDIO DA CPU`,
        card3Valor: mediaCpu,
        card3Unit: servidoresComCpu.length > 0 ? "%" : "",
        card3Badge: servidoresComCpu.length === 0 ? "Sem Dados" : (Number(mediaCpu) >= 70 ? "Carga Alta" : "Normal"),
        card3BadgeClass: Number(mediaCpu) >= 70 ? "carga-alta" : "estavel",
        card3Progress: servidoresComCpu.length > 0 ? Number(mediaCpu) : 0,
        card3SubEsq: `Limite recomendado: 80%`,
        card3SubDir: "",

        // Card 4: Servidores em Alerta no Período
        card4Titulo: `SERVIDORES EM ALERTA`,
        card4Valor: `${String(emAlerta).padStart(2, "0")} / ${String(total).padStart(2, "0")}`,
        card4Badge: `${emAlerta} de ${total}`,
        card4BadgeClass: "contador",
        card4Progress: total > 0 ? ((emAlerta / total) * 100) : 0,
        card4SubEsq: `${criticos} Crítico • ${atencao} Atenção`,
        card4SubDir: "",

        // Banner IET Frota no Período
        ietTitulo: `Índice de Estresse Térmico (${periodo.rotuloLongo})`,
        ietSubinfo: `• ${qtdBase} de ${total} dispositivos com registros em ${periodo.rotulo}`,
        iet: {
            normal: { count: normal, pct: Number(ietNormalPct) },
            atencao: { count: atencao, pct: Number(ietAtencaoPct) },
            critico: { count: criticos, pct: Number(ietCriticoPct) }
        },
        horaAtualizacao: horaAtual
    });
}

/* ============================================================
   2. HISTÓRICO TEMPORAL (LINHAS DE TEMPERATURA E CPU POR PERÍODO)
============================================================ */
function obterHistorico(req, res) {
    var idServidor = req.query.servidor || "todos";
    var periodo = resolverPeriodo(req.query.periodo);

    termometroModel.buscarHistoricoMedidas(idServidor, periodo.codigo)
        .then(function (rows) {
            if (rows && rows.length > 0) {
                var labelsDb = [];
                var tempsDb = [];
                var cpusDb = [];

                rows.forEach(function (r) {
                    labelsDb.push(r.hora_formatada);
                    tempsDb.push(r.temp_valor !== null ? Number(r.temp_valor) : null);
                    cpusDb.push(r.cpu_valor !== null ? Number(r.cpu_valor) : null);
                });

                var tempsValidos = tempsDb.filter(function (v) { return v !== null; });
                var cpusValidos = cpusDb.filter(function (v) { return v !== null; });
                var picoTempDb = tempsValidos.length ? Math.max.apply(null, tempsValidos) : 0;
                var picoCpuDb = cpusValidos.length ? Math.max.apply(null, cpusValidos) : 0;
                var mediaCpuDb = cpusValidos.length
                    ? (cpusValidos.reduce(function (a, b) { return a + b; }, 0) / cpusValidos.length).toFixed(1)
                    : null;

                var srvNome = idServidor === "todos" ? "Todos os Servidores" : (`Servidor #${idServidor}`);
                if (idServidor !== "todos") srvNome = `Servidor ${idServidor}`;

                return res.status(200).json({
                    modo: idServidor === "todos" ? "consolidado" : "individual",
                    periodo: periodo.codigo,
                    servidorHost: srvNome,
                    labels: labelsDb,
                    temperaturas: tempsDb,
                    cpus: cpusDb,
                    limiteCriticoTemp: 85,
                    limiteAlertaCpu: 80,
                    picoTemp: picoTempDb,
                    picoCpu: picoCpuDb,
                    tituloTemp: idServidor === "todos"
                        ? `Histórico de Temperatura da Frota • ${periodo.rotulo} (°C)`
                        : `Histórico de Temperatura: ${srvNome} • ${periodo.rotulo} (°C)`,
                    tituloCpu: idServidor === "todos"
                        ? `Histórico de CPU da Frota • ${periodo.rotulo} (%)`
                        : `Histórico de CPU: ${srvNome} • ${periodo.rotulo} (%)`,
                    subTempHtml: `Registros reais do banco em <strong>${periodo.rotuloLongo}</strong> • Pico: <strong class="${picoTempDb >= 85 ? 'destaque-red' : ''}">${picoTempDb.toFixed(1)}°C</strong>`,
                    subCpuHtml: cpusValidos.length
                        ? `Pico: <strong style="color:#0284c7">${picoCpuDb.toFixed(0)}%</strong> | Média ${periodo.rotulo}: <strong>${mediaCpuDb}%</strong>`
                        : `Sem leituras de CPU em ${periodo.rotuloLongo}.`
                });
            }

            // Banco conectado mas sem leituras nesta janela temporal
            return res.status(200).json({
                modo: idServidor === "todos" ? "consolidado" : "individual",
                periodo: periodo.codigo,
                servidorHost: idServidor === "todos" ? "Todos os Servidores" : `Servidor #${idServidor}`,
                labels: [],
                temperaturas: [],
                cpus: [],
                limiteCriticoTemp: 85,
                limiteAlertaCpu: 80,
                picoTemp: 0,
                picoCpu: 0,
                tituloTemp: `Histórico de Temperatura • ${periodo.rotulo} (°C)`,
                tituloCpu: `Histórico de CPU • ${periodo.rotulo} (%)`,
                subTempHtml: `Nenhum registro encontrado em <strong>${periodo.rotuloLongo}</strong> no banco de dados.`,
                subCpuHtml: `Nenhum registro encontrado em <strong>${periodo.rotuloLongo}</strong> no banco de dados.`
            });
        })
        .catch(function (erro) {
            console.error("Erro ao consultar histórico no banco:", erro.message || erro);
            return res.status(503).json({ erro: "Não foi possível consultar o histórico no banco.", labels: [], temperaturas: [], cpus: [] });
        });
}

/* ============================================================
   3. DISPERSÃO TEMPERATURA X CPU POR PERÍODO
============================================================ */
function calcularR2(pontos) {
    if (!Array.isArray(pontos) || pontos.length < 2) return "--";

    var mediaX = pontos.reduce(function (soma, ponto) { return soma + ponto.x; }, 0) / pontos.length;
    var mediaY = pontos.reduce(function (soma, ponto) { return soma + ponto.y; }, 0) / pontos.length;
    var covariancia = 0;
    var varianciaX = 0;
    var varianciaY = 0;

    pontos.forEach(function (ponto) {
        var dx = ponto.x - mediaX;
        var dy = ponto.y - mediaY;
        covariancia += dx * dy;
        varianciaX += dx * dx;
        varianciaY += dy * dy;
    });

    if (varianciaX === 0 || varianciaY === 0) return "--";
    var correlacao = covariancia / Math.sqrt(varianciaX * varianciaY);
    return (correlacao * correlacao).toFixed(2);
}

function obterDispersao(req, res) {
    var idServidor = req.query.servidor || "todos";
    var periodo = resolverPeriodo(req.query.periodo);

    termometroModel.buscarParesDispersao(idServidor, periodo.codigo)
        .then(function (rows) {
            if (rows && rows.length > 0) {
                var pontosDb = rows.map(function (r) {
                    var mapped = mapearServidor(r);
                    var t = Number(r.temperatura);
                    var c = Number(r.cpu);
                    var st = t >= 85 ? "Crítico" : (t >= 70 ? "Atenção" : "Normal");
                    return {
                        x: c,
                        y: t,
                        host: r.hora_formatada ? `${mapped.host} (${r.hora_formatada})` : mapped.host,
                        sigla: mapped.sigla,
                        tipo: mapped.funcao,
                        status: st,
                        selecionado: idServidor !== "todos"
                    };
                });

                var critDb = pontosDb.filter(function (p) { return p.y >= 85; }).length;
                return res.status(200).json({
                    modo: idServidor !== "todos" ? "individual" : "consolidado",
                    periodo: periodo.codigo,
                    periodoRotulo: periodo.rotulo,
                    subtitulo: `Dispersão multivariada • ${periodo.rotuloLongo}`,
                    pontos: pontosDb,
                    r2: calcularR2(pontosDb),
                    criticos: critDb,
                    limiteCriticoTemp: 85,
                    diagnostico: `Correlação calculada sobre ${pontosDb.length} amostra(s) reais registradas em ${periodo.rotuloLongo}.`
                });
            }

            return res.status(200).json({
                modo: idServidor !== "todos" ? "individual" : "consolidado",
                periodo: periodo.codigo,
                periodoRotulo: periodo.rotulo,
                subtitulo: `Dispersão multivariada • ${periodo.rotuloLongo}`,
                pontos: [],
                r2: "--",
                criticos: 0,
                limiteCriticoTemp: 85,
                diagnostico: `Sem pares de temperatura x CPU registrados no banco para ${periodo.rotuloLongo}.`
            });
        })
        .catch(function (erro) {
            console.error("Erro ao consultar dispersão no banco:", erro.message || erro);
            return res.status(503).json({ erro: "Não foi possível consultar a dispersão no banco.", pontos: [] });
        });
}

/* ============================================================
   4. RANKING DE TEMPERATURA MÁXIMA NO PERÍODO
============================================================ */
function obterRanking(req, res) {
    var idServidor = req.query.servidor || "todos";
    var periodo = resolverPeriodo(req.query.periodo);

    termometroModel.buscarServidoresComUltimasMedidas(null, null, periodo.codigo)
        .then(function (resultados) {
            if (resultados && resultados.length > 0) {
                var dadosBanco = normalizarDadosBanco(resultados, periodo.codigo);
                return responderRanking(dadosBanco, idServidor, periodo, res);
            }
            return responderRanking([], idServidor, periodo, res);
        })
        .catch(function (erro) {
            console.error("Erro ao consultar ranking no banco:", erro.message || erro);
            return res.status(503).json({ erro: "Não foi possível consultar o ranking no banco.", ranking: [] });
        });
}

function responderRanking(servidores, idServidor, periodo, res) {
    // O ranking mostra a maior temperatura registrada por servidor dentro do período selecionado
    var listaComPeriodo = servidores.filter(function (s) {
        return Number(s.qtd_registros_periodo) > 0 && s.temp_maxima_periodo !== null;
    });

    listaComPeriodo.sort(function (a, b) {
        return Number(b.temp_maxima_periodo) - Number(a.temp_maxima_periodo);
    });

    var topHosts = listaComPeriodo.slice(0, 5).map(function (s, idx) {
        var tempRanking = Number(s.temp_maxima_periodo);
        var cpuRanking = s.cpu_media_periodo !== null && s.cpu_media_periodo !== undefined
            ? Number(s.cpu_media_periodo)
            : (s.cpu_atual !== null && s.cpu_atual !== undefined ? Number(s.cpu_atual) : null);
        var info = classificarTemperatura(tempRanking);
        var ehSelecionado = idServidor && idServidor !== "todos" && (
            String(s.id_servidor) === String(idServidor) ||
            String(s.id) === String(idServidor) ||
            s.host === idServidor
        );

        return {
            posicao: idx + 1,
            id: s.id_servidor || s.id,
            host: s.host,
            funcao: s.funcao,
            temp: tempRanking,
            tempMedia: Number(s.temp_media_periodo) || tempRanking,
            cpu: cpuRanking === null ? null : Number(cpuRanking.toFixed(1)),
            status: info.status,
            classeCss: info.classeCss,
            badgeClass: info.badgeClass,
            delta: info.delta,
            selecionado: ehSelecionado
        };
    });

    return res.status(200).json({
        ranking: topHosts,
        periodo: periodo.codigo,
        periodoRotulo: periodo.rotulo,
        subtitulo: `Maior temperatura registrada por servidor (${periodo.rotuloLongo})`,
        servidorSelecionado: idServidor || "todos",
        tempAmbiente: "Temperatura ambiente não coletada pelo banco.",
        totalHosts: servidores.length
    });
}

/* ============================================================
   5. TABELA DE SERVIDORES (TEMPERATURA ATUAL + MÉDIA/PICO NO PERÍODO)
============================================================ */
function listarServidoresTabela(req, res) {
    var busca = (req.query.busca || "").toLowerCase().trim();
    var idServidor = req.query.servidor || "todos";
    var periodo = resolverPeriodo(req.query.periodo);

    termometroModel.buscarServidoresComUltimasMedidas(null, null, periodo.codigo)
        .then(function (resultados) {
            if (resultados && resultados.length > 0) {
                var dadosBanco = normalizarDadosBanco(resultados, periodo.codigo);
                return responderTabela(dadosBanco, busca, idServidor, periodo, res);
            }
            return responderTabela([], busca, idServidor, periodo, res);
        })
        .catch(function (erro) {
            console.error("Erro ao consultar servidores no banco:", erro.message || erro);
            return res.status(503).json({ erro: "Não foi possível consultar os servidores no banco.", servidores: [], total: 0, periodo: periodo.codigo });
        });
}

function responderTabela(servidores, busca, idServidor, periodo, res) {
    var lista = servidores.map(function (s) {
        var tempAtual = s.temp_atual === null || s.temp_atual === undefined ? null : Number(s.temp_atual);
        var cpuAtual = s.cpu_atual === null || s.cpu_atual === undefined ? null : Number(s.cpu_atual);
        var tempMaxPer = s.temp_maxima_periodo !== null ? Number(s.temp_maxima_periodo) : null;
        var tempMedPer = s.temp_media_periodo !== null ? Number(s.temp_media_periodo) : null;

        var info = tempAtual === null
            ? { status: "Sem Dados", classeCss: "normal", badgeClass: "badge-normal" }
            : classificarTemperatura(tempAtual);
        var ehSelecionado = idServidor && idServidor !== "todos" && (
            String(s.id_servidor) === String(idServidor) ||
            String(s.id) === String(idServidor) ||
            s.host === idServidor
        );

        var msgDetalhe = tempMedPer !== null
            ? `${info.mensagem} • Méd ${periodo.rotulo}: ${tempMedPer.toFixed(1)}°C`
            : info.mensagem;

        return {
            id: s.id_servidor || s.id,
            host: s.host,
            sigla: s.sigla,
            funcao: s.funcao,
            ip: s.ip,
            praca: s.praca,
            concessionaria: s.concessionaria,
            tempAtual: tempAtual,
            tempMediaPeriodo: tempMedPer,
            tempMaxPeriodo: tempMaxPer,
            tempStatusMsg: msgDetalhe,
            cpu: s.cpu_media_periodo !== null ? Number(s.cpu_media_periodo) : cpuAtual,
            cpuAtual: cpuAtual,
            ventoinhaRPM: info.rpm,
            ventoinhaStatus: info.rpmStatus,
            latenciaCCO: s.latencia,
            tipoLink: s.link,
            statusTermico: info.status,
            classeCss: info.classeCss,
            badgeClass: info.badgeClass,
            selecionado: ehSelecionado,
            acoes: ["telemetria"]
        };
    });

    if (busca) {
        lista = lista.filter(function (item) {
            return item.host.toLowerCase().includes(busca) ||
                   String(item.ip || "").toLowerCase().includes(busca) ||
                   item.funcao.toLowerCase().includes(busca) ||
                   item.praca.toLowerCase().includes(busca) ||
                   item.statusTermico.toLowerCase().includes(busca);
        });
    }

    return res.status(200).json({
        servidores: lista,
        total: lista.length,
        periodo: periodo.codigo
    });
}

function obterFiltros(req, res) {
    termometroModel.buscarServidoresComUltimasMedidas(null, null, "1h")
        .then(function (resultados) {
            var base = (resultados || []).map(mapearServidor);
            return responderFiltros(base, res);
        })
        .catch(function (erro) {
            console.error("Erro ao consultar filtros no banco:", erro.message || erro);
            return res.status(503).json({ erro: "Não foi possível consultar os servidores no banco.", servidores: [] });
        });
}

function responderFiltros(base, res) {
    var servidores = base.map(function (s) {
        var tempAtual = s.temp_atual === null || s.temp_atual === undefined ? null : Number(s.temp_atual);
        var info = tempAtual === null
            ? { status: "Sem Dados", classeCss: "normal", badgeClass: "badge-normal" }
            : classificarTemperatura(tempAtual);
        return {
            id: s.id_servidor || s.id,
            host: s.host,
            funcao: s.funcao,
            temp: tempAtual,
            cpu: s.cpu_atual === null || s.cpu_atual === undefined ? null : Number(s.cpu_atual),
            status: info.status,
            classeCss: info.classeCss,
            badgeClass: info.badgeClass,
            isCritico: tempAtual !== null && tempAtual >= 85.0
        };
    });

    servidores.sort(function (a, b) {
        return (b.isCritico ? 1 : 0) - (a.isCritico ? 1 : 0);
    });

    return res.status(200).json({
        servidores: servidores
    });
}

module.exports = {
    obterKpis,
    obterHistorico,
    obterDispersao,
    obterRanking,
    listarServidoresTabela,
    obterFiltros
};
