const preditivaModel = require("../models/preditivaModel");
const calculo = require("../utils/calculoPreditivo");
const relatorioService = require("../services/relatorioService");

const {
    METRICAS,
    buscarMetricaPorId,
    classificarMetrica
} = require("../utils/metricas");


// ========================================
// LISTAR SERVIDORES
// ========================================

async function listarServidores(req, res) {
    try {
        const servidores =
            await preditivaModel.listarServidores(
                req.usuarioContexto
            );

        return res.status(200).json(servidores);

    } catch (erro) {
        console.error("Erro ao listar servidores:", erro);

        return res.status(500).json({
            mensagem: "Erro ao consultar servidores."
        });
    }
}


// ========================================
// LISTAR MÉTRICAS
// ========================================

function listarMetricas(req, res) {
    const metricas = Object.entries(METRICAS).map(
        ([chave, metrica]) => ({
            chave,
            ...metrica
        })
    );

    return res.status(200).json(metricas);
}


// ========================================
// PROCESSAMENTO COMPARTILHADO
// ========================================

async function processarAnalise(
    servidor,
    chaveMetrica,
    contexto,
    horizonteHoras,
    simulacao,
    referenciaCompartilhada = null
) {
    const metrica = METRICAS[chaveMetrica];

    const modo = simulacao
        ? "simulacao"
        : "operacional";

    const respostaBase = {
        disponivel: false,
        modo: modo,
        servidor: servidor,

        metrica: {
            chave: chaveMetrica,
            ...metrica
        },

        historico: [],
        previsao: []
    };

    // Consultar registros

    const registros =
        await preditivaModel.buscarHistorico(
            servidor.id,
            metrica.id,
            contexto,
            simulacao,
            referenciaCompartilhada
        );

    if (registros.length === 0) {
        return {
            ...respostaBase,

            mensagem: simulacao
                ? "Nenhum registro histórico encontrado no período."
                : "Nenhum registro encontrado nas últimas 24 horas."
        };
    }

    const dataReferencia =
        registros[0].data_referencia;

    // Preparar histórico

    const pontos = calculo.prepararHistorico(
        registros,
        metrica,
        dataReferencia
    );

    const qualidadeHistorico =
        calculo.validarHistorico(
            pontos,
            dataReferencia
        );

    const historico = pontos.map(ponto => ({
        dataHora: ponto.dataHora,
        tempoHoras: ponto.x,
        valor: ponto.y
    }));

    const periodo = {
        janelaHistoricaHoras: 24,

        horizonteHoras: horizonteHoras,

        dataReferencia:
            new Date(dataReferencia).toISOString(),

        primeiraColeta:
            qualidadeHistorico.primeiraColeta || null,

        ultimaColeta:
            qualidadeHistorico.ultimaColeta || null
    };

    // Validar qualidade dos dados

    if (!qualidadeHistorico.valido) {
        return {
            ...respostaBase,

            mensagem: qualidadeHistorico.motivo,

            periodo: periodo,

            qualidadeHistorico: qualidadeHistorico,

            historico: historico
        };
    }

    // Executar regressão linear

    const modelo =
        calculo.calcularRegressaoLinear(pontos);

    if (!modelo) {
        return {
            ...respostaBase,

            mensagem:
                "Não foi possível ajustar a regressão linear.",

            periodo: periodo,

            qualidadeHistorico: qualidadeHistorico,

            historico: historico
        };
    }

    // Gerar previsão

    const previsao = calculo.gerarPrevisao(
        modelo,
        metrica,
        horizonteHoras,
        dataReferencia
    );

    const ultimoPonto =
        pontos[pontos.length - 1];

    const valorAtual = ultimoPonto.y;

    const previsaoFinal =
        previsao[previsao.length - 1];

    const tendencia =
        calculo.identificarTendencia(
            modelo.derivada
        );

    const tempoAteLimite =
        calculo.calcularTempoAteLimite(
            modelo,
            metrica,
            horizonteHoras
        );

    // Estatísticas descritivas

    const valores = pontos.map(ponto => ponto.y);

    const minimo = valores.reduce(
        (menor, valor) => Math.min(menor, valor)
    );

    const maximo = valores.reduce(
        (maior, valor) => Math.max(maior, valor)
    );

    // Identificar ocorrências históricas

    const coletasCriticas = valores.filter(
        valor =>
            classificarMetrica(chaveMetrica, valor)
                === "critico"
    ).length;

    const coletasModeradas = valores.filter(
        valor =>
            classificarMetrica(chaveMetrica, valor)
                === "moderado"
    ).length;

    const coletasNormais = valores.filter(
        valor =>
            classificarMetrica(chaveMetrica, valor)
                === "normal"
    ).length;

    // Identificar extrapolação

    const extrapolacao = previsao.some(
        ponto => ponto.extrapolacao
    );

    // Gerar diagnóstico

    const diagnostico = gerarDiagnostico(
        metrica,
        chaveMetrica,
        valorAtual,
        previsaoFinal,
        tendencia,
        tempoAteLimite,
        modelo.r2,
        extrapolacao
    );

    // Resposta final

    return {
        ...respostaBase,

        disponivel: true,

        periodo: periodo,

        qualidadeHistorico: qualidadeHistorico,

        indicadores: {
            valorAtual: valorAtual,

            valorAjustado: modelo.b,

            valorMedio: modelo.media,

            valorMinimo: minimo,

            valorMaximo: maximo,

            desvioPadrao: modelo.desvioPadrao,

            valorPrevisto: previsaoFinal.valor,

            valorPrevistoBruto: previsaoFinal.valorBruto,

            extrapolacao: extrapolacao,

            variacaoPorHora: modelo.derivada,

            tendencia: tendencia,

            r2: modelo.r2,

            statusAtual: classificarMetrica(
                chaveMetrica,
                valorAtual
            ),

            statusPrevisto: classificarMetrica(
                chaveMetrica,
                previsaoFinal.valor
            ),

            tempoAteLimite: tempoAteLimite,

            coletasNormais: coletasNormais,

            coletasModeradas: coletasModeradas,

            coletasCriticas: coletasCriticas
        },

        modelo: {
            tipo: "regressao_linear",

            coeficienteAngular: modelo.a,

            coeficienteLinear: modelo.b,

            derivada: modelo.derivada,

            r2: modelo.r2
        },

        diagnostico: diagnostico,

        historico: historico,

        previsao: previsao
    };
}


