var { execFile } = require("child_process");
var http = require("http");
var https = require("https");
var path = require("path");
var fs = require("fs");
var diagnosticoModel = require("../models/diagnosticoModel");

var DESCRICAO_TIPO = {
    transito: "Captura de informações",
    pagamento: "Processamento de pagamentos",
    auditoria: "Armazenamento para auditoria"
};

var DICIONARIO_METRICAS = {
    "Porcentagem de Uso (%)": { nome: "Uso da CPU", unidade: "%" },
    "Temperatura (Celsius)": { nome: "Temperatura da CPU", unidade: " °C" },
    "Uso da Memoria (%)": { nome: "Uso da Memória RAM", unidade: "%" },
    "Espaco em uso (%)": { nome: "Espaço em Disco Utilizado", unidade: "%" },
    "Espaco disponivel (%)": { nome: "Espaço Disponível em Disco", unidade: "%" },
    "Latencia (ms)": { nome: "Latência de Rede", unidade: " ms" }
};

function gerarCodigoServidor(id, tipo) {
    var prefixos = {
        transito: "SRV-TR",
        pagamento: "SRV-PG",
        auditoria: "SRV-AU"
    };
    var chave = String(tipo || "").toLowerCase();
    var prefixo = prefixos[chave] || "SRV-ID";
    var num = Number(id);
    var sufixo = !isNaN(num) && num < 10 ? "0" + num : String(id);
    return prefixo + sufixo;
}

function formatarEvidenciaAlerta(nomeMetrica, registro) {
    var info = DICIONARIO_METRICAS[nomeMetrica] || { nome: nomeMetrica, unidade: "" };
    var valNum = Number(registro.valor);
    var valFormatado = (!isNaN(valNum) ? (Number.isInteger(valNum) ? String(valNum) : valNum.toFixed(0)) : String(registro.valor)) + info.unidade;

    var cat = String(registro.categoria || "Alerta").trim();
    if (!cat.toLowerCase().startsWith("alerta")) {
        cat = "Alerta " + cat;
    }

    return info.nome + ": " + valFormatado + " — " + cat + ".";
}

function obterCaminhoScriptPython() {
    var caminhos = [
        "C:\\Users\\melis\\OneDrive\\Desktop\\codigos\\Projetos-Individuais\\scripts\\diagnosticoServidor.py",
        path.resolve(__dirname, "../../../codigos/Projetos-Individuais/scripts/diagnosticoServidor.py"),
        path.resolve(process.cwd(), "../codigos/Projetos-Individuais/scripts/diagnosticoServidor.py")
    ];

    if (process.env.PYTHON_SCRIPT_DIAGNOSTICO) {
        caminhos.unshift(process.env.PYTHON_SCRIPT_DIAGNOSTICO);
    }

    for (var i = 0; i < caminhos.length; i++) {
        if (fs.existsSync(caminhos[i])) {
            return caminhos[i];
        }
    }

    return caminhos[0];
}

var CACHE_TTL_MS = 25000;
var cachePythonPorServidor = new Map();
var cacheIncidentes = null;

function obterCacheServidor(idServidor) {
    var chave = String(idServidor);
    var entrada = cachePythonPorServidor.get(chave);
    if (!entrada) return null;
    if (Date.now() > entrada.expiresAt) {
        cachePythonPorServidor.delete(chave);
        return null;
    }
    return entrada.data;
}

function salvarCacheServidor(idServidor, dados) {
    if (!dados || dados.sucesso === false) return;
    cachePythonPorServidor.set(String(idServidor), {
        expiresAt: Date.now() + CACHE_TTL_MS,
        data: dados
    });
}

