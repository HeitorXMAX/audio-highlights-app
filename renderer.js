const GEMINI_API_BASE = "https://generativelanguage.googleapis.com";
const MODEL_FALLBACK_CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-4-hydrogen",
  "gemini-4-neon",
  "gemini-3.1-flash-lite",
];
const API_KEY_STORAGE = "audio_highlights_gemini_api_key";
const MODEL_STORAGE = "audio_highlights_gemini_model";
const INLINE_MAX_BYTES = 14 * 1024 * 1024;
const LED_SEGMENTS = 18;

const SUPPORTED_MIME_BY_EXT = {
  mp3: "audio/mp3",
  wav: "audio/wav",
  m4a: "audio/m4a",
  aac: "audio/aac",
  ogg: "audio/ogg",
  flac: "audio/flac",
  mp4: "video/mp4",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  webm: "video/webm",
};

const ANALYSIS_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    resumo_geral: {
      type: "string",
      description: "Resumo claro em português do conteúdo geral do áudio ou vídeo.",
    },
    melhores_momentos: {
      type: "array",
      description: "Lista ordenada cronologicamente com os melhores momentos para corte.",
      items: {
        type: "object",
        properties: {
          inicio: {
            type: "string",
            description: "Horário de início do trecho no formato MM:SS (ex.: 01:15).",
          },
          fim: {
            type: "string",
            description: "Horário de término do trecho no formato MM:SS (ex.: 01:52).",
          },
          titulo: {
            type: "string",
            description: "Título curto, direto e chamativo para identificar o corte.",
          },
          motivo: {
            type: "string",
            description: "Explicação breve e clara de por que este trecho é um ótimo corte para edição.",
          },
        },
        required: ["inicio", "fim", "titulo", "motivo"],
      },
    },
  },
  required: ["resumo_geral", "melhores_momentos"],
};

const ANALYSIS_PROMPT =
  "Você é um editor experiente de vídeos, podcasts e cortes para redes sociais. " +
  "Analise todo o conteúdo deste arquivo e identifique os melhores momentos para " +
  "criar cortes de alto impacto (falas marcantes, ganchos fortes, explicações " +
  "brilhantes, momentos engraçados, viradas de assunto ou picos de emoção).\n\n" +
  "Regras obrigatórias:\n" +
  "1. Responda inteiramente em português do Brasil.\n" +
  "2. Use estritamente o formato MM:SS para 'inicio' e 'fim' (ex.: 00:45, 03:18, 12:05).\n" +
  "3. Garanta que 'fim' seja sempre maior que 'inicio' e que os horários correspondam " +
  "fielmente ao áudio/vídeo analisado.\n" +
  "4. Selecione entre 3 e 10 melhores momentos relevantes (ou menos se o arquivo for muito curto), " +
  "ordenados cronologicamente.\n" +
  "5. Crie títulos curtos e objetivos para aparecerem como marcadores no Adobe Premiere Pro.";

const state = {
  file: null,
  objectUrl: null,
  isVideo: false,
  isAnalyzing: false,
  pendingAnalyzeAfterKey: false,
  moments: [],
  selectedIndices: new Set(),
  activeClipIndex: null,
  clipEndSeconds: null,
  ffmpegScript: "",
  activeTab: "input",
};

// Navegação superior
const tabInput = document.getElementById("tab-input");
const tabOutput = document.getElementById("tab-output");
const tabHelp = document.getElementById("tab-help");
const apiKeyPill = document.getElementById("api-key-pill");
const apiStatusDot = document.getElementById("api-status-dot");
const outputCountBadge = document.getElementById("output-count-badge");

const viewInput = document.getElementById("view-input");
const viewOutput = document.getElementById("view-output");
const outputEmpty = document.getElementById("output-empty");
const goToInputBtn = document.getElementById("go-to-input-btn");

// Palco principal (dial + upload)
const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("file-input");
const stageTitle = document.getElementById("stage-title");
const stageSubtitle = document.getElementById("stage-subtitle");
const dialWrapper = document.getElementById("dial-wrapper");
const bestMomentsBtn = document.getElementById("best-moments-btn");
const dialLabel = document.getElementById("dial-label");

const filePickerPrompt = document.getElementById("file-picker-prompt");
const chooseFileBtn = document.getElementById("choose-file-btn");
const fileLoadedCard = document.getElementById("file-loaded-card");
const fileTypeBadge = document.getElementById("file-type-badge");
const fileNameEl = document.getElementById("file-name");
const fileSizeEl = document.getElementById("file-size");
const changeFileBtn = document.getElementById("change-file-btn");

