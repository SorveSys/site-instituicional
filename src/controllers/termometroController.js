var termometroModel = require("../models/termometroModel");

function mapearServidor(srv) {
    var ip = srv.ip || "";
    var tipo = (srv.tipo_servidor || srv.tipo || "").toLowerCase();
    var id = srv.id_servidor || srv.id;

    var mapa = {
        "192.168.10.47": { host: "SRV-AU03", sigla: "AU", funcao: "Auditoria & Logs ANTT", praca: "Praça P1 (Km 42)", latencia: "<1.2 ms", link: "Fibra Óptica" },
        "192.168.10.12": { host: "SRV-SP01", sigla: "SP", funcao: "Gateway Pedágio FreeFlow", praca: "Praça P1 (Km 42)", latencia: "1.8 ms", link: "Fibra Óptica" },
        "192.168.20.14": { host: "SRV-RJ02", sigla: "RJ", funcao: "OCR Câmeras LPR", praca: "Praça P2 (Km 76)", latencia: "3.1 ms", link: "Rádio Redundante" },
        "192.168.10.44": { host: "SRV-PR04", sigla: "PR", funcao: "Telemetria de Eixos & Balança", praca: "Praça P1 (Km 42)", latencia: "1.9 ms", link: "Fibra Óptica" },
        "192.168.30.05": { host: "SRV-MG01", sigla: "MG", funcao: "NTP & Sincronismo Transações", praca: "Praça P3 (Km 135)", latencia: "2.1 ms", link: "Fibra Óptica" },
        "192.168.1.10":  { host: "SRV-AU01", sigla: "AU", funcao: "Edge Rack Pista Expressa", praca: "Praça P1 (Km 42)", latencia: "1.5 ms", link: "Fibra Óptica" },
        "192.168.1.15":  { host: "SRV-AU02", sigla: "AU", funcao: "Free-Flow Gateway 01", praca: "Pórtico 04 (Km 88)", latencia: "2.4 ms", link: "Fibra Óptica" },
        "10.0.0.50":     { host: "SRV-AU06", sigla: "AU", funcao: "Backup Local & Failover", praca: "Praça Km 142 • Subestação", latencia: "2.8 ms", link: "Fibra Óptica" }
    };

    if (mapa[ip]) {
        return Object.assign({}, srv, mapa[ip]);
    }

    var prefix = tipo === "auditoria" ? "AU" : (tipo === "pagamento" ? "PG" : "TR");
    var hostName = `SRV-${prefix}0${id}`;
    return Object.assign({}, srv, {
        host: hostName,
        sigla: prefix,
        funcao: `${tipo.toUpperCase()} - Nó Telemetria FreeFlow`,
        praca: `${srv.concessionaria || 'Praça Central'} (Km ${id * 15})`,
        latencia: "2.0 ms",
        link: "Fibra Óptica"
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
            rpm: 5200,
            rpmStatus: "100% (Máx)",
            delta: "+7.4°C"
        };
    } else if (t >= 70.0) {
        return {
            status: "Atenção",
            classeCss: "atencao",
            mensagem: "Margem: " + Math.max(1, (85 - t)).toFixed(0) + "°C",
            badgeClass: "badge-atencao",
            rpm: 3800,
            rpmStatus: "75% Ciclo",
            delta: "+4.0°C"
        };
    } else {
        var msg = t < 60 ? "Frio / Nominal" : (t < 66 ? "Ideal" : "Estável");
        return {
            status: "Normal",
            classeCss: "normal",
            mensagem: msg,
            badgeClass: "badge-normal",
            rpm: t < 60 ? 2400 : (t < 68 ? 2800 : 3100),
            rpmStatus: t < 60 ? "Baixo ruído" : (t < 68 ? "50% Ciclo" : "60% Ciclo"),
            delta: "Normal"
        };
    }
}

