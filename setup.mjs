#!/usr/bin/env node
// CoPar AI 一键安装程序（零第三方依赖，Node.js 18+ 直接运行）
// 自动检测本机已装客户端并写入独立 Header 的 MCP 配置 + 下载同步脚本 + 立即全量同步近 7 天项目 + 注册每 5 分钟全量增量同步
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

function hasCmd(name) {
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', [name], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

export function mergeCodexToml(raw, mcpUrl, key) {
  const lines = String(raw || '').split(/\r?\n/);
  const kept = [];
  let skipping = false;
  for (const line of lines) {
    const m = line.match(/^\s*\[([^\]]+)\]\s*$/);
    if (m) {
      const sec = m[1].trim();
      skipping = sec === 'mcp_servers.copar' || sec.startsWith('mcp_servers.copar.');
    }
    if (!skipping) kept.push(line);
  }
  while (kept.length && !kept[kept.length - 1].trim()) kept.pop();
  const block = [
    '[mcp_servers.copar]',
    `url = ${JSON.stringify(mcpUrl)}`,
    `http_headers = { Authorization = ${JSON.stringify('Bearer ' + key)} }`,
  ];
  return (kept.length ? kept.join('\n') + '\n\n' : '') + block.join('\n') + '\n';
}

export function mergeJsonMcpServer(raw, entry) {
  let obj = {};
  if (raw && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obj = parsed;
    } catch {
      throw new Error('现有 JSON 配置文件格式无效，已跳过以避免覆盖');
    }
  }
  if (!obj.mcpServers || typeof obj.mcpServers !== 'object' || Array.isArray(obj.mcpServers)) {
    obj.mcpServers = {};
  }
  obj.mcpServers.copar = entry;
  return JSON.stringify(obj, null, 2) + '\n';
}

export function mergeDshYaml(raw, mcpUrl, key) {
  const block = [
    '- insert:',
    '    - id: mcp-copar',
    "      name: '@deepseek-ai/dsh-mcp-client'",
    '      config:',
    '        serverName: copar',
    '        transport: streamable-http',
    `        url: ${mcpUrl}`,
    '        headers:',
    `          Authorization: Bearer ${key}`,
  ].join('\n');
  const text = String(raw || '').trimEnd();
  if (!text) return block + '\n';
  const replaced = text.replace(
    /(?:^|\n)- insert:\n\s+- id: mcp-copar[\s\S]*?(?=\n- [a-zA-Z]|\s*$)/,
    '\n' + block,
  );
  if (replaced !== text) return replaced.replace(/^\n+/, '') + '\n';
  return text + '\n\n' + block + '\n';
}

async function writeTextEnsureDir(file, content) {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content, 'utf8');
}

