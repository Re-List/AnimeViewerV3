// frontend/src/services/partyService.js
// Watch 2Gether rooms without a server of our own.
//
// Re:List runs its backend on the viewer's own machine, so two people on two
// computers cannot reach each other's localhost. Rooms therefore use a public
// relay (ntfy.sh): every member subscribes to one topic named after the room
// code and publishes small JSON messages to it. Nothing is stored anywhere else,
// and the relay keeps the last messages for a few hours, so a room only lasts as
// long as its members keep it open.
import { useSyncExternalStore } from "react";

const RELAY = "https://ntfy.sh";
const MEMBER_TTL_MS = 45000;
const PING_MS = 12000;
const PRUNE_MS = 5000;
const MAX_MESSAGES = 250;
const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

const EMPTY = {
  code: null,
  selfId: null,
  me: null,
  status: "idle", // idle | connecting | live | reconnecting | error
  error: null,
  members: [],
  messages: [],
  room: null,
};

let snapshot = { ...EMPTY, messages: [], members: [] };
const listeners = new Set();
let connection = null;

function commit(patch) {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach((listener) => {
    try {
      listener();
    } catch (error) {
      console.warn("[party] listener failed:", error?.message || error);
    }
  });
}

export function subscribeParty(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPartySnapshot() {
  return snapshot;
}

export function useParty() {
  return useSyncExternalStore(subscribeParty, getPartySnapshot);
}

// --- codes & links ---------------------------------------------------------

export function makeRoomCode() {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  let code = "";
  bytes.forEach((byte) => {
    code += CODE_ALPHABET[byte % CODE_ALPHABET.length];
  });
  return `relist-${code}`;
}

export function normalizeRoomCode(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;

  const fromLink = /\/party\/([a-z0-9-]+)/i.exec(raw);
  const candidate = (fromLink ? fromLink[1] : raw).toLowerCase().trim();
  const body = candidate.startsWith("relist-") ? candidate.slice(7) : candidate;
  const cleaned = body.replace(/[^a-z0-9-]/g, "");
  if (cleaned.length < 4) return null;
  return `relist-${cleaned}`;
}

export function roomLink(code) {
  if (!code || typeof window === "undefined") return "";
  const { origin, pathname } = window.location;
  return `${origin}${pathname}#/party/${code}`;
}

function topicFor(code) {
  return `party-${code}`;
}

const RECENT_KEY = "relist_party_recent";
const IDENTITY_KEY = "relist_party_identity";

// Rooms no longer need an account: each install keeps a local identity, and the
// name the viewer picks on first join is what other members see in the room and
// the chat. `named` stays false until they choose one, so the room asks first.
export function getLocalIdentity() {
  try {
    const raw = localStorage.getItem(IDENTITY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.id) {
        return {
          id: parsed.id,
          name: parsed.name || "",
          avatar: parsed.avatar || null,
          named: Boolean(parsed.named),
        };
      }
    }
  } catch {
    // storage unavailable — use a session-only identity below
  }

  const id = crypto.randomUUID();
  const identity = { id, name: "", avatar: null, named: false };
  try {
    localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
  } catch {
    // storage unavailable
  }
  return identity;
}

// Saves the display name the room asked for, so it is only asked once.
export function setLocalIdentityName(rawName) {
  const name = String(rawName || "").replace(/\s+/g, " ").trim().slice(0, 24);
  const current = getLocalIdentity();
  if (!name) return current;

  const identity = { id: current.id, name, avatar: current.avatar, named: true };
  try {
    localStorage.setItem(IDENTITY_KEY, JSON.stringify(identity));
  } catch {
    // storage unavailable — the name still lasts for this session
  }
  return identity;
}