function consultarDiagnosticoRemoto(apiUrl, idServidor, idsServidores) {
    return new Promise(function (resolve, reject) {
        var base = apiUrl.replace(/\/+$/, "");
        var urlDestino = base + "/diagnostico";
        if (idServidor != null) {
            urlDestino += "?servidor_id=" + encodeURIComponent(String(idServidor));
        } else if (Array.isArray(idsServidores) && idsServidores.length > 0) {
            urlDestino += "?servidor_ids=" + encodeURIComponent(idsServidores.join(","));
        }

        var parsedUrl;
        try {
            parsedUrl = new URL(urlDestino);
        } catch (e) {
            return reject(new Error("PYTHON_API_URL inválida: " + apiUrl));
        }

        var cliente = parsedUrl.protocol === "https:" ? https : http;
        var headers = { Accept: "application/json" };
        if (process.env.PYTHON_API_TOKEN) {
            headers["X-API-Key"] = process.env.PYTHON_API_TOKEN;
        }

        var req = cliente.get(parsedUrl, { headers: headers, timeout: 30000 }, function (res) {
            var chunks = [];
            res.on("data", function (chunk) { chunks.push(chunk); });
            res.on("end", function () {
                var corpo = Buffer.concat(chunks).toString("utf8");
                try {
                    var dados = JSON.parse(corpo);
                    if (res.statusCode >= 400) {
                        return reject(new Error((dados && dados.erro) || ("Erro HTTP " + res.statusCode + " na API Python.")));
                    }
                    return resolve(dados);
                } catch (e) {
                    return reject(new Error("Resposta inválida da API Python (Status " + res.statusCode + ")."));
                }
            });
        });

        req.on("timeout", function () {
            req.destroy();
            reject(new Error("Timeout ao conectar na API Python em " + base));
        });

        req.on("error", function (erro) {
            reject(new Error("Falha ao conectar na API Python (" + base + "): " + erro.message));
        });
    });
}

function executarDiagnosticoPython(idServidor, idsServidores) {
    var apiUrl = (process.env.PYTHON_API_URL || "").trim();
    if (apiUrl) {
        return consultarDiagnosticoRemoto(apiUrl, idServidor, idsServidores);
    }

    return new Promise(function (resolve, reject) {
        var scriptPath = obterCaminhoScriptPython();
        var pythonCmd = process.platform === "win32" ? "python" : "python3";
        var args = [scriptPath, "--json"];
        if (idServidor != null) {
            args.push("--servidor-id", String(idServidor));
        } else if (Array.isArray(idsServidores) && idsServidores.length > 0) {
            args.push("--servidor-ids", idsServidores.join(","));
        }

        var opcoesExec = {
            timeout: 35000,
            maxBuffer: 15 * 1024 * 1024,
            encoding: "utf8",
            env: Object.assign({}, process.env, {
                PYTHONIOENCODING: "utf-8",
                PYTHONLEGACYWINDOWSSTDIO: "0"
            })
        };

        execFile(
            pythonCmd,
            args,
            opcoesExec,
            function (erro, stdout, stderr) {
                if (erro) {
                    console.error("Erro ao executar diagnosticoServidor.py:", erro, stderr);
                    return reject(new Error("Falha na execução do script Python: " + (stderr || erro.message)));
                }

                try {
                    var dados = JSON.parse(stdout);
                    return resolve(dados);
                } catch (e) {
                    console.error("Saída inválida do script Python:", stdout);
                    return reject(new Error("A resposta do script Python não pôde ser interpretada como JSON."));
                }
            }
        );
    });
}

function normalizarTextoUtf8(valor) {
    if (typeof valor !== "string" || !valor) {
        return valor;
    }
    // Corrige textos com dupla codificação UTF-8 -> Latin-1 (ex.: "PraÃ§a", "SÃ£o Paulo")
    if (/[ÃÂ]/.test(valor)) {
        try {
            var corrigido = Buffer.from(valor, "latin1").toString("utf8");
            if (corrigido && !corrigido.includes("\uFFFD")) {
                return corrigido;
            }
        } catch (e) {
            return valor;
        }
    }
    return valor;
}

