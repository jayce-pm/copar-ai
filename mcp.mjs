import { hostname } from 'node:os';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[++i];
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const serverUrl = (
  args.server ||
  process.env.COPAR_SERVER ||
  process.env.RELAY_SERVER ||
  'http://127.0.0.1:4318'
).replace(/\/$/, '');
const defaultSpace = '';
const localDevice = args.device || process.env.COPAR_DEVICE || process.env.RELAY_DEVICE || hostname();
const token =
  args.key || args.token || process.env.COPAR_KEY || process.env.COPAR_TOKEN || process.env.RELAY_TOKEN || '';

async function request(method, path, body) {
  const headers = {};
  if (token) headers.authorization = 'Bearer ' + token;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const r = await fetch(serverUrl + path, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || '请求失败 ' + r.status);
  return data;
}

const server = new McpServer(
  { name: 'copar-ai', title: 'CoPar AI', version: '0.4.0' },
  {
    instructions:
      'CoPar AI 跨设备上下文工具。缺少同事或其他设备的历史决策、运营方法或账号操作记录时：泛经验问题先用 copar_sessions 扫会话目录，精确查账号/关键词/文件用 copar_search，确认后用 copar_read 拉取原始全文。回答时务必注明来源（成员、设备、客户端）。',
  },
);

server.registerTool(
  'copar_sessions',
  {
    description:
      '查看团队或其他设备已同步的「会话目录」（一行一条：谁、哪台设备、主题、提问线索、操作足迹）。适合泛经验问题或不确定关键词时先扫目录。',
    inputSchema: {
      space: z.string().optional().describe('可选，按业务空间/项目名过滤'),
      user: z.string().optional().describe('可选，按成员名过滤'),
      device: z.string().optional().describe('可选，按设备名过滤'),
      includeSelf: z.boolean().optional().describe('是否包含本机对话，默认 false'),
      limit: z.number().int().min(1).max(60).optional().describe('返回会话数，默认 20'),
    },
  },
  async ({ space, user, device, includeSelf, limit }) => {
    const qs = new URLSearchParams();
    const s = space ?? defaultSpace;
    if (s) qs.set('space', s);
    if (user) qs.set('user', user);
    if (device) qs.set('device', device);
    if (!includeSelf && !device) qs.set('excludeDevice', localDevice);
    qs.set('limit', String(limit || 20));
    qs.set('fromDevice', localDevice);
    const data = await request('GET', '/api/sessions?' + qs.toString());
    return {
      content: [{ type: 'text', text: JSON.stringify({ localDevice, sessions: data.sessions }) }],
    };
  },
);

server.registerTool(
  'copar_search',
  {
    description:
      '按关键词、账号名、网址或文件名搜索其他设备的历史对话，返回围绕命中词的片段、操作足迹与 turn id / sessionId。',
    inputSchema: {
      query: z.string().describe('搜索关键词、账号名、文件名或问题；留空返回最新记录'),
      space: z.string().optional().describe('可选，按业务空间/项目名过滤'),
      user: z.string().optional().describe('可选，按成员名过滤'),
      device: z.string().optional().describe('可选，按设备名过滤'),
      includeSelf: z.boolean().optional().describe('是否包含本机对话，默认 false'),
      limit: z.number().int().min(1).max(20).optional().describe('返回条数，默认 6'),
    },
  },
  async ({ query, space, user, device, includeSelf, limit }) => {
    const data = await request('POST', '/api/search', {
      query,
      space: space ?? (defaultSpace || undefined),
      user,
      device,
      excludeDevice: includeSelf || device ? undefined : localDevice,
      limit: limit || 6,
      fromDevice: localDevice,
    });
    return { content: [{ type: 'text', text: JSON.stringify(data) }] };
  },
);

server.registerTool(
  'copar_read',
  {
    description:
      '按 turn id（含前后相邻轮）或按 sessionId 读取完整未经改写的原始对话及操作足迹。回答用户时请注明来源成员与设备。',
    inputSchema: {
      id: z.string().optional().describe('copar_search 返回的 turn id（与 sessionId 二选一）'),
      sessionId: z.string().optional().describe('copar_sessions 返回的 sessionId（与 id 二选一）'),
      around: z.number().int().min(0).max(3).optional().describe('按 id 读取时附带前后轮数，默认 1'),
      limit: z.number().int().min(1).max(30).optional().describe('按 sessionId 读取时的轮数上限，默认 12'),
      offset: z.number().int().min(0).optional().describe('按 sessionId 分页偏移，默认 0'),
    },
  },
  async ({ id, sessionId, around, limit, offset }) => {
    const data = await request('POST', '/api/read', {
      id,
      sessionId,
      around: around ?? 1,
      limit,
      offset,
      fromDevice: localDevice,
    });
    return { content: [{ type: 'text', text: JSON.stringify(data) }] };
  },
);

await server.connect(new StdioServerTransport());