// ========================================
// ANÁLISE INDIVIDUAL
// ========================================

async function analisar(req, res) {
    try {
        const idServidor = Number(
            req.params.idServidor
        );

        const idMetrica = Number(
            req.params.idMetrica
        );

        const horizonteHoras = Number(
            req.query.horizonte || 3
        );

        const simulacao =
            req.query.simulacao === "true";

        const contexto = req.usuarioContexto;

        // Validar servidor

        if (
            !Number.isInteger(idServidor) ||
            idServidor <= 0
        ) {
            return res.status(400).json({
                mensagem: "Servidor inválido."
            });
        }

        // Validar métrica

        const metrica = buscarMetricaPorId(idMetrica);

        if (!metrica) {
            return res.status(400).json({
                mensagem:
                    "Métrica inválida para análise preditiva."
            });
        }

        // Validar horizonte

        if (
            !calculo.CONFIGURACAO.horizontesPermitidos
                .includes(horizonteHoras)
        ) {
            return res.status(400).json({
                mensagem: "Horizonte de previsão inválido.",

                horizontesPermitidos:
                    calculo.CONFIGURACAO.horizontesPermitidos
            });
        }

        // Validar acesso

        const servidores =
            await preditivaModel.buscarServidor(
                idServidor,
                contexto
            );

        if (servidores.length === 0) {
            return res.status(404).json({
                mensagem:
                    "Servidor não encontrado ou fora do seu escopo."
            });
        }

        const servidor = servidores[0];

        const chaveMetrica = Object.keys(METRICAS).find(
            chave => METRICAS[chave].id === idMetrica
        );

        const resultado = await processarAnalise(
            servidor,
            chaveMetrica,
            contexto,
            horizonteHoras,
            simulacao
        );

        return res.status(200).json(resultado);

    } catch (erro) {
        console.error(
            "Erro ao executar análise preditiva:",
            erro
        );

        return res.status(500).json({
            mensagem: "Erro ao executar análise preditiva."
        });
    }
}