// Servidores Padrão do Sistema Free Flow
var servidoresPadrao = [
    { id_servidor: 7, host: "SRV-AU03", sigla: "AU", funcao: "Auditoria & Logs ANTT", ip: "192.168.10.47", praca: "Praça P1 (Km 42)", temp_atual: 92.0, cpu_atual: 82.0, concessionaria: "AutoBandeirantes (SP-348)" },
    { id_servidor: 8, host: "SRV-SP01", sigla: "SP", funcao: "Gateway Pedágio FreeFlow", ip: "192.168.10.12", praca: "Praça P1 (Km 42)", temp_atual: 78.0, cpu_atual: 75.0, concessionaria: "AutoBandeirantes (SP-348)" },
    { id_servidor: 9, host: "SRV-RJ02", sigla: "RJ", funcao: "OCR Câmeras LPR", ip: "192.168.20.14", praca: "Praça P2 (Km 76)", temp_atual: 74.0, cpu_atual: 66.0, concessionaria: "ViaPaulista (BR-116)" },
    { id_servidor: 10, host: "SRV-PR04", sigla: "PR", funcao: "Telemetria de Eixos & Balança", ip: "192.168.10.44", praca: "Praça P1 (Km 42)", temp_atual: 64.0, cpu_atual: 55.0, concessionaria: "AutoBandeirantes (SP-348)" },
    { id_servidor: 11, host: "SRV-MG01", sigla: "MG", funcao: "NTP & Sincronismo Transações", ip: "192.168.30.05", praca: "Praça P3 (Km 135)", temp_atual: 58.0, cpu_atual: 46.0, concessionaria: "Roda das Colinas" },
    { id_servidor: 1, host: "SRV-AU01", sigla: "AU", funcao: "Edge Rack Pista Expressa", ip: "192.168.1.10", praca: "Praça P1 (Km 42)", temp_atual: 62.0, cpu_atual: 64.0, concessionaria: "AutoBandeirantes (SP-348)" },
    { id_servidor: 2, host: "SRV-AU02", sigla: "AU", funcao: "Free-Flow Gateway 01", ip: "192.168.1.15", praca: "Pórtico 04 (Km 88)", temp_atual: 68.0, cpu_atual: 70.0, concessionaria: "ViaPaulista (BR-116)" },
    { id_servidor: 3, host: "SRV-AU06", sigla: "AU", funcao: "Backup Local & Failover", ip: "10.0.0.50", praca: "Praça Km 142 • Subestação", temp_atual: 52.0, cpu_atual: 40.0, concessionaria: "SorveSys Tech" }
];

function obterKpis(req, res) {
    var idServidor = req.query.servidor;

    termometroModel.buscarServidoresComUltimasMedidas(null, null)
        .then(function (resultados) {
            var dados = (resultados && resultados.length > 0) ? resultados : servidoresPadrao;
            processarKpis(dados, idServidor, res);
        })
        .catch(function (erro) {
            console.error("Aviso no banco (utilizando dados de telemetria):", erro.message || erro);
            processarKpis(servidoresPadrao, idServidor, res);
        });
}