const audioPlayer = document.getElementById("audio-player");
const videoPlayer = document.getElementById("video-player");
const playingClipBanner = document.getElementById("playing-clip-banner");
const playingClipLabel = document.getElementById("playing-clip-label");
const stopClipBtn = document.getElementById("stop-clip-btn");

const loadingDetail = document.getElementById("loading-detail");
const errorBanner = document.getElementById("error-banner");
const errorMessage = document.getElementById("error-message");

// Medidores LED BASS / MIDS / TREBLE
const meterBass = document.getElementById("meter-bass");
const meterMids = document.getElementById("meter-mids");
const meterTreble = document.getElementById("meter-treble");
const meterBassVal = document.getElementById("meter-bass-val");
const meterMidsVal = document.getElementById("meter-mids-val");
const meterTrebleVal = document.getElementById("meter-treble-val");

// Resultados / Output
const resultsSection = document.getElementById("results-section");
const summaryText = document.getElementById("summary-text");
const selectionCounter = document.getElementById("selection-counter");
const momentsList = document.getElementById("moments-list");
const selectAllBtn = document.getElementById("select-all-btn");
const deselectAllBtn = document.getElementById("deselect-all-btn");
const exportCountLabel = document.getElementById("export-count-label");
const exportCsvBtn = document.getElementById("export-csv-btn");
const exportFfmpegBtn = document.getElementById("export-ffmpeg-btn");

// Modais
const apiKeyModal = document.getElementById("api-key-modal");
const apiKeyInput = document.getElementById("api-key-input");
const modelSelect = document.getElementById("model-select");
const closeApiKeyModalBtn = document.getElementById("close-api-key-modal-btn");
const cancelApiKeyBtn = document.getElementById("cancel-api-key-btn");
const saveApiKeyBtn = document.getElementById("save-api-key-btn");
const clearApiKeyBtn = document.getElementById("clear-api-key-btn");

const helpModal = document.getElementById("help-modal");
const closeHelpModalBtn = document.getElementById("close-help-modal-btn");
const okHelpBtn = document.getElementById("ok-help-btn");

const ffmpegModal = document.getElementById("ffmpeg-modal");
const ffmpegCode = document.getElementById("ffmpeg-code");
const closeModalBtn = document.getElementById("close-modal-btn");
const copyFfmpegBtn = document.getElementById("copy-ffmpeg-btn");
const saveFfmpegBtn = document.getElementById("save-ffmpeg-btn");

const toastEl = document.getElementById("toast");

let toastTimer = null;
let meterAnimFrame = null;
let pulseInterval = null;
let audioCtx = null;
let analyser = null;
const connectedMediaEls = new WeakSet();

// --- Medidores LED segmentados ---
function initLedMeters() {
  [meterBass, meterMids, meterTreble].forEach((container) => {
    container.innerHTML = "";
    for (let i = 0; i < LED_SEGMENTS; i++) {
      const seg = document.createElement("div");
      seg.className = "led-seg";
      container.appendChild(seg);
    }
  });
  setMeterLevels(50, 75, 33);
}

function updateSingleMeter(container, labelEl, percent) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  labelEl.textContent = `${clamped}%`;
  const litCount = Math.round((clamped / 100) * LED_SEGMENTS);
  const segs = container.children;
  for (let i = 0; i < segs.length; i++) {
    // Acende de baixo para cima
    const fromBottom = segs.length - 1 - i;
    segs[i].classList.toggle("lit", fromBottom < litCount);
  }
}

function setMeterLevels(bass, mids, treble) {
  updateSingleMeter(meterBass, meterBassVal, bass);
  updateSingleMeter(meterMids, meterMidsVal, mids);
  updateSingleMeter(meterTreble, meterTrebleVal, treble);
}

function startPulseMeters() {
  stopPulseMeters();
  pulseInterval = setInterval(() => {
    const bass = 35 + Math.random() * 50;
    const mids = 45 + Math.random() * 48;
    const treble = 22 + Math.random() * 52;
    setMeterLevels(bass, mids, treble);
  }, 180);
}

function stopPulseMeters() {
  if (pulseInterval) {
    clearInterval(pulseInterval);
    pulseInterval = null;
  }
  setMeterLevels(50, 75, 33);
}

