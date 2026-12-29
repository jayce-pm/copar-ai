import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const dir = mkdtempSync(join(tmpdir(), 'copar-pilot-'));
const project = join(dir, 'ops');
const homeB = join(dir, 'device-b');
const port = process.env.PILOT_PORT || '14629';
const serverUrl = 'http://127.0.0.1:' + port;
const adminKey = 'cpk_pilot_admin_test_key_001';

let server;
let client;

try {
  mkdirSync(project, { recursive: true });
  server = spawn(process.execPath, ['server.mjs'], {
    env: {
      ...process.env,
      HOST: '127.0.0.1',
      PORT: port,
      RELAY_DB: join(dir, 'copar.sqlite'),
      ADMIN_NAME: 'Admin',
      ADMIN_KEY: adminKey,
      PUBLIC_URL: serverUrl,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('server failed');
    }),
  ]);

  const adminPost = async (path, body) => {
    const r = await fetch(serverUrl + path, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + adminKey, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(r.status, 200, path);
    return r.json();
  };

  const gOps = await adminPost('/api/groups/create', { name: '运营组' });
  const gDev = await adminPost('/api/groups/create', { name: '产研组' });
  const userB = await adminPost('/api/users/create', {
    name: '林夏',
    groups: [{ groupId: gOps.id, role: 'member' }],
  });
  const userA = await adminPost('/api/users/create', {
    name: '许宁',
    groups: [{ groupId: gOps.id, role: 'member' }],
  });
  const userDev = await adminPost('/api/users/create', {
    name: '周远',
    groups: [{ groupId: gDev.id, role: 'member' }],
  });

  const logsB = join(homeB, '.claude/projects/ops');
  mkdirSync(logsB, { recursive: true });
  writeFileSync(
    join(logsB, 'b.jsonl'),
    [
      '@法语短剧03 限流怎么恢复？',
      '停投 24 小时并更换高冲突封面即可恢复自然流量。',
    ]
      .map((text, i) => {
        const role = i % 2 ? 'assistant' : 'user';
        return JSON.stringify({
          timestamp: '2026-12-14T10:30:00Z',
          type: role,
          cwd: project,
          message: { role, content: [{ type: 'text', text }] },
        });
      })
      .join('\n') + '\n',
  );

  const outB = execFileSync(
    process.execPath,
    ['sync.mjs', '--server', serverUrl, '--key', userB.apiKey, '--device', 'macbook-b', '--project', project, '--space', '法语短剧', '--once'],
    { env: { ...process.env, HOME: homeB, CODEX_HOME: join(homeB, '.codex') }, encoding: 'utf8' },
  );
  assert.match(outB, /changed: 1/);

  client = new Client({ name: 'ops-peer', version: '1.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(serverUrl + '/mcp?key=' + userA.apiKey)),
  );
  const found = JSON.parse(
    (await client.callTool({ name: 'copar_search', arguments: { query: '法语短剧03 限流' } })).content[0].text,
  );
  assert.equal(found.hits.length, 1);
  assert.match(found.hits[0].preview, /停投 24 小时/);
  await client.close();

  const devClient = new Client({ name: 'dev-peer', version: '1.0' });
  await devClient.connect(
    new StreamableHTTPClientTransport(new URL(serverUrl + '/mcp?key=' + userDev.apiKey)),
  );
  const devFound = JSON.parse(
    (await devClient.callTool({ name: 'copar_search', arguments: { query: '法语短剧03' } })).content[0].text,
  );
  assert.equal(devFound.total, 0);
  await devClient.close();

  console.log(
    'CoPar AI Multi-Group Key Auth E2E passed: Ops peer reads Ops context via remote MCP; Dev peer completely isolated.',
  );
} finally {
  if (server && !server.exitCode) server.kill();
  rmSync(dir, { recursive: true, force: true });
}