function processarKpis(resultados, idServidor, res) {
    var servidores = resultados.map(mapearServidor);
    var now = new Date();
    var horaAtual = now.toTimeString().split(" ")[0];

    // ==========================================
    // MODO INDIVIDUAL: Se um servidor foi selecionado
    // ==========================================
    if (idServidor && idServidor !== "todos") {
        var srv = servidores.find(function (s) {
            return String(s.id_servidor) === String(idServidor) ||
                   String(s.id) === String(idServidor) ||
                   s.host === idServidor;
        });

        if (!srv && servidores.length > 0) {
            srv = servidores[0];
        }

        if (srv) {
            var temp = Number(srv.temp_atual) || 60;
            var cpu = Number(srv.cpu_atual) || 50;
            var info = classificarTemperatura(temp);

            var tempPico = temp >= 85 ? temp : Number((temp + 2.5).toFixed(1));

            return res.status(200).json({
                modo: "individual",
                servidorId: srv.id_servidor || srv.id,
                servidorHost: srv.host,
                servidorFuncao: srv.funcao,
                servidorPraca: srv.praca,
                servidorIp: srv.ip,
                statusTermico: info.status,
                classeCss: info.classeCss,
                badgeClass: info.badgeClass,
                rpm: info.rpm,
                rpmStatus: info.rpmStatus,

                // Card 1: Temperatura do Servidor
                card1Titulo: "TEMP. ATUAL DO SERVIDOR",
                card1Valor: temp.toFixed(1),
                card1Badge: info.status,
                card1BadgeClass: info.badgeClass,
                card1Progress: Math.min(100, (temp / 100) * 100),
                card1SubEsq: `Host: <strong>${srv.host}</strong>`,
                card1SubDir: `Praça: <strong>${srv.praca}</strong>`,

                // Card 2: Máxima no Período
                card2Titulo: "TEMP. MÁXIMA NO PERÍODO",
                card2Valor: tempPico.toFixed(1),
                card2Badge: info.status === "Crítico" ? "Crítico" : "Pico Registrado",
                card2BadgeClass: info.status === "Crítico" ? "critico" : "estavel",
                card2Progress: Math.min(100, (tempPico / 100) * 100),
                card2SubEsq: `Pico: <strong>14:00</strong>`,
                card2SubDir: info.status === "Crítico" 
                    ? `<span style="color:#ef4444;font-weight:600">Limite 85°C excedido</span>` 
                    : `Margem: <strong>${Math.max(1, 85 - temp).toFixed(0)}°C segura</strong>`,

                // Card 3: Uso de CPU
                card3Titulo: "USO DE CPU DO SERVIDOR",
                card3Valor: cpu.toFixed(1),
                card3Badge: cpu >= 80 ? "Carga Alta" : "Carga Normal",
                card3BadgeClass: cpu >= 80 ? "carga-alta" : "estavel",
                card3Progress: cpu,
                card3SubEsq: `IP: <strong>${srv.ip}</strong>`,
                card3SubDir: `Função: <strong>${srv.sigla} - ${srv.funcao.split(" ")[0]}</strong>`,

                // Card 4: Classificação Térmica
                card4Titulo: "CLASSIFICAÇÃO TÉRMICA",
                card4Valor: info.status,
                card4Badge: `${info.rpm} RPM`,
                card4BadgeClass: info.badgeClass,
                card4Progress: info.status === "Crítico" ? 100 : (info.status === "Atenção" ? 75 : 50),
                card4SubEsq: info.status === "Crítico" 
                    ? `<span style="color:#ef4444;font-weight:600">1 Alerta Crítico</span>` 
                    : (info.status === "Atenção" ? `<span style="color:#f59e0b;font-weight:600">1 Alerta Moderado</span>` : `<span>0 Alertas Ativos</span>`),
                card4SubDir: info.status === "Crítico" ? "Risco de Throttling" : (info.status === "Atenção" ? "Monitorar Carga" : "Operação Segura"),

                // Banner Térmico Individual
                ietTitulo: `Termômetro Térmico: ${srv.host} (${srv.funcao})`,
                ietSubinfo: `IP ${srv.ip} • ${srv.praca}`,
                ietIndividual: {
                    temp: temp,
                    status: info.status,
                    percentualEscala: Math.min(100, Math.max(0, ((temp - 30) / 70) * 100)),
                    faixaTexto: `${info.status} (${temp.toFixed(1)}°C)`,
                    limiteTexto: temp >= 85 
                        ? `Alerta Crítico: +${(temp - 85).toFixed(1)}°C acima do limite seguro de 85°C` 
                        : `Faixa Segura: ${(85 - temp).toFixed(1)}°C de margem até o limite crítico`
                },
                horaAtualizacao: horaAtual
            });
        }
    }

    // ==========================================
    // MODO CONSOLIDADO: Todos os Servidores
    // ==========================================
    var total = servidores.length || 8;
    var somaTemp = 0;
    var somaCpu = 0;
    var maxTemp = 0;
    var picoHost = "SRV-AU03";
    var criticos = 0;
    var atencao = 0;
    var normal = 0;

    servidores.forEach(function (s) {
        var temp = Number(s.temp_atual) || 60;
        var cpu = Number(s.cpu_atual) || 50;

        somaTemp += temp;
        somaCpu += cpu;

        if (temp > maxTemp) {
            maxTemp = temp;
            picoHost = s.host;
        }

        if (temp >= 85.0) {
            criticos++;
        } else if (temp >= 70.0) {
            atencao++;
        } else {
            normal++;
        }
    });

    var mediaTemp = total > 0 ? (somaTemp / total).toFixed(1) : "68.5";
    var mediaCpu = total > 0 ? (somaCpu / total).toFixed(1) : "62.3";
    var emAlerta = criticos + atencao;

    var ietNormalPct = ((normal / total) * 100).toFixed(1);
    var ietAtencaoPct = ((atencao / total) * 100).toFixed(1);
    var ietCriticoPct = ((criticos / total) * 100).toFixed(1);

    return res.status(200).json({
        modo: "consolidado",
        totalServidores: total,
        servidoresAlerta: emAlerta,
        servidoresCriticos: criticos,
        servidoresAtencao: atencao,

        // Card 1: Temperatura Média da Frota
        card1Titulo: "TEMP. MÉDIA FROTA",
        card1Valor: mediaTemp,
        card1Badge: "Estável",
        card1BadgeClass: "estavel",
        card1Progress: Math.min(100, (Number(mediaTemp) / 100) * 100),
        card1SubEsq: `Média SP: <strong>62.1°C</strong>`,
        card1SubDir: `Base: <strong>${total} Hosts</strong>`,

        // Card 2: Temperatura Máxima da Frota
        card2Titulo: "TEMP. MÁXIMA FROTA",
        card2Valor: maxTemp.toFixed(1),
        card2Badge: "Crítico",
        card2BadgeClass: "critico",
        card2Progress: Math.min(100, (maxTemp / 100) * 100),
        card2SubEsq: `Pico: <strong>14:00</strong>`,
        card2SubDir: `Host: <strong style="color:#ef4444">${picoHost}</strong>`,

        // Card 3: Uso Médio de CPU da Frota
        card3Titulo: "USO MÉDIO CPU TOTAL",
        card3Valor: mediaCpu,
        card3Badge: Number(mediaCpu) >= 70 ? "Carga Alta" : "Carga Normal",
        card3BadgeClass: Number(mediaCpu) >= 70 ? "carga-alta" : "estavel",
        card3Progress: Number(mediaCpu),
        card3SubEsq: `Threshold: <strong>80%</strong>`,
        card3SubDir: `Impacto: <strong>Leitura OCR</strong>`,

        // Card 4: Servidores em Alerta
        card4Titulo: "SERVIDORES EM ALERTA",
        card4Valor: `${String(emAlerta).padStart(2, "0")} / ${String(total).padStart(2, "0")} Ativos`,
        card4Badge: `${emAlerta} de ${total}`,
        card4BadgeClass: "contador",
        card4Progress: ((emAlerta / total) * 100),
        card4SubEsq: `<span style="color:#ef4444;font-weight:600">${criticos} Crítico (&gt;85°C)</span>`,
        card4SubDir: `<span>${atencao} Atenção</span>`,

        // Banner IET Frota
        ietTitulo: "Índice de Estresse Térmico Consolidado (IET)",
        ietSubinfo: `• ${total} Dispositivos Rack FreeFlow P1/P2/P3`,
        iet: {
            normal: { count: normal, pct: Number(ietNormalPct) },
            atencao: { count: atencao, pct: Number(ietAtencaoPct) },
            critico: { count: criticos, pct: Number(ietCriticoPct) }
        },
        horaAtualizacao: horaAtual
    });
}

