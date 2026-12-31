#!/usr/bin/env node
// CoPar AI 独立同步脚本（零第三方依赖，Node.js 18+ 直接运行）
// 固定全量扫描本机全部已支持客户端（Codex / Claude Code / WorkBuddy / Antigravity），自动提取真实对话标题与摘要、脱敏密钥后同步到 CoPar AI 服务端。
import { readFile, stat, writeFile, rename, readdir, mkdir, unlink } from 'node:fs/promises';
import { createReadStream, existsSync, watch as fsWatch } from 'node:fs';
import { createInterface } from 'node:readline';
import { resolve, relative, basename, extname, join, dirname, isAbsolute } from 'node:path';
import { homedir, hostname, tmpdir, userInfo } from 'node:os';
import { createHash } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const hash = (s) => createHash('sha256').update(s).digest('hex');
const MAX_LINE_BYTES = 4 * 1024 * 1024;
const MAX_TURN_CHARS = 16000;
const MAX_FILES_PER_SPACE = 200;
const DEFAULT_MAX_IMAGE_KB = 200;

export const VIDEO_EXTS = new Set([
  '.mp4', '.mov', '.avi', '.mkv', '.webm', '.flv', '.wmv', '.m4v', '.mpeg', '.mpg',
  '.3gp', '.3g2', '.rm', '.rmvb', '.vob', '.ogv', '.mts', '.m2ts', '.asf', '.f4v', '.mxf',
]);

export const RASTER_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.bmp', '.gif']);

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

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.hg', '.svn', '.next', '.nuxt', '.vite', '.cache', '.venv', 'venv',
  '__pycache__', 'dist', 'build', 'out', 'target', '.hyperframes', 'coverage', '.turbo',
  '.idea', '.vscode', 'Pods', 'DerivedData', '.gradle', '.system_generated', 'tmp', '.tmp',
  'verified-package', 'deps', 'locales',
]);

const SKIP_FILE_NAMES = new Set([
  '.ds_store', 'thumbs.db', 'package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb', 'cargo.lock', 'composer.lock',
]);

export function shouldSyncFile(filePath, size, maxFileBytes) {
  if (!size || size <= 0 || size > maxFileBytes) return false;
  const name = basename(filePath);
  const lower = name.toLowerCase();
  const ext = extname(lower);
  if (VIDEO_EXTS.has(ext)) return false;
  if (SKIP_FILE_NAMES.has(lower)) return false;
  if (lower === '.env' || lower.startsWith('.env.') || lower.endsWith('.env')) return false;
  if (/^id_(rsa|ed25519|ecdsa|dsa)(\.|$)/i.test(lower)) return false;
  if (!ext) return ALLOWED_NO_EXT_NAMES.has(lower);
  return ALLOWED_CONTEXT_EXTS.has(ext);
}

// 本地压缩大图至 <= maxImageBytes（默认 200KB），优先保持高分辨率与文字锐度，不影响 AI 读图
export async function compressImageIfNeeded(absPath, rawBuf, maxImageBytes = DEFAULT_MAX_IMAGE_KB * 1024) {
  const ext = extname(absPath).toLowerCase();
  if (!RASTER_IMAGE_EXTS.has(ext) || rawBuf.length <= maxImageBytes) {
    return { buf: rawBuf, mimeType: '', compressed: false };
  }
  const ladder = [
    [1920, 78],
    [1600, 72],
    [1440, 62],
    [1440, 55],
    [1280, 58],
    [1120, 52],
    [960, 48],
    [800, 42],
  ];
  const tmpOut = join(tmpdir(), `copar-img-${process.pid}-${hash(absPath).slice(0, 8)}.jpg`);
  let best = rawBuf;

  const tryEncode = (maxDim, quality) => {
    if (process.platform === 'darwin' && existsSync('/usr/bin/sips')) {
      execFileSync(
        '/usr/bin/sips',
        ['-Z', String(maxDim), '-s', 'format', 'jpeg', '-s', 'formatOptions', String(quality), absPath, '--out', tmpOut],
        { stdio: 'ignore', timeout: 15000 },
      );
      return true;
    }
    if (process.platform === 'win32') {
      const ps = [
        'Add-Type -AssemblyName System.Drawing;',
        `$src=[System.Drawing.Image]::FromFile(${JSON.stringify(absPath)});`,
        `$scale=[Math]::Min(1.0, ${maxDim} / [Math]::Max($src.Width, $src.Height));`,
        '$w=[Math]::Max(1,[int][Math]::Round($src.Width*$scale));',
        '$h=[Math]::Max(1,[int][Math]::Round($src.Height*$scale));',
        '$bmp=New-Object System.Drawing.Bitmap($w,$h);',
        '$g=[System.Drawing.Graphics]::FromImage($bmp);',
        '$g.InterpolationMode=[System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic;',
        '$g.Clear([System.Drawing.Color]::White);',
        '$g.DrawImage($src,0,0,$w,$h);',
        '$codec=[System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders()|Where-Object{$_.MimeType -eq "image/jpeg"}|Select-Object -First 1;',
        '$ep=New-Object System.Drawing.Imaging.EncoderParameters(1);',
        `$ep.Param[0]=New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]${quality});`,
        `$bmp.Save(${JSON.stringify(tmpOut)},$codec,$ep);`,
        '$g.Dispose();$bmp.Dispose();$src.Dispose();',
      ].join(' ');
      execFileSync('powershell', ['-NoProfile', '-Command', ps], { stdio: 'ignore', timeout: 20000 });
      return true;
    }
    // Linux: 优先尝试 magick / convert / ffmpeg
    for (const [cmd, args] of [
      ['magick', [absPath, '-resize', `${maxDim}x${maxDim}>`, '-background', 'white', '-alpha', 'remove', '-quality', String(quality), tmpOut]],
      ['convert', [absPath, '-resize', `${maxDim}x${maxDim}>`, '-background', 'white', '-alpha', 'remove', '-quality', String(quality), tmpOut]],
    ]) {
      try {
        execFileSync(cmd, args, { stdio: 'ignore', timeout: 15000 });
        return true;
      } catch {}
    }
    return false;
  };

  try {
    for (const [dim, q] of ladder) {
      let ok = false;
      try {
        ok = tryEncode(dim, q);
      } catch {
        ok = false;
      }
      if (!ok || !existsSync(tmpOut)) break;
      const outBuf = await readFile(tmpOut);
      if (outBuf.length > 0 && outBuf.length < best.length) best = outBuf;
      if (outBuf.length > 0 && outBuf.length <= maxImageBytes) {
        return { buf: outBuf, mimeType: 'image/jpeg', compressed: true };
      }
    }
  } finally {
    try {
      await unlink(tmpOut);
    } catch {}
  }
  return best !== rawBuf
    ? { buf: best, mimeType: 'image/jpeg', compressed: true }
    : { buf: rawBuf, mimeType: '', compressed: false };
}

async function walkProjectFiles(rootDir, maxFileBytes, out = [], dir = rootDir, depth = 0) {
  if (depth > 5 || !existsSync(dir)) return out;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.isSymbolicLink()) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name) || (e.name.startsWith('.') && e.name !== '.github')) continue;
      await walkProjectFiles(rootDir, maxFileBytes, out, full, depth + 1);
    } else if (e.isFile()) {
      try {
        const st = await stat(full);
        if (!shouldSyncFile(full, st.size, maxFileBytes)) continue;
        const relPath = relative(rootDir, full).replace(/\\/g, '/');
        out.push({ absPath: full, relPath, size: st.size, mtimeMs: st.mtimeMs });
      } catch {}
    }
  }
  return out;
}

