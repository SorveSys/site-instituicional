"""
SorveSys - Raio-X de Conectividade
Gera o relatorio consolidado em PDF (Python) e permite:
  - modo=local : salva o PDF em relatorios/ e retorna o caminho para download
  - modo=slack : salva o PDF e envia para o Slack (via SLACK_BOT_TOKEN + SLACK_CHANNEL_ID ou SLACK_WEBHOOK_URL)
"""

import argparse
import json
import os
import sys
import tempfile
import urllib.parse
import urllib.request
from datetime import datetime, timedelta
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.dates as mdates
import matplotlib.pyplot as plt
import mysql.connector
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

try:
    from dotenv import load_dotenv
except ImportError:
    load_dotenv = None


SLA_META_PCT = 99.5
LIMITE_CRITICO_LATENCIA_MS = 20.0

COR_PRIMARIA = colors.HexColor("#0F172A")
COR_VERDE = colors.HexColor("#16A34A")
COR_VERMELHO = colors.HexColor("#DC2626")
COR_FUNDO_CARD = colors.HexColor("#F8FAFC")
COR_BORDA = colors.HexColor("#CBD5E1")
COR_TEXTO_SUAVE = colors.HexColor("#475569")


def carregar_env_projeto() -> None:
    raiz = Path(__file__).resolve().parent.parent
    for nome in (".env", ".env.dev"):
        caminho = raiz / nome
        if not caminho.exists():
            continue
        if load_dotenv is not None:
            load_dotenv(caminho, override=False)
        else:
            for linha in caminho.read_text(encoding="utf-8", errors="ignore").splitlines():
                linha = linha.strip()
                if not linha or linha.startswith("#") or "=" not in linha:
                    continue
                chave, valor = linha.split("=", 1)
                chave = chave.strip()
                valor = valor.strip().strip('"').strip("'")
                if chave and chave not in os.environ:
                    os.environ[chave] = valor


def formatar_cnpj(cnpj: str) -> str:
    digitos = "".join(c for c in (cnpj or "") if c.isdigit())
    if len(digitos) != 14:
        return cnpj or "-"
    return f"{digitos[:2]}.{digitos[2:5]}.{digitos[5:8]}/{digitos[8:12]}-{digitos[12:]}"


def status_texto(status_num) -> str:
    if status_num is None:
        return "Sem dados"
    val = float(status_num)
    if val >= 3.0:
        return "Critico"
    if val >= 2.0:
        return "Alerta"
    return "Operacional"


def conectar_banco():
    return mysql.connector.connect(
        host=os.getenv("DB_HOST", "localhost"),
        port=int(os.getenv("DB_PORT", "3306")),
        database=os.getenv("DB_DATABASE") or os.getenv("DB_NAME", "sorvesys_db"),
        user=os.getenv("DB_USER", "root"),
        password=os.getenv("DB_PASSWORD") or os.getenv("DB_PASS", "39836616"),
    )


def resolver_empresa_id(cursor, empresa_id, fk_config) -> int:
    if empresa_id:
        return int(empresa_id)
    if fk_config:
        cursor.execute(
            """
            SELECT c.fk_empresa
            FROM config cfg
            JOIN servidor s ON s.id = cfg.fk_servidor
            JOIN concessionaria c ON c.id = s.fk_concessionaria
            WHERE cfg.id = %s
            LIMIT 1
            """,
            (int(fk_config),),
        )
        row = cursor.fetchone()
        if row and row["fk_empresa"]:
            return int(row["fk_empresa"])
    cursor.execute("SELECT id FROM empresa ORDER BY id ASC LIMIT 1")
    row = cursor.fetchone()
    if not row:
        raise ValueError("Nenhuma empresa cadastrada no banco.")
    return int(row["id"])


