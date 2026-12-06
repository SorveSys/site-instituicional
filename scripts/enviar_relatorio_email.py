import base64
import json
import os
import re
import smtplib
import socket
import ssl
import sys
from email.message import EmailMessage
from email.utils import formataddr, parseaddr

from pdf_relatorio import gerar_relatorio_pdf


def texto_seguro(valor, limite=180):
    return str(valor or "—").replace("\r", " ").replace("\n", " ").strip()[:limite]


def pdf_escape(texto):
    dados = texto.encode("cp1252", errors="replace")
    return dados.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")


def criar_pdf(relatorio):
    linhas = [
        (18, "Relatório de monitoramento dos servidores"),
        (10, f"Servidor: {texto_seguro(relatorio.get('servidor'))}"),
        (10, f"Período: {texto_seguro(relatorio.get('periodo'))}"),
        (10, f"Atualizado: {texto_seguro(relatorio.get('atualizado'))}"),
        (12, "Indicadores"),
    ]
    indicadores = relatorio.get("indicadores", [])
    if isinstance(indicadores, list):
        for item in indicadores[:8]:
            if not isinstance(item, dict):
                continue
            linhas.append((10, f"{texto_seguro(item.get('titulo'), 100)}: {texto_seguro(item.get('valor'), 80)}{texto_seguro(item.get('unidade'), 20)}"))

    linhas.append((12, "Servidores monitorados"))
    servidores = relatorio.get("servidores", [])
    if isinstance(servidores, list):
        for item in servidores[:40]:
            if not isinstance(item, dict):
                continue
            linhas.append((10, f"{texto_seguro(item.get('host'), 80)} | Temperatura: {texto_seguro(item.get('temperatura'), 30)} °C | CPU: {texto_seguro(item.get('cpu'), 30)}% | Status: {texto_seguro(item.get('status'), 50)}"))

    linhas_paginadas = []
    for tamanho, linha in linhas:
        largura = 82 if tamanho >= 12 else 105
        partes = textwrap.wrap(linha, width=largura, break_long_words=True) or [""]
        linhas_paginadas.extend((tamanho, parte) for parte in partes)

    paginas = []
    pagina = []
    y = 790
    for tamanho, linha in linhas_paginadas:
        if y < 55:
            paginas.append(pagina)
            pagina = []
            y = 790
        pagina.append((tamanho, y, linha))
        y -= 20 if tamanho >= 12 else 15
    paginas.append(pagina)

    objetos = [None, b"<< /Type /Catalog /Pages 2 0 R >>", None]
    ids_paginas = []
    for indice, conteudo_pagina in enumerate(paginas):
        id_pagina = 3 + indice * 2
        id_stream = id_pagina + 1
        ids_paginas.append(id_pagina)
        comandos = []
        for tamanho, posicao_y, linha in conteudo_pagina:
            comandos.append(
                b"BT /F1 " + str(tamanho).encode("ascii") + b" Tf 50 " +
                str(posicao_y).encode("ascii") + b" Td (" + pdf_escape(linha) + b") Tj ET"
            )
        comandos.append(
            b"BT /F1 9 Tf 510 25 Td (Pagina " + str(indice + 1).encode("ascii") +
            b" de " + str(len(paginas)).encode("ascii") + b") Tj ET"
        )
        stream = b"\n".join(comandos)
        while len(objetos) <= id_stream:
            objetos.append(None)
        objetos[id_stream] = b"<< /Length " + str(len(stream)).encode("ascii") + b" >>\nstream\n" + stream + b"\nendstream"
        objetos[id_pagina] = (
            b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] "
            b"/Resources << /Font << /F1 " + str(3 + len(paginas) * 2).encode("ascii") +
            b" 0 R >> >> /Contents " + str(id_stream).encode("ascii") + b" 0 R >>"
        )

    id_fonte = 3 + len(paginas) * 2
    while len(objetos) <= id_fonte:
        objetos.append(None)
    objetos[2] = (
        b"<< /Type /Pages /Kids [" + b" ".join(str(i).encode("ascii") + b" 0 R" for i in ids_paginas) +
        b"] /Count " + str(len(ids_paginas)).encode("ascii") + b" >>"
    )
    objetos[id_fonte] = b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"

    saida = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = [0]
    for numero, objeto in enumerate(objetos[1:], start=1):
        offsets.append(len(saida))
        saida.extend(f"{numero} 0 obj\n".encode("ascii"))
        saida.extend(objeto)
        saida.extend(b"\nendobj\n")
    inicio_xref = len(saida)
    saida.extend(f"xref\n0 {len(objetos)}\n".encode("ascii"))
    saida.extend(b"0000000000 65535 f \n")
    for deslocamento in offsets[1:]:
        saida.extend(f"{deslocamento:010d} 00000 n \n".encode("ascii"))
    saida.extend(
        f"trailer\n<< /Size {len(objetos)} /Root 1 0 R >>\nstartxref\n{inicio_xref}\n%%EOF\n".encode("ascii")
    )
    return bytes(saida)