function obterHistorico(req, res) {
    var idServidor = req.query.servidor;
    var periodo = req.query.periodo || "1h";

    var labelsPadrao = ["13:50", "13:55", "13:58", "14:00 (Pico)", "14:05", "14:10", "Agora (14:22)"];

    // Se for individual, busca as métricas específicas do servidor escolhido
    if (idServidor && idServidor !== "todos") {
        var srv = servidoresPadrao.find(function (s) {
            return String(s.id_servidor) === String(idServidor) ||
                   String(s.id) === String(idServidor) ||
                   s.host === idServidor;
        }) || servidoresPadrao[0];

        var tBase = Number(srv.temp_atual) || 65;
        var cBase = Number(srv.cpu_atual) || 60;

        var serieTemp, serieCpu, subTemp, subCpu;

        if (srv.host === "SRV-AU03" || tBase >= 85) {
            serieTemp = [55.0, 58.0, 62.0, 92.0, 75.0, 82.0, 92.0];
            serieCpu = [42.0, 48.0, 55.0, 92.0, 68.0, 74.0, 82.0];
            subTemp = `Duração contínua acima de 85°C: <strong class="destaque-red">22 min</strong> • ${srv.host} Pico: <strong class="destaque-red">92.0°C</strong>`;
            subCpu = `Pico: <strong style="color:#0284c7">92%</strong> | Média Período: <strong>74%</strong> • Carga Buffer ANTT`;
        } else if (srv.host === "SRV-SP01" || tBase >= 75) {
            serieTemp = [68.0, 70.0, 72.0, 78.0, 75.0, 77.0, 78.0];
            serieCpu = [62.0, 65.0, 68.0, 75.0, 71.0, 73.0, 75.0];
            subTemp = `Faixa de Atenção Térmica • ${srv.host} Pico: <strong>78.0°C</strong> (Margem: 7°C)`;
            subCpu = `Pico: <strong style="color:#0284c7">75%</strong> | Média Período: <strong>70%</strong> • Gateway FreeFlow P1`;
        } else if (srv.host === "SRV-RJ02" || tBase >= 70) {
            serieTemp = [65.0, 67.0, 68.0, 74.0, 71.0, 72.0, 74.0];
            serieCpu = [55.0, 58.0, 60.0, 66.0, 62.0, 64.0, 66.0];
            subTemp = `Operação estável com carga OCR • ${srv.host} Pico: <strong>74.0°C</strong>`;
            subCpu = `Pico: <strong style="color:#0284c7">66%</strong> | Média Período: <strong>62%</strong> • Câmeras LPR P2`;
        } else if (srv.host === "SRV-PR04") {
            serieTemp = [58.0, 59.0, 61.0, 64.0, 62.0, 63.0, 64.0];
            serieCpu = [48.0, 50.0, 52.0, 55.0, 51.0, 53.0, 55.0];
            subTemp = `Faixa Normal Segura • ${srv.host} Pico: <strong>64.0°C</strong> (21°C até o limite)`;
            subCpu = `Pico: <strong style="color:#0284c7">55%</strong> | Média Período: <strong>52%</strong> • Telemetria Balança P1`;
        } else {
            serieTemp = [tBase - 5, tBase - 3, tBase - 1, tBase + 2, tBase - 1, tBase, tBase];
            serieCpu = [cBase - 6, cBase - 4, cBase - 2, cBase + 4, cBase - 1, cBase, cBase];
            subTemp = `Operação Nominal • ${srv.host} Pico: <strong>${(tBase + 2).toFixed(1)}°C</strong>`;
            subCpu = `Pico: <strong style="color:#0284c7">${(cBase + 4).toFixed(0)}%</strong> | Média Período: <strong>${cBase.toFixed(0)}%</strong>`;
        }

        return res.status(200).json({
            modo: "individual",
            servidorHost: srv.host,
            labels: labelsPadrao,
            temperaturas: serieTemp,
            cpus: serieCpu,
            limiteCriticoTemp: 85,
            limiteAlertaCpu: 80,
            picoTemp: Math.max(...serieTemp),
            picoCpu: Math.max(...serieCpu),
            tituloTemp: `Histórico de Temperatura: ${srv.host} (°C)`,
            tituloCpu: `Histórico de Utilização da CPU: ${srv.host} (%)`,
            subTempHtml: subTemp,
            subCpuHtml: subCpu
        });
    }

    // MODO CONSOLIDADO: Média de todos os servidores
    return res.status(200).json({
        modo: "consolidado",
        servidorHost: "Todos os Servidores",
        labels: labelsPadrao,
        temperaturas: [60.5, 62.1, 63.8, 71.4, 66.2, 67.5, 68.5],
        cpus: [52.0, 54.5, 57.0, 68.2, 59.5, 61.0, 62.3],
        limiteCriticoTemp: 85,
        limiteAlertaCpu: 80,
        picoTemp: 92.0,
        picoCpu: 92.0,
        tituloTemp: "Histórico de Temperatura da Frota (°C)",
        tituloCpu: "Histórico de Utilização da CPU da Frota (%)",
        subTempHtml: `Média consolidada da frota • Pico máximo registrado: <strong class="destaque-red">92.0°C (SRV-AU03)</strong>`,
        subCpuHtml: `Média consolidada: <strong style="color:#0284c7">62.3%</strong> • Pico de carga: <strong>92%</strong> no Cluster ANTT`
    });
}