function attachLiveAudioMeter(mediaEl) {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    if (!audioCtx) {
      audioCtx = new AudioContextClass();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
    }

    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }

    if (!connectedMediaEls.has(mediaEl)) {
      const source = audioCtx.createMediaElementSource(mediaEl);
      source.connect(analyser);
      analyser.connect(audioCtx.destination);
      connectedMediaEls.add(mediaEl);
    }

    const bins = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      if (mediaEl.paused || mediaEl.ended) {
        cancelAnimationFrame(meterAnimFrame);
        meterAnimFrame = null;
        if (!state.isAnalyzing) setMeterLevels(50, 75, 33);
        return;
      }

      analyser.getByteFrequencyData(bins);
      const avg = (start, end) => {
        let sum = 0;
        for (let i = start; i < end; i++) sum += bins[i];
        return (sum / Math.max(1, end - start) / 255) * 100;
      };

      setMeterLevels(avg(0, 10), avg(10, 42), avg(42, 96));
      meterAnimFrame = requestAnimationFrame(tick);
    };

    cancelAnimationFrame(meterAnimFrame);
    meterAnimFrame = requestAnimationFrame(tick);
  } catch {
    // Fallback silencioso caso o navegador bloqueie Web Audio
  }
}

// --- Navegação entre abas ---
function switchTab(tabName) {
  state.activeTab = tabName;
  tabInput.classList.toggle("active", tabName === "input");
  tabOutput.classList.toggle("active", tabName === "output");
  viewInput.classList.toggle("hidden", tabName !== "input");
  viewOutput.classList.toggle("hidden", tabName !== "output");

  if (tabName === "output") {
    const hasMoments = state.moments.length > 0;
    outputEmpty.classList.toggle("hidden", hasMoments);
    resultsSection.classList.toggle("hidden", !hasMoments);
  }
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add("hidden");
  }, 3200);
}

function showError(message) {
  errorMessage.textContent = message;
  errorBanner.classList.remove("hidden");
}

function clearError() {
  errorMessage.textContent = "";
  errorBanner.classList.add("hidden");
}

// --- Chave da API Gemini (localStorage) ---
function getApiKey() {
  try {
    return (localStorage.getItem(API_KEY_STORAGE) || "").trim();
  } catch {
    return "";
  }
}

function setApiKey(value) {
  try {
    const clean = value.trim();
    if (clean) {
      localStorage.setItem(API_KEY_STORAGE, clean);
    } else {
      localStorage.removeItem(API_KEY_STORAGE);
    }
  } catch {
    // Ignora caso storage esteja bloqueado
  }
  updateApiKeyPill();
}

function updateApiKeyPill() {
  const hasKey = Boolean(getApiKey());
  apiStatusDot.className = `settings-dot ${hasKey ? "dot-online" : "dot-warning"}`;
  apiKeyPill.title = hasKey
    ? "Gemini pronto — clique para gerenciar sua chave"
    : "Configurar chave da API do Google Gemini";
}

function getPreferredModel() {
  try {
    return (localStorage.getItem(MODEL_STORAGE) || "auto").trim() || "auto";
  } catch {
    return "auto";
  }
}

function setPreferredModel(value) {
  try {
    localStorage.setItem(MODEL_STORAGE, value || "auto");
  } catch {
    // Ignora caso storage esteja bloqueado
  }
}

function getCandidateModels() {
  const pref = getPreferredModel();
  if (pref === "auto") {
    return [...MODEL_FALLBACK_CHAIN];
  }
  return [pref, ...MODEL_FALLBACK_CHAIN.filter((m) => m !== pref)];
}

function openApiKeyModal(autoAnalyzeOnSave = false) {
  state.pendingAnalyzeAfterKey = autoAnalyzeOnSave;
  const current = getApiKey();
  apiKeyInput.value = current;
  if (modelSelect) {
    modelSelect.value = getPreferredModel();
  }
  clearApiKeyBtn.classList.toggle("hidden", !current);
  apiKeyModal.classList.remove("hidden");
  setTimeout(() => apiKeyInput.focus(), 50);
}

function closeApiKeyModal() {
  state.pendingAnalyzeAfterKey = false;
  apiKeyModal.classList.add("hidden");
}

// --- Utilitários de tempo e formatação ---
function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function parseTimestampToSeconds(ts) {
  const parts = String(ts || "00:00")
    .trim()
    .split(":")
    .map((n) => parseInt(n, 10) || 0);
  if (parts.length === 2) return Math.max(0, parts[0] * 60 + parts[1]);
  if (parts.length === 3) return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
  return 0;
}