def main():
    relatorio = json.load(sys.stdin)
    pdf = gerar_relatorio_pdf(relatorio)
    if relatorio.get("acao") == "download":
        print(json.dumps({"ok": True, "pdfBase64": base64.b64encode(pdf).decode("ascii")}))
        return

    destinatario = texto_seguro(relatorio.get("destinatario"), 254)
    host = os.environ.get("SMTP_HOST")
    usuario = os.environ.get("SMTP_USER")
    senha = re.sub(r"\s+", "", os.environ.get("SMTP_PASS", ""))
    remetente_config = os.environ.get("SMTP_FROM") or usuario or ""
    nome_config, remetente = parseaddr(remetente_config)
    nome_remetente = nome_config or "Monitoramento de Servidores"
    seguranca = os.environ.get("SMTP_SECURE", "false").strip().lower()
    porta = int(os.environ.get("SMTP_PORT", "587"))
    usar_ssl = seguranca in ("true", "1", "yes", "ssl", "smtps")

    if not host or not usuario or not senha or not remetente:
        raise ValueError("Configure SMTP_HOST, SMTP_USER, SMTP_PASS e SMTP_FROM no arquivo de segredos.")
    if seguranca not in ("true", "false", "1", "0", "yes", "no", "ssl", "smtps", "starttls", "tls"):
        raise ValueError("SMTP_SECURE deve ser um booleano ou indicar ssl/starttls.")
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", destinatario):
        raise ValueError("Não encontrei um email válido na sessão do usuário.")
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", remetente):
        raise ValueError("Confira SMTP_FROM.")

    servidor = texto_seguro(relatorio.get("servidor"), 100)
    periodo = texto_seguro(relatorio.get("periodo"), 30)
    mensagem = EmailMessage()
    mensagem["Subject"] = f"Relatório da dashboard - {servidor} ({periodo})"
    mensagem["From"] = formataddr((nome_remetente, remetente))
    mensagem["To"] = destinatario
    mensagem.set_content("Segue em anexo o relatório PDF da dashboard de monitoramento.")
    mensagem.add_attachment(pdf, maintype="application", subtype="pdf", filename="relatorio-monitoramento.pdf")

    contexto = ssl.create_default_context()
    etapa = "conexão"
    try:
        if usar_ssl:
            with smtplib.SMTP_SSL(host, porta, timeout=20, context=contexto) as cliente:
                etapa = "autenticação"
                cliente.login(usuario, senha)
                etapa = "envio da mensagem"
                cliente.send_message(mensagem)
        else:
            with smtplib.SMTP(host, porta, timeout=20) as cliente:
                cliente.ehlo()
                etapa = "negociação STARTTLS"
                cliente.starttls(context=contexto)
                cliente.ehlo()
                etapa = "autenticação"
                cliente.login(usuario, senha)
                etapa = "envio da mensagem"
                cliente.send_message(mensagem)
    except smtplib.SMTPServerDisconnected as erro:
        raise ValueError(f"O servidor SMTP encerrou a conexão durante {etapa}. Confira a porta, o modo de segurança e a rede de saída.") from erro
    except (smtplib.SMTPException, socket.timeout, OSError) as erro:
        raise ValueError(f"Falha no envio SMTP: {erro}") from erro

    print(json.dumps({"ok": True}))


if __name__ == "__main__":
    try:
        main()
    except Exception as erro:
        print(json.dumps({"ok": False, "erro": str(erro)}, ensure_ascii=False))
        sys.exit(1)
