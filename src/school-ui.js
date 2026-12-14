import { parseSchoolInvite, schoolInviteURL } from "./school-client.js";
import { createGoogleIdentityLoader } from "./google-identity.js";
import { normalizeStudentLoginId, normalizeStudentPassword, validStudentLoginId, validStudentPassword } from "./student-credentials.js";
import "./school.css";
import { describeWorkLocation, exhibitTitle } from "./workshop-presentation.js";

const ERROR_TEXT = {
  invalid_student_login: "IDまたはパスワードが違います。先生から受け取った内容を確認してください。",
  invalid_student_login_id: "先生から受け取ったIDを入力してください。s01のように、数字は2桁です。",
  invalid_student_pin_format: "先生から受け取った数字4桁を入力してください。先頭の0も必要です。",
  student_reset_conflict: "ほかの先生がこの生徒のパスワードを更新しました。必要に応じてもう一度発行してください。",
  student_id_required: "Googleログインは登録済みの先生専用です。生徒は先生が発行したID・パスワードを使ってください。",
  name_required: "最初にアバターの名前を入力してください。",
  name_taken: "その名前は先生または別の生徒が使っています。別の名前にしてください（英字の大文字・小文字は区別しません）。",
  student_name_reserved: "生徒01〜生徒30は、それぞれのIDの初期表示名です。別の名前にしてください。",
  invalid_avatar_design: "選んだデザインを保存できませんでした。編集画面を開き直してください。",
  avatar_edit_conflict: "同じアカウントで別の変更がありました。少し待ってからもう一度保存してください。",
  invalid_avatar_name: "名前は20文字以内で、見える文字を使ってください。メールアドレスや見えない制御文字は使えません。",
  invalid_name: "名前を1〜20文字で入力してください。",
  classroom_not_ready: "先生がログインするとワールドが準備されます。",
  school_not_configured: "共同教室は準備中です。先生に確認してから再接続してください。",
  school_unavailable: "共同教室に接続できません。接続が戻るまで操作を停止しています。",
  login_required: "ログインが必要です。生徒はID・パスワード、先生はGoogleでログインしてください。",
  invalid_join_code: "先生から受け取った12文字の参加コード、または招待URLを入力してください。",
  join_code_not_found: "参加コードが見つかりません。先生に確認してください。",
  class_full: "この教室は30人の生徒で満員です。先生に確認してください。",
  teacher_full: "このワールドに登録できる先生は4人までです。管理者に確認してください。",
  room_full: "同時参加人数の上限に達しました。しばらくしてからもう一度開いてください。",
  other_teacher_world: "先生は自分が作成した教室のみ開けます。",
  teacher_required: "この操作はワールドを作成した先生だけができます。",
  object_not_found: "この作品はすでに回収されています。生徒一覧を確認してください。",
  student_work_required: "生徒が配置した作品を選んでください。",
  gather_members_changed: "参加人数が変わりました。対象人数を確認して、もう一度お試しください。",
  gather_rate_limit: "続けて呼び出すときは5秒ほどお待ちください。",
  gather_timeout: "呼び出し結果を確認できませんでした。教室の接続を確認してください。",
  object_owner_required: "この作品を操作する権限がありません。",
  stale_revision: "ほかの人の変更が先に保存されました。最新状態に更新したので、内容を確認してもう一度操作してください。",
  session_expired: "ログイン期限が切れました。生徒はID・パスワード、先生はGoogleでログインし直してください。",
  room_login_required: "ログインまたは教室への参加が必要です。",
  connected_elsewhere: "このブラウザーの別のタブが教室に入りました。活動を続けるにはそのタブを開いてください。",
  connection_lost: "通信が切れました。接続が戻るまで作品の操作はできません。",
  connection_closed: "ワールドとの接続が閉じられました。共同教室の画面から再接続してください。",
  websocket_unavailable: "このブラウザではワールドに接続できません。学校で使用しているブラウザで開き直してください。",
  world_unavailable: "ワールドの情報を読み込めませんでした。通信を確認して再接続してください。",
  session_or_membership_expired: "ワールドへの参加を確認できませんでした。再接続してください。",
  request_timeout: "応答を確認できませんでした。保存状態を確認してから再操作してください。",
  edit_timeout: "配置の応答を確認できません。最新状態を読み直してから確認してください。",
  restore_recovery_pending: "ワールドの復元を安全に確認しています。少し待って再接続してください。",
  login_rate_limit: "ログインの試行が多いため、時間をおいてからやり直してください。",
  gis_unavailable: "Googleログインを読み込めませんでした。通信・ブラウザの制限を確認し、もう一度お試しください。",
  invalid_csrf: "ログインの準備が更新されました。生徒はID・パスワードで再試行し、先生はGoogleログインを表示し直してください。",
  already_logged_in: "このブラウザではログイン済みです。教室を選んで参加してください。",
  google_keys_unavailable: "Googleの本人確認に必要な公開鍵を取得できませんでした。1分ほど待ってから、もう一度Googleログインを表示してください。",
  invalid_token: "Googleのログイン情報を確認できませんでした。もう一度Googleログインを表示し、アカウントを選び直してください。",
  login_challenge_required: "ログインの準備情報が見つかりません。生徒はIDで再試行し、先生はGoogleログインを表示し直してください。続く場合は、このサイトのCookieが許可されているか確認してください。",
  login_challenge_expired: "ログインの準備が期限切れ、または使用済みです。生徒はIDで再試行し、先生はGoogleログインを表示し直してください。",
  invalid_origin: "ログインするページのURLを確認できませんでした。https://metaquest001.gigach.net/ を開き直してお試しください。",
  login_cancelled: "ログイン中にアカウントの状態が変わりました。現在の状態を確認し、生徒はIDで再試行、先生はGoogleログインを表示し直してください。",
  login_failed: "ログインの通信を完了できませんでした。通信を確認して、生徒はIDで再試行、先生はGoogleログインを表示し直してください。",
};
export function explainSchoolError(error) {
  const code = error?.code ?? error?.message ?? error;
  return ERROR_TEXT[code] ?? "共同教室の操作を完了できませんでした。状態を確認してもう一度お試しください。";
}
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function inputField(labelText, { type = "text", value = "", maxLength, id } = {}) {
  const label = element("label", undefined, "school-field");
  const input = element("input"); input.type = type; input.value = value;
  if (maxLength) input.maxLength = maxLength;
  if (id) input.id = id;
  label.append(element("span", labelText), input); return { label, input };
}
function actionButton(text, handler, id) {
  const button = element("button", text); button.type = "button";
  if (id) button.id = id;
  button.addEventListener("click", handler); return button;
}
const loadGoogleIdentity = createGoogleIdentityLoader();

