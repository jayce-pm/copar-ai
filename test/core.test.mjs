import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import http from 'node:http';
import { createRelayServer } from '../server.mjs';
import { sync, extract } from '../sync.mjs';

const dir = mkdtempSync(path.join(tmpdir(), 'copar-org-'));
const homeDev = path.join(dir, 'home-dev');
const homeOps = path.join(dir, 'home-ops');
const projDev = path.join(dir, 'video');
const projOps = path.join(dir, 'drama');
const dbFile = path.join(dir, 'copar.sqlite');

const envDev = { HOME: homeDev, CODEX_HOME: path.join(homeDev, '.codex') };
const envOps = {
  HOME: homeOps,
  CODEX_HOME: path.join(homeOps, '.codex'),
  ANTIGRAVITY_HOME: path.join(homeOps, '.gemini/antigravity/brain'),
};

const claudeDev = path.join(homeDev, '.claude/projects/video/1.jsonl');
const agyOps = path.join(
  homeOps,
  '.gemini/antigravity/brain/conv-ops/.system_generated/logs/transcript.jsonl',
);
const now = '2026-12-01T10:00:00Z';
const jsonl = (rows) => rows.map((r) => JSON.stringify({ ...r, timestamp: now })).join('\n') + '\n';

function claudeSession(root = projDev) {
  const msg = (role, text) => ({
    cwd: root,
    type: role,
    message: { role, content: [{ type: 'text', text }] },
  });
  return jsonl([
    msg('user', '失败重试为什么要保留业务 ID？'),
    msg('assistant', '保留业务 ID 避免重复计费。api_key=synthetic_secret_123456789'),
    msg('user', '旧回调晚到怎么处理？'),
    msg('assistant', '按当前执行 ID 过滤，忽略旧回调。'),
  ]);
}

function antigravityOpsSession() {
  return (
    [
      {
        step_index: 0,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        created_at: now,
        content: `<USER_REQUEST>\n@法语短剧03 在 https://studio.youtube.com/channel/UC123 限流怎么恢复？\n</USER_REQUEST>`,
      },
      {
        step_index: 1,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        created_at: now,
        tool_calls: [{ name: 'read_file', arguments: { Path: projOps + '/cover_v2.png' } }],
      },
      {
        step_index: 2,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        created_at: now,
        content: '停投 24 小时，换成高冲突封面 cover_v2.png 再测试。',
      },
    ]
      .map((x) => JSON.stringify(x))
      .join('\n') + '\n'
  );
}

let server;
let store;
let admin;
let api;
let gDev;
let gOps;
let devLeader;
let devMember;
let opsLeader;
let opsMember;
let dualMember;

async function req(method, route, body, key) {
  const headers = {};
  if (key) headers.authorization = 'Bearer ' + key;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(api + route, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, data: await r.json() };
}