def carregar_dados_banco(empresa_id, fk_config, horas: int) -> dict:
    conn = conectar_banco()
    fim = datetime.now()
    inicio = fim - timedelta(hours=horas)

    try:
        cursor = conn.cursor(dictionary=True)
        emp_id = resolver_empresa_id(cursor, empresa_id, fk_config)

        cursor.execute(
            "SELECT id, nome_fantasia, cnpj, razao_social FROM empresa WHERE id = %s",
            (emp_id,),
        )
        empresa = cursor.fetchone()
        if not empresa:
            raise ValueError(f"Empresa id={emp_id} nao encontrada.")

        cursor.execute(
            """
            SELECT
                s.id AS servidor_id,
                c.nome_praca,
                c.rodovia,
                c.km,
                s.tipo AS tipo_servidor,
                s.ip,
                ROUND(AVG(CASE WHEN rm.fk_metrica = 7 THEN rm.valor END) * 100, 2) AS disponibilidade_pct,
                ROUND(AVG(CASE WHEN rm.fk_metrica = 6 THEN rm.valor END), 2) AS latencia_media,
                ROUND(MAX(CASE WHEN rm.fk_metrica = 6 THEN rm.valor END), 2) AS latencia_max,
                ROUND(AVG(CASE WHEN rm.fk_metrica = 9 THEN rm.valor END), 2) AS perda_media,
                ROUND(MAX(CASE WHEN rm.fk_metrica = 9 THEN rm.valor END), 2) AS perda_max,
                (
                    SELECT rm2.valor
                    FROM registro_monitoramento rm2
                    JOIN config cfg2 ON cfg2.id = rm2.fk_config
                    WHERE cfg2.fk_servidor = s.id AND rm2.fk_metrica = 8
                    ORDER BY rm2.dt_hora DESC, rm2.id DESC
                    LIMIT 1
                ) AS status_atual
            FROM servidor s
            JOIN concessionaria c ON c.id = s.fk_concessionaria
            LEFT JOIN config cfg ON cfg.fk_servidor = s.id AND cfg.fk_componente = 4
            LEFT JOIN registro_monitoramento rm
                ON rm.fk_config = cfg.id AND rm.dt_hora BETWEEN %s AND %s
            WHERE c.fk_empresa = %s
            GROUP BY s.id, c.nome_praca, c.rodovia, c.km, s.tipo, s.ip
            ORDER BY c.nome_praca, s.tipo
            """,
            (inicio, fim, emp_id),
        )
        servidores = cursor.fetchall()

        cursor.execute(
            """
            SELECT
                rm.dt_hora,
                CONCAT(c.nome_praca, ' (', s.tipo, ')') AS serie,
                rm.valor AS latencia_ms
            FROM registro_monitoramento rm
            JOIN config cfg ON cfg.id = rm.fk_config
            JOIN servidor s ON s.id = cfg.fk_servidor
            JOIN concessionaria c ON c.id = s.fk_concessionaria
            WHERE c.fk_empresa = %s
              AND rm.fk_metrica = 6
              AND rm.valor IS NOT NULL
              AND rm.dt_hora BETWEEN %s AND %s
            ORDER BY rm.dt_hora ASC
            """,
            (emp_id, inicio, fim),
        )
        serie_latencia = cursor.fetchall()

        cursor.execute(
            """
            SELECT
                rm.dt_hora,
                c.nome_praca,
                s.tipo AS tipo_servidor,
                s.ip,
                a.categoria,
                a.descricao,
                (
                    SELECT ch.chave_jira
                    FROM chamado ch
                    WHERE ch.fk_servidor = s.id
                    ORDER BY ch.dt_abertura DESC
                    LIMIT 1
                ) AS chave_jira
            FROM alerta a
            JOIN registro_monitoramento rm ON rm.id = a.fk_registro
            JOIN config cfg ON cfg.id = rm.fk_config
            JOIN servidor s ON s.id = cfg.fk_servidor
            JOIN concessionaria c ON c.id = s.fk_concessionaria
            WHERE c.fk_empresa = %s
              AND rm.dt_hora BETWEEN %s AND %s
            ORDER BY rm.dt_hora DESC
            LIMIT 25
            """,
            (emp_id, inicio, fim),
        )
        alertas = cursor.fetchall()

        return {
            "empresa": empresa,
            "inicio": inicio,
            "fim": fim,
            "servidores": servidores,
            "serie_latencia": serie_latencia,
            "alertas": alertas,
        }
    finally:
        conn.close()


def gerar_grafico_latencia(serie_latencia: list, caminho_png: Path) -> bool:
    if not serie_latencia:
        return False

    por_serie = {}
    for row in serie_latencia:
        nome = row["serie"]
        por_serie.setdefault(nome, {"x": [], "y": []})
        por_serie[nome]["x"].append(row["dt_hora"])
        por_serie[nome]["y"].append(float(row["latencia_ms"]))

    fig, ax = plt.subplots(figsize=(8.2, 3.0), dpi=150)
    for nome, pontos in por_serie.items():
        ax.plot(pontos["x"], pontos["y"], marker="o", markersize=3, linewidth=1.8, label=nome)

    ax.axhline(
        LIMITE_CRITICO_LATENCIA_MS,
        color="#DC2626",
        linestyle="--",
        linewidth=1.4,
        label=f"Limite Critico ({LIMITE_CRITICO_LATENCIA_MS:.0f} ms)",
    )
    ax.set_title("Historico de Latencia (ms)", fontsize=11, fontweight="bold", color="#0F172A")
    ax.set_ylabel("Latencia (ms)", fontsize=9)
    ax.xaxis.set_major_formatter(mdates.DateFormatter("%H:%M"))
    ax.grid(True, linestyle=":", alpha=0.5)
    ax.legend(loc="upper left", fontsize=7.5, frameon=True)
    fig.tight_layout()
    fig.savefig(caminho_png)
    plt.close(fig)
    return True