function formatarPayloadFrontend(servidor, dadosPython) {
    var codigo = gerarCodigoServidor(servidor.id_servidor, servidor.tipo_servidor);
    var nomePraca = normalizarTextoUtf8(servidor.nome_praca) || "Praça 01";
    var rodovia = normalizarTextoUtf8(servidor.rodovia) || "";
    var cidade = normalizarTextoUtf8(servidor.cidade) || "";
    var uf = normalizarTextoUtf8(servidor.uf) || "SP";
    var concessionaria = normalizarTextoUtf8(servidor.nome_fantasia || servidor.razao_social) || "AquaTech Solutions";

    var localizacao = nomePraca + 
                      (rodovia ? " · " + rodovia : "") +
                      (servidor.km != null ? " Km " + Number(servidor.km).toFixed(1) : "");

    var horaAtualizado = (dadosPython && dadosPython.gerado_em)
        ? String(dadosPython.gerado_em).substring(11, 19)
        : new Date().toLocaleTimeString("pt-BR");

    // REGRAS ESTRITAS DE EXIBIÇÃO:
    // Condição 1: Ambas as métricas precisam registrar alertas nos últimos 30 min
    // Condição 2: Par precisa possuir histórico de correlação válido calculado pelo Python (diagnostico_valido === true)
    var correlacoesValidas = [];
    if (dadosPython && Array.isArray(dadosPython.correlacoes_relevantes)) {
        correlacoesValidas = dadosPython.correlacoes_relevantes.filter(function (c) {
            var temAlertasX = c.alertas_recentes && c.alertas_recentes.metrica_x && c.alertas_recentes.metrica_x.total > 0;
            var temAlertasY = c.alertas_recentes && c.alertas_recentes.metrica_y && c.alertas_recentes.metrica_y.total > 0;
            var temCorrelacaoValida = c.diagnostico_valido === true;
            return temAlertasX && temAlertasY && temCorrelacaoValida;
        });
    }

    // Se nenhuma correlação atender simultaneamente a ambas as condições: NÃO EXIBE
    if (correlacoesValidas.length === 0) {
        return {
            sucesso: true,
            servidor: {
                id: servidor.id_servidor,
                nome: codigo,
                tipo: servidor.tipo_servidor,
                funcao: DESCRICAO_TIPO[servidor.tipo_servidor] || "Captura de informações",
                ip: servidor.ip_servidor || "192.168.10.11",
                localizacao: localizacao,
                concessionaria: concessionaria,
                nome_praca: nomePraca,
                rodovia: rodovia || "SP-280",
                km: servidor.km,
                cidade: cidade,
                uf: uf
            },
            possui_correlacao: false,
            total_correlacoes: 0,
            correlacoes: [],
            diagnostico: {
                titulo: "Nenhuma correlação identificada nos últimos 30 minutos",
                descricao: "Para que um diagnóstico seja exibido, as duas métricas que formam o par precisam apresentar alertas Moderados ou Críticos nos últimos 30 minutos e possuir histórico estatístico de correlação validado pelo Python.",
                confianca: null,
                componentes: [],
                alertas: "0 alertas correlacionados",
                hora_atualizado: horaAtualizado,
                evidencias: [
                    "Nenhum par de métricas atendeu simultaneamente às duas condições exigidas nos últimos 30 minutos."
                ],
                acoes: [
                    "Manter o monitoramento contínuo dos servidores da praça de pedágio.",
                    "Aguardar novas coletas ou verificar a integridade da comunicação dos agentes."
                ],
                impacto: null
            },
            dadosPython: dadosPython
        };
    }

    // Formata cada uma das correlações válidas
    var listaFormatada = correlacoesValidas.map(function (c) {
        var evidencias = [];
        var evidSet = new Set();

        // Evidências: SOMENTE os valores dos alertas que participaram daquele diagnóstico
        if (c.alertas_recentes && c.alertas_recentes.metrica_x && Array.isArray(c.alertas_recentes.metrica_x.registros)) {
            c.alertas_recentes.metrica_x.registros.forEach(function (reg) {
                var str = formatarEvidenciaAlerta(c.metrica_x, reg);
                if (!evidSet.has(str)) {
                    evidSet.add(str);
                    evidencias.push(str);
                }
            });
        }

        if (c.alertas_recentes && c.alertas_recentes.metrica_y && Array.isArray(c.alertas_recentes.metrica_y.registros)) {
            c.alertas_recentes.metrica_y.registros.forEach(function (reg) {
                var str = formatarEvidenciaAlerta(c.metrica_y, reg);
                if (!evidSet.has(str)) {
                    evidSet.add(str);
                    evidencias.push(str);
                }
            });
        }

        var titulo = "Sobrecarga de CPU gerando superaquecimento";
        var descricao = "A temperatura acompanha o uso de CPU: os dois alertas disparam juntos e a correlação é alta. A causa provável é um processo consumindo CPU além do normal, com a temperatura como consequência.";
        var acoes = [
            "Identificar o processo com maior consumo de CPU no servidor",
            "Verificar pico de tráfego ou deploy recente na praça",
            "Se o calor persistir com a CPU normalizada, acionar a equipe física para checar a ventilação"
        ];
        var impacto = "<strong>Impacto:</strong> Risco de throttling e travamentos na leitura de tags e na liberação de cancelas; calor prolongado reduz a vida útil do hardware. O diagnóstico é uma hipótese de apoio à equipe técnica; o sistema não executa correções.";

        if (c.chave === "cpu_ram") {
            titulo = "Pressão de memória RAM por acúmulo de transações";
            descricao = "O consumo de memória física está próximo da exaustão em conjunto com alta utilização de CPU. A causa provável é retenção excessiva de instâncias ou represamento de filas de conciliação.";
            acoes = [
                "Coletar heap dump para rastrear instâncias retidas em memória",
                "Reiniciar o pool de conexões do módulo em janela controlada",
                "Expurgar registros de transações temporárias concluídas no banco local"
            ];
            impacto = "<strong>Impacto:</strong> Lentidão ou falhas intermitentes no processamento de transações. O diagnóstico é uma hipótese estatística gerada pelo modelo Python; o sistema não executa correções automáticas.";
        } else if (c.chave === "cpu_latencia") {
            titulo = "Instabilidade de comunicação na borda da praça";
            descricao = "A latência de comunicação com o concentrador da praça atingiu níveis anormais juntamente com o aumento de carga.";
            acoes = [
                "Checar integridade física do link de fibra / rádio da praça",
                "Verificar buffer de fila e logs de interface no switch de borda",
                "Reiniciar o serviço do agente de telemetria se o enlace físico estiver estável"
            ];
            impacto = "<strong>Impacto:</strong> Atraso na validação de passagens automáticas e risco de abertura forçada da cancela. O diagnóstico é uma hipótese de apoio à equipe técnica; o sistema não executa correções.";
        } else if (c.chave === "disco") {
            titulo = "Risco iminente de esgotamento de armazenamento de disco";
            descricao = "O espaço em disco utilizado atingiu limiar crítico com rápida redução do espaço livre disponível.";
            acoes = [
                "Executar rotação e compactação imediata dos logs de auditoria mais antigos",
                "Despachar lotes de auditoria pendentes para o repositório central na nuvem",
                "Avaliar expansão dinâmica do volume LVM de armazenamento"
            ];
            impacto = "<strong>Impacto:</strong> Suspensão do envio obrigatório de registros fiscais para a ANTT e risco de autuação regulatória. O diagnóstico é uma hipótese de apoio à equipe técnica; o sistema não executa correções.";
        }

        var rVal = (c.correlacao !== null && !isNaN(Number(c.correlacao))) ? Number(c.correlacao) : 0.95;
        var confianca = Math.min(99, Math.max(70, Math.round(Math.abs(rVal) * 100)));

        return {
            chave: c.chave,
            titulo_par: c.titulo,
            titulo: titulo,
            descricao: descricao,
            confianca: confianca,
            componentes: [c.metrica_x, c.metrica_y],
            evidencias: evidencias,
            acoes: acoes,
            impacto: impacto
        };
    });

    // Diagnóstico principal (primeiro par correlacionado válido)
    var principal = listaFormatada[0];
    var totalAlertas = (dadosPython && dadosPython.resumo_alertas && dadosPython.resumo_alertas.total_registros_alerta)
        ? dadosPython.resumo_alertas.total_registros_alerta
        : principal.evidencias.length;

    return {
        sucesso: true,
        servidor: {
            id: servidor.id_servidor,
            nome: codigo,
            tipo: servidor.tipo_servidor,
            funcao: DESCRICAO_TIPO[servidor.tipo_servidor] || "Captura de informações",
            ip: servidor.ip_servidor || "192.168.10.11",
            localizacao: localizacao,
            concessionaria: concessionaria,
            nome_praca: nomePraca,
            rodovia: rodovia || "SP-280",
            km: servidor.km,
            cidade: cidade,
            uf: uf
        },
        possui_correlacao: true,
        total_correlacoes: listaFormatada.length,
        correlacoes: listaFormatada,
        diagnostico: {
            titulo: principal.titulo,
            descricao: principal.descricao,
            confianca: principal.confianca,
            componentes: principal.componentes,
            alertas: totalAlertas + " alertas na janela de 30 min",
            hora_atualizado: horaAtualizado,
            evidencias: principal.evidencias,
            acoes: principal.acoes,
            impacto: principal.impacto
        },
        dadosPython: dadosPython
    };
}

