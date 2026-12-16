const API_BASE_URL = "http://localhost:8000";

const state = {
  file: null,
  objectUrl: null,
  isVideo: false,
  isAnalyzing: false,
  moments: [],
  selectedIndices: new Set(),
  activeClipIndex: null,
  clipEndSeconds: null,
  ffmpegScript: "",
};

// Elementos da interface
const statusPill = document.getElementById("status-pill");
const statusText = document.getElementById("status-text");

const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("file-input");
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

const bestMomentsBtn = document.getElementById("best-moments-btn");
const heroHint = document.getElementById("hero-hint");

const errorBanner = document.getElementById("error-banner");
const errorMessage = document.getElementById("error-message");

const loadingPanel = document.getElementById("loading-panel");
const loadingTitle = document.getElementById("loading-title");
const loadingSubtitle = document.getElementById("loading-subtitle");

const resultsSection = document.getElementById("results-section");
const summaryText = document.getElementById("summary-text");
const selectionCounter = document.getElementById("selection-counter");
const momentsList = document.getElementById("moments-list");
const selectAllBtn = document.getElementById("select-all-btn");
const deselectAllBtn = document.getElementById("deselect-all-btn");

const exportCountLabel = document.getElementById("export-count-label");
const exportCsvBtn = document.getElementById("export-csv-btn");
const exportFfmpegBtn = document.getElementById("export-ffmpeg-btn");

const ffmpegModal = document.getElementById("ffmpeg-modal");
const ffmpegCode = document.getElementById("ffmpeg-code");
const closeModalBtn = document.getElementById("close-modal-btn");
const copyFfmpegBtn = document.getElementById("copy-ffmpeg-btn");
const saveFfmpegBtn = document.getElementById("save-ffmpeg-btn");

const toastEl = document.getElementById("toast");

let loadingTimer = null;
let toastTimer = null;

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
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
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

async function checkBackendHealth() {
  statusPill.className = "status-pill status-checking";
  statusText.textContent = "Conectando...";

  try {
    const res = await fetch(`${API_BASE_URL}/health`, { method: "GET" });
    if (!res.ok) throw new Error("Servidor indisponível");
    const data = await res.json();

    if (data.gemini_configurado) {
      statusPill.className = "status-pill status-online";
      statusText.textContent = "Servidor pronto";
    } else {
      statusPill.className = "status-pill status-warning";
      statusText.textContent = "Falta GEMINI_API_KEY";
    }
  } catch {
    statusPill.className = "status-pill status-offline";
    statusText.textContent = "Servidor offline";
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

  dropzone.classList.add("hidden");
  fileLoadedCard.classList.remove("hidden");
  resultsSection.classList.add("hidden");

  bestMomentsBtn.disabled = false;
  heroHint.textContent = 'Clique em "Best Moments" para encontrar os melhores cortes automaticamente';
}

function startLoadingMessages() {
  const stages = [
    {
      title: "Enviando arquivo...",
      subtitle: "Preparando o áudio/vídeo para análise inteligente.",
    },
    {
      title: "Ouvindo e analisando o conteúdo...",
      subtitle: "Identificando falas marcantes, ganchos fortes e momentos de destaque.",
    },
    {
      title: "Organizando os melhores cortes...",
      subtitle: "Calculando horários exatos (MM:SS) prontos para o Adobe Premiere Pro.",
    },
  ];

  let idx = 0;
  loadingTitle.textContent = stages[0].title;
  loadingSubtitle.textContent = stages[0].subtitle;

  clearInterval(loadingTimer);
  loadingTimer = setInterval(() => {
    idx = Math.min(idx + 1, stages.length - 1);
    loadingTitle.textContent = stages[idx].title;
    loadingSubtitle.textContent = stages[idx].subtitle;
  }, 5500);
}

function stopLoadingMessages() {
  clearInterval(loadingTimer);
  loadingTimer = null;
}

async function analyzeAudio() {
  if (!state.file || state.isAnalyzing) return;

  clearError();
  stopClipPlayback();
  state.isAnalyzing = true;
  bestMomentsBtn.disabled = true;
  changeFileBtn.disabled = true;
  resultsSection.classList.add("hidden");
  loadingPanel.classList.remove("hidden");
  startLoadingMessages();

  try {
    const formData = new FormData();
    formData.append("file", state.file);

    const response = await fetch(`${API_BASE_URL}/analisar-audio`, {
      method: "POST",
      body: formData,
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.detail || "O servidor retornou um erro ao analisar o arquivo.");
    }

    state.moments = Array.isArray(data.melhores_momentos) ? data.melhores_momentos : [];
    state.selectedIndices = new Set(state.moments.map((_, i) => i));

    summaryText.textContent = data.resumo_geral || "Análise concluída.";
    renderMoments();

    resultsSection.classList.remove("hidden");
    resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
    showToast(`${state.moments.length} melhores momentos encontrados!`);
    checkBackendHealth();
  } catch (err) {
    const isNetworkError = err instanceof TypeError || /Failed to fetch/i.test(err.message);
    if (isNetworkError) {
      showError(
        "Não foi possível conectar ao servidor Python em http://localhost:8000. " +
          "Verifique se o backend está rodando (uvicorn main:app --reload)."
      );
      checkBackendHealth();
    } else {
      showError(err.message || "Erro inesperado durante a análise.");
    }
  } finally {
    state.isAnalyzing = false;
    stopLoadingMessages();
    loadingPanel.classList.add("hidden");
    bestMomentsBtn.disabled = !state.file;
    changeFileBtn.disabled = false;
  }
}

function playMomentClip(index) {
  const momento = state.moments[index];
  if (!momento) return;

  const player = getActivePlayer();

  // Se clicar no trecho que já está tocando, pausa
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
    showToast("Clique no botão Play do player acima para iniciar o áudio.");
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

async function saveTextFile(defaultName, content, filters, mimeType) {
  if (window.desktopAPI && typeof window.desktopAPI.saveFile === "function") {
    const result = await window.desktopAPI.saveFile({ defaultName, content, filters });
    return result && result.saved;
  }

  // Fallback para navegador comum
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

  clearError();
  exportCsvBtn.disabled = true;

  try {
    const response = await fetch(`${API_BASE_URL}/exportar-marcadores`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        momentos: selecionados,
        nome_arquivo: state.file ? state.file.name : "audio.mp4",
        formato: "csv",
      }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.detail || "Não foi possível gerar o arquivo CSV.");
    }

    const csvText = await response.text();
    const baseName = (state.file ? state.file.name : "marcadores").replace(/\.[^.]+$/, "");
    const saved = await saveTextFile(
      `premiere_marcadores_${baseName}.csv`,
      csvText,
      [{ name: "Marcadores Premiere Pro (CSV)", extensions: ["csv"] }],
      "text/csv;charset=utf-8"
    );

    if (saved) {
      showToast("Arquivo .CSV salvo! Pronto para importar no Premiere Pro.");
    }
  } catch (err) {
    showError(err.message || "Falha ao exportar marcadores.");
  } finally {
    updateSelectionUI();
  }
}