def montar_pdf(dados: dict, destino_pdf: Path) -> dict:
    destino_pdf.parent.mkdir(parents=True, exist_ok=True)
    styles = getSampleStyleSheet()

    estilo_titulo = ParagraphStyle(
        "SorveTitulo", parent=styles["Title"], fontSize=17, textColor=COR_PRIMARIA, spaceAfter=4
    )
    estilo_subtitulo = ParagraphStyle(
        "SorveSub", parent=styles["Normal"], fontSize=9.5, textColor=COR_TEXTO_SUAVE, spaceAfter=10
    )
    estilo_secao = ParagraphStyle(
        "SorveSecao", parent=styles["Heading2"], fontSize=12, textColor=COR_PRIMARIA, spaceBefore=10, spaceAfter=6
    )
    estilo_corpo = ParagraphStyle(
        "SorveCorpo", parent=styles["Normal"], fontSize=9.5, leading=13, textColor=COR_PRIMARIA
    )

    empresa = dados["empresa"]
    servidores = dados["servidores"]
    alertas = dados["alertas"]

    disps = [float(s["disponibilidade_pct"]) for s in servidores if s["disponibilidade_pct"] is not None]
    lats = [float(s["latencia_media"]) for s in servidores if s["latencia_media"] is not None]
    perdas = [float(s["perda_max"]) for s in servidores if s["perda_max"] is not None]

    disp_geral = sum(disps) / len(disps) if disps else 0.0
    lat_geral = sum(lats) / len(lats) if lats else 0.0
    perda_pico = max(perdas) if perdas else 0.0
    qtd_criticos = sum(1 for a in alertas if a["categoria"] == "Critico")
    sla_ok = disp_geral >= SLA_META_PCT

    doc = SimpleDocTemplate(
        str(destino_pdf),
        pagesize=A4,
        leftMargin=15 * mm,
        rightMargin=15 * mm,
        topMargin=15 * mm,
        bottomMargin=15 * mm,
    )

    elementos = []
    elementos.append(Paragraph("SorveSys — Raio-X de Conectividade", estilo_titulo))
    elementos.append(
        Paragraph(
            f"<b>Concessionaria / Empresa:</b> {empresa['nome_fantasia']} (CNPJ {formatar_cnpj(empresa['cnpj'])})<br/>"
            f"<b>Periodo:</b> {dados['inicio'].strftime('%d/%m/%Y %H:%M')} ate {dados['fim'].strftime('%d/%m/%Y %H:%M')} | "
            f"<b>Emitido em:</b> {datetime.now().strftime('%d/%m/%Y %H:%M')}",
            estilo_subtitulo,
        )
    )

    sla_label = "DENTRO DA META" if sla_ok else "ABAIXO DA META"
    tabela_kpi = Table(
        [
            ["Disponibilidade (SLA)", "Latencia Media", "Perda Maxima", "Alertas Criticos"],
            [
                f"{disp_geral:.2f}% ({sla_label})" if disps else "Sem leituras",
                f"{lat_geral:.2f} ms" if lats else "--",
                f"{perda_pico:.1f}%" if perdas else "--",
                str(qtd_criticos),
            ],
        ],
        colWidths=[48 * mm, 42 * mm, 42 * mm, 40 * mm],
    )
    tabela_kpi.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), COR_PRIMARIA),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 8.5),
                ("BACKGROUND", (0, 1), (-1, 1), COR_FUNDO_CARD),
                ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 1), (-1, 1), 10),
                ("TEXTCOLOR", (0, 1), (0, 1), COR_VERDE if sla_ok else COR_VERMELHO),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("BOX", (0, 0), (-1, -1), 0.75, COR_BORDA),
                ("INNERGRID", (0, 0), (-1, -1), 0.5, COR_BORDA),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elementos.append(tabela_kpi)
    elementos.append(Spacer(1, 8))

    elementos.append(Paragraph("Saude de Rede por Praca e Servidor", estilo_secao))
    linhas_srv = [["Praca / Rodovia", "Servidor", "IP", "Disp. (%)", "Lat. Med/Max", "Perda Max", "Status"]]
    for s in servidores:
        disp_str = f"{s['disponibilidade_pct']:.2f}%" if s["disponibilidade_pct"] is not None else "-"
        lat_str = (
            f"{s['latencia_media']:.1f} / {s['latencia_max']:.1f} ms"
            if s["latencia_media"] is not None
            else "-"
        )
        perda_str = f"{s['perda_max']:.1f}%" if s["perda_max"] is not None else "-"
        linhas_srv.append(
            [
                f"{s['nome_praca']} ({s['rodovia']})",
                str(s["tipo_servidor"]).capitalize(),
                s["ip"] or "-",
                disp_str,
                lat_str,
                perda_str,
                status_texto(s["status_atual"]),
            ]
        )

    tabela_srv = Table(linhas_srv, colWidths=[42 * mm, 22 * mm, 26 * mm, 18 * mm, 28 * mm, 18 * mm, 22 * mm])
    tabela_srv.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), COR_PRIMARIA),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, COR_FUNDO_CARD]),
                ("ALIGN", (3, 1), (-1, -1), "CENTER"),
                ("BOX", (0, 0), (-1, -1), 0.75, COR_BORDA),
                ("INNERGRID", (0, 0), (-1, -1), 0.4, COR_BORDA),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elementos.append(tabela_srv)
    elementos.append(Spacer(1, 8))

    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp:
        caminho_png = Path(tmp.name)

    try:
        if gerar_grafico_latencia(dados["serie_latencia"], caminho_png):
            elementos.append(Paragraph("Historico de Latencia vs Limite Critico", estilo_secao))
            elementos.append(Image(str(caminho_png), width=175 * mm, height=64 * mm))
            elementos.append(Spacer(1, 6))

        elementos.append(Paragraph("Registro de Instabilidades e Chamados Jira", estilo_secao))
        if not alertas:
            elementos.append(Paragraph("Nenhuma instabilidade registrada no periodo.", estilo_corpo))
        else:
            linhas_alertas = [["Data/Hora", "Praca / Servidor", "Categoria", "Descricao", "Jira"]]
            for a in alertas:
                linhas_alertas.append(
                    [
                        a["dt_hora"].strftime("%d/%m %H:%M"),
                        f"{a['nome_praca']}\n{a['tipo_servidor']} ({a['ip']})",
                        a["categoria"],
                        Paragraph(a["descricao"], ParagraphStyle("Desc", fontSize=7.5, leading=9.5)),
                        a["chave_jira"] or "-",
                    ]
                )

            tabela_alertas = Table(
                linhas_alertas, colWidths=[24 * mm, 36 * mm, 20 * mm, 76 * mm, 20 * mm]
            )
            tabela_alertas.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), COR_PRIMARIA),
                        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                        ("FONTSIZE", (0, 0), (-1, -1), 7.8),
                        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, COR_FUNDO_CARD]),
                        ("BOX", (0, 0), (-1, -1), 0.75, COR_BORDA),
                        ("INNERGRID", (0, 0), (-1, -1), 0.4, COR_BORDA),
                        ("TOPPADDING", (0, 0), (-1, -1), 4),
                        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                    ]
                )
            )
            elementos.append(tabela_alertas)

        doc.build(elementos)
    finally:
        if caminho_png.exists():
            caminho_png.unlink()

    return {
        "disp_geral": disp_geral,
        "lat_geral": lat_geral,
        "perda_pico": perda_pico,
        "qtd_criticos": qtd_criticos,
        "sla_ok": sla_ok,
    }