export function readRecentRooms(userId) {
  try {
    const raw = localStorage.getItem(`${RECENT_KEY}_${userId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((code) => typeof code === "string") : [];
  } catch {
    return [];
  }
}

function rememberRoom(code, userId) {
  try {
    const rooms = [code, ...readRecentRooms(userId).filter((item) => item !== code)].slice(0, 6);
    localStorage.setItem(`${RECENT_KEY}_${userId}`, JSON.stringify(rooms));
  } catch {
    // storage unavailable
  }
}

function forgetRoom(code, userId) {
  try {
    const rooms = readRecentRooms(userId).filter((item) => item !== code);
    localStorage.setItem(`${RECENT_KEY}_${userId}`, JSON.stringify(rooms));
  } catch {
    // storage unavailable
  }
}

// --- transport -------------------------------------------------------------

async function publish(payload) {
  const conn = connection;
  if (!conn) return;
  try {
    await fetch(`${RELAY}/${conn.topic}`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ ...payload, from: conn.selfId }),
    });
  } catch (error) {
    console.warn("[party] could not send a message:", error?.message || error);
  }
}

function refreshMembers() {
  const conn = connection;
  if (!conn) return;
  const now = Date.now();
  const list = [
    {
      id: conn.selfId,
      name: conn.selfIdentity.name,
      avatar: conn.selfIdentity.avatar,
      self: true,
      lastSeen: now,
    },
  ];

  Array.from(conn.members.values())
    .filter((member) => now - member.lastSeen < MEMBER_TTL_MS)
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .forEach((member) => {
      list.push({
        id: member.id,
        name: member.name,
        avatar: member.avatar,
        self: false,
        lastSeen: member.lastSeen,
      });
    });

  commit({ members: list });
}

function pushMessage(message) {
  const conn = connection;
  if (!conn) return;
  const next = [...snapshot.messages, message].slice(-MAX_MESSAGES);
  commit({ messages: next });
}

function adoptRoom(room, patch = {}) {
  const current = snapshot.room;
  const merged = {
    episode: 1,
    sourceIndex: 0,
    lang: "sub",
    ...(current || {}),
    ...(room || {}),
  };
  commit({ room: merged, ...patch });
}

function pruneMembers() {
  const conn = connection;
  if (!conn) return;
  let changed = false;
  const now = Date.now();
  conn.members.forEach((member, id) => {
    if (now - member.lastSeen >= MEMBER_TTL_MS) {
      conn.members.delete(id);
      changed = true;
    }
  });
  if (changed) refreshMembers();
}

function handleEnvelope(raw) {
  const conn = connection;
  if (!conn || !raw) return;

  const envelope = (() => {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  })();
  if (!envelope?.message) return;
  if (envelope.id) {
    // The relay replays recent messages on (re)connect: read each one once.
    if (conn.seen.has(envelope.id)) return;
    conn.seen.add(envelope.id);
  }

  const payload = (() => {
    try {
      return JSON.parse(envelope.message);
    } catch {
      return null;
    }
  })();
  if (!payload?.k || !payload.from || payload.from === conn.selfId) return;

  const now = Date.now();
  // The relay replays up to 20 minutes of traffic to every new subscriber, so
  // use the relay's own timestamp (not the sender's clock) to tell who is in
  // the room now from who was here earlier and has already left.
  const relayTime = Number(envelope.time) > 0 ? Number(envelope.time) * 1000 : 0;
  const sentAt = relayTime || Number(payload.at) || now;
  const stale = now - sentAt > MEMBER_TTL_MS;

  // Deleting a room publishes a reset marker. Everything relayed from before
  // it belongs to the room that was deleted, so drop it and start empty.
  if (payload.k === "reset") {
    conn.resetAt = Math.max(conn.resetAt || 0, sentAt);
    conn.members.clear();
    commit({ messages: [] });
    refreshMembers();
    adoptRoom(CLEARED_ROOM);
    return;
  }

  if (sentAt < (conn.resetAt || 0)) return;

  if (payload.k === "join") {
    if (stale) return;
    conn.members.set(payload.from, {
      id: payload.from,
      name: payload.name || "Someone",
      avatar: payload.avatar || null,
      lastSeen: now,
      joinedAt: now,
    });
    refreshMembers();
    // Let the newcomer catch up: presence plus what everyone is watching.
    publishPing(true);
    return;
  }

  if (payload.k === "leave") {
    if (stale) return;
    conn.members.delete(payload.from);
    refreshMembers();
    return;
  }

  if (payload.k === "chat") {
    if (!payload.text) return;
    pushMessage({
      id: `${payload.from}-${payload.at || now}-${Math.random().toString(36).slice(2, 7)}`,
      from: payload.from,
      name: payload.name || "Someone",
      avatar: payload.avatar || null,
      text: String(payload.text).slice(0, 500),
      at: Number(payload.at) || now,
      mine: false,
    });
    const sender = conn.members.get(payload.from);
    if (sender) conn.members.set(payload.from, { ...sender, lastSeen: now });
    return;
  }

  if (payload.k === "state") {
    if (!payload.room) return;
    adoptRoom(payload.room);
    return;
  }

  if (payload.k === "notice") {
    if (!payload.text) return;
    pushMessage({
      id: `${payload.from}-${payload.at || now}-${Math.random().toString(36).slice(2, 7)}`,
      from: payload.from,
      name: payload.name || "Someone",
      avatar: payload.avatar || null,
      kind: "notice",
      text: String(payload.text).slice(0, 300),
      at: Number(payload.at) || now,
      mine: false,
    });
    return;
  }

  if (payload.k === "ping") {
    if (stale) return;
    const member = conn.members.get(payload.from);
    conn.members.set(payload.from, {
      id: payload.from,
      name: payload.name || member?.name || "Someone",
      avatar: payload.avatar ?? member?.avatar ?? null,
      lastSeen: now,
      joinedAt: member?.joinedAt || now,
    });
    if (payload.room) adoptRoom(payload.room);
    refreshMembers();
  }
}

function publishJoin() {
  const conn = connection;
  if (!conn) return;
  publish({ k: "join", name: conn.selfIdentity.name, avatar: conn.selfIdentity.avatar, at: Date.now() });
}

function publishPing(withRoom = false) {
  const conn = connection;
  if (!conn) return;
  publish({
    k: "ping",
    name: conn.selfIdentity.name,
    avatar: conn.selfIdentity.avatar,
    at: Date.now(),
    room: withRoom && snapshot.room ? snapshot.room : undefined,
  });
}

// --- public API ------------------------------------------------------------

export function joinParty(code, identity) {
  const normalized = normalizeRoomCode(code);
  if (!normalized) throw new Error("That room code is not valid");

  leaveParty({ silent: true, forget: false });

  // Keep the install's identity as the member id: reloading the page then
  // replaces your own entry instead of leaving a ghost of your last visit.
  const selfId = identity?.id || crypto.randomUUID();
  const me = {
    id: selfId,
    name: identity?.name || "Viewer",
    avatar: identity?.avatar || null,
  };

  const topic = topicFor(normalized);
  const source = new EventSource(`${RELAY}/${topic}/sse?since=20m`);
  const conn = {
    code: normalized,
    topic,
    selfId,
    source,
    seen: new Set(),
    members: new Map(),
    resetAt: 0,
    selfIdentity: { name: me.name, avatar: me.avatar },
    heartbeat: null,
    prune: null,
    boot: null,
  };
  connection = conn;

  commit({
    ...EMPTY,
    code: normalized,
    selfId,
    me,
    status: "connecting",
    members: [{ id: selfId, name: me.name, avatar: me.avatar, self: true, lastSeen: Date.now() }],
  });
  rememberRoom(normalized, me.id);

  source.onopen = () => {
    if (connection !== conn) return;
    commit({ status: "live" });
    publishJoin();
  };
  source.onerror = () => {
    if (connection !== conn) return;
    // EventSource reconnects on its own; show that instead of dropping the room.
    commit({ status: "reconnecting" });
  };
  source.onmessage = (event) => handleEnvelope(event.data);

  conn.heartbeat = setInterval(() => publishPing(), PING_MS);
  conn.prune = setInterval(pruneMembers, PRUNE_MS);
  conn.boot = setTimeout(publishJoin, 600);

  return normalized;
}

export function leaveParty({ silent = false, forget = true } = {}) {
  const conn = connection;
  if (!conn) {
    if (!silent) commit({ ...EMPTY, messages: [], members: [] });
    return;
  }

  connection = null;
  if (!silent) publish({ k: "leave", at: Date.now() });
  clearInterval(conn.heartbeat);
  clearInterval(conn.prune);
  clearTimeout(conn.boot);
  try {
    conn.source.close();
  } catch {
    // already closed
  }

  const userId = snapshot.me?.id;
  if (forget && userId) forgetRoom(conn.code, userId);

  commit({ ...EMPTY, messages: [], members: [] });
}

// An empty room is what a deleted room looks like: anyone who opens the code
// afterwards starts fresh instead of inheriting the anime and episode.
const CLEARED_ROOM = {
  animeId: null,
  animeTitle: null,
  animeImage: null,
  anilistId: null,
  totalEpisodes: 0,
  episode: 1,
  sourceIndex: 0,
  lang: "sub",
};

// Deletes a room: leaves it if we are inside, drops it from this install's
// recent list, and clears the shared state on the relay so the room reopens
// empty for anyone else who still has the link.
export async function deleteRoom(code) {
  const normalized = normalizeRoomCode(code);
  if (!normalized) return;

  const userId = snapshot.me?.id || getLocalIdentity().id;

  if (connection?.code === normalized) leaveParty({ forget: false });
  forgetRoom(normalized, userId);

  try {
    await fetch(`${RELAY}/${topicFor(normalized)}`, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({
        k: "reset",
        from: crypto.randomUUID(),
        at: Date.now(),
        room: CLEARED_ROOM,
      }),
    });
  } catch (error) {
    console.warn("[party] could not clear the room on the relay:", error?.message || error);
  }
}

export function updateRoom(patch) {
  if (!connection) return;
  const merged = { ...(snapshot.room || {}), ...patch };
  commit({ room: merged });
  publish({ k: "state", at: Date.now(), room: merged });
}

// Room announcements are ordinary chat entries that name the member who did
// something, so nobody has to be treated as a host.
function publishNotice(text) {
  const conn = connection;
  if (!conn) return;
  const body = String(text || "").trim().slice(0, 300);
  if (!body) return;

  const name = snapshot.me?.name || conn.selfIdentity.name || "Someone";
  const avatar = snapshot.me?.avatar ?? conn.selfIdentity.avatar ?? null;
  pushMessage({
    id: `${conn.selfId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    from: conn.selfId,
    name,
    avatar,
    kind: "notice",
    text: body,
    at: Date.now(),
    mine: true,
  });
  publish({ k: "notice", at: Date.now(), name, avatar, text: body });
}

export function announce(text) {
  publishNotice(text);
}

export function announceStart(episode) {
  const name = snapshot.me?.name || "Someone";
  publishNotice(`${name} started playing EP ${episode}`);
}

export function sendChat(text) {
  const conn = connection;
  const trimmed = String(text || "").trim().slice(0, 500);
  if (!conn || !trimmed) return;

  pushMessage({
    id: `${conn.selfId}-${Date.now()}`,
    from: conn.selfId,
    name: snapshot.me?.name || "You",
    avatar: snapshot.me?.avatar || null,
    text: trimmed,
    at: Date.now(),
    mine: true,
  });
  publish({ k: "chat", at: Date.now(), name: snapshot.me?.name, avatar: snapshot.me?.avatar, text: trimmed });
}
