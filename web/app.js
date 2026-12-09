const $ = (selector) => document.querySelector(selector);

const state = {
  source: null,
  videoToken: null,
  youtubeUrl: null,
  history: [],
  busy: false,
  previewUrl: null,
};

const fileInput = $("#video-file");
const questionInput = $("#question");
const sendButton = $("#send-button");
const conversation = $("#conversation");
const emptyState = $("#empty-state");
const fileReady = $("#file-ready");
const videoPreview = $("#video-preview");
const videoPlayer = $("#video-player");
const youtubePlayer = $("#youtube-player");
const accessCodeInput = $("#access-code");
let toastTimer;

function accessHeaders() {
  const code = sessionStorage.getItem("framewise-access-code") || "";
  return code ? { "X-App-Access-Code": code } : {};
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add("hidden"), 4200);
}

function updateComposer() {
  const ready = Boolean(state.videoToken || state.youtubeUrl);
  const enabled = ready && !state.busy;
  questionInput.disabled = !enabled;
  sendButton.disabled = !enabled || !questionInput.value.trim();
  $("#composer-hint").textContent = ready ? "Answers use only the selected video" : "Add a video to start asking";
  document.querySelectorAll(".suggestion").forEach((button) => { button.disabled = !ready || state.busy; });
}

function setSource(type) {
  state.source = type;
  $("#tab-upload").classList.toggle("active", type === "upload");
  $("#tab-upload").setAttribute("aria-selected", String(type === "upload"));
  $("#tab-youtube").classList.toggle("active", type === "youtube");
  $("#tab-youtube").setAttribute("aria-selected", String(type === "youtube"));
  $("#upload-pane").classList.toggle("hidden", type !== "upload");
  $("#youtube-pane").classList.toggle("hidden", type !== "youtube");
}

function setVideoReady() {
  const ready = Boolean(state.videoToken || state.youtubeUrl);
  emptyState.classList.toggle("hidden", ready || conversation.childElementCount > 0);
  updateComposer();
}

function clearConversation() {
  state.history = [];
  conversation.replaceChildren();
  conversation.classList.add("hidden");
  emptyState.classList.toggle("hidden", Boolean(state.videoToken || state.youtubeUrl));
}

function resetVideo() {
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.previewUrl = null;
  state.videoToken = null;
  state.youtubeUrl = null;
  fileInput.value = "";
  $("#youtube-url").value = "";
  $("#file-label").innerHTML = "Drop a clip here, or <b>browse</b>";
  fileReady.classList.add("hidden");
  $("#youtube-ready").classList.add("hidden");
  videoPreview.classList.add("hidden");
  videoPlayer.removeAttribute("src");
  youtubePlayer.removeAttribute("src");
  videoPlayer.classList.remove("hidden");
  youtubePlayer.classList.add("hidden");
  clearConversation();
  updateComposer();
}

function parseYouTubeId(raw) {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    let id = "";
    if (["youtube.com", "m.youtube.com", "music.youtube.com"].includes(host)) {
      if (url.pathname === "/watch") id = url.searchParams.get("v") || "";
      else id = url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]{11})/)?.[1] || "";
    } else if (host === "youtu.be") {
      id = url.pathname.slice(1).split("/")[0];
    }
    return /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

function setupVideoPreview() {
  videoPreview.classList.add("hidden");
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.previewUrl = null;
  videoPlayer.removeAttribute("src");
  youtubePlayer.removeAttribute("src");
  videoPlayer.classList.add("hidden");
  youtubePlayer.classList.add("hidden");
  if (state.source === "upload" && fileInput.files[0]) {
    state.previewUrl = URL.createObjectURL(fileInput.files[0]);
    videoPlayer.src = state.previewUrl;
    videoPlayer.classList.remove("hidden");
    videoPreview.classList.remove("hidden");
  } else if (state.source === "youtube" && state.youtubeUrl) {
    const id = parseYouTubeId(state.youtubeUrl);
    if (id) {
      youtubePlayer.src = `https://www.youtube-nocookie.com/embed/${id}`;
      youtubePlayer.classList.remove("hidden");
      videoPreview.classList.remove("hidden");
    }
  }
}

async function prepareUpload(file) {
  const progress = $("#upload-progress");
  const status = $("#upload-status");
  if (!file) return;
  if (file.size > 25 * 1024 * 1024) {
    showToast("Choose a clip under 25 MB for this demo.");
    fileInput.value = "";
    return;
  }
  if (!file.type.startsWith("video/")) {
    showToast("Choose a video file such as MP4, MOV, or WebM.");
    fileInput.value = "";
    return;
  }
  await releaseUploadedVideo();
  resetVideo();
  fileInput.files = new DataTransfer().files;
  // Restore the selected file after resetVideo clears the input.
  const transfer = new DataTransfer();
  transfer.items.add(file);
  fileInput.files = transfer.files;
  $("#file-label").textContent = file.name;
  progress.classList.remove("hidden");
  state.busy = true;
  updateComposer();
  try {
    status.textContent = "Sending your video securely…";
    const body = new FormData();
    body.append("file", file, file.name);
    const response = await fetch("/api/videos", { method: "POST", headers: accessHeaders(), body });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "Video upload failed.");
    state.videoToken = data.video_token;
    fileReady.classList.remove("hidden");
    $("#ready-name").textContent = data.filename;
    setupVideoPreview();
    setVideoReady();
    showToast("Video ready. Ask your first question.");
  } catch (error) {
    showToast(error.message || "Could not prepare the video.");
  } finally {
    progress.classList.add("hidden");
    state.busy = false;
    updateComposer();
  }
}

