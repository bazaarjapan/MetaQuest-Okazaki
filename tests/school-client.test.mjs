import test from "node:test";
import assert from "node:assert/strict";
import { createSchoolClient, parseSchoolInvite, schoolInviteURL } from "../src/school-client.js";

const WORLD = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const ASSET = "33333333-3333-4333-8333-333333333333";
const USER = { id: "44444444-4444-4444-8444-444444444444", role: "teacher", name: "先生", color: "#4a90e2" };
const world = (id = WORLD) => ({ id, name: "授業", joinCode: "ABCDEFGHIJKL" });
const snapshot = (id = WORLD, revision = 0) => ({ world: world(id), revision, restoreCommit: null, assets: [], objects: [], participants: [], snapshots: [] });
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const tick = async () => { await new Promise((resolve) => setImmediate(resolve)); };
function harness(options = {}) {
  const calls = [], timers = new Map(), intervals = new Map(), sockets = [];
  let clock = 1000, serial = 0, signedIn = false;
  const routes = new Map();
  class FakeSocket {
    constructor(url) { this.url = url; this.readyState = 0; this.sent = []; sockets.push(this); }
    send(data) { if (this.readyState !== 1) throw new Error("closed"); this.sent.push(JSON.parse(data)); }
    close(code = 1000, reason = "") {
      if (code !== 1000 && (code < 3000 || code > 4999)) throw new DOMException("Invalid close code", "InvalidAccessError");
      this.remoteClose(...(this.closeReply ?? [code, reason]));
    }
    remoteClose(code, reason = "") { this.readyState = 3; this.onclose?.({ code, reason }); }
    open(id = WORLD) { this.readyState = 1; this.onopen?.(); this.message({ type: "state", ...snapshot(id) }); }
    message(data) { this.onmessage?.({ data: JSON.stringify(data) }); }
  }
  const response = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const fetchImpl = async (url, options) => {
    const path = new URL(url).pathname, key = `${options.method} ${path}`;
    calls.push({ path, ...options });
    if (routes.has(key)) { const route = routes.get(key); return typeof route === "function" ? route(options) : route; }
    if (path === "/api/config") return response({ configured: true, googleClientId: "123-example.apps.googleusercontent.com" });
    if (path === "/api/session") return response(signedIn ? { user: USER, csrf: "private-user-csrf" } : { user: null, csrf: "private-csrf", nonce: "private-nonce" });
    if (path === "/api/auth/google") { signedIn = true; return response({ user: USER, csrf: "private-user-csrf" }); }
    if (path === "/api/auth/logout") { signedIn = false; return response({ ok: true }); }
    if (path === "/api/worlds" && options.method === "GET") return response({ worlds: [world()] });
    if (path.endsWith("/state")) return response(snapshot(path.split("/")[3]));
    if (path.endsWith("/assets") && options.method === "POST") return response({ asset: { id: ASSET, ownerId: USER.id, name: "作品.stl", sha256: "abc", bytes: 3, upAxis: "z", units: "mm" } }, 201);
    if (path.endsWith(`/assets/${ASSET}`)) return new Response(new Uint8Array([1, 2, 3]));
    return response({ error: "not_found" }, 404);
  };
  const client = createSchoolClient({ ...options, origin: "https://metaquest001.gigach.net", fetchImpl, WebSocketImpl: FakeSocket, now: () => clock,
    setTimeoutImpl: (fn, delay) => { const id = ++serial; timers.set(id, { fn, delay }); return id; }, clearTimeoutImpl: (id) => timers.delete(id),
    setIntervalImpl: (fn, delay) => { const id = ++serial; intervals.set(id, { fn, delay }); return id; }, clearIntervalImpl: (id) => intervals.delete(id) });
  const authenticate = async () => { await client.init(); await client.login("credential-not-stored"); };
  const join = async () => { await authenticate(); await client.openWorld(WORLD); sockets.at(-1).open(); };
  return { client, calls, routes, response, timers, intervals, sockets, authenticate, join, advance: (value) => { clock += value; }, setSignedIn: (value) => { signedIn = value; } };
}

test("teacher sends only the chosen work and confirmed count, tracks replies and clears them on restore",async()=>{
  const h=harness();await h.join();
  const ws=h.sockets[0], room={type:"state",...snapshot(WORLD,3),objects:[{id:OTHER,assetId:ASSET}]};
  ws.message(room);
  await assert.rejects(h.client.gatherStudents(OTHER,2,2),/stale_revision/);
  const wait=h.client.gatherStudents(OTHER,2,3), {requestId}=ws.sent.at(-1);
  assert.deepEqual(ws.sent.at(-1),{type:"gather",id:OTHER,count:2,revision:3,restoreCommit:null,requestId});
  ws.message({type:"ack",requestId,count:2,failed:0,id:OTHER});
  await wait;
  const progress={type:"gather.progress",requestId,arrived:1,failed:0};
  ws.message(progress);ws.message({...progress,arrived:2,requestId:WORLD});
  ws.message({...progress,arrived:3});
  assert.equal(h.client.getState().gather.arrived,1);
  assert.equal(h.client.getState().pendingSaves,0);
  ws.message({...room,revision:4,restoreCommit:OTHER});
  ws.message({...progress,arrived:2});
  assert.equal(h.client.getState().gather,null);
  h.client.destroy();
});

test("a student moves only for a current assignment and reports a move once",async()=>{
  for(const reason of ["success","move","delete","timeout","restore","leave","newer"]){
    const gate=deferred(),attempts=[];
    const h=harness({onGather:async (item,slot,count,valid)=>{
      await gate.promise;
      if(!valid())return false;
      attempts.push([item.id,slot,count]);return true;
    }});
    h.routes.set("GET /api/config",()=>h.response({configured:true,singleClassroom:true}));
    h.routes.set("POST /api/auth/student",()=>h.response({user:{...USER,role:"student"},csrf:"test"}));
    h.routes.set("POST /api/classroom/enter",()=>h.response({world:world()}));
    await h.client.loginStudent("s01","1234");
    const ws=h.sockets[0];ws.open();
    const work={id:OTHER,assetId:ASSET,ownerId:USER.id,bounds:{min:[0,0,0],max:[1,1,1]}};
    const room={type:"state",...snapshot(WORLD,1),objects:[work],assets:[{id:ASSET}]};
    ws.message(room);
    await assert.rejects(h.client.gatherStudents(OTHER,2,1),/teacher_required/);
    const command={type:"gather",id:OTHER,count:2,slot:0,revision:1,restoreCommit:null,requestId:ASSET};
    ws.message({...command,slot:2});ws.message({...command,restoreCommit:WORLD});
    ws.message(command);ws.message(command);
    if(reason==="move")ws.message({type:"objects",revision:2,objects:[{...work,bounds:{min:[4,4,4],max:[5,5,5]}}]});
    if(reason==="delete")ws.message({type:"objects",revision:2,objects:[]});
    if(reason==="timeout")h.advance(15001);
    if(reason==="restore")ws.message({...room,revision:2,restoreCommit:WORLD});
    if(reason==="leave")h.client.leaveWorld();
    if(reason==="newer")ws.message({...command,slot:1,requestId:WORLD});
    gate.resolve();await tick();
    assert.deepEqual(attempts,reason==="success"?[[OTHER,0,2]]:reason==="newer"?[[OTHER,1,2]]:[],reason);
    assert.deepEqual(ws.sent.filter(m=>m.type==="gather.result").map(m=>m.arrived),
      reason==="success"?[true]:reason==="newer"?[false,true]:["leave","restore"].includes(reason)?[]:[false],reason);
    h.client.destroy();
  }
});

