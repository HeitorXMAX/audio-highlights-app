# Audio Highlights App (`audio-highlights-app`)

Aplicativo desktop simples e visual para analisar arquivos de **áudio ou vídeo**, encontrar automaticamente os **melhores momentos para cortes** usando a API do Google Gemini e exportar marcadores prontos para o **Adobe Premiere Pro** (`.csv`) ou comandos **FFmpeg**.

---

## Estrutura do Projeto

```text
audio-highlights-app/
├── backend/
│   ├── main.py            # API FastAPI (análise com Gemini + exportação CSV/FFmpeg)
│   ├── requirements.txt   # Dependências Python
│   └── .env.example       # Modelo de configuração da GEMINI_API_KEY
├── app/
│   ├── package.json       # Configuração do Electron
│   ├── main.js            # Processo principal desktop + diálogo nativo para salvar
│   ├── preload.js         # Ponte segura entre Electron e interface
│   ├── index.html         # Estrutura da interface
│   ├── styles.css         # Visual minimalista de painel de áudio
│   └── renderer.js        # Interação, player integrado e comunicação com o backend
└── README.md
```

> **Nota sobre o modelo Gemini:** O projeto utiliza `gemini-4-hydrogen` por padrão (via SDK `google-genai` e Interactions API), em substituição ao `gemini-2.5-flash` (legado/descontinuado). Você pode alterar o modelo no `.env` através da variável `GEMINI_MODEL` se desejar.

---

## Pré-requisitos

- **Python 3.10+**
- **Node.js 18+** (com `npm`)
- Uma chave da API do Google Gemini ([gere gratuitamente no Google AI Studio](https://aistudio.google.com/apikey))

---

## Passo a Passo Rápido

### 1. Configurar a `GEMINI_API_KEY` e iniciar o Backend (Python)

Abra um terminal na pasta `backend/`:

```bash
cd backend
```

Crie e ative um ambiente virtual (recomendado):

**Windows (PowerShell):**
```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
```

**macOS / Linux:**
```bash
python3 -m venv .venv
source .venv/bin/activate
```

Instale as dependências:

```bash
pip install -r requirements.txt
```

Crie o arquivo `.env` a partir do exemplo e cole sua chave:

**Windows (PowerShell):**
```powershell
Copy-Item .env.example .env
```

**macOS / Linux:**
```bash
cp .env.example .env
```

Edite `backend/.env` e preencha:

```env
GEMINI_API_KEY=sua_chave_aqui
```

Inicie o servidor local (`http://localhost:8000`):

```bash
uvicorn main:app --reload
```

---

### 2. Instalar e abrir o Aplicativo Desktop (Electron)

Em um **segundo terminal**, entre na pasta `app/`:

```bash
cd app
npm install
npm start
```

---

## Como usar

1. Arraste ou selecione um arquivo de áudio/vídeo (`MP3`, `WAV`, `M4A`, `MP4`, `MOV`, `MKV`, `WEBM`).
2. Clique no botão **"Best Moments"** e aguarde a análise.
3. Ouça cada trecho sugerido clicando em **"▶ Ouvir trecho"** e marque apenas os cortes que deseja manter.
4. Clique em **"Exportar para Premiere Pro (.CSV)"** para salvar o arquivo de marcadores (ou em **"Comandos FFmpeg"** para recortar os trechos diretamente pelo terminal).

### Importando o `.csv` no Adobe Premiere Pro

O arquivo `.csv` gerado segue o padrão de colunas de marcadores do Premiere Pro (`Marker Name`, `Description`, `In`, `Out`, `Duration`, `Marker Type`) com timecodes `HH:MM:SS:00` e codificação UTF-8 com BOM para preservar acentos no Windows.