async function releaseUploadedVideo() {
  if (!state.videoToken) return;
  try {
    const params = new URLSearchParams({ video_token: state.videoToken });
    await fetch(`/api/videos?${params}`, { method: "DELETE", headers: accessHeaders() });
  } catch {
    // Gemini expires temporary uploaded files automatically.
  }
}

function appendBubble(role, content, pending = false) {
  emptyState.classList.add("hidden");
  conversation.classList.remove("hidden");
  const bubble = document.createElement("div");
  bubble.className = `bubble ${role}${pending ? " pending" : ""}`;
  if (pending) {
    bubble.textContent = content;
  } else if (role === "assistant") {
    renderAnswer(bubble, content);
  } else {
    bubble.textContent = content;
  }
  conversation.appendChild(bubble);
  conversation.scrollTop = conversation.scrollHeight;
  return bubble;
}

function renderAnswer(container, answer) {
  const parts = answer.split(/(\[\d{1,2}:\d{2}(?::\d{2})?\])/g);
  for (const part of parts) {
    const match = part.match(/^\[(\d{1,2}:\d{2}(?::\d{2})?)\]$/);
    if (!match) {
      container.append(document.createTextNode(part));
      continue;
    }
    const anchor = document.createElement("a");
    anchor.textContent = match[1];
    const seconds = match[1].split(":").map(Number).reduce((total, number) => total * 60 + number, 0);
    if (state.youtubeUrl) {
      const videoId = parseYouTubeId(state.youtubeUrl);
      anchor.href = `https://www.youtube.com/watch?v=${videoId}&t=${seconds}s`;
      anchor.target = "_blank";
      anchor.rel = "noreferrer";
    } else {
      anchor.href = "#video-player";
      anchor.addEventListener("click", (event) => {
        event.preventDefault();
        if (videoPlayer.duration) videoPlayer.currentTime = Math.min(seconds, videoPlayer.duration);
        videoPlayer.play().catch(() => {});
      });
    }
    container.append(anchor);
  }
}

async function ask(question) {
  const cleanQuestion = question.trim();
  if (!cleanQuestion || state.busy || (!state.videoToken && !state.youtubeUrl)) return;
  appendBubble("user", cleanQuestion);
  const pending = appendBubble("assistant", "Finding the moment…", true);
  questionInput.value = "";
  state.busy = true;
  updateComposer();
  try {
    const body = {
      question: cleanQuestion,
      history: state.history.slice(-8),
      ...(state.videoToken ? { video_token: state.videoToken } : { youtube_url: state.youtubeUrl }),
    };
    const response = await fetch("/api/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...accessHeaders() },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.detail || "Could not answer this question.");
    pending.classList.remove("pending");
    pending.textContent = "";
    renderAnswer(pending, data.answer);
    state.history.push({ role: "user", content: cleanQuestion }, { role: "assistant", content: data.answer });
    conversation.scrollTop = conversation.scrollHeight;
  } catch (error) {
    pending.remove();
    showToast(error.message || "Could not answer this question.");
  } finally {
    state.busy = false;
    updateComposer();
  }
}

$("#tab-upload").addEventListener("click", () => setSource("upload"));
$("#tab-youtube").addEventListener("click", () => setSource("youtube"));
fileInput.addEventListener("change", () => prepareUpload(fileInput.files[0]));
$("#dropzone").addEventListener("dragover", (event) => { event.preventDefault(); $("#dropzone").classList.add("dragover"); });
$("#dropzone").addEventListener("dragleave", () => $("#dropzone").classList.remove("dragover"));
$("#dropzone").addEventListener("drop", (event) => {
  event.preventDefault();
  $("#dropzone").classList.remove("dragover");
  const file = event.dataTransfer.files[0];
  if (file) prepareUpload(file);
});
$("#use-link").addEventListener("click", async () => {
  const value = $("#youtube-url").value.trim();
  if (!parseYouTubeId(value)) return showToast("Paste a valid public YouTube video URL.");
  await releaseUploadedVideo();
  state.videoToken = null;
  state.youtubeUrl = value;
  fileReady.classList.add("hidden");
  $("#youtube-ready").classList.remove("hidden");
  clearConversation();
  setupVideoPreview();
  setVideoReady();
});
$("#youtube-url").addEventListener("keydown", (event) => { if (event.key === "Enter") { event.preventDefault(); $("#use-link").click(); } });
$("#remove-video").addEventListener("click", async () => { await releaseUploadedVideo(); resetVideo(); });
$("#remove-link").addEventListener("click", resetVideo);
$("#question-form").addEventListener("submit", (event) => { event.preventDefault(); ask(questionInput.value); });
questionInput.addEventListener("input", () => {
  questionInput.style.height = "auto";
  questionInput.style.height = `${Math.min(questionInput.scrollHeight, 90)}px`;
  updateComposer();
});
questionInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); $("#question-form").requestSubmit(); }
});
document.querySelectorAll(".suggestion").forEach((button) => button.addEventListener("click", () => ask(button.dataset.question)));
$("#settings-toggle").addEventListener("click", () => {
  accessCodeInput.value = sessionStorage.getItem("framewise-access-code") || "";
  $("#settings-dialog").showModal();
});
$("#save-access").addEventListener("click", () => {
  sessionStorage.setItem("framewise-access-code", accessCodeInput.value.trim());
  $("#settings-dialog").close();
  showToast("Access code saved for this browser session.");
});
window.addEventListener("beforeunload", () => { if (state.previewUrl) URL.revokeObjectURL(state.previewUrl); });
updateComposer();