test("single classroom reconnects a signed-in teacher automatically without an invite or picker", async () => {
  const h=harness();h.setSignedIn(true);
  h.routes.set("GET /api/config",h.response({configured:true,googleClientId:"test",singleClassroom:true}));
  h.routes.set("POST /api/classroom/enter",()=>h.response({world:world()}));
  await h.client.init();assert.equal(h.client.getState().world.id,WORLD);
  assert.equal(h.sockets.length,1);h.sockets[0].open();assert.equal(h.client.getState().connection,"connected");
  assert.ok(!h.calls.some(call => call.path === "/api/worlds"));
  assert.equal(h.calls.filter(call=>call.path==="/api/classroom/enter").length,1);h.client.destroy();
});
test("student password flow requires nickname before auto-entry and keeps credentials out of public state",async()=>{
  const h=harness(), student={...USER,role:"student",name:"名前未登録",namePending:true};
  h.routes.set("GET /api/config",h.response({configured:true,googleClientId:"test",singleClassroom:true}));
  h.routes.set("POST /api/auth/student",()=>h.response({user:student,csrf:"student-csrf"}));
  h.routes.set("POST /api/classroom/enter",()=>h.response({world:world()}));
  h.routes.set("PATCH /api/avatar",()=>h.response({user:{...USER,role:"student",name:"まちの人"}}));
  await h.client.loginStudent("s-test000001","test-only-password");
  assert.equal(h.client.getState().user.namePending,true);assert.equal(h.client.getState().world,null);
  assert.ok(!h.calls.some(call => ["/api/worlds", "/api/classroom/enter"].includes(call.path)));
  assert.ok(!JSON.stringify(h.client.getState()).includes("test-only-password"));
  await h.client.updateAvatar({name:"まちの人"}); assert.equal(h.client.getState().world.id,WORLD);h.client.destroy();
});

test("rejected automatic admission preserves the authenticated account and working logout",async()=>{
  for(const [code,status] of [["teacher_full",409],["school_unavailable",503]]) {
    const h=harness();h.setSignedIn(true);
    h.routes.set("GET /api/config",()=>h.response({configured:true,googleClientId:"test",singleClassroom:true}));
    h.routes.set("POST /api/classroom/enter",()=>h.response({error:code},status));
    for(let attempt=0;attempt<2;attempt++) {
      const state=await h.client.init({recheck:true});
      assert.equal(state.user.id,USER.id);assert.equal(state.connection,"idle");
      assert.equal(state.world,null);assert.equal(state.error,code);
    }
    await h.client.logout();assert.equal(h.client.getState().user,null);
    assert.equal(h.calls.find(call=>call.path==="/api/auth/logout").headers["X-CSRF-Token"],"private-user-csrf");
    h.client.destroy();
  }
});

test("returning student restores server work without submitting a new name",async()=>{
  const h=harness(),student={...USER,role:"student",name:"まちの人"};
  h.routes.set("GET /api/config",()=>h.response({configured:true,singleClassroom:true}));
  h.routes.set("POST /api/auth/student",()=>h.response({user:student,csrf:"student-csrf"}));
  h.routes.set("POST /api/classroom/enter",()=>h.response({world:world()}));
  const saved={...snapshot(),assets:[{id:ASSET,ownerId:student.id}],objects:[{id:OTHER,assetId:ASSET,ownerId:student.id,position:[1,2,3],rotation:[.1,.2,.3],scale:[2,2,2]}]};
  h.routes.set(`GET /api/worlds/${WORLD}/state`,()=>h.response(saved));
  await h.client.loginStudent("s-test000001","test-only-password");
  assert.equal(h.client.getState().user.name,"まちの人");
  assert.deepEqual(h.client.getState().objects,saved.objects);assert.deepEqual(h.client.getState().assets,saved.assets);
  assert.ok(!h.calls.some(call=>call.path==="/api/avatar"));
  assert.deepEqual(h.calls.map(call => call.path), ["/api/config", "/api/session", "/api/auth/student",
    "/api/classroom/enter", `/api/worlds/${WORLD}/state`]);
  h.client.destroy();
});

test("classroom configuration reaches the student entry before its session response", async () => {
  const h = harness(), session = deferred(), configEvents = [];
  h.routes.set("GET /api/config", h.response({ configured: true, singleClassroom: true }));
  h.routes.set("GET /api/session", () => session.promise);
  h.routes.set("POST /api/auth/student", options => {
    assert.equal(options.headers["X-CSRF-Token"], "fixture-challenge");
    return h.response({ user: { ...USER, role: "student", namePending: true }, csrf: "fixture-session" });
  });
  h.client.subscribe((state, event) => { if (event === "config") configEvents.push(state); });
  const boot = h.client.init();
  await tick();
  assert.equal(configEvents.length, 1);
  assert.equal(configEvents[0].configured, true);
  assert.equal(configEvents[0].singleClassroom, true);
  const login = h.client.loginStudent("s01", "0042");
  await tick();
  assert.deepEqual(h.calls.map(call => call.path), ["/api/config", "/api/session"]);
  session.resolve(h.response({ user: null, csrf: "fixture-challenge" }));
  await Promise.all([boot, login]);
  assert.deepEqual(h.calls.map(call => call.path), ["/api/config", "/api/session", "/api/auth/student"]);
  h.client.destroy();
});

test("student login stops before posting credentials when configuration or CSRF is unavailable", async () => {
  const unconfigured = harness();
  unconfigured.routes.set("GET /api/config", unconfigured.response({ configured: false, singleClassroom: true }));
  await assert.rejects(unconfigured.client.loginStudent("s01", "0042"), { code: "school_not_configured" });
  assert.deepEqual(unconfigured.calls.map(call => call.path), ["/api/config"]);
  unconfigured.client.destroy();

  const h = harness();
  h.routes.set("GET /api/session", h.response({ user: null }));
  await assert.rejects(h.client.loginStudent("s01", "0042"), { code: "login_challenge_required" });
  assert.deepEqual(h.calls.map(call => call.path), ["/api/config", "/api/session"]);
  h.routes.set("GET /api/session", () => { throw new TypeError("fixture transport error"); });
  await assert.rejects(h.client.loginStudent("s01", "0042"), { code: "school_unavailable" });
  assert.ok(!h.calls.some(call => call.path === "/api/auth/student"));
  h.client.destroy();
});