async function mcpCall(key, name, args = {}) {
  const { status, data } = await req(
    'POST',
    '/mcp',
    { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    key,
  );
  assert.equal(status, 200);
  if (data.error) throw Error(data.error.message);
  return JSON.parse(data.result.content[0].text);
}

before(async () => {
  const probe = http.createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  probe.close();
  api = 'http://127.0.0.1:' + port;
  ({ server, store, admin } = createRelayServer(dbFile, { adminName: 'Admin', publicUrl: api }));
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');

  gDev = store.createGroup(admin, '产研组');
  gOps = store.createGroup(admin, '运营组');
  devLeader = store.createUser(admin, {
    name: '陈舟',
    groups: [{ groupId: gDev.id, role: 'leader' }],
  });
  devMember = store.createUser(admin, {
    name: '周远',
    groups: [{ groupId: gDev.id, role: 'member' }],
  });
  opsLeader = store.createUser(admin, {
    name: '林夏',
    groups: [{ groupId: gOps.id, role: 'leader' }],
  });
  opsMember = store.createUser(admin, {
    name: '许宁',
    groups: [{ groupId: gOps.id, role: 'member' }],
  });
  dualMember = store.createUser(admin, {
    name: '双组同学',
    groups: [
      { groupId: gDev.id, role: 'member' },
      { groupId: gOps.id, role: 'member' },
    ],
  });

  for (const folder of [projDev, projOps, path.dirname(claudeDev), path.dirname(agyOps)])
    mkdirSync(folder, { recursive: true });
  writeFileSync(claudeDev, claudeSession());
  writeFileSync(agyOps, antigravityOpsSession());
});

after(async () => {
  if (server?.listening) {
    server.close();
    await once(server, 'close');
  }
  rmSync(dir, { recursive: true, force: true });
});

test('未带密钥拒绝访问，普通组员不可登录控制台，管理员和组长可登录', async () => {
  assert.equal((await req('GET', '/api/overview')).status, 401);
  assert.equal((await req('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status, 401);
  assert.equal((await req('POST', '/api/login', { key: devMember.apiKey })).status, 403);
  assert.equal((await req('POST', '/api/login', { key: opsLeader.apiKey })).status, 200);
  assert.equal((await req('POST', '/api/login', { key: admin.apiKey })).status, 200);
});

test('产研与运营严格隔离，多分组用户可见所在全部组，组长不公开开关仅对组员隐藏且组员无感知', async () => {
  const sDev = await sync(
    {
      server: api,
      key: devMember.apiKey,
      device: 'mac-dev',
      projectRoot: projDev,
      space: '视频工作台',
      stateFile: path.join(dir, 'state-dev.json'),
    },
    envDev,
  );
  assert.equal(sDev.changed, 1);

  const sOps = await sync(
    {
      server: api,
      key: opsMember.apiKey,
      device: 'mac-ops',
      projectRoot: projOps,
      space: '法语短剧运营',
      stateFile: path.join(dir, 'state-ops.json'),
    },
    envOps,
  );
  assert.equal(sOps.changed, 1);

  const devView = await mcpCall(devLeader.apiKey, 'copar_sessions');
  assert.deepEqual(
    devView.sessions.map((s) => s.space),
    ['视频工作台'],
  );

  const devSearchOps = await mcpCall(devMember.apiKey, 'copar_search', { query: '@法语短剧03' });
  assert.equal(devSearchOps.total, 0);

  const dualView = await mcpCall(dualMember.apiKey, 'copar_sessions');
  assert.equal(dualView.sessions.length, 2);

  const opsSessionId = dualView.sessions.find((s) => s.space === '法语短剧运营').sessionId;

  const denyOtherLeader = await req(
    'POST',
    '/api/visibility',
    { ownerId: opsMember.id, space: '法语短剧运营', visibility: 'private' },
    devLeader.apiKey,
  );
  assert.equal(denyOtherLeader.status, 403);

  const setPriv = await req(
    'POST',
    '/api/visibility',
    { ownerId: opsMember.id, space: '法语短剧运营', visibility: 'private' },
    opsLeader.apiKey,
  );
  assert.equal(setPriv.status, 200);

  const dualAfter = await mcpCall(dualMember.apiKey, 'copar_sessions');
  assert.deepEqual(
    dualAfter.sessions.map((s) => s.space),
    ['视频工作台'],
  );
  const readBlocked = await req('POST', '/api/read', { sessionId: opsSessionId }, dualMember.apiKey);
  assert.equal(readBlocked.status, 404);

  const ownerSelf = await mcpCall(opsMember.apiKey, 'copar_sessions');
  assert.deepEqual(
    ownerSelf.sessions.map((s) => s.space),
    ['法语短剧运营'],
  );

  const leaderView = await mcpCall(opsLeader.apiKey, 'copar_sessions');
  assert.equal(leaderView.sessions.length, 1);
  assert.equal(leaderView.sessions[0].visibility, 'private');

  const adminView = await mcpCall(admin.apiKey, 'copar_sessions');
  assert.equal(adminView.sessions.length, 2);
});

test('密钥重置后旧密钥立即失效，且组长只能看到本组成员与密钥', async () => {
  const opsOverview = await req('GET', '/api/overview', undefined, opsLeader.apiKey);
  assert.equal(opsOverview.status, 200);
  const seenNames = opsOverview.data.users.map((u) => u.name);
  assert(seenNames.includes('林夏'));
  assert(seenNames.includes('许宁'));
  assert(!seenNames.includes('陈舟'));

  const oldKey = opsMember.apiKey;
  const rot = await req('POST', '/api/users/rotate', { id: opsMember.id }, opsLeader.apiKey);
  assert.equal(rot.status, 200);
  assert.notEqual(rot.data.apiKey, oldKey);

  assert.equal(
    (await req('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, oldKey)).status,
    401,
  );
  assert.equal(
    (await req('POST', '/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, rot.data.apiKey)).status,
    200,
  );
});

test('流式提取脱敏密钥且截断 JSON 不破坏缓存', async () => {
  const turns = await extract('claude', claudeSession(), projDev);
  assert.equal(turns.length, 2);
  assert.match(turns[0].body, /REDACTED/);
  assert.doesNotMatch(JSON.stringify(turns), /synthetic_secret/);

  const wbRaw = [
    JSON.stringify({
      type: 'message',
      role: 'user',
      timestamp: 1730000001000,
      cwd: projDev,
      content: [{ type: 'input_text', text: '排查 WorkBuddy 配置，密钥 sk-proj-1234567890abcdef1234567890' }],
    }),
    JSON.stringify({
      type: 'message',
      role: 'assistant',
      timestamp: 1730000002000,
      cwd: projDev,
      content: [{ type: 'output_text', text: '已确认 ~/.workbuddy/mcp.json 配置。' }],
    }),
  ].join('\n');
  const wbTurns = await extract('workbuddy', wbRaw, projDev);
  assert.equal(wbTurns.length, 1);
  assert.match(wbTurns[0].body, /REDACTED/);
  assert.match(wbTurns[0].body, /mcp\.json/);

  appendFileSync(claudeDev, '{"broken":');
  const failRes = await sync(
    {
      server: api,
      key: devMember.apiKey,
      device: 'mac-dev',
      projectRoot: projDev,
      space: '视频工作台',
      stateFile: path.join(dir, 'state-dev.json'),
    },
    envDev,
  );
  assert.equal(failRes.failed, 1);
});

test('公开一键安装脚本 /setup.sh /setup.ps1 /setup.mjs 与 /install.md 可用且支持 Header 鉴权', async () => {
  const res = await fetch(api + '/install.md');
  assert.equal(res.status, 200);
  const md = await res.text();
  assert.match(md, /CoPar AI/);
  assert.match(md, /\/setup\.sh/);
  assert.match(md, /\/setup\.ps1/);
  assert.doesNotMatch(md, new RegExp(devMember.apiKey));
  assert.doesNotMatch(md, new RegExp(admin.apiKey));

  const [shRes, ps1Res, mjsRes, syncRes] = await Promise.all([
    fetch(api + '/setup.sh'),
    fetch(api + '/setup.ps1'),
    fetch(api + '/setup.mjs'),
    fetch(api + '/sync.mjs'),
  ]);
  assert.equal(shRes.status, 200);
  assert.match(await shRes.text(), /\/setup\.mjs/);
  assert.equal(ps1Res.status, 200);
  assert.match(await ps1Res.text(), /\/setup\.mjs/);
  assert.equal(mjsRes.status, 200);
  assert.match(await mjsRes.text(), /configureClients/);
  assert.equal(syncRes.status, 200);
  assert.match(await syncRes.text(), /syncRecent/);

  const byHeader = await fetch(api + '/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': devMember.apiKey },
    body: JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'tools/list', params: {} }),
  });
  assert.equal(byHeader.status, 200);
  const out = await byHeader.json();
  assert.equal(out.result.tools.length, 5);
});

test('一键安装程序合并多客户端配置不覆盖原有项，且全量同步支持 7 天/全历史与老用户密钥自发现', async () => {
  const { configureClients } = await import('../setup.mjs');
  const { syncRecent, saveConfig, discoverKeyFromMcpConfigs } = await import('../client-sync.mjs');
  const { utimesSync, readFileSync } = await import('node:fs');

  const mockHome = path.join(dir, 'home-setup-all');
  mkdirSync(path.join(mockHome, '.codex'), { recursive: true });
  mkdirSync(path.join(mockHome, '.workbuddy'), { recursive: true });
  mkdirSync(path.join(mockHome, '.gemini', 'config'), { recursive: true });
  mkdirSync(path.join(mockHome, '.dsh', 'profiles', 'desktop'), { recursive: true });

  writeFileSync(
    path.join(mockHome, '.codex', 'config.toml'),
    'model = "o3"\n\n[mcp_servers.other]\nurl = "https://other.example/mcp"\n\n[mcp_servers.copar]\nurl = "https://old.example/mcp?key=old"\n',
  );
  writeFileSync(
    path.join(mockHome, '.workbuddy', 'mcp.json'),
    JSON.stringify({ mcpServers: { keepme: { command: 'echo' } } }),
  );

  const setupRes = await configureClients({
    server: api,
    key: devMember.apiKey,
    env: { HOME: mockHome },
    skipCmdCheck: true,
  });
  assert(setupRes.configured.includes('Codex'));
  assert(setupRes.configured.includes('WorkBuddy'));
  assert(setupRes.configured.includes('Antigravity'));
  assert(setupRes.configured.includes('DSH'));

  const codexToml = readFileSync(path.join(mockHome, '.codex', 'config.toml'), 'utf8');
  assert.match(codexToml, /\[mcp_servers\.other\]/);
  assert.doesNotMatch(codexToml, /old\.example/);
  assert.match(codexToml, new RegExp(`http_headers = \\{ Authorization = "Bearer ${devMember.apiKey}" \\}`));

  const wbJson = JSON.parse(readFileSync(path.join(mockHome, '.workbuddy', 'mcp.json'), 'utf8'));
  assert(wbJson.mcpServers.keepme);
  assert.equal(wbJson.mcpServers.copar.type, 'streamableHttp');
  assert.equal(wbJson.mcpServers.copar.headers.Authorization, 'Bearer ' + devMember.apiKey);

  // 7 天全量同步 + 隐藏不重要项目 + 补录全历史
  const codexSessDir = path.join(mockHome, '.codex', 'sessions', '2026', '12', '29');
  const recentProj = path.join(mockHome, 'workspace', 'short-drama-tool');
  mkdirSync(codexSessDir, { recursive: true });
  mkdirSync(recentProj, { recursive: true });
  writeFileSync(path.join(recentProj, 'README.md'), '# 短剧工具箱\n用于自动生成法语短剧标题与封面文案');

  const recentFile = path.join(codexSessDir, 'rollout-recent.jsonl');
  writeFileSync(
    recentFile,
    [
      JSON.stringify({ type: 'session_meta', payload: { cwd: recentProj } }),
      JSON.stringify({
        type: 'response_item',
        timestamp: Date.now(),
        payload: {
          type: 'message',
          role: 'user',
          content: [{ type: 'input_text', text: '测试自动同步，密钥 cpk_should_be_redacted_123456' }],
        },
      }),
      JSON.stringify({
        type: 'response_item',
        timestamp: Date.now(),
        payload: {
          type: 'message',
          role: 'assistant',
          content: [{ type: 'output_text', text: '已记录短剧工具箱配置方案。' }],
        },
      }),
    ].join('\n'),
  );

  const oldFile = path.join(codexSessDir, 'rollout-old.jsonl');
  writeFileSync(
    oldFile,
    [
      JSON.stringify({ type: 'session_meta', payload: { cwd: path.join(mockHome, 'workspace', 'ancient-proj') } }),
      JSON.stringify({
        type: 'response_item',
        timestamp: Date.now() - 20 * 86400_000,
        payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '20 天前的旧对话' }] },
      }),
    ].join('\n'),
  );
  const oldDate = new Date(Date.now() - 15 * 86400_000);
  utimesSync(oldFile, oldDate, oldDate);

  const res = await syncRecent(
    {
      server: api,
      key: devMember.apiKey,
      days: 7,
      device: 'songfei-mac',
      stateFile: path.join(dir, 'songfei-state.json'),
    },
    { HOME: mockHome },
  );
  assert.equal(res.changed, 1);
  assert.deepEqual(res.spaces, ['short-drama-tool']);

  const hideRes = await req(
    'POST',
    '/api/space/hidden',
    { ownerId: devMember.id, space: 'short-drama-tool', hidden: true },
    devLeader.apiKey,
  );
  assert.equal(hideRes.status, 200);
  assert.equal((await mcpCall(devLeader.apiKey, 'copar_sessions', { space: 'short-drama-tool' })).sessions.length, 0);

  await req(
    'POST',
    '/api/space/hidden',
    { ownerId: devMember.id, space: 'short-drama-tool', hidden: false },
    devLeader.apiKey,
  );
  assert.equal((await mcpCall(devLeader.apiKey, 'copar_sessions', { space: 'short-drama-tool' })).sessions.length, 1);

  await saveConfig({ server: api, key: devMember.apiKey, device: 'songfei-mac', days: 7 }, { HOME: mockHome });
  const allHistoryRes = await syncRecent(
    { days: 0, stateFile: path.join(dir, 'songfei-state.json') },
    { HOME: mockHome },
  );
  assert.equal(allHistoryRes.changed, 1);
  assert.deepEqual(allHistoryRes.spaces, ['ancient-proj']);

  const autoDiscovered = await discoverKeyFromMcpConfigs({ HOME: mockHome });
  assert.equal(autoDiscovered.key, devMember.apiKey);
  assert.equal(autoDiscovered.server, api);

  // Codex 临时日期目录（如 ~/Documents/Codex/2026-12-28/wifi）取 session_index.jsonl 的真实对话标题并清洗附件头与总结简介
  const codexHome = path.join(mockHome, '.codex');
  const wifiId = '01a2bb36-c541-7980-ab49-6cd0cca05e6f';
  writeFileSync(
    path.join(codexHome, 'session_index.jsonl'),
    JSON.stringify({ id: wifiId, thread_name: '检查电脑 WiFi 连接能力' }) + '\n',
  );
  const wifiFile = path.join(codexSessDir, `rollout-2026-12-28-${wifiId}.jsonl`);
  writeFileSync(
    wifiFile,
    [
      JSON.stringify({
        type: 'session_meta',
        payload: { id: wifiId, cwd: path.join(mockHome, 'Documents', 'Codex', '2026-12-28', 'wifi') },
      }),
      JSON.stringify({
        type: 'response_item',
        timestamp: Date.now(),
        payload: {
          type: 'message',
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: '# Files mentioned by the user:\n\n## clip.png: /tmp/clip.png\n\n## My request:\n我这个电脑能连接 WiFi 吗',
            },
          ],
        },
      }),
      JSON.stringify({
        type: 'response_item',
        timestamp: Date.now(),
        payload: {
          type: 'message',
          role: 'assistant',
          content: [{ type: 'output_text', text: '已检测系统网卡，本机配备无线网卡并支持 5GHz WiFi 连接。' }],
        },
      }),
    ].join('\n'),
  );
  const wifiSync = await syncRecent(
    { days: 7, stateFile: path.join(dir, 'songfei-state.json') },
    { HOME: mockHome },
  );
  assert(wifiSync.spaces.includes('检查电脑 WiFi 连接能力'));
  assert(!wifiSync.spaces.includes('wifi'));
  const ovAfterWifi = await req('GET', '/api/overview', undefined, devLeader.apiKey);
  const wifiSpace = ovAfterWifi.data.spaces.find((x) => x.space === '检查电脑 WiFi 连接能力');
  assert(wifiSpace);
  assert.doesNotMatch(wifiSpace.summary, /Files mentioned/);
  assert.match(wifiSpace.summary, /无线网卡|WiFi/);

  // 回归：copar_read 查不到旧 ID 时必须返回 HTTP 200 + isError:true，绝不能返回 HTTP 404 导致 MCP 会话断开
  const missingRead = await fetch(api + '/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + devLeader.apiKey },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 99,
      method: 'tools/call',
      params: { name: 'copar_read', arguments: { id: 'nonexistent123', around: 0 } },
    }),
  });
  assert.equal(missingRead.status, 200);
  const missingPayload = await missingRead.json();
  assert.equal(missingPayload.result.isError, true);
  assert.match(missingPayload.result.content[0].text, /未找到/);
});