export async function collectProjectFiles(projectDir, referencedPaths, maxFileBytes, home = homedir()) {
  const byRel = new Map();
  if (projectDir && !isGenericDir(projectDir, home) && existsSync(projectDir)) {
    const found = await walkProjectFiles(projectDir, maxFileBytes);
    found.sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const item of found.slice(0, MAX_FILES_PER_SPACE)) {
      byRel.set(item.relPath, item);
    }
  }
  for (const ref of referencedPaths || []) {
    if (typeof ref !== 'string' || !isAbsolute(ref) || !existsSync(ref)) continue;
    if (projectDir && ref.startsWith(projectDir + '/')) continue;
    if (/[\\/](?:\.codex|\.claude|\.ssh|\.aws|\.gnupg)[\\/]/i.test(ref)) continue;
    try {
      const st = await stat(ref);
      if (!st.isFile() || !shouldSyncFile(ref, st.size, maxFileBytes)) continue;
      const relPath = 'attachments/' + basename(ref);
      if (!byRel.has(relPath)) {
        byRel.set(relPath, { absPath: ref, relPath, size: st.size, mtimeMs: st.mtimeMs });
      }
    } catch {}
  }
  return [...byRel.values()];
}

async function syncSpaceFiles({ server, key, device, space, projectDir, referencedPaths, maxFileBytes, maxImageBytes, cache, home }) {
  const items = await collectProjectFiles(projectDir, referencedPaths, maxFileBytes, home);
  if (!items.length) return { uploaded: 0, unchanged: 0, failed: 0 };

  const candidates = [];
  let unchanged = 0;
  for (const item of items) {
    const ckey = 'file:' + hash(server + '|' + key.slice(0, 12) + '|' + device + '|' + space + '|' + item.relPath).slice(0, 24);
    const stamp = `${item.size}:${Math.floor(item.mtimeMs)}:${maxFileBytes}:${maxImageBytes}:f2`;
    if (cache[ckey] === stamp) {
      unchanged++;
      continue;
    }
    try {
      const rawBuf = await readFile(item.absPath);
      const { buf, mimeType } = await compressImageIfNeeded(item.absPath, rawBuf, maxImageBytes);
      const sha256 = createHash('sha256').update(buf).digest('hex');
      candidates.push({ ...item, buf, size: buf.length, mimeType, sha256, ckey, stamp });
    } catch {}
  }
  if (!candidates.length) return { uploaded: 0, unchanged, failed: 0 };

  let missingSet = new Set(candidates.map((c) => c.relPath));
  try {
    const chk = await fetch(server + '/api/files/check', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({
        space,
        device,
        items: candidates.map((c) => ({
          relPath: c.relPath,
          sha256: c.sha256,
          size: c.size,
          mimeType: c.mimeType || '',
          updatedAt: Math.floor(c.mtimeMs),
        })),
      }),
      signal: AbortSignal.timeout(30000),
    });
    if (chk.ok) {
      const data = await chk.json();
      if (Array.isArray(data.missing)) missingSet = new Set(data.missing);
    }
  } catch {}

  let uploaded = 0;
  let failed = 0;
  const toUpload = [];
  for (const c of candidates) {
    if (!missingSet.has(c.relPath)) {
      cache[c.ckey] = c.stamp;
      unchanged++;
    } else {
      toUpload.push(c);
    }
  }

  // 4 路并发上传，首轮同步提速 4 倍
  let cursor = 0;
  const worker = async () => {
    while (cursor < toUpload.length) {
      const c = toUpload[cursor++];
      try {
        const qs = new URLSearchParams({
          space,
          path: c.relPath,
          device,
          mtime: String(Math.floor(c.mtimeMs)),
        });
        const r = await fetch(server + '/api/files/upload?' + qs.toString(), {
          method: 'POST',
          headers: {
            'content-type': c.mimeType || 'application/octet-stream',
            authorization: 'Bearer ' + key,
          },
          body: c.buf,
          signal: AbortSignal.timeout(60000),
        });
        if (!r.ok) {
          if (r.status === 413 || r.status === 415) {
            cache[c.ckey] = c.stamp;
            continue;
          }
          const err = await r.json().catch(() => ({}));
          throw new Error(err.error || 'HTTP ' + r.status);
        }
        cache[c.ckey] = c.stamp;
        uploaded++;
      } catch (e) {
        failed++;
        console.error('文件同步失败:', c.relPath, e.message);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, toUpload.length) }, () => worker()));
  return { uploaded, unchanged, failed };
}