function secondsToPremiereTimecode(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = String(Math.floor(s / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const seconds = String(s % 60).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}:00`;
}

function secondsToFfmpegTime(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hours = String(Math.floor(s / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const seconds = String(s % 60).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

function sanitizeSlug(text) {
  const slug = String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
  return slug.slice(0, 40) || "trecho";
}

function csvEscape(value) {
  const str = String(value ?? "").replace(/\r?\n/g, " ");
  if (/[",]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function normalizeGeminiMimeType(mime) {
  const lower = String(mime || "").toLowerCase().trim();
  if (lower === "audio/mpeg" || lower === "audio/x-mpeg") return "audio/mp3";
  if (lower === "audio/x-m4a" || lower === "audio/mp4") return "audio/m4a";
  if (lower === "audio/x-wav" || lower === "audio/wave") return "audio/wav";
  return lower;
}

function resolveMimeType(file) {
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  if (SUPPORTED_MIME_BY_EXT[ext]) {
    return SUPPORTED_MIME_BY_EXT[ext];
  }
  if (file.type && (file.type.startsWith("audio/") || file.type.startsWith("video/"))) {
    return normalizeGeminiMimeType(file.type);
  }
  throw new Error(
    "Formato não suportado. Envie um arquivo de áudio ou vídeo (MP3, WAV, M4A, AAC, OGG, FLAC, MP4, MOV, MKV ou WEBM)."
  );
}

function formatDurationBadge(startTs, endTs) {
  const diff = Math.max(0, parseTimestampToSeconds(endTs) - parseTimestampToSeconds(startTs));
  if (diff < 60) return `${diff}s`;
  const mins = Math.floor(diff / 60);
  const secs = diff % 60;
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

function getActivePlayer() {
  return state.isVideo ? videoPlayer : audioPlayer;
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIdx = result.indexOf(",");
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Não foi possível ler o arquivo selecionado."));
    reader.readAsDataURL(file);
  });
}

function extractApiError(payload, fallbackMessage) {
  if (payload?.error?.message) return payload.error.message;
  if (typeof payload?.detail === "string") return payload.detail;
  return fallbackMessage;
}

function isRetryableModelError(status, message) {
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  return /high demand|overload|unavailable|resource exhausted|capacity|try again|rate limit/i.test(
    String(message || "")
  );
}

async function requestGeminiAnalysisWithFallback(apiKey, mediaPart) {
  const modelsToTry = getCandidateModels();
  let lastError = null;

  for (let idx = 0; idx < modelsToTry.length; idx++) {
    const model = modelsToTry[idx];
    loadingDetail.textContent =
      idx === 0
        ? `Ouvindo e marcando os horários exatos (${model})...`
        : `Modelo anterior com alta demanda — tentando ${model}...`;

    const response = await fetch(`${GEMINI_API_BASE}/v1/interactions`, {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        input: [
          { type: "text", text: ANALYSIS_PROMPT },
          mediaPart,
        ],
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: ANALYSIS_RESPONSE_SCHEMA,
        },
      }),
    });

    const interaction = await response.json().catch(() => ({}));
    if (response.ok) {
      return { interaction, model };
    }

    const apiMsg = extractApiError(interaction, "Erro ao analisar o arquivo na API do Gemini.");
    if (response.status === 401 || response.status === 403) {
      throw new Error(`Chave da API inválida ou sem permissão: ${apiMsg}`);
    }

    lastError = new Error(apiMsg);
    const hasNext = idx < modelsToTry.length - 1;
    if (hasNext && (isRetryableModelError(response.status, apiMsg) || response.status === 404)) {
      await new Promise((r) => setTimeout(r, 700));
      continue;
    }

    throw lastError;
  }

  throw lastError || new Error("Todos os modelos estão com alta demanda no momento. Tente novamente em alguns segundos.");
}

function extractOutputTextFromInteraction(interaction) {
  if (typeof interaction?.output_text === "string" && interaction.output_text.trim()) {
    return interaction.output_text;
  }

  const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
  const textParts = [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step?.type !== "model_output") {
      if (textParts.length > 0) break;
      continue;
    }
    const content = Array.isArray(step.content) ? step.content : [];
    const stepTexts = content
      .filter((item) => item?.type === "text" && typeof item.text === "string")
      .map((item) => item.text);
    if (stepTexts.length > 0) {
      textParts.unshift(stepTexts.join(""));
    }
  }

  if (textParts.length > 0) {
    return textParts.join("");
  }

  const outputs = Array.isArray(interaction?.outputs) ? interaction.outputs : [];
  return outputs
    .filter((item) => item?.type === "text" && typeof item.text === "string")
    .map((item) => item.text)
    .join("");
}

// --- Integração direta com Google Gemini REST API ---
async function uploadFileToGemini(apiKey, file, mimeType) {
  loadingDetail.textContent = "Enviando arquivo grande para a Gemini Files API...";

  const startRes = await fetch(`${GEMINI_API_BASE}/upload/v1/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": apiKey,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(file.size),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: file.name } }),
  });

  if (!startRes.ok) {
    const errBody = await startRes.json().catch(() => ({}));
    throw new Error(extractApiError(errBody, "Falha ao iniciar o envio do arquivo para o Gemini."));
  }

  const uploadUrl = startRes.headers.get("x-goog-upload-url");
  if (!uploadUrl) {
    throw new Error("A API do Gemini não retornou o endereço de upload resumível.");
  }

  const uploadRes = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: file,
  });

  const uploadedData = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok) {
    throw new Error(extractApiError(uploadedData, "Falha ao enviar o arquivo para o Gemini."));
  }

  let fileMeta = uploadedData.file || uploadedData;
  if (!fileMeta?.name || !fileMeta?.uri) {
    throw new Error("Resposta incompleta da Files API do Gemini.");
  }

  const startedAt = Date.now();
  while (fileMeta.state && String(fileMeta.state).toUpperCase() !== "ACTIVE") {
    if (String(fileMeta.state).toUpperCase() === "FAILED") {
      throw new Error("O Google Gemini não conseguiu processar este arquivo de mídia.");
    }
    if (Date.now() - startedAt > 300000) {
      throw new Error("Tempo limite excedido aguardando o processamento do arquivo.");
    }

    loadingDetail.textContent = "Processando mídia na nuvem do Gemini...";
    await new Promise((r) => setTimeout(r, 2500));

    const pollRes = await fetch(`${GEMINI_API_BASE}/v1/${fileMeta.name}`, {
      headers: { "x-goog-api-key": apiKey },
    });
    const pollData = await pollRes.json().catch(() => ({}));
    if (!pollRes.ok) {
      throw new Error(extractApiError(pollData, "Erro ao verificar status do arquivo."));
    }
    fileMeta = pollData.file || pollData;
  }

  return fileMeta;
}

