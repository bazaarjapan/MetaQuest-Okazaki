import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { describeWorkLocation, exhibitTitle } from "../src/workshop-presentation.js";
import { normalizeStudentLoginId, normalizeStudentPassword, validStudentLoginId, validStudentPassword } from "../src/student-credentials.js";

// Execute the actual DOM UI module, omitting only its CSS/import declarations.
// No client or Google behavior is implicitly invoked by initial rendering.
const source = (await readFile(new URL("../src/school-ui.js", import.meta.url), "utf8"))
  .replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
const tick = async () => { await new Promise(resolve => setImmediate(resolve)); };
function harness(initial, retry, extraClient = {}, loadIdentity) {
  class Node {
    set textContent(value) { this.textWrites = (this.textWrites ?? 0) + 1; this.textValue = value; }
    get textContent() { return this.textValue; }
    constructor(tag) { this.tagName = tag; this.children = []; this.dataset = {}; this.listeners = new Map();
      this.classList = { toggle() {} }; this.disabled = false; this.open = false; this.isConnected = true; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = [...nodes]; }
    setAttribute(name, value) { this[name] = value; }
    removeAttribute(name) { delete this[name]; }
    addEventListener(type, callback) { this.listeners.set(type, callback); }
    removeEventListener(type) { this.listeners.delete(type); }
    click() { if (!this.disabled) this.listeners.get("click")?.(); }
    showModal() { this.open = true; }
    close() { this.open = false; this.listeners.get("close")?.(); }
    remove() { this.isConnected = false; }
    focus() { document.activeElement = this; }
    select() {}
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    querySelectorAll(selector) {
      const descendants = this.children.flatMap(child => [child, ...child.querySelectorAll("*")]);
      if (selector === "*") return descendants;
      if (selector === "button[data-school-action]") return descendants.filter(node => node.tagName === "button" && node.dataset.schoolAction);
      if (selector.startsWith("#")) return descendants.filter(node => selector.split(",").includes(`#${node.id}`));
      return [];
    }
  }
  const body = new Node("body"), summary = new Node("p"), button = new Node("button");
  const document = { body, createElement: tag => new Node(tag), querySelector: selector => selector === "#school-summary" ? summary : body.querySelectorAll(selector)[0] };
  let listener, state = structuredClone(initial), gisLoads = 0;
  const calls = [];
  const client = {
    getState: () => structuredClone(state),
    subscribe(callback) { listener = callback; callback(state, "state"); return () => {}; },
    async init(options) { calls.push(options); state = await retry(); listener(state, "auth"); return structuredClone(state); },
    async saveWorld() { throw Error("request_timeout"); },
    ...extraClient,
  };
  const context = vm.createContext({ document, URL, location: { href: "https://example.test/", origin: "https://example.test" },
    describeWorkLocation, exhibitTitle, normalizeStudentLoginId, normalizeStudentPassword, validStudentLoginId, validStudentPassword,
    parseSchoolInvite: () => null, schoolInviteURL: () => "https://example.test/#join=ABCDEFGHIJKL",
    createGoogleIdentityLoader: () => async () => { gisLoads++; if (loadIdentity) return loadIdentity(); throw Error("Google must stay lazy"); } });
  vm.runInContext(`${source}\nthis.createTestUI = createSchoolUI;`, context);
  const ui = context.createTestUI({ client, button });
  const find = id => document.querySelector(`#${id}`);
  return { ui, find, calls, emit(next, event) { state = next; listener(state, event); },
    get focused() { return document.activeElement; }, get gisLoads() { return gisLoads; } };
}
const guest = { configured: false, user: null, world: null, worlds: [], snapshots: [], participants: [], objects: [],
  connection: "guest", error: "school_unavailable" };