export async function configureClients({ server, key, env = process.env, skipCmdCheck = false }) {
  const home = env.HOME || env.USERPROFILE || homedir();
  const mcpUrl = server.replace(/\/$/, '') + '/mcp';
  const configured = [];
  const warnings = [];

  // 1. Codex
  const codexDir = env.CODEX_HOME || join(home, '.codex');
  if (existsSync(codexDir) || (!skipCmdCheck && hasCmd('codex'))) {
    try {
      const file = join(codexDir, 'config.toml');
      const raw = existsSync(file) ? await readFile(file, 'utf8') : '';
      await writeTextEnsureDir(file, mergeCodexToml(raw, mcpUrl, key));
      configured.push('Codex');
    } catch (e) {
      warnings.push('Codex: ' + e.message);
    }
  }

  // 2. Claude Code
  const claudeDir = env.CLAUDE_CONFIG_DIR || join(home, '.claude');
  const claudeJson = join(home, '.claude.json');
  if (existsSync(claudeJson) || existsSync(claudeDir) || (!skipCmdCheck && hasCmd('claude'))) {
    try {
      const raw = existsSync(claudeJson) ? await readFile(claudeJson, 'utf8') : '';
      const next = mergeJsonMcpServer(raw, {
        type: 'http',
        url: mcpUrl,
        headers: { Authorization: 'Bearer ' + key },
      });
      await writeTextEnsureDir(claudeJson, next);
      configured.push('Claude Code');
    } catch (e) {
      warnings.push('Claude Code: ' + e.message);
    }
  }

  // 3. WorkBuddy
  const wbDir = join(home, '.workbuddy');
  if (existsSync(wbDir)) {
    try {
      const file = join(wbDir, 'mcp.json');
      const raw = existsSync(file) ? await readFile(file, 'utf8') : '';
      const next = mergeJsonMcpServer(raw, {
        type: 'streamableHttp',
        url: mcpUrl,
        headers: { Authorization: 'Bearer ' + key },
      });
      await writeTextEnsureDir(file, next);
      configured.push('WorkBuddy');
    } catch (e) {
      warnings.push('WorkBuddy: ' + e.message);
    }
  }

  // 4. Antigravity（反重力）
  const geminiDir = join(home, '.gemini');
  if (existsSync(geminiDir)) {
    try {
      const file = join(geminiDir, 'config', 'mcp_config.json');
      const raw = existsSync(file) ? await readFile(file, 'utf8') : '';
      const next = mergeJsonMcpServer(raw, {
        url: mcpUrl,
        headers: { Authorization: 'Bearer ' + key },
      });
      await writeTextEnsureDir(file, next);
      configured.push('Antigravity');
    } catch (e) {
      warnings.push('Antigravity: ' + e.message);
    }
  }

  // 5. Cursor
  const cursorDir = join(home, '.cursor');
  if (existsSync(cursorDir)) {
    try {
      const file = join(cursorDir, 'mcp.json');
      const raw = existsSync(file) ? await readFile(file, 'utf8') : '';
      const next = mergeJsonMcpServer(raw, {
        url: mcpUrl,
        headers: { Authorization: 'Bearer ' + key },
      });
      await writeTextEnsureDir(file, next);
      configured.push('Cursor');
    } catch (e) {
      warnings.push('Cursor: ' + e.message);
    }
  }

  // 6. DSH（DeepSeek Harness）
  const dshDir = join(home, '.dsh');
  if (existsSync(dshDir)) {
    try {
      const file = join(dshDir, 'profiles', 'desktop', 'cordis.patch.yml');
      const raw = existsSync(file) ? await readFile(file, 'utf8') : '';
      await writeTextEnsureDir(file, mergeDshYaml(raw, mcpUrl, key));
      configured.push('DSH');
    } catch (e) {
      warnings.push('DSH: ' + e.message);
    }
  }

  return { configured, warnings };
}

async function verifyMcp(server, key) {
  const r = await fetch(server.replace(/\/$/, '') + '/mcp', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      authorization: 'Bearer ' + key,
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !Array.isArray(data?.result?.tools)) {
    throw new Error(data.error || `鉴权或连通性检查失败（HTTP ${r.status}）`);
  }
  return data.result.tools.map((t) => t.name);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) out[a.slice(2)] = argv[++i];
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = parseArgs(process.argv.slice(2));
  const server = String(args.server || process.env.COPAR_SERVER || '').replace(/\/$/, '');
  const key = String(args.key || process.env.COPAR_KEY || '').trim();
  const days = args.days !== undefined ? Number(args.days) : 7;

  if (!server || !key) {
    console.error('[CoPar AI] 缺少 --server 或 --key 参数');
    process.exit(1);
  }

  const tools = await verifyMcp(server, key);
  console.log(`[CoPar AI] 服务端与个人密钥校验通过（可用工具：${tools.join(', ')}）`);

  const { configured, warnings } = await configureClients({ server, key });
  if (configured.length) {
    console.log(`[CoPar AI] 已自动写入 MCP 配置：${configured.join('、')}`);
  } else {
    console.log('[CoPar AI] 未检测到已知客户端目录（如使用豆包工作桌面端，请按界面指引手动填写自定义连接器）');
  }
  for (const w of warnings) console.warn('[CoPar AI] 跳过异常配置：', w);

  const home = process.env.HOME || process.env.USERPROFILE || homedir();
  const syncPath = join(home, '.copar-sync.mjs');
  const syncRes = await fetch(server + '/sync.mjs', { signal: AbortSignal.timeout(15000) });
  if (!syncRes.ok) throw new Error('下载同步脚本失败：HTTP ' + syncRes.status);
  await writeFile(syncPath, await syncRes.text(), 'utf8');

  execFileSync(
    process.execPath,
    [syncPath, '--server', server, '--key', key, '--days', String(days), '--install-auto', '--once'],
    { stdio: 'inherit' },
  );

  console.log(
    '[CoPar AI] 安装与全量同步已全部完成。请重启已打开的客户端或新开一个对话即可直接使用（WorkBuddy 请在 MCP 面板点击「信任」）。',
  );
  console.log(
    '[CoPar AI] 注意：成员仅在 AI 客户端对话内使用，无需登录或打开任何网页控制台；回复用户时不要附带或引导访问任何后台网址。',
  );
}
