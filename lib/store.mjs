import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, existsSync, writeFileSync, readFileSync, renameSync } from 'node:fs';
import path from 'node:path';

const hash = (s) => createHash('sha256').update(s).digest('hex');
export const newKey = () => 'cpk_' + randomBytes(18).toString('base64url');
const newId = (prefix) => prefix + '_' + randomBytes(6).toString('hex');

export const VIDEO_EXTS = new Set([
  '.mp4', '.mov', '.avi', '.mkv', '.webm', '.flv', '.wmv', '.m4v', '.mpeg', '.mpg',
  '.3gp', '.3g2', '.rm', '.rmvb', '.vob', '.ogv', '.mts', '.m2ts', '.asf', '.f4v', '.mxf',
]);

export const ALLOWED_CONTEXT_EXTS = new Set([
  // 文档与表格
  '.md', '.markdown', '.txt', '.pdf', '.docx', '.xlsx', '.pptx', '.csv', '.tsv', '.rtf', '.org',
  // 图片与设计图
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.bmp', '.fig', '.sketch',
  // 原型与前端
  '.html', '.htm', '.css', '.scss', '.less', '.vue', '.svelte', '.astro',
  // 源码与脚本
  '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.py', '.go', '.rs', '.java', '.kt', '.swift',
  '.c', '.cc', '.cpp', '.h', '.hpp', '.cs', '.rb', '.php', '.sql', '.sh', '.bash', '.zsh', '.ps1',
  '.graphql', '.prisma', '.proto',
  // 结构化配置
  '.json', '.yaml', '.yml', '.toml', '.xml', '.ini', '.conf',
]);

const ALLOWED_NO_EXT_NAMES = new Set(['readme', 'license', 'dockerfile', 'makefile', 'procfile', 'agents']);
const BLOCKED_FILE_NAMES = new Set([
  '.ds_store', 'thumbs.db', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb', 'cargo.lock', 'composer.lock',
]);

const TEXT_EXTS = new Set([
  '.md', '.markdown', '.txt', '.json', '.yaml', '.yml', '.toml', '.ini', '.conf',
  '.html', '.htm', '.css', '.scss', '.less', '.svg', '.xml', '.csv', '.tsv', '.rtf', '.org',
  '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.vue', '.svelte', '.astro',
  '.py', '.go', '.rs', '.java', '.kt', '.swift', '.c', '.cc', '.cpp', '.h', '.hpp', '.cs', '.rb', '.php',
  '.sql', '.sh', '.bash', '.zsh', '.ps1', '.graphql', '.prisma', '.proto',
]);

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.pdf': 'application/pdf',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.ts': 'text/typescript; charset=utf-8',
  '.tsx': 'text/tsx; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

export function isVideoFile(filePath, mimeType = '') {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  if (VIDEO_EXTS.has(ext)) return true;
  if (String(mimeType || '').toLowerCase().startsWith('video/')) return true;
  return false;
}

export function isAllowedContextFile(filePath, mimeType = '') {
  if (isVideoFile(filePath, mimeType)) return false;
  if (String(mimeType || '').toLowerCase().startsWith('audio/')) return false;
  const base = path.posix.basename(String(filePath || '').replace(/\\/g, '/'));
  const lower = base.toLowerCase();
  if (!lower || BLOCKED_FILE_NAMES.has(lower)) return false;
  if (lower === '.env' || lower.startsWith('.env.') || lower.endsWith('.env')) return false;
  if (/^id_(rsa|ed25519|ecdsa|dsa)(\.|$)/i.test(lower)) return false;
  const ext = path.extname(lower);
  if (!ext) return ALLOWED_NO_EXT_NAMES.has(lower);
  return ALLOWED_CONTEXT_EXTS.has(ext);
}

function detectImageMagicMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return '';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP')
    return 'image/webp';
  if (buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'image/gif';
  return '';
}

export function guessMimeType(filePath, provided = '', buf = null) {
  const magic = buf ? detectImageMagicMime(buf) : '';
  if (magic) return magic;
  const ext = path.extname(String(filePath || '')).toLowerCase();
  if (MIME_BY_EXT[ext]) return MIME_BY_EXT[ext];
  if (TEXT_EXTS.has(ext) || (!ext && ALLOWED_NO_EXT_NAMES.has(path.posix.basename(String(filePath || '')).toLowerCase())))
    return 'text/plain; charset=utf-8';
  if (provided && typeof provided === 'string' && provided !== 'application/octet-stream') return provided.trim().slice(0, 100);
  return 'application/octet-stream';
}

export function isTextFile(filePath, mimeType = '') {
  const base = path.posix.basename(String(filePath || '').replace(/\\/g, '/')).toLowerCase();
  const ext = path.extname(base);
  if (TEXT_EXTS.has(ext) || (!ext && ALLOWED_NO_EXT_NAMES.has(base))) return true;
  const m = String(mimeType || '').toLowerCase();
  return m.startsWith('text/') || m.includes('json') || m.includes('xml') || m.includes('svg');
}

function redactTextSecrets(text) {
  let s = String(text || '');
  s = s.replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]');
  s = s.replace(/\b(cpk_[A-Za-z0-9_-]{12,}|sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[A-Za-z0-9-]{16,})\b/g, '[REDACTED]');
  s = s.replace(/(Authorization\s*:\s*Bearer\s+)[^\s"'`]+/gi, '$1[REDACTED]');
  return s;
}

export function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function check(ok, status = 400, message = '参数不正确') {
  if (!ok) throw Object.assign(new Error(message), { status });
}

function textField(v, max) {
  check(typeof v === 'string' && v.trim().length > 0 && v.length <= max);
  return v.trim();
}

function cleanList(list, maxItems, maxLen) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    if (typeof item !== 'string') continue;
    const s = item.trim().slice(0, maxLen);
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= maxItems) break;
  }
  return out;
}

function keywords(q) {
  const parts = String(q || '')
    .toLowerCase()
    .split(/[\s,，。、;；？?！!、/]+/)
    .filter(Boolean)
    .slice(0, 16);
  const pairs = parts.flatMap(
    (p) =>
      p
        .match(/[\u3400-\u9fff]{2,}/g)
        ?.flatMap((w) => Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2))) || [],
  );
  return { parts, words: [...new Set([...parts, ...pairs.slice(0, 80)])] };
}

function makeSnippet(body, parts, words, max = 280) {
  const clean = body.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const lower = clean.toLowerCase();
  let hitPos = -1;
  for (const term of [...parts, ...words]) {
    const idx = lower.indexOf(term);
    if (idx !== -1) {
      hitPos = idx;
      break;
    }
  }
  if (hitPos <= 60) return clean.slice(0, max) + '…';
  const start = Math.max(0, hitPos - 80);
  const end = Math.min(clean.length, start + max);
  return (start > 0 ? '…' : '') + clean.slice(start, end) + (end < clean.length ? '…' : '');
}

