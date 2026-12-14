import { freePlacement, validatePlacement, validFreePlacementOrigin, validPlacementOrigin } from "../src/placement.js";
import { LIMITS, SchoolError, fail, json, publicAvatar, sha256, validId } from "./school-common.mjs";
import { all, assetPublic, authorizeRoomSession, first, getAsset, worldPublic } from "./school-store.mjs";
import { readAssetModel } from "./school-assets.mjs";
import { loadRegionalPlacement } from "./regional-placement.mjs";
import { CLASSROOM_ID, managesWorld } from "./classroom-id.mjs";
import { validAvatarMotion } from "../src/avatar-motion.js";
import { avatarFlinchCooldownMs, avatarPunchCooldownMs, avatarPunchDistanceSquared, validAvatarPunchTargetId } from "../src/avatar-punch.js";
import { stlFinish, stlSurface, validSTLFinish, validSTLSurface } from "../src/stl-appearance.js";
import { validSTLColor, stlColor, validExhibitText } from "../src/workshop-presentation.js";
import { sharedObjectOverlap } from "../src/workshop-access.js";
import { normalizeSchoolChatMessage, SCHOOL_CHAT_COOLDOWN_MS, validSchoolChatRequestId } from "../src/school-chat-text.js";

const DEFAULT_POSE = Object.freeze({ position: [195, 74.4, 105], yaw: 0 });
const livePoseKey = (userId) => `live-pose:${userId}`;
function storedPose(value) {
  try {
    const source = typeof value === "string" ? JSON.parse(value) : value;
    const pose = validatePose({ ...source, seq: 0 });
    return { position: pose.position, yaw: pose.yaw };
  } catch { return null; }
}
function vector(value, minimum, maximum, name) {
  if (!Array.isArray(value) || value.length !== 3 || !value.every((n) => Number.isFinite(n) && n >= minimum && n <= maximum)) fail(400, `invalid_${name}`);
  return [...value];
}
export function validatePose(value) {
  const position = vector(value.position, -25000, 25000, "pose");
  // Same geospatial world coordinates as the renderer; flight height is bounded separately.
  if (position[1] < -100 || position[1] > 1200 || !Number.isFinite(value.yaw) || Math.abs(value.yaw) > Math.PI * 100) fail(400, "invalid_pose");
  if (!Number.isSafeInteger(value.seq) || value.seq < 0) fail(400, "invalid_pose_sequence");
  if (value.animation !== undefined && !validAvatarMotion(value.animation)) fail(400, "invalid_pose_animation");
  return { position, yaw: value.yaw, seq: value.seq,
    ...(value.animation === undefined ? {} : { animation: value.animation }) };
}
export function validateTransform(value) {
  const validOrigin = value.placementMode === "free" ? validFreePlacementOrigin : validPlacementOrigin;
  if (!validOrigin(value.position)) fail(400, "invalid_position");
  const scale = vector(value.scale, 0.000001, Infinity, "scale");
  if (!scale.every(v => Number.isFinite(Math.fround(v)))) fail(400, "invalid_scale");
  return {
    position: [...value.position],
    rotation: vector(value.rotation, -Math.PI * 100, Math.PI * 100, "rotation"),
    scale,
  };
}
function overlaps(a, b) {
  return sharedObjectOverlap(a, { bounds: b });
}
function sameAvatarProfile(attachment, session) {
  return attachment.avatarJson === session.avatar_json && attachment.avatar?.role === session.role;
}