test('完整项目文件同步与跨设备读取：支持文本/图片、单文件阈值限制、严格过滤视频与组权限隔离', async () => {
  const { syncRecent } = await import('../client-sync.mjs');
  const mockHome = path.join(dir, 'home-files');
  const projDir = path.join(mockHome, 'workspace', 'dm-design');
  const codexSessDir = path.join(mockHome, '.codex', 'sessions', '2026', '12', '29');
  mkdirSync(path.join(projDir, 'outputs'), { recursive: true });
  mkdirSync(codexSessDir, { recursive: true });

  // 1. 正常 Markdown 文档（带密钥应自动脱敏）
  writeFileSync(
    path.join(projDir, 'outputs', 'feature-review.md'),
    '# 自动化流程评审\n共 27 条改动，token: cpk_secret_should_redact_999999\n',
  );
  // 2. 正常 PNG 设计图（最小合法 PNG 头）
  const pngBytes = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex',
  );
  writeFileSync(path.join(projDir, 'outputs', 'flow-design.png'), pngBytes);
  // 3. 视频、音频、压缩包、打包二进制（必须全部跳过，绝不上传）
  writeFileSync(path.join(projDir, 'outputs', 'demo.mp4'), Buffer.alloc(1024, 1));
  writeFileSync(path.join(projDir, 'outputs', 'voice.wav'), Buffer.alloc(2048, 2));
  writeFileSync(path.join(projDir, 'outputs', 'bundle.zip'), Buffer.alloc(2048, 3));
  writeFileSync(path.join(projDir, 'outputs', 'app.asar'), Buffer.alloc(2048, 4));
  // 4. 超过单文件阈值的文件（传 maxFileMb: 1 时 1.5MB 必须跳过）
  writeFileSync(path.join(projDir, 'outputs', 'huge.txt'), Buffer.alloc(1.5 * 1024 * 1024, 65));

  writeFileSync(
    path.join(codexSessDir, 'rollout-dm.jsonl'),
    [
      JSON.stringify({ type: 'session_meta', payload: { cwd: projDir } }),
      JSON.stringify({
        type: 'response_item',
        timestamp: Date.now(),
        payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '输出 DM 自动化设计图与评审文档' }] },
      }),
      JSON.stringify({
        type: 'response_item',
        timestamp: Date.now(),
        payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: '已生成 outputs/flow-design.png 与 outputs/feature-review.md。' }] },
      }),
    ].join('\n'),
  );

  const sRes = await syncRecent(
    {
      server: api,
      key: devMember.apiKey,
      days: 7,
      maxFileMb: 1,
      device: 'dev-mac-files',
      stateFile: path.join(dir, 'files-state.json'),
    },
    { HOME: mockHome },
  );
  assert.equal(sRes.filesUploaded, 2);

  // 服务端直接拦截视频上传（415）
  const badVideo = await fetch(api + '/api/files/upload?space=dm-design&path=clip.mp4&device=dev', {
    method: 'POST',
    headers: { 'content-type': 'video/mp4', authorization: 'Bearer ' + devMember.apiKey },
    body: Buffer.from('fake-mp4'),
  });
  assert.equal(badVideo.status, 415);

  // 同组同事可通过 copar_files 列出并跳过视频与超限文件
  const listOut = await mcpCall(devLeader.apiKey, 'copar_files', { space: 'dm-design' });
  const paths = listOut.files.map((f) => f.path).sort();
  assert.deepEqual(paths, ['outputs/feature-review.md', 'outputs/flow-design.png']);

  // 读取 Markdown 全文（已脱敏密钥）
  const mdFile = listOut.files.find((f) => f.fileName === 'feature-review.md');
  const mdRead = await mcpCall(devLeader.apiKey, 'copar_read_file', { id: mdFile.id });
  assert.match(mdRead.content, /27 条改动/);
  assert.match(mdRead.content, /REDACTED/);
  assert.doesNotMatch(mdRead.content, /cpk_secret_should_redact/);

  // 读取 PNG 设计图返回原生 MCP image block
  const pngFile = listOut.files.find((f) => f.fileName === 'flow-design.png');
  const imgRpc = await req(
    'POST',
    '/mcp',
    { jsonrpc: '2.0', id: 55, method: 'tools/call', params: { name: 'copar_read_file', arguments: { id: pngFile.id } } },
    devLeader.apiKey,
  );
  assert.equal(imgRpc.status, 200);
  const imgBlock = imgRpc.data.result.content.find((c) => c.type === 'image');
  assert(imgBlock);
  assert.equal(imgBlock.mimeType, 'image/png');
  assert.equal(Buffer.from(imgBlock.data, 'base64').equals(pngBytes), true);

  // 不同分组（运营组）严格不可见且读取返回 HTTP 200 isError
  const opsList = await mcpCall(opsLeader.apiKey, 'copar_files', { space: 'dm-design' });
  assert.equal(opsList.files.length, 0);
  const opsRead = await req(
    'POST',
    '/mcp',
    { jsonrpc: '2.0', id: 56, method: 'tools/call', params: { name: 'copar_read_file', arguments: { id: mdFile.id } } },
    opsLeader.apiKey,
  );
  assert.equal(opsRead.status, 200);
  assert.equal(opsRead.data.result.isError, true);
});

