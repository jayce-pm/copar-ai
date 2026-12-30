import React, { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  Button,
  Checkbox,
  ComboBox,
  Drawer,
  EmptyState,
  Input,
  ListBox,
  Modal,
  SearchField,
  Select,
  Switch,
  Table,
  Toast,
  toast,
  useOverlayState,
} from '@heroui/react';
import {
  Activity,
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowUpNarrowWide,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileImage,
  FileText,
  FolderLock,
  LogOut,
  MessageSquareText,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';

const fmtBytes = (n) => {
  const b = Number(n || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(b < 10240 ? 1 : 0)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
};

const DRAWER_PAGE_SIZE = 5;

const AVA_COLORS = ['#2563eb', '#0ea5e9', '#6366f1', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6'];
const GROUP_DOTS = ['#2563eb', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#0ea5e9'];

function hashIndex(text, mod) {
  let h = 0;
  for (const ch of String(text || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % mod;
}

const avaColor = (name) => AVA_COLORS[hashIndex(name, AVA_COLORS.length)];
const groupDot = (name) => GROUP_DOTS[hashIndex(name, GROUP_DOTS.length)];

const providerLabel = (p) =>
  ({
    claude: 'Claude Code',
    codex: 'Codex',
    antigravity: 'Antigravity',
    workbuddy: 'WorkBuddy',
    doubao: '豆包工作',
    dsh: 'DSH',
  })[p] || p;

const fmtRel = (t) => {
  if (!t) return '';
  const diff = Math.round((Date.now() - t) / 60000);
  if (diff < 1) return '刚刚';
  if (diff < 60) return `${diff} 分钟前`;
  if (diff < 1440) return `${Math.floor(diff / 60)} 小时前`;
  const d = new Date(t);
  return `${d.getMonth() + 1}月${d.getDate()}日`;
};

const fmtDate = (t) =>
  t
    ? new Date(t).toLocaleString('zh-CN', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

const fmtTime = (t) =>
  t
    ? new Date(t).toLocaleTimeString('zh-CN', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : '';

function TagChip({ children, dot, tone = 'neutral' }) {
  const tones = {
    neutral: { bg: '#f4f4f5', fg: '#52525b' },
    blue: { bg: '#eff6ff', fg: '#1d4ed8' },
    green: { bg: '#ecfdf5', fg: '#047857' },
    amber: { bg: '#fffbeb', fg: '#b45309' },
    red: { bg: '#fef2f2', fg: '#dc2626' },
    purple: { bg: '#f5f3ff', fg: '#6d28d9' },
  };
  const t = tones[tone] || tones.neutral;
  return (
    <span className="tagchip" style={{ background: t.bg, color: t.fg }}>
      {dot ? <span className="dot" style={{ background: dot }} /> : null}
      {children}
    </span>
  );
}

function HeroSelect({
  ariaLabel,
  value,
  onChange,
  options,
  className = 'w-[148px]',
  variant = 'primary',
}) {
  return (
    <Select
      aria-label={ariaLabel}
      className={className}
      variant={variant}
      value={value}
      onChange={(v) => onChange(v == null ? '' : String(v))}
    >
      <Select.Trigger>
        <Select.Value />
        <Select.Indicator />
      </Select.Trigger>
      <Select.Popover>
        <ListBox>
          {options.map((o) => (
            <ListBox.Item key={o.id} id={o.id} textValue={o.name}>
              {o.name}
              <ListBox.ItemIndicator />
            </ListBox.Item>
          ))}
        </ListBox>
      </Select.Popover>
    </Select>
  );
}

function ProviderIcon({ provider, size = 14 }) {
  const label = providerLabel(provider);
  const p = String(provider || '').toLowerCase();
  if (p === 'antigravity') {
    return (
      <span
        title={label}
        aria-label={label}
        className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-[6px] bg-zinc-100"
      >
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <defs>
            <linearGradient id="agy-g" x1="3" y1="20" x2="21" y2="4" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4285F4" />
              <stop offset="40%" stopColor="#34A853" />
              <stop offset="72%" stopColor="#FBBC04" />
              <stop offset="100%" stopColor="#EA4335" />
            </linearGradient>
          </defs>
          <path
            d="M4.5 19.5C7.2 13.4 9.6 4.5 12 4.5s4.8 8.9 7.5 15c.5 1.1-.7 1.9-1.7 1.1-2-1.6-3.9-3.1-5.8-3.1s-3.8 1.5-5.8 3.1c-1 .8-2.2 0-1.7-1.1Z"
            fill="url(#agy-g)"
          />
        </svg>
      </span>
    );
  }
  if (p === 'claude') {
    return (
      <span
        title={label}
        aria-label={label}
        className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-[6px] bg-[#fdf3ef]"
      >
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path
            d="M12 2.5v19M4.8 6.8l14.4 10.4M19.2 6.8L4.8 17.2M3 12h18"
            stroke="#d97757"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }
  if (p === 'codex') {
    return (
      <span
        title={label}
        aria-label={label}
        className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-[6px] bg-zinc-100"
      >
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path
            d="M20.6 9.8a5.2 5.2 0 0 0-.4-4.3 5.3 5.3 0 0 0-5.7-2.5 5.2 5.2 0 0 0-3.9-1.7 5.3 5.3 0 0 0-5 3.6 5.2 5.2 0 0 0-3.5 2.5 5.3 5.3 0 0 0 .6 6.2 5.2 5.2 0 0 0 .4 4.3 5.3 5.3 0 0 0 5.7 2.5 5.2 5.2 0 0 0 3.9 1.7 5.3 5.3 0 0 0 5-3.6 5.2 5.2 0 0 0 3.5-2.5 5.3 5.3 0 0 0-.6-6.2ZM12.7 20.6a3.9 3.9 0 0 1-2.5-.9l.1-.1 4.2-2.4a.7.7 0 0 0 .3-.6v-5.8l1.8 1v4.9a3.9 3.9 0 0 1-3.9 3.9Zm-8.5-3.6a3.9 3.9 0 0 1-.5-2.6l.1.1 4.2 2.4a.7.7 0 0 0 .7 0l5-2.9v2l-4.2 2.5a3.9 3.9 0 0 1-5.3-1.5ZM3.1 8a3.9 3.9 0 0 1 2-1.7v5a.7.7 0 0 0 .3.6l5 2.9-1.8 1-4.2-2.4A3.9 3.9 0 0 1 3.1 8Zm14.4 3.4-5-2.9 1.8-1 4.2 2.4a3.9 3.9 0 0 1-.6 7.1v-5a.7.7 0 0 0-.4-.6Zm1.8-2.6-.1-.1-4.2-2.4a.7.7 0 0 0-.7 0l-5 2.9v-2l4.2-2.5a3.9 3.9 0 0 1 5.8 4.1ZM8.3 12.5l-1.8-1V6.6a3.9 3.9 0 0 1 6.4-3l-.1.1-4.2 2.4a.7.7 0 0 0-.3.6v5.8Zm1-2.1 2.7-1.5 2.7 1.5v3.1L12 15l-2.7-1.5v-3.1Z"
            fill="#18181b"
          />
        </svg>
      </span>
    );
  }
  if (p === 'workbuddy') {
    return (
      <span
        title={label}
        aria-label={label}
        className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-[6px] bg-[#eef5ff]"
      >
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path
            d="M3.5 6.5 7 18l5-8.5L17 18l3.5-11.5"
            stroke="#006eff"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }
  if (p === 'doubao') {
    return (
      <span
        title={label}
        aria-label={label}
        className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-[6px] bg-[#edf6ff]"
      >
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="8.5" fill="#3273ff" />
          <circle cx="9.2" cy="11.5" r="1.4" fill="#ffffff" />
          <circle cx="14.8" cy="11.5" r="1.4" fill="#ffffff" />
          <path
            d="M9.5 15.2c1.4 1.1 3.6 1.1 5 0"
            stroke="#ffffff"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      </span>
    );
  }
  if (p === 'dsh') {
    return (
      <span
        title={label}
        aria-label={label}
        className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-[6px] bg-[#eef2ff]"
      >
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <path
            d="M5 7h5.5a5 5 0 0 1 0 10H5V7Zm10.5 3.2c1.4-.9 3.5-.3 3.5 1.3s-2.1 2.2-3.5 1.3"
            stroke="#4f46e5"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    );
  }
  return (
    <span
      title={label}
      aria-label={label}
      className="inline-flex size-[22px] shrink-0 items-center justify-center rounded-[6px] bg-zinc-100 text-[10px] font-bold text-zinc-600"
    >
      {label.slice(0, 1).toUpperCase()}
    </span>
  );
}

function BrandMark({ size = 26 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" shapeRendering="crispEdges" className="shrink-0">
      <path
        fill="#06aef0"
        d="M5 0h4v1h2v1h1v1h1v3h1v7h-1v1h-2v-1h-1v-1h-1v1h-1v1h-2v-1h-1v-1h-1v1h-1v1h-2v-1h-1v-7h1v-3h1v-1h1v-1h2z"
      />
      <path
        fill="#ffffff"
        d="M4 3h2v1h1v3h-1v1h-2v-1h-1v-3h1zM10 3h2v1h1v3h-1v1h-2v-1h-1v-3h1z"
      />
      <path fill="#1e0cb1" d="M5 5h2v2h-2zM11 5h2v2h-2z" />
    </svg>
  );
}

function parseQA(body) {
  const parts = String(body || '').split(/\n\n(?=(?:用户|助手) · )/);
  const rows = [];
  for (const part of parts) {
    const m = part.match(/^(用户|助手) · ([\s\S]*)$/);
    if (!m) return null;
    rows.push({ role: m[1] === '用户' ? 'user' : 'assistant', text: m[2] });
  }
  return rows.length ? rows : null;
}

function QABody({ body }) {
  const rows = parseQA(body);
  if (!rows) {
    return <div className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-zinc-700">{body}</div>;
  }
  return (
    <div className="flex flex-col gap-2.5">
      {rows.map((row, idx) => (
        <div key={idx} className="grid grid-cols-[22px_minmax(0,1fr)] items-start gap-2.5">
          <span
            className="mt-0.5 grid size-[20px] place-items-center rounded text-[11px] font-semibold"
            style={
              row.role === 'user'
                ? { background: '#f4f4f5', color: '#3f3f46' }
                : { background: '#eff6ff', color: '#1d4ed8' }
            }
          >
            {row.role === 'user' ? '问' : '答'}
          </span>
          <div
            className={
              row.role === 'user'
                ? 'whitespace-pre-wrap break-words text-[13px] font-semibold leading-relaxed text-zinc-900'
                : 'whitespace-pre-wrap break-words text-[13px] leading-relaxed text-zinc-700'
            }
          >
            {row.text}
          </div>
        </div>
      ))}
    </div>
  );
}

function LoginBackdrop() {
  const ref = useRef(null);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    let frame = 0;
    const move = (e) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const el = ref.current;
        if (!el) return;
        el.style.setProperty('--mx', ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
        el.style.setProperty('--my', ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
      });
    };
    window.addEventListener('pointermove', move);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
    };
  }, []);

  return (
    <div className="lb-scene" aria-hidden="true" ref={ref}>
      <div className="lb-wash" />
      <div className="lb-dots" />
      <div className="lb-cluster">
        <div className="lb-item lb-a">
          <div className="lb-float lb-card">
            <div className="lb-card-h">
              <TagChip dot="#10b981" tone="green">组内公开</TagChip>
              <span className="text-[11px] font-semibold text-slate-400">Codex</span>
            </div>
            <div className="lb-card-title">LaunchDeck 手势调优</div>
            <i style={{ width: '82%' }} />
            <i style={{ width: '58%' }} className="lb-dim" />
            <div className="lb-card-f">
              <b>产研组 · 39 轮</b>
              <span className="lb-avas">
                <em style={{ background: '#2563eb' }} />
                <em style={{ background: '#0ea5e9' }} />
              </span>
            </div>
          </div>
        </div>

        <div className="lb-item lb-c">
          <div className="lb-float lb-card" style={{ width: 256 }}>
            <div className="lb-card-h">
              <TagChip dot="#2563eb" tone="blue">MCP 按需检索</TagChip>
              <span className="text-[11px] font-semibold text-slate-400">copar_read</span>
            </div>
            <div className="lb-card-title">跨设备读取原文与足迹</div>
            <i style={{ width: '90%' }} />
            <i style={{ width: '74%' }} className="lb-dim" />
            <i style={{ width: '52%' }} className="lb-dim" />
          </div>
        </div>

        <div className="lb-item lb-b">
          <div className="lb-float lb-card">
            <div className="lb-card-h">
              <TagChip dot="#f59e0b" tone="amber">仅组长可见</TagChip>
              <span className="text-[11px] font-semibold text-slate-400">运营组</span>
            </div>
            <div className="lb-card-title">渠道投放 ROI 复盘</div>
            <i style={{ width: '76%' }} />
            <i style={{ width: '48%' }} className="lb-dim" />
          </div>
        </div>

        <div className="lb-item lb-d">
          <div className="lb-float lb-card">
            <div className="lb-card-h">
              <TagChip dot="#6366f1" tone="purple">Antigravity</TagChip>
              <span className="text-[11px] font-semibold text-slate-400">已同步</span>
            </div>
            <i style={{ width: '70%' }} />
            <i style={{ width: '46%' }} className="lb-dim" />
          </div>
        </div>

        <div className="lb-item lb-p">
          <div className="lb-float lb-pill">
            <span className="lb-dot" />
            组间严格隔离 · 密钥绑定成员
          </div>
        </div>

        <div className="lb-item lb-t">
          <div className="lb-float lb-pill">
            <span className="lb-avas">
              {['#2563eb', '#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6'].map((c) => (
                <em key={c} style={{ background: c }} />
              ))}
            </span>
            多客户端上下文实时协同
          </div>
        </div>
      </div>
    </div>
  );
}

const NAV = [
  { id: 'members', name: '成员与密钥', icon: Users },
  { id: 'spaces', name: '项目权限', icon: FolderLock },
  { id: 'library', name: '对话库', icon: MessageSquareText },
  { id: 'activity', name: '调用记录', icon: Activity },
];
const PAGE_TITLE = Object.fromEntries(NAV.map((n) => [n.id, n.name]));

const actionTone = (action) => {
  if (action === '同步对话') return { tone: 'blue', dot: '#2563eb' };
  if (action === '设为不公开') return { tone: 'amber', dot: '#f59e0b' };
  if (action === '设为公开' || action === '设为组内公开') return { tone: 'green', dot: '#10b981' };
  return { tone: 'purple', dot: '#6366f1' };
};

function ConsoleApp() {
  const [info, setInfo] = useState(null);
  const [overview, setOverview] = useState(null);
  const [loginKey, setLoginKey] = useState('');
  const [loginErr, setLoginErr] = useState('');
  const [authLoading, setAuthLoading] = useState(true);
  const [page, setPage] = useState('members');

  const [groupFilter, setGroupFilter] = useState('');
  const [memberQuery, setMemberQuery] = useState('');
  const [spaceGroupFilter, setSpaceGroupFilter] = useState('');
  const [spaceOwnerFilters, setSpaceOwnerFilters] = useState([]);
  const [ownerSearch, setOwnerSearch] = useState('');
  const [spaceQuery, setSpaceQuery] = useState('');
  const [showHiddenSpaces, setShowHiddenSpaces] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [editGroupForm, setEditGroupForm] = useState({ id: '', name: '', leaderId: '' });
  const [confirmDeleteGroup, setConfirmDeleteGroup] = useState(false);

  const [peers, setPeers] = useState([]);
  const [deviceFilter, setDeviceFilter] = useState('');
  const [libQuery, setLibQuery] = useState('');
  const [sessions, setSessions] = useState([]);
  const [searchHits, setSearchHits] = useState([]);

  const [activities, setActivities] = useState([]);
  const [actFilter, setActFilter] = useState('');
  const [actQuery, setActQuery] = useState('');

  const [copiedUserId, setCopiedUserId] = useState('');
  const [revealedKeys, setRevealedKeys] = useState({});
  const [editUser, setEditUser] = useState(null);
  const [userForm, setUserForm] = useState({ name: '', isAdmin: false, groups: [] });

  const [spaceViewMode, setSpaceViewMode] = useState('curated');
  const [expandedMinorCats, setExpandedMinorCats] = useState({});
  const [spaceCategoryFilters, setSpaceCategoryFilters] = useState([]);
  const [categorySearch, setCategorySearch] = useState('');

  const [drawerSession, setDrawerSession] = useState(null);
  const [drawerLoading, setDrawerLoading] = useState(false);
  const [drawerLoadingMore, setDrawerLoadingMore] = useState(false);
  const [drawerTab, setDrawerTab] = useState('chat');
  const [drawerQuery, setDrawerQuery] = useState('');
  const [drawerSort, setDrawerSort] = useState('asc');
  const [drawerFiles, setDrawerFiles] = useState([]);
  const [drawerFilesLoading, setDrawerFilesLoading] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);
  const [previewText, setPreviewText] = useState('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const drawerBodyRef = useRef(null);
  const drawerSentinelRef = useRef(null);
  const drawerReqId = useRef(0);

  const groupModal = useOverlayState();
  const editGroupModal = useOverlayState();
  const userModal = useOverlayState();

  const api = useCallback(async (method, path, body) => {
    const r = await fetch(path, {
      method,
      ...(body !== undefined
        ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
        : {}),
    });
    const data = await r.json();
    if (!r.ok) {
      if (r.status === 401 && path !== 'api/login') setOverview(null);
      throw new Error(data.error || '请求失败');
    }
    return data;
  }, []);

  const loadOverview = useCallback(async () => {
    const data = await api('GET', 'api/overview');
    setOverview(data);
    return data;
  }, [api]);

  const loadLibrary = useCallback(
    async (qText = libQuery, dev = deviceFilter) => {
      const [pData, listData] = await Promise.all([
        api('GET', 'api/peers'),
        qText.trim()
          ? api('POST', 'api/search', {
              query: qText.trim(),
              device: dev || undefined,
              limit: 40,
              full: true,
            })
          : api(
              'GET',
              'api/sessions?limit=60' + (dev ? '&device=' + encodeURIComponent(dev) : ''),
            ),
      ]);
      setPeers(pData.peers || []);
      if (qText.trim()) setSearchHits(listData.hits || []);
      else setSessions(listData.sessions || []);
    },
    [api, libQuery, deviceFilter],
  );

  const loadActivity = useCallback(async () => {
    const data = await api('GET', 'api/activity?limit=100');
    setActivities(data.items || []);
  }, [api]);

  useEffect(() => {
    (async () => {
      try {
        const meta = await api('GET', 'api/info');
        setInfo(meta);
        try {
          await loadOverview();
        } catch {
          setOverview(null);
        }
      } catch (e) {
        toast(e.message, { variant: 'danger' });
      } finally {
        setAuthLoading(false);
      }
    })();
  }, [api, loadOverview]);

  useEffect(() => {
    if (!overview) return;
    if (page === 'library') {
      const t = setTimeout(
        () => void loadLibrary().catch((e) => toast(e.message, { variant: 'danger' })),
        140,
      );
      return () => clearTimeout(t);
    }
    if (page === 'activity') {
      void loadActivity().catch((e) => toast(e.message, { variant: 'danger' }));
      const iv = setInterval(() => void loadActivity().catch(() => {}), 4000);
      return () => clearInterval(iv);
    }
  }, [overview, page, libQuery, deviceFilter, loadLibrary, loadActivity]);

  const doLogin = async (payload) => {
    setLoginErr('');
    try {
      await api('POST', 'api/login', payload);
      setLoginKey('');
      setDrawerSession(null);
      await loadOverview();
    } catch (e) {
      setLoginErr(e.message);
    }
  };

  const doLogout = async () => {
    await api('POST', 'api/logout', {});
    setOverview(null);
    setPage('members');
  };

  const handleCreateGroup = async (e) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    try {
      await api('POST', 'api/groups/create', { name: newGroupName.trim() });
      setNewGroupName('');
      groupModal.close();
      await loadOverview();
      toast('分组已创建');
    } catch (err) {
      toast(err.message, { variant: 'danger' });
    }
  };

  const openEditGroup = () => {
    const g = overview?.groups?.find((x) => x.id === groupFilter);
    if (!g) return;
    const leader = overview?.users?.find((u) =>
      u.groups.some((m) => m.groupId === g.id && m.role === 'leader'),
    );
    setEditGroupForm({ id: g.id, name: g.name, leaderId: leader?.id || '' });
    setConfirmDeleteGroup(false);
    editGroupModal.open();
  };

  const handleUpdateGroup = async (e) => {
    e.preventDefault();
    if (!editGroupForm.name.trim()) return;
    try {
      await api('POST', 'api/groups/update', {
        id: editGroupForm.id,
        name: editGroupForm.name.trim(),
        leaderId: editGroupForm.leaderId,
      });
      editGroupModal.close();
      await loadOverview();
      toast('分组已更新');
    } catch (err) {
      toast(err.message, { variant: 'danger' });
    }
  };

  const handleDeleteGroup = async (gid) => {
    try {
      await api('POST', 'api/groups/delete', { id: gid });
      if (groupFilter === gid) setGroupFilter('');
      if (spaceGroupFilter === gid) setSpaceGroupFilter('');
      editGroupModal.close();
      await loadOverview();
      toast('分组已删除');
    } catch (err) {
      toast(err.message, { variant: 'danger' });
    }
  };

  const openCreateUser = () => {
    setEditUser(null);
    const defaultGroups = overview?.groups?.[0]
      ? [{ groupId: overview.groups[0].id, role: 'member' }]
      : [];
    setUserForm({ name: '', isAdmin: false, groups: defaultGroups });
    userModal.open();
  };

  const openEditUser = (u) => {
    setEditUser(u);
    setUserForm({
      name: u.name,
      isAdmin: u.isAdmin,
      groups: u.groups.map((g) => ({ groupId: g.groupId, role: g.role })),
    });
    userModal.open();
  };

  const toggleUserGroup = (gid) => {
    setUserForm((prev) => {
      const exists = prev.groups.some((g) => g.groupId === gid);
      return {
        ...prev,
        groups: exists
          ? prev.groups.filter((g) => g.groupId !== gid)
          : [...prev.groups, { groupId: gid, role: 'member' }],
      };
    });
  };

  const setUserGroupRole = (gid, role) => {
    setUserForm((prev) => ({
      ...prev,
      groups: prev.groups.map((g) => (g.groupId === gid ? { ...g, role } : g)),
    }));
  };

  const buildSetupBundle = useCallback(
    (u) => {
      const url = (info?.publicUrl || location.origin + location.pathname.replace(/\/$/, '')).replace(
        /\/$/,
        '',
      );
      const key = u.apiKey;
      return [
        `请帮我安装并接入 CoPar AI（成员：${u.name}），接入后可随时查询团队跨设备上下文并自动同步工作项目。`,
        `请直接读取并按文档执行：${url}/install.md`,
        `我的个人密钥：${key}`,
      ].join('\n');
    },
    [info],
  );

  const copySetupFor = useCallback(
    async (u, prefix = '已复制 ') => {
      if (!u?.apiKey) return;
      const text = buildSetupBundle(u);
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        setCopiedUserId(u.id);
        setTimeout(() => setCopiedUserId((cur) => (cur === u.id ? '' : cur)), 1800);
        toast(`${prefix}${u.name} 的安装指令与密钥`);
      } catch {
        toast('复制失败，请检查浏览器剪贴板权限', { variant: 'warning' });
      }
    },
    [buildSetupBundle],
  );

  const handleSaveUser = async (e) => {
    e.preventDefault();
    if (!userForm.name.trim()) return;
    try {
      if (editUser) {
        await api('POST', 'api/users/update', {
          id: editUser.id,
          name: userForm.name.trim(),
          isAdmin: userForm.isAdmin,
          groups: userForm.groups,
        });
        toast('成员已更新');
      } else {
        const created = await api('POST', 'api/users/create', {
          name: userForm.name.trim(),
          isAdmin: userForm.isAdmin,
          groups: userForm.groups,
        });
        await copySetupFor(created, '已创建并复制 ');
      }
      userModal.close();
      await loadOverview();
    } catch (err) {
      toast(err.message, { variant: 'danger' });
    }
  };

  const handleToggleEnabled = async (u) => {
    try {
      await api('POST', 'api/users/update', { id: u.id, enabled: !u.enabled });
      await loadOverview();
      toast(u.enabled ? '已禁用 ' + u.name : '已启用 ' + u.name);
    } catch (err) {
      toast(err.message, { variant: 'danger' });
    }
  };

  const handleRotateKey = async (u) => {
    try {
      const res = await api('POST', 'api/users/rotate', { id: u.id });
      await loadOverview();
      await copySetupFor({ ...u, apiKey: res.apiKey }, '已重置并复制 ');
    } catch (err) {
      toast(err.message, { variant: 'danger' });
    }
  };

  const handleVisibility = async (sp, nextPublic) => {
    try {
      await api('POST', 'api/visibility', {
        ownerId: sp.ownerId,
        space: sp.space,
        visibility: nextPublic ? 'group' : 'private',
      });
      await loadOverview();
      toast(`${sp.ownerName} · ${sp.space}${nextPublic ? ' 已组内公开' : ' 已设为仅组长可见'}`);
    } catch (err) {
      toast(err.message, { variant: 'danger' });
    }
  };

  const handleToggleHidden = async (sp, nextHidden) => {
    try {
      await api('POST', 'api/space/hidden', {
        ownerId: sp.ownerId,
        space: sp.space,
        hidden: nextHidden,
      });
      const fresh = await loadOverview();
      if (!nextHidden && !(fresh?.spaces || []).some((x) => x.hidden)) {
        setShowHiddenSpaces(false);
      }
      toast(`${sp.ownerName} · ${sp.space}${nextHidden ? ' 已隐藏（不显示）' : ' 已恢复显示'}`);
    } catch (err) {
      toast(err.message, { variant: 'danger' });
    }
  };

  const fetchSessionTurns = useCallback(
    async (sessionId, { offset = 0, order = 'asc', query = '', append = false } = {}) => {
      const rid = ++drawerReqId.current;
      if (append) setDrawerLoadingMore(true);
      else setDrawerLoading(true);
      try {
        const res = await api('POST', 'api/read', {
          sessionId,
          offset,
          limit: DRAWER_PAGE_SIZE,
          order,
          query,
        });
        if (rid !== drawerReqId.current) return;
        setDrawerSession((prev) => {
          if (!prev || prev.kind !== 'session' || prev.meta.sessionId !== sessionId) return prev;
          const nextTurns = append ? [...prev.turns, ...(res.turns || [])] : res.turns || [];
          return {
            ...prev,
            turns: nextTurns,
            totalMatched: Number(res.totalMatched ?? res.session?.totalTurns ?? nextTurns.length),
            totalTurns: Number(res.session?.totalTurns ?? nextTurns.length),
            hasMore: Boolean(res.hasMore),
            meta: {
              ...prev.meta,
              ownerId: prev.meta.ownerId || res.session?.ownerId || '',
            },
          };
        });
      } catch (err) {
        if (rid === drawerReqId.current) {
          toast(err.message, { variant: 'danger' });
          if (!append) setDrawerSession(null);
        }
      } finally {
        if (rid === drawerReqId.current) {
          setDrawerLoading(false);
          setDrawerLoadingMore(false);
        }
      }
    },
    [api],
  );

  const fetchDrawerFiles = useCallback(
    async (meta, { order = 'asc', query = '' } = {}) => {
      if (!meta?.space) {
        setDrawerFiles([]);
        return;
      }
      setDrawerFilesLoading(true);
      try {
        const qs = new URLSearchParams({ space: meta.space, order, limit: '200' });
        if (meta.ownerId) qs.set('ownerId', meta.ownerId);
        if (query.trim()) qs.set('query', query.trim());
        const res = await api('GET', 'api/files?' + qs.toString());
        setDrawerFiles(res.files || []);
      } catch (err) {
        toast(err.message, { variant: 'danger' });
      } finally {
        setDrawerFilesLoading(false);
      }
    },
    [api],
  );

  const openFilePreview = useCallback(async (f) => {
    setPreviewFile(f);
    setPreviewText('');
    if (f.isText || f.mimeType === 'image/svg+xml') {
      setPreviewLoading(true);
      try {
        const r = await fetch('api/files/download?id=' + encodeURIComponent(f.id));
        if (!r.ok) throw new Error('读取文件失败');
        setPreviewText(await r.text());
      } catch (err) {
        toast(err.message, { variant: 'danger' });
      } finally {
        setPreviewLoading(false);
      }
    }
  }, []);

  const openSessionDetail = async (s) => {
    setDrawerTab('chat');
    setDrawerQuery('');
    setDrawerSort('asc');
    setDrawerFiles([]);
    setPreviewFile(null);
    setPreviewText('');
    setDrawerSession({
      kind: 'session',
      meta: s,
      turns: [],
      totalMatched: 0,
      totalTurns: 0,
      hasMore: false,
    });
  };

  const openHitDetail = async (hit) => {
    setDrawerTab('chat');
    setDrawerQuery('');
    setDrawerSort('asc');
    setDrawerFiles([]);
    setPreviewFile(null);
    setPreviewText('');
    setDrawerSession({ kind: 'hit', meta: hit, blocks: [] });
    setDrawerLoading(true);
    try {
      const res = await api('POST', 'api/read', { id: hit.id, around: 1 });
      const blocks = [
        ...(res.before || []).map((x) => ({ label: '上一轮', body: x.body, when: x.when })),
        { label: '命中轮次', body: hit.body, when: hit.when, current: true },
        ...(res.after || []).map((x) => ({ label: '下一轮', body: x.body, when: x.when })),
      ];
      setDrawerSession({ kind: 'hit', meta: hit, blocks });
    } catch (err) {
      toast(err.message, { variant: 'danger' });
      setDrawerSession(null);
    } finally {
      setDrawerLoading(false);
    }
  };

  const activeDrawerSessionId = drawerSession?.kind === 'session' ? drawerSession.meta.sessionId : '';
  const activeDrawerSpace = drawerSession?.meta?.space || '';
  const activeDrawerOwnerId = drawerSession?.meta?.ownerId || '';

  useEffect(() => {
    if (!drawerSession) return;
    const t = setTimeout(() => {
      if (drawerTab === 'chat' && activeDrawerSessionId) {
        void fetchSessionTurns(activeDrawerSessionId, {
          offset: 0,
          order: drawerSort,
          query: drawerQuery,
          append: false,
        });
      } else if (drawerTab === 'files' && activeDrawerSpace) {
        void fetchDrawerFiles(
          { space: activeDrawerSpace, ownerId: activeDrawerOwnerId },
          { order: drawerSort, query: drawerQuery },
        );
      }
    }, drawerQuery ? 200 : 0);
    return () => clearTimeout(t);
  }, [
    drawerTab,
    drawerQuery,
    drawerSort,
    activeDrawerSessionId,
    activeDrawerSpace,
    activeDrawerOwnerId,
    fetchSessionTurns,
    fetchDrawerFiles,
  ]);

  const handleDrawerScroll = useCallback(
    (e) => {
      if (
        drawerTab !== 'chat' ||
        drawerSession?.kind !== 'session' ||
        !drawerSession.hasMore ||
        drawerLoading ||
        drawerLoadingMore
      )
        return;
      const el = e.currentTarget;
      if (el.scrollTop > 16 && el.scrollTop + el.clientHeight >= el.scrollHeight - 140) {
        void fetchSessionTurns(drawerSession.meta.sessionId, {
          offset: drawerSession.turns.length,
          order: drawerSort,
          query: drawerQuery,
          append: true,
        });
      }
    },
    [
      drawerTab,
      drawerSession,
      drawerLoading,
      drawerLoadingMore,
      drawerSort,
      drawerQuery,
      fetchSessionTurns,
    ],
  );

  const filteredUsers = useMemo(() => {
    const list = overview?.users || [];
    const q = memberQuery.trim().toLowerCase();
    return list.filter((u) => {
      if (groupFilter && !u.groups.some((g) => g.groupId === groupFilter)) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.groups.some((g) => g.groupName.toLowerCase().includes(q))
      );
    });
  }, [overview, groupFilter, memberQuery]);

  const hiddenSpacesCount = useMemo(
    () => (overview?.spaces || []).filter((sp) => sp.hidden).length,
    [overview],
  );

  const selectableCategories = useMemo(() => {
    const counts = new Map();
    const users = overview?.users || [];
    for (const sp of overview?.spaces || []) {
      if (Boolean(sp.hidden) !== showHiddenSpaces) continue;
      if (spaceGroupFilter) {
        const owner = users.find((u) => u.id === sp.ownerId);
        if (!owner?.groups.some((g) => g.groupId === spaceGroupFilter)) continue;
      }
      if (spaceOwnerFilters.length > 0 && !spaceOwnerFilters.includes(sp.ownerId)) continue;
      const cat = sp.category || '日常问答';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ id: name, name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'zh-CN'));
  }, [overview, showHiddenSpaces, spaceGroupFilter, spaceOwnerFilters]);

  const filteredSpaces = useMemo(() => {
    const list = overview?.spaces || [];
    const users = overview?.users || [];
    const q = spaceQuery.trim().toLowerCase();
    return list.filter((sp) => {
      if (Boolean(sp.hidden) !== showHiddenSpaces) return false;
      if (spaceOwnerFilters.length > 0 && !spaceOwnerFilters.includes(sp.ownerId)) return false;
      if (
        spaceCategoryFilters.length > 0 &&
        !spaceCategoryFilters.includes(sp.category || '日常问答')
      )
        return false;
      if (spaceGroupFilter) {
        const owner = users.find((u) => u.id === sp.ownerId);
        if (!owner?.groups.some((g) => g.groupId === spaceGroupFilter)) return false;
      }
      if (!q) return true;
      return (
        sp.space.toLowerCase().includes(q) ||
        sp.ownerName.toLowerCase().includes(q) ||
        (sp.summary || '').toLowerCase().includes(q) ||
        (sp.category || '').toLowerCase().includes(q)
      );
    });
  }, [
    overview,
    showHiddenSpaces,
    spaceGroupFilter,
    spaceOwnerFilters,
    spaceCategoryFilters,
    spaceQuery,
  ]);

  const curatedSpaces = useMemo(() => {
    const core = [];
    const minorGroups = new Map();
    for (const sp of filteredSpaces) {
      if ((sp.tier || 'core') === 'core') {
        core.push(sp);
      } else {
        const cat = sp.category || '日常问答';
        if (!minorGroups.has(cat)) minorGroups.set(cat, []);
        minorGroups.get(cat).push(sp);
      }
    }
    const groups = [...minorGroups.entries()]
      .map(([category, items]) => ({
        category,
        items,
        turns: items.reduce((s, x) => s + Number(x.turns || 0), 0),
        files: items.reduce((s, x) => s + Number(x.files || 0), 0),
      }))
      .sort((a, b) => b.items.length - a.items.length);
    return { core, groups, minorCount: filteredSpaces.length - core.length };
  }, [filteredSpaces]);

  const drawerFilteredBlocks = useMemo(() => {
    if (drawerSession?.kind !== 'hit') return [];
    const q = drawerQuery.trim().toLowerCase();
    const list = (drawerSession.blocks || []).filter(
      (b) => !q || `${b.label || ''} ${b.body || ''}`.toLowerCase().includes(q),
    );
    return drawerSort === 'desc' ? [...list].reverse() : list;
  }, [drawerSession, drawerQuery, drawerSort]);

  const renderSpaceCard = (sp) => {
    const isPublic = sp.visibility === 'group';
    const openSpace = () => {
      if (!sp.latestSessionId) return;
      void openSessionDetail({
        sessionId: sp.latestSessionId,
        ownerId: sp.ownerId,
        title: sp.space,
        space: sp.space,
        user: sp.ownerName,
        files: sp.files || 0,
        device: sp.providers.map(providerLabel).join(' / '),
        provider: sp.providers[0] || '',
      });
    };
    return (
      <div
        key={sp.ownerId + ':' + sp.space}
        data-project-card={sp.space}
        role="button"
        tabIndex={0}
        onClick={openSpace}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && sp.latestSessionId) {
            e.preventDefault();
            openSpace();
          }
        }}
        className={'proj-card cursor-pointer' + (isPublic ? '' : ' is-private')}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13.5px] font-bold text-zinc-900">{sp.space}</div>
            <div className="mt-1.5 flex items-center gap-1.5">
              {sp.providers.slice(0, 2).map((p) => (
                <ProviderIcon key={p} provider={p} />
              ))}
              {sp.hidden ? (
                <TagChip dot="#71717a">已隐藏</TagChip>
              ) : isPublic ? (
                <TagChip dot="#10b981" tone="green">
                  组内公开
                </TagChip>
              ) : (
                <TagChip dot="#f59e0b" tone="amber">
                  仅组长可见
                </TagChip>
              )}
            </div>
          </div>
          <div
            className="flex shrink-0 items-center gap-1.5 pt-0.5"
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.stopPropagation()}
          >
            {sp.hidden ? (
              <button
                type="button"
                onClick={() => void handleToggleHidden(sp, false)}
                className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-[12px] font-medium text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900"
              >
                <Eye size={13} />
                恢复
              </button>
            ) : (
              <>
                <button
                  type="button"
                  title="不显示此项目"
                  aria-label={`不显示 ${sp.ownerName} ${sp.space}`}
                  onClick={() => void handleToggleHidden(sp, true)}
                  className="inline-flex size-6 items-center justify-center rounded-md text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
                >
                  <EyeOff size={13.5} />
                </button>
                <Switch
                  size="sm"
                  aria-label={`${sp.ownerName} ${sp.space} 组内公开`}
                  isSelected={isPublic}
                  onChange={(val) => void handleVisibility(sp, val)}
                >
                  <Switch.Control>
                    <Switch.Thumb />
                  </Switch.Control>
                </Switch>
              </>
            )}
          </div>
        </div>

        <p className="proj-summary m-0">{sp.summary || '暂未上传项目摘要简介'}</p>

        <div className="mt-auto flex items-center justify-between gap-2 border-t border-zinc-100 pt-2.5 text-[11.5px] text-zinc-500">
          <span className="flex min-w-0 items-center gap-1.5">
            <span
              className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white"
              style={{ background: avaColor(sp.ownerName) }}
            >
              {sp.ownerName.slice(0, 1)}
            </span>
            <span className="truncate font-medium text-zinc-700">{sp.ownerName}</span>
          </span>
          <span className="shrink-0 tabular-nums">
            {sp.files || 0}文件 · {sp.turns}轮
          </span>
        </div>
      </div>
    );
  };

  const filteredActivities = useMemo(() => {
    const q = actQuery.trim().toLowerCase();
    return activities.filter((x) => {
      if (actFilter === 'sync' && x.action !== '同步对话') return false;
      if (
        actFilter === 'query' &&
        !['查看目录', '浏览目录', '搜索上下文', '读取原文', '读取会话', '读取对话', '查看文件', '读取文件'].includes(
          x.action,
        )
      )
        return false;
      if (
        actFilter === 'acl' &&
        !['设为公开', '设为组内公开', '设为不公开', '隐藏项目', '恢复显示项目'].includes(x.action)
      )
        return false;
      if (!q) return true;
      return (
        x.fromDevice.toLowerCase().includes(q) ||
        x.action.toLowerCase().includes(q) ||
        x.detail.toLowerCase().includes(q)
      );
    });
  }, [activities, actFilter, actQuery]);

  if (authLoading) return null;

  if (!overview) {
    return (
      <div className="login-page">
        <LoginBackdrop />
        <section className="login-hero" aria-hidden="true">
          <h2 className="login-hero-title">
            同事聊过的，
            <br />
            你的 AI 直接接着做
          </h2>
          <p className="login-hero-desc">
            打通不同电脑与 Agent 客户端，同组经验按需即查，告别反复对齐背景。
          </p>
        </section>
        <div className="login-side">
          <div className="login-card">
            <div className="login-brand">
              <span className="logo">
                <BrandMark size={30} />
              </span>
              <span>CoPar AI</span>
            </div>

            {info?.demo && info.demoUsers?.length > 0 ? (
              <div className="flex flex-col gap-2">
                <span className="lbl !mb-0">选择演示身份</span>
                {info.demoUsers.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    data-demo-user={u.id}
                    onClick={() => void doLogin({ as: u.id })}
                    className="flex w-full items-center gap-3 rounded-lg border border-zinc-200/80 bg-white px-3 py-2.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40"
                  >
                    <span className="side-ava" style={{ background: avaColor(u.name) }}>
                      {u.name.slice(0, 1)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-zinc-900">
                        {u.name}
                      </div>
                      <div className="text-[11px] text-zinc-500">{u.roleLabel}</div>
                    </div>
                    <TagChip tone={u.isAdmin ? 'blue' : 'neutral'}>
                      {u.isAdmin ? '管理员' : '组长'}
                    </TagChip>
                  </button>
                ))}
              </div>
            ) : (
              <form
                className="flex flex-col gap-3.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  void doLogin({ key: loginKey.trim() });
                }}
              >
                <label className="block">
                  <span className="lbl">个人密钥</span>
                  <Input
                    variant="secondary"
                    type="password"
                    autoFocus
                    className="w-full"
                    placeholder="输入管理员或组长密钥 (cpk_...)"
                    value={loginKey}
                    onChange={(e) => setLoginKey(e.target.value)}
                    required
                  />
                </label>
                {loginErr ? <div className="login-error">{loginErr}</div> : null}
                <Button type="submit" className="w-full">
                  登录
                </Button>
              </form>
            )}
            {info?.demo && loginErr ? <div className="login-error">{loginErr}</div> : null}
          </div>
        </div>
      </div>
    );
  }

  const { me, groups, users, spaces } = overview;
  const selectableOwners = users.filter(
    (u) => !spaceGroupFilter || u.groups.some((g) => g.groupId === spaceGroupFilter),
  );

  return (
    <div className="shell">
      <aside className="side">
        <div className="side-logo">
          <span className="logo">
            <BrandMark size={26} />
          </span>
          <span className="truncate text-[13.5px] font-bold">CoPar AI</span>
        </div>
        <nav className="side-nav" aria-label="主导航">
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              className={page === n.id ? 'side-item on' : 'side-item'}
              aria-current={page === n.id ? 'page' : undefined}
              onClick={() => setPage(n.id)}
            >
              <n.icon size={16} />
              {n.name}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          {info?.demo && info.demoUsers?.length > 1 ? (
            <HeroSelect
              ariaLabel="切换演示身份"
              className="w-full"
              value={me.id}
              onChange={(v) => void doLogin({ as: v })}
              options={info.demoUsers.map((u) => ({
                id: u.id,
                name: `${u.name} · ${u.roleLabel}`,
              }))}
            />
          ) : null}
          <div className="side-user">
            <span className="side-ava" style={{ background: avaColor(me.name) }}>
              {me.name.slice(0, 1)}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13px] font-semibold">{me.name}</div>
              <div className="text-[11px] text-[var(--color-muted)]">
                {me.isAdmin ? '管理员' : '组长'}
              </div>
            </div>
            <button
              type="button"
              className="icon-btn"
              title="退出登录"
              aria-label="退出登录"
              onClick={doLogout}
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>
      </aside>

      <div className="mob-bar">
        <div className="mob-top">
          <div className="flex items-center gap-2">
            <BrandMark size={24} />
            <span className="text-[14px] font-bold">CoPar AI</span>
          </div>
          <div className="flex items-center gap-2">
            {info?.demo && info.demoUsers?.length > 1 ? (
              <HeroSelect
                ariaLabel="切换身份"
                className="w-[104px]"
                variant="secondary"
                value={me.id}
                onChange={(v) => void doLogin({ as: v })}
                options={info.demoUsers.map((u) => ({ id: u.id, name: u.name }))}
              />
            ) : (
              <span className="text-[12px] font-medium text-zinc-600">{me.name}</span>
            )}
            <button
              type="button"
              className="icon-btn"
              aria-label="退出登录"
              onClick={doLogout}
            >
              <LogOut size={14} />
            </button>
          </div>
        </div>
        <nav className="mob-nav" aria-label="移动导航">
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              className={page === n.id ? 'side-item on' : 'side-item'}
              onClick={() => setPage(n.id)}
            >
              <n.icon size={14} />
              {n.name}
            </button>
          ))}
        </nav>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 px-5 py-3">
          <h1 className="truncate text-[15px] font-bold">{PAGE_TITLE[page]}</h1>
          <span className="flex-1" />
          <button
            type="button"
            className="icon-btn"
            title="刷新"
            aria-label="刷新"
            onClick={() => {
              void loadOverview();
              if (page === 'library') void loadLibrary();
              if (page === 'activity') void loadActivity();
            }}
          >
            <RefreshCw size={14} />
          </button>
        </header>

        {page === 'members' ? (
          <>
            <div className="flex flex-wrap items-center gap-2 px-5 pb-3 pt-1">
              {me.isAdmin ? (
                <>
                  <Button size="sm" onPress={openCreateUser}>
                    <Plus size={14} />
                    添加成员
                  </Button>
                  <Button size="sm" variant="tertiary" onPress={groupModal.open}>
                    <Plus size={14} />
                    新建分组
                  </Button>
                </>
              ) : null}
              <div className="seg-bar" role="tablist" aria-label="按分组筛选成员">
                <button
                  type="button"
                  role="tab"
                  aria-selected={groupFilter === ''}
                  className={'seg-btn' + (groupFilter === '' ? ' on' : '')}
                  onClick={() => setGroupFilter('')}
                >
                  全部
                  <span className="seg-cnt">{users.length}</span>
                </button>
                {groups.map((g) => {
                  const cnt = users.filter((u) => u.groups.some((x) => x.groupId === g.id)).length;
                  const active = groupFilter === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={'seg-btn' + (active ? ' on' : '')}
                      onClick={() => setGroupFilter(active ? '' : g.id)}
                    >
                      {g.name}
                      <span className="seg-cnt">{cnt}</span>
                    </button>
                  );
                })}
              </div>
              <span className="flex-1" />
              {hiddenSpacesCount > 0 || showHiddenSpaces ? (
                <button
                  type="button"
                  onClick={() => setShowHiddenSpaces((v) => !v)}
                  className={
                    'inline-flex h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium transition ' +
                    (showHiddenSpaces
                      ? 'border-zinc-900 bg-zinc-900 text-white'
                      : 'border-[var(--border)] bg-[var(--surface)] text-zinc-600 hover:text-zinc-900')
                  }
                >
                  {showHiddenSpaces ? <Eye size={13} /> : <EyeOff size={13} />}
                  {showHiddenSpaces ? '返回显示列表' : `已隐藏 (${hiddenSpacesCount})`}
                </button>
              ) : null}
              <SearchField
                aria-label="搜索成员"
                placeholder="搜索成员 / 分组"
                variant="secondary"
                value={memberQuery}
                onChange={setMemberQuery}
                className="w-full sm:w-[220px]"
              >
                <SearchField.Group>
                  <SearchField.SearchIcon>
                    <Search size={14} />
                  </SearchField.SearchIcon>
                  <SearchField.Input />
                  <SearchField.ClearButton />
                </SearchField.Group>
              </SearchField>
            </div>

            <main className="flex min-h-0 flex-1 flex-col overflow-hidden px-5 pb-6">
              <div className="list-wrap">
                <Table className="list-table">
                  <Table.ScrollContainer>
                    <Table.Content aria-label="成员与密钥列表" className="tbl-auto">
                      <Table.Header>
                        <Table.Column isRowHeader>成员</Table.Column>
                        <Table.Column>所属分组与角色</Table.Column>
                        <Table.Column>个人密钥</Table.Column>
                        <Table.Column>状态</Table.Column>
                        <Table.Column>操作</Table.Column>
                      </Table.Header>
                      <Table.Body
                        renderEmptyState={() => (
                          <div className="p-10 text-center text-sm text-zinc-500">暂无成员</div>
                        )}
                      >
                        {filteredUsers.map((u) => (
                          <Table.Row key={u.id} id={u.id}>
                            <Table.Cell>
                              <div className="flex items-center gap-2.5">
                                <span
                                  className="cell-ava"
                                  style={{ background: avaColor(u.name) }}
                                >
                                  {u.name.slice(0, 1)}
                                </span>
                                <span className="font-semibold text-zinc-900">{u.name}</span>
                                {u.isAdmin ? (
                                  <TagChip dot="#2563eb" tone="blue">
                                    管理员
                                  </TagChip>
                                ) : null}
                              </div>
                            </Table.Cell>
                            <Table.Cell>
                              <div className="flex flex-wrap gap-1.5">
                                {u.groups.length === 0 ? (
                                  <span className="text-xs text-zinc-400">未分组</span>
                                ) : (
                                  u.groups.map((g) => (
                                    <TagChip
                                      key={g.groupId}
                                      dot={groupDot(g.groupName)}
                                      tone={g.role === 'leader' ? 'blue' : 'neutral'}
                                    >
                                      {g.groupName}
                                      {g.role === 'leader' ? ' · 组长' : ''}
                                    </TagChip>
                                  ))
                                )}
                              </div>
                            </Table.Cell>
                            <Table.Cell>
                              {u.apiKey ? (
                                <button
                                  type="button"
                                  data-toggle-key={u.id}
                                  title={revealedKeys[u.id] ? '点击隐藏密钥' : '点击显示密钥'}
                                  onClick={() =>
                                    setRevealedKeys((prev) => ({ ...prev, [u.id]: !prev[u.id] }))
                                  }
                                  className="inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 font-mono text-xs text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
                                >
                                  <span>
                                    {revealedKeys[u.id]
                                      ? u.apiKey
                                      : u.apiKey.slice(0, 10) + '••••••••'}
                                  </span>
                                  {revealedKeys[u.id] ? (
                                    <EyeOff size={12} className="shrink-0 text-zinc-400" />
                                  ) : (
                                    <Eye size={12} className="shrink-0 text-zinc-400" />
                                  )}
                                </button>
                              ) : (
                                <span className="font-mono text-xs text-zinc-400">—</span>
                              )}
                            </Table.Cell>
                            <Table.Cell>
                              {u.enabled ? (
                                <TagChip dot="#10b981" tone="green">
                                  正常
                                </TagChip>
                              ) : (
                                <TagChip dot="#ef4444" tone="red">
                                  已禁用
                                </TagChip>
                              )}
                            </Table.Cell>
                            <Table.Cell>
                              <div className="flex items-center gap-1">
                                {u.apiKey ? (
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    data-copy-setup={u.id}
                                    title="复制安装指令与密钥"
                                    aria-label={'复制' + u.name + '安装指令与密钥'}
                                    onClick={() => void copySetupFor(u)}
                                  >
                                    {copiedUserId === u.id ? (
                                      <Check size={14} className="text-emerald-600" />
                                    ) : (
                                      <Copy size={13} />
                                    )}
                                  </button>
                                ) : null}
                                {u.apiKey && (me.isAdmin || !u.isAdmin) ? (
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    title="重置密钥"
                                    aria-label={'重置' + u.name + '密钥'}
                                    onClick={() => void handleRotateKey(u)}
                                  >
                                    <RotateCcw size={13} />
                                  </button>
                                ) : null}
                                {me.isAdmin ? (
                                  <>
                                    <button
                                      type="button"
                                      className="icon-btn"
                                      title="编辑成员"
                                      aria-label={'编辑' + u.name}
                                      onClick={() => openEditUser(u)}
                                    >
                                      <Pencil size={13} />
                                    </button>
                                    {u.id !== me.id ? (
                                      <button
                                        type="button"
                                        className={'icon-btn' + (u.enabled ? ' is-danger' : '')}
                                        title={u.enabled ? '禁用成员' : '启用成员'}
                                        aria-label={(u.enabled ? '禁用' : '启用') + u.name}
                                        onClick={() => void handleToggleEnabled(u)}
                                      >
                                        {u.enabled ? <Ban size={13} /> : <CheckCircle2 size={13} />}
                                      </button>
                                    ) : null}
                                  </>
                                ) : null}
                              </div>
                            </Table.Cell>
                          </Table.Row>
                        ))}
                      </Table.Body>
                    </Table.Content>
                  </Table.ScrollContainer>
                </Table>
              </div>
            </main>
          </>
        ) : null}

        {page === 'spaces' ? (
          <>
            <div className="flex flex-wrap items-center gap-2 px-5 pb-3 pt-1">
              {groups.length > 0 ? (
                <div className="seg-bar" role="tablist" aria-label="按分组筛选项目">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={spaceGroupFilter === ''}
                    className={'seg-btn' + (spaceGroupFilter === '' ? ' on' : '')}
                    onClick={() => {
                      setSpaceGroupFilter('');
                      setSpaceOwnerFilters([]);
                    }}
                  >
                    全部组
                  </button>
                  {groups.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      role="tab"
                      aria-selected={spaceGroupFilter === g.id}
                      className={'seg-btn' + (spaceGroupFilter === g.id ? ' on' : '')}
                      onClick={() => {
                        setSpaceGroupFilter(spaceGroupFilter === g.id ? '' : g.id);
                        setSpaceOwnerFilters([]);
                      }}
                    >
                      {g.name}
                    </button>
                  ))}
                </div>
              ) : null}
              <ComboBox
                aria-label="搜索并多选成员"
                className="w-[210px]"
                variant="secondary"
                menuTrigger="focus"
                selectionMode="multiple"
                inputValue={ownerSearch}
                onInputChange={setOwnerSearch}
                value={spaceOwnerFilters}
                onChange={(keys) => {
                  setSpaceOwnerFilters(Array.isArray(keys) ? keys.map(String) : []);
                  setOwnerSearch('');
                }}
              >
                <ComboBox.InputGroup>
                  <Input
                    placeholder={
                      spaceOwnerFilters.length > 0
                        ? `已选 ${spaceOwnerFilters.length} 人`
                        : '搜成员并多选'
                    }
                  />
                  <ComboBox.Trigger />
                </ComboBox.InputGroup>
                <ComboBox.Popover>
                  <ListBox
                    selectionMode="multiple"
                    renderEmptyState={() => (
                      <EmptyState className="py-4 text-xs">无匹配成员</EmptyState>
                    )}
                  >
                    {selectableOwners.map((u) => (
                      <ListBox.Item key={u.id} id={u.id} textValue={u.name}>
                        <span className="flex items-center gap-2">
                          <span
                            className="inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white"
                            style={{ background: avaColor(u.name) }}
                          >
                            {u.name.slice(0, 1)}
                          </span>
                          {u.name}
                        </span>
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                    ))}
                  </ListBox>
                </ComboBox.Popover>
              </ComboBox>
              {spaceOwnerFilters.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1">
                  {spaceOwnerFilters.map((oid) => {
                    const u = selectableOwners.find((x) => x.id === oid);
                    if (!u) return null;
                    return (
                      <span
                        key={oid}
                        className="inline-flex h-[26px] items-center gap-1 rounded-md bg-blue-50 px-2 text-[12px] font-medium text-blue-700"
                      >
                        {u.name}
                        <button
                          type="button"
                          aria-label={'移除' + u.name}
                          onClick={() =>
                            setSpaceOwnerFilters((prev) => prev.filter((id) => id !== oid))
                          }
                          className="rounded p-0.5 text-blue-500 hover:bg-blue-100 hover:text-blue-800"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    );
                  })}
                </div>
              ) : null}
              <ComboBox
                aria-label="筛选并多选分类"
                className="w-[196px]"
                variant="secondary"
                menuTrigger="focus"
                selectionMode="multiple"
                inputValue={categorySearch}
                onInputChange={setCategorySearch}
                value={spaceCategoryFilters}
                onChange={(keys) => {
                  setSpaceCategoryFilters(Array.isArray(keys) ? keys.map(String) : []);
                  setCategorySearch('');
                }}
              >
                <ComboBox.InputGroup>
                  <Input
                    placeholder={
                      spaceCategoryFilters.length > 0
                        ? `已选 ${spaceCategoryFilters.length} 类`
                        : '搜分类并多选'
                    }
                  />
                  <ComboBox.Trigger />
                </ComboBox.InputGroup>
                <ComboBox.Popover>
                  <ListBox
                    selectionMode="multiple"
                    renderEmptyState={() => (
                      <EmptyState className="py-4 text-xs">无匹配分类</EmptyState>
                    )}
                  >
                    {selectableCategories.map((c) => (
                      <ListBox.Item key={c.id} id={c.id} textValue={c.name}>
                        <span className="flex w-full items-center justify-between gap-2">
                          <span>{c.name}</span>
                          <span className="text-[11px] tabular-nums text-zinc-400">{c.count}</span>
                        </span>
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                    ))}
                  </ListBox>
                </ComboBox.Popover>
              </ComboBox>
              {spaceCategoryFilters.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1">
                  {spaceCategoryFilters.map((cat) => (
                    <span
                      key={cat}
                      className="inline-flex h-[26px] items-center gap-1 rounded-md bg-blue-50 px-2 text-[12px] font-medium text-blue-700"
                    >
                      {cat}
                      <button
                        type="button"
                        aria-label={'移除' + cat}
                        onClick={() =>
                          setSpaceCategoryFilters((prev) => prev.filter((x) => x !== cat))
                        }
                        className="rounded p-0.5 text-blue-500 hover:bg-blue-100 hover:text-blue-800"
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              <span className="flex-1" />
              {!showHiddenSpaces ? (
                <div className="seg-bar" role="tablist" aria-label="项目整理视图">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={spaceViewMode === 'curated'}
                    onClick={() => setSpaceViewMode('curated')}
                    className={'seg-btn' + (spaceViewMode === 'curated' ? ' on' : '')}
                  >
                    整理后
                    <span className="seg-cnt">{curatedSpaces.core.length}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={spaceViewMode === 'all'}
                    onClick={() => setSpaceViewMode('all')}
                    className={'seg-btn' + (spaceViewMode === 'all' ? ' on' : '')}
                  >
                    全部项目
                    <span className="seg-cnt">{filteredSpaces.length}</span>
                  </button>
                </div>
              ) : null}
              {hiddenSpacesCount > 0 || showHiddenSpaces ? (
                <button
                  type="button"
                  onClick={() => setShowHiddenSpaces((v) => !v)}
                  className={
                    'inline-flex h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium transition ' +
                    (showHiddenSpaces
                      ? 'border-zinc-900 bg-zinc-900 text-white'
                      : 'border-[var(--border)] bg-[var(--surface)] text-zinc-600 hover:text-zinc-900')
                  }
                >
                  {showHiddenSpaces ? <Eye size={13} /> : <EyeOff size={13} />}
                  {showHiddenSpaces ? '返回显示列表' : `已隐藏 (${hiddenSpacesCount})`}
                </button>
              ) : null}
              <SearchField
                aria-label="搜索项目"
                placeholder="搜项目名、摘要或成员"
                variant="secondary"
                value={spaceQuery}
                onChange={setSpaceQuery}
                className="w-full sm:w-[220px]"
              >
                <SearchField.Group>
                  <SearchField.SearchIcon>
                    <Search size={14} />
                  </SearchField.SearchIcon>
                  <SearchField.Input />
                  <SearchField.ClearButton />
                </SearchField.Group>
              </SearchField>
            </div>

            <main className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
              {filteredSpaces.length === 0 ? (
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-10 text-center text-sm text-[var(--color-muted)]">
                  暂无匹配项目
                </div>
              ) : showHiddenSpaces || spaceViewMode === 'all' || spaceCategoryFilters.length > 0 ? (
                <div className="proj-grid">{filteredSpaces.map((sp) => renderSpaceCard(sp))}</div>
              ) : (
                <div className="flex flex-col gap-5">
                  {curatedSpaces.core.length > 0 ? (
                    <div className="proj-grid">
                      {curatedSpaces.core.map((sp) => renderSpaceCard(sp))}
                    </div>
                  ) : null}

                  {curatedSpaces.groups.length > 0 ? (
                    <div className="flex flex-col gap-2.5">
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[12px] font-semibold text-zinc-500">
                          已归类小对话（{curatedSpaces.minorCount}）
                        </span>
                      </div>
                      {curatedSpaces.groups.map((grp) => {
                        const isOpen = Boolean(expandedMinorCats[grp.category]);
                        return (
                          <div
                            key={grp.category}
                            className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface)]"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedMinorCats((prev) => ({
                                  ...prev,
                                  [grp.category]: !prev[grp.category],
                                }))
                              }
                              className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition hover:bg-zinc-50"
                            >
                              <span className="flex items-center gap-2 text-[13px] font-semibold text-zinc-800">
                                {isOpen ? (
                                  <ChevronDown size={14} className="text-zinc-400" />
                                ) : (
                                  <ChevronRight size={14} className="text-zinc-400" />
                                )}
                                {grp.category}
                                <span className="rounded-md bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-zinc-500">
                                  {grp.items.length} 条
                                </span>
                              </span>
                              <span className="text-[11.5px] tabular-nums text-zinc-400">
                                {grp.files}文件 · {grp.turns}轮
                              </span>
                            </button>
                            {isOpen ? (
                              <div className="border-t border-[var(--border)] bg-zinc-50/40 p-3">
                                <div className="proj-grid">
                                  {grp.items.map((sp) => renderSpaceCard(sp))}
                                </div>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              )}
            </main>
          </>
        ) : null}

        {page === 'library' ? (
          <>
            <div className="flex flex-wrap items-center gap-2 px-5 pb-3 pt-1">
              <HeroSelect
                ariaLabel="按设备筛选"
                className="w-[210px]"
                value={deviceFilter || '__all__'}
                onChange={(v) => setDeviceFilter(v === '__all__' ? '' : v)}
                options={[
                  { id: '__all__', name: `全部设备 (${peers.length})` },
                  ...peers.map((p) => ({
                    id: p.device,
                    name: `${p.user} · ${p.device} (${p.turns} 轮)`,
                  })),
                ]}
              />
              <span className="flex-1" />
              {hiddenSpacesCount > 0 || showHiddenSpaces ? (
                <button
                  type="button"
                  onClick={() => setShowHiddenSpaces((v) => !v)}
                  className={
                    'inline-flex h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium transition ' +
                    (showHiddenSpaces
                      ? 'border-zinc-900 bg-zinc-900 text-white'
                      : 'border-[var(--border)] bg-[var(--surface)] text-zinc-600 hover:text-zinc-900')
                  }
                >
                  {showHiddenSpaces ? <Eye size={13} /> : <EyeOff size={13} />}
                  {showHiddenSpaces ? '返回显示列表' : `已隐藏 (${hiddenSpacesCount})`}
                </button>
              ) : null}
              <SearchField
                aria-label="搜索对话"
                placeholder="搜关键词、项目、账号、网址或文件名"
                variant="secondary"
                value={libQuery}
                onChange={setLibQuery}
                className="w-full sm:w-[300px]"
              >
                <SearchField.Group>
                  <SearchField.SearchIcon>
                    <Search size={14} />
                  </SearchField.SearchIcon>
                  <SearchField.Input />
                  <SearchField.ClearButton />
                </SearchField.Group>
              </SearchField>
            </div>

            <main className="flex min-h-0 flex-1 flex-col overflow-hidden px-5 pb-6">
              <div className="list-wrap">
                {!libQuery.trim() ? (
                  <Table className="list-table">
                    <Table.ScrollContainer>
                      <Table.Content
                        aria-label="对话会话目录"
                        className="tbl-auto"
                        onRowAction={(key) => {
                          const hit = sessions.find((x) => x.sessionId === String(key));
                          if (hit) void openSessionDetail(hit);
                        }}
                      >
                        <Table.Header>
                          <Table.Column isRowHeader>会话与操作足迹</Table.Column>
                          <Table.Column>项目空间</Table.Column>
                          <Table.Column>成员 / 设备</Table.Column>
                          <Table.Column>客户端</Table.Column>
                          <Table.Column>轮数 / 更新</Table.Column>
                        </Table.Header>
                        <Table.Body
                          renderEmptyState={() => (
                            <div className="p-10 text-center text-sm text-zinc-500">
                              暂无已同步会话
                            </div>
                          )}
                        >
                          {sessions.map((s) => (
                            <Table.Row key={s.sessionId} id={s.sessionId} className="cursor-pointer">
                              <Table.Cell>
                                <div className="max-w-[460px] truncate text-[13px] font-semibold text-zinc-900">
                                  {s.title}
                                </div>
                                {s.actions?.length > 0 ? (
                                  <div className="mt-1 flex flex-wrap gap-1">
                                    {s.actions.slice(0, 4).map((a) => (
                                      <span
                                        key={a}
                                        className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] text-zinc-600"
                                      >
                                        {a}
                                      </span>
                                    ))}
                                  </div>
                                ) : null}
                              </Table.Cell>
                              <Table.Cell>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <TagChip dot="#2563eb" tone="blue">
                                    {s.space}
                                  </TagChip>
                                  {s.visibility === 'private' ? (
                                    <TagChip dot="#f59e0b" tone="amber">
                                      不公开
                                    </TagChip>
                                  ) : null}
                                </div>
                              </Table.Cell>
                              <Table.Cell>
                                <div className="flex items-center gap-2">
                                  <span
                                    className="cell-ava"
                                    style={{ background: avaColor(s.user) }}
                                  >
                                    {s.user.slice(0, 1)}
                                  </span>
                                  <span className="truncate text-zinc-700">
                                    {s.user} · {s.device}
                                  </span>
                                </div>
                              </Table.Cell>
                              <Table.Cell>
                                <TagChip>{providerLabel(s.provider)}</TagChip>
                              </Table.Cell>
                              <Table.Cell>
                                <span className="text-xs tabular-nums text-zinc-500">
                                  {s.turns} 轮 · {fmtRel(s.updatedAt)}
                                </span>
                              </Table.Cell>
                            </Table.Row>
                          ))}
                        </Table.Body>
                      </Table.Content>
                    </Table.ScrollContainer>
                  </Table>
                ) : (
                  <Table className="list-table">
                    <Table.ScrollContainer>
                      <Table.Content
                        aria-label="搜索命中列表"
                        className="tbl-auto"
                        onRowAction={(key) => {
                          const hit = searchHits.find((x) => x.id === String(key));
                          if (hit) void openHitDetail(hit);
                        }}
                      >
                        <Table.Header>
                          <Table.Column isRowHeader>命中片段</Table.Column>
                          <Table.Column>项目空间</Table.Column>
                          <Table.Column>成员 / 设备</Table.Column>
                          <Table.Column>时间</Table.Column>
                        </Table.Header>
                        <Table.Body
                          renderEmptyState={() => (
                            <div className="p-10 text-center text-sm text-zinc-500">无匹配对话</div>
                          )}
                        >
                          {searchHits.map((t) => (
                            <Table.Row key={t.id} id={t.id} className="cursor-pointer">
                              <Table.Cell>
                                <div className="line-clamp-2 max-w-[520px] text-[13px] text-zinc-800">
                                  {t.body.replace(/\s+/g, ' ')}
                                </div>
                              </Table.Cell>
                              <Table.Cell>
                                <TagChip dot="#2563eb" tone="blue">
                                  {t.space}
                                </TagChip>
                              </Table.Cell>
                              <Table.Cell>
                                <span className="text-zinc-700">
                                  {t.user} · {t.device}
                                </span>
                              </Table.Cell>
                              <Table.Cell>
                                <span className="text-xs text-zinc-500">{fmtDate(t.when)}</span>
                              </Table.Cell>
                            </Table.Row>
                          ))}
                        </Table.Body>
                      </Table.Content>
                    </Table.ScrollContainer>
                  </Table>
                )}
              </div>
            </main>
          </>
        ) : null}

        {page === 'activity' ? (
          <>
            <div className="flex flex-wrap items-center gap-2 px-5 pb-3 pt-1">
              <div className="seg-bar" role="tablist" aria-label="按动作筛选">
                {[
                  ['', '全部', activities.length],
                  ['sync', '同步', activities.filter((x) => x.action === '同步对话').length],
                  [
                    'query',
                    '检索',
                    activities.filter((x) => ['查看目录', '搜索上下文', '读取原文'].includes(x.action))
                      .length,
                  ],
                  [
                    'acl',
                    '权限',
                    activities.filter((x) =>
                      ['设为公开', '设为组内公开', '设为不公开'].includes(x.action),
                    ).length,
                  ],
                ].map(([id, label, num]) => (
                  <button
                    key={label}
                    type="button"
                    role="tab"
                    aria-selected={actFilter === id}
                    className={'seg-btn' + (actFilter === id ? ' on' : '')}
                    onClick={() => setActFilter(actFilter === id ? '' : id)}
                  >
                    {label}
                    <span className="seg-cnt">{num}</span>
                  </button>
                ))}
              </div>
              <span className="text-xs text-zinc-400">每 4 秒自动刷新</span>
              <span className="flex-1" />
              {hiddenSpacesCount > 0 || showHiddenSpaces ? (
                <button
                  type="button"
                  onClick={() => setShowHiddenSpaces((v) => !v)}
                  className={
                    'inline-flex h-[34px] items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium transition ' +
                    (showHiddenSpaces
                      ? 'border-zinc-900 bg-zinc-900 text-white'
                      : 'border-[var(--border)] bg-[var(--surface)] text-zinc-600 hover:text-zinc-900')
                  }
                >
                  {showHiddenSpaces ? <Eye size={13} /> : <EyeOff size={13} />}
                  {showHiddenSpaces ? '返回显示列表' : `已隐藏 (${hiddenSpacesCount})`}
                </button>
              ) : null}
              <SearchField
                aria-label="筛选记录"
                placeholder="搜成员、设备或详情"
                variant="secondary"
                value={actQuery}
                onChange={setActQuery}
                className="w-full sm:w-[240px]"
              >
                <SearchField.Group>
                  <SearchField.SearchIcon>
                    <Search size={14} />
                  </SearchField.SearchIcon>
                  <SearchField.Input />
                  <SearchField.ClearButton />
                </SearchField.Group>
              </SearchField>
            </div>

            <main className="flex min-h-0 flex-1 flex-col overflow-hidden px-5 pb-6">
              <div className="list-wrap">
                <Table className="list-table">
                  <Table.ScrollContainer>
                    <Table.Content aria-label="调用记录列表" className="tbl-auto">
                      <Table.Header>
                        <Table.Column isRowHeader>来源</Table.Column>
                        <Table.Column>动作</Table.Column>
                        <Table.Column>详情</Table.Column>
                        <Table.Column>条数</Table.Column>
                        <Table.Column>时间</Table.Column>
                      </Table.Header>
                      <Table.Body
                        renderEmptyState={() => (
                          <div className="p-10 text-center text-sm text-zinc-500">暂无调用记录</div>
                        )}
                      >
                        {filteredActivities.map((x) => {
                          const st = actionTone(x.action);
                          return (
                            <Table.Row key={String(x.seq)} id={String(x.seq)}>
                              <Table.Cell>
                                <span className="font-semibold text-zinc-900">{x.fromDevice}</span>
                              </Table.Cell>
                              <Table.Cell>
                                <TagChip dot={st.dot} tone={st.tone}>
                                  {x.action}
                                </TagChip>
                              </Table.Cell>
                              <Table.Cell>
                                <span className="block max-w-[460px] truncate text-zinc-700">
                                  {x.detail}
                                </span>
                              </Table.Cell>
                              <Table.Cell>
                                <span className="text-xs tabular-nums text-zinc-500">
                                  {x.resultCount} 条
                                </span>
                              </Table.Cell>
                              <Table.Cell>
                                <span className="text-xs tabular-nums text-zinc-500">
                                  {fmtTime(x.ts)}
                                </span>
                              </Table.Cell>
                            </Table.Row>
                          );
                        })}
                      </Table.Body>
                    </Table.Content>
                  </Table.ScrollContainer>
                </Table>
              </div>
            </main>
          </>
        ) : null}
      </div>

      <Drawer isOpen={Boolean(drawerSession)} onOpenChange={(o) => !o && setDrawerSession(null)}>
        <Drawer.Backdrop>
          <Drawer.Content placement="right">
            <Drawer.Dialog className="dw-dialog w-[680px] max-w-[95vw]">
              <Drawer.Header className="dw-head">
                <div className="min-w-0 flex-1">
                  <div className="dw-head-t truncate">
                    {drawerSession?.kind === 'session'
                      ? drawerSession.meta.title
                      : `${drawerSession?.meta?.user || ''} · 命中上下文`}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <div className="seg-bar" role="tablist" aria-label="详情视图切换">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={drawerTab === 'chat'}
                      onClick={() => {
                        setDrawerTab('chat');
                        setPreviewFile(null);
                      }}
                      className={'seg-btn' + (drawerTab === 'chat' ? ' on' : '')}
                    >
                      对话
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={drawerTab === 'files'}
                      onClick={() => {
                        setDrawerTab('files');
                        setPreviewFile(null);
                      }}
                      className={'seg-btn' + (drawerTab === 'files' ? ' on' : '')}
                    >
                      文件
                      {(drawerFiles.length || drawerSession?.meta?.files || 0) > 0 ? (
                        <span className="seg-cnt">
                          {drawerTab === 'files'
                            ? drawerFiles.length
                            : drawerSession?.meta?.files || drawerFiles.length}
                        </span>
                      ) : null}
                    </button>
                  </div>
                  <Button
                    aria-label="关闭"
                    variant="tertiary"
                    size="sm"
                    className="icon-btn"
                    onPress={() => setDrawerSession(null)}
                  >
                    <X size={14} />
                  </Button>
                </div>
              </Drawer.Header>
              <Drawer.Body
                ref={drawerBodyRef}
                onScroll={handleDrawerScroll}
                className="dw-body flex flex-col gap-3"
              >
                {!(drawerTab === 'files' && previewFile) ? (
                  <div className="flex items-center gap-2">
                    <SearchField
                      aria-label={drawerTab === 'files' ? '搜索文件' : '搜索对话内容'}
                      placeholder={drawerTab === 'files' ? '搜文件名或路径' : '搜问答内容…'}
                      variant="secondary"
                      value={drawerQuery}
                      onChange={setDrawerQuery}
                      className="min-w-0 flex-1"
                    >
                      <SearchField.Group>
                        <SearchField.SearchIcon>
                          <Search size={14} />
                        </SearchField.SearchIcon>
                        <SearchField.Input />
                        <SearchField.ClearButton />
                      </SearchField.Group>
                    </SearchField>
                    <button
                      type="button"
                      onClick={() => setDrawerSort((s) => (s === 'asc' ? 'desc' : 'asc'))}
                      title={drawerSort === 'asc' ? '当前正序，点击切换倒序' : '当前倒序，点击切换正序'}
                      className="inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-lg bg-[var(--color-surface-secondary)] px-3 text-[12.5px] font-medium text-zinc-700 transition hover:bg-zinc-200/70 hover:text-zinc-900"
                    >
                      {drawerSort === 'asc' ? (
                        <>
                          <ArrowUpNarrowWide size={14} />
                          正序
                        </>
                      ) : (
                        <>
                          <ArrowDownWideNarrow size={14} />
                          倒序
                        </>
                      )}
                    </button>
                  </div>
                ) : null}

                {drawerTab === 'files' ? (
                  previewFile ? (
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50 px-3 py-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewFile(null);
                              setPreviewText('');
                            }}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-[12px] font-medium text-zinc-700 hover:bg-zinc-100"
                          >
                            <ArrowLeft size={13} />
                            返回
                          </button>
                          <span className="truncate text-[12.5px] font-semibold text-zinc-800">
                            {previewFile.path}
                          </span>
                          <span className="shrink-0 text-[11px] tabular-nums text-zinc-400">
                            {fmtBytes(previewFile.size)}
                          </span>
                        </div>
                        <a
                          href={'api/files/download?id=' + encodeURIComponent(previewFile.id)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-zinc-900 px-2.5 text-[12px] font-medium text-white hover:bg-zinc-700"
                        >
                          <ExternalLink size={12} />
                          浏览器打开
                        </a>
                      </div>

                      {previewFile.mimeType?.startsWith('image/') &&
                      previewFile.mimeType !== 'image/svg+xml' ? (
                        <div className="flex justify-center overflow-auto rounded-lg border border-zinc-200/80 bg-zinc-50 p-3">
                          <img
                            src={'api/files/download?id=' + encodeURIComponent(previewFile.id)}
                            alt={previewFile.fileName}
                            className="max-h-[70vh] max-w-full rounded object-contain"
                          />
                        </div>
                      ) : previewFile.mimeType === 'application/pdf' ? (
                        <iframe
                          title={previewFile.fileName}
                          src={'api/files/download?id=' + encodeURIComponent(previewFile.id)}
                          className="h-[72vh] w-full rounded-lg border border-zinc-200/80 bg-white"
                        />
                      ) : previewFile.isText || previewFile.mimeType === 'image/svg+xml' ? (
                        previewLoading ? (
                          <div className="py-10 text-center text-sm text-zinc-400">正在加载文件内容…</div>
                        ) : (
                          <pre className="m-0 max-h-[72vh] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-zinc-200/80 bg-zinc-50 p-4 font-mono text-[12.5px] leading-relaxed text-zinc-800">
                            {previewText}
                          </pre>
                        )
                      ) : (
                        <div className="rounded-lg border border-zinc-200/80 bg-zinc-50 p-8 text-center text-sm text-zinc-500">
                          该格式暂不支持内嵌渲染，请点击右上角「浏览器打开」查看或下载。
                        </div>
                      )}
                    </div>
                  ) : drawerFilesLoading ? (
                    <div className="py-10 text-center text-sm text-zinc-400">正在加载项目文件…</div>
                  ) : drawerFiles.length === 0 ? (
                    <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/60 py-10 text-center text-sm text-zinc-400">
                      {drawerQuery ? '没有匹配的文件' : '该项目暂无已同步文件'}
                    </div>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {drawerFiles.map((f) => {
                        const isImg = f.mimeType?.startsWith('image/');
                        return (
                          <div
                            key={f.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => void openFilePreview(f)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                void openFilePreview(f);
                              }
                            }}
                            className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3.5 py-2.5 transition hover:border-blue-300 hover:bg-blue-50/30"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-white text-zinc-500 ring-1 ring-zinc-200/80">
                                {isImg ? <FileImage size={15} /> : <FileText size={15} />}
                              </span>
                              <div className="min-w-0">
                                <div className="truncate text-[13px] font-semibold text-zinc-900">
                                  {f.fileName}
                                </div>
                                <div className="truncate text-[11.5px] text-zinc-400">
                                  {f.path} · {fmtBytes(f.size)} · {fmtDate(f.updatedAt)}
                                </div>
                              </div>
                            </div>
                            <div
                              className="flex shrink-0 items-center gap-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => void openFilePreview(f)}
                                className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 text-[12px] font-medium text-zinc-700 hover:bg-zinc-100"
                              >
                                <Eye size={12.5} />
                                预览
                              </button>
                              <a
                                href={'api/files/download?id=' + encodeURIComponent(f.id)}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="在浏览器新标签页打开"
                                className="inline-flex size-7 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
                              >
                                <ExternalLink size={12.5} />
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )
                ) : drawerLoading ? (
                  <div className="py-10 text-center text-sm text-zinc-400">正在加载原文…</div>
                ) : drawerSession?.kind === 'session' ? (
                  drawerSession.turns.length === 0 ? (
                    <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/60 py-10 text-center text-sm text-zinc-400">
                      {drawerQuery ? '没有匹配的对话内容' : '暂无对话内容'}
                    </div>
                  ) : (
                    <>
                      {drawerSession.turns.map((t, i) => (
                        <div
                          key={t.id}
                          data-turn-card={t.id}
                          className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 p-3.5"
                        >
                          <div className="mb-2 text-[11px] font-semibold text-zinc-400">
                            第 {(t.seq ?? i) + 1} 轮 {t.when ? '· ' + fmtDate(t.when) : ''}
                          </div>
                          <QABody body={t.body} />
                        </div>
                      ))}
                      <div ref={drawerSentinelRef} className="py-2 text-center text-[12px] text-zinc-400">
                        {drawerLoadingMore ? (
                          '正在加载更多问答…'
                        ) : drawerSession.hasMore ? (
                          <button
                            type="button"
                            onClick={() =>
                              void fetchSessionTurns(drawerSession.meta.sessionId, {
                                offset: drawerSession.turns.length,
                                order: drawerSort,
                                query: drawerQuery,
                                append: true,
                              })
                            }
                            className="rounded-md px-3 py-1 text-[12px] font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800"
                          >
                            已显示 {drawerSession.turns.length} / {drawerSession.totalMatched} 轮 · 向下滚动或点击加载更多
                          </button>
                        ) : (
                          `共 ${drawerSession.totalMatched} 轮`
                        )}
                      </div>
                    </>
                  )
                ) : (
                  drawerFilteredBlocks.map((b, i) => (
                    <div
                      key={i}
                      className="rounded-lg border p-3.5"
                      style={
                        b.current
                          ? { borderColor: '#bfdbfe', background: '#eff6ff44' }
                          : { borderColor: '#e4e4e7', background: '#fafafa' }
                      }
                    >
                      <div className="mb-2 text-[11px] font-semibold text-zinc-400">
                        {b.label} {b.when ? '· ' + fmtDate(b.when) : ''}
                      </div>
                      <QABody body={b.body} />
                    </div>
                  ))
                )}
              </Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>

      <Modal isOpen={groupModal.isOpen} onOpenChange={groupModal.setOpen}>
        <Modal.Backdrop>
          <Modal.Container>
            <Modal.Dialog className="bg-white sm:max-w-sm">
              <Modal.Header>
                <Modal.Heading>新建分组</Modal.Heading>
              </Modal.Header>
              <form onSubmit={handleCreateGroup}>
                <Modal.Body>
                  <label className="block">
                    <span className="lbl">分组名称</span>
                    <Input
                      variant="secondary"
                      autoFocus
                      className="w-full"
                      placeholder="如：产研组、运营组"
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      required
                    />
                  </label>
                </Modal.Body>
                <Modal.Footer>
                  <Button size="sm" variant="tertiary" onPress={groupModal.close}>
                    取消
                  </Button>
                  <Button size="sm" type="submit">
                    创建
                  </Button>
                </Modal.Footer>
              </form>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      <Modal isOpen={editGroupModal.isOpen} onOpenChange={editGroupModal.setOpen}>
        <Modal.Backdrop>
          <Modal.Container>
            <Modal.Dialog className="bg-white sm:max-w-sm">
              <Modal.Header>
                <Modal.Heading>编辑分组</Modal.Heading>
              </Modal.Header>
              <form onSubmit={handleUpdateGroup}>
                <Modal.Body className="flex flex-col gap-4">
                  <label className="block">
                    <span className="lbl">分组名称</span>
                    <Input
                      variant="secondary"
                      autoFocus
                      className="w-full"
                      value={editGroupForm.name}
                      onChange={(e) => setEditGroupForm((p) => ({ ...p, name: e.target.value }))}
                      required
                    />
                  </label>
                  <div>
                    <span className="lbl">组长</span>
                    <HeroSelect
                      ariaLabel="选择组长"
                      variant="secondary"
                      className="w-full"
                      value={editGroupForm.leaderId || '__none__'}
                      onChange={(v) =>
                        setEditGroupForm((p) => ({ ...p, leaderId: v === '__none__' ? '' : v }))
                      }
                      options={[
                        { id: '__none__', name: '暂不指定' },
                        ...users.map((u) => ({ id: u.id, name: u.name })),
                      ]}
                    />
                  </div>
                </Modal.Body>
                <Modal.Footer className="flex w-full items-center justify-between">
                  <Button
                    size="sm"
                    variant="danger-soft"
                    onPress={() => {
                      if (!confirmDeleteGroup) {
                        setConfirmDeleteGroup(true);
                        return;
                      }
                      void handleDeleteGroup(editGroupForm.id);
                    }}
                  >
                    {confirmDeleteGroup ? '确认删除？' : '删除分组'}
                  </Button>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="tertiary" onPress={editGroupModal.close}>
                      取消
                    </Button>
                    <Button size="sm" type="submit">
                      保存
                    </Button>
                  </div>
                </Modal.Footer>
              </form>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      <Modal isOpen={userModal.isOpen} onOpenChange={userModal.setOpen}>
        <Modal.Backdrop>
          <Modal.Container>
            <Modal.Dialog className="bg-white sm:max-w-md">
              <Modal.Header>
                <Modal.Heading>{editUser ? '编辑成员' : '添加成员'}</Modal.Heading>
              </Modal.Header>
              <form onSubmit={handleSaveUser}>
                <Modal.Body className="flex flex-col gap-4">
                  <label className="block">
                    <span className="lbl">成员姓名</span>
                    <Input
                      variant="secondary"
                      autoFocus
                      className="w-full"
                      placeholder="输入成员姓名"
                      value={userForm.name}
                      onChange={(e) => setUserForm((p) => ({ ...p, name: e.target.value }))}
                      required
                    />
                  </label>
                  <div className="flex flex-col gap-2">
                    <span className="lbl !mb-0">所属分组与角色</span>
                    {groups.length === 0 ? (
                      <div className="rounded-lg bg-[var(--background)] px-3 py-2.5 text-xs text-zinc-400">
                        暂无分组，请先新建分组
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        {groups.map((g) => {
                          const hit = userForm.groups.find((x) => x.groupId === g.id);
                          return (
                            <div
                              key={g.id}
                              className="flex min-h-[42px] items-center justify-between gap-3 rounded-lg bg-[var(--background)] px-3 py-1.5"
                            >
                              <Checkbox
                                isSelected={Boolean(hit)}
                                onChange={() => toggleUserGroup(g.id)}
                              >
                                <Checkbox.Content className="text-[13px] font-medium text-zinc-800">
                                  <Checkbox.Control className="border border-zinc-300">
                                    <Checkbox.Indicator />
                                  </Checkbox.Control>
                                  {g.name}
                                </Checkbox.Content>
                              </Checkbox>
                              {hit ? (
                                <div className="seg-bar !h-[28px] !p-[2px]" role="radiogroup" aria-label={g.name + '角色'}>
                                  {[
                                    ['member', '组员'],
                                    ['leader', '组长'],
                                  ].map(([roleVal, roleText]) => (
                                    <button
                                      key={roleVal}
                                      type="button"
                                      role="radio"
                                      aria-checked={hit.role === roleVal}
                                      className={'seg-btn !h-[24px] !px-2.5 !text-[12px]' + (hit.role === roleVal ? ' on' : '')}
                                      onClick={() => setUserGroupRole(g.id, roleVal)}
                                    >
                                      {roleText}
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between rounded-lg bg-[var(--background)] px-3 py-2.5">
                    <div className="flex items-center gap-2 text-[13px] font-medium text-zinc-800">
                      <Shield size={14} className="text-blue-600" />
                      设为超级管理员
                    </div>
                    <Switch
                      size="sm"
                      aria-label="设为超级管理员"
                      isSelected={userForm.isAdmin}
                      onChange={(v) => setUserForm((p) => ({ ...p, isAdmin: v }))}
                    >
                      <Switch.Control>
                        <Switch.Thumb />
                      </Switch.Control>
                    </Switch>
                  </div>
                </Modal.Body>
                <Modal.Footer>
                  <Button size="sm" variant="tertiary" onPress={userModal.close}>
                    取消
                  </Button>
                  <Button size="sm" type="submit">
                    {editUser ? '保存' : '生成密钥并添加'}
                  </Button>
                </Modal.Footer>
              </form>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </div>
  );
}

export default function App() {
  return (
    <>
      <Toast.Provider />
      <ConsoleApp />
    </>
  );
}