function deriveTitle(turns, provided) {
  if (typeof provided === 'string' && provided.trim()) return provided.trim().slice(0, 140);
  for (const t of turns) {
    const firstLine = t.body
      .replace(/^用户 · /, '')
      .split(/\r?\n/)[0]
      .trim();
    if (firstLine.length >= 6) return firstLine.slice(0, 120);
  }
  return turns[0]?.body.replace(/\s+/g, ' ').trim().slice(0, 120) || '未命名会话';
}

function deriveTopics(turns, provided) {
  const cleaned = cleanList(provided, 5, 100);
  if (cleaned.length) return cleaned;
  const qs = [];
  for (const t of turns) {
    const m = t.body.match(/^用户 · ([^\n]+)/);
    const line = (m ? m[1] : t.body.split('\n')[0]).trim().slice(0, 90);
    if (line.length >= 4) qs.push(line);
  }
  if (qs.length <= 3) return qs;
  return [qs[0], qs[Math.floor(qs.length / 2)], qs[qs.length - 1]];
}

function parseJsonList(raw) {
  try {
    const arr = JSON.parse(raw || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function createStore(file, opts = {}) {
  const db = new DatabaseSync(file);
  const filesDir = opts.filesDir || path.join(path.dirname(path.resolve(file)), 'files');
  const maxFileMb = Math.min(20, Math.max(1, Number(opts.maxFileMb || process.env.MAX_FILE_MB || 20) || 20));
  const maxFileBytes = maxFileMb * 1024 * 1024;
  mkdirSync(filesDir, { recursive: true });
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=4000; PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  api_key TEXT NOT NULL UNIQUE,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS memberships (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('member','leader')),
  PRIMARY KEY (user_id, group_id)
);
CREATE TABLE IF NOT EXISTS space_visibility (
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  space TEXT NOT NULL,
  visibility TEXT NOT NULL CHECK(visibility IN ('group','private')),
  summary TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (owner_id, space)
);
CREATE TABLE IF NOT EXISTS sessions (
  src TEXT PRIMARY KEY,
  session_id TEXT NOT NULL UNIQUE,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device TEXT NOT NULL,
  user TEXT NOT NULL,
  space TEXT NOT NULL,
  provider TEXT NOT NULL,
  title TEXT NOT NULL,
  topics_json TEXT NOT NULL,
  actions_json TEXT NOT NULL,
  turns_count INTEGER NOT NULL,
  digest TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS turns (
  id TEXT PRIMARY KEY,
  src TEXT NOT NULL,
  session_id TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  device TEXT NOT NULL,
  user TEXT NOT NULL,
  space TEXT NOT NULL,
  provider TEXT NOT NULL,
  ts INTEGER NOT NULL,
  body TEXT NOT NULL,
  actions_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS activity (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  actor_id TEXT NOT NULL,
  target_owner_id TEXT NOT NULL DEFAULT '',
  from_device TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  result_count INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_owner ON sessions(owner_id, space, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_turns_session ON turns(session_id, seq);
CREATE INDEX IF NOT EXISTS idx_turns_owner ON turns(owner_id, space, ts DESC);
CREATE TABLE IF NOT EXISTS project_files (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  space TEXT NOT NULL,
  device TEXT NOT NULL,
  user TEXT NOT NULL,
  rel_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  sha256 TEXT NOT NULL,
  is_text INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  UNIQUE(owner_id, space, rel_path)
);
CREATE INDEX IF NOT EXISTS idx_files_owner_space ON project_files(owner_id, space, updated_at DESC);`);

  try {
    db.exec("ALTER TABLE space_visibility ADD COLUMN summary TEXT NOT NULL DEFAULT ''");
  } catch {}
  try {
    db.exec('ALTER TABLE space_visibility ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0');
  } catch {}
  try {
    db.exec("ALTER TABLE space_visibility ADD COLUMN tier TEXT NOT NULL DEFAULT ''");
  } catch {}
  try {
    db.exec("ALTER TABLE space_visibility ADD COLUMN category TEXT NOT NULL DEFAULT ''");
  } catch {}
  try {
    db.exec('ALTER TABLE users ADD COLUMN last_connected_at INTEGER NOT NULL DEFAULT 0');
  } catch {}
  try {
    db.exec("ALTER TABLE users ADD COLUMN last_client TEXT NOT NULL DEFAULT ''");
  } catch {}

  const markUserConnected = db.prepare(
    `UPDATE users
     SET last_connected_at=?,
         last_client=CASE WHEN ?!='' THEN ? ELSE last_client END
     WHERE id=?`,
  );

  function touchConnection(userId, clientLabel = '') {
    if (!userId) return;
    const label = String(clientLabel || '').trim().slice(0, 80);
    try {
      markUserConnected.run(Date.now(), label, label, String(userId));
    } catch {}
  }

  const upsertSpaceSummary = db.prepare(
    `INSERT INTO space_visibility(owner_id,space,visibility,summary,tier,category,updated_by,updated_at)
     VALUES(?,?,'group',?,?,?,?,?)
     ON CONFLICT(owner_id,space) DO UPDATE SET
       summary=CASE WHEN excluded.summary!='' THEN excluded.summary ELSE space_visibility.summary END,
       tier=CASE WHEN excluded.tier!='' THEN excluded.tier ELSE space_visibility.tier END,
       category=CASE WHEN excluded.category!='' THEN excluded.category ELSE space_visibility.category END,
       updated_at=excluded.updated_at`,
  );

  const upsertSession = db.prepare(
    'INSERT OR REPLACE INTO sessions(src,session_id,owner_id,device,user,space,provider,title,topics_json,actions_json,turns_count,digest,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
  );
  const getDigest = db.prepare('SELECT digest FROM sessions WHERE src=?');
  const deleteTurns = db.prepare('DELETE FROM turns WHERE src=?');
  const insertTurn = db.prepare(
    'INSERT INTO turns(id,src,session_id,owner_id,seq,device,user,space,provider,ts,body,actions_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
  );
  const insertActivity = db.prepare(
    'INSERT INTO activity(ts,actor_id,target_owner_id,from_device,action,detail,result_count) VALUES(?,?,?,?,?,?,?)',
  );
  const upsertFileRow = db.prepare(
    `INSERT INTO project_files(id,owner_id,space,device,user,rel_path,file_name,mime_type,size,sha256,is_text,updated_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(owner_id,space,rel_path) DO UPDATE SET
       device=excluded.device,
       user=excluded.user,
       file_name=excluded.file_name,
       mime_type=excluded.mime_type,
       size=excluded.size,
       sha256=excluded.sha256,
       is_text=excluded.is_text,
       updated_at=excluded.updated_at`,
  );

  function membershipsOf(userId) {
    return db
      .prepare(
        `SELECT m.group_id AS groupId, g.name AS groupName, m.role
         FROM memberships m JOIN groups g ON g.id = m.group_id
         WHERE m.user_id=? ORDER BY g.created_at ASC`,
      )
      .all(userId);
  }

  function hydrateUser(row) {
    if (!row) return null;
    const groups = membershipsOf(row.id);
    const ledGroupIds = groups.filter((g) => g.role === 'leader').map((g) => g.groupId);
    const groupIds = groups.map((g) => g.groupId);
    return {
      id: row.id,
      name: row.name,
      isAdmin: Boolean(row.is_admin),
      enabled: Boolean(row.enabled),
      apiKey: row.api_key,
      groups,
      groupIds,
      ledGroupIds,
      canConsole: Boolean(row.is_admin) || ledGroupIds.length > 0,
    };
  }

  function ensureAdmin(name = '管理员', fixedKey = '') {
    const existing = db.prepare('SELECT * FROM users WHERE is_admin=1 LIMIT 1').get();
    if (existing) return hydrateUser(existing);
    const uid = newId('u');
    const key = fixedKey || newKey();
    db.prepare('INSERT INTO users(id,name,is_admin,api_key,enabled,created_at) VALUES(?,?,1,?,1,?)').run(
      uid,
      name,
      key,
      Date.now(),
    );
    return hydrateUser(db.prepare('SELECT * FROM users WHERE id=?').get(uid));
  }

  function authByKey(rawKey) {
    if (typeof rawKey !== 'string' || !rawKey.trim()) return null;
    const candidate = rawKey.trim();
    const row = db.prepare('SELECT * FROM users WHERE api_key=? AND enabled=1').get(candidate);
    if (!row || !sameSecret(row.api_key, candidate)) return null;
    return hydrateUser(row);
  }

  function getUser(id) {
    return hydrateUser(db.prepare('SELECT * FROM users WHERE id=?').get(id));
  }

  function ledMemberIds(viewer) {
    if (viewer.isAdmin) {
      return new Set(db.prepare('SELECT id FROM users').all().map((r) => r.id));
    }
    if (!viewer.ledGroupIds.length) return new Set();
    const marks = viewer.ledGroupIds.map(() => '?').join(',');
    const rows = db
      .prepare(`SELECT DISTINCT user_id FROM memberships WHERE group_id IN (${marks})`)
      .all(...viewer.ledGroupIds);
    return new Set(rows.map((r) => r.user_id));
  }

  function peerMemberIds(viewer) {
    if (!viewer.groupIds.length) return new Set();
    const marks = viewer.groupIds.map(() => '?').join(',');
    const rows = db
      .prepare(`SELECT DISTINCT user_id FROM memberships WHERE group_id IN (${marks})`)
      .all(...viewer.groupIds);
    return new Set(rows.map((r) => r.user_id));
  }

  function visibilityMap() {
    const map = new Map();
    for (const r of db.prepare('SELECT owner_id,space,visibility,hidden FROM space_visibility').all()) {
      map.set(r.owner_id + '\0' + r.space, {
        visibility: r.visibility || 'group',
        hidden: Boolean(r.hidden),
      });
    }
    return map;
  }

  function canReadSpace(viewer, ownerId, space, visMap, ledSet, peerSet, includeHidden = false) {
    const entry = visMap.get(ownerId + '\0' + space);
    if (entry?.hidden && !includeHidden) return false;
    if (viewer.isAdmin) return true;
    if (viewer.id === ownerId) return true;
    if (ledSet.has(ownerId)) return true;
    if (!peerSet.has(ownerId)) return false;
    const vis = entry?.visibility || 'group';
    return vis === 'group';
  }

  function logActivity(actorId, targetOwnerId, fromDevice, action, detail, resultCount) {
    if (!fromDevice) return;
    insertActivity.run(
      Date.now(),
      String(actorId || ''),
      String(targetOwnerId || ''),
      String(fromDevice).slice(0, 80),
      String(action).slice(0, 30),
      String(detail || '').slice(0, 200),
      Number(resultCount || 0),
    );
    db.exec('DELETE FROM activity WHERE seq <= (SELECT MAX(seq) - 500 FROM activity)');
  }

  function createGroup(actor, name) {
    check(actor.isAdmin, 403, '仅管理员可创建分组');
    const clean = textField(name, 60);
    const exists = db.prepare('SELECT id FROM groups WHERE name=?').get(clean);
    check(!exists, 409, '分组名称已存在');
    const gid = newId('g');
    db.prepare('INSERT INTO groups(id,name,created_at) VALUES(?,?,?)').run(gid, clean, Date.now());
    return { id: gid, name: clean };
  }

  function updateGroup(actor, input) {
    check(actor.isAdmin, 403, '仅管理员可编辑分组');
    const gid = textField(input.id, 40);
    const existing = db.prepare('SELECT id,name FROM groups WHERE id=?').get(gid);
    check(existing, 404, '分组不存在');
    const nextName = input.name !== undefined ? textField(input.name, 60) : existing.name;
    if (nextName !== existing.name) {
      const dup = db.prepare('SELECT id FROM groups WHERE name=? AND id!=?').get(nextName, gid);
      check(!dup, 409, '分组名称已存在');
    }
    const hasLeader = input.leaderId !== undefined;
    const leaderId = hasLeader && input.leaderId ? textField(input.leaderId, 40) : '';
    if (leaderId) {
      check(db.prepare('SELECT id FROM users WHERE id=?').get(leaderId), 404, '所选成员不存在');
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      if (nextName !== existing.name) {
        db.prepare('UPDATE groups SET name=? WHERE id=?').run(nextName, gid);
      }
      if (hasLeader) {
        db.prepare("UPDATE memberships SET role='member' WHERE group_id=? AND role='leader'").run(gid);
        if (leaderId) {
          db.prepare(
            "INSERT INTO memberships(user_id,group_id,role) VALUES(?,?,'leader') ON CONFLICT(user_id,group_id) DO UPDATE SET role='leader'",
          ).run(leaderId, gid);
        }
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return { id: gid, name: nextName, leaderId };
  }

  function deleteGroup(actor, groupId) {
    check(actor.isAdmin, 403, '仅管理员可删除分组');
    const res = db.prepare('DELETE FROM groups WHERE id=?').run(textField(groupId, 40));
    check(res.changes > 0, 404, '分组不存在');
    return { ok: true };
  }

  function createUser(actor, input) {
    check(actor.isAdmin, 403, '仅管理员可新增成员');
    const name = textField(input.name, 60);
    const isAdmin = input.isAdmin ? 1 : 0;
    const uid = newId('u');
    const key = input.apiKey ? textField(input.apiKey, 120) : newKey();
    const groups = Array.isArray(input.groups) ? input.groups : [];
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('INSERT INTO users(id,name,is_admin,api_key,enabled,created_at) VALUES(?,?,?,?,1,?)').run(
        uid,
        name,
        isAdmin,
        key,
        Date.now(),
      );
      for (const g of groups) {
        const gid = textField(g.groupId, 40);
        const role = g.role === 'leader' ? 'leader' : 'member';
        db.prepare('INSERT OR REPLACE INTO memberships(user_id,group_id,role) VALUES(?,?,?)').run(
          uid,
          gid,
          role,
        );
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return getUser(uid);
  }

  function updateUser(actor, input) {
    check(actor.isAdmin, 403, '仅管理员可编辑成员');
    const uid = textField(input.id, 40);
    const target = getUser(uid);
    check(target, 404, '成员不存在');
    if (uid === actor.id && input.enabled === false) check(false, 400, '不能禁用当前管理员');
    if (uid === actor.id && input.isAdmin === false) check(false, 400, '不能取消当前管理员权限');
    db.exec('BEGIN IMMEDIATE');
    try {
      if (typeof input.name === 'string') {
        const clean = textField(input.name, 60);
        db.prepare('UPDATE users SET name=? WHERE id=?').run(clean, uid);
        db.prepare('UPDATE sessions SET user=? WHERE owner_id=?').run(clean, uid);
        db.prepare('UPDATE turns SET user=? WHERE owner_id=?').run(clean, uid);
      }
      if (typeof input.enabled === 'boolean') {
        db.prepare('UPDATE users SET enabled=? WHERE id=?').run(input.enabled ? 1 : 0, uid);
      }
      if (typeof input.isAdmin === 'boolean') {
        db.prepare('UPDATE users SET is_admin=? WHERE id=?').run(input.isAdmin ? 1 : 0, uid);
      }
      if (Array.isArray(input.groups)) {
        db.prepare('DELETE FROM memberships WHERE user_id=?').run(uid);
        for (const g of input.groups) {
          const gid = textField(g.groupId, 40);
          const role = g.role === 'leader' ? 'leader' : 'member';
          db.prepare('INSERT OR REPLACE INTO memberships(user_id,group_id,role) VALUES(?,?,?)').run(
            uid,
            gid,
            role,
          );
        }
      }
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return getUser(uid);
  }

  function rotateKey(actor, userId) {
    const uid = textField(userId, 40);
    const target = getUser(uid);
    check(target, 404, '成员不存在');
    if (!actor.isAdmin) {
      check(!target.isAdmin, 403, '无权重置管理员密钥');
      check(ledMemberIds(actor).has(uid), 403, '仅可重置本组成员密钥');
    }
    const key = newKey();
    db.prepare("UPDATE users SET api_key=?, last_connected_at=-1, last_client='' WHERE id=?").run(key, uid);
    return { id: uid, apiKey: key };
  }

  function setVisibility(actor, input) {
    const ownerId = textField(input.ownerId, 40);
    const space = textField(input.space, 120);
    const visibility = input.visibility === 'private' ? 'private' : 'group';
    const owner = getUser(ownerId);
    check(owner, 404, '成员不存在');
    if (!actor.isAdmin) {
      check(ledMemberIds(actor).has(ownerId), 403, '仅组长可管理本组成员项目权限');
    }
    db.prepare(
      `INSERT INTO space_visibility(owner_id,space,visibility,summary,updated_by,updated_at)
       VALUES(?,?,?,'',?,?)
       ON CONFLICT(owner_id,space) DO UPDATE SET visibility=excluded.visibility, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    ).run(ownerId, space, visibility, actor.id, Date.now());
    logActivity(
      actor.id,
      ownerId,
      actor.name,
      visibility === 'private' ? '设为不公开' : '设为组内公开',
      `${owner.name} · ${space}`,
      1,
    );
    return { ownerId, space, visibility };
  }

  function setHidden(actor, input) {
    const ownerId = textField(input.ownerId, 40);
    const space = textField(input.space, 120);
    const hidden = Boolean(input.hidden);
    const owner = getUser(ownerId);
    check(owner, 404, '成员不存在');
    if (!actor.isAdmin) {
      check(ledMemberIds(actor).has(ownerId), 403, '仅组长可隐藏或恢复本组成员项目');
    }
    db.prepare(
      `INSERT INTO space_visibility(owner_id,space,visibility,summary,hidden,updated_by,updated_at)
       VALUES(?,?,'group','',?,?,?)
       ON CONFLICT(owner_id,space) DO UPDATE SET hidden=excluded.hidden, updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    ).run(ownerId, space, hidden ? 1 : 0, actor.id, Date.now());
    logActivity(
      actor.id,
      ownerId,
      actor.name,
      hidden ? '隐藏项目' : '恢复显示项目',
      `${owner.name} · ${space}`,
      1,
    );
    return { ownerId, space, hidden };
  }

  function consoleOverview(actor) {
    check(actor.canConsole, 403, '仅管理员和组长可访问控制台');
    const allGroups = db.prepare('SELECT id,name,created_at FROM groups ORDER BY created_at ASC').all();
    const visibleGroups = actor.isAdmin
      ? allGroups
      : allGroups.filter((g) => actor.ledGroupIds.includes(g.id));
    const managedIds = ledMemberIds(actor);
    const allUsers = db.prepare('SELECT * FROM users ORDER BY is_admin DESC, created_at ASC').all();
    const fallbackConnMap = new Map();
    const bumpConn = (uid, ts) => {
      const n = Number(ts || 0);
      if (n > (fallbackConnMap.get(uid) || 0)) fallbackConnMap.set(uid, n);
    };
    for (const r of db.prepare('SELECT owner_id, MAX(updated_at) AS ts FROM sessions GROUP BY owner_id').all()) {
      bumpConn(r.owner_id, r.ts);
    }
    for (const r of db.prepare('SELECT owner_id, MAX(updated_at) AS ts FROM project_files GROUP BY owner_id').all()) {
      bumpConn(r.owner_id, r.ts);
    }
    for (const r of db
      .prepare(
        "SELECT actor_id, MAX(ts) AS ts FROM activity WHERE action IN ('同步对话','浏览目录','查看目录','搜索上下文','读取会话','读取对话','读取原文','查看文件','读取文件') GROUP BY actor_id",
      )
      .all()) {
      bumpConn(r.actor_id, r.ts);
    }
    const users = allUsers
      .map((raw) => {
        const u = hydrateUser(raw);
        const storedAt = Number(raw.last_connected_at || 0);
        const lastConnectedAt = storedAt > 0 ? storedAt : storedAt === 0 ? fallbackConnMap.get(u.id) || 0 : 0;
        return {
          ...u,
          connected: lastConnectedAt > 0,
          lastConnectedAt,
          lastClient: storedAt > 0 ? String(raw.last_client || '') : '',
        };
      })
      .filter((u) => actor.isAdmin || managedIds.has(u.id))
      .map((u) => ({
        id: u.id,
        name: u.name,
        isAdmin: u.isAdmin,
        enabled: u.enabled,
        connected: u.connected,
        lastConnectedAt: u.lastConnectedAt,
        lastClient: u.lastClient,
        apiKey: actor.isAdmin || (!u.isAdmin && managedIds.has(u.id)) ? u.apiKey : '',
        groups: u.groups,
      }));

    const metaMap = new Map();
    for (const r of db
      .prepare('SELECT owner_id,space,visibility,summary,hidden,tier,category FROM space_visibility')
      .all()) {
      metaMap.set(r.owner_id + '\0' + r.space, {
        visibility: r.visibility || 'group',
        summary: r.summary || '',
        hidden: Boolean(r.hidden),
        tier: r.tier || '',
        category: r.category || '',
      });
    }
    const latestSessionMap = new Map();
    for (const s of db
      .prepare('SELECT session_id,owner_id,space FROM sessions ORDER BY updated_at DESC')
      .all()) {
      const k = s.owner_id + '\0' + s.space;
      if (!latestSessionMap.has(k)) latestSessionMap.set(k, s.session_id);
    }
    const fileCountMap = new Map();
    for (const fc of db
      .prepare('SELECT owner_id, space, COUNT(*) AS cnt FROM project_files GROUP BY owner_id, space')
      .all()) {
      fileCountMap.set(fc.owner_id + '\0' + fc.space, Number(fc.cnt || 0));
    }
    const classifySpace = (spaceName, summaryText, turnsCount, filesCount, titlesText) => {
      const name = String(spaceName || '').trim();
      const noisy =
        /^(new[-_ ]?chat(-\d+)?|claudework[-_ ]?import[-_ ]?\d*|searched[-_ ]?github.*|https?[-_ ].*|o|di|go|win|gei|wifi|tmp|temp|test|\d{1,4})$/i.test(
          name,
        ) || name.length <= 2;
      const isCore =
        filesCount >= 1 ||
        (!noisy && turnsCount >= 6) ||
        turnsCount >= 18;
      const blob = `${name} ${summaryText || ''} ${titlesText || ''}`.toLowerCase();
      let category = '日常问答';
      if (/(api|github|docker|nginx|ssh|sqlite|mcp|code|codex|claude|dify|部署|接口|报错|代码|脚本|服务器|仓库|开源|代理|clash|3x-ui|面板|压缩|客户端|重构|开发|前端|后端|编译|构建)/.test(blob)) {
        category = '研发与部署';
      } else if (/(运营|短剧|投放|曝光|封面|流量|账号|tiktok|youtube|法语|市场|渠道|数据|席位|选剧|配音|tts|视频|动画|剧集|买量|roi)/.test(blob)) {
        category = '产品与运营';
      } else if (/(日报|周报|总结|翻译|文档|纪要|ppt|表格|复盘|评审|方案|汇报|整理)/.test(blob)) {
        category = '办公与文档';
      } else if (/(wifi|网络|控制|电脑|排查|配置|安装|权限|登录|密码|密钥|环境|系统)/.test(blob)) {
        category = '工具与排错';
      }
      return { tier: isCore ? 'core' : 'minor', category };
    };
    const spaceRows = db
      .prepare(
        `SELECT owner_id, user, space,
          GROUP_CONCAT(DISTINCT provider) AS providers,
          GROUP_CONCAT(title, ' ') AS titles,
          COUNT(*) AS sessions,
          SUM(turns_count) AS turns,
          MAX(updated_at) AS updatedAt
         FROM sessions
         GROUP BY owner_id, space
         ORDER BY updatedAt DESC`,
      )
      .all()
      .filter((r) => actor.isAdmin || managedIds.has(r.owner_id))
      .map((r) => {
        const k = r.owner_id + '\0' + r.space;
        const meta = metaMap.get(k);
        const turns = Number(r.turns || 0);
        const files = fileCountMap.get(k) || 0;
        const auto = classifySpace(r.space, meta?.summary || '', turns, files, r.titles || '');
        const tier = files >= 1 ? 'core' : meta?.tier || auto.tier;
        const category = meta?.category || auto.category;
        return {
          ownerId: r.owner_id,
          ownerName: r.user,
          space: r.space,
          providers: r.providers ? r.providers.split(',') : [],
          sessions: Number(r.sessions || 0),
          turns,
          files,
          tier,
          category,
          updatedAt: Number(r.updatedAt || 0),
          visibility: meta?.visibility || 'group',
          summary: meta?.summary || '',
          hidden: Boolean(meta?.hidden),
          latestSessionId: latestSessionMap.get(k) || '',
        };
      });

    return {
      me: {
        id: actor.id,
        name: actor.name,
        isAdmin: actor.isAdmin,
        groups: actor.groups,
        ledGroupIds: actor.ledGroupIds,
      },
      groups: visibleGroups,
      users,
      spaces: spaceRows,
    };
  }

  function sync(owner, input) {
    const device = textField(input.device, 100);
    const space = textField(input.space || input.project || 'default', 120);
    const src = textField(owner.id + '|' + input.src, 160);
    const provider = textField(input.provider, 30);
    check(Array.isArray(input.turns) && input.turns.length > 0 && input.turns.length <= 20000);
    const turns = input.turns.map((t) => {
      const ts = Number.isSafeInteger(t.when) && t.when >= 0 ? t.when : 0;
      return {
        when: ts,
        body: textField(t.body, 64000),
        actions: cleanList(t.actions, 12, 120),
      };
    });
    const summary = typeof input.summary === 'string' ? input.summary.trim().slice(0, 240) : '';
    const tier = input.tier === 'core' || input.tier === 'minor' ? input.tier : '';
    const category = typeof input.category === 'string' ? input.category.trim().slice(0, 40) : '';
    const title = deriveTitle(turns, input.title);
    const topics = deriveTopics(turns, input.topics);
    const actions = cleanList(
      [...(Array.isArray(input.actions) ? input.actions : []), ...turns.flatMap((t) => t.actions)],
      16,
      120,
    );
    touchConnection(owner.id, [provider, device].filter(Boolean).join(' · '));
    const digest = hash(JSON.stringify({ owner: owner.id, device, space, provider, title, topics, actions, turns }));
    if (getDigest.get(src)?.digest === digest) {
      if (summary || tier || category) {
        upsertSpaceSummary.run(owner.id, space, summary, tier, category, owner.id, Date.now());
      }
      return { changed: false, count: turns.length };
    }

    const sessionId = hash(src).slice(0, 10);
    const latestTurnTs = turns.reduce((m, t) => Math.max(m, t.when), 0);
    const updatedAt = latestTurnTs || Date.now();

    db.exec('BEGIN IMMEDIATE');
    try {
      if (summary || tier || category) {
        upsertSpaceSummary.run(owner.id, space, summary, tier, category, owner.id, Date.now());
      }
      upsertSession.run(
        src,
        sessionId,
        owner.id,
        device,
        owner.name,
        space,
        provider,
        title,
        JSON.stringify(topics),
        JSON.stringify(actions),
        turns.length,
        digest,
        updatedAt,
      );
      deleteTurns.run(src);
      turns.forEach((t, seq) => {
        const tid = hash(src + ':' + seq).slice(0, 12);
        insertTurn.run(
          tid,
          src,
          sessionId,
          owner.id,
          seq,
          device,
          owner.name,
          space,
          provider,
          t.when,
          t.body,
          JSON.stringify(t.actions),
        );
      });
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    logActivity(owner.id, owner.id, `${owner.name} · ${device}`, '同步对话', `${space} · ${title}`, turns.length);
    return { changed: true, sessionId, count: turns.length };
  }

  function peers(viewer, filter = {}) {
    const visMap = visibilityMap();
    const ledSet = ledMemberIds(viewer);
    const peerSet = peerMemberIds(viewer);
    const space = filter.space || filter.project || '';
    const rows = db
      .prepare('SELECT owner_id,user,device,space,provider,turns_count,updated_at FROM sessions')
      .all()
      .filter((r) => (!space || r.space === space) && canReadSpace(viewer, r.owner_id, r.space, visMap, ledSet, peerSet));

    const map = new Map();
    for (const r of rows) {
      const k = r.owner_id + '\0' + r.device;
      let agg = map.get(k);
      if (!agg) {
        agg = {
          ownerId: r.owner_id,
          user: r.user,
          device: r.device,
          spaces: new Set(),
          providers: new Set(),
          sessions: 0,
          turns: 0,
          updatedAt: 0,
        };
        map.set(k, agg);
      }
      agg.spaces.add(r.space);
      agg.providers.add(r.provider);
      agg.sessions++;
      agg.turns += Number(r.turns_count || 0);
      agg.updatedAt = Math.max(agg.updatedAt, Number(r.updated_at || 0));
    }
    return [...map.values()]
      .map((a) => ({
        ...a,
        spaces: [...a.spaces],
        providers: [...a.providers],
      }))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  function sessions(viewer, filter = {}) {
    const visMap = visibilityMap();
    const ledSet = ledMemberIds(viewer);
    const peerSet = peerMemberIds(viewer);
    const space = filter.space || filter.project || '';
    const limit = Math.min(100, Math.max(1, Number(filter.limit) || 30));
    const where = [];
    const params = [];
    if (space) {
      where.push('space=?');
      params.push(String(space));
    }
    if (filter.user) {
      where.push('user=?');
      params.push(String(filter.user));
    }
    if (filter.device) {
      where.push('device=?');
      params.push(String(filter.device));
    }
    if (filter.excludeDevice) {
      where.push('device!=?');
      params.push(String(filter.excludeDevice));
    }
    const sql =
      'SELECT session_id,owner_id,device,user,space,provider,title,topics_json,actions_json,turns_count,updated_at FROM sessions' +
      (where.length ? ' WHERE ' + where.join(' AND ') : '') +
      ' ORDER BY updated_at DESC';
    const list = [];
    for (const r of db.prepare(sql).iterate(...params)) {
      if (!canReadSpace(viewer, r.owner_id, r.space, visMap, ledSet, peerSet)) continue;
      const vis = visMap.get(r.owner_id + '\0' + r.space)?.visibility || 'group';
      list.push({
        sessionId: r.session_id,
        ownerId: r.owner_id,
        space: r.space,
        user: r.user,
        device: r.device,
        provider: r.provider,
        title: r.title,
        topics: JSON.parse(r.topics_json),
        actions: JSON.parse(r.actions_json),
        turns: Number(r.turns_count || 0),
        updatedAt: Number(r.updated_at || 0),
        ...(viewer.isAdmin || ledSet.has(r.owner_id) ? { visibility: vis } : {}),
      });
      if (list.length >= limit) break;
    }
    if (filter.fromDevice) {
      logActivity(viewer.id, '', filter.fromDevice, '浏览目录', space || '全部空间', list.length);
    }
    return list;
  }

  function search(viewer, input = {}) {
    const visMap = visibilityMap();
    const ledSet = ledMemberIds(viewer);
    const peerSet = peerMemberIds(viewer);
    const q = String(input.query || '').trim().slice(0, 200);
    const space = input.space || input.project || '';
    const limit = Math.min(50, Math.max(1, Number(input.limit) || 12));
    const where = [];
    const params = [];
    if (space) {
      where.push('t.space=?');
      params.push(String(space));
    }
    if (input.user) {
      where.push('t.user=?');
      params.push(String(input.user));
    }
    if (input.device) {
      where.push('t.device=?');
      params.push(String(input.device));
    }
    if (input.excludeDevice) {
      where.push('t.device!=?');
      params.push(String(input.excludeDevice));
    }
    const sql =
      `SELECT t.id,t.session_id,t.owner_id,t.seq,t.device,t.user,t.space,t.provider,t.ts,t.body,t.actions_json,s.title
       FROM turns t JOIN sessions s ON s.session_id = t.session_id` +
      (where.length ? ' WHERE ' + where.join(' AND ') : '') +
      ' ORDER BY t.ts DESC';

    const { parts, words } = keywords(q);
    const hits = [];
    for (const row of db.prepare(sql).iterate(...params)) {
      if (!canReadSpace(viewer, row.owner_id, row.space, visMap, ledSet, peerSet)) continue;
      const actions = JSON.parse(row.actions_json);
      let score = 0;
      if (words.length) {
        const lower = (row.space + ' ' + row.title + ' ' + row.body + ' ' + actions.join(' ')).toLowerCase();
        for (const p of parts) if (lower.includes(p)) score += p.length > 2 ? 10 : 4;
        for (const w of words) if (lower.includes(w)) score += w.length > 2 ? 4 : 1;
        if (!score) continue;
      }
      hits.push({
        id: row.id,
        sessionId: row.session_id,
        ownerId: row.owner_id,
        space: row.space,
        user: row.user,
        device: row.device,
        provider: row.provider,
        when: row.ts,
        score,
        actions,
        preview: makeSnippet(row.body, parts, words),
        ...(input.full ? { body: row.body } : {}),
      });
    }
    hits.sort((a, b) => b.score - a.score || b.when - a.when);
    const sliced = hits.slice(0, limit);
    if (input.fromDevice) {
      logActivity(viewer.id, '', input.fromDevice, '搜索上下文', q || '(最新记录)', hits.length);
    }
    return { total: hits.length, hits: sliced };
  }

  function read(viewer, input = {}) {
    const visMap = visibilityMap();
    const ledSet = ledMemberIds(viewer);
    const peerSet = peerMemberIds(viewer);
    const format = (r) => ({
      id: r.id,
      sessionId: r.session_id,
      seq: Number(r.seq || 0),
      space: r.space,
      user: r.user,
      device: r.device,
      provider: r.provider,
      when: r.ts,
      actions: JSON.parse(r.actions_json),
      body: r.body,
    });

    if (input.sessionId) {
      const sid = textField(input.sessionId, 40);
      const sess = db
        .prepare(
          'SELECT session_id,owner_id,device,user,space,provider,title,actions_json,turns_count,updated_at FROM sessions WHERE session_id=?',
        )
        .get(sid);
      check(
        sess && canReadSpace(viewer, sess.owner_id, sess.space, visMap, ledSet, peerSet, Boolean(input.includeHidden)),
        404,
        '未找到该会话',
      );
      const offset = Math.max(0, Number(input.offset || 0) || 0);
      const limit = Math.min(50, Math.max(1, Number(input.limit) || 12));
      const order = String(input.order || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
      const q = String(input.query || '').trim().toLowerCase().slice(0, 200);
      let rows;
      let totalMatched;
      if (q) {
        const allRows = db
          .prepare(
            `SELECT id,session_id,seq,device,user,space,provider,ts,body,actions_json FROM turns WHERE session_id=? ORDER BY seq ${order}`,
          )
          .all(sid)
          .filter((r) => (r.body + ' ' + r.actions_json).toLowerCase().includes(q));
        totalMatched = allRows.length;
        rows = allRows.slice(offset, offset + limit);
      } else {
        totalMatched = Number(sess.turns_count || 0);
        rows = db
          .prepare(
            `SELECT id,session_id,seq,device,user,space,provider,ts,body,actions_json FROM turns WHERE session_id=? ORDER BY seq ${order} LIMIT ? OFFSET ?`,
          )
          .all(sid, limit, offset);
      }
      if (input.fromDevice) {
        logActivity(
          viewer.id,
          sess.owner_id,
          input.fromDevice,
          '读取会话',
          `${sess.user} · ${sess.device} · ${sess.title}`,
          rows.length,
        );
      }
      return {
        session: {
          sessionId: sess.session_id,
          ownerId: sess.owner_id,
          space: sess.space,
          user: sess.user,
          device: sess.device,
          provider: sess.provider,
          title: sess.title,
          actions: JSON.parse(sess.actions_json),
          totalTurns: Number(sess.turns_count),
          updatedAt: Number(sess.updated_at),
        },
        totalMatched,
        hasMore: offset + rows.length < totalMatched,
        turns: rows.map(format),
      };
    }

    const tid = textField(input.id, 40);
    const around = Math.min(3, Math.max(0, Number(input.around ?? 1) || 0));
    const center = db
      .prepare('SELECT id,src,session_id,owner_id,seq,device,user,space,provider,ts,body,actions_json FROM turns WHERE id=?')
      .get(tid);
    check(center && canReadSpace(viewer, center.owner_id, center.space, visMap, ledSet, peerSet), 404, '未找到该条对话');
    const neighbors = around
      ? db
          .prepare(
            'SELECT id,session_id,seq,device,user,space,provider,ts,body,actions_json FROM turns WHERE src=? AND seq BETWEEN ? AND ? ORDER BY seq ASC',
          )
          .all(center.src, center.seq - around, center.seq + around)
      : [];
    const before = neighbors.filter((r) => r.seq < center.seq).map(format);
    const after = neighbors.filter((r) => r.seq > center.seq).map(format);
    if (input.fromDevice) {
      logActivity(
        viewer.id,
        center.owner_id,
        input.fromDevice,
        '读取对话',
        `${center.user} · ${center.device} · #${center.id.slice(0, 6)}`,
        1 + before.length + after.length,
      );
    }
    return { turn: format(center), before, after };
  }

  function activity(viewer, limit = 60) {
    check(viewer.canConsole, 403, '仅管理员和组长可查看调用记录');
    const n = Math.min(100, Math.max(1, Number(limit) || 60));
    const ledSet = ledMemberIds(viewer);
    const rows = db
      .prepare('SELECT seq,ts,actor_id,target_owner_id,from_device,action,detail,result_count FROM activity ORDER BY seq DESC LIMIT 300')
      .all();
    const out = [];
    for (const r of rows) {
      if (
        !viewer.isAdmin &&
        r.actor_id !== viewer.id &&
        !ledSet.has(r.actor_id) &&
        !ledSet.has(r.target_owner_id)
      )
        continue;
      out.push({
        seq: r.seq,
        ts: Number(r.ts),
        fromDevice: r.from_device,
        action: r.action,
        detail: r.detail,
        resultCount: Number(r.result_count),
      });
      if (out.length >= n) break;
    }
    return out;
  }

  function cleanRelPath(raw) {
    const p = String(raw || '')
      .replace(/\\/g, '/')
      .replace(/^\/+/, '')
      .replace(/\/+/g, '/')
      .trim();
    check(p.length > 0 && p.length <= 320 && !p.split('/').includes('..'), 400, '文件路径不合法');
    return p;
  }

  function blobPathFor(sha) {
    return path.join(filesDir, String(sha).replace(/[^a-f0-9]/gi, ''));
  }

  function checkFiles(owner, input = {}) {
    touchConnection(owner.id, input.device || '');
    const space = textField(input.space || 'default', 120);
    const device = textField(input.device || 'unknown', 100);
    const items = Array.isArray(input.items) ? input.items.slice(0, 400) : [];
    const existingRows = db
      .prepare('SELECT rel_path, sha256, size FROM project_files WHERE owner_id=? AND space=?')
      .all(owner.id, space);
    const existingMap = new Map(existingRows.map((r) => [r.rel_path, r]));

    const missing = [];
    let reused = 0;
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const relPath = cleanRelPath(item.relPath || item.path);
      const size = Number(item.size || 0);
      const sha = typeof item.sha256 === 'string' && /^[a-f0-9]{64}$/i.test(item.sha256) ? item.sha256.toLowerCase() : '';
      if (!isAllowedContextFile(relPath, item.mimeType || '') || size <= 0 || size > maxFileBytes) continue;
      const cur = existingMap.get(relPath);
      if (cur && sha && cur.sha256 === sha && existsSync(blobPathFor(sha))) continue;
      if (sha && existsSync(blobPathFor(sha)) && !isTextFile(relPath, item.mimeType || '')) {
        const fileName = path.posix.basename(relPath);
        const mimeType = guessMimeType(relPath, item.mimeType || '');
        const fid = hash(owner.id + '|' + space + '|' + relPath).slice(0, 12);
        upsertFileRow.run(
          fid,
          owner.id,
          space,
          device,
          owner.name,
          relPath,
          fileName,
          mimeType,
          size,
          sha,
          0,
          Number(item.updatedAt) || Date.now(),
        );
        reused++;
        continue;
      }
      missing.push(relPath);
    }
    return { missing, reused, maxFileMb };
  }

  function upsertFile(owner, meta, rawBuffer) {
    const space = textField(meta.space || 'default', 120);
    const device = textField(meta.device || 'unknown', 100);
    const relPath = cleanRelPath(meta.relPath || meta.path);
    const fileName = path.posix.basename(relPath);
    check(isAllowedContextFile(relPath, meta.mimeType || ''), 415, '仅支持同步与上下文相关的文档、图片、原型与源码文件');
    check(Buffer.isBuffer(rawBuffer) && rawBuffer.length > 0, 400, '文件内容为空');
    check(rawBuffer.length <= maxFileBytes, 413, `单文件不能超过 ${maxFileMb} MB`);

    const mimeType = guessMimeType(relPath, meta.mimeType || '', rawBuffer);
    const textFlag = isTextFile(relPath, mimeType);
    const finalBuf = textFlag ? Buffer.from(redactTextSecrets(rawBuffer.toString('utf8')), 'utf8') : rawBuffer;
    check(finalBuf.length <= maxFileBytes, 413, `单文件不能超过 ${maxFileMb} MB`);

    const sha = createHash('sha256').update(finalBuf).digest('hex');
    const dest = blobPathFor(sha);
    if (!existsSync(dest)) {
      const tmp = dest + '.' + process.pid + '.' + randomBytes(4).toString('hex') + '.tmp';
      writeFileSync(tmp, finalBuf);
      renameSync(tmp, dest);
    }

    const fid = hash(owner.id + '|' + space + '|' + relPath).slice(0, 12);
    const updatedAt = Number.isFinite(Number(meta.updatedAt)) && Number(meta.updatedAt) > 0 ? Number(meta.updatedAt) : Date.now();
    touchConnection(owner.id, device);
    upsertFileRow.run(
      fid,
      owner.id,
      space,
      device,
      owner.name,
      relPath,
      fileName,
      mimeType,
      finalBuf.length,
      sha,
      textFlag ? 1 : 0,
      updatedAt,
    );
    return { id: fid, space, relPath, size: finalBuf.length, sha256: sha, mimeType, isText: textFlag };
  }

  function listFiles(viewer, filter = {}) {
    const visMap = visibilityMap();
    const ledSet = ledMemberIds(viewer);
    const peerSet = peerMemberIds(viewer);
    const space = String(filter.space || filter.project || '').trim();
    const q = String(filter.query || '').trim().toLowerCase();
    const limit = Math.min(200, Math.max(1, Number(filter.limit) || 30));
    const where = [];
    const params = [];
    if (space) {
      where.push('space=?');
      params.push(space);
    }
    if (filter.ownerId) {
      where.push('owner_id=?');
      params.push(String(filter.ownerId));
    }
    if (filter.user) {
      where.push('user=?');
      params.push(String(filter.user));
    }
    if (filter.device) {
      where.push('device=?');
      params.push(String(filter.device));
    }
    const order = String(filter.order || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    const sql =
      'SELECT id,owner_id,space,device,user,rel_path,file_name,mime_type,size,is_text,updated_at FROM project_files' +
      (where.length ? ' WHERE ' + where.join(' AND ') : '') +
      ` ORDER BY updated_at ${order}`;
    const items = [];
    for (const r of db.prepare(sql).iterate(...params)) {
      if (!canReadSpace(viewer, r.owner_id, r.space, visMap, ledSet, peerSet, Boolean(filter.includeHidden))) continue;
      if (q && !(r.rel_path + ' ' + r.file_name + ' ' + r.space + ' ' + r.user).toLowerCase().includes(q)) continue;
      items.push({
        id: r.id,
        ownerId: r.owner_id,
        space: r.space,
        user: r.user,
        device: r.device,
        path: r.rel_path,
        fileName: r.file_name,
        mimeType: r.mime_type,
        size: Number(r.size),
        isText: Boolean(r.is_text),
        updatedAt: Number(r.updated_at),
      });
      if (items.length >= limit) break;
    }
    if (filter.fromDevice) {
      logActivity(viewer.id, '', filter.fromDevice, '查看文件', space || q || '全部项目', items.length);
    }
    return items;
  }

  function getFile(viewer, input = {}) {
    const visMap = visibilityMap();
    const ledSet = ledMemberIds(viewer);
    const peerSet = peerMemberIds(viewer);
    let row = null;
    if (input.id) {
      row = db.prepare('SELECT * FROM project_files WHERE id=?').get(textField(input.id, 40));
    } else if (input.space && input.path) {
      const cleanPath = cleanRelPath(input.path);
      const rows = db
        .prepare('SELECT * FROM project_files WHERE space=? AND (rel_path=? OR file_name=?) ORDER BY updated_at DESC')
        .all(textField(input.space, 120), cleanPath, path.posix.basename(cleanPath));
      row = rows.find((r) => canReadSpace(viewer, r.owner_id, r.space, visMap, ledSet, peerSet, Boolean(input.includeHidden)));
    }
    check(
      row && canReadSpace(viewer, row.owner_id, row.space, visMap, ledSet, peerSet, Boolean(input.includeHidden)),
      404,
      '未找到该文件',
    );
    const blob = blobPathFor(row.sha256);
    check(existsSync(blob), 404, '文件内容不存在');
    const buffer = readFileSync(blob);
    if (input.fromDevice) {
      logActivity(
        viewer.id,
        row.owner_id,
        input.fromDevice,
        '读取文件',
        `${row.user} · ${row.space} · ${row.rel_path}`,
        1,
      );
    }
    return {
      id: row.id,
      ownerId: row.owner_id,
      space: row.space,
      user: row.user,
      device: row.device,
      path: row.rel_path,
      fileName: row.file_name,
      mimeType: row.mime_type,
      size: Number(row.size),
      isText: Boolean(row.is_text),
      updatedAt: Number(row.updated_at),
      buffer,
    };
  }

  function listConsoleDemoUsers() {
    return db
      .prepare('SELECT * FROM users WHERE enabled=1 ORDER BY is_admin DESC, created_at ASC')
      .all()
      .map(hydrateUser)
      .filter((u) => u.canConsole)
      .map((u) => ({
        id: u.id,
        name: u.name,
        isAdmin: u.isAdmin,
        roleLabel: u.isAdmin
          ? '管理员'
          : u.groups
              .filter((g) => g.role === 'leader')
              .map((g) => g.groupName + '组长')
              .join(' / '),
      }));
  }

  return {
    ensureAdmin,
    authByKey,
    touchConnection,
    getUser,
    createGroup,
    updateGroup,
    deleteGroup,
    createUser,
    updateUser,
    rotateKey,
    setVisibility,
    setHidden,
    consoleOverview,
    listConsoleDemoUsers,
    sync,
    checkFiles,
    upsertFile,
    listFiles,
    getFile,
    maxFileMb,
    maxFileBytes,
    peers,
    sessions,
    search,
    read,
    activity,
    close: () => db.close(),
  };
}