def enviar_para_slack(caminho_pdf: Path, empresa_nome: str, resumo: dict) -> str:
    bot_token = os.getenv("SLACK_BOT_TOKEN", "").strip()
    channel_id = os.getenv("SLACK_CHANNEL_ID", "").strip()
    webhook_url = os.getenv("SLACK_WEBHOOK_URL", "").strip()

    if bot_token and channel_id:
        tamanho = caminho_pdf.stat().st_size
        params = urllib.parse.urlencode({"filename": caminho_pdf.name, "length": tamanho}).encode("utf-8")
        req_url = urllib.request.Request(
            "https://slack.com/api/files.getUploadURLExternal",
            data=params,
            headers={
                "Authorization": f"Bearer {bot_token}",
                "Content-Type": "application/x-www-form-urlencoded",
            },
            method="POST",
        )
        with urllib.request.urlopen(req_url, timeout=15) as resp:
            meta = json.loads(resp.read().decode("utf-8"))
        if not meta.get("ok"):
            raise RuntimeError(f"Slack files.getUploadURLExternal falhou: {meta.get('error')}")

        upload_url = meta["upload_url"]
        file_id = meta["file_id"]

        with open(caminho_pdf, "rb") as f:
            pdf_bytes = f.read()

        req_upload = urllib.request.Request(
            upload_url,
            data=pdf_bytes,
            headers={"Content-Type": "application/pdf"},
            method="POST",
        )
        with urllib.request.urlopen(req_upload, timeout=20) as resp:
            if resp.status >= 300:
                raise RuntimeError(f"Upload do PDF para o Slack falhou (HTTP {resp.status})")

        comentario = (
            f"*SorveSys — Raio-X de Conectividade ({empresa_nome})*\n"
            f"Disponibilidade: *{resumo['disp_geral']:.2f}%* | "
            f"Latencia Media: *{resumo['lat_geral']:.2f} ms* | "
            f"Perda Max: *{resumo['perda_pico']:.1f}%* | "
            f"Alertas Criticos: *{resumo['qtd_criticos']}*"
        )
        payload = json.dumps(
            {
                "files": [{"id": file_id, "title": caminho_pdf.name}],
                "channel_id": channel_id,
                "initial_comment": comentario,
            }
        ).encode("utf-8")
        req_complete = urllib.request.Request(
            "https://slack.com/api/files.completeUploadExternal",
            data=payload,
            headers={
                "Authorization": f"Bearer {bot_token}",
                "Content-Type": "application/json; charset=utf-8",
            },
            method="POST",
        )
        with urllib.request.urlopen(req_complete, timeout=15) as resp:
            done = json.loads(resp.read().decode("utf-8"))
        if not done.get("ok"):
            raise RuntimeError(f"Slack files.completeUploadExternal falhou: {done.get('error')}")

        return "PDF anexado e enviado para o canal do Slack."

    if webhook_url:
        texto = (
            f"*[SorveSys] Raio-X de Conectividade — {empresa_nome}*\n"
            f"Disponibilidade: *{resumo['disp_geral']:.2f}%* | "
            f"Latencia Media: *{resumo['lat_geral']:.2f} ms* | "
            f"Perda Maxima: *{resumo['perda_pico']:.1f}%* | "
            f"Alertas Criticos: *{resumo['qtd_criticos']}*\n"
            f"_PDF salvo em:_ `{caminho_pdf.name}`"
        )
        payload = json.dumps({"text": texto}).encode("utf-8")
        req = urllib.request.Request(
            webhook_url,
            data=payload,
            headers={"Content-Type": "application/json; charset=utf-8"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            if resp.status >= 300:
                raise RuntimeError(f"Webhook do Slack retornou HTTP {resp.status}")
        return "Resumo do relatorio enviado para o Webhook do Slack (configure SLACK_BOT_TOKEN e SLACK_CHANNEL_ID para anexar o PDF)."

    raise RuntimeError(
        "Slack nao configurado. Defina SLACK_BOT_TOKEN + SLACK_CHANNEL_ID (ou SLACK_WEBHOOK_URL) no arquivo .env/.env.dev."
    )


def main() -> None:
    carregar_env_projeto()

    parser = argparse.ArgumentParser(description="Gera relatorio PDF Raio-X de Conectividade.")
    parser.add_argument("--empresa-id", type=int, default=None)
    parser.add_argument("--fk-config", type=int, default=None)
    parser.add_argument("--horas", type=int, default=24)
    parser.add_argument("--modo", choices=["local", "slack"], default="local")
    args = parser.parse_args()

    dados = carregar_dados_banco(args.empresa_id, args.fk_config, args.horas)
    nome_limpo = "".join(c if c.isalnum() else "_" for c in dados["empresa"]["nome_fantasia"]).strip("_")
    timestamp = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")

    raiz = Path(__file__).resolve().parent.parent
    caminho_pdf = raiz / "relatorios" / f"raiox_conectividade_{nome_limpo}_{timestamp}.pdf"

    resumo = montar_pdf(dados, caminho_pdf)
    detalhe_slack = None

    if args.modo == "slack":
        detalhe_slack = enviar_para_slack(caminho_pdf, dados["empresa"]["nome_fantasia"], resumo)

    print(
        json.dumps(
            {
                "ok": True,
                "modo": args.modo,
                "arquivo": str(caminho_pdf),
                "nomeArquivo": caminho_pdf.name,
                "detalhe": detalhe_slack or "PDF gerado localmente.",
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"ok": False, "erro": str(exc)}, ensure_ascii=False), file=sys.stderr)
        sys.exit(1)