test("role-specific entry opens only the chosen form and tabs preserve entered student ID",async()=>{
  const initial={...guest,configured:true,singleClassroom:true,error:null},h=harness(initial,async()=>initial);
  await h.ui.open('teacher');assert.equal(h.find('student-login-panel').hidden,true);assert.equal(h.find('teacher-login-panel').hidden,false);
  h.find('student-login-tab').click();h.find('student-login-id').value='my-student-id';
  h.find('teacher-login-tab').click();h.find('student-login-tab').click();assert.equal(h.find('student-login-id').value,'my-student-id');
  assert.equal(h.find('student-login-panel').hidden,false);assert.equal(h.find('teacher-login-panel').hidden,true);assert.equal(h.gisLoads,0);h.ui.destroy();
});

test("student login submits four digits as text and accepts prior issued passwords during the change", async () => {
  const initial = { ...guest, configured: true, singleClassroom: true, error: null };
  const submitted = [];
  const h = harness(initial, async () => initial, {
    loginStudent: async (id, password) => submitted.push([id, password]),
  });
  await h.ui.open("student");
  const id = h.find("student-login-id"), field = h.find("student-password");
  const form = h.find("student-login-panel"), status = h.find("school-status");
  const submit = () => form.listeners.get("submit")({ preventDefault() {} });
  assert.equal(form.noValidate, true);
  assert.equal(field.type, "password");
  assert.equal(field.inputMode, "numeric");
  assert.equal(field.autocomplete, "current-password");
  id.value = "s1";
  field.value = "0042";
  submit();
  assert.match(status.textContent, /ID.*数字は2桁/);
  assert.equal(id["aria-invalid"], "true");
  assert.equal(h.focused, id);
  id.value = "　Ｓ０１　";
  id.listeners.get("input")();
  assert.equal(id["aria-invalid"], undefined);
  for (const invalid of ["042", "00042", "0A42"]) {
    field.value = invalid;
    submit();
    assert.match(status.textContent, /数字4桁.*先頭の0/);
    assert.equal(field["aria-invalid"], "true");
    assert.equal(h.focused, field);
  }
  assert.deepEqual(submitted, []);

  for (const value of ["0042", " ００４２　", "AbCdEfGhIj0123456789_-Zz"]) {
    field.value = value;
    field.listeners.get("input")();
    submit(); await tick();
  }
  assert.deepEqual(submitted, [["s01", "0042"], ["s01", "0042"], ["s01", "AbCdEfGhIj0123456789_-Zz"]]);
  assert.equal(field.value, "");
  h.ui.destroy();
});

test("student login keeps its dialog through failed admission and retries until the live world connects", async () => {
  const initial = { ...guest, configured: true, singleClassroom: true, error: null };
  const user = { id: "student", role: "student", name: "生徒01", color: "#4a90e2" };
  const signedIn = { ...initial, user, connection: "idle" };
  const connecting = { ...signedIn, world: { id: "room", name: "共同教室" }, connection: "connecting" };
  let retries = 0;
  const h = harness(initial, async () => initial, {
    async loginStudent() {
      h.emit(signedIn, "auth");
      h.emit({ ...signedIn, error: "classroom_not_ready" }, "error");
    },
    async enterClassroom() { retries++; h.emit(connecting, "connection"); },
  });
  await h.ui.open("student");
  h.find("student-login-id").value = "s01";
  h.find("student-password").value = "0042";
  h.find("student-login-panel").listeners.get("submit")({ preventDefault() {} });
  await tick();
  assert.equal(h.ui.isOpen(), true);
  assert.match(h.find("school-status").textContent, /先生がログインすると/);
  assert.equal(h.find("school-classroom-enter").disabled, false);

  h.find("school-classroom-enter").click(); await tick();
  assert.equal(h.ui.isOpen(), true);
  assert.match(h.find("school-status").textContent, /ログインしました.*ワールドに接続/);
  assert.equal(h.find("school-classroom-enter").disabled, true);
  h.emit({ ...connecting, connection: "offline", error: "connection_lost" }, "connection");
  assert.equal(h.ui.isOpen(), true);
  assert.match(h.find("school-status").textContent, /通信が切れました/);
  assert.equal(h.find("school-classroom-enter").disabled, false);

  h.find("school-classroom-enter").click(); await tick();
  h.emit({ ...connecting, connection: "connected" }, "room");
  assert.equal(retries, 2);
  assert.equal(h.ui.isOpen(), false);
  h.ui.destroy();
});