export function createSchoolUI({ client, button, onBeforeOpen = () => {}, onEditAvatar,
  onLocateObject = async () => false, getViewPosition = () => ({x:0,z:0}), getStation = () => null }) {
  const dialog = element("dialog", undefined, "school-dialog"); dialog.id = "school-dialog";
  dialog.setAttribute("aria-labelledby", "school-title");
  const heading = element("div", undefined, "school-heading");
  const title = element("h2", "共同教室", "school-title"); title.id = "school-title";
  const closeButton = actionButton("閉じる", () => dialog.close(), "school-close"); heading.append(title, closeButton);
  const status = element("p", "接続確認中…", "school-status"); status.id = "school-status"; status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
  const autosave=element('p','','school-autosave');autosave.id='school-autosave';autosave.setAttribute('role','status');
  const movementStatus = element("p", "", "school-note"); movementStatus.id = "school-movement-status"; movementStatus.hidden = true;
  movementStatus.setAttribute("role", "status"); movementStatus.setAttribute("aria-live", "polite");
  const content = element("div", undefined, "school-content");
  const loginTabs = element("div", undefined, "school-login-tabs");
  loginTabs.setAttribute("role", "tablist"); loginTabs.setAttribute("aria-label", "ログイン方法");
  let loginRole = "student", studentPanel = null, teacherPanel = null, studentEntering = false;
  const roleButtons = new Map();
  function selectLoginRole(role, focus = false) {
    if (role !== loginRole) {
      googleGeneration++;
      preparingGoogle = 0;
      if (studentPanel && role === "teacher") {
        const password = studentPanel.querySelector("#student-password");
        password.value = ""; password.setAttribute("aria-invalid", "false");
      }
    }
    loginRole = role;
    if (!state.user) {
      title.textContent = role === "teacher" ? "先生の入り口" : "生徒の入り口";
      if (!state.configured && state.error) setStatus(explainSchoolError(state.error), true);
      else setStatus(role === "teacher" ? "登録済みの先生のGoogleアカウントを選んでください。" : "先生から受け取ったIDとパスワードを入力してください。");
    }
    for (const [id, tab] of roleButtons) {
      tab.setAttribute("aria-selected", String(id === role)); tab.tabIndex = id === role ? 0 : -1;
    }
    if (studentPanel) studentPanel.hidden = Boolean(state.singleClassroom) && role !== "student";
    if (teacherPanel) teacherPanel.hidden = Boolean(state.singleClassroom) && role !== "teacher";
    refreshDisabled();
    if (focus) roleButtons.get(role).focus();
  }
  for (const [role, label] of [["teacher", "先生 · Google"], ["student", "生徒 · ID"]]) {
    const tab = actionButton(label, () => {
      selectLoginRole(role);
      if (role === "student") dialog.querySelector("#student-login-id")?.focus();
      else if (state.configured) void showGoogleButton();
    }, `${role}-login-tab`);
    tab.setAttribute("role", "tab"); tab.setAttribute("aria-controls", `${role}-login-panel`);
    tab.addEventListener("keydown", event => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
      event.preventDefault(); selectLoginRole(event.key === "Home" ? "teacher" : event.key === "End" ? "student" : loginRole === "student" ? "teacher" : "student", true);
      if(loginRole==='teacher'&&state.configured)void showGoogleButton();
    });
    roleButtons.set(role, tab); loginTabs.append(tab);
  }
  const privacy = element("a", "ログイン・作品保存について（プライバシー）"); privacy.href = "/privacy.html";
  const body = element("div", undefined, "school-body");
  body.append(loginTabs, status, autosave, movementStatus, content);
  const footer = element("div", undefined, "school-footer"); footer.append(privacy);
  const logout = command("ログアウト", () => perform(() => client.logout(), "ログアウトしました。操作を再開するにはログインしてください。"), "school-logout");
  logout.hidden = true; footer.append(logout);
  const quickLogout = document.querySelector("#school-quick-logout");
  const gatherReport = element("div", undefined, "school-gather-report");
  gatherReport.id = "school-gather-report";
  gatherReport.setAttribute("role", "status");
  gatherReport.hidden = true;
  dialog.append(heading, gatherReport, body, footer); document.body.append(dialog);
  const summary = document.querySelector("#school-summary");
  let state = client.getState(), renderKey = "", busy = false, googleGeneration = 0, preparingGoogle = 0;
  let googleHost = null, participantLabel = null, roomConnection = null;
  let issuedCredentials = [], credentialsOwner = null;
  let updateRoster = () => {};
  let loadRoster = async () => {};
  let gatherError = "";
  function updateGatherReport() {
    const { gather } = state;
    const work = gather && state.objects.find(item => item.id === gather.id);
    if (state.user?.role !== "teacher" || state.connection !== "connected") gatherError = "";
    gatherReport.hidden = state.user?.role !== "teacher" || !(gatherError || work);
    if (gatherReport.hidden) return;
    const text = gatherError || `「${exhibitTitle(work)}」へ呼び出し　移動確認 ${gather.arrived} / ${gather.count}人` +
      `　未確認 ${gather.count - gather.arrived - gather.failed}人　移動できず ${gather.failed}人`;
    if (gatherReport.textContent !== text) gatherReport.textContent = text;
  }
  const inviteCode = parseSchoolInvite(globalThis.location?.href ?? "");
  function setStatus(text, error = false) { status.hidden = !text; if (status.textContent !== text) status.textContent = text; status.classList.toggle("is-error", error); }
  function updateMovementStatus() {
    const text = state.movementWarning === "pose_rate_limit" ? "移動の共有を一時的に制限しています。少し待って移動してください。" : "";
    if (movementStatus.textContent !== text) movementStatus.textContent = text;
    movementStatus.hidden = !text;
  }
  async function perform(task, message) {
    if (busy) return;
    busy = true; refreshDisabled(); setStatus("処理中…");
    try {
      await task();
      if (message) setStatus(message);
      else if (status.textContent === "処理中…") setStatus("");
    }
    catch (error) { setStatus(explainSchoolError(error), true); }
    finally { busy = false; refreshDisabled(); }
  }
  function refreshDisabled() {
    for (const item of dialog.querySelectorAll("button[data-school-action]")) item.disabled = busy || item.dataset.unavailable === "true";
    for (const tab of roleButtons.values()) tab.disabled = busy;
    const googleButton = dialog.querySelector("#school-login");
    if (googleButton && preparingGoogle) googleButton.disabled = true;
    if (quickLogout) quickLogout.disabled = busy;
  }
  function command(text, handler, id, unavailable = false) {
    const node = actionButton(text, handler, id); node.dataset.schoolAction = "true"; node.dataset.unavailable = String(unavailable); return node;
  }
  async function showGoogleButton() {
    if (busy || preparingGoogle) return;
    const generation = ++googleGeneration;
    preparingGoogle = generation;
    googleHost?.replaceChildren();
    const retryButton=dialog.querySelector('#school-login');if(retryButton)retryButton.hidden=false;
    setStatus("Googleログインを準備しています…");
    refreshDisabled();
    try {
      const [login, googleId] = await Promise.all([client.prepareGoogleLogin(), loadGoogleIdentity()]);
      if (generation !== googleGeneration || !dialog.open || client.getState().user || (state.singleClassroom&&loginRole!=='teacher')) return;
      const host = googleHost;
      if (!host?.isConnected) return;
      host.replaceChildren();
      googleId.initialize({ client_id: login.clientId, nonce: login.nonce, auto_select: false, ux_mode: "popup",
        callback: async (response) => {
          if (generation !== googleGeneration || !dialog.open || !response?.credential || (state.singleClassroom&&loginRole!=='teacher')) return;
          // No One Tap, no access/refresh token storage, no external account
          // revocation: this GCP consent application is shared with another app.
          await perform(() => client.login(response.credential), "ログインしました。");
          if (!client.getState().user && generation === googleGeneration) {
            host.replaceChildren(element("p", "ログインを表示し直してから再試行してください。", "school-note"));
            const retry=dialog.querySelector('#school-login');if(retry)retry.hidden=false;
          }
        } });
      googleId.renderButton(host, { type: "standard", theme: "outline", size: "large", text: "signin_with", shape: "rectangular", width: Math.max(220, Math.min(320, host.clientWidth || dialog.clientWidth - 50)), locale: "ja" });
      const retry=dialog.querySelector('#school-login');if(retry)retry.hidden=true;
      setStatus("登録済みの先生のGoogleアカウントを選んでください。");
    } catch (error) {
      if (generation === googleGeneration && dialog.open) setStatus(explainSchoolError(error), true);
    } finally {
      if (preparingGoogle === generation) { preparingGoogle = 0; refreshDisabled(); }
    }
  }
  function renderGuest() {
    studentPanel = teacherPanel = null;
    if (state.singleClassroom) {
      const form = element("form", undefined, "school-section");
      form.id = "student-login-panel"; form.setAttribute("role", "tabpanel"); form.setAttribute("aria-labelledby", "student-login-tab"); studentPanel = form;
      form.noValidate = true;
      const id = inputField("ID", { id: "student-login-id", maxLength: 40 }); id.input.autocomplete = "username"; id.input.required = true; id.input.spellcheck = false; id.input.autocapitalize = "none"; id.input.placeholder = "例：s01";
      const password = inputField("パスワード（数字4桁）", { id: "student-password", type: "password", maxLength: 128 });
      password.input.autocomplete = "current-password";
      password.input.inputMode = "numeric";
      password.input.required = true;
      for (const field of [id.input, password.input]) {
        field.setAttribute("aria-describedby", "school-status");
        field.addEventListener("input", () => field.removeAttribute("aria-invalid"));
      }
      const submit = element("button", "ワールドに入る"); submit.type = "submit"; submit.dataset.schoolAction = "true";
      form.append(id.label, password.label, submit);
      form.addEventListener("submit", event => {
        event.preventDefault();
        if (busy) return;
        const loginId = normalizeStudentLoginId(id.input.value), secret = normalizeStudentPassword(password.input.value);
        const invalid = !validStudentLoginId(loginId) ? [id.input, "invalid_student_login_id"] :
          !validStudentPassword(secret) ? [password.input, "invalid_student_pin_format"] : null;
        if (invalid) {
          const [field, code] = invalid;
          field.setAttribute("aria-invalid", "true"); setStatus(explainSchoolError(code), true); field.focus();
          return;
        }
        id.input.value = loginId;
        password.input.value = "";
        studentEntering = true;
        void perform(async () => {
          setStatus("IDとパスワードを確認しています…");
          try { await client.loginStudent(loginId, secret); }
          catch (error) {
            studentEntering = false;
            if (dialog.open && loginRole === "student" && !state.user && error.code === "invalid_student_login") {
              password.input.setAttribute("aria-invalid", "true"); password.input.focus();
            }
            if (error.code === "request_timeout") {
              setStatus("ログインの応答がありません。通信を確認して、もう一度ワールドに入ってください。", true);
              return;
            }
            throw error;
          }
        });
      });
      content.append(form);
    }
    const section = element("section", undefined, "school-section");
    section.id = "teacher-login-panel"; teacherPanel = section;
    if (state.singleClassroom) { section.setAttribute("role", "tabpanel"); section.setAttribute("aria-labelledby", "teacher-login-tab"); }
    if (!state.singleClassroom) section.append(element("h3", "1. Googleでログイン"));
    const help=element('details');help.append(element('summary','Googleの確認画面について'),element("p", "Googleの確認画面で「教職員異動検索」と表示される場合があります。登録済みの先生のGoogleアカウントを選んでください。", "school-note"));
    const googleButton = command("Googleでログイン", showGoogleButton, "school-login", !state.configured);
    googleHost = element("div", undefined, "school-google"); googleHost.id = "school-google";
    const retryButton = command("共同教室に再接続・設定を再確認", () => perform(async () => {
      const next = await client.init({ recheck: true });
      if (!next.configured || next.error) throw new Error(next.error ?? "school_not_configured");
    }, "共同教室の接続を確認しました。"), "school-retry");
    // This remains reachable even when initial config/session failed. It only
    // retries our own API; Google scripts stay lazy until the login button click.
    const recovery=element('details');recovery.append(element('summary','ログインできないとき'),retryButton);
    section.append(googleButton, googleHost, help, recovery);
    if (inviteCode) section.append(element("p", `招待コード ${inviteCode} を受け取りました。ログイン後、「この教室に参加」を押してください。`, "school-note"));
    content.append(section);
    if (state.singleClassroom) selectLoginRole(loginRole);
  }
  function renderAccount() {
    const section = element("section", undefined, "school-section");
    if (!state.user.namePending && onEditAvatar) {
      section.append(command("キャラクター・表示名を変更", onEditAvatar, "school-open-avatar"));
      content.append(section); return;
    }
    section.append(element("h3", state.user.namePending ? "最初に、表示する名前を決めましょう" : "名前・色の変更"));
    const row = element("div", undefined, "school-row");
    if (state.user.namePending) section.append(element("p", state.user.nameConflict
      ? "以前の名前がほかの人と重複しています。別の名前を決めてください。あなたのSTL・配置場所はそのまま残っています。"
      : "最初に、みんなに見える名前を決めましょう。本名でなくても大丈夫です。保存するとワールドに入ります。"));
    section.append(element("p", "先生・生徒で同じ名前は使えません。名前を変えても自分の作品は引き継がれます。", "school-note"));
    const name = inputField("頭の上に表示する名前（20文字まで）", { value: state.user.namePending ? "" : state.user.name, maxLength: 40, id: "school-avatar-name" });
    const color = inputField("色", { type: "color", value: state.user.color, id: "school-avatar-color" });
    row.append(name.label, color.label); section.append(row);
    const actions = element("div", undefined, "school-actions");
    actions.append(command(state.user.namePending ? "この名前でワールドに入る" : "アバターを保存", () => perform(() => client.updateAvatar({ name: name.input.value, color: color.input.value }), "名前と色を保存しました。次回も同じIDで続きを開けます。"), "school-avatar-save"));
    section.append(actions); content.append(section);
  }
  function renderEntry() {
    if (state.user.namePending) return;
    if (state.singleClassroom) {
      content.append(command("ワールドに接続", () => perform(async () => {
        studentEntering = state.user?.role === "student";
        setStatus("ワールドへの接続を準備しています…");
        await client.enterClassroom();
      }), "school-classroom-enter"));
      if (state.user.role === "teacher") renderStudents();
      return;
    }
    const section = element("section", undefined, "school-section"); section.append(element("h3", "教室に参加"));
    const code = inputField("先生の参加コード・招待URL", { value: inviteCode ?? "", maxLength: 300, id: "school-join-code" });
    code.input.autocomplete = "off"; code.input.spellcheck = false;
    section.append(code.label, command("この教室に参加", () => perform(() => client.joinWorld(parseSchoolInvite(code.input.value) ?? code.input.value), "教室を開きました。接続完了後に共同活動できます。"), "school-join"));
    section.append(element("p", "先生がURLまたは12文字のコードを配ります。招待URLだけでは参加せず、ログイン後に自分で参加ボタンを押します。", "school-note"));
    if (state.worlds.length) {
      const label = element("label", undefined, "school-field"); label.append(element("span", "以前に参加した教室"));
      const select = element("select"); select.id = "school-world-list";
      for (const world of state.worlds) { const item = element("option", world.name); item.value = world.id; select.append(item); }
      if (state.world) select.value = state.world.id;
      label.append(select); section.append(label, command("続きを開く", () => perform(() => client.openWorld(select.value), "教室を開きました。"), "school-world-open"));
    }
    if (state.user.role === "teacher") {
      const name = inputField("新しい教室の名前", { value: "岡崎駅 クラスワールド", maxLength: 40, id: "school-world-name" });
      section.append(element("h3", "先生：教室を作る"), name.label,
        command("教室を作成", () => perform(() => client.createWorld(name.input.value), "教室を作成しました。招待URLまたはコードを生徒に配ってください。"), "school-world-create"));
    }
    content.append(section);
  }
  function renderStudents() {
    const section = element("section", undefined, "school-section"); section.id = "school-students";
    const heading = element("div", undefined, "student-roster-heading");
    heading.append(element("h3", "生徒一覧・作品の場所"));
    const count = inputField("発行する人数", { type: "number", value: "1", id: "student-issue-count" }); count.input.min = "1"; count.input.max = "30";
    const output = element("textarea"); output.id = "student-issued-credentials"; output.readOnly = true; output.hidden = !issuedCredentials.length; output.rows = 8; output.setAttribute("aria-label", "今回発行したIDと4桁のパスワード");
    const credentialText = () => "ID\tパスワード\n" + issuedCredentials.map(row => `${row.loginId}\t${row.password}`).join("\n");
    if (issuedCredentials.length) output.value = credentialText();
    const note = element("p", "数字4桁のパスワードは発行・再発行したときに表示されます。先頭の0も含めて控え、各生徒には本人の1行だけを渡してください。", "school-note");
    const roster = element("div"); roster.id = "student-roster-list";
    const filters = element("div", undefined, "student-roster-filters"); filters.hidden = true;
    const search = inputField("生徒・作品を検索", { type: "search", id: "student-roster-search" });
    search.input.placeholder = "名前・ID・作品名を入力";
    const placedLabel = element("label", undefined, "student-roster-toggle"), placedOnly = element("input");
    placedOnly.type = "checkbox"; placedOnly.id = "student-roster-placed";
    placedLabel.append(placedOnly, element("span", "作品を配置している生徒だけ"));
    const countSummary = element("p", undefined, "school-note"); countSummary.id = "student-roster-count"; countSummary.setAttribute("role", "status");
    filters.append(search.label, placedLabel, countSummary);
    search.input.addEventListener("input", () => updateRoster());
    placedOnly.addEventListener("change", () => updateRoster());
    let students = null, rosterKey = "", cancelConfirmation;
    function gatherControls(work, student, online) {
      const group = element("div", undefined, "gather-controls");
      const confirmBox = element("div", undefined, "gather-confirm");
      confirmBox.hidden = true;
      const revision = state.revision;
      const cancel = () => { confirmBox.hidden = true; show.hidden = false; cancelConfirmation = null; };
      const show = command("全生徒を呼び出す", () => {
        cancelConfirmation?.();
        cancelConfirmation = cancel;
        show.hidden = true; confirmBox.hidden = false; back.focus();
      }, undefined, state.connection !== "connected" || !online);
      show.className = "gather-action";
      show.setAttribute("aria-label", `${exhibitTitle(work)}に全生徒を呼び出す`);
      const back = command("キャンセル", () => { cancel(); show.focus(); });
      const send = command(`${online}人を呼び出す`, () => perform(async () => {
        cancel();
        gatherError = "";
        try { await client.gatherStudents(work.id, online, revision); }
        catch (error) { gatherError = explainSchoolError(error); updateGatherReport(); }
        show.focus();
      }));
      send.className = "gather-action";
      confirmBox.append(element("p", `${student.name}さんの「${exhibitTitle(work)}」へ、接続中の生徒全員（${online}人）を移動します。先生は今の場所に残ります。`), back, send);
      group.append(show, confirmBox);
      return group;
    }
    const issuePanel = element("details", undefined, "student-issuance"); issuePanel.id = "student-issue-panel";
    const showSecrets = result => {
      // Socket arrival may rerender the dialog during issuance. Keep this one
      // response in volatile UI memory and update the CURRENT textarea, not a
      // detached closure node. Never persist passwords in browser storage.
      issuedCredentials = result.credentials; credentialsOwner = state.user?.id;
      const current = dialog.querySelector("#student-issued-credentials") ?? output;
      current.hidden = false; current.value = credentialText();
      current.focus(); current.select();
    };
    async function refreshRoster() {
      const owner = state.user?.id, world = state.world?.id;
      const result = await client.students();
      if (!roster.isConnected || state.user?.id !== owner || state.world?.id !== world) return;
      students = result.students; filters.hidden = false; rosterKey = ""; updateRoster();
    }
    loadRoster=refreshRoster;
    updateRoster = () => {
      if (!students || !roster.isConnected) return;
      const query = search.input.value.trim().normalize("NFKC").toLocaleLowerCase("ja");
      const online = state.connection === "connected" ? state.participants.filter(p => p.role === "student").length : 0;
      const key = JSON.stringify([state.world?.id, state.connection, state.revision, state.objects, online, query, placedOnly.checked]);
      if (key === rosterKey) return;
      cancelConfirmation?.();
      rosterKey = key; roster.replaceChildren();
      const placedOwners = new Set(state.objects.map(item => item.ownerId));
      const matching = new Set(state.objects.filter(item => exhibitTitle(item).normalize("NFKC").toLocaleLowerCase("ja").includes(query)).map(item => item.ownerId));
      const visible = students.filter(student => (!query || matching.has(student.id) || `${student.name} ${student.loginId}`.normalize("NFKC").toLocaleLowerCase("ja").includes(query)) &&
        (!placedOnly.checked || placedOwners.has(student.id)));
      const owners = new Set(students.map(student => student.id));
      const placed = state.objects.filter(work => owners.has(work.ownerId)).length;
      countSummary.textContent = `表示 ${visible.length} / ${students.length}人 · 生徒の作品 ${placed}点 · 接続中の生徒 ${online}人`;
      if (!visible.length) roster.append(element("p", students.length ? "条件に合う生徒はいません。検索文字や絞り込みを変えてください。" : "まだ生徒IDを発行していません。", "school-note"));
      for (const student of visible) {
        const row = element("section", undefined, "student-placement-row");
        row.dataset.studentId = student.id;
        const studentHeading = element("div", undefined, "student-work-heading");
        const objects = state.objects.filter(item => item.ownerId === student.id);
        studentHeading.append(element("h4", `${student.slot}. ${student.name} (${student.loginId})`),
          element("span", state.connection !== "connected" ? "再接続後に配置を確認できます。" :
            objects.length ? `配置中 ${objects.length}点` : "配置中の作品はありません。", "school-note"),
          command("パスワード再発行", () => {
            if (!confirm("この生徒に新しい4桁のパスワードを発行しますか？以前のパスワードは使えなくなります。ID・名前・作品は引き継がれます。")) return;
            void perform(async () => showSecrets(await client.students("reset", { id: student.id })), "新しい4桁のパスワードを本人に渡してください。");
          }));
        row.append(studentHeading);
        for (const item of objects) {
          const card = element("div", undefined, "student-work");
          card.dataset.objectId = item.id;
          card.append(element("strong", exhibitTitle(item)),
            element("p", describeWorkLocation(item.position, getViewPosition(), getStation()), "school-note"));
          if (item.description) card.append(element("p", item.description, "school-note"));
          const actions = element("div", undefined, "student-work-actions");
          actions.append(command("📍 作品を見に行く", () => perform(async () => {
            dialog.close();
            if (!await onLocateObject(item.id)) {
              await open(); setStatus("作品の地面を確認できませんでした。読み込み後にもう一度お試しください。", true);
            }
          }), undefined, state.connection !== "connected"));
          actions.append(gatherControls(item, student, online));
          actions.append(command("生徒のホットバーへ戻す", () => perform(async () => {
            await client.editObject("object.delete", { id: item.id });
          }, `「${exhibitTitle(item)}」の配置を解除しました。${student.name}のSTLはホットバーから再び使えます。`),
          undefined, state.connection !== "connected"));
          card.append(actions);
          row.append(card);
        }
        roster.append(row);
      }
      refreshDisabled();
    };
    heading.append(command("一覧を更新", () => perform(refreshRoster, "生徒一覧を更新しました。"), "student-roster"));
    issuePanel.append(element("summary", "新しい生徒IDを発行"), note, count.label, command("ID・パスワードを発行", () => perform(async () => {
      showSecrets(await client.students("issue", { count: Number(count.input.value) })); await refreshRoster();
    }, "発行しました。表示された情報を控えてください。"), "student-issue"));
    section.append(heading, issuePanel, output, filters, roster);
    content.append(section);
  }
  function renderRoom() {
    if (!state.world) return;
    const section = element("section", undefined, "school-section school-current"); section.id = "school-current-world";
    section.append(element("h3", `現在の教室：${state.world.name}`));
    participantLabel = element("p", undefined, "school-note"); participantLabel.id = "school-participants";
    roomConnection = element("p", undefined, "school-note"); roomConnection.id = "school-connection";
    const workNote = state.singleClassroom && state.user.role === "teacher"
      ? "「生徒一覧・作品の場所」から作品を見に行ったり、接続中の全生徒を作品の周りに呼び出したりできます。"
      : "自分が読み込んだSTLを配置・変更できます。教室に置いた作品は、ほかの参加者にも見えます。";
    section.append(participantLabel, roomConnection, element("p", workNote, "school-note"));
    if(!state.singleClassroom){const actions = element("div", undefined, "school-actions");actions.append(command("教室を退出", () => client.leaveWorld(), "school-world-leave")); section.append(actions);}
    if (state.world.joinCode && state.user.role === "teacher") {
      if (!state.singleClassroom) {
      section.append(element("p", "生徒に配る参加コード", "school-note"));
      const code = element("code", state.world.joinCode, "school-invite-code"); code.id = "school-invite-code"; section.append(code);
      const invite = inputField("配布用URL（閲覧のみでは参加しません）", { value: schoolInviteURL(globalThis.location.origin, state.world.joinCode), id: "school-invite-url" });
      invite.input.readOnly = true; section.append(invite.label);
      section.append(command("招待URLをコピー", async () => {
        try { await navigator.clipboard.writeText(invite.input.value); setStatus("招待URLをコピーしました。Classroomなどで配ってください。"); }
        catch { invite.input.focus(); invite.input.select(); setStatus("URL欄を選択しました。ブラウザのコピー操作でコピーしてください。"); }
      }, "school-invite-copy"));
      }
      const advanced=element('details');advanced.id='school-save-details';advanced.append(element('summary','詳細：復元ポイント・巻き戻し'),element("p", "復元ポイントを使うと、教室を授業中のある時点へ戻せます。", "school-note"));
      section.append(advanced);
      advanced.append(command("復元ポイントを追加（任意）", () => perform(() => client.saveWorld(), "復元ポイントを追加しました。通常の自動保存は継続しています。"), "school-world-save", state.connection !== "connected"));
      if (state.snapshots.length) {
        const select = element("select"); select.id = "school-snapshot-list"; select.setAttribute("aria-label", "復元ポイント");
        for (const snapshot of state.snapshots) {
          const item = element("option", `${new Date(snapshot.createdAt * 1000).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })} · rev ${snapshot.revision}`); item.value = snapshot.id; select.append(item);
        }
        const confirmation = element("div", undefined, "school-restore-confirm"); confirmation.hidden = true;
        confirmation.append(element("p", "全員の作品と位置が選んだ保存時点に戻ります。現在の変更はその時点に巻き戻されます。復元しますか？"));
        let selectedSnapshot = null;
        const confirm = command("全員のワールドを復元する", () => perform(async () => {
          await client.restoreWorld(selectedSnapshot); confirmation.hidden = true;
        }, "全員のワールドを復元しました。"), "school-restore-confirm", state.connection !== "connected");
        confirmation.append(confirm, actionButton("取り消し", () => { confirmation.hidden = true; }));
        advanced.append(select, command("選んだ保存時点へ復元…", () => { selectedSnapshot = select.value; confirmation.hidden = false; confirm.focus(); }, "school-world-restore", state.connection !== "connected"), confirmation);
      }
    }
    content.append(section);
  }
  function updateConnection() {
    autosave.hidden=!state.user || state.user.namePending;
    const saveMessage = state.connection!=='connected'?'接続確認中：保存の完了を確認できません。':state.pendingSaves?'自動保存中…このままお待ちください。':state.saveError?'保存を確認できませんでした。作品の状態を確認して、もう一度操作してください。':'自動保存 ON · 作品の配置や変更を確定すると、教室に保存されます。';
    if (autosave.textContent !== saveMessage) autosave.textContent = saveMessage;
    autosave.classList.toggle('is-error',Boolean(state.saveError)||state.connection!=='connected');
    const entry = dialog.querySelector("#school-classroom-enter");
    if (entry) {
      entry.hidden = state.connection === "connected";
      entry.dataset.unavailable = String(["loading", "connecting"].includes(state.connection));
      entry.textContent = state.world || state.error ? "ワールドに再接続" : "ワールドに接続";
    }
    const description = state.connection === "connected" ? "接続中：共同活動できます" : state.connection === "reconnecting" ? "再接続中：作品操作は一時停止" : state.world ? "接続待ち・停止中：作品操作はできません" : "教室を選んでください";
    if (roomConnection) roomConnection.textContent = description;
    if (participantLabel) participantLabel.textContent = `参加者 ${state.participants.length}人（生徒最大30人） · 作品 ${state.objects.length}点`;
    if (summary) summary.textContent = state.user ? `${state.user.role === "teacher" ? "先生" : "生徒"} · ${state.world ? `${state.world.name} · ${description}` : "未参加"}` : "未ログイン：ログイン後に操作できます";
    if (button) button.textContent = state.user ? "共同教室・アカウント" : "共同教室 / ログイン";
    logout.hidden = !state.user;
    if (quickLogout) quickLogout.hidden = !state.user;
    for (const node of dialog.querySelectorAll("#school-world-save,#school-world-restore,#school-restore-confirm")) node.dataset.unavailable = String(state.connection !== "connected");
    refreshDisabled();
  }
  function render(next, event) {
    const movementChanged = state.movementWarning !== next.movementWarning;
    if (state.user && state.user.id !== next.user?.id) studentEntering = false;
    state = next;
    if (event === "pose") {
      if (movementChanged) updateMovementStatus();
      return;
    }
    updateGatherReport();
    if (event === "gather") return;
    if(state.user) title.textContent=state.user.namePending?'ワールドで使う名前':state.user.role==='teacher'?'先生の管理画面':'自分のアカウント';
    if (!state.user && !state.singleClassroom) title.textContent = "教室にログイン";
    dialog.dataset.view = state.user ? "account" : "login";
    loginTabs.hidden = Boolean(state.user) || !state.singleClassroom;
    if (credentialsOwner !== state.user?.id) { issuedCredentials = []; credentialsOwner = state.user?.id; }
    updateMovementStatus();
    const key = JSON.stringify({ configured: state.configured, singleClassroom: state.singleClassroom, user: state.user, world: state.world, worlds: state.worlds, snapshots: state.snapshots });
    if (key !== renderKey) {
      renderKey = key; googleGeneration++; preparingGoogle = 0; googleHost = participantLabel = roomConnection = null;
      content.replaceChildren();loadRoster=async()=>{};
      if (!state.user) renderGuest();
      else if (state.singleClassroom && !state.user.namePending) { renderEntry(); renderRoom(); renderAccount(); }
      else { renderAccount(); renderEntry(); if (!state.user.namePending) renderRoom(); }
      if(dialog.open&&state.user?.role==='teacher')void loadRoster().catch(error=>setStatus(explainSchoolError(error),true));
    }
    updateConnection();
    updateRoster();
    if (state.error) setStatus(state.error === "request_timeout" && studentEntering && state.user
      ? "ログイン済みです。ワールドの応答がありません。通信を確認して再接続してください。"
      : explainSchoolError(state.error), true);
    else if (studentEntering && state.user?.role === "student" && !state.user.namePending) {
      if (state.connection === "connected") {
        studentEntering = false;
        setStatus("");
        if (dialog.open) dialog.close();
      } else setStatus(state.connection === "reconnecting"
        ? "ログイン済みです。ワールドに再接続しています…"
        : "ログインしました。ワールドに接続しています…");
    }
    else if (event === "auth" || event === "state") {
      if (state.user) setStatus("");
      else if (!state.singleClassroom) setStatus("Googleアカウントでログインしてください。");
    }
  }
  async function open(role) {
    const allowed = await onBeforeOpen();
    if (allowed === false) {
      if (summary) summary.textContent = "ログイン・教室の操作は、VRを終了して2Dブラウザへ戻ってから行ってください。";
      return false;
    }
    if (!state.user && (role === "student" || role === "teacher")) selectLoginRole(role);
    if (!dialog.open) dialog.showModal();
    if(state.user?.role==='teacher'&&!state.user.namePending)void loadRoster().catch(error=>setStatus(explainSchoolError(error),true));
    if(!state.user&&loginRole==='student')dialog.querySelector('#student-login-id')?.focus();
    if(!state.user&&loginRole==='teacher'&&state.configured)void showGoogleButton();
    return true;
  }
  const clickOpen = () => { open().catch(() => {}); };
  // Opening first releases movement/pointer lock and makes any failure visible.
  const clickLogout = async () => { if (busy || !state.user || !await open()) return; logout.click(); };
  button?.addEventListener("click", clickOpen);
  quickLogout?.addEventListener("click", clickLogout);
  const unsubscribe = client.subscribe(render);
  dialog.addEventListener("close", () => {
    studentEntering = false;
    googleGeneration++; preparingGoogle = 0;
    // A rendered GIS button is bound to the old callback/challenge generation.
    // Remove it on close rather than leaving a visible button that silently
    // ignores sign-in after the dialog is reopened.
    googleHost?.replaceChildren(element("p", "もう一度「Googleでログイン」を押してください。", "school-note"));
    try { globalThis.google?.accounts?.id?.cancel(); } catch { /* No global revoke. */ }
  });
  return { open, close: () => dialog.close(), isOpen: () => dialog.open, dialog,
    destroy: () => { unsubscribe(); googleGeneration++; button?.removeEventListener("click", clickOpen); quickLogout?.removeEventListener("click", clickLogout); dialog.remove(); } };
}