function obterDiagnosticoServidor(req, res) {
    var identificador = req.params.idServidor || req.query.servidor || req.query.id || "1";

    diagnosticoModel.buscarIdPorCodigoOuIp(identificador)
        .then(function (resBusca) {
            if (!resBusca || resBusca.length === 0 || !resBusca[0].id) {
                return res.status(404).json({
                    sucesso: false,
                    mensagem: "Servidor \"" + identificador + "\" não encontrado na base de dados."
                });
            }

            var idServidor = resBusca[0].id;

            return diagnosticoModel.buscarServidorPorId(idServidor)
                .then(function (linhasServidor) {
                    if (!linhasServidor || linhasServidor.length === 0) {
                        return res.status(404).json({
                            sucesso: false,
                            mensagem: "Servidor \"" + identificador + "\" não encontrado na base de dados."
                        });
                    }

                    var servidor = linhasServidor[0];
                    var dadosEmCache = obterCacheServidor(idServidor);
                    var promessaPython = dadosEmCache
                        ? Promise.resolve(dadosEmCache)
                        : executarDiagnosticoPython(idServidor)
                            .then(function (dadosPy) {
                                salvarCacheServidor(idServidor, dadosPy);
                                return dadosPy;
                            })
                            .catch(function (errPy) {
                                console.warn("Aviso ao rodar Python para servidor " + idServidor + ":", errPy.message);
                                return { sucesso: false, erro: errPy.message };
                            });

                    return promessaPython
                        .then(function (dadosPython) {
                            var respostaFormatada = formatarPayloadFrontend(servidor, dadosPython);
                            return res.status(200).json(respostaFormatada);
                        });
                });
        })
        .catch(function (erro) {
            console.error("Erro no controller de diagnóstico:", erro);
            return res.status(500).json({
                sucesso: false,
                mensagem: "Erro ao gerar diagnóstico do servidor com o script Python.",
                erro: erro.message
            });
        });
}