async function deleteGeminiFile(apiKey, fileName) {
  if (!fileName) return;
  try {
    await fetch(`${GEMINI_API_BASE}/v1/${fileName}`, {
      method: "DELETE",
      headers: { "x-goog-api-key": apiKey },
    });
  } catch {
    // Limpeza silenciosa
  }
}

function stopClipPlayback() {
  const player = getActivePlayer();
  player.pause();
  state.activeClipIndex = null;
  state.clipEndSeconds = null;
  playingClipBanner.classList.add("hidden");
  renderMoments();
}

function handleFileSelected(file) {
  if (!file) return;

  clearError();
  stopClipPlayback();

  if (state.objectUrl) {
    URL.revokeObjectURL(state.objectUrl);
  }

  state.file = file;
  state.objectUrl = URL.createObjectURL(file);
  const ext = (file.name.split(".").pop() || "").toLowerCase();
  state.isVideo = file.type.startsWith("video/") || ["mp4", "mov", "mkv", "webm"].includes(ext);

  fileNameEl.textContent = file.name;
  fileSizeEl.textContent = formatFileSize(file.size);
  fileTypeBadge.textContent = state.isVideo ? "VÍDEO" : "ÁUDIO";

  audioPlayer.pause();
  videoPlayer.pause();
  audioPlayer.removeAttribute("src");
  videoPlayer.removeAttribute("src");

  if (state.isVideo) {
    audioPlayer.classList.add("hidden");
    videoPlayer.classList.remove("hidden");
    videoPlayer.src = state.objectUrl;
  } else {
    videoPlayer.classList.add("hidden");
    audioPlayer.classList.remove("hidden");
    audioPlayer.src = state.objectUrl;
  }

  filePickerPrompt.classList.add("hidden");
  fileLoadedCard.classList.remove("hidden");

  stageTitle.textContent = "Arquivo pronto";
  stageSubtitle.textContent = 'Clique no botão azul "BEST MOMENTS" para analisar';
  switchTab("input");
}

