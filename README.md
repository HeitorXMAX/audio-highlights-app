# Audio Highlights App (`audio-highlights-app`)

Aplicativo simples e visual para analisar arquivos de **áudio ou vídeo**, encontrar automaticamente os **melhores momentos para cortes** usando a API do Google Gemini e exportar marcadores prontos para o **Adobe Premiere Pro** (`.csv`) ou comandos **FFmpeg**.

**Acesse direto no navegador (sem precisar de Python):**
👉 https://heitorxmax.github.io/audio-highlights-app/

---

## Como usar direto no navegador (GitHub Pages)

1. Abra https://heitorxmax.github.io/audio-highlights-app/.
2. Clique em **"Configurar chave Gemini"** no canto superior direito e cole sua chave do [Google AI Studio](https://aistudio.google.com/apikey) *(ela fica salva apenas no seu navegador via `localStorage`)*.
3. Arraste ou selecione um arquivo de áudio/vídeo (`MP3`, `WAV`, `M4A`, `MP4`, `MOV`, `MKV`, `WEBM`).
4. Clique no botão **"Best Moments"** e aguarde a análise.
5. Ouça cada trecho sugerido clicando em **"▶ Ouvir trecho"**, selecione os cortes desejados e clique em **"Exportar para Premiere Pro (.CSV)"** (ou **"Comandos FFmpeg"**).

> **Nota sobre o modelo Gemini:** O projeto utiliza `gemini-4-hydrogen` por padrão (via Interactions API), em substituição ao `gemini-2.5-flash` (legado/descontinuado).

---

## Rodar como aplicativo Desktop (Electron — opcional)

```bash
cd app
npm install
npm start
```

Não é necessário rodar Python para usar o aplicativo desktop nem a versão hospedada.

---

## Backend Python FastAPI (opcional)

A pasta `backend/` mantém um servidor FastAPI de referência (`POST /analisar-audio` e `POST /exportar-marcadores`) caso queira executar a API do Gemini no lado do servidor no futuro:

```bash
cd backend
pip install -r requirements.txt
# Copie .env.example para .env e informe GEMINI_API_KEY=...
uvicorn main:app --reload
```

---

## Importando o `.csv` no Adobe Premiere Pro

O arquivo `.csv` gerado segue o padrão de colunas de marcadores do Premiere Pro (`Marker Name`, `Description`, `In`, `Out`, `Duration`, `Marker Type`) com timecodes `HH:MM:SS:00` e codificação UTF-8 com BOM para preservar acentos no Windows.
