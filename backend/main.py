import asyncio
import csv
import io
import logging
import mimetypes
import os
import re
import tempfile
import time
from pathlib import Path
from typing import Literal, Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from google import genai
from pydantic import BaseModel, Field

load_dotenv()

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("audio-highlights")

DEFAULT_MODEL = os.getenv("GEMINI_MODEL", "gemini-4-hydrogen").strip() or "gemini-4-hydrogen"

SUPPORTED_MEDIA_EXTENSIONS = {
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
    ".aac": "audio/aac",
    ".ogg": "audio/ogg",
    ".flac": "audio/flac",
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".mkv": "video/x-matroska",
    ".webm": "video/webm",
}

app = FastAPI(
    title="Audio Highlights API",
    description="API local para identificar melhores momentos em áudios e vídeos para cortes no Adobe Premiere Pro.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class Momento(BaseModel):
    inicio: str = Field(
        description="Horário de início do trecho no formato MM:SS (ex.: 01:15)."
    )
    fim: str = Field(
        description="Horário de término do trecho no formato MM:SS (ex.: 01:52)."
    )
    titulo: str = Field(
        description="Título curto, direto e chamativo para identificar o corte."
    )
    motivo: str = Field(
        description="Explicação breve e clara de por que este trecho é um ótimo corte para edição."
    )


class AnaliseAudioResponse(BaseModel):
    resumo_geral: str = Field(
        description="Resumo claro em português do conteúdo geral do áudio ou vídeo."
    )
    melhores_momentos: list[Momento] = Field(
        description="Lista ordenada cronologicamente com os melhores momentos para corte."
    )


class ExportarMarcadoresRequest(BaseModel):
    momentos: list[Momento] = Field(min_length=1)
    nome_arquivo: Optional[str] = "audio_editado.mp4"
    fps: float = Field(default=30.0, gt=0, le=120)
    formato: Literal["csv", "ffmpeg"] = "csv"


def _parse_timestamp_to_seconds(timestamp: str) -> int:
    """Converte MM:SS ou HH:MM:SS para segundos inteiros."""
    cleaned = timestamp.strip()
    parts = cleaned.split(":")
    try:
        nums = [int(float(p)) for p in parts]
    except ValueError:
        return 0

    if len(nums) == 2:
        minutes, seconds = nums
        return max(0, minutes * 60 + seconds)
    if len(nums) == 3:
        hours, minutes, seconds = nums
        return max(0, hours * 3600 + minutes * 60 + seconds)
    return 0


def _seconds_to_premiere_timecode(total_seconds: int) -> str:
    """Formata segundos para timecode compatível com Adobe Premiere Pro (HH:MM:SS:00)."""
    total_seconds = max(0, int(total_seconds))
    hours = total_seconds // 3600
    minutes = (total_seconds % 3600) // 60
    seconds = total_seconds % 60
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}:00"


def _seconds_to_ffmpeg_time(total_seconds: int) -> str:
    """Formata segundos para HH:MM:SS usado no FFmpeg."""
    total_seconds = max(0, int(total_seconds))
    hours = total_seconds // 3600
    minutes = (total_seconds % 3600) // 60
    seconds = total_seconds % 60
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}"


def _sanitize_slug(text: str) -> str:
    """Cria um nome seguro para arquivos de saída do FFmpeg."""
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", text.strip().lower())
    slug = re.sub(r"_+", "_", slug).strip("_")
    return slug[:40] or "trecho"


def _resolve_mime_type(filename: str, content_type: Optional[str]) -> str:
    ext = Path(filename).suffix.lower()
    if ext in SUPPORTED_MEDIA_EXTENSIONS:
        return SUPPORTED_MEDIA_EXTENSIONS[ext]
    if content_type and (
        content_type.startswith("audio/") or content_type.startswith("video/")
    ):
        return content_type
    guessed, _ = mimetypes.guess_type(filename)
    if guessed and (guessed.startswith("audio/") or guessed.startswith("video/")):
        return guessed
    raise HTTPException(
        status_code=400,
        detail=(
            "Formato de arquivo não suportado. Envie um arquivo de áudio ou vídeo "
            "(MP3, WAV, M4A, AAC, OGG, FLAC, MP4, MOV, MKV ou WEBM)."
        ),
    )