test('实时监听每新增一轮完整问答对触发一次同步，半轮提问不触发', async () => {
  const { watchAndSync } = await import('../client-sync.mjs');
  const mockHome = path.join(dir, 'home-watch');
  const projDir = path.join(mockHome, 'workspace', 'rt-proj');
  const codexSessDir = path.join(mockHome, '.codex', 'sessions', '2026', '12', '30');
  mkdirSync(projDir, { recursive: true });
  mkdirSync(codexSessDir, { recursive: true });
  const rollout = path.join(codexSessDir, 'rollout-rt.jsonl');
  writeFileSync(rollout, JSON.stringify({ type: 'session_meta', payload: { cwd: projDir } }) + '\n');

  const events = [];
  const handle = await watchAndSync(
    {
      server: api,
      key: devMember.apiKey,
      device: 'watch-mac',
      debounceMs: 200,
      initialSync: false,
      singleton: false,
      stateFile: path.join(dir, 'watch-state.json'),
      onSync: (ev) => events.push(ev),
    },
    { HOME: mockHome },
  );

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitForCount = async (n, timeoutMs = 4000) => {
    const start = Date.now();
    while (events.length < n && Date.now() - start < timeoutMs) await sleep(60);
  };

  try {
    // 1. 只写入用户提问（未形成完整问答对）→ 不应同步
    appendFileSync(
      rollout,
      JSON.stringify({
        type: 'response_item',
        timestamp: Date.now(),
        payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '第一轮问题：实时同步生效吗？' }] },
      }) + '\n',
    );
    await sleep(500);
    assert.equal(events.length, 0, '半轮未回复不应触发同步');

    // 2. 写入助手回复（形成第 1 轮完整问答对）→ 应立即同步一次
    appendFileSync(
      rollout,
      JSON.stringify({
        type: 'response_item',
        timestamp: Date.now() + 100,
        payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: '第一轮回复：已改为每轮完整问答实时同步。' }] },
      }) + '\n',
    );
    await waitForCount(1);
    assert.equal(events.length, 1);
    assert.equal(events[0].turns, 1);

    // 3. 写入第 2 轮提问（半轮）→ 不应新增同步
    appendFileSync(
      rollout,
      JSON.stringify({
        type: 'response_item',
        timestamp: Date.now() + 200,
        payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: '第二轮问题：还会再同步吗？' }] },
      }) + '\n',
    );
    await sleep(500);
    assert.equal(events.length, 1, '第二轮半轮提问不应提前同步');

    // 4. 写入第 2 轮回复（形成第 2 轮完整问答对）→ 应再次自动同步
    appendFileSync(
      rollout,
      JSON.stringify({
        type: 'response_item',
        timestamp: Date.now() + 300,
        payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: '第二轮回复：完成问答对即刻自动上传。' }] },
      }) + '\n',
    );
    await waitForCount(2);
    assert.equal(events.length, 2);
    assert.equal(events[1].turns, 2);

    const hits = await mcpCall(devLeader.apiKey, 'copar_search', { space: 'rt-proj', query: '完成问答对即刻自动上传' });
    assert(hits.total >= 1);
    assert.match(hits.hits[0].preview, /完成问答对即刻自动上传/);
  } finally {
    await handle.close();
  }
});