function obterDispersao(req, res) {
    var idServidor = req.query.servidor;

    var srvAlvo = null;
    if (idServidor && idServidor !== "todos") {
        srvAlvo = servidoresPadrao.find(function (s) {
            return String(s.id_servidor) === String(idServidor) ||
                   String(s.id) === String(idServidor) ||
                   s.host === idServidor;
        });
    }

    var pontos = [
        { x: 46.0, y: 58.0, host: "SRV-MG01", sigla: "MG", tipo: "NTP Sincronismo", status: "Normal", selecionado: srvAlvo && srvAlvo.host === "SRV-MG01" },
        { x: 55.0, y: 64.0, host: "SRV-PR04", sigla: "PR", tipo: "Telemetria Balança", status: "Normal", selecionado: srvAlvo && srvAlvo.host === "SRV-PR04" },
        { x: 66.0, y: 74.0, host: "SRV-RJ02", sigla: "RJ", tipo: "OCR LPR Pedágio", status: "Atenção", selecionado: srvAlvo && srvAlvo.host === "SRV-RJ02" },
        { x: 75.0, y: 78.0, host: "SRV-SP01", sigla: "SP", tipo: "Gateway FreeFlow", status: "Atenção", selecionado: srvAlvo && srvAlvo.host === "SRV-SP01" },
        { x: 82.0, y: 92.0, host: "SRV-AU03", sigla: "AU", tipo: "Auditoria ANTT (92°C)", status: "Crítico", selecionado: srvAlvo && srvAlvo.host === "SRV-AU03" }
    ];

    var diagnosticoTexto = "";
    if (srvAlvo) {
        if (srvAlvo.host === "SRV-AU03" || Number(srvAlvo.temp_atual) >= 85) {
            diagnosticoTexto = `Diagnóstico Preditivo: O servidor selecionado (${srvAlvo.host}) exibe temperatura anômala de ${srvAlvo.temp_atual}°C desproporcional à curva normal de carga (${srvAlvo.cpu_atual}%). Indicação provável de obstrução mecânica no fluxo de ar do Rack P1.`;
        } else if (Number(srvAlvo.temp_atual) >= 70) {
            diagnosticoTexto = `Diagnóstico Preditivo: O servidor selecionado (${srvAlvo.host}) opera em faixa de atenção (${srvAlvo.temp_atual}°C). Acompanhe o ciclo de trabalho para evitar aquecimento progressivo em horários de pico rodoviário.`;
        } else {
            diagnosticoTexto = `Diagnóstico Preditivo: O servidor selecionado (${srvAlvo.host}) opera em condições térmicas ideais (${srvAlvo.temp_atual}°C / CPU ${srvAlvo.cpu_atual}%), perfeitamente alinhado à curva de dissipação linear.`;
        }
    } else {
        diagnosticoTexto = "Diagnóstico Preditivo: Ponto isolado SRV-AU03 exibe temperatura desproporcional à curva linear de carga da frota. Indicação provável de obstrução mecânica no fluxo de ar do Rack P1.";
    }

    return res.status(200).json({
        modo: srvAlvo ? "individual" : "consolidado",
        servidorAlvo: srvAlvo ? srvAlvo.host : null,
        pontos: pontos,
        r2: "+0.89",
        criticos: 1,
        limiteCriticoTemp: 85,
        diagnostico: diagnosticoTexto
    });
}