test("duplicate name error leaves identity and saved work unchanged",async()=>{
  const h=harness();await h.join();
  const before=h.client.getState();
  h.routes.set("PATCH /api/avatar",()=>h.response({error:"name_taken"},409));
  await assert.rejects(h.client.updateAvatar({name:"重複"}),e=>e.code==="name_taken");
  assert.deepEqual(h.client.getState(),before);h.client.destroy();
});

test("an actual 401 during automatic admission still invalidates identity",async()=>{
  const h=harness();h.setSignedIn(true);
  h.routes.set("GET /api/config",()=>h.response({configured:true,googleClientId:"test",singleClassroom:true}));
  h.routes.set("POST /api/classroom/enter",()=>h.response({error:"session_expired"},401));
  const state=await h.client.init();
  assert.equal(state.user,null);assert.equal(state.connection,"guest");assert.equal(state.error,"session_expired");
  h.client.destroy();
});

test("invite URLs use a fragment, not query/referrer, and never trigger autojoin", async () => {
  assert.equal(parseSchoolInvite("https://example.test/?join=ABCDEFGHIJKL"), null);
  assert.equal(parseSchoolInvite("https://example.test/#join=abcdefghijkl"), "ABCDEFGHIJKL");
  assert.equal(parseSchoolInvite("https://example.test/#join=<script>"), null);
  assert.equal(schoolInviteURL("https://metaquest001.gigach.net/?tracking=x", "abcdefghijkl"), "https://metaquest001.gigach.net/#join=ABCDEFGHIJKL");
  assert.throws(() => schoolInviteURL("https://example.test", "bad"), /invalid_join_code/);
  const h = harness(); await h.client.init(); assert.equal(h.calls.some((call) => call.path.endsWith("/join")), false); h.client.destroy();
});
test("guest initialization keeps VR usable and hides nonce, CSRF and credential from state", async () => {
  const h = harness(); const state = await h.client.init();
  assert.equal(state.connection, "guest"); assert.equal(state.user, null);
  assert.equal(JSON.stringify(state).includes("private-"), false);
  const setup = await h.client.prepareGoogleLogin(); assert.equal(setup.nonce, "private-nonce");
  assert.match(setup.clientId, /apps.googleusercontent.com$/);
  assert.equal(h.calls.every((call) => call.credentials === "same-origin"), true);
  assert.equal(h.calls.every((call) => call.cache === "no-store"), true);
  await assert.rejects(h.client.openWorld(WORLD), /login_required/);
  assert.throws(() => h.client.editObject("object.create", {}), /login_required/);
  h.client.destroy();
});
test("an unavailable or unconfigured service is a safe guest state, not a base-view failure", async () => {
  const h = harness(); h.routes.set("GET /api/config", h.response({ configured: false }));
  assert.equal((await h.client.init()).error, "school_not_configured");
  assert.equal(h.calls.length, 1);
  await assert.rejects(h.client.prepareGoogleLogin(), /school_not_configured/); h.client.destroy();
  const other = harness(); other.routes.set("GET /api/config", () => { throw new Error("network"); });
  assert.equal((await other.client.init()).connection, "guest"); other.client.destroy();
});
test("failed config retries only on a deliberate call and concurrent retries share one attempt", async () => {
  const h = harness(); let attempts = 0;
  h.routes.set("GET /api/config", () => {
    if (++attempts === 1) throw new Error("temporary network failure");
    return h.response({ configured: true, googleClientId: "retry.apps.googleusercontent.com" });
  });
  const failed = await h.client.init();
  assert.equal(failed.connection, "guest"); assert.equal(failed.error, "school_unavailable");
  await tick(); await tick(); assert.equal(attempts, 1);
  const first = h.client.init(), shared = h.client.init({ recheck: true });
  assert.equal(first, shared); await first;
  assert.equal(attempts, 2); assert.equal(h.client.getState().error, null);
  assert.equal((await h.client.prepareGoogleLogin()).clientId, "retry.apps.googleusercontent.com");
  assert.equal(attempts, 2); h.client.destroy();
});
test("unconfigured responses and failed initial session reads can later recover without reloading", async () => {
  const h = harness(); let configured = false;
  h.routes.set("GET /api/config", () => h.response({ configured, googleClientId: configured ? "later.apps.googleusercontent.com" : null }));
  assert.equal((await h.client.init()).error, "school_not_configured");
  configured = true;
  assert.equal((await h.client.prepareGoogleLogin()).nonce, "private-nonce");
  assert.equal(h.client.getState().configured, true); h.client.destroy();
  const other = harness(); let sessions = 0;
  other.routes.set("GET /api/session", () => {
    if (++sessions === 1) return other.response({ error: "temporary_session_failure" }, 503);
    return other.response({ user: null, csrf: "private-retry-csrf", nonce: "private-retry-nonce" });
  });
  assert.equal((await other.client.init()).error, "temporary_session_failure");
  const recovered = await other.client.init();
  assert.equal(recovered.error, null); assert.equal(recovered.connection, "guest");
  assert.equal((await other.client.prepareGoogleLogin()).nonce, "private-retry-nonce");
  assert.equal(JSON.stringify(other.client.getState()).includes("private-retry"), false); other.client.destroy();
});
test("explicit recheck refetches successful config and does not create a background retry loop", async () => {
  const h = harness(); await h.client.init();
  h.routes.set("GET /api/config", () => h.response({ configured: false }));
  assert.equal((await h.client.init({ recheck: true })).error, "school_not_configured");
  const count = h.calls.length; await tick(); await tick(); assert.equal(h.calls.length, count);
  h.routes.delete("GET /api/config"); assert.equal((await h.client.init()).configured, true);
  assert.equal(h.client.getState().error, null); h.client.destroy();
});
test("a stale failed or unconfigured initialization cannot sign out or overwrite a newer login", async () => {
  for (const response of [{ configured: false }, { error: "old_failure" }]) {
    const h = harness(); await h.client.init(); const slow = deferred();
    h.routes.set("GET /api/config", () => slow.promise);
    const old = h.client.init({ recheck: true });
    await h.client.login("newer-credential");
    slow.resolve(h.response(response, response.error ? 503 : 200)); await old;
    assert.equal(h.client.getState().user.id, USER.id);
    assert.equal(h.client.getState().configured, true); assert.equal(h.client.getState().error, null);
    h.routes.delete("GET /api/config"); await h.client.init();
    assert.equal(h.client.getState().user.id, USER.id); h.client.destroy();
  }
});
test("concurrent login preparations coalesce session challenges without exposing them in state", async () => {
  const h = harness(); await h.client.init(); const slow = deferred(), before = h.calls.length;
  h.routes.set("GET /api/session", () => slow.promise);
  const first = h.client.prepareGoogleLogin(), second = h.client.prepareGoogleLogin(); await tick();
  assert.equal(h.calls.length, before + 1);
  slow.resolve(h.response({ user: null, csrf: "private-coalesced-csrf", nonce: "private-coalesced-nonce" }));
  const values = await Promise.all([first, second]);
  assert.equal(values[0].nonce, "private-coalesced-nonce"); assert.deepEqual(values[0], values[1]);
  assert.equal(JSON.stringify(h.client.getState()).includes("coalesced"), false); h.client.destroy();
});
test("old session failure does not clear a newer auth epoch's in-flight refresh", async () => {
  const h = harness(); await h.client.init(); const oldReply = deferred(), freshReply = deferred();
  h.routes.set("GET /api/session", () => oldReply.promise);
  const old = h.client.refreshSession(), rejected = assert.rejects(old, /old_session_failure/);
  await h.client.login("newer-credential");
  h.routes.set("GET /api/session", () => freshReply.promise);
  const fresh = h.client.refreshSession(); oldReply.resolve(h.response({ error: "old_session_failure" }, 401)); await rejected;
  assert.equal(h.client.refreshSession(), fresh);
  freshReply.resolve(h.response({ user: USER, csrf: "private-new-csrf" })); await fresh;
  assert.equal(h.client.getState().user.id, USER.id); assert.equal(h.client.getState().error, null); h.client.destroy();
});
test("login uses server challenge and opaque cookie; avatar/previous worlds remain same-user", async () => {
  const h = harness(); await h.authenticate();
  const login = h.calls.find((call) => call.path === "/api/auth/google");
  assert.deepEqual(JSON.parse(login.body), { credential: "credential-not-stored", csrf: "private-csrf" });
  assert.equal(h.client.getState().user.id, USER.id); assert.equal(h.client.getState().worlds[0].id, WORLD);
  const copy = h.client.getState(); copy.user.name = "changed outside"; copy.worlds.length = 0;
  assert.equal(h.client.getState().user.name, "先生"); assert.equal(h.client.getState().worlds.length, 1);
  assert.equal(JSON.stringify(h.client.getState()).includes("credential-not-stored"), false);
  h.client.destroy();
});
test("participant single pose deltas merge into full roster and only full WS state increments snapshotSeq", async () => {
  const h = harness(), events = []; h.client.subscribe((_, event, id) => events.push([event, id])); await h.join();
  const ws = h.sockets[0];
  ws.message({ type: "participants", participants: [{ id: "one", name: "一", position: [1, 2, 3] }, { id: "two", name: "二", position: [4, 5, 6] }] });
  const sequence = h.client.getState().snapshotSeq;
  ws.message({ type: "pose", participant: { id: "one", name: "一", position: [7, 8, 9] } });
  assert.equal(h.client.getState().participants.length, 2);
  assert.deepEqual(h.client.getState().participants[0].position, [7, 8, 9]);
  assert.equal(h.client.getState().participants[1].id, "two"); assert.equal(h.client.getState().snapshotSeq, sequence);
  assert.deepEqual(events.at(-1), ["pose", "one"]);
  ws.message({ type: "state", ...snapshot(WORLD, 2) }); assert.equal(h.client.getState().snapshotSeq, sequence + 1);
  ws.message({ type: "state", ...snapshot(WORLD, 1) }); assert.equal(h.client.getState().snapshotSeq, sequence + 1);
  h.client.destroy();
});
test("shared-account movement adopts another PC's accepted pose, filters own echoes and rebases stale writers", async () => {
  const h = harness(); await h.join();
  const ws = h.sockets[0], follows = [];
  h.client.subscribe((state, event, id, follow) => {
    if (event === "pose" && follow) follows.push(state.participants.find(p => p.id === id).position);
  });
  const room = (count, version = 0) => ws.message({ type:"state", ...snapshot(), selfConnectionId: ASSET,
    participants: [{ ...USER, userId:USER.id, position:[1,20,3], yaw:0, connectionCount:count, poseVersion:version }] });
  const broadcast = (sourceConnectionId, poseVersion, x, correction = false) => ws.message({ type:"pose", sourceConnectionId, correction,
    participant:{ ...USER, userId:USER.id, position:[x,20,3], yaw:0, poseVersion } });
  const send = (x, animation = "idle") => h.client.sendPose({ position:[x,20,3], yaw:0, animation });

  room(2, 6);
  assert.equal(send(1 + 1e-12), false, "joining PC does not echo rounded snapshot coordinates");
  broadcast(OTHER, 7, 8);
  assert.deepEqual(follows, [[8,20,3]]);
  assert.equal(h.client.getState().participants.length, 1);
  assert.equal(h.client.getState().participants[0].connectionCount, 2);
  assert.equal(send(8, "walk"), false, "following camera does not overwrite the sender's animation");
  assert.equal(send(9), true);
  assert.equal(ws.sent.at(-1).poseVersion, 7);
  broadcast(ASSET, 8, 9);
  assert.equal(follows.length, 1, "own echo cannot rewind prediction");
  broadcast(OTHER, 7, 6);
  assert.equal(follows.length, 1, "older movement cannot rewind an accepted pose");
  broadcast(ASSET, 8, 9, true);
  assert.deepEqual(follows.at(-1), [9,20,3]);
  assert.equal(follows.length, 2, "stale sender must rebase even when it last wrote the accepted pose");
  h.advance(125);
  assert.equal(send(9), false);
  assert.equal(send(10), true);
  assert.equal(ws.sent.at(-1).poseVersion, 8);
  const renamed = { ...USER, name:"新しい名前", color:"#abcdef", connectionCount:1 };
  ws.message({ type:"participants", participants:[renamed] });
  assert.equal(h.client.getState().user.name, renamed.name);
  assert.equal(h.client.getState().user.id, USER.id);
  room(1);
  h.advance(125);
  assert.equal(send(1), true, "single device retains its first post-restore pose");
  h.client.destroy();
});