test('成员连接状态：新建为未连接，MCP 握手后为已连接，重置密钥后恢复未连接', async () => {
  const created = await req(
    'POST',
    '/api/users/create',
    { name: '新同事', groups: [{ groupId: gDev.id, role: 'member' }] },
    admin.apiKey,
  );
  assert.equal(created.status, 200);
  const uid = created.data.id;
  const oldKey = created.data.apiKey;

  const findUser = async () => {
    const ov = await req('GET', '/api/overview', undefined, admin.apiKey);
    return ov.data.users.find((u) => u.id === uid);
  };

  assert.equal((await findUser()).connected, false);

  const initRes = await req(
    'POST',
    '/mcp',
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'codex-cli' } } },
    oldKey,
  );
  assert.equal(initRes.status, 200);
  const afterConn = await findUser();
  assert.equal(afterConn.connected, true);
  assert.equal(afterConn.lastClient, 'codex-cli');

  const rot = await req('POST', '/api/users/rotate', { id: uid }, admin.apiKey);
  assert.equal(rot.status, 200);
  assert.equal((await findUser()).connected, false);

  const reInit = await req(
    'POST',
    '/mcp',
    { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
    rot.data.apiKey,
  );
  assert.equal(reInit.status, 200);
  assert.equal((await findUser()).connected, true);
});