function obterRanking(req, res) {
    var idServidor = req.query.servidor;

    // Conforme requisito do projeto:
    // O ranking mantém a comparação de TODOS os servidores da frota, destacando o servidor selecionado
    var servidores = servidoresPadrao.map(mapearServidor);
    servidores.sort(function (a, b) {
        return Number(b.temp_atual) - Number(a.temp_atual);
    });

    var topHosts = servidores.slice(0, 5).map(function (s, idx) {
        var info = classificarTemperatura(s.temp_atual);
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
            temp: Number(s.temp_atual),
            cpu: Number(s.cpu_atual),
            status: info.status,
            classeCss: info.classeCss,
            badgeClass: info.badgeClass,
            delta: info.delta,
            selecionado: ehSelecionado
        };
    });

    return res.status(200).json({
        ranking: topHosts,
        servidorSelecionado: idServidor || "todos",
        tempAmbiente: "Rack P1: 22.5°C Ambiente",
        totalHosts: servidores.length
    });
}

function listarServidoresTabela(req, res) {
    var busca = (req.query.busca || "").toLowerCase().trim();
    var idServidor = req.query.servidor;

    var lista = servidoresPadrao.map(mapearServidor).map(function (s) {
        var info = classificarTemperatura(s.temp_atual);
        var ehSelecionado = idServidor && idServidor !== "todos" && (
            String(s.id_servidor) === String(idServidor) ||
            String(s.id) === String(idServidor) ||
            s.host === idServidor
        );

        return {
            id: s.id_servidor || s.id,
            host: s.host,
            sigla: s.sigla,
            funcao: s.funcao,
            ip: s.ip,
            praca: s.praca,
            concessionaria: s.concessionaria,
            tempAtual: Number(s.temp_atual),
            tempStatusMsg: info.mensagem,
            cpu: Number(s.cpu_atual),
            ventoinhaRPM: info.rpm,
            ventoinhaStatus: info.rpmStatus,
            latenciaCCO: s.latencia,
            tipoLink: s.link,
            statusTermico: info.status,
            classeCss: info.classeCss,
            badgeClass: info.badgeClass,
            selecionado: ehSelecionado,
            acoes: Number(s.temp_atual) >= 85 ? ["telemetria", "investigar"] : ["telemetria"]
        };
    });

    if (busca) {
        lista = lista.filter(function (item) {
            return item.host.toLowerCase().includes(busca) ||
                   item.ip.toLowerCase().includes(busca) ||
                   item.funcao.toLowerCase().includes(busca) ||
                   item.praca.toLowerCase().includes(busca) ||
                   item.statusTermico.toLowerCase().includes(busca);
        });
    }

    return res.status(200).json({
        servidores: lista,
        total: lista.length
    });
}

function obterFiltros(req, res) {
    var servidores = servidoresPadrao.map(mapearServidor).map(function (s) {
        var info = classificarTemperatura(s.temp_atual);
        return {
            id: s.id_servidor || s.id,
            host: s.host,
            funcao: s.funcao,
            temp: Number(s.temp_atual),
            cpu: Number(s.cpu_atual),
            status: info.status,
            classeCss: info.classeCss,
            badgeClass: info.badgeClass,
            isCritico: Number(s.temp_atual) >= 85.0
        };
    });

    // Ordena colocando o crítico em primeiro (ao lado de Todos)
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