test("returning to student login while Google loads keeps its form usable and discards stale Google errors", async () => {
  const initial = { ...guest, configured: true, singleClassroom: true, error: null };
  let fail;
  const identity = new Promise((resolve, reject) => { fail = reject; });
  const h = harness(initial, async () => initial, { prepareGoogleLogin: async () => ({}) }, () => identity);
  await h.ui.open("student");
  h.find("student-login-id").value = "student01"; h.find("student-password").value = "example";
  h.find("teacher-login-tab").click();
  assert.equal(h.find("school-login").disabled, true);
  h.find("student-login-tab").click();
  assert.equal(h.find("student-login-id").value, "student01");
  assert.equal(h.find("student-password").value, "");
  assert.equal(h.find("student-login-panel").querySelectorAll("button[data-school-action]")[0].disabled, false);
  fail(Object.assign(Error("gis_unavailable"), { code: "gis_unavailable" })); await tick();
  assert.match(h.find("school-status").textContent, /先生から受け取ったID/);
  h.ui.destroy();
});

test("guest failed initialization leaves an accessible explicit retry, without loading GIS", async () => {
  const h = harness(guest, async () => ({ ...guest, configured: true, error: null }));
  assert.equal(h.find("school-login").disabled, true);
  const retry = h.find("school-retry");
  assert.equal(retry.tagName, "button"); assert.equal(retry.type, "button"); assert.equal(retry.disabled, false);
  assert.match(retry.textContent, /再接続.*再確認/); assert.equal(h.gisLoads, 0);
  await h.ui.open(); retry.click(); await tick();
  assert.equal(h.calls.length, 1); assert.equal(h.calls[0].recheck, true);
  assert.equal(h.find("school-login").disabled, false); assert.equal(h.find("school-retry").disabled, false);
  assert.equal(h.gisLoads, 0); h.ui.destroy();
});

test("student entry keeps retry visible before classroom configuration and retains the requested role",async()=>{
  const ready={...guest,configured:true,singleClassroom:true,error:null};
  const h=harness(guest,async()=>ready);
  await h.ui.open('student');assert.equal(h.find('teacher-login-panel').hidden,false);
  h.find('school-retry').click();await tick();await tick();
  assert.equal(h.find('student-login-panel').hidden,false);assert.equal(h.find('teacher-login-panel').hidden,true);h.ui.destroy();
});
test("an unsuccessful explicit retry remains a safe guest and can be retried again", async () => {
  const h = harness(guest, async () => ({ ...guest }));
  h.find("school-retry").click(); await tick();
  assert.equal(h.find("school-login").disabled, true); assert.equal(h.find("school-retry").disabled, false);
  assert.match(h.find("school-status").textContent, /接続できません/);
  h.find("school-retry").click(); await tick(); assert.equal(h.calls.length, 2);
  assert.equal(h.gisLoads, 0); h.ui.destroy();
});
test("a pending retry disables duplicate actions then restores them, with no automatic requests", async () => {
  let resolveReply; const reply = new Promise(resolve => { resolveReply = resolve; });
  const h = harness(guest, () => reply), button = h.find("school-retry");
  button.click(); button.click(); assert.equal(button.disabled, true); assert.equal(h.calls.length, 1);
  resolveReply({ ...guest, configured: true, error: null }); await tick(); await tick();
  assert.equal(h.calls.length, 1); assert.equal(h.find("school-retry").disabled, false);
  assert.equal(h.gisLoads, 0); h.ui.destroy();
});

