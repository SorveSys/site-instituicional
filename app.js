// var ambiente_processo = 'producao';
var ambiente_processo = 'desenvolvimento';
// var ambiente_processo = 'producao';
var ambiente_processo = 'desenvolvimento';

var caminho_env = ambiente_processo === 'producao' ? '.env' : '.env.dev';
// Acima, temos o uso do operador ternário para definir o caminho do arquivo .env
// A sintaxe do operador ternário é: condição ? valor_se_verdadeiro : valor_se_falso

var path = require("path");
var { spawn } = require("child_process");
require("dotenv").config({ path: path.resolve(__dirname, caminho_env) });
require("dotenv").config({ path: path.resolve(__dirname, ".env.secrets"), override: true });

var express = require("express");
var cors = require("cors");
var PORTA_APP = process.env.APP_PORT;
var HOST_APP = process.env.APP_HOST;

var app = express();

var indexRouter = require("./src/routes/index");
var usuarioRouter = require("./src/routes/usuarios");
var empresasRouter = require("./src/routes/empresas");
var servidoresRouter = require("./src/routes/servidores");
var termometroRouter = require("./src/routes/termometro");

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, "public")));

app.use(cors());

var paginas = {
    "/": "index.html",
    "/login": "login.html",
    "/cadastro": "cadastro-empresa.html",
    "/cadastro-servidor": "cadastro-servidor.html",
    "/cadastro-empresa": "cadastro-empresa.html",
    "/cadastro-usuario": "cadastro-usuario.html",
    "/overview": "overview.html",
    "/dashboard": "dashboard.html",
    "/dashboard-termometro": "dashboard-termometro.html",
    "/monitoramento-danilo": "dashboard-termometro.html",
};

Object.keys(paginas).forEach(function (rota) {
    app.get(rota, function (req, res) {
        res.sendFile(path.join(__dirname, "public", paginas[rota]));
    });
});

app.use("/", indexRouter);
app.use("/usuarios", usuarioRouter);
app.use("/empresas", empresasRouter);
app.use("/servidores", servidoresRouter);
app.use("/termometro", termometroRouter);

app.post("/termometro/relatorio-email", function (req, res) {
    var python = process.env.PYTHON_EXECUTABLE || (process.platform === "win32" ? "py" : "python3");
    var script = path.join(__dirname, "scripts", "enviar_relatorio_email.py");
    var processo = spawn(python, [script], { env: process.env });
    var stdout = "";
    var stderr = "";
    var finalizado = false;

    processo.stdout.setEncoding("utf8").on("data", chunk => { stdout += chunk; });
    processo.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
    processo.on("error", erro => {
        if (finalizado) return;
        finalizado = true;
        console.error("Falha ao iniciar o serviço Python de email:", erro.message);
        res.status(500).json({ erro: "Não foi possível iniciar o serviço Python. Verifique se o Python está instalado." });
    });
    processo.on("close", codigo => {
        if (finalizado) return;
        finalizado = true;
        var resultado;
        try { resultado = JSON.parse(stdout); } catch (_) { resultado = null; }
        if (codigo === 0 && resultado && resultado.ok) {
            return res.json({ ok: true, mensagem: "Relatório enviado por email." });
        }
        console.error("Falha ao enviar relatório por email:", stderr || (resultado && resultado.erro) || "erro desconhecido");
        res.status(502).json({ erro: (resultado && resultado.erro) || "Falha ao enviar relatório por email." });
    });

    processo.stdin.end(JSON.stringify(req.body || {}));
});

app.post("/termometro/relatorio-download", function (req, res) {
    var python = process.env.PYTHON_EXECUTABLE || (process.platform === "win32" ? "py" : "python3");
    var script = path.join(__dirname, "scripts", "enviar_relatorio_email.py");
    var processo = spawn(python, [script], { env: process.env });
    var stdout = "";
    var stderr = "";
    var finalizado = false;

    processo.stdout.setEncoding("utf8").on("data", chunk => { stdout += chunk; });
    processo.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
    processo.on("error", erro => {
        if (finalizado) return;
        finalizado = true;
        console.error("Falha ao iniciar o serviço Python para gerar o PDF:", erro.message);
        res.status(500).json({ erro: "Não foi possível iniciar o serviço Python." });
    });
    processo.on("close", codigo => {
        if (finalizado) return;
        finalizado = true;
        var resultado;
        try { resultado = JSON.parse(stdout); } catch (_) { resultado = null; }
        if (codigo !== 0 || !resultado || !resultado.ok || !resultado.pdfBase64) {
            console.error("Falha ao gerar PDF:", stderr || (resultado && resultado.erro) || "erro desconhecido");
            return res.status(500).json({ erro: (resultado && resultado.erro) || "Falha ao gerar PDF." });
        }
        res.set({
            "Content-Type": "application/pdf",
            "Content-Disposition": "attachment; filename=relatorio-monitoramento.pdf"
        });
        res.send(Buffer.from(resultado.pdfBase64, "base64"));
    });

    processo.stdin.end(JSON.stringify(Object.assign({}, req.body || {}, { acao: "download" })));
});

app.listen(PORTA_APP, "0.0.0.0", function () {
    console.log(`
    ##   ##  ######   #####             ####       ##     ######     ##              ##  ##    ####    ######  
    ##   ##  ##       ##  ##            ## ##     ####      ##      ####             ##  ##     ##         ##  
    ##   ##  ##       ##  ##            ##  ##   ##  ##     ##     ##  ##            ##  ##     ##        ##   
    ## # ##  ####     #####    ######   ##  ##   ######     ##     ######   ######   ##  ##     ##       ##    
    #######  ##       ##  ##            ##  ##   ##  ##     ##     ##  ##            ##  ##     ##      ##     
    ### ###  ##       ##  ##            ## ##    ##  ##     ##     ##  ##             ####      ##     ##      
    ##   ##  ######   #####             ####     ##  ##     ##     ##  ##              ##      ####    ######  
    \n\n\n                                                                                                 
    Servidor do seu site já está rodando! Acesse o caminho a seguir para visualizar .: http://${HOST_APP}:${PORTA_APP} :. \n\n
    Você está rodando sua aplicação em ambiente de .:${process.env.AMBIENTE_PROCESSO}:. \n\n
    \tSe .:desenvolvimento:. você está se conectando ao banco local. \n
    \tSe .:producao:. você está se conectando ao banco remoto. \n\n
    \t\tPara alterar o ambiente, comente ou descomente as linhas 1 ou 2 no arquivo 'app.js'\n\n`);
});