// ========================================
// ANÁLISE CONSOLIDADA
// ========================================

    async function processarConsolidado(req) {

        const idServidor = Number(
            req.params.idServidor
        );

        const horizonteHoras = Number(
            req.query.horizonte || 3
        );

        const simulacao =
            req.query.simulacao === "true";

        const contexto = req.usuarioContexto;

        // Validar servidor

        if (
            !Number.isInteger(idServidor) ||
            idServidor <= 0
        ) {
            return {
                status: 400,
                dados: {
                    mensagem: "Servidor inválido."
                }
            };
        }

        // Validar horizonte

        if (
            !calculo.CONFIGURACAO.horizontesPermitidos
                .includes(horizonteHoras)
        ) {
            return {
                status: 400,
                dados: {
                    mensagem: "Horizonte de previsão inválido.",

                    horizontesPermitidos:
                        calculo.CONFIGURACAO.horizontesPermitidos
                }
            };
        }

        // Validar acesso ao servidor

        const servidores =
            await preditivaModel.buscarServidor(
                idServidor,
                contexto
            );

        if (servidores.length === 0) {
            return {
                status: 404,
                dados: {
                    mensagem:
                        "Servidor não encontrado ou fora do seu escopo."
                }
            };
        }

        const servidor = servidores[0];

        const modo = simulacao
            ? "simulacao"
            : "operacional";

        // Buscar referência temporal compartilhada

        const referencias =
            await preditivaModel.buscarReferenciaTemporal(
                idServidor,
                contexto,
                simulacao
            );

        const dataReferencia =
            referencias[0]?.data_referencia || null;

        const analises = {};

        // Executar análise de todas as métricas

        for (const chaveMetrica of Object.keys(METRICAS)) {

            if (dataReferencia === null) {
                analises[chaveMetrica] = {
                    disponivel: false,

                    mensagem:
                        "Nenhum registro histórico encontrado.",

                    modo: modo,

                    servidor: servidor,

                    metrica: {
                        chave: chaveMetrica,
                        ...METRICAS[chaveMetrica]
                    },

                    historico: [],
                    previsao: []
                };

                continue;
            }

            analises[chaveMetrica] =
                await processarAnalise(
                    servidor,
                    chaveMetrica,
                    contexto,
                    horizonteHoras,
                    simulacao,
                    dataReferencia
                );
        }

        // Consolidar resultados

        const resultados = Object.values(analises);

        const disponiveis = resultados.filter(
            analise => analise.disponivel
        );

        const resumo = {
            totalMetricas: resultados.length,

            metricasDisponiveis: disponiveis.length,

            metricasIndisponiveis:
                resultados.length - disponiveis.length,

            statusAtual: {
                normal: 0,
                moderado: 0,
                critico: 0
            },

            statusPrevisto: {
                normal: 0,
                moderado: 0,
                critico: 0
            },

            diagnosticos: {
                normal: 0,
                moderado: 0,
                critico: 0
            },

            metricasComBaixoAjuste: 0,

            metricasComHistoricoIncompleto: 0,

            metricasComOcorrenciasCriticas: 0,

            metricasComExtrapolacao: 0
        };

        for (const analise of disponiveis) {

            const indicadores = analise.indicadores;

            const statusAtual =
                indicadores.statusAtual;

            const statusPrevisto =
                indicadores.statusPrevisto;

            const nivelDiagnostico =
                analise.diagnostico.nivel;

            if (statusAtual in resumo.statusAtual) {
                resumo.statusAtual[statusAtual]++;
            }

            if (statusPrevisto in resumo.statusPrevisto) {
                resumo.statusPrevisto[statusPrevisto]++;
            }

            if (nivelDiagnostico in resumo.diagnosticos) {
                resumo.diagnosticos[nivelDiagnostico]++;
            }

            if (
                indicadores.r2 === null ||
                indicadores.r2 < 0.3
            ) {
                resumo.metricasComBaixoAjuste++;
            }

            if (
                analise.qualidadeHistorico.historicoIncompleto
            ) {
                resumo.metricasComHistoricoIncompleto++;
            }

            if (indicadores.coletasCriticas > 0) {
                resumo.metricasComOcorrenciasCriticas++;
            }

            if (indicadores.extrapolacao) {
                resumo.metricasComExtrapolacao++;
            }
        }

        // Definir situação consolidada
    // Retornar relatório consolidado



        let nivelGeral;

        if (disponiveis.length === 0) {

            nivelGeral = "indisponivel";

        } else if (resumo.diagnosticos.critico > 0) {

            nivelGeral = "critico";

        } else if (
            resumo.diagnosticos.moderado > 0 ||
            resumo.metricasIndisponiveis > 0 ||
            resumo.metricasComOcorrenciasCriticas > 0 ||
            resumo.metricasComHistoricoIncompleto > 0
        ) {

            nivelGeral = "moderado";

        } else {

            nivelGeral = "normal";
        }

        resumo.nivelGeral = nivelGeral;


        // Retornar relatório consolidado

        return {
            status: 200,

            dados: {
                disponivel: disponiveis.length > 0,

                servidor: servidor,

                modo: modo,

                horizonteHoras: horizonteHoras,

                janelaHistoricaHoras: 24,

                dataReferencia: dataReferencia
                    ? new Date(dataReferencia).toISOString()
                    : null,

                resumo: resumo,

                analises: analises
            }
        };
    }