test("movement warning recovers on pose without repeated announcements or overwriting a real failure", () => {
  const initial = { ...guest, configured: true, error: null, movementWarning: null };
  const h = harness(initial, async () => initial);
  const warning = { ...initial, movementWarning: "pose_rate_limit" };
  h.emit(warning, "movement");
  const notice = h.find("school-movement-status");
  assert.match(notice.textContent, /移動.*一時/); assert.equal(notice.role, "status");
  const writes = notice.textWrites;
  for (let i = 0; i < 20; i++) h.emit(warning, "movement");
  assert.equal(notice.textWrites, writes);
  const failed = { ...warning, error: "object_owner_required" };
  h.emit(failed, "error"); const status = h.find("school-status"), statusWrites = status.textWrites;
  h.emit({ ...failed, movementWarning: null }, "pose");
  assert.equal(notice.textContent, ""); assert.equal(notice.hidden, true);
  assert.match(status.textContent, /操作する権限がありません/);
  h.emit({ ...failed, movementWarning: null }, "objects");
  assert.equal(status.textWrites, statusWrites); h.ui.destroy();
});

test("a checkpoint failure remains explicit through movement warning and recovery", async () => {
  const initial = { ...guest, configured: true, error: null, movementWarning: null,
    user: { id: "teacher", role: "teacher", name: "先生", color: "#4a90e2" },
    world: { id: "room", name: "教室", joinCode: "ABCDEFGHIJKL" }, connection: "connected" };
  const h = harness(initial, async () => initial);
  h.find("school-world-save").click(); await tick();
  const status = h.find("school-status");
  assert.match(status.textContent, /応答を確認できません.*保存状態/);
  const text = status.textContent;
  h.emit({ ...initial, movementWarning: "pose_rate_limit" }, "movement");
  h.emit(initial, "pose");
  assert.equal(status.textContent, text); h.ui.destroy();
});

test("issued student passwords survive room rerender only for the issuing teacher", async () => {
  const initial = { ...guest, singleClassroom: true, configured: true, error: null,
    user: { id: "teacher", role: "teacher", name: "先生", color: "#4a90e2" } };
  let finishIssue;
  const response = new Promise(resolve => { finishIssue = resolve; });
  const h = harness(initial, async () => initial, {
    students: async action => action === "issue" ? response : { students: [] },
  });
  const oldOutput = h.find("student-issued-credentials");
  h.find("student-issue").click();
  const connected = { ...initial, world: { id: "room", name: "共通ワールド" }, connection: "connected" };
  h.emit(connected, "world");
  assert.notEqual(h.find("student-issued-credentials"), oldOutput);
  finishIssue({ credentials: [{ loginId: "s-test", password: "0017" }] });
  await tick(); await tick();
  assert.equal(h.find("student-issued-credentials").hidden, false);
  assert.match(h.find("student-issued-credentials").value, /s-test\t0017/);
  h.emit({ ...connected, snapshots: [{ id: "snapshot", revision: 1 }] }, "snapshot");
  assert.match(h.find("student-issued-credentials").value, /0017/);
  h.emit({ ...guest, singleClassroom: true }, "auth");
  h.emit(initial, "auth");
  assert.equal(h.find("student-issued-credentials").hidden, true);
  assert.equal(h.find("student-issued-credentials").value, undefined);
  h.ui.destroy();
});

test("teacher roster reflects placed work, returns only its ID and refreshes on server broadcast", async () => {
  const initial = { ...guest, singleClassroom: true, configured: true, error: null,
    user: {id:"teacher",role:"teacher",name:"先生"}, world:{id:"room",name:"教室"}, connection:"connected",
    objects:[{id:"work",ownerId:"student",name:"a.stl",title:"<b>作品名</b>",description:"工夫したところ",position:[100,5,200]}] };
  const edits=[];
  const h=harness(initial,async()=>initial,{
    students:async()=>({students:[{id:"student",slot:1,name:"生徒",loginId:"s01"}]}),
    editObject:async(type,data)=>{edits.push([type,data]);},
  });
  h.find("student-roster").click();await tick();
  const roster=h.find("student-roster-list"),nodes=roster.querySelectorAll("*");
  assert.ok(nodes.some(n=>n.textContent==="<b>作品名</b>"));
  assert.ok(nodes.some(n=>/水平距離/.test(n.textContent)));
  nodes.find(n=>n.textContent==="生徒のホットバーへ戻す").click();await tick();
  assert.equal(edits[0][0],"object.delete");assert.equal(edits[0][1].id,"work");
  h.emit({...initial,objects:[]},"objects");
  assert.ok(roster.querySelectorAll("*").some(n=>n.textContent==="配置中の作品はありません。"));
  h.emit({...initial,connection:"reconnecting"},"connection");
  assert.equal(roster.querySelectorAll("*").find(n=>n.textContent==="生徒のホットバーへ戻す").disabled,true);
  h.ui.destroy();
});

