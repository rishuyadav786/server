import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

// Simple JSON-file store — enough for a single-user/dev deployment without
// standing up a real database. Swap this module for a real DB-backed one
// later; every exported function here is the only thing the routes touch.

let queue = Promise.resolve();
function withLock(fn) {
  const result = queue.then(fn, fn);
  queue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function ensureDb() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DB_FILE);
  } catch {
    await fs.writeFile(DB_FILE, JSON.stringify({ conversations: [], messages: {} }, null, 2));
  }
}

async function readDb() {
  await ensureDb();
  const raw = await fs.readFile(DB_FILE, 'utf-8');
  try {
    const parsed = JSON.parse(raw);
    return { conversations: parsed.conversations ?? [], messages: parsed.messages ?? {} };
  } catch {
    return { conversations: [], messages: {} };
  }
}

async function writeDb(db) {
  await fs.writeFile(DB_FILE, JSON.stringify(db, null, 2));
}

export function listConversations() {
  return withLock(async () => {
    const db = await readDb();
    return [...db.conversations].sort((a, b) => b.updatedAt - a.updatedAt);
  });
}

export function getConversationWithMessages(id) {
  return withLock(async () => {
    const db = await readDb();
    const conversation = db.conversations.find((c) => c.id === id) ?? null;
    return { conversation, messages: conversation ? (db.messages[id] ?? []) : [] };
  });
}

/** Creates the conversation if it doesn't exist yet; otherwise only touches the title when one is given. */
export function upsertConversation({ id, title }) {
  return withLock(async () => {
    const db = await readDb();
    const now = Date.now();
    let conversation = db.conversations.find((c) => c.id === id);
    if (!conversation) {
      conversation = { id, title: title || 'New chat', createdAt: now, updatedAt: now, pinned: false, folderId: null };
      db.conversations.unshift(conversation);
      db.messages[id] = db.messages[id] ?? [];
      await writeDb(db);
    } else if (title && title !== conversation.title) {
      conversation.title = title;
      conversation.updatedAt = now;
      await writeDb(db);
    }
    return conversation;
  });
}

export function updateConversation(id, patch) {
  return withLock(async () => {
    const db = await readDb();
    const idx = db.conversations.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    db.conversations[idx] = { ...db.conversations[idx], ...patch, updatedAt: Date.now() };
    await writeDb(db);
    return db.conversations[idx];
  });
}

export function deleteConversation(id) {
  return withLock(async () => {
    const db = await readDb();
    db.conversations = db.conversations.filter((c) => c.id !== id);
    delete db.messages[id];
    await writeDb(db);
  });
}

export function getMessages(conversationId) {
  return withLock(async () => {
    const db = await readDb();
    return db.messages[conversationId] ?? [];
  });
}

export function appendMessage(conversationId, message) {
  return withLock(async () => {
    const db = await readDb();
    if (!db.messages[conversationId]) db.messages[conversationId] = [];
    db.messages[conversationId].push(message);
    const idx = db.conversations.findIndex((c) => c.id === conversationId);
    if (idx !== -1) db.conversations[idx].updatedAt = Date.now();
    await writeDb(db);
    return message;
  });
}