// ========================================
// ENDPOINT DE ANÁLISE CONSOLIDADA
// ========================================

async function analisarConsolidado(req, res) {

    try {

        const resultado =
            await processarConsolidado(req);

        return res
            .status(resultado.status)
            .json(resultado.dados);

    } catch (erro) {

        console.error(
            "Erro ao executar análise consolidada:",
            erro
        );

        return res.status(500).json({
            mensagem:
                "Erro ao executar análise consolidada."
        });
    }
}


// ========================================
// GERAR RELATÓRIO PDF
// ========================================

async function gerarRelatorio(req, res) {

    try {

        const resultado =
            await processarConsolidado(req);

        if (resultado.status !== 200) {

            return res
                .status(resultado.status)
                .json(resultado.dados);
        }

        const dados = resultado.dados;

        if (!dados.disponivel) {

            return res.status(422).json({
                mensagem:
                    "Não existem métricas disponíveis para gerar o relatório."
            });
        }

        const relatorio =
            await relatorioService.gerarRelatorio(
                dados
            );

        res.setHeader(
            "Content-Type",
            "application/pdf"
        );

        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${relatorio.nomeArquivo}"`
        );

        res.setHeader(
            "Content-Length",
            relatorio.tamanhoBytes
        );

        res.setHeader(
            "Cache-Control",
            "no-store"
        );

        return res
            .status(200)
            .send(relatorio.pdf);

    } catch (erro) {

        console.error(
            "Erro ao gerar relatório:",
            erro.name
        );

        if (
            erro instanceof
            relatorioService.ErroServicoRelatorio
        ) {

            return res.status(erro.status).json({
                mensagem: erro.message
            });
        }

        return res.status(500).json({
            mensagem:
                "Erro interno ao gerar relatório."
        });
    }
}


// ========================================
// ENVIAR RELATÓRIO POR E-MAIL
// ========================================

async function enviarRelatorio(req, res) {

    try {

        const contexto = req.usuarioContexto;

        // Validar contexto do usuário

        if (!contexto || !contexto.id) {

            return res.status(401).json({
                mensagem:
                    "Usuário não autenticado."
            });
        }

        // Recuperar informações do cadastro

        const destinatario = String(
            contexto.email || ""
        ).trim();

        const nomeUsuario = String(
            contexto.nome || ""
        ).trim();

        // Validar endereço de e-mail

        if (
            !destinatario ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destinatario)
        ) {

            return res.status(422).json({
                mensagem:
                    "O usuário não possui um e-mail válido cadastrado."
            });
        }

        // Validar nome do destinatário

        if (!nomeUsuario) {

            return res.status(422).json({
                mensagem:
                    "O usuário não possui um nome válido cadastrado."
            });
        }

        // Executar análise consolidada

        const resultado =
            await processarConsolidado(req);

        // Verificar erros de validação e escopo

        if (resultado.status !== 200) {

            return res
                .status(resultado.status)
                .json(resultado.dados);
        }

        const dados = resultado.dados;

        // Verificar disponibilidade das métricas

        if (!dados.disponivel) {

            return res.status(422).json({
                mensagem:
                    "Não existem métricas disponíveis para gerar o relatório."
            });
        }

        // Encaminhar solicitação ao Python

        const envio =
            await relatorioService.enviarRelatorio(
                dados,
                destinatario,
                nomeUsuario
            );

        // Retornar confirmação

        return res.status(200).json({

            sucesso: true,

            mensagem:
                "Relatório aceito pelo servidor de e-mail.",

            destinatario: destinatario,

            servidor: dados.servidor.id,

            arquivo: envio.arquivo,

            tamanhoBytes: envio.tamanhoBytes,

            modo: dados.modo,

            horizonteHoras: dados.horizonteHoras,

            nivelGeral: dados.resumo.nivelGeral
        });

    } catch (erro) {

        console.error(
            "Erro ao enviar relatório:",
            erro.name
        );

        if (
            erro instanceof
            relatorioService.ErroServicoRelatorio
        ) {

            return res.status(erro.status).json({
                sucesso: false,
                mensagem: erro.message
            });
        }

        return res.status(500).json({
            sucesso: false,
            mensagem:
                "Erro interno ao enviar relatório."
        });
    }
}




