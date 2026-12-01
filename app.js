// var ambiente_processo = 'producao';
var ambiente_processo = 'desenvolvimento';
// var ambiente_processo = 'producao';
var ambiente_processo = 'desenvolvimento';

var caminho_env = ambiente_processo === 'producao' ? '.env' : '.env.dev';
// Acima, temos o uso do operador ternário para definir o caminho do arquivo .env
// A sintaxe do operador ternário é: condição ? valor_se_verdadeiro : valor_se_falso

var path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, caminho_env) });

var express = require("express");
var cors = require("cors");
var PORTA_APP = process.env.APP_PORT;
var HOST_APP = process.env.APP_HOST;

var app = express();

var indexRouter = require("./src/routes/index");
var usuarioRouter = require("./src/routes/usuarios");
var empresasRouter = require("./src/routes/empresas");
var concessionariaRouter = require("./src/routes/concessionaria");
var servidoresRouter = require("./src/routes/servidores");
var termometroRouter = require("./src/routes/termometro");
var alyRouter = require("./src/routes/alyRoute");
var chamadosRouter = require("./src/routes/chamados");
var monitoramentoRouter = require("./src/routes/monitoramento");
var diagnosticoRouter = require("./src/routes/diagnosticos");

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, "public")));

app.use(cors());

var paginas = {
    "/": "index.html",
    "/login": "login.html",
    "/cadastro": "cadastro-empresa.html",
    "/cadastro-concessionaria": "cadastro-concessionaria.html",
    "/cadastro-servidor": "cadastro-servidor.html",
    "/cadastro-empresa": "cadastro-empresa.html",
    "/cadastro-usuario": "cadastro-usuario.html",
    "/overview": "overview.html",
    "/overview-gestor": "dashboard-executiva.html",
    "/dashboard-executiva": "dashboard-executiva.html",
    "/dashboard": "dashboard.html",
    "/dashboardMelissa": "dashboardMelissa.html",
    "/diagnostico": "diagnostico.html",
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
app.use("/concessionarias", concessionariaRouter);
app.use("/servidores", servidoresRouter);
app.use("/chamados", chamadosRouter);
app.use("/monitoramento", monitoramentoRouter);
app.use("/diagnosticos", diagnosticoRouter);
app.use("/termometro", termometroRouter);
app.use("/api/aly", alyRouter);
app.use("/api/rede", alyRouter);
app.listen(PORTA_APP, function () {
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