test("only changed poses send at up to 8Hz; idle heartbeat remains active until leaving", async () => {
  const h = harness(); await h.join();
  const pose = { position: [1, 2, 3], yaw: 0, animation: "walk" }, socket = h.sockets[0];
  assert.equal(h.client.sendPose(pose), true);
  pose.position[2] = 4;
  h.advance(124); assert.equal(h.client.sendPose(pose), false);
  h.advance(1); assert.equal(h.client.sendPose(pose), true);
  pose.animation = "idle"; h.advance(125); assert.equal(h.client.sendPose(pose), true);
  pose.yaw = .001; h.advance(125); assert.equal(h.client.sendPose(pose), true);
  for (let i = 0; i < 160; i++) { h.advance(125); assert.equal(h.client.sendPose(pose), false); }
  h.advance(125); assert.equal(h.client.sendPose({ position: [Infinity, 2, 3], yaw: 0 }), false);
  assert.deepEqual(socket.sent.map((value) => value.seq), [0, 1, 2, 3]);
  const [heartbeat] = h.intervals.values();
  assert.equal(heartbeat.delay, 20000); heartbeat.fn(); assert.deepEqual(socket.sent.at(-1), { type: "ping" });
  h.client.leaveWorld(); assert.equal(h.intervals.size, 0); assert.equal(h.client.sendPose({ position: [1, 2, 3], yaw: 0 }), false); h.client.destroy();
});