export function redactSecrets(text) {
  let s = String(text || '');
  s = s.replace(/-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g, '[REDACTED_PRIVATE_KEY]');
  s = s.replace(/\b(cpk_[A-Za-z0-9_-]{12,}|sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9_]{20,}|AIza[0-9A-Za-z_-]{30,}|xox[baprs]-[A-Za-z0-9-]{16,})\b/g, '[REDACTED]');
  s = s.replace(/(Authorization\s*:\s*Bearer\s+)[^\s"'`]+/gi, '$1[REDACTED]');
  s = s.replace(/([?&](?:key|token|api_key|apikey)=)[^&\s"'`]+/gi, '$1[REDACTED]');
  return s;
}

export function cleanUserMessage(text) {
  let s = String(text || '').trim();
  if (!s) return '';
  // 剥离 Codex 图片/文件附件自动包装头，只保留真实 ## My request: 内容
  if (/^#\s*Files mentioned by the user:/i.test(s)) {
    const m = s.match(/##\s*My request:\s*([\s\S]*)$/i);
    s = m ? m[1].trim() : s.replace(/^#\s*Files mentioned by the user:[\s\S]*?(?:\n\n|$)/i, '').trim();
  }
  // 剥离 Codex 内部 XML 标签与上下文注入块
  s = s.replace(/<external_codex_[^>]*>[\s\S]*?(?:<\/external_codex_[^>]*>|(?=\n\n)|$)/gi, ' ');
  s = s.replace(/<sendusermessagequestionreply>[\s\S]*?(?:<\/sendusermessagequestionreply>|$)/gi, ' ');
  s = s.replace(/<image\b[^>]*>/gi, ' ');
  s = s.replace(/<environment_context>[\s\S]*?<\/environment_context>/gi, ' ');
  s = s.replace(/<INSTRUCTIONS>[\s\S]*?<\/INSTRUCTIONS>/gi, ' ');
  s = s.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/gi, ' ');
  s = s.replace(/^\s*\{"page_id"\s*:[\s\S]*?\}\s*/i, ' ');
  return s.trim();
}

function cleanLineForSummary(text) {
  let s = cleanUserMessage(text);
  s = s.replace(/```[\s\S]*?```/g, ' ');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, (_, label, url) => (label === url ? '' : label));
  s = s.replace(/(?:https?|codex):\/\/\S+/g, '');
  s = s.replace(/(?:\/Users\/|\/home\/|[A-Za-z]:\\)[^\s"'`<>，。！？；：]+/g, '');
  s = s.replace(/^\s*(?:[#>*\-`]+\s*|\d+[.)、]\s+)/gm, '');
  s = s.replace(/[*_`[\]]/g, '');
  s = s.replace(/^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}(?::\d{2})?\s*/, '');
  s = s.replace(/^:\d{2}:\d{2}\s*/, '');
  s = s.replace(/\s+/g, ' ').trim();
  return s;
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

function collectToolActions(obj, out, pathsOut) {
  if (!obj || typeof obj !== 'object') return;
  for (const k of ['path', 'Path', 'file_path', 'filePath', 'target_file', 'TargetFile', 'cwd', 'Cwd']) {
    if (typeof obj[k] === 'string' && obj[k].trim()) {
      addPathAction(obj[k], out);
      if (pathsOut && isAbsolute(obj[k])) pathsOut.push(obj[k]);
    }
  }
  for (const k of ['url', 'Url', 'URL']) {
    if (typeof obj[k] === 'string') collectEntities(obj[k], out);
  }
}

function textFromContent(content) {
  if (typeof content === 'string') return content.trim();
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const b of content) {
    if (!b || typeof b !== 'object') continue;
    if (['text', 'input_text', 'output_text'].includes(b.type) && typeof b.text === 'string' && b.text.trim()) {
      parts.push(b.text.trim());
    }
  }
  return parts.join('\n').trim();
}

function extractAntigravityUser(content) {
  const raw = String(content || '');
  const m = raw.match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
  return cleanUserMessage(m ? m[1] : raw.split('<ADDITIONAL_METADATA>')[0]);
}

function parseTs(v) {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v < 1e12 ? v * 1000 : v;
  if (typeof v === 'string' && v) {
    const n = Date.parse(v);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 0;
}

function isGenericDir(p, home) {
  if (!p) return true;
  const norm = resolve(p);
  if (norm === '/' || norm === home || norm === '/tmp' || norm === '/private/tmp') return true;
  if (/[\\/](?:\.codex|\.claude|\.gemini|\.workbuddy|\.dsh)(?:[\\/]|$)/.test(norm)) return true;
  const b = basename(norm).toLowerCase();
  return ['desktop', 'documents', 'downloads', 'users', 'home', 'scratch'].includes(b);
}

export function isAutoChatDir(p) {
  if (!p) return true;
  // Codex 桌面端自动创建的日期临时目录：~/Documents/Codex/YYYY-MM-DD/<slug>
  if (/[\\/]Documents[\\/]Codex[\\/]\d{4}-\d{2}-\d{2}(?:[\\/]|$)/i.test(p)) return true;
  const base = basename(p).trim();
  const lower = base.toLowerCase();
  if (!base || base.length <= 3) return true;
  if (/^\d+$/.test(base)) return true;
  if (/^(new-chat|claudework-import|https?-|searched-|tmp-|chat-|session-)/i.test(lower)) return true;
  if (base.length >= 20 && (base.match(/-/g) || []).length >= 4 && !/[\u3400-\u9fff]/.test(base)) return true;
  return false;
}

function inferProjectDir(candidates, home) {
  const counts = new Map();
  for (const raw of candidates) {
    if (typeof raw !== 'string' || !isAbsolute(raw)) continue;
    let d = raw;
    try {
      if (existsSync(d) && !basename(d).startsWith('.') && basename(d).includes('.')) d = dirname(d);
    } catch {}
    if (isGenericDir(d, home)) continue;
    counts.set(d, (counts.get(d) || 0) + 1);
  }
  let best = '';
  let bestN = 0;
  for (const [d, n] of counts) {
    if (n > bestN) {
      best = d;
      bestN = n;
    }
  }
  return best;
}

function pickBestSentence(text, maxLen = 70) {
  const rawLines = String(text || '')
    .replace(/```[\s\S]*?```/g, '\n')
    .split(/\r?\n/)
    .map((l) => cleanLineForSummary(l))
    .filter((l) => l.length >= 6);
  const skipRe = /^(好的|收到|明白|了解|没问题|当然|可以|让我|我来|下面|以下|已收到|请稍等|ok|sure|got it)/i;
  for (const l of rawLines) {
    if (skipRe.test(l) && l.length < 18) continue;
    if (/^(用户|助手)\s*·/.test(l)) continue;
    const firstSent = l.split(/[。！？!?\n]/)[0].trim();
    const picked = firstSent.length >= 6 ? firstSent : l;
    return picked.length > maxLen ? picked.slice(0, maxLen) + '…' : picked;
  }
  return '';
}

export function summarizeConversation(turns, title = '', actions = []) {
  const userReqs = [];
  const assistantReplies = [];
  for (const t of turns || []) {
    const body = String(t.body || '');
    const splitIdx = body.indexOf('\n\n助手 · ');
    const uPart = (splitIdx >= 0 ? body.slice(0, splitIdx) : body).replace(/^用户 · /, '');
    const aPart = splitIdx >= 0 ? body.slice(splitIdx + 7) : '';
    const uClean = cleanLineForSummary(uPart);
    if (uClean.length >= 4) userReqs.push(uClean);
    if (aPart.trim()) assistantReplies.push(aPart);
  }

  const firstTopic = pickBestSentence(userReqs[0] || title, 52);
  const lastOutcome = pickBestSentence(assistantReplies[assistantReplies.length - 1] || '', 62);
  const cleanTitle = cleanLineForSummary(title);

  const parts = [];
  if (firstTopic && firstTopic !== cleanTitle) {
    parts.push(firstTopic);
  } else if (userReqs.length > 1) {
    const secondTopic = pickBestSentence(userReqs[userReqs.length - 1], 48);
    if (secondTopic && secondTopic !== cleanTitle) parts.push(secondTopic);
  }
  if (lastOutcome && !parts.some((p) => p.includes(lastOutcome.slice(0, 12)))) {
    parts.push('进展：' + lastOutcome);
  }
  if (!parts.length && firstTopic) parts.push(firstTopic);
  if (!parts.length && cleanTitle) parts.push(cleanTitle);

  const joined = parts.join('；').slice(0, 130);
  if (joined) return joined;
  if (actions?.length) return '涉及：' + actions.slice(0, 4).join('、');
  return '';
}

async function deriveProjectSummary(root, turns, title, actions) {
  // 只有真实代码/文档工作区目录才读取 README.md，避免 Codex 临时目录里的无关文件干扰
  if (root && !isAutoChatDir(root) && existsSync(root)) {
    const cleanMd = (raw) => {
      const lines = String(raw || '')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.startsWith('```') && !l.startsWith('![') && !l.startsWith('---') && !l.startsWith('|'));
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
    for (const name of ['README.md', 'readme.md']) {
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
  }
  return summarizeConversation(turns, title, actions);
}

export async function loadCodexThreadMeta(codexHome) {
  const names = new Map();
  const skipIds = new Set();
  if (!codexHome || !existsSync(codexHome)) return { names, skipIds };

  // 1. 优先读 session_index.jsonl（纯文本，兼容所有 Node 版本）
  const indexFile = join(codexHome, 'session_index.jsonl');
  if (existsSync(indexFile)) {
    try {
      const raw = await readFile(indexFile, 'utf8');
      for (const line of raw.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          const j = JSON.parse(line);
          if (j.id && typeof j.thread_name === 'string' && j.thread_name.trim()) {
            const tn = j.thread_name.trim();
            if (tn === 'Guardian review') skipIds.add(j.id);
            else names.set(j.id, tn);
          }
        } catch {}
      }
    } catch {}
  }

  // 2. 在 Node 22+ 上补充读取 state_*.sqlite 中的 threads.name（补齐未写入 session_index 的历史标题并过滤 Guardian review）
  try {
    const entries = await readdir(codexHome);
    const stateDb = entries
      .filter((f) => /^state_\d+\.sqlite$/.test(f))
      .sort()
      .pop();
    if (stateDb) {
      const { DatabaseSync } = await import('node:sqlite');
      const db = new DatabaseSync(join(codexHome, stateDb), { open: true, readOnly: true });
      try {
        for (const r of db.prepare('SELECT id, name, source FROM threads').all()) {
          if (!r.id) continue;
          const nm = typeof r.name === 'string' ? r.name.trim() : '';
          if (nm === 'Guardian review' || (typeof r.source === 'string' && r.source.includes('subagent'))) {
            skipIds.add(r.id);
            continue;
          }
          if (nm && !names.has(r.id)) names.set(r.id, nm);
        }
      } finally {
        db.close();
      }
    }
  } catch {}

  return { names, skipIds };
}

const ZSTD_MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

export function decompressZstdFrames(buf) {
  if (!buf?.length) return '';
  if (typeof zlib.zstdDecompressSync === 'function') {
    const offsets = [];
    let pos = 0;
    while ((pos = buf.indexOf(ZSTD_MAGIC, pos)) !== -1) {
      offsets.push(pos);
      pos += 4;
    }
    if (!offsets.length) return '';
    const chunks = [];
    let i = 0;
    while (i < offsets.length) {
      let decoded = false;
      for (let j = i + 1; j <= offsets.length; j++) {
        const end = j < offsets.length ? offsets[j] : buf.length;
        try {
          chunks.push(zlib.zstdDecompressSync(buf.subarray(offsets[i], end)).toString('utf8'));
          i = j;
          decoded = true;
          break;
        } catch {}
      }
      if (!decoded) i++;
    }
    return chunks.join('');
  }
  try {
    return execFileSync('zstd', ['-dc'], { input: buf, maxBuffer: 64 * 1024 * 1024 }).toString('utf8');
  } catch {
    return '';
  }
}

export async function parseSessionFile(provider, file, home = homedir(), codexMeta = null) {
  let lineIterable;
  if (file.endsWith('.zstd') || file.endsWith('.zst')) {
    const raw = await readFile(file);
    const decoded = decompressZstdFrames(raw);
    if (!decoded) return null;
    lineIterable = decoded.split(/\r?\n/);
  } else {
    lineIterable = createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
  }
  const turns = [];
  const actions = new Set();
  const cwdCandidates = [];
  let title = '';
  let threadId = '';
  let isSubagent = false;
  let current = null;

  const fnameUuid = basename(file).match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i);
  if (fnameUuid) threadId = fnameUuid[1];

  for await (const line of lineIterable) {
    if (!line.trim()) continue;
    if (line.length > MAX_LINE_BYTES) continue;
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      continue;
    }

    if (r.type === 'session_meta' && r.payload) {
      if (typeof r.payload.id === 'string' && r.payload.id) threadId = r.payload.id;
      if (r.payload.source && typeof r.payload.source === 'object' && r.payload.source.subagent) {
        isSubagent = true;
      }
    }
    if (typeof r.cwd === 'string' && r.cwd) cwdCandidates.push(r.cwd);
    if (typeof r.payload?.cwd === 'string' && r.payload.cwd) cwdCandidates.push(r.payload.cwd);
    if (!title && typeof r.summary === 'string' && r.summary.trim()) title = r.summary.trim();
    if (!title && typeof r.customTitle === 'string' && r.customTitle.trim()) title = r.customTitle.trim();
    if (!title && typeof r.payload?.title === 'string' && r.payload.title.trim()) title = r.payload.title.trim();

    if (provider === 'codex') {
      if (r.type === 'response_item' && r.payload?.type === 'function_call') {
        try {
          const parsed = typeof r.payload.arguments === 'string' ? JSON.parse(r.payload.arguments) : r.payload.arguments;
          collectToolActions(parsed, actions, cwdCandidates);
        } catch {}
        continue;
      }
      if (r.type === 'response_item' && r.payload?.type === 'message' && (!r.payload.recipient || r.payload.recipient === 'all')) {
        const role = r.payload.role;
        if (!['user', 'assistant'].includes(role)) continue;
        const rawText = textFromContent(r.payload.content);
        const text = redactSecrets(role === 'user' ? cleanUserMessage(rawText) : rawText);
        if (!text || text.startsWith('# AGENTS.md') || text.startsWith('<environment_context>')) continue;
        const when = parseTs(r.timestamp);
        if (role === 'user') {
          const ta = new Set();
          collectEntities(text, ta);
          current = { when, body: '用户 · ' + slimText(text), actions: ta };
          turns.push(current);
        } else if (current) {
          collectEntities(text, current.actions);
          current.body = slimText(current.body + '\n\n助手 · ' + text);
        }
      }
    } else if (provider === 'claude') {
      if (!['user', 'assistant'].includes(r.type) || r.isMeta || r.isSidechain || r.isCompactSummary) continue;
      const msg = r.message;
      if (msg && Array.isArray(msg.content)) {
        for (const b of msg.content) {
          if (b?.type === 'tool_use') collectToolActions(b.input, actions, cwdCandidates);
        }
      }
      const rawText = textFromContent(msg?.content);
      const text = redactSecrets(r.type === 'user' ? cleanUserMessage(rawText) : rawText);
      if (!text) continue;
      const when = parseTs(r.timestamp);
      if (r.type === 'user') {
        const ta = new Set();
        collectEntities(text, ta);
        current = { when, body: '用户 · ' + slimText(text), actions: ta };
        turns.push(current);
      } else if (current) {
        collectEntities(text, current.actions);
        current.body = slimText(current.body + '\n\n助手 · ' + text);
      }
    } else if (provider === 'workbuddy') {
      if (r.type !== 'message' || !['user', 'assistant'].includes(r.role)) continue;
      const items = Array.isArray(r.content) ? r.content : typeof r.content === 'string' ? [{ type: 'text', text: r.content }] : [];
      for (const b of items) {
        if (b?.type === 'tool_use' || b?.type === 'function_call') {
          collectToolActions(b.input || b.arguments, current ? current.actions : actions, cwdCandidates);
        }
      }
      const rawText = textFromContent(items);
      const text = redactSecrets(r.role === 'user' ? cleanUserMessage(rawText) : rawText);
      if (!text) continue;
      const when = parseTs(r.timestamp);
      if (r.role === 'user') {
        const ta = new Set();
        collectEntities(text, ta);
        current = { when, body: '用户 · ' + slimText(text), actions: ta };
        turns.push(current);
      } else if (current) {
        collectEntities(text, current.actions);
        current.body = slimText(current.body + '\n\n助手 · ' + text);
      }
    } else if (provider === 'antigravity') {
      if (r.type === 'USER_INPUT' && r.source === 'USER_EXPLICIT') {
        const text = redactSecrets(extractAntigravityUser(r.content));
        if (!text) continue;
        const ta = new Set();
        collectEntities(text, ta);
        current = { when: parseTs(r.created_at), body: '用户 · ' + slimText(text), actions: ta };
        turns.push(current);
      } else if (r.type === 'PLANNER_RESPONSE') {
        if (Array.isArray(r.tool_calls)) {
          for (const tc of r.tool_calls) {
            collectToolActions(tc.arguments || tc.args || tc, current ? current.actions : actions, cwdCandidates);
          }
        }
        if (typeof r.content === 'string' && r.content.trim() && current) {
          const reply = redactSecrets(r.content.trim());
          collectEntities(reply, current.actions);
          current.body = slimText(current.body + '\n\n助手 · ' + reply);
        }
      }
    } else if (provider === 'dsh') {
      if (r.type === 'session') {
        if (Number(r.delegationDepth || 0) > 0) isSubagent = true;
        if (typeof r.cwd === 'string' && r.cwd) cwdCandidates.push(r.cwd);
      } else if (r.type === 'session/title' && typeof r.data?.title === 'string' && r.data.title.trim()) {
        title = r.data.title.trim();
      } else if (r.type === 'tool/call' && r.data) {
        try {
          const parsedArgs =
            typeof r.data.arguments === 'string' ? JSON.parse(r.data.arguments) : r.data.arguments;
          collectToolActions(parsedArgs, current ? current.actions : actions, cwdCandidates);
        } catch {}
      } else if (r.type === 'user/message' && r.data) {
        const srcKind = r.data.source?.kind;
        if (srcKind && srcKind !== 'user') continue;
        const items = Array.isArray(r.data.content) ? r.data.content : [];
        const rawText = items
          .filter((x) => x && x.type === 'text' && typeof x.text === 'string')
          .map((x) => x.text)
          .join('\n')
          .trim();
        const text = redactSecrets(cleanUserMessage(rawText));
        if (!text) continue;
        const ta = new Set();
        collectEntities(text, ta);
        current = { when: parseTs(r.time), body: '用户 · ' + slimText(text), actions: ta };
        turns.push(current);
      } else if (r.type === 'assistant/message' && r.data?.message && current) {
        const items = Array.isArray(r.data.message.content) ? r.data.message.content : [];
        const rawText = items
          .filter((x) => x && x.type === 'text' && typeof x.text === 'string')
          .map((x) => x.text)
          .join('\n')
          .trim();
        const reply = redactSecrets(rawText);
        if (!reply) continue;
        collectEntities(reply, current.actions);
        current.body = slimText(current.body + '\n\n助手 · ' + reply);
      }
    }
  }

  if (isSubagent || (threadId && codexMeta?.skipIds?.has(threadId))) return null;
  if (!turns.length) return null;

  const indexedName = threadId ? codexMeta?.names?.get(threadId) || '' : '';
  const finalTitle = cleanLineForSummary(indexedName || title).slice(0, 60);

  const finalTurns = turns.map((t) => {
    const list = [...t.actions].slice(0, 10);
    for (const a of list) actions.add(a);
    return { when: t.when, body: slimText(t.body), actions: list };
  });
  const projectDir = inferProjectDir(cwdCandidates, home);
  const referencedFiles = [...new Set(cwdCandidates.filter((p) => typeof p === 'string' && isAbsolute(p) && extname(p)))];
  return { title: finalTitle, projectDir, referencedFiles, actions: [...actions].slice(0, 16), turns: finalTurns };
}

async function walkJsonl(dir, out = [], depth = 0) {
  if (depth > 5 || !existsSync(dir)) return out;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) await walkJsonl(full, out, depth + 1);
    else if (e.isFile() && e.name.endsWith('.jsonl')) out.push(full);
  }
  return out;
}

export function isCompleteTurn(t) {
  const body = String(t?.body || '');
  const idx = body.indexOf('\n\n助手 · ');
  if (idx < 0) return false;
  const userPart = body.slice(0, idx).replace(/^用户 · /, '').trim();
  const assistantPart = body.slice(idx + '\n\n助手 · '.length).trim();
  return userPart.length > 0 && assistantPart.length > 0;
}

async function walkDshSessions(dir, out = [], depth = 0) {
  if (depth > 5 || !existsSync(dir)) return out;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) await walkDshSessions(full, out, depth + 1);
    else if (
      e.isFile() &&
      (e.name.endsWith('.jsonl.zstd') || e.name.endsWith('.jsonl.zst') || e.name.endsWith('.jsonl'))
    ) {
      out.push(full);
    }
  }
  return out;
}

function getWatchRoots(env = process.env) {
  const home = env.HOME || env.USERPROFILE || homedir();
  return [
    ['codex', join(env.CODEX_HOME || join(home, '.codex'), 'sessions')],
    ['claude', join(env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'projects')],
    ['workbuddy', env.WORKBUDDY_HOME || join(home, '.workbuddy', 'projects')],
    ['antigravity', env.ANTIGRAVITY_HOME || join(home, '.gemini', 'antigravity', 'brain')],
    ['dsh', join(env.DSH_HOME || join(home, '.dsh'), 'sessions')],
  ];
}

async function discoverAll(env) {
  const out = [];
  for (const [provider, dir] of getWatchRoots(env)) {
    if (provider === 'antigravity') {
      if (existsSync(dir)) {
        try {
          for (const e of await readdir(dir, { withFileTypes: true })) {
            if (!e.isDirectory()) continue;
            const f = join(dir, e.name, '.system_generated', 'logs', 'transcript.jsonl');
            if (existsSync(f)) out.push(['antigravity', f]);
          }
        } catch {}
      }
    } else if (provider === 'dsh') {
      for (const f of await walkDshSessions(dir)) out.push(['dsh', f]);
    } else {
      for (const f of await walkJsonl(dir)) out.push([provider, f]);
    }
  }
  return out;
}

export function inferSpaceName(provider, file, projectDir, title, turns) {
  // 真实项目仓库目录（非 Codex 自动临时目录、非乱码短词）：直接用项目目录名聚合多会话
  if (projectDir && !isAutoChatDir(projectDir)) {
    return basename(projectDir).slice(0, 60);
  }
  // 临时对话目录 / 非代码仓库：优先取真实对话标题（如 session_index.jsonl 的 thread_name）
  const cleanTitle = cleanLineForSummary(title);
  if (cleanTitle.length >= 2) {
    return cleanTitle.length > 28 ? cleanTitle.slice(0, 28) + '…' : cleanTitle;
  }
  // 其次从首条清洗后的用户诉求提炼标题
  const firstUser = turns?.[0]?.body?.replace(/^用户 · /, '').split('\n\n助手 · ')[0] || '';
  const fromPrompt = pickBestSentence(firstUser, 24);
  if (fromPrompt.length >= 2) return fromPrompt;

  if (provider === 'claude' || provider === 'workbuddy') {
    const parent = basename(dirname(file));
    if (parent && parent !== 'projects' && !/^[0-9a-f-]{16,}$/i.test(parent)) {
      const cleaned = parent.split(/[-_]/).filter(Boolean).slice(-2).join('-');
      if (cleaned && !isAutoChatDir('/' + cleaned)) return cleaned.slice(0, 60);
    }
  }
  return provider + '-对话';
}

export function configPath(env = process.env) {
  const home = env.HOME || env.USERPROFILE || homedir();
  return join(home, '.copar-sync-config.json');
}

export async function loadSavedConfig(env = process.env) {
  try {
    return JSON.parse(await readFile(configPath(env), 'utf8'));
  } catch {
    return {};
  }
}

export async function discoverKeyFromMcpConfigs(env = process.env) {
  const home = env.HOME || env.USERPROFILE || homedir();
  const candidates = [
    join(env.CODEX_HOME || join(home, '.codex'), 'config.toml'),
    join(home, '.gemini', 'config', 'mcp_config.json'),
    join(home, '.workbuddy', 'mcp.json'),
    join(home, '.claude.json'),
    join(home, '.claude', 'settings.json'),
    join(home, '.cursor', 'mcp.json'),
    join(home, '.dsh', 'profiles', 'desktop', 'cordis.patch.yml'),
    join(home, '.dsh', 'profiles', 'tui', 'cordis.patch.yml'),
    join(home, '.dsh', 'profiles', 'web', 'cordis.patch.yml'),
  ];
  for (const file of candidates) {
    if (!existsSync(file)) continue;
    try {
      const txt = await readFile(file, 'utf8');
      if (!/copar|\/relay\/mcp/i.test(txt)) continue;
      const m = txt.match(/\b(cpk_[A-Za-z0-9_-]{12,})\b/);
      if (m) {
        const before = txt.slice(0, m.index);
        const matches = [...before.matchAll(/(https?:\/\/[^\s"'`]+?)\/mcp(?:\b|\?)/g)];
        const closest = matches.length ? matches[matches.length - 1][1] : '';
        return { key: m[1], server: closest };
      }
    } catch {}
  }
  return { key: '', server: '' };
}

export async function saveConfig(cfg, env = process.env) {
  const file = configPath(env);
  const clean = {
    server: String(cfg.server || '').replace(/\/$/, ''),
    key: String(cfg.key || '').trim(),
    device: String(cfg.device || hostname()),
    days: Number.isFinite(Number(cfg.days)) && Number(cfg.days) > 0 ? Number(cfg.days) : 7,
  };
  await writeFile(file, JSON.stringify(clean, null, 2) + '\n', { mode: 0o600 });
  return file;
}

export async function installAutoSync(scriptFile, env = process.env) {
  const actualEnv = typeof env === 'object' && env ? env : process.env;
  const home = actualEnv.HOME || actualEnv.USERPROFILE || homedir();
  const nodeBin = process.execPath;
  const logFile = join(home, '.copar-sync.log');

  if (process.platform === 'darwin') {
    const agentsDir = join(home, 'Library', 'LaunchAgents');
    await mkdir(agentsDir, { recursive: true });
    const plistPath = join(agentsDir, 'ai.copar.sync.plist');
    const esc = (s) =>
      String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const plist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>ai.copar.sync</string>
  <key>ProgramArguments</key>
  <array>
    <string>${esc(nodeBin)}</string>
    <string>${esc(scriptFile)}</string>
    <string>--watch</string>
  </array>
  <key>KeepAlive</key><true/>
  <key>RunAtLoad</key><true/>
  <key>ThrottleInterval</key><integer>5</integer>
  <key>StandardOutPath</key><string>${esc(logFile)}</string>
  <key>StandardErrorPath</key><string>${esc(logFile)}</string>
</dict>
</plist>
`;
    await writeFile(plistPath, plist, 'utf8');
    const uid = typeof process.getuid === 'function' ? String(process.getuid()) : '';
    try {
      if (uid) execFileSync('launchctl', ['bootout', `gui/${uid}/ai.copar.sync`], { stdio: 'ignore' });
    } catch {}
    try {
      if (uid) execFileSync('launchctl', ['bootstrap', `gui/${uid}`, plistPath], { stdio: 'ignore' });
      else execFileSync('launchctl', ['load', '-w', plistPath], { stdio: 'ignore' });
      return { ok: true, method: 'launchd', detail: plistPath };
    } catch {
      try {
        execFileSync('launchctl', ['load', '-w', plistPath], { stdio: 'ignore' });
        return { ok: true, method: 'launchd', detail: plistPath };
      } catch (e) {
        return { ok: false, method: 'launchd', detail: e.message };
      }
    }
  }

  if (process.platform === 'win32') {
    try {
      try {
        execFileSync('schtasks', ['/Delete', '/F', '/TN', 'CoParAISync'], { stdio: 'ignore' });
      } catch {}
      execFileSync(
        'schtasks',
        ['/Create', '/F', '/SC', 'ONLOGON', '/TN', 'CoParAISync', '/TR', `"${nodeBin}" "${scriptFile}" --watch`],
        { stdio: 'ignore' },
      );
      try {
        const child = spawn(nodeBin, [scriptFile, '--watch'], {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
        });
        child.unref();
      } catch {}
      return { ok: true, method: 'schtasks', detail: 'CoParAISync (实时监听完整问答)' };
    } catch (e) {
      return { ok: false, method: 'schtasks', detail: e.message };
    }
  }

  const line = `@reboot "${nodeBin}" "${scriptFile}" --watch >> "${logFile}" 2>&1 # copar-ai-sync`;
  try {
    let existing = '';
    try {
      existing = execFileSync('crontab', ['-l'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {}
    const filtered = existing
      .split(/\r?\n/)
      .filter((l) => l.trim() && !l.includes('# copar-ai-sync'));
    filtered.push(line);
    execFileSync('crontab', ['-'], { input: filtered.join('\n') + '\n', stdio: ['pipe', 'ignore', 'ignore'] });
    try {
      const child = spawn(nodeBin, [scriptFile, '--watch'], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
    } catch {}
    return { ok: true, method: 'daemon', detail: '开机自启 + 后台实时监听' };
  } catch (e) {
    return { ok: false, method: 'daemon', detail: e.message };
  }
}

function classifyProjectOnSync(space, summary, turns, actions, hasFiles) {
  const name = String(space || '').trim();
  const count = Array.isArray(turns) ? turns.length : Number(turns || 0);
  const noisy =
    /^(new[-_ ]?chat(-\d+)?|claudework[-_ ]?import[-_ ]?\d*|searched[-_ ]?github.*|https?[-_ ].*|o|di|go|win|gei|wifi|tmp|temp|test|\d{1,4})$/i.test(
      name,
    ) || name.length <= 2;
  const isCore = Boolean(hasFiles) || (!noisy && count >= 6) || count >= 18 || (!noisy && count >= 4 && (actions?.length || 0) >= 2);
  const blob = `${name} ${summary || ''} ${(actions || []).join(' ')}`.toLowerCase();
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
}

export async function syncRecent(opts = {}, env = process.env) {
  const saved = await loadSavedConfig(env);
  const discoveredCfg = !opts.key && !saved.key ? await discoverKeyFromMcpConfigs(env) : { key: '', server: '' };
  const server = String(opts.server || saved.server || discoveredCfg.server || '').replace(/\/$/, '');
  const key = String(opts.key || saved.key || discoveredCfg.key || '').trim();
  if (!server || !key) throw new Error('请先配置服务地址与个人密钥（--server 与 --key）');
  if (!saved.key && key && server) {
    try {
      await saveConfig({ server, key, device: opts.device || hostname(), days: 7 }, env);
    } catch {}
  }

  const explicitDays = opts.days !== undefined && opts.days !== '';
  const days = explicitDays ? Number(opts.days) : Number(saved.days || 7);
  const cutoff = days > 0 ? Date.now() - days * 86400_000 : 0;
  const device = opts.device || saved.device || hostname();
  const home = env.HOME || env.USERPROFILE || homedir();
  const stateFile = opts.stateFile || join(home, '.copar-sync-state.json');

  let cache = {};
  try {
    cache = JSON.parse(await readFile(stateFile, 'utf8'));
  } catch {}

  const codexHome = env.CODEX_HOME || join(home, '.codex');
  const codexMeta = await loadCodexThreadMeta(codexHome);
  const discovered = await discoverAll(env);
  let serverMaxMb = 20;
  try {
    const infoRes = await fetch(server + '/api/info', { signal: AbortSignal.timeout(8000) });
    if (infoRes.ok) {
      const infoJson = await infoRes.json();
      if (Number(infoJson.maxFileMb) > 0) serverMaxMb = Number(infoJson.maxFileMb);
    }
  } catch {}
  const maxFileMb = Math.min(20, Math.max(1, Number(opts.maxFileMb || serverMaxMb || 20) || 20));
  const maxFileBytes = maxFileMb * 1024 * 1024;
  const maxImageKb = Math.min(DEFAULT_MAX_IMAGE_KB, Math.max(40, Number(opts.maxImageKb || DEFAULT_MAX_IMAGE_KB) || DEFAULT_MAX_IMAGE_KB));
  const maxImageBytes = maxImageKb * 1024;

  const stats = { changed: 0, unchanged: 0, skipped: 0, failed: 0, filesUploaded: 0, filesUnchanged: 0, spaces: new Set() };
  const spaceFileTargets = new Map();

  for (const [provider, file] of discovered) {
    try {
      const st = await stat(file);
      if (cutoff > 0 && st.mtimeMs < cutoff) continue;
      if (st.size === 0) continue;

      const src = hash(device + '|' + provider + '|' + file).slice(0, 24);
      const stamp = hash(JSON.stringify([server, key.slice(0, 12), device, st.size, st.mtimeMs, 'v9']));
      const metaCacheKey = 'meta:' + src;
      if (cache[src] === stamp) {
        stats.unchanged++;
        const cachedMeta = cache[metaCacheKey];
        if (cachedMeta?.space && (cachedMeta.projectDir || cachedMeta.referencedFiles?.length)) {
          const prev = spaceFileTargets.get(cachedMeta.space) || { projectDir: '', referencedFiles: new Set() };
          if (!prev.projectDir && cachedMeta.projectDir) prev.projectDir = cachedMeta.projectDir;
          for (const rf of cachedMeta.referencedFiles || []) prev.referencedFiles.add(rf);
          spaceFileTargets.set(cachedMeta.space, prev);
        }
        continue;
      }

      const parsed = await parseSessionFile(provider, file, home, provider === 'codex' ? codexMeta : null);
      if (!parsed?.turns?.length) {
        stats.skipped++;
        cache[src] = stamp;
        continue;
      }

      const space = inferSpaceName(provider, file, parsed.projectDir, parsed.title, parsed.turns).slice(0, 100);
      const summary = await deriveProjectSummary(parsed.projectDir, parsed.turns, parsed.title || space, parsed.actions);
      const curated = classifyProjectOnSync(
        space,
        summary,
        parsed.turns,
        parsed.actions,
        Boolean(parsed.referencedFiles?.length),
      );

      const r = await fetch(server + '/api/sync', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer ' + key,
        },
        body: JSON.stringify({
          device,
          user: opts.user || userInfo().username,
          space,
          summary,
          tier: curated.tier,
          category: curated.category,
          src,
          provider,
          title: parsed.title || space,
          actions: parsed.actions,
          turns: parsed.turns,
        }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'HTTP ' + r.status);
      stats[data.changed ? 'changed' : 'unchanged']++;
      stats.spaces.add(space);
      cache[src] = stamp;
      const completeTurns = parsed.turns.filter(isCompleteTurn);
      if (completeTurns.length) {
        const lastTurn = completeTurns[completeTurns.length - 1];
        cache['qa:' + src] = hash(
          JSON.stringify([
            server,
            key.slice(0, 12),
            completeTurns.length,
            lastTurn?.when || 0,
            lastTurn?.body || '',
          ]),
        );
        cache['qacnt:' + src] = completeTurns.length;
      }
      cache[metaCacheKey] = {
        space,
        projectDir: parsed.projectDir || '',
        referencedFiles: (parsed.referencedFiles || []).slice(0, 30),
      };
      const prev = spaceFileTargets.get(space) || { projectDir: '', referencedFiles: new Set() };
      if (!prev.projectDir && parsed.projectDir) prev.projectDir = parsed.projectDir;
      for (const rf of parsed.referencedFiles || []) prev.referencedFiles.add(rf);
      spaceFileTargets.set(space, prev);
    } catch (e) {
      stats.failed++;
      console.error('同步失败:', basename(file), e.message);
    }
  }

  for (const [space, target] of spaceFileTargets) {
    const fRes = await syncSpaceFiles({
      server,
      key,
      device,
      space,
      projectDir: target.projectDir,
      referencedPaths: [...target.referencedFiles],
      maxFileBytes,
      maxImageBytes,
      cache,
      home,
    });
    stats.filesUploaded += fRes.uploaded;
    stats.filesUnchanged += fRes.unchanged;
    stats.failed += fRes.failed;
  }

  try {
    const tmp = stateFile + '.' + process.pid + '.tmp';
    await writeFile(tmp, JSON.stringify(cache));
    await rename(tmp, stateFile);
  } catch {}

  return { ...stats, spaces: [...stats.spaces] };
}

async function saveStateAtomic(stateFile, cache) {
  try {
    const tmp = stateFile + '.' + process.pid + '.tmp';
    await writeFile(tmp, JSON.stringify(cache));
    await rename(tmp, stateFile);
  } catch {}
}

export async function watchAndSync(opts = {}, env = process.env) {
  const saved = await loadSavedConfig(env);
  const discoveredCfg = !opts.key && !saved.key ? await discoverKeyFromMcpConfigs(env) : { key: '', server: '' };
  const server = String(opts.server || saved.server || discoveredCfg.server || '').replace(/\/$/, '');
  const key = String(opts.key || saved.key || discoveredCfg.key || '').trim();
  if (!server || !key) throw new Error('请先配置服务地址与个人密钥（--server 与 --key）');

  const device = opts.device || saved.device || hostname();
  const home = env.HOME || env.USERPROFILE || homedir();
  const stateFile = opts.stateFile || join(home, '.copar-sync-state.json');
  const pidFile = opts.pidFile || join(home, '.copar-sync-watch.pid');
  const debounceMs = Math.max(150, Number(opts.debounceMs || 2500));
  const codexHome = env.CODEX_HOME || join(home, '.codex');

  // 单实例保护：如有旧监听进程，先温和结束避免重复监听
  if (opts.singleton !== false) {
    try {
      const oldPid = Number(await readFile(pidFile, 'utf8'));
      if (oldPid && oldPid !== process.pid) {
        try {
          process.kill(oldPid, 'SIGTERM');
        } catch {}
      }
      await writeFile(pidFile, String(process.pid), 'utf8');
    } catch {}
  }

  let serverMaxMb = 20;
  try {
    const infoRes = await fetch(server + '/api/info', { signal: AbortSignal.timeout(8000) });
    if (infoRes.ok) {
      const infoJson = await infoRes.json();
      if (Number(infoJson.maxFileMb) > 0) serverMaxMb = Number(infoJson.maxFileMb);
    }
  } catch {}
  const maxFileMb = Math.min(20, Math.max(1, Number(opts.maxFileMb || serverMaxMb || 20) || 20));
  const maxFileBytes = maxFileMb * 1024 * 1024;
  const maxImageKb = Math.min(
    DEFAULT_MAX_IMAGE_KB,
    Math.max(40, Number(opts.maxImageKb || DEFAULT_MAX_IMAGE_KB) || DEFAULT_MAX_IMAGE_KB),
  );
  const maxImageBytes = maxImageKb * 1024;

  if (opts.initialSync !== false) {
    try {
      const initRes = await syncRecent({ ...opts, server, key, device, stateFile }, env);
      opts.onSync?.({ type: 'initial', ...initRes });
    } catch (e) {
      console.error('[CoPar AI] 启动补齐同步失败:', e.message);
    }
  }

  let cache = {};
  try {
    cache = JSON.parse(await readFile(stateFile, 'utf8'));
  } catch {}

  const syncSingleFile = async (provider, file) => {
    try {
      if (!existsSync(file)) return;
      const st = await stat(file);
      if (!st.isFile() || st.size === 0) return;

      const codexMeta = provider === 'codex' ? await loadCodexThreadMeta(codexHome) : null;
      const parsed = await parseSessionFile(provider, file, home, codexMeta);
      if (!parsed?.turns?.length) return;

      // 仅在新增完整问答对（同时含用户提问与助手完整回复）时触发同步
      const completeTurns = parsed.turns.filter(isCompleteTurn);
      if (!completeTurns.length) return;

      const src = hash(device + '|' + provider + '|' + file).slice(0, 24);
      const turnSigKey = 'qa:' + src;
      const turnCountKey = 'qacnt:' + src;
      const lastTurn = completeTurns[completeTurns.length - 1];
      const completeSig = hash(
        JSON.stringify([
          server,
          key.slice(0, 12),
          completeTurns.length,
          lastTurn?.when || 0,
          lastTurn?.body || '',
        ]),
      );
      if (cache[turnSigKey] === completeSig) return;

      const prevCount = Number(cache[turnCountKey] || 0);
      const space = inferSpaceName(provider, file, parsed.projectDir, parsed.title, completeTurns).slice(0, 100);
      const summary = await deriveProjectSummary(parsed.projectDir, completeTurns, parsed.title || space, parsed.actions);
      const curated = classifyProjectOnSync(
        space,
        summary,
        completeTurns,
        parsed.actions,
        Boolean(parsed.referencedFiles?.length),
      );

      const r = await fetch(server + '/api/sync', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer ' + key,
        },
        body: JSON.stringify({
          device,
          user: opts.user || userInfo().username,
          space,
          summary,
          tier: curated.tier,
          category: curated.category,
          src,
          provider,
          title: parsed.title || space,
          actions: parsed.actions,
          turns: completeTurns,
        }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await r.json();
      if (!r.ok) throw new Error(data.error || 'HTTP ' + r.status);

      const stamp = hash(JSON.stringify([server, key.slice(0, 12), device, st.size, st.mtimeMs, 'v9']));
      cache[src] = stamp;
      cache[turnSigKey] = completeSig;
      cache[turnCountKey] = completeTurns.length;
      cache['meta:' + src] = {
        space,
        projectDir: parsed.projectDir || '',
        referencedFiles: (parsed.referencedFiles || []).slice(0, 30),
      };

      let filesUploaded = 0;
      if (parsed.projectDir || parsed.referencedFiles?.length) {
        const fRes = await syncSpaceFiles({
          server,
          key,
          device,
          space,
          projectDir: parsed.projectDir || '',
          referencedPaths: (parsed.referencedFiles || []).slice(0, 30),
          maxFileBytes,
          maxImageBytes,
          cache,
          home,
        });
        filesUploaded = fRes.uploaded;
      }

      await saveStateAtomic(stateFile, cache);
      const delta = Math.max(1, completeTurns.length - prevCount);
      console.log(
        `[CoPar AI] 新增完整问答实时同步：${space}（+${delta} 轮，共 ${completeTurns.length} 轮` +
          (filesUploaded ? `，新增文件 ${filesUploaded}` : '') +
          '）',
      );
      opts.onSync?.({
        type: 'turn',
        provider,
        file,
        space,
        turns: completeTurns.length,
        delta,
        filesUploaded,
        changed: Boolean(data.changed),
      });
    } catch (e) {
      console.error('[CoPar AI] 实时同步失败:', basename(file), e.message);
    }
  };

  const pendingTimers = new Map();
  const inFlight = new Set();
  const queued = new Set();

  const triggerFile = (provider, fullPath) => {
    const keyPath = provider + '|' + fullPath;
    if (pendingTimers.has(keyPath)) clearTimeout(pendingTimers.get(keyPath));
    pendingTimers.set(
      keyPath,
      setTimeout(async () => {
        pendingTimers.delete(keyPath);
        if (inFlight.has(keyPath)) {
          queued.add(keyPath);
          return;
        }
        inFlight.add(keyPath);
        try {
          await syncSingleFile(provider, fullPath);
        } finally {
          inFlight.delete(keyPath);
          if (queued.has(keyPath)) {
            queued.delete(keyPath);
            triggerFile(provider, fullPath);
          }
        }
      }, debounceMs),
    );
  };

  const isTargetSessionFile = (provider, relName) => {
    if (!relName) return false;
    const norm = String(relName).replace(/\\/g, '/');
    if (provider === 'antigravity') return norm.endsWith('transcript.jsonl');
    if (provider === 'dsh') {
      return norm.endsWith('.jsonl.zstd') || norm.endsWith('.jsonl.zst') || norm.endsWith('.jsonl');
    }
    return norm.endsWith('.jsonl');
  };

  const watchers = [];
  const watchedDirs = new Set();

  const attachDirWatcher = (provider, dir, recursive) => {
    if (!existsSync(dir)) return false;
    const wk = `${provider}|${dir}|${recursive ? 'r' : 's'}`;
    if (watchedDirs.has(wk)) return true;
    try {
      const w = fsWatch(dir, { recursive }, (_eventType, filename) => {
        if (!filename) return;
        const full = join(dir, String(filename));
        if (isTargetSessionFile(provider, filename)) {
          triggerFile(provider, full);
        } else if (!recursive && existsSync(full)) {
          stat(full)
            .then((s) => {
              if (s.isDirectory()) attachTreeNonRecursive(provider, full, 0);
            })
            .catch(() => {});
        }
      });
      w.on('error', () => {});
      watchers.push(w);
      watchedDirs.add(wk);
      return true;
    } catch {
      return false;
    }
  };

  const attachTreeNonRecursive = async (provider, rootDir, depth = 0) => {
    if (depth > 5 || !existsSync(rootDir)) return;
    attachDirWatcher(provider, rootDir, false);
    try {
      for (const e of await readdir(rootDir, { withFileTypes: true })) {
        if (e.isDirectory() && !e.name.startsWith('.git')) {
          await attachTreeNonRecursive(provider, join(rootDir, e.name), depth + 1);
        }
      }
    } catch {}
  };

  const activeRoots = [];
  for (const [provider, dir] of getWatchRoots(env)) {
    if (!existsSync(dir)) continue;
    const ok = attachDirWatcher(provider, dir, true);
    if (!ok) await attachTreeNonRecursive(provider, dir, 0);
    activeRoots.push(`${provider}(${dir})`);
  }

  console.log(
    `[CoPar AI] 实时问答同步监听已启动（每新增 1 轮完整问答自动同步，监听 ${activeRoots.length} 个客户端目录）`,
  );

  return {
    roots: activeRoots,
    async close() {
      for (const t of pendingTimers.values()) clearTimeout(t);
      pendingTimers.clear();
      for (const w of watchers) {
        try {
          w.close();
        } catch {}
      }
      if (opts.singleton !== false) {
        try {
          const cur = Number(await readFile(pidFile, 'utf8'));
          if (cur === process.pid) await unlink(pidFile);
        } catch {}
      }
    },
  };
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--once') out.once = true;
    else if (a === '--watch') out.watch = true;
    else if (a === '--install-auto') out.installAuto = true;
    else if (a.startsWith('--')) out[a.slice(2)] = argv[++i];
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  const saved = await loadSavedConfig();
  const discoveredCfg = !args.key && !saved.key ? await discoverKeyFromMcpConfigs() : { key: '', server: '' };
  const server = args.server || process.env.COPAR_SERVER || saved.server || discoveredCfg.server || '';
  const key = args.key || args.token || process.env.COPAR_KEY || saved.key || discoveredCfg.key || '';
  const device = args.device || process.env.COPAR_DEVICE || saved.device || hostname();
  const days = args.days !== undefined ? Number(args.days) : Number(saved.days || 7);

  if (server && key && (args.server || args.key || !saved.key)) {
    await saveConfig({ server, key, device, days: days > 0 ? days : 7 });
  }

  if (args.installAuto) {
    const scriptPath = fileURLToPath(import.meta.url);
    const autoRes = await installAutoSync(scriptPath);
    if (autoRes.ok) {
      console.log(`[CoPar AI] 已开启实时问答同步（每新增一轮完整问答自动同步，${autoRes.method}: ${autoRes.detail}）`);
    } else {
      console.warn(`[CoPar AI] 后台实时监听注册未生效（${autoRes.detail}），可随时执行 node ~/.copar-sync.mjs --watch`);
    }
  }

  const opts = {
    server,
    key,
    days: args.days !== undefined ? Number(args.days) : undefined,
    maxFileMb: args['max-file-mb'] !== undefined ? Number(args['max-file-mb']) : undefined,
    maxImageKb: args['max-image-kb'] !== undefined ? Number(args['max-image-kb']) : undefined,
    device,
    stateFile: args.state || '',
  };

  if (args.once) {
    try {
      const res = await syncRecent(opts);
      const scopeLabel = days === 0 ? '全部历史' : `近 ${days || 7} 天全量`;
      console.log(
        `[CoPar AI] ${scopeLabel}同步完成：对话新增/更新 ${res.changed}，未变化 ${res.unchanged}，跳过 ${res.skipped}；项目文件上传 ${res.filesUploaded}，未变化 ${res.filesUnchanged}，失败 ${res.failed}` +
          (res.spaces.length ? ` · 项目：${res.spaces.join(', ')}` : ''),
      );
      if (res.failed && !res.changed && !res.unchanged) process.exitCode = 1;
    } catch (e) {
      console.error('[CoPar AI] 同步异常:', e.message);
      process.exitCode = 1;
    }
  } else {
    const handle = await watchAndSync(opts);
    const shutdown = async () => {
      await handle.close();
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }
}