async function analyzeAudio() {
  if (state.isAnalyzing) return;

  // Se o usuário clicar no grande botão azul antes de escolher arquivo, abre o seletor diretamente
  if (!state.file) {
    fileInput.click();
    return;
  }

  const apiKey = getApiKey();
  if (!apiKey) {
    openApiKeyModal(true);
    return;
  }

  clearError();
  stopClipPlayback();
  state.isAnalyzing = true;
  bestMomentsBtn.disabled = true;
  changeFileBtn.disabled = true;
  dialWrapper.classList.add("analyzing");
  dialLabel.textContent = "ANALISANDO...";
  stageTitle.textContent = "Analisando áudio...";
  stageSubtitle.textContent = "Identificando os melhores momentos para corte";
  loadingDetail.classList.remove("hidden");
  startPulseMeters();

  let uploadedFileName = null;

  try {
    const mimeType = resolveMimeType(state.file);
    const mediaType = mimeType.startsWith("video/") ? "video" : "audio";
    let mediaPart;

    if (state.file.size <= INLINE_MAX_BYTES) {
      loadingDetail.textContent = "Preparando mídia no navegador...";
      const base64Data = await fileToBase64(state.file);
      mediaPart = {
        type: mediaType,
        data: base64Data,
        mime_type: mimeType,
      };
    } else {
      const uploaded = await uploadFileToGemini(apiKey, state.file, mimeType);
      uploadedFileName = uploaded.name;
      mediaPart = {
        type: mediaType,
        uri: uploaded.uri,
        mime_type: normalizeGeminiMimeType(uploaded.mimeType || mimeType),
      };
    }

    const { interaction, model: usedModel } = await requestGeminiAnalysisWithFallback(
      apiKey,
      mediaPart
    );

    const rawText = extractOutputTextFromInteraction(interaction);
    if (!rawText) {
      throw new Error("A API do Gemini retornou uma resposta vazia. Tente novamente.");
    }

    const cleanedJson = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const data = JSON.parse(cleanedJson);

    state.moments = Array.isArray(data.melhores_momentos) ? data.melhores_momentos : [];
    state.selectedIndices = new Set(state.moments.map((_, i) => i));

    summaryText.textContent = data.resumo_geral || "Análise concluída.";
    outputCountBadge.textContent = String(state.moments.length);
    outputCountBadge.classList.toggle("hidden", state.moments.length === 0);

    stageTitle.textContent = `${state.moments.length} momentos encontrados`;
    stageSubtitle.textContent = `Analisado com ${usedModel} — confira na aba Output`;

    renderMoments();
    switchTab("output");
    showToast(`${state.moments.length} melhores momentos encontrados! (${usedModel})`);
  } catch (err) {
    stageTitle.textContent = "Arquivo pronto";
    stageSubtitle.textContent = 'Corrija o aviso abaixo e clique em "BEST MOMENTS"';
    showError(err.message || "Erro inesperado durante a análise.");
  } finally {
    if (uploadedFileName) {
      deleteGeminiFile(apiKey, uploadedFileName);
    }
    state.isAnalyzing = false;
    stopPulseMeters();
    dialWrapper.classList.remove("analyzing");
    dialLabel.textContent = "BEST MOMENTS";
    loadingDetail.classList.add("hidden");
    bestMomentsBtn.disabled = false;
    changeFileBtn.disabled = false;
  }
}

function playMomentClip(index) {
  const momento = state.moments[index];
  if (!momento) return;

  const player = getActivePlayer();

  if (state.activeClipIndex === index && !player.paused) {
    stopClipPlayback();
    return;
  }

  const startSec = parseTimestampToSeconds(momento.inicio);
  const endSec = parseTimestampToSeconds(momento.fim);

  state.activeClipIndex = index;
  state.clipEndSeconds = endSec > startSec ? endSec : null;

  player.currentTime = startSec;
  player.play().catch(() => {
    showToast("Clique no player na aba Input para iniciar a reprodução.");
  });

  playingClipLabel.textContent = `Ouvindo: ${momento.titulo} (${momento.inicio} → ${momento.fim})`;
  playingClipBanner.classList.remove("hidden");
  renderMoments();
}

function updateSelectionUI() {
  const total = state.moments.length;
  const count = state.selectedIndices.size;

  selectionCounter.textContent = `${count} de ${total} selecionados`;
  exportCountLabel.textContent =
    count === 0
      ? "Selecione ao menos 1 trecho"
      : count === 1
      ? "1 trecho pronto para exportar"
      : `${count} trechos prontos para exportar`;

  exportCsvBtn.disabled = count === 0;
  exportFfmpegBtn.disabled = count === 0;
}