test("late HTTP metadata cannot rewind a stopped participant or resurrect someone who left", async () => {
  const h = harness(); await h.join();
  const slow = deferred(), ws = h.sockets[0];
  h.routes.set(`GET /api/worlds/${WORLD}/state`, () => slow.promise);
  ws.message({ type: "objects", revision: 1, objects: [{ id: OTHER, assetId: ASSET }] });
  const oldPose = { id: OTHER, position: [0, 40, 0], yaw: 0 };
  const finalPose = { ...oldPose, position: [5, 40, 0], animation: "idle" };
  ws.message({ type: "participants", participants: [oldPose] });
  ws.message({ type: "pose", participant: finalPose });
  slow.resolve(h.response({ ...snapshot(WORLD, 1), assets: [{ id: ASSET }],
    participants: [oldPose, { id: "departed", position: [2, 40, 0], yaw: 0 }] }));
  await tick();
  assert.deepEqual(h.client.getState().participants, [finalPose]);
  assert.equal(h.client.getState().assets[0].id, ASSET); h.client.destroy();
});

test("20 moving participants cap broadcasts at 4Hz and a rejected final stop is retried", async () => {
  const h = harness(); await h.join(); const ws = h.sockets[0];
  const participants = Array.from({ length: 20 }, (_, index) => ({ id: String(index) }));
  ws.message({ type: "participants", participants });
  const pose = { position: [0, 40, 0], yaw: 0, animation: "walk" };
  for (let tick = 0; tick < 8; tick++) {
    pose.position[0] = tick;
    assert.equal(h.client.sendPose(pose), tick % 2 === 0);
    h.advance(125);
  }
  assert.equal(ws.sent.length, 4);
  pose.animation = "idle"; assert.equal(h.client.sendPose(pose), true);
  ws.message({ type: "error", error: "pose_rate_limit" });
  h.advance(250); assert.equal(h.client.sendPose(pose), true);
  h.advance(250); assert.equal(h.client.sendPose(pose), false);
  // After restore and reconnect the same coordinates still need sharing.
  ws.message({ type: "state", ...snapshot(WORLD, 2), restoreCommit: ASSET, participants });
  assert.equal(h.client.sendPose(pose), true); assert.equal(ws.sent.at(-1).restoreCommit, ASSET);
  ws.remoteClose(1006);
  await [...h.timers.values()].find(timer => timer.delay === 1000).fn();
  const reconnected = h.sockets.at(-1);
  reconnected.readyState = 1; reconnected.onopen();
  reconnected.message({ type: "state", ...snapshot(WORLD, 2), restoreCommit: ASSET, participants });
  h.advance(250); assert.equal(h.client.sendPose(pose), true);
  assert.equal(reconnected.sent.at(-1).restoreCommit, ASSET); h.client.destroy();
});

test("client carries only allowed transient avatar motion on authenticated pose packets", async () => {
  const h=harness(); await h.join();
  assert.equal(h.client.sendPose({position:[1,40,2],yaw:0,animation:"boost"}),true);
  assert.equal(h.sockets[0].sent.at(-1).animation,"boost");h.advance(125);
  assert.equal(h.client.sendPose({position:[1,40,2],yaw:0,animation:{bad:true}}),false);
  h.client.destroy();
});

test("pose epoch follows only an adopted full WS state, not an earlier HTTP checkpoint", async () => {
  const h = harness(); await h.join(); const ws = h.sockets[0];
  assert.equal(h.client.sendPose({ position: [1, 2, 3], yaw: 0 }), true);
  assert.equal(ws.sent.at(-1).restoreCommit, null);
  const epoch = crypto.randomUUID(), restored = { ...snapshot(WORLD, 2), restoreCommit: epoch };
  h.routes.set(`POST /api/worlds/${WORLD}/save`, h.response({ ok: true }));
  h.routes.set(`GET /api/worlds/${WORLD}/state`, h.response(restored));
  await h.client.saveWorld(); h.advance(125);
  assert.equal(h.client.sendPose({ position: [4, 5, 6], yaw: 0 }), true);
  assert.equal(ws.sent.at(-1).restoreCommit, null, "HTTP state cannot promote old camera movement");
  const sequence = h.client.getState().snapshotSeq;
  ws.message({ type: "state", ...restored }); h.advance(125);
  assert.equal(h.client.getState().snapshotSeq, sequence + 1);
  assert.equal(h.client.sendPose({ position: [10, 20, 30], yaw: .1 }), true);
  assert.equal(ws.sent.at(-1).restoreCommit, epoch);
  const stateBeforeError = h.client.getState();
  ws.message({ type: "error", error: "stale_pose_epoch", revision: 2 });
  assert.deepEqual(h.client.getState(), stateBeforeError, "safe rejection does not revoke login or edits");
  ws.message({ type: "state", ...snapshot(WORLD, 1) }); h.advance(125);
  h.client.sendPose({ position: [10, 20, 30], yaw: .1 });
  assert.equal(ws.sent.at(-1).restoreCommit, epoch, "older WS state cannot roll epoch backwards");
  h.client.leaveWorld(); assert.equal(h.client.getState().restoreCommit, null);
  h.client.destroy();
});

test("missing or malformed live pose epoch closes the socket before accepting a full state", async () => {
  for (const marker of [undefined, "not-a-restore-id", 7]) {
    const h = harness(); await h.authenticate(); await h.client.openWorld(WORLD);
    const ws = h.sockets[0]; ws.readyState = 1; ws.onopen?.();
    ws.closeReply = [1000, "disconnected"];
    ws.message({ type: "state", ...snapshot(), restoreCommit: marker });
    assert.equal(ws.readyState, 3); assert.equal(h.client.getState().snapshotSeq, 0);
    assert.equal(h.client.sendPose({ position: [1, 2, 3], yaw: 0 }), false);
    assert.equal(h.client.getState().connection, "reconnecting");
    h.client.destroy();
  }
});