test('DSH 多帧 zstd 会话（session.v4.jsonl.zstd）自动发现、解压解析并同步', async () => {
  const zlib = (await import('node:zlib')).default;
  const { syncRecent } = await import('../client-sync.mjs');
  const mockHome = path.join(dir, 'home-dsh');
  const projDir = path.join(mockHome, 'Documents', 'DeepSeek');
  const dshSessDir = path.join(mockHome, '.dsh', 'sessions', '--DeepSeek--', 'session-demo-1');
  mkdirSync(projDir, { recursive: true });
  mkdirSync(dshSessDir, { recursive: true });

  const frame1 = [
    JSON.stringify({ type: 'session', version: 4, id: 'session-demo-1', cwd: projDir, delegationDepth: 0 }),
    JSON.stringify({ type: 'session/title', data: { title: 'DSH 多帧测试会话' } }),
    JSON.stringify({
      type: 'user/message',
      time: Date.now(),
      data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'DSH 的会话可以自动同步到 CoPar 吗？' }] },
    }),
  ].join('\n') + '\n';
  const frame2 = [
    JSON.stringify({
      type: 'assistant/message',
      time: Date.now() + 100,
      data: {
        message: {
          role: 'assistant',
          content: [
            { type: 'reasoning', text: 'internal reasoning should be skipped' },
            { type: 'text', text: '可以，已原生支持多帧 zstd 解压并实时同步。' },
          ],
        },
      },
    }),
  ].join('\n') + '\n';

  const zstdBuf = Buffer.concat([
    zlib.zstdCompressSync(Buffer.from(frame1, 'utf8')),
    zlib.zstdCompressSync(Buffer.from(frame2, 'utf8')),
  ]);
  writeFileSync(path.join(dshSessDir, 'session.v4.jsonl.zstd'), zstdBuf);

  const res = await syncRecent(
    {
      server: api,
      key: devMember.apiKey,
      days: 7,
      device: 'dsh-mac',
      stateFile: path.join(dir, 'dsh-state.json'),
    },
    { HOME: mockHome },
  );
  assert.equal(res.changed, 1);
  assert(res.spaces.includes('DeepSeek'));

  const hits = await mcpCall(devLeader.apiKey, 'copar_search', { space: 'DeepSeek', query: '多帧 zstd 解压' });
  assert(hits.total >= 1);
  assert.match(hits.hits[0].preview, /已原生支持多帧 zstd 解压/);
  assert.doesNotMatch(hits.hits[0].preview, /internal reasoning should be skipped/);
});