def _get_gemini_client() -> genai.Client:
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise HTTPException(
            status_code=500,
            detail=(
                "Chave GEMINI_API_KEY não configurada. Crie o arquivo backend/.env "
                "a partir do .env.example e informe sua chave do Google AI Studio."
            ),
        )
    return genai.Client(api_key=api_key)


def _wait_for_file_active(client: genai.Client, uploaded_file, timeout_seconds: int = 300):
    """Aguarda o processamento do arquivo na Files API (especialmente importante para vídeos)."""
    start = time.monotonic()
    current = uploaded_file

    while True:
        state_obj = getattr(current, "state", None)
        state_name = getattr(state_obj, "name", str(state_obj)) if state_obj else ""
        state_upper = state_name.upper()

        if state_upper == "ACTIVE" or state_upper == "":
            return current
        if state_upper == "FAILED":
            raise HTTPException(
                status_code=502,
                detail="O Google Gemini não conseguiu processar este arquivo de mídia.",
            )
        if time.monotonic() - start > timeout_seconds:
            raise HTTPException(
                status_code=504,
                detail="Tempo limite excedido aguardando o processamento do arquivo na API.",
            )

        time.sleep(2)
        current = client.files.get(name=current.name)


@app.get("/health")
def health_check():
    api_key_configured = bool(os.getenv("GEMINI_API_KEY", "").strip())
    return {
        "status": "ok",
        "modelo": DEFAULT_MODEL,
        "gemini_configurado": api_key_configured,
    }


def _analyze_media_with_gemini(
    client: genai.Client, temp_path: str, mime_type: str
) -> AnaliseAudioResponse:
    uploaded_file = None
    try:
        logger.info("Enviando arquivo temporário (%s) para a Files API...", mime_type)
        uploaded_file = client.files.upload(
            file=temp_path,
            config={"mime_type": mime_type},
        )
        uploaded_file = _wait_for_file_active(client, uploaded_file)

        media_input_type = "video" if mime_type.startswith("video/") else "audio"
        prompt = (
            "Você é um editor experiente de vídeos, podcasts e cortes para redes sociais. "
            "Analise todo o conteúdo deste arquivo e identifique os melhores momentos para "
            "criar cortes de alto impacto (falas marcantes, ganchos fortes, explicações "
            "brilhantes, momentos engraçados, viradas de assunto ou picos de emoção).\n\n"
            "Regras obrigatórias:\n"
            "1. Responda inteiramente em português do Brasil.\n"
            "2. Use estritamente o formato MM:SS para 'inicio' e 'fim' (ex.: 00:45, 03:18, 12:05).\n"
            "3. Garanta que 'fim' seja sempre maior que 'inicio' e que os horários correspondam "
            "fielmente ao áudio/vídeo analisado.\n"
            "4. Selecione entre 3 e 10 melhores momentos relevantes (ou menos se o arquivo for muito curto), "
            "ordenados cronologicamente.\n"
            "5. Crie títulos curtos e objetivos para aparecerem como marcadores no Adobe Premiere Pro."
        )

        logger.info("Analisando mídia com o modelo %s...", DEFAULT_MODEL)
        interaction = client.interactions.create(
            model=DEFAULT_MODEL,
            input=[
                {"type": "text", "text": prompt},
                {
                    "type": media_input_type,
                    "uri": uploaded_file.uri,
                    "mime_type": uploaded_file.mime_type or mime_type,
                },
            ],
            response_format={
                "type": "text",
                "mime_type": "application/json",
                "schema": AnaliseAudioResponse.model_json_schema(),
            },
        )

        if not interaction.output_text:
            raise HTTPException(
                status_code=502,
                detail="A API do Gemini retornou uma resposta vazia. Tente novamente.",
            )

        return AnaliseAudioResponse.model_validate_json(interaction.output_text)
    finally:
        if uploaded_file and getattr(uploaded_file, "name", None):
            try:
                client.files.delete(name=uploaded_file.name)
                logger.info("Arquivo remoto removido da Files API.")
            except Exception as cleanup_exc:
                logger.warning("Falha ao remover arquivo remoto: %s", cleanup_exc)