test("a newer HTTP object read cannot suppress the ordered WS restore camera and pose epoch", async () => {
  const h = harness(); await h.join(); const ws = h.sockets[0], epoch = crypto.randomUUID();
  const newerObject = { id: OTHER, assetId: ASSET, ownerId: USER.id };
  const newer = { ...snapshot(WORLD, 11), restoreCommit: epoch, objects: [newerObject] };
  h.routes.set(`POST /api/worlds/${WORLD}/save`, h.response({ ok: true }));
  h.routes.set(`GET /api/worlds/${WORLD}/state`, h.response(newer));
  await h.client.saveWorld();
  assert.equal(h.client.getState().revision, 11);
  const before = h.client.getState().snapshotSeq, cameraPose = { id: USER.id, position: [10, 40, 20], yaw: .4 };
  ws.message({ type: "state", ...snapshot(WORLD, 10), restoreCommit: epoch, participants: [cameraPose] });
  const adopted = h.client.getState();
  assert.equal(adopted.snapshotSeq, before + 1, "restore is not lost behind HTTP revision");
  assert.deepEqual(adopted.participants, [cameraPose]); assert.equal(adopted.restoreCommit, epoch);
  assert.equal(adopted.revision, 11); assert.deepEqual(adopted.objects, [newerObject]);
  h.client.sendPose({ position: cameraPose.position, yaw: cameraPose.yaw });
  assert.equal(ws.sent.at(-1).restoreCommit, epoch);
  ws.message({ type: "state", ...snapshot(WORLD, 9) });
  assert.equal(h.client.getState().snapshotSeq, before + 1, "older full live snapshots remain ignored");
  h.client.destroy();
});
test("server-revision-owned editing resolves ack, while caller cannot override authority fields", async () => {
  const h = harness(); await h.join(); const ws = h.sockets[0];
  const edit = h.client.editObject("object.create", { assetId: ASSET, position: [1, 2, 3], revision: 999, requestId: "evil", type: "object.delete" });
  await tick(); const packet = ws.sent.at(-1);
  assert.equal(packet.type, "object.create"); assert.equal(packet.revision, 0); assert.notEqual(packet.requestId, "evil");
  ws.message({ type: "objects", revision: 1, objects: [{ id: OTHER }] });
  ws.message({ type: "ack", requestId: packet.requestId, revision: 1, id: OTHER });
  assert.equal((await edit).id, OTHER); assert.equal(h.client.getState().revision, 1); h.client.destroy();
});
test("edit conflicts reject visibly and refresh authoritative state without automatic overwrite", async () => {
  const h = harness(); await h.join(); const ws = h.sockets[0];
  h.routes.set(`GET /api/worlds/${WORLD}/state`, h.response(snapshot(WORLD, 5)));
  const edit = h.client.editObject("object.update", { id: OTHER }); await tick();
  const packet = ws.sent.at(-1); ws.message({ type: "error", error: "stale_revision", requestId: packet.requestId, revision: 5 });
  await assert.rejects(edit, /stale_revision/); await tick();
  assert.equal(h.client.getState().revision, 5); assert.equal(h.client.getState().error, "stale_revision");
  assert.equal(ws.sent.filter((value) => value.type.startsWith("object.")).length, 1); h.client.destroy();
});
test("room changes reject pending commands and ignore stale socket state/errors", async () => {
  const h = harness(); await h.join(); const ws = h.sockets[0];
  const edit = h.client.editObject("object.create", { assetId: ASSET }); await tick();
  const rejection = assert.rejects(edit, /room_changed/);
  await h.client.openWorld(OTHER); await rejection; h.sockets.at(-1).open(OTHER);
  ws.message({ type: "state", ...snapshot(WORLD, 90) });
  ws.message({ type: "error", error: "login_required" });
  assert.equal(h.client.getState().world.id, OTHER); assert.equal(h.client.getState().user.id, USER.id); h.client.destroy();
});
test("HTTP401 clears identity, membership and editing; signout does not revoke Google's shared app", async () => {
  const h = harness(); await h.join();
  h.routes.set(`GET /api/worlds/${WORLD}/assets/${ASSET}`, h.response({ error: "login_required" }, 401));
  await assert.rejects(h.client.downloadAsset(ASSET), /login_required/);
  assert.equal(h.client.getState().user, null); assert.equal(h.client.getState().world, null); assert.equal(h.intervals.size, 0);
  h.routes.delete(`GET /api/worlds/${WORLD}/assets/${ASSET}`); await h.client.refreshSession(); await h.client.logout();
  assert.equal(h.client.getState().connection, "guest"); assert.equal(h.calls.some((call) => /revoke/.test(call.path)), false); h.client.destroy();
});
test("uploaded assets appear immediately; UTF8 filename is encoded and raw bytes are not JSON", async () => {
  const h = harness(); await h.join(); const bytes = new Uint8Array([1, 2, 3]).buffer;
  const asset = await h.client.uploadAsset({ buffer: bytes, name: "作品.stl", upAxis: "z", units: "mm" });
  assert.equal(asset.id, ASSET); assert.equal(h.client.getState().assets[0].id, ASSET);
  const upload = h.calls.find((call) => call.path.endsWith("/assets"));
  assert.equal(upload.headers["Content-Type"], "model/stl"); assert.equal(upload.headers["X-Filename"], encodeURIComponent("作品.stl"));
  assert.equal(upload.headers["X-CSRF-Token"], "private-user-csrf"); assert.equal(upload.body, bytes);
  assert.deepEqual(new Uint8Array(await h.client.downloadAsset(ASSET)), new Uint8Array([1, 2, 3])); h.client.destroy();
});

test("autosave stays pending until upload and persisted edit acknowledgements finish",async()=>{
  const h=harness();await h.join();const slow=deferred(),ws=h.sockets[0];
  h.routes.set(`POST /api/worlds/${WORLD}/assets`,()=>slow.promise);
  const upload=h.client.uploadAsset({buffer:new ArrayBuffer(1),name:'a.stl',upAxis:'z',units:'mm'});
  const edit=h.client.editObject('object.create',{assetId:ASSET});await tick();
  assert.equal(h.client.getState().pendingSaves,2);
  ws.message({type:'objects',revision:1,objects:[{id:OTHER}]});
  assert.equal(h.client.getState().pendingSaves,2,'a broadcast alone is not acknowledgement');
  const packet=ws.sent.at(-1);ws.message({type:'ack',requestId:packet.requestId,revision:1,id:OTHER});await edit;
  assert.equal(h.client.getState().pendingSaves,1);
  slow.resolve(h.response({asset:{id:ASSET}}));await upload;
  assert.equal(h.client.getState().pendingSaves,0);assert.equal(h.client.getState().saveError,false);h.client.destroy();
});

test("ambiguous autosave timeout remains visible until a later accepted mutation",async()=>{
  const h=harness();await h.join();const ws=h.sockets[0];
  const edit=h.client.editObject('object.create',{assetId:ASSET});await tick();
  const rejected=assert.rejects(edit,/edit_timeout/);[...h.timers.values()].find(t=>t.delay===30000).fn();await rejected;
  assert.equal(h.client.getState().pendingSaves,0);assert.equal(h.client.getState().saveError,true);
  await h.client.uploadAsset({buffer:new ArrayBuffer(1),name:'a.stl',upAxis:'z',units:'mm'});
  assert.equal(h.client.getState().saveError,false);
  assert.equal(ws.sent.filter(p=>p.type==='object.create').length,1);h.client.destroy();
});
test("a delayed upload cannot contaminate the next room's assets", async () => {
  const h = harness(); await h.join(); const slow = deferred();
  h.routes.set(`POST /api/worlds/${WORLD}/assets`, () => slow.promise);
  const upload = h.client.uploadAsset({ buffer: new ArrayBuffer(1), name: "a.stl", upAxis: "z", units: "mm" });
  const rejected = assert.rejects(upload, /room_changed/); await h.client.openWorld(OTHER); h.sockets.at(-1).open(OTHER);
  slow.resolve(h.response({ asset: { id: ASSET } })); await rejected;
  assert.equal(h.client.getState().assets.length, 0); h.client.destroy();
});
test("1000 duplicate-device close never reconnects indefinitely; unexpected close is bounded backoff", async () => {
  const h = harness(); await h.join(); h.sockets[0].close(1000, "connected in another tab");
  assert.equal(h.client.getState().error, "connected_elsewhere"); assert.equal(h.timers.size, 0); h.client.destroy();
  const other = harness(); await other.join(); other.sockets[0].remoteClose(1006);
  assert.equal(other.client.getState().connection, "reconnecting"); assert.equal([...other.timers.values()][0].delay, 1000);
  other.client.leaveWorld(); assert.equal(other.timers.size, 0); other.client.destroy();
});
test("a socket with no initial snapshot closes with a browser-valid code and reconnects", async () => {
  const h = harness(); await h.authenticate(); await h.client.openWorld(WORLD);
  const slow = h.sockets[0]; slow.readyState = 1; slow.onopen();
  slow.closeReply = [1000, "disconnected"];
  const timeout = [...h.timers.values()].find(timer => timer.delay === 12000);
  assert.ok(timeout); timeout.fn();
  assert.equal(slow.readyState, 3);
  assert.equal(h.client.getState().connection, "reconnecting");
  const retry = [...h.timers.entries()].find(([, timer]) => timer.delay === 1000);
  assert.ok(retry); h.timers.delete(retry[0]); await retry[1].fn();
  assert.equal(h.sockets.length, 2); h.sockets[1].open();
  assert.equal(h.client.getState().connection, "connected");
  assert.equal(h.client.getState().snapshotSeq, 1);
  assert.equal(h.timers.size, 0); h.client.destroy();
});