function renderMoments() {
  momentsList.innerHTML = "";

  state.moments.forEach((momento, index) => {
    const isSelected = state.selectedIndices.has(index);
    const isPlaying = state.activeClipIndex === index;

    const li = document.createElement("li");
    li.className = `moment-card${isSelected ? "" : " unselected"}${isPlaying ? " playing" : ""}`;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "moment-checkbox";
    checkbox.checked = isSelected;
    checkbox.setAttribute("aria-label", `Selecionar trecho ${momento.titulo}`);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        state.selectedIndices.add(index);
      } else {
        state.selectedIndices.delete(index);
      }
      li.classList.toggle("unselected", !checkbox.checked);
      updateSelectionUI();
    });

    const body = document.createElement("div");
    body.className = "moment-body";

    const topRow = document.createElement("div");
    topRow.className = "moment-top-row";

    const timePill = document.createElement("span");
    timePill.className = "time-pill";
    timePill.textContent = `${momento.inicio} → ${momento.fim}`;

    const durationPill = document.createElement("span");
    durationPill.className = "duration-pill";
    durationPill.textContent = `Duração: ${formatDurationBadge(momento.inicio, momento.fim)}`;

    topRow.append(timePill, durationPill);

    const title = document.createElement("h3");
    title.className = "moment-title";
    title.textContent = momento.titulo;

    const reason = document.createElement("p");
    reason.className = "moment-reason";
    reason.textContent = momento.motivo;

    body.append(topRow, title, reason);

    const playBtn = document.createElement("button");
    playBtn.type = "button";
    playBtn.className = "btn-play-clip";
    playBtn.textContent = isPlaying ? "⏸ Pausar" : "▶ Ouvir trecho";
    playBtn.addEventListener("click", () => playMomentClip(index));

    li.append(checkbox, body, playBtn);
    momentsList.appendChild(li);
  });

  updateSelectionUI();
}

function getSelectedMoments() {
  return state.moments.filter((_, idx) => state.selectedIndices.has(idx));
}

function buildPremiereCsv(momentos) {
  const rows = [["Marker Name", "Description", "In", "Out", "Duration", "Marker Type"]];

  for (const momento of momentos) {
    const inicioSec = parseTimestampToSeconds(momento.inicio);
    const fimSec = parseTimestampToSeconds(momento.fim);
    const durationSec = Math.max(0, fimSec - inicioSec);

    rows.push([
      (momento.titulo || "").trim(),
      (momento.motivo || "").trim(),
      secondsToPremiereTimecode(inicioSec),
      secondsToPremiereTimecode(fimSec),
      secondsToPremiereTimecode(durationSec),
      "Comment",
    ]);
  }

  return "\ufeff" + rows.map((row) => row.map(csvEscape).join(",")).join("\r\n");
}

function buildFfmpegCommands(momentos, sourceName) {
  const safeSource = sourceName || "arquivo_original.mp4";
  const extMatch = safeSource.match(/(\.[^.]+)$/);
  const ext = extMatch ? extMatch[1] : ".mp4";

  return momentos
    .map((momento, idx) => {
      const inicioSec = parseTimestampToSeconds(momento.inicio);
      let fimSec = parseTimestampToSeconds(momento.fim);
      if (fimSec <= inicioSec) fimSec = inicioSec + 5;

      const inicioFf = secondsToFfmpegTime(inicioSec);
      const fimFf = secondsToFfmpegTime(fimSec);
      const num = String(idx + 1).padStart(2, "0");
      const outName = `corte_${num}_${sanitizeSlug(momento.titulo)}${ext}`;
      return `ffmpeg -i "${safeSource}" -ss ${inicioFf} -to ${fimFf} -c copy "${outName}"`;
    })
    .join("\n");
}