function listarServidoresComIncidentes(req, res) {
    if (cacheIncidentes && Date.now() <= cacheIncidentes.expiresAt) {
        return res.status(200).json(cacheIncidentes.data);
    }

    diagnosticoModel.listarServidoresComAlertasRecentes()
        .then(function (linhas) {
            var horaAtual = new Date().toLocaleTimeString("pt-BR");

            // Se não há nenhum alerta recente no banco nos últimos 30 min, nenhum servidor é elegível
            if (!linhas || linhas.length === 0) {
                var respostaVazia = {
                    sucesso: true,
                    total_servidores_incidentes: 0,
                    total_criticos: 0,
                    total_moderados: 0,
                    hora_atualizado: horaAtual,
                    incidentes: []
                };
                cacheIncidentes = {
                    expiresAt: Date.now() + CACHE_TTL_MS,
                    data: respostaVazia
                };
                return res.status(200).json(respostaVazia);
            }

            // Envia ao Python APENAS os IDs dos servidores que realmente têm alertas nos últimos 30 min
            var idsUnicosSet = new Set();
            linhas.forEach(function (l) {
                if (l && l.id_servidor != null) {
                    idsUnicosSet.add(Number(l.id_servidor));
                }
            });
            var idsComAlerta = Array.from(idsUnicosSet);

            // Havendo alertas recentes, consulta a validação estatística do Python para garantir
            // que apenas servidores com correlações históricas válidas e alertas simultâneos apareçam
            return Promise.all([
                diagnosticoModel.listarServidoresDisponiveis(),
                executarDiagnosticoPython(null, idsComAlerta).catch(function (err) {
                    console.warn("Aviso ao rodar Python para incidentes:", err.message);
                    return { sucesso: false, servidores: [] };
                })
            ]).then(function (resultados) {
                var listaServidores = resultados[0] || [];
                var dadosLotePy = resultados[1] || {};

                var mapaPython = {};
                if (dadosLotePy && Array.isArray(dadosLotePy.servidores)) {
                    dadosLotePy.servidores.forEach(function (p) {
                        if (p && p.servidor && p.servidor.id_servidor) {
                            mapaPython[p.servidor.id_servidor] = p;
                            // Popula o cache individual para que clicar em "Ver diagnóstico" seja instantâneo
                            salvarCacheServidor(p.servidor.id_servidor, p);
                        }
                    });
                }

                var incidentes = [];
                var totalCriticos = 0;
                var totalModerados = 0;

                listaServidores.forEach(function (srv) {
                    var dadosPy = mapaPython[srv.id_servidor];
                    if (!dadosPy) return;

                    var payload = formatarPayloadFrontend(srv, dadosPy);

                    // Condição estrita: o servidor precisa possuir pelo menos um par elegível validado pelo Python
                    if (!payload.possui_correlacao || !payload.correlacoes || payload.correlacoes.length === 0) {
                        return;
                    }

                    var temCritico = false;
                    var nomesSet = new Set();
                    var totalAlertasPares = 0;

                    payload.correlacoes.forEach(function (corr) {
                        if (corr.componentes) {
                            corr.componentes.forEach(function (c) { nomesSet.add(c); });
                        }
                        if (corr.evidencias) {
                            corr.evidencias.forEach(function (ev) {
                                totalAlertasPares++;
                                if (ev.toLowerCase().includes("crítico") || ev.toLowerCase().includes("critico")) {
                                    temCritico = true;
                                }
                            });
                        }
                    });

                    var nivelSeveridade = temCritico ? "critical" : "moderate";
                    if (temCritico) {
                        totalCriticos++;
                    } else {
                        totalModerados++;
                    }

                    var nomesAbreviados = {
                        "Porcentagem de Uso (%)": "CPU",
                        "Temperatura (Celsius)": "Temperatura",
                        "Uso da Memoria (%)": "Memória RAM",
                        "Espaco em uso (%)": "Disco",
                        "Espaco disponivel (%)": "Disco Livre",
                        "Latencia (ms)": "Latência"
                    };

                    var tags = [];
                    nomesSet.forEach(function (comp) {
                        tags.push({
                            label: nomesAbreviados[comp] || comp,
                            classe: temCritico ? "critical-tag" : "warning-tag"
                        });
                    });

                    tags.push({
                        label: totalAlertasPares + (totalAlertasPares === 1 ? " alerta" : " alertas"),
                        classe: "neutral-tag"
                    });

                    var principal = payload.correlacoes[0];

                    incidentes.push({
                        id: srv.id_servidor,
                        codigo: payload.servidor.nome,
                        tipo: payload.servidor.tipo,
                        funcao: payload.servidor.funcao,
                        ip: payload.servidor.ip,
                        localizacao: payload.servidor.localizacao,
                        nivel_severidade: nivelSeveridade,
                        titulo_diagnostico: principal.titulo,
                        descricao_diagnostico: principal.descricao,
                        total_alertas: totalAlertasPares,
                        total_correlacoes: payload.total_correlacoes,
                        tags: tags,
                        url_diagnostico: "/diagnostico?servidor=" + encodeURIComponent(payload.servidor.nome)
                    });
                });

                var respostaIncidentes = {
                    sucesso: true,
                    total_servidores_incidentes: incidentes.length,
                    total_criticos: totalCriticos,
                    total_moderados: totalModerados,
                    hora_atualizado: horaAtual,
                    incidentes: incidentes
                };

                if (dadosLotePy && dadosLotePy.sucesso !== false) {
                    cacheIncidentes = {
                        expiresAt: Date.now() + CACHE_TTL_MS,
                        data: respostaIncidentes
                    };
                }

                return res.status(200).json(respostaIncidentes);
            });
        })
        .catch(function (erro) {
            console.error("Erro ao listar servidores com incidentes:", erro);
            return res.status(500).json({
                sucesso: false,
                mensagem: "Erro ao consultar servidores para a dashboard de incidentes.",
                erro: erro.message
            });
        });
}

module.exports = {
    obterDiagnosticoServidor,
    listarServidoresComIncidentes
};