test("punch uses its own ephemeral subscription and is scoped to a connected room and restore epoch", async () => {
  const h = harness(), events = [];
  const unsubscribe = h.client.subscribePunch(event => events.push(event));
  assert.equal(h.client.punch(), false);
  await h.authenticate(); await h.client.openWorld(WORLD);
  const ws = h.sockets[0];
  const hit = { type: "punch", restoreCommit: null, actorId: USER.id, targetId: OTHER };
  ws.message(hit);
  assert.equal(h.client.punch(), false);
  assert.deepEqual(events, []);
  ws.open();
  assert.equal(h.client.punch(USER.id), false);
  assert.equal(h.client.punch("-".repeat(36)), false);
  assert.equal(h.client.punch(null), false);
  assert.equal(h.client.punch(), true);
  assert.equal(h.client.punch(), false);
  assert.deepEqual(ws.sent, [{ type: "punch", restoreCommit: null }]);
  const snapshotBefore = h.client.getState();
  ws.message(hit);
  ws.message({ ...hit, targetId: "invalid-id" });
  ws.message({ ...hit, targetId: USER.id });
  assert.deepEqual(events, [{ actorId: USER.id, targetId: OTHER }]);
  assert.ok(Object.isFrozen(events[0]));
  assert.deepEqual(h.client.getState(), snapshotBefore);

  ws.message({ type: "state", ...snapshot(WORLD, 1), restoreCommit: ASSET });
  h.advance(800);
  assert.equal(h.client.punch(OTHER), true);
  assert.deepEqual(ws.sent.at(-1), { type: "punch", restoreCommit: ASSET, targetId: OTHER });
  ws.message(hit);
  ws.message({ ...hit, restoreCommit: ASSET, targetId: null });
  assert.deepEqual(events.at(-1), { actorId: USER.id, targetId: null });
  assert.equal(events.length, 2);
  unsubscribe();
  ws.message({ ...hit, restoreCommit: ASSET });
  h.client.leaveWorld();
  assert.equal(h.client.punch(), false);
  ws.message({ ...hit, restoreCommit: ASSET });
  assert.equal(events.length, 2); h.client.destroy();
});

test("a recovered membership read cannot reschedule a room abandoned by its listener", async () => {
  const h = harness(); await h.join();
  h.client.subscribe((state, event) => {
    if (event === "room" && state.world?.id === WORLD && state.connection === "offline") h.client.leaveWorld();
  });
  h.sockets[0].remoteClose(1008);
  await tick();
  assert.equal(h.client.getState().world, null);
  assert.equal(h.client.getState().connection, "idle");
  assert.equal(h.client.getState().error, null);
  assert.equal(h.timers.size, 0); h.client.destroy();
});
test("chat settles only its matching sender echo and does not mutate world or expose correlation IDs", async () => {
  const h = harness(), messages = [];
  h.client.subscribeChat(message => messages.push(message));
  await assert.rejects(h.client.sendChat("授業の連絡"), { code: "room_not_connected" });
  await h.join();
  const ws = h.sockets[0], before = h.client.getState();
  await assert.rejects(h.client.sendChat("   "), { code: "chat_invalid" });
  assert.equal(ws.sent.length, 0);
  const pending = h.client.sendChat("  授業の連絡  ");
  const { requestId } = ws.sent[0];
  assert.deepEqual(ws.sent[0], { type: "chat", message: "授業の連絡", requestId });
  const peer = { type: "chat", message: "授業の連絡", name: "生徒01", role: "student" };
  ws.message(peer);
  ws.message({ ...peer, message: "無効", role: "guest" });
  ws.message({ type: "chat-error", code: "chat_rate_limit", requestId: "different" });
  await assert.rejects(h.client.sendChat("二重送信"), { code: "chat_pending" });
  ws.message({ type: "chat", message: "授業の連絡", name: "先生", role: "teacher", requestId });
  await pending;
  assert.deepEqual(messages, [
    { message: "授業の連絡", name: "生徒01", role: "student" },
    { message: "授業の連絡", name: "先生", role: "teacher" },
  ]);
  const throttled = h.client.sendChat("速すぎる入力");
  ws.message({ type: "chat-error", code: "chat_rate_limit", requestId: ws.sent.at(-1).requestId });
  await assert.rejects(throttled, { code: "chat_rate_limit" });
  assert.deepEqual(h.client.getState(), before);
  h.client.destroy();
});

test("chat rejects on connection loss without replaying into a recovered or different room", async () => {
  const h = harness(), messages = [];
  h.client.subscribeChat(message => messages.push(message));
  await h.join();
  const original = h.sockets[0], sent = h.client.sendChat("前のワールド");
  const echo = { ...original.sent.at(-1), name: "先生", role: "teacher" };
  original.remoteClose(1006);
  await assert.rejects(sent, { code: "connection_lost" });
  assert.equal([...h.timers.values()].some(item => item.delay === 8000), false);
  await h.client.openWorld(OTHER);
  const replacement = h.sockets.at(-1);
  replacement.open(OTHER);
  original.message(echo);
  assert.deepEqual(replacement.sent, []);
  assert.deepEqual(messages, []);
  h.client.destroy();
});