@app.post("/analisar-audio", response_model=AnaliseAudioResponse)
async def analisar_audio(file: UploadFile = File(...)):
    if not file.filename:
        raise HTTPException(status_code=400, detail="Nenhum arquivo foi enviado.")

    mime_type = _resolve_mime_type(file.filename, file.content_type)
    suffix = Path(file.filename).suffix.lower() or ".bin"
    client = _get_gemini_client()

    temp_path: Optional[str] = None

    try:
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
            temp_path = temp_file.name
            while chunk := await file.read(1024 * 1024):
                temp_file.write(chunk)

        if os.path.getsize(temp_path) == 0:
            raise HTTPException(status_code=400, detail="O arquivo enviado está vazio.")

        return await asyncio.to_thread(
            _analyze_media_with_gemini, client, temp_path, mime_type
        )

    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Erro ao analisar arquivo de mídia")
        raise HTTPException(
            status_code=500,
            detail=f"Não foi possível concluir a análise do arquivo: {exc}",
        ) from exc
    finally:
        await file.close()

        if temp_path and os.path.exists(temp_path):
            try:
                os.unlink(temp_path)
                logger.info("Arquivo temporário local removido.")
            except OSError as os_exc:
                logger.warning("Falha ao remover arquivo temporário local: %s", os_exc)


@app.post("/exportar-marcadores")
def exportar_marcadores(payload: ExportarMarcadoresRequest):
    if payload.formato == "ffmpeg":
        source_name = payload.nome_arquivo or "arquivo_original.mp4"
        ext = Path(source_name).suffix or ".mp4"
        comandos: list[str] = []

        for idx, momento in enumerate(payload.momentos, start=1):
            inicio_sec = _parse_timestamp_to_seconds(momento.inicio)
            fim_sec = _parse_timestamp_to_seconds(momento.fim)
            if fim_sec <= inicio_sec:
                fim_sec = inicio_sec + 5

            inicio_ff = _seconds_to_ffmpeg_time(inicio_sec)
            fim_ff = _seconds_to_ffmpeg_time(fim_sec)
            out_name = f"corte_{idx:02d}_{_sanitize_slug(momento.titulo)}{ext}"
            comandos.append(
                f'ffmpeg -i "{source_name}" -ss {inicio_ff} -to {fim_ff} -c copy "{out_name}"'
            )

        return JSONResponse(
            content={
                "total": len(comandos),
                "comandos": comandos,
                "script": "\n".join(comandos),
            }
        )

    # Formato CSV compatível com importação de marcadores no Adobe Premiere Pro
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Marker Name", "Description", "In", "Out", "Duration", "Marker Type"])

    for momento in payload.momentos:
        inicio_sec = _parse_timestamp_to_seconds(momento.inicio)
        fim_sec = _parse_timestamp_to_seconds(momento.fim)
        duration_sec = max(0, fim_sec - inicio_sec)

        writer.writerow(
            [
                momento.titulo.strip(),
                momento.motivo.strip(),
                _seconds_to_premiere_timecode(inicio_sec),
                _seconds_to_premiere_timecode(fim_sec),
                _seconds_to_premiere_timecode(duration_sec),
                "Comment",
            ]
        )

    # UTF-8 com BOM garante acentuação correta ao abrir no Windows / Premiere Pro
    csv_bytes = ("\ufeff" + output.getvalue()).encode("utf-8")
    base_name = _sanitize_slug(Path(payload.nome_arquivo or "marcadores").stem)
    filename = f"premiere_marcadores_{base_name}.csv"

    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