// ========================================
// GERAR DIAGNÓSTICO
// ========================================

function gerarDiagnostico(
    metrica,
    chaveMetrica,
    valorAtual,
    previsaoFinal,
    tendencia,
    tempoAteLimite,
    r2,
    extrapolacao = false
) {
    const statusAtual = classificarMetrica(
        chaveMetrica,
        valorAtual
    );

    const statusPrevisto = classificarMetrica(
        chaveMetrica,
        previsaoFinal.valor
    );

    const baixoAjuste =
        r2 === null || r2 < 0.3;

    const riscoPrevisto =
        statusPrevisto === "critico" ||
        tempoAteLimite.situacao === "limite_previsto" ||
        tempoAteLimite.situacao ===
            "modelo_inicia_em_regiao_critica";

    const recomendacoes = {

        cpu:
            "Investigar processos com alto consumo de CPU e avaliar a distribuição da carga.",

        temperatura:
            "Verificar o sistema de refrigeração e a carga de processamento.",

        ram:
            "Investigar processos com alto consumo de memória e avaliar a capacidade disponível.",

        discoUso:
            "Verificar arquivos temporários, logs e a necessidade de expansão do armazenamento.",

        discoDisponivel:
            "Avaliar a liberação de espaço e a expansão da capacidade de armazenamento.",

        latencia:
            "Investigar congestionamentos, perda de pacotes e condições da infraestrutura de rede."
    };

    const avisos = [];

    if (baixoAjuste) {
        avisos.push(
            "A regressão linear apresenta baixa capacidade explicativa."
        );
    }

    if (extrapolacao) {
        avisos.push(
            "A projeção ultrapassou os limites físicos da métrica."
        );
    }

    // Prioridade 1: condição crítica observada

    if (statusAtual === "critico") {
        return {
            nivel: "critico",

            titulo: "Limite crítico ultrapassado",

            mensagem:
                "A última coleta disponível apresenta uma condição crítica.",

            recomendacao:
                recomendacoes[chaveMetrica],

            avisos: avisos
        };
    }

    // Prioridade 2: risco crítico previsto

    if (riscoPrevisto) {
        return {
            nivel: baixoAjuste || extrapolacao
                ? "moderado"
                : "critico",

            titulo: baixoAjuste || extrapolacao
                ? "Possível risco crítico com previsão limitada"
                : "Risco de condição crítica",

            mensagem:
                "O modelo indica possibilidade de atingir ou ultrapassar o limite crítico. A projeção não representa uma garantia de ocorrência.",

            recomendacao:
                recomendacoes[chaveMetrica],

            avisos: avisos
        };
    }

    // Prioridade 3: baixo ajuste matemático

    if (baixoAjuste) {
        return {
            nivel: "moderado",

            titulo: "Baixa capacidade explicativa do modelo",

            mensagem:
                "A regressão linear não representa adequadamente a variabilidade dos dados históricos. A previsão deve ser interpretada com cautela.",

            recomendacao:
                "Ampliar o histórico de coletas e avaliar outros modelos de previsão.",

            avisos: avisos
        };
    }

    // Prioridade 4: extrapolação

    if (extrapolacao) {
        return {
            nivel: "moderado",

            titulo: "Extrapolação fora dos limites físicos",

            mensagem:
                "O modelo linear ultrapassou os limites físicos da métrica.",

            recomendacao:
                "Reduzir o horizonte de previsão e avaliar um histórico mais representativo.",

            avisos: avisos
        };
    }

    // Prioridade 5: condição moderada

    if (
        statusAtual === "moderado" ||
        statusPrevisto === "moderado"
    ) {
        return {
            nivel: "moderado",

            titulo: "Atenção ao comportamento da métrica",

            mensagem:
                "O valor observado ou previsto encontra-se na faixa moderada.",

            recomendacao:
                recomendacoes[chaveMetrica],

            avisos: avisos
        };
    }

    // Condição normal

    return {
        nivel: "normal",

        titulo: "Comportamento dentro dos limites",

        mensagem:
            "O modelo não indica condição crítica no horizonte selecionado.",

        recomendacao:
            "Manter o monitoramento e acompanhar novas coletas.",

        avisos: avisos
    };
}


module.exports = {
    listarServidores,
    listarMetricas,
    analisar,
    analisarConsolidado,
    gerarRelatorio,
    enviarRelatorio
};