async function openFfmpegModal() {
  const selecionados = getSelectedMoments();
  if (selecionados.length === 0) return;

  clearError();
  exportFfmpegBtn.disabled = true;

  try {
    const response = await fetch(`${API_BASE_URL}/exportar-marcadores`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        momentos: selecionados,
        nome_arquivo: state.file ? state.file.name : "audio.mp4",
        formato: "ffmpeg",
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.detail || "Não foi possível gerar os comandos FFmpeg.");
    }

    state.ffmpegScript = data.script || "";
    ffmpegCode.textContent = state.ffmpegScript;
    ffmpegModal.classList.remove("hidden");
  } catch (err) {
    showError(err.message || "Falha ao gerar comandos FFmpeg.");
  } finally {
    updateSelectionUI();
  }
}

// Pausar automaticamente ao chegar no fim do trecho selecionado
function bindPlayerTimeUpdate(player) {
  player.addEventListener("timeupdate", () => {
    if (
      state.clipEndSeconds !== null &&
      player.currentTime >= state.clipEndSeconds
    ) {
      stopClipPlayback();
    }
  });
}

bindPlayerTimeUpdate(audioPlayer);
bindPlayerTimeUpdate(videoPlayer);

// Eventos de drag-and-drop e seleção de arquivo
dropzone.addEventListener("click", () => fileInput.click());
dropzone.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    fileInput.click();
  }
});

dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("drag-over");
});

dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("drag-over");
});

dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("drag-over");
  const droppedFile = e.dataTransfer?.files?.[0];
  if (droppedFile) {
    handleFileSelected(droppedFile);
  }
});

fileInput.addEventListener("change", () => {
  if (fileInput.files?.[0]) {
    handleFileSelected(fileInput.files[0]);
  }
});

changeFileBtn.addEventListener("click", () => {
  fileInput.value = "";
  fileInput.click();
});

stopClipBtn.addEventListener("click", stopClipPlayback);
statusPill.addEventListener("click", checkBackendHealth);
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
  const baseName = (state.file ? state.file.name : "cortes").replace(/\.[^.]+$/, "");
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

// Verifica o servidor local ao abrir o aplicativo
checkBackendHealth();