// Plain Durable Object classes are supported by Workers. No test or auth-bypass env
// switch exists: dependencies are an optional constructor argument used only by Node tests.
export class SchoolRoom {
  constructor(ctx, env, dependencies = {}) {
    this.ctx = ctx; this.env = env;
    this.now = dependencies.now ?? (() => Date.now());
    this.makePair = dependencies.makePair ?? (() => new WebSocketPair());
    this.upgradeResponse = dependencies.upgradeResponse ?? ((client) => new Response(null, { status: 101, webSocket: client }));
    this.loadPlacement = dependencies.loadPlacement ?? (candidate => loadRegionalPlacement(env.ASSETS,candidate));
    this.sessions = new Map();
    this.chatSentAt = new Map();
    this.assetCache = new Map();
    this.pendingPlacements = new Set();
    this.tail = Promise.resolve();
    for (const socket of ctx.getWebSockets()) {
      const attachment = socket.deserializeAttachment();
      if (attachment?.userId && attachment.sessionHash && socket.readyState === 1) {
        if (!attachment.connectionId) {
          attachment.connectionId = crypto.randomUUID();
          attachment.poseVersion = 0;
          attachment.minPoseVersion = 0;
          socket.serializeAttachment(attachment);
        }
        this.sessions.set(socket, attachment);
      }
    }
    const initialize = async () => {
      this.state = await ctx.storage.get("world-state") ?? null;
      this.restoreRecovery = await ctx.storage.get("restore-recovery") ?? null;
    };
    this.ready = ctx.blockConcurrencyWhile ? ctx.blockConcurrencyWhile(initialize) : initialize();
  }
  serial(task) {
    const result = this.tail.then(() => this.ready).then(task);
    this.tail = result.catch(() => {});
    return result;
  }
  async caller(request, teacher = false) {
    // Only index.mjs can reach this DO: it creates this header, and never forwards
    // a user-supplied header. The actual session/membership is rechecked here.
    let context;
    try { context = JSON.parse(request.headers.get("X-School-Context")); } catch { fail(401, "login_required"); }
    if (!context || !validId(context.worldId) || typeof context.sessionHash !== "string" || !/^[a-f0-9]{64}$/.test(context.sessionHash)) fail(401, "login_required");
    const authorized = await authorizeRoomSession(this.env.DB, context.worldId, context.sessionHash, Math.floor(this.now() / 1000), teacher);
    if (this.state && this.state.worldId !== context.worldId) fail(403, "room_mismatch");
    if (!this.state) {
      const initial = { worldId: context.worldId, revision: 0, objects: [], recent: [] };
      // A room can hibernate before any edit; its identity must survive that too.
      await this.ctx.storage.put("world-state", initial);
      this.state = initial;
    }
    return { ...authorized, context };
  }
  fetch(request) { return this.serial(() => this.handleFetch(request)); }
  async handleFetch(request) {
    try {
      await this.recoverRestore();
      const path = new URL(request.url).pathname;
      const caller = await this.caller(request, ["/save", "/restore"].includes(path));
      if (path === "/refresh-avatars" && request.method === "POST") {
        await this.pruneExpired(); this.broadcastPresence(); return json({ ok: true });
      }
      if (path === "/socket" && request.method === "GET") {
        if ((request.headers.get("Upgrade") ?? "").toLowerCase() !== "websocket") fail(426, "websocket_required");
        return await this.connect(caller);
      }
      if (path === "/state" && request.method === "GET") {
        return json(await this.snapshot(caller.world, caller.session, caller.context.sessionHash));
      }
      if (path === "/save" && request.method === "POST") return json(await this.save(caller));
      if (path === "/restore" && request.method === "POST") {
        const data = await request.json();
        return json(await this.restore(caller, data));
      }
      if (path === "/disconnect" && request.method === "POST") {
        for (const [socket, attachment] of this.sessions) {
          if (attachment.sessionHash === caller.context.sessionHash) this.remove(socket, 1000, "signed out");
        }
        this.broadcastPresence();
        return json({ ok: true });
      }
      fail(404, "not_found");
    } catch (error) {
      return json({ error: error instanceof SchoolError ? error.code : "internal_error" }, error instanceof SchoolError ? error.status : 500);
    }
  }
  async connect(caller) {
    // Capacity counts identities, not tabs. Queue serialization makes simultaneous
    // reconnects/capacity checks race-safe, including the old close event.
    const capacity = caller.world.id === CLASSROOM_ID ? LIMITS.classroomParticipants : LIMITS.participants;
    // The initial snapshot also checks every session. Only do an earlier check
    // if stale sockets could otherwise prevent this member from joining.
    if (this.accountCount() >= capacity) await this.pruneExpired();
    const peers = this.accountSockets(caller.session.id);
    if (!peers.length && this.accountCount() >= capacity) fail(409, "room_full");
    const current = peers[0]?.[1];
    const savedPose = await this.identityPose(caller.session.id, caller.membership.pose_json, current);
    // Preserve the old connection if durable pose storage is unavailable. Each
    // member has one small record, never a history or an 8Hz world-state rewrite.
    await this.persistLivePose(caller.session.id, savedPose);
    const sibling = peers.find(([, member]) => member.sessionHash !== caller.context.sessionHash)?.[1];
    const livePose = { ...savedPose };
    if (sibling?.pose.animation && sibling.pose.yaw === savedPose.yaw &&
        savedPose.position.every((n,i) => n === sibling.pose.position[i])) livePose.animation = sibling.pose.animation;
    for (const [socket, member] of peers) {
      if (member.sessionHash === caller.context.sessionHash) this.remove(socket, 1000, "connected in another tab");
      else {
        member.pose = livePose;
        socket.serializeAttachment(member);
      }
    }
    const pair = this.makePair(), [client, server] = Object.values(pair);
    const attachment = { userId: caller.session.id, sessionHash: caller.context.sessionHash, connectionId: crypto.randomUUID(),
      poseVersion: current?.poseVersion ?? 0, minPoseVersion: current?.poseVersion ?? 0, lastPoseSource: current?.lastPoseSource ?? null,
      expiresAt: caller.session.expires_at, avatar: publicAvatar(caller.session), avatarJson: caller.session.avatar_json,
      pose: livePose, poseRestoreCommit: this.poseRestoreCommit(), lastSeq: -1,
      lastPunchAt: current?.lastPunchAt ?? -1e15, lastFlinchAt: current?.lastFlinchAt ?? -1e15,
      lastChatAt: Math.max(current?.lastChatAt ?? -1e15, this.chatSentAt.get(caller.session.id) ?? -1e15),
      lastGatherAt: current?.lastGatherAt ?? current?.gather?.started ?? -1e15,
      lastPoseAt: -1e15, lastEditAt: current?.lastEditAt ?? -1e15, lastPingAt: -1e15, lastSeenAt: this.now(), rateWindowAt: this.now(), rateCount: 0 };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(attachment);
    this.sessions.set(server, attachment);
    try { server.send(JSON.stringify({ type: "state", ...await this.snapshot(caller.world, caller.session, attachment.sessionHash) })); }
    catch (error) { this.remove(server, 1011, "initial state unavailable"); throw error; }
    this.broadcastPresence();
    await this.scheduleAlarm();
    return this.upgradeResponse(client);
  }
  poseRestoreCommit() { return this.state?.restoreCommit ?? null; }
  accountSockets(userId) {
    return [...this.sessions].filter(([, member]) => member.userId === userId);
  }
  accountCount() {
    return new Set([...this.sessions.values()].map(member => member.userId)).size;
  }
  setAccountTimestamp(userId, field, time) {
    for (const [peer, member] of this.accountSockets(userId)) {
      member[field] = time;
      peer.serializeAttachment(member);
    }
  }
  async identityPose(userId, checkpoint = null, attachment = null) {
    const commit = this.poseRestoreCommit(), live = await this.ctx.storage.get(livePoseKey(userId));
    // The existing unique restore commit is also the live-pose epoch. A teacher
    // restore invalidates every old record atomically at the world-state commit;
    // recovery resolves that commit before connect/save can read the D1 mirror.
    const durable = live?.restoreCommit === commit ? storedPose(live.pose) : null;
    if (durable) return durable;
    const attached = attachment && (attachment.poseRestoreCommit ?? null) === commit ? storedPose(attachment.pose) : null;
    return attached ?? storedPose(this.state?.livePoseFallbacks?.[userId]) ?? storedPose(checkpoint) ??
      { position: [...DEFAULT_POSE.position], yaw: DEFAULT_POSE.yaw };
  }
  persistLivePose(userId, pose) {
    return this.ctx.storage.put(livePoseKey(userId), { restoreCommit: this.poseRestoreCommit(),
      pose: { position: [...pose.position], yaw: pose.yaw } });
  }
  async memberPoses(members) {
    const capacity = this.state.worldId === CLASSROOM_ID ? LIMITS.classroomParticipants : LIMITS.participants;
    if (members.length > capacity) fail(503, "room_members_invalid");
    const active = new Map([...this.sessions.values()].map((attachment) => [attachment.userId, attachment]));
    return Object.fromEntries(await Promise.all(members.map(async (member) =>
      [member.user_id, await this.identityPose(member.user_id, member.pose_json, active.get(member.user_id))])));
  }
  participants() {
    const accounts = new Map();
    for (const member of this.sessions.values()) {
      const account = accounts.get(member.userId);
      if (account) account.connectionCount++;
      else accounts.set(member.userId, { ...member.avatar, ...member.pose,
        userId: member.userId, connectionCount: 1, poseVersion: member.poseVersion ?? 0, position: [...member.pose.position] });
    }
    return [...accounts.values()];
  }
  async snapshot(world, session, sessionHash = null) {
    if (await this.pruneExpired()) this.broadcastPresence();
    const assets = await all(this.env.DB, "SELECT * FROM school_assets WHERE world_id=? AND status='ready' ORDER BY created_at,rowid", world.id);
    const teacher = managesWorld(world, session);
    const own = this.accountSockets(session.id).find(([, member]) => member.sessionHash === sessionHash)?.[1];
    const saved = teacher ? await all(this.env.DB, "SELECT id,revision,created_at FROM school_snapshots WHERE world_id=? ORDER BY created_at DESC,id DESC LIMIT 20", world.id) : [];
    return { revision: this.state.revision, restoreCommit: this.poseRestoreCommit(), world: worldPublic(world, teacher),
      ...(own ? { selfConnectionId: own.connectionId, selfParticipantId: own.userId, poseVersion: own.poseVersion ?? 0 } : {}),
      participants: this.participants(), objects: this.state.objects, assets: assets.map(assetPublic),
      snapshots: saved.map((row) => ({ id: row.id, revision: row.revision, createdAt: row.created_at })) };
  }
  broadcast(message, excludedSocket = null) {
    const data = JSON.stringify(message);
    let removed = false;
    for (const socket of this.sessions.keys()) {
      if (socket === excludedSocket) continue;
      try { socket.send(data); }
      catch { this.remove(socket, 1011, "connection lost"); removed = true; }
    }
    if (removed) this.broadcastPresence();
  }
  broadcastPresence() { this.broadcast({ type: "participants", participants: this.participants(), revision: this.state?.revision ?? 0 }); }
  remove(socket, code, reason) {
    this.sessions.delete(socket);
    try { socket.close(code, reason); } catch { /* already closed */ }
  }
  async pruneExpired() {
    if (!this.sessions.size) return;
    const now = Math.floor(this.now() / 1000);
    // One account can have several login sessions. Keep each D1 statement below
    // its bound-parameter limit even when a full classroom has multiple devices.
    const hashes = [...this.sessions.values()].map((attachment) => attachment.sessionHash);
    const byHash = new Map();
    for (let offset = 0; offset < hashes.length; offset += 80) {
      const chunk = hashes.slice(offset, offset + 80);
      const rows = await all(this.env.DB, `SELECT s.token_hash,u.id,u.role,u.avatar_json
      FROM school_sessions s JOIN school_users u ON u.id=s.user_id
      JOIN school_members m ON m.user_id=u.id AND m.world_id=?
      WHERE s.expires_at>? AND s.token_hash IN (${chunk.map(() => "?").join(",")})`, this.state.worldId, now, ...chunk);
      for (const row of rows) byHash.set(row.token_hash, row);
    }
    let changed = false;
    for (const [socket, attachment] of this.sessions) {
      const session = byHash.get(attachment.sessionHash);
      const avatar = session?.id === attachment.userId ?
        (sameAvatarProfile(attachment, session) ? attachment.avatar : publicAvatar(session)) : null;
      if (socket.readyState !== 1 || !avatar || avatar.namePending || !(attachment.expiresAt > now && this.now() - attachment.lastSeenAt <= 60000)) {
        this.remove(socket, 1008, "session expired"); changed = true;
      }
      else if (this.refreshAvatar(attachment, session, avatar)) {
        changed = true; socket.serializeAttachment(attachment);
      }
    }
    return changed;
  }
  refreshAvatar(attachment, session, avatar) {
    if (sameAvatarProfile(attachment, session)) return false;
    attachment.avatarJson = session.avatar_json;
    attachment.avatar = avatar ?? publicAvatar(session);
    return true;
  }
  async scheduleAlarm() {
    if (!this.ctx.storage.setAlarm || !this.sessions.size) return;
    const earliest = Math.min(...[...this.sessions.values()].map((attachment) => Math.min(attachment.expiresAt * 1000, attachment.lastSeenAt + 60001)));
    await this.ctx.storage.setAlarm(Math.max(this.now() + 1000, earliest));
  }
  alarm() { return this.serial(async () => { await this.recoverRestore(); await this.pruneExpired(); this.broadcastPresence(); await this.scheduleAlarm(); }); }
  webSocketClose(socket) { return this.serial(() => { if (this.sessions.has(socket)) { this.remove(socket, 1000, "disconnected"); this.broadcastPresence(); } }); }
  webSocketError(socket) { return this.serial(() => { this.remove(socket, 1011, "connection error"); this.broadcastPresence(); }); }
  chatError(socket, requestId, code) {
    try { socket.send(JSON.stringify({ type: "chat-error", requestId, code })); }
    catch { this.remove(socket, 1011, "connection lost"); }
  }
  async chat(socket, attachment, value) {
    const { requestId } = value;
    if (!validSchoolChatRequestId(requestId)) return;
    const message = Object.keys(value).length === 3 ? normalizeSchoolChatMessage(value.message) : null;
    if (message === null) { this.chatError(socket, requestId, "chat_invalid"); return; }
    if (socket.readyState !== 1 || !this.state?.worldId) return;
    const previous = Math.max(attachment.lastChatAt ?? -Infinity, this.chatSentAt.get(attachment.userId) ?? -Infinity);
    if (this.now() - previous < SCHOOL_CHAT_COOLDOWN_MS) {
      this.chatError(socket, requestId, "chat_rate_limit"); return;
    }
    // Check revocation and membership for the sender and every recipient in
    // one indexed read. An admitted socket can survive a PIN reset briefly.
    const count = this.sessions.size;
    if (await this.pruneExpired() || this.sessions.size !== count) this.broadcastPresence();
    if (this.sessions.get(socket) !== attachment || socket.readyState !== 1) return;
    const now = this.now();
    for (const [userId, sentAt] of this.chatSentAt) {
      if (now - sentAt >= SCHOOL_CHAT_COOLDOWN_MS) this.chatSentAt.delete(userId);
    }
    this.chatSentAt.set(attachment.userId, now);
    attachment.lastSeenAt = now;
    this.setAccountTimestamp(attachment.userId, "lastChatAt", now);
    const { name, role } = attachment.avatar;
    const packet = { type: "chat", message, name, role };
    socket.send(JSON.stringify({ ...packet, requestId }));
    this.broadcast(packet, socket);
  }
  async gather(socket, attachment, { session, world }, value) {
    if (!managesWorld(world, session)) fail(403, "teacher_required");
    const { requestId, id, count, revision, restoreCommit } = value;
    // Clients can select an existing work, never a destination or a recipient.
    if (Object.keys(value).length !== 6 || !validId(requestId) || !validId(id) ||
        !Number.isInteger(count) || count < 1 || count > LIMITS.students) fail(400, "invalid_command");
    if (revision !== this.state.revision || restoreCommit !== this.poseRestoreCommit()) fail(409, "stale_revision");
    const work = this.state.objects.find(item => item.id === id);
    if (!work) fail(404, "object_not_found");
    if (this.now() - (attachment.lastGatherAt ?? attachment.gather?.started ?? -Infinity) < 5000) fail(429, "gather_rate_limit");
    const author = await first(this.env.DB, `SELECT u.id FROM school_members m JOIN school_users u ON u.id=m.user_id
      WHERE m.world_id=? AND u.id=? AND u.role='student'`, world.id, work.ownerId);
    if (!author) fail(403, "student_work_required");
    const before = this.sessions.size;
    if (await this.pruneExpired() || this.sessions.size !== before) this.broadcastPresence();
    if (this.sessions.get(socket) !== attachment || socket.readyState !== 1) return;
    if (attachment.avatar.role !== "teacher") fail(403, "teacher_required");
    const students = this.participants().filter(member => member.role === "student");
    if (students.length !== count) fail(409, "gather_members_changed");
    // An ephemeral ticket only lives on this teacher socket. No world edit,
    // checkpoint change or queued movement for a student who joins later.
    const ticket = { requestId, started: this.now(), restoreCommit, remaining: [], count, arrived: 0, failed: 0 };
    for (const [slot, student] of students.entries()) {
      let delivered = false;
      const message = JSON.stringify({ type: "gather", requestId, id, slot, count, revision, restoreCommit });
      for (const [peer, member] of this.accountSockets(student.userId)) {
        try {
          peer.send(message);
          member.gatherDeliveries = (member.gatherDeliveries ?? []).filter(item => ticket.started - item.started <= 20000);
          member.gatherDeliveries.push({ requestId, started: ticket.started, failed: false });
          peer.serializeAttachment(member);
          delivered = true;
        } catch { this.remove(peer, 1011, "connection lost"); }
      }
      if (delivered) ticket.remaining.push(student.userId);
      else ticket.failed++;
    }
    attachment.gather = ticket;
    attachment.lastSeenAt = ticket.started;
    this.setAccountTimestamp(attachment.userId, "lastGatherAt", ticket.started);
    socket.send(JSON.stringify({ type: "ack", requestId, id, count, failed: ticket.failed }));
    if (ticket.failed) this.broadcastPresence();
  }
  gatherResult(session, value, socket, attachment) {
    if (session.role !== "student" || !validId(value.requestId) || typeof value.arrived !== "boolean") return;
    for (const [teacher, member] of this.sessions) {
      const ticket = member.gather;
      if (member.avatar.role !== "teacher" || !ticket || ticket.requestId !== value.requestId ||
          ticket.restoreCommit !== this.poseRestoreCommit() || this.now() - ticket.started > 20000) continue;
      const index = ticket.remaining.indexOf(session.id);
      if (index < 0) continue;
      const delivery = attachment.gatherDeliveries?.find(item => item.requestId === ticket.requestId);
      if (!value.arrived && delivery) {
        delivery.failed = true;
        socket.serializeAttachment(attachment);
        if (this.accountSockets(session.id).some(([, member]) =>
          member.gatherDeliveries?.some(item => item.requestId === ticket.requestId && !item.failed))) continue;
      }
      ticket.remaining.splice(index, 1);
      if (value.arrived) ticket.arrived++; else ticket.failed++;
      teacher.serializeAttachment(member);
      const { requestId, arrived, failed } = ticket;
      try { teacher.send(JSON.stringify({ type: "gather.progress", requestId, arrived, failed })); }
      catch { this.remove(teacher, 1011, "connection lost"); }
    }
  }
  async punch(socket, attachment, restoreCommit, requestedTargetId) {
    const time = this.now(), commit = this.poseRestoreCommit();
    if (restoreCommit !== commit || (attachment.poseRestoreCommit ?? null) !== commit ||
        time - (attachment.lastPunchAt ?? -Infinity) < avatarPunchCooldownMs) return;
    this.setAccountTimestamp(attachment.userId, "lastPunchAt", time);
    // A signed-out device may still look open. A targeted hit is valid if the
    // account has at least one live, authorized connection at its shared pose.
    if (requestedTargetId !== undefined) {
      if (await this.pruneExpired()) this.broadcastPresence();
      if (this.sessions.get(socket) !== attachment) return;
    }

    let nearest = null, distance = Infinity;
    const now = Math.floor(time / 1000);
    for (const entry of this.sessions) {
      const [peer, target] = entry;
      if ((requestedTargetId !== undefined && target.userId !== requestedTargetId) ||
          target.userId === attachment.userId || peer.readyState !== 1 || target.expiresAt <= now ||
          time - target.lastSeenAt > 60000 || (target.poseRestoreCommit ?? null) !== commit) continue;
      const candidate = avatarPunchDistanceSquared(attachment.pose, target.pose);
      if (candidate >= distance) continue;
      nearest = entry;
      distance = candidate;
    }

    let targetId = null;
    if (nearest) {
      const [peer, target] = nearest;
      if (time - (target.lastFlinchAt ?? -Infinity) >= avatarFlinchCooldownMs) {
        if (socket.readyState !== 1) return;
        if (peer.readyState === 1) {
          this.setAccountTimestamp(target.userId, "lastFlinchAt", time);
          targetId = target.userId;
        }
      }
    }
    this.broadcast({ type: "punch", restoreCommit: commit, actorId: attachment.userId, targetId });
  }
  async webSocketMessage(socket, data) {
    let preparation;
    await this.serial(async () => {
      let value;
      try {
        const attachment = this.sessions.get(socket);
        if (!attachment) fail(401, "login_required");
        if (this.now() - attachment.rateWindowAt >= 1000) { attachment.rateWindowAt = this.now(); attachment.rateCount = 0; }
        if (++attachment.rateCount > 20) {
          this.remove(socket, 1008, "message rate limit"); this.broadcastPresence(); fail(429, "message_rate_limit");
        }
        socket.serializeAttachment(attachment);
        if (typeof data !== "string" || new TextEncoder().encode(data).length > LIMITS.messageBytes) fail(413, "message_too_large");
        try { value = JSON.parse(data); } catch { fail(400, "invalid_message"); }
        if (!value || typeof value !== "object" || Array.isArray(value)) fail(400, "invalid_message");
        if (value.type === "chat") { await this.chat(socket, attachment, value); return; }
        if (value.type === "punch") {
          const targeted = Object.hasOwn(value, "targetId");
          if (!Object.hasOwn(value, "restoreCommit") || Object.keys(value).length !== (targeted ? 3 : 2) ||
              (targeted && (!validAvatarPunchTargetId(value.targetId) || value.targetId === attachment.userId))) return;
        }
        await this.recoverRestore();
        const now = Math.floor(this.now() / 1000);
        let authorization;
        try {
          if (attachment.expiresAt <= now) fail(401, "room_login_required");
          authorization = await authorizeRoomSession(this.env.DB, this.state.worldId, attachment.sessionHash, now);
        } catch (error) {
          if (error instanceof SchoolError && (error.status === 401 || error.code === "name_required")) { this.remove(socket, 1008, "session expired"); this.broadcastPresence(); }
          throw error;
        }
        const { session, world } = authorization;
        if (this.refreshAvatar(attachment, session)) {
          socket.serializeAttachment(attachment);
          this.broadcastPresence();
        }
        if (value.type === "gather") { await this.gather(socket, attachment, authorization, value); return; }
        if (value.type === "gather.result") { this.gatherResult(session, value, socket, attachment); return; }
        if (value.type === "punch") { await this.punch(socket, attachment, value.restoreCommit, value.targetId); return; }
        if (value.type === "ping") {
          const pingAt = this.now();
          if (!Number.isFinite(pingAt)) fail(429, "ping_rate_limit");
          // Heartbeats are independent of the 8Hz pose stream. lastSeenAt is
          // shared liveness, not the ping budget: a pose a few milliseconds ago
          // must not make the normal 20-second heartbeat fail. Older attached
          // sockets have no lastPingAt; malformed/future values fail closed for
          // one interval, then recover from a finite clamped timestamp.
          const previousPing = attachment.lastPingAt === undefined ? -1e15 :
            Number.isFinite(attachment.lastPingAt) ? Math.max(-1e15, Math.min(pingAt, attachment.lastPingAt)) : pingAt;
          attachment.lastPingAt = previousPing;
          if (pingAt - previousPing < 100) {
            socket.serializeAttachment(attachment); fail(429, "ping_rate_limit");
          }
          attachment.lastPingAt = pingAt; attachment.lastSeenAt = pingAt; socket.serializeAttachment(attachment);
          socket.send(JSON.stringify({ type: "pong" }));
          return;
        }
        if (value.type === "pose") {
          // A packet may have been queued before a teacher restore but arrive
          // after its commit. Never promote that old position into the new live
          // epoch. Even the initial null epoch must be explicit; only a full
          // state snapshot authorizes the client to switch movement generations.
          if (!Object.hasOwn(value, "restoreCommit") || value.restoreCommit !== this.poseRestoreCommit()) fail(409, "stale_pose_epoch");
          const pose = validatePose(value);
          if (pose.seq <= attachment.lastSeq) fail(409, "stale_pose");
          if (Object.hasOwn(value, "poseVersion")) {
            if (!Number.isSafeInteger(value.poseVersion) || value.poseVersion < 0) fail(400, "invalid_pose");
            if (value.poseVersion < attachment.minPoseVersion || value.poseVersion > attachment.poseVersion) {
              socket.send(JSON.stringify({ ...this.posePacket(attachment), correction: true }));
              return;
            }
          } else if (attachment.lastPoseSource && attachment.lastPoseSource !== attachment.connectionId &&
                     this.accountSockets(attachment.userId).length > 1) {
            // Older builds continuously sent their local camera pose, even when
            // idle. Once a peer moves, those unversioned frames can no longer
            // take control while both devices are online.
            return;
          }
          if (this.now() - attachment.lastPoseAt < 100) fail(429, "pose_rate_limit");
          // A successful broadcast must survive socket loss / logout / DO
          // eviction. Do not expose a pose whose durable write was rejected.
          await this.persistLivePose(attachment.userId, pose);
          const currentPose = { position: pose.position, yaw: pose.yaw,
            ...(pose.animation === undefined ? {} : { animation: pose.animation }) };
          const version = attachment.poseVersion + 1;
          attachment.lastSeq = pose.seq; attachment.lastPoseAt = this.now(); attachment.lastSeenAt = this.now();
          for (const [peer, member] of this.accountSockets(attachment.userId)) {
            member.pose = currentPose;
            member.poseRestoreCommit = this.poseRestoreCommit();
            member.poseVersion = version;
            member.lastPoseSource = attachment.connectionId;
            if (peer !== socket) member.minPoseVersion = version;
            peer.serializeAttachment(member);
          }
          this.broadcast(this.posePacket(attachment));
          return;
        }
        if (!["object.create", "object.update", "object.delete", "object.paint", "object.describe"].includes(value.type) || !validId(value.requestId)) fail(400, "invalid_command");
        const fingerprint = await sha256(JSON.stringify(value));
        const previous = this.state.recent.find((entry) => entry.userId === session.id && entry.requestId === value.requestId);
        if (previous) {
          if (previous.fingerprint !== fingerprint) fail(409, "request_id_reused");
          socket.send(JSON.stringify({ ...previous.ack, revision: this.state.revision }));
          return;
        }
        if (!Number.isSafeInteger(value.revision) || value.revision !== this.state.revision) fail(409, "stale_revision");
        if (this.now() - attachment.lastEditAt < 250) fail(429, "edit_rate_limit");
        attachment.lastSeenAt = this.now();
        this.setAccountTimestamp(attachment.userId, "lastEditAt", this.now());
        if(value.type==='object.create' || value.type==='object.update'){
          if(this.pendingPlacements.has(session.id))fail(429,'edit_rate_limit');
          const current=this.state.objects.find(object=>object.id===value.id);
          if(value.type==='object.update' && !current)fail(404,'object_not_found');
          if(value.type==='object.update' && current.ownerId!==session.id)fail(403,'object_owner_required');
          const asset=await getAsset(this.env.DB,world.id,value.type==='object.create'?value.assetId:current.assetId);
          if(asset.owner_id!==session.id)fail(403,'asset_owner_required');
          const candidate={positions:(await this.model(asset)).positions,...validateTransform(value)};
          this.pendingPlacements.add(session.id);
          preparation={value,fingerprint,attachment,userId:session.id,candidate,restoreCommit:this.poseRestoreCommit()};
          return;
        }
        await this.commitEdit(socket,value,session,world,fingerprint);
      } catch (error) {
        if (value?.type === "punch") return;
        if (value?.type === "chat") {
          if (socket.readyState === 1 && validSchoolChatRequestId(value.requestId)) {
            this.chatError(socket, value.requestId, "chat_unavailable");
          }
          return;
        }
        try { socket.send(JSON.stringify({ type: "error", error: error instanceof SchoolError ? error.code : "internal_error",
          ...(validId(value?.requestId) ? { requestId: value.requestId } : {}), revision: this.state?.revision ?? 0 })); } catch { /* closed */ }
      }
    });
    if(!preparation)return;
    const {value,fingerprint,attachment,userId,candidate,restoreCommit}=preparation;
    try{
      // Remote elevation I/O must not occupy the classroom mutation queue.
      // Other users' pose, heartbeat, close and restore events remain live.
      const environment = value.placementMode === "free" ? undefined : await this.loadPlacement(candidate);
      await this.serial(async()=>{
        await this.recoverRestore();
        if(this.sessions.get(socket)!==attachment||socket.readyState!==1)fail(401,'login_required');
        const {session,world}=await authorizeRoomSession(this.env.DB,this.state.worldId,attachment.sessionHash,Math.floor(this.now()/1000));
        if(session.id!==userId)fail(401,'login_required');
        if(value.revision!==this.state.revision||restoreCommit!==this.poseRestoreCommit())fail(409,'stale_revision');
        // applyEdit rechecks the current asset, ownership and placement rules.
        await this.commitEdit(socket,value,session,world,fingerprint,environment);
      });
    }catch(error){
      try{socket.send(JSON.stringify({type:'error',error:error instanceof SchoolError?error.code:'internal_error',requestId:value.requestId,revision:this.state?.revision??0}));}catch{/* closed */}
    }finally{this.pendingPlacements.delete(userId);}
  }
  posePacket(member) {
    // Visual design is already in the roster, and never rides the 8Hz stream.
    const { design, ...avatar } = member.avatar;
    return { type: "pose", revision: this.state.revision, sourceConnectionId: member.lastPoseSource,
      poseVersion: member.poseVersion, participant: { ...avatar, ...member.pose, userId: member.userId, poseVersion: member.poseVersion } };
  }
  async commitEdit(socket,value,session,world,fingerprint,environment) {
    const before=this.state;let ack;
    try{
      const result=await this.applyEdit(value,session,world,environment);
      ack={type:'ack',requestId:value.requestId,revision:this.state.revision,id:result.id};
      this.state.recent=[...this.state.recent,{userId:session.id,requestId:value.requestId,fingerprint,ack}].slice(-128);
      await this.ctx.storage.put('world-state',this.state);
    }catch(error){this.state=before;throw error;}
    this.broadcast({type:'objects',revision:this.state.revision,objects:this.state.objects});
    socket.send(JSON.stringify(ack));
  }
  async model(asset) {
    if (this.assetCache.has(asset.id)) {
      const model = this.assetCache.get(asset.id); this.assetCache.delete(asset.id); this.assetCache.set(asset.id, model); return model;
    }
    const model = await readAssetModel(this.env, asset);
    this.assetCache.set(asset.id, model);
    while (this.assetCache.size > 8) this.assetCache.delete(this.assetCache.keys().next().value);
    return model;
  }
  async applyEdit(value, session, world, environment) {
    const current = this.state.objects.find((object) => object.id === value.id);
    if (value.type !== "object.create") {
      if (!current) fail(404, "object_not_found");
      // Teachers may return placements to their owners' inventory, but cannot
      // impersonate the owner to move, paint or rename their work.
      if (current.ownerId !== session.id && !(value.type === "object.delete" && managesWorld(world, session))) fail(403, "object_owner_required");
    }
    if (value.type === "object.delete") {
      this.state = { ...this.state, revision: this.state.revision + 1, objects: this.state.objects.filter((object) => object.id !== current.id) };
      return current;
    }
    if (value.type === "object.describe") {
      if (!validExhibitText(value.title, value.description)) fail(400, "invalid_exhibit_text");
      const object = { ...current, title: value.title.trim(), description: value.description.trim() };
      this.state = { ...this.state, revision: this.state.revision + 1,
        objects: this.state.objects.map(entry => entry.id === current.id ? object : entry) };
      return object;
    }
    if (value.color !== undefined && !validSTLColor(value.color)) fail(400, "invalid_object_color");
    if (value.finish !== undefined && !validSTLFinish(value.finish)) fail(400, "invalid_object_finish");
    if (value.surface !== undefined && !validSTLSurface(value.surface)) fail(400, "invalid_object_surface");
    const appearance = {
      color: stlColor(value.color ?? current?.color),
      finish: stlFinish(value.finish ?? current?.finish),
      surface: stlSurface(value.surface ?? current?.surface),
    };
    if (value.type === "object.paint") {
      // Appearance only: preserve every authoritative placement/ownership field.
      if (value.color === undefined && value.finish === undefined && value.surface === undefined) fail(400, "invalid_object_color");
      const object = { ...current, ...appearance };
      this.state = { ...this.state, revision: this.state.revision + 1,
        objects: this.state.objects.map(entry => entry.id === current.id ? object : entry) };
      return object;
    }
    if (value.type === "object.create" && this.state.objects.length >= LIMITS.objects) fail(409, "world_object_limit");
    if (value.type === "object.create" && value.id !== undefined && (!validId(value.id) || current)) fail(409, "object_id_unavailable");
    const assetId = value.type === "object.create" ? value.assetId : current.assetId;
    if (world.id === CLASSROOM_ID && value.type === "object.create") {
      if (this.state.objects.some(object => object.assetId === assetId)) fail(409, "asset_already_placed");
      if (this.state.objects.filter(object => object.ownerId === session.id).length >= 10) fail(409, "own_object_limit");
    }
    if (value.assetId !== undefined && value.assetId !== assetId) fail(400, "asset_change_not_allowed");
    const asset = await getAsset(this.env.DB, world.id, assetId);
    if (asset.owner_id !== session.id) fail(403, "asset_owner_required");
    const transform = validateTransform(value), model = await this.model(asset);
    const candidate={ positions: model.positions, ...transform };
    const free = value.placementMode === "free";
    const placement = free ? freePlacement(candidate) : validatePlacement(candidate, { ...environment, obstacles: [] });
    if (!placement.valid) fail(409, "invalid_placement", placement.error);
    if (!free && this.state.objects.some((object) => object.id !== current?.id && overlaps(placement.bounds, object.bounds))) fail(409, "object_overlap");
    const object = { id: current?.id ?? value.id ?? crypto.randomUUID(), ownerId: session.id, assetId,
      name: asset.name, ...appearance, position: [...placement.position], rotation: transform.rotation, scale: transform.scale,
      bounds: placement.bounds, triangles: asset.triangles,
      title: value.title ?? current?.title ?? "", description: value.description ?? current?.description ?? "",
      authorName: publicAvatar(session).name };
    if (!validExhibitText(object.title, object.description)) fail(400, "invalid_exhibit_text");
    object.title = object.title.trim(); object.description = object.description.trim();
    this.state = { ...this.state, revision: this.state.revision + 1,
      objects: [...this.state.objects.filter((entry) => entry.id !== object.id), object] };
    return object;
  }
  async save(caller) {
    const now = Math.floor(this.now() / 1000), id = crypto.randomUUID();
    if (await this.pruneExpired()) this.broadcastPresence();
    const members = await all(this.env.DB, "SELECT user_id,pose_json FROM school_members WHERE world_id=?", this.state.worldId);
    // Offline members' accepted current positions belong in the checkpoint too,
    // not only the last teacher checkpoint mirrored into D1 or open sockets.
    const poses = await this.memberPoses(members);
    const saved = { schema: 1, worldId: this.state.worldId, revision: this.state.revision, objects: this.state.objects, poses };
    const statements = [this.env.DB.prepare("INSERT INTO school_snapshots(id,world_id,teacher_id,revision,state_json,created_at) VALUES(?,?,?,?,?,?)")
      .bind(id, this.state.worldId, caller.session.id, this.state.revision, JSON.stringify(saved), now)];
    for (const [userId, pose] of Object.entries(poses)) statements.push(this.env.DB.prepare("UPDATE school_members SET pose_json=? WHERE world_id=? AND user_id=?").bind(JSON.stringify(pose), this.state.worldId, userId));
    statements.push(this.env.DB.prepare("DELETE FROM school_snapshots WHERE world_id=? AND id NOT IN (SELECT id FROM school_snapshots WHERE world_id=? ORDER BY created_at DESC,id DESC LIMIT 20)").bind(this.state.worldId, this.state.worldId));
    await this.env.DB.batch(statements);
    return { id, revision: this.state.revision, createdAt: now };
  }
  async restore(caller, value) {
    await this.recoverRestore();
    if (!validId(value.snapshotId) || !Number.isSafeInteger(value.revision) || value.revision !== this.state.revision) fail(409, "stale_revision");
    const row = await first(this.env.DB, "SELECT * FROM school_snapshots WHERE id=? AND world_id=?", value.snapshotId, this.state.worldId);
    if (!row) fail(404, "snapshot_not_found");
    const saved = JSON.parse(row.state_json);
    if (saved.schema !== 1 || saved.worldId !== this.state.worldId || !Array.isArray(saved.objects) || saved.objects.length > LIMITS.objects) fail(503, "snapshot_invalid");
    // Snapshot content only originates in this room's server, but confirm private
    // assets still exist and belong to the recorded owners before changing state.
    for (const object of saved.objects) {
      const asset = await getAsset(this.env.DB, this.state.worldId, object.assetId);
      if (asset.owner_id !== object.ownerId) fail(503, "snapshot_asset_invalid");
    }
    const commitId = crypto.randomUUID();
    const members = await all(this.env.DB, "SELECT user_id,pose_json FROM school_members WHERE world_id=?", this.state.worldId);
    const restoredPoses = await this.memberPoses(members);
    for (const member of members) {
      if (Object.hasOwn(saved.poses, member.user_id)) {
        const pose = storedPose(saved.poses[member.user_id]);
        if (!pose) fail(503, "snapshot_invalid");
        restoredPoses[member.user_id] = pose;
      }
    }
    // Carry over current positions for members who joined after this snapshot.
    // The bounded fallback is committed atomically with the new epoch, so neither
    // an offline member nor a crash between commit/notification resurrects an old
    // live record. There are no per-member storage writes during restoration.
    const next = { ...this.state, revision: this.state.revision + 1, objects: saved.objects, recent: [],
      restoreCommit: commitId, livePoseFallbacks: restoredPoses };
    const intent = { worldId: this.state.worldId, revision: next.revision, commitId,
      before: Object.fromEntries(members.map((member) => [member.user_id, member.pose_json])),
      after: Object.fromEntries(Object.entries(saved.poses).map(([userId, pose]) => [userId, JSON.stringify(pose)])),
      poses: restoredPoses };
    // D1 and DO storage cannot share a transaction. Durable world-state is the
    // authoritative commit point; journal first, D1 mirror second, DO commit last.
    // A failed/interrupted attempt is rolled back or completed from the durable
    // DO commit marker before subsequent fetch/message/save uses its pose mirror.
    try { await this.ctx.storage.put("restore-recovery", intent); }
    catch (error) {
      // A rejected journal write may also have an uncertain outcome. Resolve its
      // actual durable presence before another edit can advance the room revision.
      try {
        this.restoreRecovery = await this.ctx.storage.get("restore-recovery") ?? null;
        await this.recoverRestore();
      } catch {
        this.restoreRecovery = intent;
        await this.armRestoreRecovery();
        fail(503, "restore_recovery_pending");
      }
      throw error;
    }
    this.restoreRecovery = intent;
    try {
      await this.writePoseMirror(intent.worldId, intent.after);
      await this.ctx.storage.put("world-state", next);
      this.state = next;
    } catch (error) {
      await this.recoverRestore();
      // A storage error can have an uncertain outcome. Recovery reads the actual
      // durable revision, never assumes that a rejected write did/did not commit.
      if (this.state.restoreCommit !== commitId) throw error;
      return { revision: this.state.revision, snapshotId: row.id };
    }
    await this.notifyRestoredState(restoredPoses);
    try {
      await this.ctx.storage.put("restore-recovery", null);
      this.restoreRecovery = null;
    } catch {
      await this.armRestoreRecovery();
      fail(503, "restore_recovery_pending");
    }
    return { revision: this.state.revision, snapshotId: row.id };
  }
  async writePoseMirror(worldId, poses) {
    const statements = [this.env.DB.prepare("UPDATE school_members SET pose_json=NULL WHERE world_id=?").bind(worldId)];
    for (const [userId, pose] of Object.entries(poses)) if (pose !== null) statements.push(this.env.DB.prepare("UPDATE school_members SET pose_json=? WHERE world_id=? AND user_id=?").bind(pose, worldId, userId));
    await this.env.DB.batch(statements);
  }
  async armRestoreRecovery() {
    // Recovery must run even when all browsers have left the room. If scheduling
    // fails, the durable journal still blocks/retries the next operation; alarms
    // also throw on recovery failure so the runtime applies its retry policy.
    try { if (this.ctx.storage.setAlarm) await this.ctx.storage.setAlarm(this.now() + 1000); } catch { /* next operation retries the durable journal */ }
  }
  async recoverRestore() {
    const intent = this.restoreRecovery;
    if (!intent) return;
    try {
      const authoritative = await this.ctx.storage.get("world-state");
      if (!authoritative || authoritative.worldId !== intent.worldId) fail(503, "restore_recovery_pending");
      this.state = authoritative;
      // A unique commit marker avoids treating an unrelated edit with the same
      // revision as a restore if an earlier journal write had an uncertain result.
      const committed = typeof intent.commitId === "string" && authoritative.restoreCommit === intent.commitId;
      await this.writePoseMirror(intent.worldId, committed ? intent.after : intent.before);
      if (committed) await this.notifyRestoredState(intent.poses);
      await this.ctx.storage.put("restore-recovery", null);
      this.restoreRecovery = null;
    } catch {
      await this.armRestoreRecovery();
      fail(503, "restore_recovery_pending");
    }
  }
  async notifyRestoredState(poses) {
    // Restore every active account before producing the first recipient's roster.
    for (const member of this.sessions.values()) {
      if (poses[member.userId]) member.pose = poses[member.userId];
      member.poseRestoreCommit = this.poseRestoreCommit();
      member.poseVersion = 0;
      member.minPoseVersion = 0;
      member.lastPoseSource = null;
    }
    for (const [socket, attachment] of this.sessions) {
      try {
        const now = Math.floor(this.now() / 1000);
        if (attachment.expiresAt <= now || this.now() - attachment.lastSeenAt > 60000) fail(401, "room_login_required");
        const authorized = await authorizeRoomSession(this.env.DB, this.state.worldId, attachment.sessionHash, now);
        socket.serializeAttachment(attachment);
        socket.send(JSON.stringify({ type: "state", ...await this.snapshot(authorized.world, authorized.session, attachment.sessionHash) }));
      } catch (error) {
        this.remove(socket, error instanceof SchoolError && error.status === 401 ? 1008 : 1011, "restored state unavailable");
      }
    }
    // A failed recipient must not stop healthy recipients or remain visible as a
    // ghost in their earlier per-recipient snapshot. Reconnecting gets the commit.
    this.broadcastPresence();
  }
}
