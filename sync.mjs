import { readFile, stat, writeFile, rename, realpath, readdir } from 'node:fs/promises';
import { createReadStream, realpathSync, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { resolve, relative, isAbsolute, sep, dirname, basename, join } from 'node:path';
import { homedir, hostname, tmpdir, userInfo } from 'node:os';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { discoverSessionFiles } from './vendor/threadshare/session-files.mjs';
import {
  exportClaudeJsonl,
  exportCodexJsonl,
  getEntryProvenance,
  redactSecrets,
} from './vendor/threadshare/session-export.mjs';
import { appRecords } from './lib/codex-store.mjs';

const hash = (s) => createHash('sha256').update(s).digest('hex');
const MAX_LINE_BYTES = 4 * 1024 * 1024;
const MAX_TURN_CHARS = 16000;

function inside(root, file) {
  let dir = resolve(file);
  let suffix = '';
  while (true) {
    try {
      file = resolve(realpathSync(dir), suffix);
      break;
    } catch (e) {
      if (e.code !== 'ENOENT' || dir === dirname(dir)) return false;
      suffix = relative(dirname(dir), dir) + sep + suffix;
      dir = dirname(dir);
    }
  }
  const r = relative(root, file);
  return !isAbsolute(r) && r !== '..' && !r.startsWith('..' + sep);
}

function slimText(text, max = MAX_TURN_CHARS) {
  const s = String(text || '').trim();
  if (s.length <= max) return s;
  const head = Math.floor(max * 0.65);
  const tail = max - head - 40;
  return s.slice(0, head) + `\n…[省略 ${s.length - head - tail} 字]…\n` + s.slice(-tail);
}

function collectEntities(text, out) {
  if (typeof text !== 'string' || !text) return;
  for (const m of text.matchAll(/https?:\/\/([a-zA-Z0-9.-]+)(\/[^\s"'<>)]{0,40})?/g)) {
    const host = m[1];
    if (host && !['localhost', '127.0.0.1'].includes(host)) out.add(host);
  }
  for (const m of text.matchAll(/(?:^|[\s「『（(])(@[\w\u3400-\u9fff.-]{2,32})/g)) {
    out.add(m[1]);
  }
}

function addPathAction(val, out) {
  if (typeof val !== 'string' || !val.trim()) return;
  const base = basename(val.trim().replace(/^["'`]+|["'`]+$/g, ''));
  if (base && base.length <= 60 && base.includes('.')) out.add(base);
}

function collectToolActions(obj, out) {
  if (!obj || typeof obj !== 'object') return;
  for (const k of ['path', 'Path', 'file_path', 'filePath', 'target_file', 'TargetFile']) {
    if (typeof obj[k] === 'string') addPathAction(obj[k], out);
  }
  for (const k of ['url', 'Url', 'URL']) {
    if (typeof obj[k] === 'string') collectEntities(obj[k], out);
  }
}

function extractAntigravityUser(content) {
  const raw = String(content || '');
  const m = raw.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
  const text = (m ? m[1] : raw.split('<ADDITIONAL_METADATA>')[0]).trim();
  return text;
}

export async function extractStream(provider, stream, root) {
  const resolvedRoot = root ? realpathSync(root) : '';
  const rl = createInterface({ input: stream, crlfDelay: Infinity });
  const actions = new Set();
  const locations = [];
  let title = '';

  if (provider === 'workbuddy') {
    const turns = [];
    let current = null;
    for await (const line of rl) {
      if (!line.trim()) continue;
      if (line.length > MAX_LINE_BYTES) {
        if (line.includes('"data:image/') || line.includes('"tool_result"') || line.includes('"file-history-snapshot"'))
          continue;
      }
      let r;
      try {
        r = JSON.parse(line);
      } catch {
        throw new SyntaxError('JSONL 行不完整');
      }
      if (typeof r.cwd === 'string' && r.cwd) locations.push(r.cwd);
      if (r.type !== 'message' || !['user', 'assistant'].includes(r.role)) continue;
      const parts = [];
      const items = Array.isArray(r.content) ? r.content : typeof r.content === 'string' ? [{ type: 'text', text: r.content }] : [];
      for (const block of items) {
        if (!block || typeof block !== 'object') continue;
        if (['text', 'input_text', 'output_text'].includes(block.type) && typeof block.text === 'string' && block.text.trim()) {
          parts.push(block.text.trim());
        } else if (block.type === 'tool_use' || block.type === 'function_call') {
          const target = current ? current.actions : actions;
          collectToolActions(block.input || block.arguments, target);
        }
      }
      const text = redactSecrets(parts.join('\n').trim());
      if (!text) continue;
      const when = Number.isFinite(Number(r.timestamp)) && Number(r.timestamp) >= 0 ? Number(r.timestamp) : 0;
      if (r.role === 'user') {
        const turnActions = new Set();
        collectEntities(text, turnActions);
        current = { when, body: '用户 · ' + slimText(text), actions: turnActions };
        turns.push(current);
      } else if (current) {
        collectEntities(text, current.actions);
        current.body = slimText(current.body + '\n\n助手 · ' + text);
      }
    }
    if (resolvedRoot) {
      if (
        !locations.length ||
        [...new Set(locations)].some((x) => typeof x !== 'string' || !isAbsolute(x) || !inside(resolvedRoot, x))
      )
        return null;
    }
    if (!turns.length) return null;
    const finalTurns = turns.map((t) => {
      const list = [...t.actions].slice(0, 10);
      for (const a of list) actions.add(a);
      return { when: t.when, body: slimText(t.body), actions: list };
    });
    return { title, actions: [...actions].slice(0, 16), turns: finalTurns };
  }

  if (provider === 'antigravity') {
    const turns = [];
    let current = null;
    let matchedRoot = !resolvedRoot;
    for await (const line of rl) {
      if (!line.trim() || line.length > MAX_LINE_BYTES) continue;
      let r;
      try {
        r = JSON.parse(line);
      } catch {
        throw new SyntaxError('JSONL 行不完整');
      }
      if (resolvedRoot && !matchedRoot && (line.includes(resolvedRoot) || (root && line.includes(root))))
        matchedRoot = true;
      if (r.type === 'USER_INPUT' && r.source === 'USER_EXPLICIT') {
        const text = redactSecrets(extractAntigravityUser(r.content));
        if (!text) continue;
        const turnActions = new Set();
        collectEntities(text, turnActions);
        const parsed = Date.parse(r.created_at);
        current = {
          when: Number.isFinite(parsed) && parsed >= 0 ? parsed : 0,
          body: '用户 · ' + slimText(text),
          actions: turnActions,
        };
        turns.push(current);
      } else if (r.type === 'PLANNER_RESPONSE') {
        if (Array.isArray(r.tool_calls)) {
          for (const tc of r.tool_calls) {
            const target = current ? current.actions : actions;
            const argsObj = tc.arguments || tc.args || tc;
            collectToolActions(argsObj, target);
            if (resolvedRoot && !matchedRoot && argsObj && typeof argsObj === 'object') {
              for (const k of ['path', 'Path', 'file_path', 'filePath', 'target_file', 'TargetFile', 'Cwd']) {
                if (typeof argsObj[k] === 'string' && isAbsolute(argsObj[k]) && inside(resolvedRoot, argsObj[k]))
                  matchedRoot = true;
              }
            }
            if (typeof tc.name === 'string' && !tc.name.startsWith('update_')) {
              const argsText = JSON.stringify(tc.arguments || tc.args || '');
              collectEntities(argsText, target);
            }
          }
        }
        if (typeof r.content === 'string' && r.content.trim() && current) {
          const reply = redactSecrets(r.content.trim());
          collectEntities(reply, current.actions);
          current.body = slimText(current.body + '\n\n助手 · ' + reply);
        }
      }
    }
    if (!matchedRoot || !turns.length) return null;
    const finalTurns = turns.map((t) => {
      const list = [...t.actions].slice(0, 10);
      for (const a of list) actions.add(a);
      return { when: t.when, body: slimText(t.body), actions: list };
    });
    return { title, actions: [...actions].slice(0, 16), turns: finalTurns };
  }

  const codex = provider === 'codex';
  const kept = [];
  for await (const line of rl) {
    if (!line.trim()) continue;
    if (line.length > MAX_LINE_BYTES) {
      if (line.includes('"data:image/') || line.includes('"tool_result"') || line.includes('"function_call_output"'))
        continue;
    }
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      throw new SyntaxError('JSONL 行不完整');
    }
    if (r.cwd) locations.push(r.cwd);
    if (r.payload?.cwd) locations.push(r.payload.cwd);
    if (!title && typeof r.summary === 'string' && r.summary.trim()) title = r.summary.trim();
    if (!title && typeof r.customTitle === 'string' && r.customTitle.trim()) title = r.customTitle.trim();
    if (!title && typeof r.payload?.title === 'string' && r.payload.title.trim()) title = r.payload.title.trim();

    if (codex) {
      if (r.type === 'response_item' && r.payload?.type === 'function_call') {
        try {
          const parsedArgs =
            typeof r.payload.arguments === 'string'
              ? JSON.parse(r.payload.arguments)
              : r.payload.arguments;
          collectToolActions(parsedArgs, actions);
        } catch {}
        continue;
      }
      if (
        r.type === 'session_meta' ||
        (r.type === 'response_item' &&
          r.payload?.type === 'message' &&
          (!r.payload.recipient || r.payload.recipient === 'all'))
      ) {
        const msg = r.payload;
        if (msg && ['user', 'assistant'].includes(msg.role) && Array.isArray(msg.content)) {
          msg.content = msg.content.filter((x) => ['text', 'input_text', 'output_text'].includes(x?.type));
        }
        kept.push(JSON.stringify(r));
      }
    } else {
      if (['user', 'assistant'].includes(r.type) && !r.isMeta && !r.isSidechain && !r.isCompactSummary) {
        const msg = r.message;
        if (msg && Array.isArray(msg.content)) {
          for (const block of msg.content) {
            if (block?.type === 'tool_use') collectToolActions(block.input, actions);
          }
          msg.content = msg.content.filter((x) => ['text', 'input_text', 'output_text'].includes(x?.type));
        }
        kept.push(JSON.stringify(r));
      }
    }
  }

  if (resolvedRoot) {
    if (
      !locations.length ||
      [...new Set(locations)].some(
        (x) => typeof x !== 'string' || !isAbsolute(x) || !inside(resolvedRoot, x),
      )
    )
      return null;
  }
  if (!kept.length) return null;

  const { entries } = (codex ? exportCodexJsonl : exportClaudeJsonl)(kept.join('\n'), { exportedAt: 0 });
  const turns = [];
  let last = -1;
  let turn;
  for (const e of entries) {
    if (e.kind !== 'message' || !['assistant', 'user'].includes(e.role)) continue;
    const index = getEntryProvenance(e).recordIndex;
    if (e.role === 'user' && index !== last) {
      const parsed = Date.parse(e.createdAt);
      const when = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
      turn = { when, body: '', actions: new Set() };
      turns.push(turn);
    }
    if (turn) {
      collectEntities(e.markdown, turn.actions);
      turn.body +=
        (turn.body ? '\n\n' : '') + (e.role === 'user' ? '用户' : '助手') + ' · ' + e.markdown;
    }
    last = index;
  }
  if (!turns.length) return null;
  const finalTurns = turns.map((t) => {
    const list = [...t.actions].slice(0, 10);
    for (const a of list) actions.add(a);
    return { when: t.when, body: slimText(t.body), actions: list };
  });
  return { title, actions: [...actions].slice(0, 16), turns: finalTurns };
}

export async function extract(provider, raw, root) {
  const res = await extractStream(provider, Readable.from([raw]), root);
  return res ? res.turns : null;
}

async function discoverWorkBuddyFiles(env) {
  const base =
    env.WORKBUDDY_HOME || resolve(env.HOME || homedir(), '.workbuddy', 'projects');
  if (!existsSync(base)) return [];
  const entries = await readdir(base, { withFileTypes: true });
  const out = [];
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const dir = join(base, ent.name);
    for (const f of await readdir(dir, { withFileTypes: true })) {
      if (f.isFile() && f.name.endsWith('.jsonl')) out.push(join(dir, f.name));
    }
  }
  return out;
}

async function discoverAntigravityFiles(env, root) {
  const base =
    env.ANTIGRAVITY_HOME || resolve(env.HOME || homedir(), '.gemini', 'antigravity', 'brain');
  if (!existsSync(base)) return [];
  const resolvedBase = realpathSync(base);
  const directBrain = root && inside(resolvedBase, root);
  const entries = await readdir(base, { withFileTypes: true });
  const out = [];
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const file = join(base, ent.name, '.system_generated', 'logs', 'transcript.jsonl');
    if (!existsSync(file)) continue;
    if (directBrain && !inside(root, file)) continue;
    out.push(file);
  }
  return out;
}

async function postSync(serverUrl, token, payload) {
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = 'Bearer ' + token;
  const r = await fetch(serverUrl.replace(/\/$/, '') + '/api/sync', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30000),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || '同步失败 ' + r.status);
  return data;
}

async function deriveProjectSummary(root) {
  if (!root) return '';
  const cleanMd = (raw) => {
    const lines = String(raw || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(
        (l) =>
          l &&
          !l.startsWith('```') &&
          !l.startsWith('![') &&
          !l.startsWith('---') &&
          !l.startsWith('|') &&
          !/^[-*]\s*\[[ xX]\]/.test(l),
      );
    const picked = [];
    for (const l of lines) {
      const t = l
        .replace(/^#+\s*/, '')
        .replace(/[*_`]/g, '')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .trim();
      if (t.length < 4) continue;
      if (!picked.includes(t)) picked.push(t);
      if (picked.join(' · ').length >= 110 || picked.length >= 2) break;
    }
    return picked.join(' · ').slice(0, 140);
  };
  for (const name of ['README.md', 'readme.md', 'walkthrough.md', 'implementation_plan.md', 'task.md']) {
    const p = join(root, name);
    if (!existsSync(p)) continue;
    try {
      const txt = cleanMd(await readFile(p, 'utf8'));
      if (txt) return txt;
    } catch {}
  }
  const pkg = join(root, 'package.json');
  if (existsSync(pkg)) {
    try {
      const d = JSON.parse(await readFile(pkg, 'utf8')).description;
      if (typeof d === 'string' && d.trim()) return d.trim().slice(0, 140);
    } catch {}
  }
  return '';
}

export async function sync(opts, env = process.env) {
  const serverUrl = opts.server || 'http://127.0.0.1:4318';
  const root = opts.projectRoot ? await realpath(opts.projectRoot) : '';
  const space = opts.space || opts.project || (root ? basename(root) : 'default');
  const projectSummary = (opts.summary || (await deriveProjectSummary(root)) || '').trim().slice(0, 240);
  const device = opts.device || hostname();
  const user = opts.user || userInfo().username;
  const key = opts.key || opts.token || '';
  const stateFile =
    opts.stateFile ||
    join(
      tmpdir(),
      'copar-sync-' + hash(serverUrl + '|' + key.slice(0, 12) + '|' + device + '|' + root + '|' + space).slice(0, 12) + '.json',
    );

  let cache = {};
  try {
    cache = JSON.parse(await readFile(stateFile, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }

  const summary = { changed: 0, skipped: 0, unchanged: 0, failed: 0 };
  const only = opts.provider ? new Set(String(opts.provider).split(',').map((x) => x.trim())) : null;
  const sources = [
    ['codex', !only || only.has('codex') ? await discoverSessionFiles('codex', { environment: env }) : []],
    ['claude', !only || only.has('claude') ? await discoverSessionFiles('claude', { environment: env }) : []],
    ['workbuddy', !only || only.has('workbuddy') ? await discoverWorkBuddyFiles(env) : []],
    ['antigravity', !only || only.has('antigravity') ? await discoverAntigravityFiles(env, root) : []],
  ];

  for (const [provider, files] of sources) {
    for (const f of files) {
      try {
        const info = await stat(f);
        const src = hash(device + '|' + provider + '|' + f).slice(0, 24);
        const stamp = hash(
          JSON.stringify([serverUrl, device, user, space, projectSummary, root, info.size, info.mtimeMs, 'v3']),
        );
        if (cache[src] === stamp) {
          summary.unchanged++;
          continue;
        }
        const antigravityBase =
          env.ANTIGRAVITY_HOME || resolve(env.HOME || homedir(), '.gemini', 'antigravity', 'brain');
        const directBrain =
          provider === 'antigravity' && root && existsSync(antigravityBase) && inside(realpathSync(antigravityBase), root);
        const extracted = await extractStream(
          provider,
          createReadStream(f, { encoding: 'utf8' }),
          directBrain ? '' : root,
        );
        if (!extracted?.turns?.length) {
          summary.skipped++;
          cache[src] = stamp;
          continue;
        }
        const { changed } = await postSync(serverUrl, key, {
          device,
          user,
          space,
          summary: projectSummary,
          src,
          provider,
          title: extracted.title,
          actions: extracted.actions,
          turns: extracted.turns,
        });
        summary[changed ? 'changed' : 'unchanged']++;
        cache[src] = stamp;
      } catch (e) {
        summary.failed++;
        console.error('同步失败', hash(f).slice(0, 8), e.message);
      }
    }
  }

  if (opts.codexSQLite) {
    const base = env.CODEX_HOME || resolve(env.HOME || homedir(), '.codex');
    const allow = root ? (x) => isAbsolute(x) && inside(root, x) : () => true;
    for (const { sid, raw } of appRecords(base, allow)) {
      try {
        const src = hash(device + '|app|' + sid).slice(0, 24);
        const stamp = hash(JSON.stringify([serverUrl, device, user, space, projectSummary, raw, root, 'v3']));
        if (cache[src] === stamp) {
          summary.unchanged++;
          continue;
        }
        const extracted = await extractStream('codex', Readable.from([raw]), root);
        if (!extracted?.turns?.length) {
          summary.skipped++;
          cache[src] = stamp;
          continue;
        }
        const { changed } = await postSync(serverUrl, key, {
          device,
          user,
          space,
          summary: projectSummary,
          src,
          provider: 'codex',
          title: extracted.title,
          actions: extracted.actions,
          turns: extracted.turns,
        });
        summary[changed ? 'changed' : 'unchanged']++;
        cache[src] = stamp;
      } catch (e) {
        summary.failed++;
        console.error('同步失败', hash(sid).slice(0, 8), e.message);
      }
    }
  }

  const tmp = stateFile + '.' + process.pid + '.tmp';
  await writeFile(tmp, JSON.stringify(cache));
  await rename(tmp, stateFile);
  return summary;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--once') out.once = true;
    else if (k === '--codex-sqlite') out.codexSQLite = true;
    else if (k.startsWith('--')) out[k.slice(2)] = argv[++i];
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  const opts = {
    server: args.server || process.env.COPAR_SERVER || process.env.RELAY_SERVER || 'http://127.0.0.1:4318',
    user: args.user || process.env.COPAR_USER || process.env.RELAY_USER || userInfo().username,
    device: args.device || process.env.COPAR_DEVICE || process.env.RELAY_DEVICE || hostname(),
    projectRoot: args.project ? resolve(args.project) : '',
    space: args.space || args.name || process.env.COPAR_SPACE || process.env.RELAY_PROJECT || '',
    summary: args.summary || process.env.COPAR_SUMMARY || '',
    provider: args.provider || '',
    key: args.key || args.token || process.env.COPAR_KEY || process.env.COPAR_TOKEN || process.env.RELAY_TOKEN || '',
    stateFile: args.state || '',
    codexSQLite: Boolean(args.codexSQLite),
  };
  const seconds = Math.max(5, Number(args.interval || 60));
  const run = async () => {
    try {
      const s = await sync(opts);
      console.log(new Date().toISOString(), `[CoPar AI · ${opts.user}@${opts.device}]`, s);
      if (args.once && s.failed) process.exitCode = 1;
    } catch (e) {
      console.error(e.message);
      if (args.once) process.exitCode = 1;
    }
    if (!args.once) setTimeout(run, seconds * 1000);
  };
  await run();
}
