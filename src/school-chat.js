import { avatarNickname } from "./avatar-label.js";
import { normalizeSchoolChatMessage, SCHOOL_CHAT_MESSAGE_LIMIT } from "./school-chat-text.js";
import "./school-chat.css";

const maxMessages = 50;
const editable = "input, textarea, select, [contenteditable]:not([contenteditable=false])";
const invalidDraft = `改行や使用できない文字を含めず、${SCHOOL_CHAT_MESSAGE_LIMIT}文字以内で入力してください。`;
const errors = {
  chat_rate_limit: "少し待ってから、もう一度送信してください。",
  chat_timeout: "送信を確認できませんでした。チャット欄を確認してから再送してください。",
};

export function createSchoolChat({ client, canvas, canOpen, onOpen }) {
  const get = id => document.getElementById("school-chat-" + id);
  const dock = get("dock"), opener = get("open"), unreadBadge = get("unread"), preview = get("preview");
  const dialog = get("dialog"), input = get("input"), send = get("send"), log = get("log");
  const empty = get("empty"), status = get("status");
  let available = false, identity = null, session = 0, sending = false, composing = false;
  let unread = 0, previewTimer = null;
  input.maxLength = SCHOOL_CHAT_MESSAGE_LIMIT * 2;

  function renderUnread() {
    unreadBadge.hidden = unread === 0;
    unreadBadge.textContent = unread >= 100 ? "99+" : String(unread);
    opener.setAttribute("aria-label", unread ? `チャット、未読${unreadBadge.textContent}件` : "チャット");
  }
  function hidePreview() {
    clearTimeout(previewTimer);
    preview.hidden = true;
    preview.textContent = "";
  }
  function updateInput(editing = false) {
    const valid = Boolean(normalizeSchoolChatMessage(input.value));
    send.disabled = !available || sending || composing || !valid;
    if (editing && !sending && !composing) status.textContent = !valid && input.value.trim() ? invalidDraft : "";
  }
  function fitViewport() {
    const viewport = window.visualViewport;
    if (!dialog.open || !viewport) return;
    const obscured = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    dialog.style.setProperty("--chat-keyboard", `${obscured}px`);
    dialog.style.setProperty("--chat-visible-height", `${viewport.height}px`);
  }
  function open() {
    if (!available || !identity || !canOpen() || dialog.open) return false;
    onOpen();
    if (document.activeElement === document.body) canvas.focus({ preventScroll: true });
    dialog.showModal();
    input.focus({ preventScroll: true });
    fitViewport();
    log.scrollTop = log.scrollHeight;
    unread = 0;
    renderUnread();
    hidePreview();
    return true;
  }
  function composed(event) {
    // Some browsers still use 229 for the key that accepts an IME candidate.
    return composing || event.isComposing || event.keyCode === 229;
  }
  async function submit() {
    if (!dialog.open || !available || sending || composing) return;
    const draft = input.value, current = session;
    if (!draft.trim()) return;
    if (!normalizeSchoolChatMessage(draft)) {
      status.textContent = invalidDraft;
      return;
    }
    sending = true;
    status.textContent = "送信中…";
    updateInput();
    try {
      await client.sendChat(draft);
      if (current !== session) return;
      if (input.value === draft) input.value = "";
      status.textContent = "";
    } catch (error) {
      if (current === session) status.textContent = errors[error.code] ?? "送信できませんでした。接続を確認して再送してください。";
    } finally {
      if (current === session) {
        sending = false;
        updateInput(!status.textContent);
      }
    }
  }
  function setAvailable(value) {
    if (available === value) return;
    available = value;
    dock.hidden = !available || !identity;
    if (!available && dialog.open) dialog.close();
    updateInput();
  }

  opener.addEventListener("click", open);
  get("close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (composing) event.preventDefault(); });
  dialog.addEventListener("close", () => { if (!dialog.open) { composing = false; updateInput(); } });
  window.visualViewport?.addEventListener("resize", fitViewport);
  window.visualViewport?.addEventListener("scroll", fitViewport);
  document.addEventListener("keydown", event => {
    if (!available || event.defaultPrevented || event.code !== "KeyT" || event.repeat ||
        event.ctrlKey || event.altKey || event.metaKey || composed(event) || event.target?.closest?.(editable)) return;
    if (open()) { event.preventDefault(); event.stopPropagation(); }
  }, { capture: true });
  input.addEventListener("compositionstart", () => { composing = true; updateInput(); });
  input.addEventListener("compositionend", () => { composing = false; updateInput(true); });
  input.addEventListener("input", () => updateInput(true));
  input.addEventListener("keydown", event => {
    if (event.key !== "Enter" || composed(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) void submit();
  });
  send.addEventListener("click", () => { void submit(); });

  client.subscribe((state, event) => {
    if (event === "pose") return;
    const next = state.user && !state.user.namePending && state.world ? state.user.id + ":" + state.world.id : null;
    if (next === identity) return;
    identity = next;
    session++;
    sending = composing = false;
    if (dialog.open) dialog.close();
    dock.hidden = !available || !identity;
    log.replaceChildren();
    empty.hidden = false;
    input.value = status.textContent = "";
    unread = 0;
    renderUnread();
    hidePreview();
    updateInput();
  });
  client.subscribeChat(({ name, role, message }) => {
    if (!identity) return;
    const follow = log.scrollHeight - log.clientHeight - log.scrollTop < 20;
    const line = document.createElement("p"), author = document.createElement("strong");
    const nickname = avatarNickname(name);
    author.dataset.role = role;
    author.textContent = nickname;
    line.append(author, document.createTextNode(" " + message));
    log.append(line);
    if (log.childElementCount > maxMessages) log.firstElementChild.remove();
    empty.hidden = true;
    if (dialog.open) {
      if (follow) log.scrollTop = log.scrollHeight;
      return;
    }
    unread = Math.min(100, unread + 1);
    renderUnread();
    hidePreview();
    preview.textContent = `${nickname}  ${message}`;
    preview.hidden = false;
    previewTimer = setTimeout(hidePreview, 6500);
  });
  return { setAvailable };
}
