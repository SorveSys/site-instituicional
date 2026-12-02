
const ENDPOINTS = {
    gerar: "/relatorios/gerar",
    enviar: "/relatorios/enviar"
};


// ========================================
// ERRO PERSONALIZADO
// ========================================

class ErroServicoRelatorio extends Error {

    constructor(mensagem, status = 502) {
        super(mensagem);

        this.name = "ErroServicoRelatorio";
        this.status = status;
    }
}


// ========================================
// CONFIGURAÇÕES DO MICROSSERVIÇO
// ========================================

function carregarConfiguracoes() {

    const url = process.env.RELATORIOS_API_URL;

    const chave = process.env.RELATORIOS_API_KEY;

    const timeout = Number(
        process.env.RELATORIOS_API_TIMEOUT || 120000
    );

    if (!url || !chave) {

        throw new ErroServicoRelatorio(
            "Microsserviço de relatórios não configurado.",
            503
        );
    }

    if (
        !Number.isFinite(timeout) ||
        timeout <= 0
    ) {

        throw new ErroServicoRelatorio(
            "Timeout do microsserviço inválido.",
            503
        );
    }

    return {
        url: url.replace(/\/+$/, ""),
        chave,
        timeout
    };
}


// ========================================
// COMUNICAÇÃO HTTP COM O PYTHON
// ========================================

async function requisitar(endpoint, payload) {

    const configuracoes = carregarConfiguracoes();

    try {

        const resposta = await fetch(
            `${configuracoes.url}${endpoint}`,
            {
                method: "POST",

                headers: {
                    "Content-Type": "application/json",

                    "X-API-Key":
                        configuracoes.chave
                },

                body: JSON.stringify(payload),

                signal: AbortSignal.timeout(
                    configuracoes.timeout
                ),

                redirect: "error"
            }
        );

        if (!resposta.ok) {

            console.error(
                "Microsserviço retornou HTTP:",
                resposta.status
            );

            throw new ErroServicoRelatorio(
                "O microsserviço não conseguiu processar o relatório.",
                502
            );
        }

        const tipoConteudo =
            resposta.headers.get("content-type") || "";

        const disposicao =
            resposta.headers.get("content-disposition");

        // Consumir a resposta dentro do try/catch,
        // mantendo o tratamento de timeout.

        const conteudo = Buffer.from(
            await resposta.arrayBuffer()
        );

        return {
            conteudo,
            tipoConteudo,
            disposicao
        };

    } catch (erro) {

        if (erro instanceof ErroServicoRelatorio) {
            throw erro;
        }

        if (
            erro.name === "TimeoutError" ||
            erro.name === "AbortError"
        ) {

            throw new ErroServicoRelatorio(
                "O microsserviço excedeu o tempo limite.",
                504
            );
        }

        console.error(
            "Falha na comunicação com o Python:",
            erro.name
        );

        throw new ErroServicoRelatorio(
            "Não foi possível conectar ao microsserviço de relatórios.",
            502
        );
    }
}


// ========================================
// GERAR RELATÓRIO PDF
// ========================================

async function gerarRelatorio(dados) {

    const resposta = await requisitar(
        ENDPOINTS.gerar,
        {
            dados: dados
        }
    );

    if (
        !resposta.tipoConteudo.includes(
            "application/pdf"
        )
    ) {

        throw new ErroServicoRelatorio(
            "O microsserviço não retornou um PDF válido."
        );
    }

    const pdf = resposta.conteudo;

    const assinatura = pdf
        .subarray(0, 5)
        .toString("ascii");

    if (assinatura !== "%PDF-") {

        throw new ErroServicoRelatorio(
            "O arquivo recebido não possui uma assinatura PDF válida."
        );
    }

    let nomeArquivo =
        `SorveSys_Relatorio_Servidor_${dados.servidor.id}.pdf`;

    const correspondencia =
        resposta.disposicao?.match(
            /filename="([A-Za-z0-9_.-]+\.pdf)"/i
        );

    if (correspondencia) {
        nomeArquivo = correspondencia[1];
    }

    return {
        pdf,
        nomeArquivo,
        tamanhoBytes: pdf.length
    };
}


// ========================================
// ENVIAR RELATÓRIO POR E-MAIL
// ========================================

async function enviarRelatorio(
    dados,
    destinatario,
    nomeUsuario
) {

    const resposta = await requisitar(
        ENDPOINTS.enviar,
        {
            destinatario: destinatario,

            nome_usuario: nomeUsuario,

            dados: dados
        }
    );

    let resultado;

    try {

        resultado = JSON.parse(
            resposta.conteudo.toString("utf-8")
        );

    } catch {

        throw new ErroServicoRelatorio(
            "Resposta inválida do microsserviço de relatórios."
        );
    }

    if (resultado?.sucesso !== true) {

        throw new ErroServicoRelatorio(
            "O microsserviço não confirmou o envio do relatório."
        );
    }

    return resultado;
}


// ========================================
// EXPORTAÇÕES
// ========================================

module.exports = {
    gerarRelatorio,
    enviarRelatorio,
    ErroServicoRelatorio
};