test("logout rejects pending edit and clears all local identity/object state", async () => {
  const h = harness(); await h.join(); const pending = h.client.editObject("object.create", { assetId: ASSET }); await tick();
  const rejected = assert.rejects(pending, /signed_out/); await h.client.logout(); await rejected;
  assert.equal(h.client.getState().user, null); assert.equal(h.client.getState().objects.length, 0); assert.equal(h.client.getState().worlds.length, 0); h.client.destroy();
});
test("another tab's changed cookie identity cannot inherit the old room connection", async () => {
  const h = harness(); await h.join();
  h.routes.set("GET /api/session", h.response({ user: { ...USER, id: OTHER, role: "student" }, csrf: "new-private-csrf" }));
  await h.client.refreshSession();
  assert.equal(h.client.getState().user.id, OTHER); assert.equal(h.client.getState().world, null);
  assert.equal(h.sockets[0].readyState, 3); assert.equal(h.client.getState().connection, "idle"); h.client.destroy();
});
test("ack timeout rejects and rereads state, never resubmits an ambiguous mutation", async () => {
  const h = harness(); await h.join(); const ws = h.sockets[0];
  const pending = h.client.editObject("object.create", { assetId: ASSET }); await tick();
  const rejected = assert.rejects(pending, /edit_timeout/);
  const timeout = [...h.timers.values()].find((item) => item.delay === 30000); assert.ok(timeout); timeout.fn();
  await rejected; await tick();
  assert.equal(ws.sent.filter((item) => item.type === "object.create").length, 1); h.client.destroy();
});
test("reconnect generation prevents a delayed old-room read from reopening after leave", async () => {
  const h = harness(); await h.join(); const slow = deferred();
  h.routes.set(`GET /api/worlds/${WORLD}/state`, () => slow.promise);
  h.sockets[0].remoteClose(1006); const retry = [...h.timers.values()].find((item) => item.delay === 1000); assert.ok(retry);
  const reopening = retry.fn(); h.client.leaveWorld(); slow.resolve(h.response(snapshot(WORLD)));
  await reopening; assert.equal(h.sockets.length, 1); assert.equal(h.client.getState().world, null); h.client.destroy();
});
test("a peer's new shared STL fetches missing metadata with coalescing and keeps newer revision", async () => {
  const h = harness(); await h.join(); const slow = deferred(), before = h.calls.length;
  h.routes.set(`GET /api/worlds/${WORLD}/state`, () => slow.promise);
  const ws = h.sockets[0]; ws.message({ type: "objects", revision: 1, objects: [{ id: OTHER, assetId: ASSET }] });
  ws.message({ type: "objects", revision: 2, objects: [{ id: OTHER, assetId: ASSET, position: [1, 2, 3] }] });
  assert.equal(h.calls.length, before + 1);
  slow.resolve(h.response({ ...snapshot(WORLD, 1), assets: [{ id: ASSET, sha256: "authoritative-hash" }], objects: [{ id: OTHER, assetId: ASSET }] }));
  await tick(); assert.equal(h.client.getState().assets[0].sha256, "authoritative-hash");
  assert.equal(h.client.getState().revision, 2); assert.deepEqual(h.client.getState().objects[0].position, [1, 2, 3]); h.client.destroy();
});
test("pose subscribers share one readonly snapshot without recopying immutable world objects", async () => {
  const h = harness(), first = [], second = [];
  h.client.subscribe((state, event) => { if (event === "pose") first.push(state); });
  h.client.subscribe((state, event) => { if (event === "pose") second.push(state); });
  await h.join(); const ws = h.sockets[0];
  ws.message({ type: "objects", revision: 1, objects: [{ id: OTHER, name: "shared" }] });
  ws.message({ type: "pose", participant: { id: USER.id, position: [1, 2, 3], yaw: 0 } });
  ws.message({ type: "pose", participant: { id: USER.id, position: [4, 5, 6], yaw: 0 } });
  assert.equal(first[0], second[0]); assert.equal(first[0].objects, first[1].objects);
  assert.equal(Object.isFrozen(first[0]), true); assert.equal(Object.isFrozen(first[0].participants), true);
  assert.throws(() => { first[0].objects[0].name = "tampered"; }, TypeError);
  assert.deepEqual(first[0].participants[0].position, [1, 2, 3]);
  assert.deepEqual(first[1].participants[0].position, [4, 5, 6]); h.client.destroy();
});

test("pose throttling is coalesced movement status and clears only on own accepted pose", async () => {
  const h = harness(); await h.join(); const socket = h.sockets.at(-1), events = [];
  h.client.subscribe((state, event) => events.push(event));
  socket.message({ type: "error", error: "pose_rate_limit" });
  assert.equal(h.client.getState().error, null);
  assert.equal(h.client.getState().movementWarning, "pose_rate_limit");
  socket.message({ type: "error", error: "pose_rate_limit" });
  assert.equal(events.filter(event => event === "movement").length, 1);
  socket.message({ type: "pose", participant: { id: OTHER, position: [0,40,0] } });
  assert.equal(h.client.getState().movementWarning, "pose_rate_limit");
  socket.message({ type: "error", error: "object_owner_required", requestId: "unknown" });
  socket.message({ type: "pose", participant: { id: USER.id, position: [1,40,0] } });
  const recovery = [...h.timers.entries()].find(([, timer]) => timer.delay === 1000);
  assert.ok(recovery); h.timers.delete(recovery[0]); recovery[1].fn();
  assert.equal(h.client.getState().movementWarning, null);
  assert.equal(h.client.getState().error, "object_owner_required");
  socket.message({ type: "error", error: "pose_rate_limit" });
  socket.close(1000);
  assert.equal(h.client.getState().movementWarning, null);
  assert.equal(h.client.getState().error, "connection_closed"); h.client.destroy();
});

test("alternating accepted and limited movement stays one warning until a quiet recovery", async () => {
  const h = harness(); await h.join(); const socket = h.sockets.at(-1), events = [];
  h.client.subscribe((state, event) => { if (event === "movement") events.push(state.movementWarning); });
  for (let i = 0; i < 10; i++) {
    socket.message({ type: "error", error: "pose_rate_limit" });
    socket.message({ type: "pose", participant: { id: USER.id, position: [i,40,0] } });
  }
  assert.deepEqual(events, ["pose_rate_limit"]);
  assert.equal([...h.timers.values()].filter(timer => timer.delay === 1000).length, 1);
  const recovery = [...h.timers.entries()].find(([, timer]) => timer.delay === 1000);
  h.timers.delete(recovery[0]); recovery[1].fn();
  assert.deepEqual(events, ["pose_rate_limit", null]);
  socket.message({ type: "error", error: "pose_rate_limit" });
  socket.message({ type: "pose", participant: { id: USER.id, position: [10,40,0] } });
  h.client.leaveWorld(); assert.equal(h.client.getState().movementWarning, null);
  assert.equal([...h.timers.values()].filter(timer => timer.delay === 1000).length, 0); h.client.destroy();
});

test("request-correlated failures never become movement-only warnings", async () => {
  const h = harness(); await h.join(); const socket = h.sockets.at(-1);
  const edit = h.client.editObject("object.delete", { id: OTHER }); await tick();
  const requestId = socket.sent.at(-1).requestId;
  socket.message({ type: "error", error: "pose_rate_limit", requestId });
  await assert.rejects(edit, /pose_rate_limit/);
  assert.equal(h.client.getState().error, "pose_rate_limit");
  assert.equal(h.client.getState().movementWarning, null); h.client.destroy();
});