test("a work search never filters gathering recipients and a teacher must confirm the count",async()=>{
  const students=[{id:"a",name:"桜",slot:1,loginId:"s01"},{id:"b",name:"山",slot:2,loginId:"s02"}];
  const initial={...guest,singleClassroom:true,configured:true,error:null,user:{id:"teacher",role:"teacher",name:"先生"},
    world:{id:"room",name:"教室"},connection:"connected",revision:5,
    participants:[{role:"teacher"},...students.map(s=>({...s,role:"student"}))],
    objects:[{id:"a-work",ownerId:"a",title:"時計台",name:"a.stl",position:[0,0,0]}]};
  const calls=[];
  const h=harness(initial,async()=>initial,{students:async()=>({students}),gatherStudents:async(...args)=>calls.push(args)});
  h.find("student-roster").click();await tick();
  const query=h.find("student-roster-search");query.value="時計";query.listeners.get("input")();
  assert.match(h.find("student-roster-count").textContent,/表示 1 \/ 2人.*作品 1点.*接続中の生徒 2人/);
  const button=label=>h.find("student-roster-list").querySelectorAll("*").find(n=>n.textContent===label);
  button("全生徒を呼び出す").click();
  assert.equal(button("全生徒を呼び出す").hidden,true);
  button("キャンセル").click();
  assert.deepEqual(calls,[]);
  button("全生徒を呼び出す").click();
  button("2人を呼び出す").click(); await tick();
  assert.deepEqual(calls,[["a-work",2,5]]);
  h.emit({...initial,gather:{id:"a-work",count:2,arrived:1,failed:1}},"gather");
  assert.match(h.find("school-gather-report").textContent,/時計台.*移動確認 1 \/ 2人.*移動できず 1人/);
  h.emit({...initial,participants:[{role:"teacher"}]},"participants");
  assert.equal(button("全生徒を呼び出す").disabled,true);
  h.ui.destroy();
});

test("teacher roster filters names and IDs, keeps filters during updates, and handles empty results",async()=>{
  const initial={...guest,singleClassroom:true,configured:true,error:null,user:{id:"teacher",role:"teacher",name:"先生"},
    world:{id:"room",name:"教室"},connection:"connected",objects:[{id:"a-work",ownerId:"a",name:"a.stl",position:[0,0,0]}]};
  const h=harness(initial,async()=>initial,{students:async()=>({students:[
    {id:"a",name:"桜",slot:1,loginId:"s-abc"},{id:"b",name:"山",slot:2,loginId:"s-def"}]})});
  h.find("student-roster").click();await tick();
  const query=h.find("student-roster-search"),placed=h.find("student-roster-placed"),count=h.find("student-roster-count");
  assert.match(count.textContent,/表示 2 \/ 2人/);
  query.value="Ｓ－ＡＢＣ";query.listeners.get("input")();assert.match(count.textContent,/表示 1 \/ 2人/);
  query.value="山";query.listeners.get("input")();assert.match(count.textContent,/表示 1 \/ 2人/);
  placed.checked=true;placed.listeners.get("change")();assert.match(count.textContent,/表示 0 \/ 2人/);
  assert.ok(h.find("student-roster-list").querySelectorAll("*").some(n=>n.textContent?.includes("条件に合う生徒はいません")));
  h.emit({...initial,objects:[...initial.objects,{id:"b-work",ownerId:"b",name:"b.stl",position:[1,0,0]}]},"objects");
  assert.equal(query.value,"山");assert.equal(placed.checked,true);assert.match(count.textContent,/表示 1 \/ 2人/);h.ui.destroy();
});
