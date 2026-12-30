import { createRelayServer } from './server.mjs';

const port = Number(process.env.PORT || 4317);
const { server, store, admin } = createRelayServer(':memory:', {
  demo: true,
  adminName: '管理员',
  publicUrl: 'http://127.0.0.1:' + port,
});

const gDev = store.createGroup(admin, '产研组');
const gOps = store.createGroup(admin, '运营组');

const chen = store.createUser(admin, {
  name: '陈舟',
  groups: [{ groupId: gDev.id, role: 'leader' }],
});
const zhou = store.createUser(admin, {
  name: '周远',
  groups: [{ groupId: gDev.id, role: 'member' }],
});
const lin = store.createUser(admin, {
  name: '林夏',
  groups: [{ groupId: gOps.id, role: 'leader' }],
});
const xu = store.createUser(admin, {
  name: '许宁',
  groups: [
    { groupId: gOps.id, role: 'member' },
    { groupId: gDev.id, role: 'member' },
  ],
});

const hour = 3600000;
const now = Date.now();

store.sync(lin, {
  device: 'MacBook-B',
  space: '法语短剧运营',
  summary: '法语短剧矩阵号日常投放、限流排查与冷启动封面优化复盘。',
  src: 'demo-lin-ops',
  provider: 'antigravity',
  title: '@法语短剧03 曝光断崖下跌后的冷启动复盘',
  actions: ['@法语短剧03', 'studio.youtube.com', 'cover_v2.png'],
  turns: [
    {
      when: now - 5 * hour,
      body: '用户 · @法语短剧03 这周曝光断崖下跌，帮我排查限流原因并定个恢复方案。\n\n助手 · 检查 studio.youtube.com 后台数据，前 3 秒留存从 68% 掉到 31%，建议停投 24 小时，改用高冲突双人特写封面（cover_v2.png）再测。',
      actions: ['@法语短剧03', 'studio.youtube.com', 'cover_v2.png'],
    },
    {
      when: now - 4 * hour,
      body: '用户 · 换封面后数据恢复了吗？\n\n助手 · 新一期 24 小时自然曝光回到 4.2 万，前 3 秒留存回升到 64%。',
      actions: ['@法语短剧03', 'studio.youtube.com'],
    },
  ],
});

store.sync(xu, {
  device: 'Win-Ops',
  space: '渠道投放复盘',
  summary: 'TikTok 与海外买量渠道的 ROI 追踪、素材完播率分析与脚本迭代。',
  src: 'demo-xu-ads',
  provider: 'codex',
  actions: ['ads.tiktok.com'],
  turns: [
    {
      when: now - 3 * hour,
      body: '用户 · 本周 TikTok 投放 ROI 偏低的素材有哪些共性？\n\n助手 · 前 2 秒无字幕钩子的素材完播率低于 15%，建议统一加粗法语大字标题。',
      actions: ['ads.tiktok.com'],
    },
  ],
});
store.setVisibility(lin, { ownerId: xu.id, space: '渠道投放复盘', visibility: 'private' });

store.sync(chen, {
  device: 'MacBook-A',
  space: '视频工作台',
  summary: '多模型视频生成与导出流水线，覆盖任务重试、计费去重与队列监控。',
  src: 'demo-chen-retry',
  provider: 'claude',
  actions: ['retry.ts', 'billing.ts'],
  turns: [
    {
      when: now - 2 * hour,
      body: '用户 · 失败重试为什么要保留原业务 ID？\n\n助手 · 保留原业务 ID，给模型服务生成新的执行 ID，账单按业务 ID 去重避免重复计费。',
      actions: ['retry.ts', 'billing.ts'],
    },
  ],
});

store.sync(zhou, {
  device: 'Mac-Dev2',
  space: 'LaunchDeck',
  summary: '原生 macOS 自定义应用台工具，支持多指手势触发、分组布局与快捷检索。',
  src: 'demo-zhou-ld',
  provider: 'codex',
  actions: ['Package.swift'],
  turns: Array.from({ length: 8 }, (_, i) => ({
    when: now - (9 - i) * 600000,
    body: `用户 · LaunchDeck 第 ${i + 1} 轮调优：多指手势阈值如何设置？\n\n助手 · 建议第 ${i + 1} 步把捏合阈值设为 ${(0.15 + i * 0.01).toFixed(2)}，并保留 250ms 防误触冷却。`,
    actions: ['Package.swift'],
  })),
});

store.upsertFile(
  zhou,
  { space: 'LaunchDeck', relPath: 'docs/gesture-spec.md', device: 'Mac-Dev2', mimeType: 'text/markdown' },
  Buffer.from('# LaunchDeck 手势规范\n\n- 捏合触发阈值：0.18\n- 防误触冷却：250ms\n'),
);
store.upsertFile(
  zhou,
  { space: 'LaunchDeck', relPath: 'assets/preview.png', device: 'Mac-Dev2', mimeType: 'image/png' },
  Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex',
  ),
);

store.sync(zhou, {
  device: 'Mac-Dev2',
  space: 'wifi',
  summary: '顺手问了一句公司 WiFi 证书怎么重装。',
  src: 'demo-zhou-wifi',
  provider: 'codex',
  turns: [
    {
      when: now - 30 * 60000,
      body: '用户 · 办公室 WiFi 连不上怎么办？\n\n助手 · 在系统设置里删除旧配置文件重新信任证书即可。',
    },
  ],
});

store.search(zhou, { query: '失败重试', fromDevice: '周远 · Mac-Dev2' });
store.search(lin, { query: '投放 ROI', fromDevice: '林夏 · MacBook-B' });

server.listen(port, '127.0.0.1', () => console.log('CoPar AI 演示控制台已启动 http://127.0.0.1:' + port));