async function saveTextFile(defaultName, content, filters, mimeType) {
  if (window.desktopAPI && typeof window.desktopAPI.saveFile === "function") {
    const result = await window.desktopAPI.saveFile({ defaultName, content, filters });
    return Boolean(result && result.saved);
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = defaultName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return true;
}

async function exportPremiereCsv() {
  const selecionados = getSelectedMoments();
  if (selecionados.length === 0) return;

  const csvText = buildPremiereCsv(selecionados);
  const baseName = sanitizeSlug((state.file ? state.file.name : "marcadores").replace(/\.[^.]+$/, ""));
  const saved = await saveTextFile(
    `premiere_marcadores_${baseName}.csv`,
    csvText,
    [{ name: "Marcadores Premiere Pro (CSV)", extensions: ["csv"] }],
    "text/csv;charset=utf-8"
  );

  if (saved) {
    showToast("Arquivo .CSV salvo! Pronto para importar no Premiere Pro.");
  }
}

function openFfmpegModal() {
  const selecionados = getSelectedMoments();
  if (selecionados.length === 0) return;

  state.ffmpegScript = buildFfmpegCommands(
    selecionados,
    state.file ? state.file.name : "audio.mp4"
  );
  ffmpegCode.textContent = state.ffmpegScript;
  ffmpegModal.classList.remove("hidden");
}

// Eventos dos players (pausa no fim do trecho + medidores em tempo real)
function bindPlayerEvents(player) {
  player.addEventListener("play", () => attachLiveAudioMeter(player));
  player.addEventListener("timeupdate", () => {
    if (
      state.clipEndSeconds !== null &&
      player.currentTime >= state.clipEndSeconds
    ) {
      stopClipPlayback();
    }
  });
}

bindPlayerEvents(audioPlayer);
bindPlayerEvents(videoPlayer);

// Navegação de abas
tabInput.addEventListener("click", () => switchTab("input"));
tabOutput.addEventListener("click", () => switchTab("output"));
goToInputBtn.addEventListener("click", () => switchTab("input"));

// Help modal
tabHelp.addEventListener("click", () => helpModal.classList.remove("hidden"));
closeHelpModalBtn.addEventListener("click", () => helpModal.classList.add("hidden"));
okHelpBtn.addEventListener("click", () => helpModal.classList.add("hidden"));
helpModal.addEventListener("click", (e) => {
  if (e.target === helpModal) helpModal.classList.add("hidden");
});

// Settings / Chave Gemini modal
apiKeyPill.addEventListener("click", () => openApiKeyModal(false));
closeApiKeyModalBtn.addEventListener("click", closeApiKeyModal);
cancelApiKeyBtn.addEventListener("click", closeApiKeyModal);
apiKeyModal.addEventListener("click", (e) => {
  if (e.target === apiKeyModal) closeApiKeyModal();
});

saveApiKeyBtn.addEventListener("click", () => {
  const val = apiKeyInput.value.trim();
  if (!val) {
    showToast("Cole sua chave da API do Google Gemini.");
    apiKeyInput.focus();
    return;
  }
  const shouldAnalyze = state.pendingAnalyzeAfterKey;
  setApiKey(val);
  if (modelSelect) {
    setPreferredModel(modelSelect.value);
  }
  closeApiKeyModal();
  showToast("Configurações salvas neste navegador!");
  if (shouldAnalyze && state.file) {
    analyzeAudio();
  }
});

apiKeyInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    saveApiKeyBtn.click();
  }
});

clearApiKeyBtn.addEventListener("click", () => {
  setApiKey("");
  closeApiKeyModal();
  showToast("Chave removida deste navegador.");
});

// Drag-and-drop na janela inteira + seleção de arquivo
dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("drag-over");
});

dropzone.addEventListener("dragleave", (e) => {
  if (!dropzone.contains(e.relatedTarget)) {
    dropzone.classList.remove("drag-over");
  }
});

dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("drag-over");
  const droppedFile = e.dataTransfer?.files?.[0];
  if (droppedFile) {
    handleFileSelected(droppedFile);
  }
});

chooseFileBtn.addEventListener("click", () => fileInput.click());
changeFileBtn.addEventListener("click", () => {
  fileInput.value = "";
  fileInput.click();
});

fileInput.addEventListener("change", () => {
  if (fileInput.files?.[0]) {
    handleFileSelected(fileInput.files[0]);
  }
});

stopClipBtn.addEventListener("click", stopClipPlayback);
bestMomentsBtn.addEventListener("click", analyzeAudio);

selectAllBtn.addEventListener("click", () => {
  state.selectedIndices = new Set(state.moments.map((_, i) => i));
  renderMoments();
});

deselectAllBtn.addEventListener("click", () => {
  state.selectedIndices.clear();
  renderMoments();
});

exportCsvBtn.addEventListener("click", exportPremiereCsv);
exportFfmpegBtn.addEventListener("click", openFfmpegModal);

closeModalBtn.addEventListener("click", () => ffmpegModal.classList.add("hidden"));
ffmpegModal.addEventListener("click", (e) => {
  if (e.target === ffmpegModal) {
    ffmpegModal.classList.add("hidden");
  }
});

copyFfmpegBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(state.ffmpegScript);
    showToast("Comandos FFmpeg copiados!");
  } catch {
    showToast("Selecione e copie o texto manualmente.");
  }
});

saveFfmpegBtn.addEventListener("click", async () => {
  const baseName = sanitizeSlug((state.file ? state.file.name : "cortes").replace(/\.[^.]+$/, ""));
  const saved = await saveTextFile(
    `cortes_ffmpeg_${baseName}.txt`,
    state.ffmpegScript,
    [{ name: "Script de comandos (.txt)", extensions: ["txt"] }],
    "text/plain;charset=utf-8"
  );
  if (saved) {
    showToast("Script FFmpeg salvo com sucesso!");
  }
});

// Inicialização
initLedMeters();
updateApiKeyPill();
