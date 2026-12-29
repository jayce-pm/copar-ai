import { DatabaseSync } from 'node:sqlite';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

export function* appRecords(home, allowed) {
  const stateFile = join(home, 'state_5.sqlite');
  if (!existsSync(stateFile)) return;
  const histories = readdirSync(home)
    .filter((x) => /^thread_history_\d+\.sqlite$/.test(x))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  if (!histories.length) return;
  const meta = new DatabaseSync(stateFile, { readOnly: true });
  const seen = new Set();
  try {
    const rows = meta
      .prepare('SELECT id,cwd,rollout_path FROM threads')
      .all()
      .filter((r) => r.cwd && allowed(r.cwd) && !(r.rollout_path && existsSync(r.rollout_path)));
    for (const f of histories) {
      const db = new DatabaseSync(join(home, f), { readOnly: true });
      try {
        const stmt = db.prepare(
          'SELECT item_json,created_at_ms FROM thread_items WHERE thread_id=? ORDER BY rollout_ordinal,created_at_ms',
        );
        for (const row of rows) {
          if (seen.has(row.id)) continue;
          const records = [{ type: 'session_meta', payload: { cwd: row.cwd, id: row.id } }];
          let mixed = false;
          let corrupted = false;
          for (const x of stmt.iterate(row.id)) {
            let item;
            try {
              item = JSON.parse(x.item_json);
            } catch {
              corrupted = true;
              break;
            }
            if (item.cwd && !allowed(item.cwd)) {
              mixed = true;
              break;
            }
            const role = { userMessage: 'user', agentMessage: 'assistant' }[item.type];
            if (role)
              records.push({
                timestamp: new Date(x.created_at_ms || 0).toISOString(),
                type: 'response_item',
                payload: { type: 'message', role, content: role === 'user' ? item.content : item.text },
              });
          }
          if (corrupted) continue;
          if (mixed || records.length > 1) seen.add(row.id);
          if (!mixed && records.length > 1)
            yield { sid: row.id, raw: records.map((x) => JSON.stringify(x)).join('\n') };
        }
      } finally {
        db.close();
      }
    }
  } finally {
    meta.close();
  }
}
