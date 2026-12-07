/**
 * Client half of the QMT strategy workbench.
 *
 * 通过多个 slot 挂载 UI：侧栏入口、主面板、输入框工具条与卡片、会话标题栏、
 * 空白会话品牌位、右侧栏 Tab、底部状态栏（会话作用域组件都先判 bench）。
 *
 * 完全自包含：不 import 任何 Harness Client 包；CSS 是下方单个内联 <style>
 * 字符串（客户端 loader 不能 require 本地文件）；颜色统一走 --wq-* 变量，
 * 按 [data-wq-theme] 分组切换。
 */
window.__ModuleLoader__.load({
  id: 'dsh-qmt-workbench',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const useEffect = React.useEffect
    const useRef = React.useRef
    const useState = React.useState

    /* 官方语法高亮：DSH 将 @deepseek-ai/dsh-client-ui-primitives 放入 staticModules，
     * client bundle 可直接 require，无需新增 npm 依赖。
     * 内部是 Shiki (css-variables 主题)，覆盖 python/markdown 等常见语法。
     * 加载失败时降级为纯文本（不加色），其余功能不影响的。 */
    let primitives = null
    let useCodeHighlighter = null
    let languageForPath = null
    try {
      primitives = require('@deepseek-ai/dsh-client-ui-primitives')
      useCodeHighlighter = primitives.useCodeHighlighter
      languageForPath = primitives.languageForPath
    } catch { /* 非 DSH 环境或模块不可用，降级无高亮 */ }
    /* 兜底：模块不可用时返回 null（Hook 规则要求固定调用，用空函数保持一致性） */
    const _useCodeHighlighter = useCodeHighlighter || (() => () => null)

    const NS = 'dsh-qmt-workbench'
    const PANEL_ID = 'qmt-workbench'
    const API = '/qmt-workbench/api'
    /* Rendered in the status bar so a stale client bundle is visible at a glance. */
    const BUILD = 'glass-9'

    /* Client-side copy lives here, not in locale/*.json: those JSON files are the
     * plugin catalogue metadata for the settings page, not the running UI. */
    const DICT = {
      zh: {
        panel: '工作台',
        title: 'QMT 策略工作台',
        subtitle: '扫描目录、勾选可写文件，其余文件保持锁定。',
        emptyTitle: '还没有工作台',
        emptyBody: '选一个存放 QMT 策略的目录。工作台会扫描里面的策略文件，你勾选哪些允许 agent 修改。',
        add: '添加工作台',
        addTitle: '选择 QMT 策略目录',
        pathPlaceholder: '粘贴路径，例如 D:\\国金QMT\\python\\momentum',
        browse: '浏览',
        browseUp: '上一级',
        pickFolder: '选择文件夹',
        noSubdirs: '没有子目录',
        confirm: '添加',
        cancel: '取消',
        writable: '可写',
        locked: '锁定',
        writableCount: '可写 {n} / {total}',
        filesSection: '文件与权限',
        explorer: '资源管理器',
        allowSection: '已放行',
        noAllowed: '还没有放行任何文件，全部处于锁定状态。',
        allowNew: '允许新建文件',
        allowNewHint: '开启后，agent 可以在本目录新建尚不存在的文件；已存在但未勾选的文件仍然锁定。',
        lockWarn: '当前没有勾选任何文件，agent 写入会被拒绝。先在左边勾选要改的文件。',
        switchTo: '切换',
        enter: '进入会话',
        enterSection: '开始对话',
        enterHint: '对话与改文件都在 DSH 的会话界面里：进入后中间是对话，右侧是文件与改动。工作台负责把会话对准这个策略目录，并决定哪些文件可写。',
        noNav: '当前界面没有可用的会话导航服务（uiWorkspace），无法自动跳转。',
        overview: '概览',
        statWritable: '可写文件',
        statLocked: '锁定文件',
        statTotal: '文件总数',
        noFiles: '这个目录里没有找到策略文件。',
        rescan: '重新扫描',
        remove: '移出工作台列表',
        saving: '保存中',
        saved: '已保存',
        saveFailed: '保存失败：{reason}',
        loading: '加载中',
        loadFailed: '读取失败：{reason}',
        missingDir: '目录不存在',
        hint: '勾选后，agent 只能改写选中的文件；同目录其它策略一律拒绝。',
        flyoutTitle: '工作台',
        flyoutEmpty: '暂无工作台',
        sessionTitle: 'QMT 策略工作台',
        sessionSpec: '策略编写规范',
        sessionCheck: '编码检查',
        sessionSwitch: '切换工作台',
        dockTemplate: '低价TOKEN',
        dockGroup: '交流群',
        heroHeadline: '提塔利克QMT策略编写台',
        heroSub: 'V1.0 powered by 宁尚拙',
        cardBrand: '提塔利克QMT策略编写台 powered by 宁尚拙',
        cardContact: '各类工作台定制请联系QQ:798623',
        dockCheck: 'B站',
        dockGithub: 'GitHub',
        dockFiles: '查看可写文件',
        dockReopen: '重新打开侧边栏',
        dockInfo: '{n} 个可写文件',
        dockNoWorkbench: '未选择工作台',
        secTitle: 'QMT 工作台',
        secWritable: '{n} 个可写文件',
        secEmpty: '还没有勾选可写文件',
        secAllowNew: '允许新建文件',
        secOpen: '打开工作台',
        previewHint: '点击上方文件预览内容',
        previewLoading: '读取中…',
        previewFailed: '读取失败：{reason}',
        previewTruncated: '仅显示前 {n} 行',
        previewSearch: '搜索文件内容',
        previewNoMatch: '无匹配',
        previewPrev: '上一个',
        previewNext: '下一个',
        previewRefresh: '刷新',
        previewOpenFolder: '打开文件夹',
        diffTitle: 'Git 改动预览',
        diffLoading: '加载 diff…',
        diffEmpty: '没有改动',
        diffFailed: '加载失败：{reason}',
        diffTruncated: 'diff 过长，仅显示前 {n} 行',
        undoRollback: '撤销回滚',
        undoConfirm: '确认撤销？',
        undoing: '撤销中…',
        undoFailed: '撤销失败：{reason}',
        undoSuccess: '已回到 {sha}',
        tabClose: '关闭',
        cardOpen: '打开工作台',
        cardCollapse: '收起',
        cardExpand: '展开',
      checkNeedFix: '{n} 个文件需要转 GBK',
      checkClean: '全部符合 GBK（共 {n} 个文件）',
      checking: '检查中…',
      statusConnected: '工作台已连接 · {name}',
      statusIdle: '未选择工作台',
      statusAllowNew: '允许新建文件',
      statusMeta: 'GBK · CRLF · Python 3.7',
      },
      en: {
        panel: 'Workbench',
        title: 'QMT Strategy Workbench',
        subtitle: 'Scan a directory, tick the writable files, leave the rest locked.',
        emptyTitle: 'No workbench yet',
        emptyBody: 'Pick a directory that holds your QMT strategies. The workbench scans its strategy files and you tick the ones the agent may change.',
        add: 'Add workbench',
        addTitle: 'Choose a QMT strategy directory',
        pathPlaceholder: 'Paste a path, e.g. D:\\QMT\\python\\momentum',
        browse: 'Browse',
        browseUp: 'Up',
        pickFolder: 'Pick folder',
        noSubdirs: 'No subdirectories',
        confirm: 'Add',
        cancel: 'Cancel',
        writable: 'Writable',
        locked: 'Locked',
        writableCount: 'Writable {n} / {total}',
        filesSection: 'Files and permissions',
        explorer: 'Explorer',
        allowSection: 'Allowed',
        noAllowed: 'Nothing allowed yet — every file stays locked.',
        allowNew: 'Allow new files',
        allowNewHint: 'When on, the agent may create files that do not exist yet. Existing files that stay unticked remain locked.',
        lockWarn: 'Nothing is ticked, so agent writes get rejected. Tick the files to edit on the left.',
        switchTo: 'Switch',
        enter: 'Open session',
        enterSection: 'Start talking',
        enterHint: 'The conversation and the file editing live in the DSH session screen: chat in the middle, files and changes on the right. The workbench points that session at this strategy directory and decides which files are writable.',
        noNav: 'This UI has no session navigation service (uiWorkspace), so it cannot jump to the session automatically.',
        overview: 'Overview',
        statWritable: 'Writable',
        statLocked: 'Locked',
        statTotal: 'Total',
        noFiles: 'No strategy files found in this directory.',
        rescan: 'Rescan',
        remove: 'Remove from list',
        saving: 'Saving',
        saved: 'Saved',
        saveFailed: 'Save failed: {reason}',
        loading: 'Loading',
        loadFailed: 'Could not load: {reason}',
        missingDir: 'Directory not found',
        hint: 'Only the ticked files may be rewritten; every other strategy in the same directory stays off limits.',
        flyoutTitle: 'Workbenches',
        flyoutEmpty: 'No workbench yet',
        sessionTitle: 'QMT Strategy Workbench',
        sessionSpec: 'Strategy Spec',
        sessionCheck: 'Encoding Check',
        sessionSwitch: 'Switch Workbench',
        dockTemplate: 'Low-cost Tokens',
        dockGroup: 'Community',
        heroHeadline: '提塔利克QMT策略编写台',
        heroSub: 'V1.0 powered by 宁尚拙',
        cardBrand: '提塔利克QMT策略编写台 powered by 宁尚拙',
        cardContact: '各类工作台定制请联系QQ:798623',
        dockCheck: 'Bilibili',
        dockGithub: 'GitHub',
        dockFiles: 'Writable Files',
        dockReopen: 'Reopen Sidebar',
        dockInfo: '{n} writable files',
        dockNoWorkbench: 'No workbench selected',
        secTitle: 'QMT Workbench',
        secWritable: '{n} writable files',
        secEmpty: 'No writable files ticked yet',
        secAllowNew: 'New files allowed',
        secOpen: 'Open workbench',
        previewHint: 'Click a file above to preview it',
        previewLoading: 'Reading…',
        previewFailed: 'Could not read: {reason}',
        previewTruncated: 'Showing first {n} lines only',
        previewSearch: 'Search file content',
        previewNoMatch: 'No match',
        previewPrev: 'Previous',
        previewNext: 'Next',
        previewRefresh: 'Refresh',
        previewOpenFolder: 'Open Folder',
        diffTitle: 'Git Diff Preview',
        diffLoading: 'Loading diff…',
        diffEmpty: 'No changes',
        diffFailed: 'Failed: {reason}',
        diffTruncated: 'Diff too long, showing first {n} lines',
        undoRollback: 'Undo Rollback',
        undoConfirm: 'Confirm undo?',
        undoing: 'Undoing…',
        undoFailed: 'Undo failed: {reason}',
        undoSuccess: 'Restored to {sha}',
        tabClose: 'Close',
        cardOpen: 'Open workbench',
        cardCollapse: 'Collapse',
        cardExpand: 'Expand',
      checkNeedFix: '{n} files need GBK conversion',
      checkClean: 'All files already GBK ({n} total)',
      checking: 'Checking…',
      statusConnected: 'Workbench connected · {name}',
      statusIdle: 'No workbench selected',
      statusAllowNew: 'New files allowed',
      statusMeta: 'GBK · CRLF · Python 3.7',
      },
    }

    /* ---------------------------------------------------------------- *
     * Transport
     * ---------------------------------------------------------------- */

    function apiPath(suffix) {
      const url = new URL(suffix.replace(/^\/+/, ''), document.baseURI)
      return url.pathname + url.search
    }

    async function readJson(url, init) {
      const response = await fetch(apiPath(url), { cache: 'no-store', ...init })
      let body = null
      try {
        body = await response.json()
      } catch {
        throw new Error(`HTTP ${response.status}`)
      }
      if (!body || body.ok !== true) {
        throw new Error((body && body.error && body.error.message) || `HTTP ${response.status}`)
      }
      return body.data
    }

    const getState = () => readJson(`${API}/state`)
    const getScan = (dir) => readJson(`${API}/scan?dir=${encodeURIComponent(dir)}`)
    const getBrowse = (dir) => readJson(`${API}/browse?path=${encodeURIComponent(dir || '')}`)
    const getEncoding = (dir) => readJson(`${API}/check-encoding?dir=${encodeURIComponent(dir)}`)

    function post(url, body) {
      return readJson(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    }

    const addWorkbench = (dir) => post(`${API}/workbenches`, { dir })
    const removeWorkbench = (dir) => post(`${API}/workbenches/remove`, { dir })
    const chooseCurrent = (dir) => post(`${API}/current`, { dir })
    const saveAllowlist = (dir, allowed, allowNew) => post(`${API}/allow`, { dir, allowed, allowNew })
    const openWorkbench = (dir) => post(`${API}/open`, { dir })

    /* Git API */
    const getGitStatus = (dir) => readJson(`${API}/git/status?dir=${encodeURIComponent(dir)}`)
    const getGitLog = (dir) => readJson(`${API}/git/log?dir=${encodeURIComponent(dir)}`)
    /* sha 可选：指定提交的改动（sha~1 → sha）。不传则默认 HEAD~1 → HEAD。 */
    const getGitDiff = (dir, sha) => readJson(`${API}/git/diff?dir=${encodeURIComponent(dir)}${sha ? `&sha=${encodeURIComponent(sha)}` : ''}`)
    const rollbackGit = (dir, sha) => post(`${API}/git/rollback`, { dir, sha })
    const initGit = (dir) => post(`${API}/git/init`, { dir })
    /* 撤销回滚：git reset --hard HEAD@{1}，回到上一次 HEAD 移动前的位置 */
    const undoRollbackGit = (dir) => post(`${API}/git/undo-rollback`, { dir })
    const getSkills = () => readJson(`${API}/skills`)
    /* 文件预览：host 按文件原始编码（GBK 等）解码后返回带行号的内容 */
    const getFileContent = (dir, rel) => post(`${API}/file-content`, { dir, rel })
    /* Git 改动预览：host 用 spawnSync 拿 raw bytes + sniffEncoding 解码，GBK 正确 */
    const getGitFileDiff = (dir, file, sha) => post(`${API}/git/file-diff`, { dir, file, sha: sha || undefined })

    /* ---------------------------------------------------------------- *
     * Cross-component signal: the rail's "add" entry asks the page to open
     * its directory chooser. Tiny on purpose — no store, no context.
     * ---------------------------------------------------------------- */

    const addRequests = new Set()

    function requestAdd() {
      for (const listener of addRequests) listener()
    }

    function onRequestAdd(listener) {
      addRequests.add(listener)
      return () => addRequests.delete(listener)
    }

    /* ---------------------------------------------------------------- *
     * Formatting
     * ---------------------------------------------------------------- */

    function formatSize(bytes) {
      if (!bytes || bytes < 1024) return `${bytes || 0} B`
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
      return `${(bytes / 1024 / 1024).toFixed(1)} MB`
    }

    function formatTime(ms) {
      if (!ms) return ''
      const date = new Date(ms)
      const pad = (n) => String(n).padStart(2, '0')
      return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
    }

    function basename(dir) {
      const parts = String(dir).split(/[\\/]/).filter(Boolean)
      return parts.length > 0 ? parts[parts.length - 1] : String(dir)
    }

    /* 目录归属判断：会话 cwd 必须落在某个工作台目录内，卡片才显示。 */
    function foldPath(value) {
      return String(value || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
    }

    function isInsideDir(parent, child) {
      const outer = foldPath(parent)
      const inner = foldPath(child)
      if (!outer || !inner) return false
      return inner === outer || inner.startsWith(outer + '/')
    }

    /* ---------------------------------------------------------------- *
     * Theme registry — 与 CSS [data-wq-theme] 分组、index.js THEME_IDS 同步。
     * 后期"一键切换" UI 渲染 THEMES 列表，POST /api/theme 改 state.theme 即可。
     * ---------------------------------------------------------------- */
    const DEFAULT_THEME = 'midnight'
    const THEME_IDS = ['midnight', 'graphite', 'jade']
    const THEMES = [
      { id: 'midnight', name: '午夜星辰', desc: '靛蓝入紫，深邃夜色' },
      { id: 'graphite', name: '石墨蓝调', desc: '极简灰黑，冷静专业' },
      { id: 'jade', name: '翡青流金', desc: '翡青为底，金辉点缀' },
    ]

    /* ---------------------------------------------------------------- *
     * Styles — gradient-glass, entirely token driven
     * ---------------------------------------------------------------- */

    /* CSS 内联在下方模板字符串里（客户端 loader 不能 require 本地文件）。
     * 所有颜色统一走 --wq-* 变量，改样式直接改这段字符串。 */
    const CSS = `
/* ================================================================== *
 * 主题系统：变量按 [data-wq-theme] 分组，组件根挂 data-wq-theme。
 * 新增主题 = 此处加一组 + THEMES 元数据 + index.js THEME_IDS 同步。
 * 无 data 属性时回退默认 midnight。仅作用于插件自身（.wq-root 作用域），
 * DSH 原生 UI 零影响。
 * ================================================================== */
.wq-root {
  --wq-mono: "Cascadia Mono", Consolas, "SF Mono", ui-monospace, monospace;
  --wq-sheen: inset 0 1px 0 rgba(255, 255, 255, 0.08);
  color: var(--wq-ink);
  font-size: 13px;
  line-height: 1.5;
}

/* ---- midnight · 午夜星辰（默认）：靛蓝入紫，深邃夜色 ---- */
.wq-root,
.wq-root[data-wq-theme='midnight'] {
  --wq-accent: #6366f1;
  --wq-accent-soft: rgba(99, 102, 241, 0.15);
  --wq-accent-line: rgba(99, 102, 241, 0.4);
  --wq-tint-a: #6366f1;
  --wq-tint-b: #a855f7;
  --wq-tint-c: rgba(99, 102, 241, 0.10);
  --wq-bg-base: #1a1a2e;
  --wq-glass: #232342;
  --wq-card: #2a2a4a;
  --wq-card-solid: #232342;
  --wq-ink: #f2f4fb;
  --wq-ink-dim: #c8ccde;
  --wq-line: rgba(255, 255, 255, 0.08);
  --wq-hover: rgba(99, 102, 241, 0.07);
  /* Shiki token 色板：覆盖 css-variables 主题，匹配午夜星辰深色背景 */
  --shiki-foreground: var(--wq-ink);
  --shiki-background: var(--wq-card-solid);
  --shiki-token-keyword: #f286c4;
  --shiki-token-string: #69db7c;
  --shiki-token-comment: #6b7280;
  --shiki-token-function: #a78bfa;
  --shiki-token-parameter: #fb923c;
  --shiki-token-constant: #67e8f9;
  --shiki-token-punctuation: #9ca3af;
  --shiki-token-string-expression: #86efac;
  --shiki-token-link: #818cf8;
}

/* ---- graphite · 石墨蓝调：Linear/Vercel 式极简灰黑，冷静专业 ---- */
.wq-root[data-wq-theme='graphite'] {
  --wq-accent: #5e6ad2;
  --wq-accent-soft: rgba(94, 106, 210, 0.16);
  --wq-accent-line: rgba(94, 106, 210, 0.45);
  --wq-tint-a: #5e6ad2;
  --wq-tint-b: #9a8cff;
  --wq-tint-c: rgba(94, 106, 210, 0.08);
  --wq-bg-base: #0e0f13;
  --wq-glass: #17191f;
  --wq-card: #1c1f27;
  --wq-card-solid: #17191f;
  --wq-ink: #f0f2f8;
  --wq-ink-dim: #bcc2d4;
  --wq-line: rgba(255, 255, 255, 0.07);
  --wq-hover: rgba(94, 106, 210, 0.08);
  --shiki-foreground: var(--wq-ink);
  --shiki-background: var(--wq-card-solid);
  --shiki-token-keyword: #f286c4;
  --shiki-token-string: #69db7c;
  --shiki-token-comment: #6b7280;
  --shiki-token-function: #a78bfa;
  --shiki-token-parameter: #fb923c;
  --shiki-token-constant: #67e8f9;
  --shiki-token-punctuation: #9ca3af;
  --shiki-token-string-expression: #86efac;
  --shiki-token-link: #818cf8;
}

/* ---- jade · 翡青流金：金融终端式沉稳，翡青为底金辉点缀 ---- */
.wq-root[data-wq-theme='jade'] {
  --wq-accent: #2dd4bf;
  --wq-accent-soft: rgba(45, 212, 191, 0.14);
  --wq-accent-line: rgba(45, 212, 191, 0.4);
  --wq-tint-a: #2dd4bf;
  --wq-tint-b: #d4b36a;
  --wq-tint-c: rgba(45, 212, 191, 0.08);
  --wq-bg-base: #0d1917;
  --wq-glass: #122420;
  --wq-card: #163029;
  --wq-card-solid: #122420;
  --wq-ink: #eaf5f1;
  --wq-ink-dim: #b8d4ca;
  --wq-line: rgba(255, 255, 255, 0.08);
  --wq-hover: rgba(45, 212, 191, 0.07);
  --shiki-foreground: var(--wq-ink);
  --shiki-background: var(--wq-card-solid);
  --shiki-token-keyword: #f286c4;
  --shiki-token-string: #69db7c;
  --shiki-token-comment: #6b7280;
  --shiki-token-function: #a78bfa;
  --shiki-token-parameter: #fb923c;
  --shiki-token-constant: #67e8f9;
  --shiki-token-punctuation: #9ca3af;
  --shiki-token-string-expression: #86efac;
  --shiki-token-link: #818cf8;
}

/* ---------- rail glyph ---------- */
.wq-rail {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
}
.wq-rail-glow {
  position: absolute;
  inset: 6%;
  border-radius: 10px;
  background: linear-gradient(135deg, var(--wq-accent), color-mix(in srgb, var(--wq-accent) 35%, #a855f7));
  opacity: 0;
  filter: blur(9px);
  transition: opacity .22s ease;
  pointer-events: none;
}
.wq-rail.on .wq-rail-glow,
.wq-rail:hover .wq-rail-glow { opacity: .55; }
.wq-rail svg { position: relative; display: block; }
.wq-rail-mark {
  position: absolute;
  left: -10000px;
  top: -10000px;
}

/* ---------- flyout ---------- */
.wq-flyout {
  position: fixed;
  z-index: 2147483000;
  min-width: 236px;
  max-width: 320px;
  padding: 8px;
  border-radius: 14px;
  border: 1px solid var(--wq-line);
  background:
    radial-gradient(120% 140% at 0% 0%, var(--wq-accent-soft), transparent 62%),
    var(--wq-card);
  backdrop-filter: blur(20px) saturate(1.25);
  -webkit-backdrop-filter: blur(20px) saturate(1.25);
  box-shadow: 0 18px 48px -14px rgba(0, 0, 0, .38), 0 2px 8px -2px rgba(0, 0, 0, .18);
  animation: wq-fade .16s ease both;
}
@keyframes wq-fade { from { opacity: 0; transform: translateX(-4px); } to { opacity: 1; transform: none; } }
.wq-flyout-t {
  padding: 4px 10px 8px;
  font-size: 10.5px;
  letter-spacing: .9px;
  text-transform: uppercase;
  font-weight: 650;
  color: var(--wq-ink-dim);
}
.wq-fi {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--wq-ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background .14s ease;
}
.wq-fi:hover { background: var(--wq-hover); }
.wq-fi.current {
  background: linear-gradient(135deg, var(--wq-accent-soft), transparent);
  box-shadow: inset 0 0 0 1px var(--wq-accent-line);
}
.wq-fi .wq-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--wq-accent);
  box-shadow: 0 0 7px var(--wq-accent);
}
.wq-fi .wq-dot.muted { background: var(--wq-line); box-shadow: none; }
.wq-fi .wq-fi-main { min-width: 0; flex: 1; }
.wq-fi .wq-fi-name { display: block; font-size: 12.5px; font-weight: 550; }
.wq-fi .wq-fi-path {
  display: block;
  margin-top: 1px;
  font-size: 10.5px;
  font-family: var(--wq-mono);
  color: var(--wq-ink-dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  direction: rtl;
  text-align: left;
}
.wq-fi-add {
  margin-top: 6px;
  border: 1px dashed var(--wq-line);
  justify-content: center;
  color: var(--wq-ink-dim);
  font-size: 12px;
}
.wq-fi-add:hover { border-color: var(--wq-accent-line); color: var(--wq-ink); }
.wq-flyout-empty {
  padding: 10px;
  font-size: 12px;
  color: var(--wq-ink-dim);
}

/* ---------- page: IDE shell ---------- */
.wq-page {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: auto;
  background:
    radial-gradient(880px 520px at 0% -16%, var(--wq-tint-a), transparent 58%),
    radial-gradient(760px 540px at 104% 112%, var(--wq-tint-b), transparent 62%),
    radial-gradient(600px 420px at 62% -30%, var(--wq-tint-c), transparent 66%),
    var(--wq-bg-base);
}

/* toolbar */
.wq-bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  height: 52px;
  padding: 0 14px;
  border-bottom: 1px solid var(--wq-line);
  background: color-mix(in srgb, var(--wq-card-solid) 58%, transparent);
  backdrop-filter: blur(24px) saturate(1.35);
  -webkit-backdrop-filter: blur(24px) saturate(1.35);
  box-shadow: var(--wq-sheen);
}
.wq-bar-mark { flex: none; display: grid; place-items: center; width: 26px; height: 26px; }
.wq-bar-main { min-width: 0; flex: 1; display: flex; align-items: baseline; gap: 10px; }
.wq-bar-name {
  flex: none;
  font-size: 13.5px;
  font-weight: 680;
  letter-spacing: .2px;
  color: var(--wq-ink);
}
.wq-bar-path {
  min-width: 0;
  font-family: var(--wq-mono);
  font-size: 11px;
  color: var(--wq-ink-dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  direction: rtl;
  text-align: left;
}
.wq-bar-actions { flex: none; display: flex; gap: 6px; }
.wq-badge {
  flex: none;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: .6px;
  padding: 2px 6px;
  border-radius: 5px;
  color: var(--wq-accent);
  background: var(--wq-accent-soft);
  border: 1px solid var(--wq-accent-line);
}
.wq-btn {
  font: inherit;
  font-size: 11.5px;
  padding: 5px 11px;
  border-radius: 7px;
  border: 1px solid var(--wq-line);
  background: color-mix(in srgb, var(--wq-card-solid) 72%, transparent);
  color: var(--wq-ink);
  cursor: pointer;
  white-space: nowrap;
  transition: border-color .14s ease, background .14s ease;
}
.wq-btn:hover { border-color: var(--wq-accent); background: color-mix(in srgb, var(--wq-accent) 18%, var(--wq-card-solid)); }
.wq-btn.primary {
  border-color: var(--wq-accent-line);
  background: linear-gradient(135deg, var(--wq-accent-soft), transparent);
  color: var(--wq-ink);
  font-weight: 620;
}
.wq-btn.ghost { background: transparent; color: var(--wq-ink-dim); }
.wq-btn:disabled { opacity: .5; cursor: default; }

/* split view — 上下分割：上半文件树+概览，下半 Git */
.wq-main { flex: 1; min-height: 0; display: flex; flex-direction: column; }

.wq-tree {
  flex: none;
  width: 340px;
  min-width: 200px;
  display: flex;
  flex-direction: column;
  border-right: 1px solid var(--wq-line);
  background: color-mix(in srgb, var(--wq-card-solid) 80%, transparent);
  backdrop-filter: blur(20px) saturate(1.2);
  -webkit-backdrop-filter: blur(20px) saturate(1.2);
}
/* 拖拽分隔条：鼠标按住拖动改变文件树宽度 */
.wq-tree-resize {
  flex: none;
  width: 4px;
  cursor: col-resize;
  background: transparent;
  transition: background .14s ease;
  position: relative;
}
/* 加宽命中区域，避免 4px 细条难抓 */
.wq-tree-resize::before {
  content: '';
  position: absolute;
  inset: 0 -3px;
}
.wq-tree-resize:hover, .wq-tree-resize.dragging { background: var(--wq-accent); }
.wq-tree-resize.dragging { transition: none; }
/* 搜索框 */
.wq-search {
  flex: none;
  padding: 6px 10px 6px;
  border-bottom: 1px solid var(--wq-line);
}
.wq-search input {
  width: 100%;
  font: inherit;
  font-size: 12px;
  padding: 5px 9px;
  border-radius: 6px;
  border: 1px solid var(--wq-line);
  background: color-mix(in srgb, var(--wq-bg-base) 70%, transparent);
  color: var(--wq-ink);
  outline: none;
  box-sizing: border-box;
}
.wq-search input:focus { border-color: var(--wq-accent); }
.wq-search input::placeholder { color: var(--wq-ink-dim); }
.wq-tree-h {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px 8px;
  border-bottom: 1px solid var(--wq-line);
  font-size: 11px;
  letter-spacing: 1px;
  text-transform: uppercase;
  font-weight: 720;
  color: var(--wq-ink-dim);
}
.wq-tree-h .wq-count {
  margin-left: auto;
  font-family: var(--wq-mono);
  letter-spacing: 0;
  text-transform: none;
  font-weight: 500;
}
.wq-tree-b { flex: 1; min-height: 0; overflow: auto; padding: 5px 5px 16px; }

.wq-group-h {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 5px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--wq-ink-dim);
  font: inherit;
  font-size: 12.5px;
  font-weight: 650;
  text-align: left;
  cursor: pointer;
}
.wq-group-h:hover { background: var(--wq-hover); color: var(--wq-ink); }
.wq-chev {
  flex: none;
  display: block;
  color: var(--wq-ink-dim);
  transition: transform .16s ease, color .16s ease;
}
.wq-chev.open { transform: rotate(90deg); }
.wq-group-h:hover .wq-chev { color: var(--wq-ink); }
/* 空文件夹：没有内容可展开，用占位保持对齐 */
.wq-chev-spacer { flex: none; width: 14px; height: 14px; display: block; }
.wq-group-h.empty { cursor: default; opacity: .62; }
.wq-group-h.empty:hover { background: transparent; color: var(--wq-ink-dim); }
.wq-group-t {
  min-width: 0;
  flex: 1;
  font-family: var(--wq-mono);
  font-size: 11px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wq-group-n { flex: none; font-family: var(--wq-mono); font-size: 10px; opacity: .6; }

.wq-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px 4px 19px;
  border-left: 2px solid transparent;
  border-radius: 6px;
  cursor: pointer;
  transition: background .12s ease;
}
.wq-row:hover { background: var(--wq-hover); }
.wq-row.on {
  background: linear-gradient(90deg, var(--wq-accent-soft), transparent 82%);
  border-left-color: var(--wq-accent);
}
.wq-row input[type="checkbox"] {
  flex: none;
  width: 13px;
  height: 13px;
  margin: 0;
  accent-color: var(--wq-accent);
  cursor: pointer;
}
.wq-row .wq-file { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: 8px; }
.wq-row .wq-file-name {
  min-width: 0;
  flex: 1;
  font-family: var(--wq-mono);
  font-size: 13px;
  color: var(--wq-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wq-row.off .wq-file-name { color: var(--wq-ink-dim); }
.wq-row .wq-file-size { flex: none; font-family: var(--wq-mono); font-size: 11px; color: var(--wq-ink-dim); }
.wq-row .wq-file-time { flex: none; font-family: var(--wq-mono); font-size: 10.5px; color: var(--wq-ink-dim); opacity: 0.7; }
/* 树被拖窄时：先隐藏时间列，再隐藏大小列，保证文件名可读 */
.wq-tree.narrow .wq-row .wq-file-time { display: none; }
.wq-tree.narrow .wq-row .wq-file { gap: 6px; }
.wq-tree.narrow .wq-row .wq-file-size { display: none; }
.wq-tag {
  flex: none;
  font-size: 9.5px;
  font-weight: 680;
  letter-spacing: .2px;
  padding: 1px 5px;
  border-radius: 4px;
  border: 1px solid transparent;
}
.wq-tag.g {
  color: #22c55e;
  background: rgba(34, 197, 94, 0.12);
  border-color: rgba(34, 197, 94, 0.3);
}
.wq-tag.r {
  color: var(--wq-ink-dim);
  background: rgba(255, 255, 255, 0.04);
  border-color: var(--wq-line);
}
/* 加密文件标记：橙红色，醒目警示 agent 不可读写 */
.wq-tag.e {
  color: #f59e0b;
  background: rgba(245, 158, 11, 0.12);
  border-color: rgba(245, 158, 11, 0.3);
}

/* right pane */
.wq-pane { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.wq-tabs {
  flex: none;
  display: flex;
  height: 36px;
  border-bottom: 1px solid var(--wq-line);
  background: color-mix(in srgb, var(--wq-card-solid) 50%, transparent);
}
.wq-tab {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 15px;
  font-size: 11.5px;
  color: var(--wq-ink-dim);
  border-right: 1px solid var(--wq-line);
  border-top: 2px solid transparent;
  background: transparent;
}
.wq-tab.on {
  color: var(--wq-ink);
  border-top-color: var(--wq-accent);
  background: color-mix(in srgb, var(--wq-bg-base) 52%, transparent);
}
.wq-pane-b { flex: 1; min-height: 0; overflow: auto; padding: 18px 20px 26px; }

.wq-sect { margin-bottom: 22px; }
.wq-sect-h {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 10px;
  font-size: 9.5px;
  letter-spacing: 1px;
  text-transform: uppercase;
  font-weight: 720;
  color: var(--wq-ink-dim);
}
.wq-sect-h .wq-count {
  margin-left: auto;
  font-family: var(--wq-mono);
  letter-spacing: 0;
  text-transform: none;
  font-weight: 500;
}
.wq-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(118px, 1fr)); gap: 10px; }
.wq-stat {
  padding: 12px 14px;
  border: 1px solid var(--wq-line);
  border-radius: 10px;
  background: var(--wq-glass);
  backdrop-filter: blur(18px) saturate(1.25);
  -webkit-backdrop-filter: blur(18px) saturate(1.25);
  box-shadow: var(--wq-sheen);
}
.wq-stat-n { display: block; font-family: var(--wq-mono); font-size: 24px; font-weight: 620; line-height: 1.1; }
.wq-stat-n.acc { color: var(--wq-accent); }
.wq-stat-l { display: block; margin-top: 3px; font-size: 11px; color: var(--wq-ink-dim); }

.wq-allow {
  border: 1px solid var(--wq-line);
  border-radius: 10px;
  overflow: hidden;
  background: var(--wq-glass);
  backdrop-filter: blur(18px) saturate(1.25);
  -webkit-backdrop-filter: blur(18px) saturate(1.25);
  box-shadow: var(--wq-sheen);
}
.wq-allow-row {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 6px 12px;
  font-family: var(--wq-mono);
  font-size: 11.5px;
  border-bottom: 1px solid var(--wq-line);
}
.wq-allow-row:last-child { border-bottom: 0; }
.wq-allow-row .wq-ok { color: #22c55e; flex: none; }
.wq-allow-row .wq-rel { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wq-toggle {
  cursor: pointer;
  border-top: 1px solid var(--wq-line);
  color: var(--wq-ink-dim);
}
.wq-toggle:hover { background: color-mix(in srgb, var(--wq-card) 60%, transparent); }
.wq-toggle input[type='checkbox'] {
  width: 13px;
  height: 13px;
  margin: 0;
  accent-color: var(--wq-accent);
  flex: none;
}
.wq-allow-empty { padding: 13px 12px; font-size: 11.5px; color: var(--wq-ink-dim); }
.wq-hint { font-size: 11.5px; line-height: 1.8; color: var(--wq-ink-dim); }
.wq-hint code {
  font-family: var(--wq-mono);
  font-size: 11px;
  padding: 1px 5px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--wq-accent) 14%, transparent);
  color: var(--wq-ink);
}

.wq-empty { flex: 1; display: grid; place-items: center; text-align: center; padding: 40px 24px; }
.wq-empty-inner { max-width: 470px; }
.wq-empty h3 { font-size: 16px; font-weight: 680; margin: 0 0 10px; }
.wq-empty p { margin: 0 auto 20px; max-width: 430px; font-size: 12.5px; color: var(--wq-ink-dim); line-height: 1.85; }

.wq-errorbar {
  flex: none;
  padding: 7px 14px;
  font-size: 11.5px;
  color: #ef4444;
  background: rgba(239, 68, 68, 0.12);
  border-bottom: 1px solid rgba(239, 68, 68, 0.3);
}

/* status bar */
.wq-status {
  flex: none;
  display: flex;
  align-items: center;
  gap: 14px;
  height: 26px;
  padding: 0 13px;
  border-top: 1px solid var(--wq-line);
  font-size: 10.5px;
  color: var(--wq-ink-dim);
  background: color-mix(in srgb, var(--wq-card-solid) 44%, transparent);
  backdrop-filter: blur(20px) saturate(1.2);
  -webkit-backdrop-filter: blur(20px) saturate(1.2);
}
.wq-status .wq-sp { flex: 1; }
.wq-status .wq-build {
  font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 9.5px;
  letter-spacing: 0.06em;
  opacity: 0.55;
  margin-right: 10px;
}
.wq-status .ok { color: #22c55e; }
.wq-status .warn { color: #f59e0b; }
.wq-status .err { color: #ef4444; }

/* ---------- dialog ---------- */
.wq-scrim {
  position: fixed;
  inset: 0;
  z-index: 2147482000;
  display: grid;
  place-items: center;
  background: rgba(0, 0, 0, .42);
  backdrop-filter: blur(3px);
  -webkit-backdrop-filter: blur(3px);
  padding: 24px;
  animation: wq-fade .14s ease both;
}
.wq-dialog {
  width: min(620px, 100%);
  max-height: min(78vh, 640px);
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  border: 1px solid var(--wq-line);
  background:
    radial-gradient(120% 120% at 0% 0%, var(--wq-accent-soft), transparent 58%),
    var(--wq-card-solid);
  box-shadow: 0 30px 80px -20px rgba(0, 0, 0, .5);
  overflow: hidden;
}
.wq-dialog-h {
  padding: 18px 20px 12px;
  font-size: 14px;
  font-weight: 650;
}
.wq-dialog-b { padding: 0 20px 8px; display: flex; flex-direction: column; gap: 10px; min-height: 0; }
.wq-input {
  font: inherit;
  font-family: var(--wq-mono);
  font-size: 12px;
  width: 100%;
  padding: 9px 11px;
  border-radius: 9px;
  border: 1px solid var(--wq-line);
  background: color-mix(in srgb, var(--wq-bg-base) 70%, transparent);
  color: var(--wq-ink);
  outline: none;
}
.wq-input:focus { border-color: var(--wq-accent-line); }
.wq-browse-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  font-family: var(--wq-mono);
  font-size: 11px;
  color: var(--wq-ink-dim);
}
.wq-browse-bar .wq-sp { flex: 1; }
.wq-list {
  flex: 1;
  min-height: 120px;
  max-height: 300px;
  overflow: auto;
  border: 1px solid var(--wq-line);
  border-radius: 10px;
  background: color-mix(in srgb, var(--wq-bg-base) 55%, transparent);
  padding: 6px;
}
.wq-list-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 9px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--wq-ink);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.wq-list-item:hover { background: var(--wq-hover); }
.wq-list-item .wq-ico { color: var(--wq-accent); font-size: 11px; }
.wq-list-empty { padding: 14px; font-size: 12px; color: var(--wq-ink-dim); text-align: center; }
.wq-dialog-f {
  padding: 12px 20px 18px;
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  align-items: center;
}
.wq-dialog-f .wq-sp { flex: 1; }

/* ---------- session header ---------- */
.wq-session-header {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 44px;
  padding: 0 14px;
  background: linear-gradient(90deg, var(--wq-accent-soft), transparent 60%),
    color-mix(in srgb, #232342 60%, transparent);
  border-bottom: 1px solid var(--wq-line);
  backdrop-filter: blur(20px) saturate(1.2);
  -webkit-backdrop-filter: blur(20px) saturate(1.2);
}
.wq-sh-logo {
  flex: none;
  width: 26px; height: 26px;
  border-radius: 7px;
  background: linear-gradient(135deg, var(--wq-accent), #a855f7);
  display: grid; place-items: center;
  font-size: 13px; font-weight: 700;
  color: #fff;
}
.wq-sh-title { flex: none; font-size: 13px; font-weight: 660; letter-spacing: 0.2px; color: var(--wq-ink); }
.wq-sh-sep { flex: none; width: 1px; height: 18px; background: var(--wq-line); }
.wq-sh-path {
  min-width: 0;
  font-family: var(--wq-mono);
  font-size: 11px;
  color: var(--wq-ink-dim);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wq-sh-badge {
  flex: none;
  font-size: 9px; font-weight: 700;
  padding: 2px 7px; border-radius: 5px;
  color: var(--wq-accent);
  background: var(--wq-accent-soft);
  border: 1px solid var(--wq-accent-line);
}
.wq-sh-spacer { flex: 1; }
.wq-sh-btn {
  font: inherit; font-size: 12px;
  padding: 4px 10px; border-radius: 6px;
  border: 1px solid var(--wq-line);
  background: transparent;
  color: var(--wq-ink-dim);
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.14s ease;
}
.wq-sh-btn:hover { border-color: var(--wq-accent); color: var(--wq-ink); background: color-mix(in srgb, var(--wq-accent) 18%, var(--wq-card-solid)); }

/* ---------- composer dock ---------- */
.wq-dock {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  background: transparent;
  flex-wrap: wrap;
}
.wq-dock-btn {
  font: inherit; font-size: 11px;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid var(--wq-line);
  background: var(--wq-card-solid);
  color: var(--wq-ink);
  cursor: pointer;
  white-space: nowrap;
  transition: all 0.14s ease;
}
.wq-dock-btn:hover { border-color: var(--wq-accent); background: color-mix(in srgb, var(--wq-accent) 20%, var(--wq-card-solid)); }
.wq-dock-sp { flex: 1; }
.wq-dock-info {
  font-size: 10px;
  color: var(--wq-ink);
  font-family: var(--wq-mono);
  padding: 3px 8px;
  border-radius: 5px;
  background: var(--wq-card-solid);
}

/* ---------- brand surfaces (hero mark + header chip) ---------- */
.wq-hero-brand { display: inline-flex; align-items: center; gap: 10px; }
.wq-hero-mark {
  display: grid; place-items: center;
  flex: none;
  background: linear-gradient(135deg, var(--wq-tint-a), var(--wq-tint-b));
  box-shadow: var(--wq-sheen), 0 10px 24px -14px var(--wq-accent-line);
}
.wq-hero-glyph { font-weight: 800; color: #fff; letter-spacing: 0.5px; }
.wq-hero-title { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
/* 首屏底色是 DSH 自带的浅色背景，不是插件的 --wq-* 深色面；
 * 用 --wq-ink（浅色墨水）会浅字压浅底发虚，所以这里写死深色。 */
.wq-hero-headline { font-size: 22px; font-weight: 600; line-height: 28px; color: #000; white-space: nowrap; }
.wq-hero-sub {
  font-family: var(--wq-mono); font-size: 12px; font-weight: 500;
  color: #1f2329; white-space: nowrap;
}
/* 工作台空白首屏：隐藏 DSH 自带标题组（探索未至之境 + 预览版徽标），改用上面的插件标题。
   证据：HeroShell 渲染 span.fishHitbox（内含本槽）后紧跟 span.titleGroup，
   见 app.asar 内 packages/client/ui-conversation/src/client/HeroShell.tsx。
   标题组没有官方槽位，只能按结构相邻关系隐藏；本槽缺席（非工作台会话）时规则不生效。 */
span:has(.wq-hero-mark) + span[class*="titleGroup"] { display: none; }
.wq-sh-action { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.wq-sh-chip {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 2px 8px 2px 4px;
  border-radius: 8px;
  background: var(--wq-accent-soft);
  border: 1px solid var(--wq-accent-line);
  min-width: 0;
}
.wq-sh-mark {
  width: 16px; height: 16px; flex: none;
  border-radius: 5px;
  display: grid; place-items: center;
  font-size: 9px; font-weight: 800; color: #fff;
  background: linear-gradient(135deg, var(--wq-tint-a), var(--wq-tint-b));
}
.wq-sh-name { font-size: 13px; font-weight: 650; color: #000; white-space: nowrap; }
.wq-sh-sub {
  font-family: var(--wq-mono); font-size: 11px; color: #1f2329;
  max-width: 160px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

/* ---------- session panel section ---------- */
.wq-sec {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  background: var(--wq-bg-base);
}
.wq-sec-head {
  display: flex; align-items: center; gap: 6px; min-width: 0;
  padding-bottom: 7px;
  border-bottom: 1px solid var(--wq-line);
}
.wq-sec-name {
  font-size: 12px; font-weight: 650; color: var(--wq-ink);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.wq-sec-path {
  font-family: var(--wq-mono); font-size: 11px; color: var(--wq-ink-dim);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  padding: 5px 8px;
  border-radius: 6px;
  border: 1px solid var(--wq-line);
  background: color-mix(in srgb, #ffffff 5%, transparent);
}
.wq-sec-list { display: flex; flex-direction: column; gap: 2px; }
.wq-sec-file {
  display: flex; align-items: center; gap: 6px;
  padding: 4px 8px; border-radius: 6px;
  font-family: var(--wq-mono); font-size: 12px; color: var(--wq-ink);
  transition: background .14s ease;
}
.wq-sec-file:hover { background: var(--wq-hover); }
.wq-sec-dot {
  width: 6px; height: 6px; flex: none; border-radius: 50%;
  background: #22c55e;
  box-shadow: 0 0 6px color-mix(in srgb, #22c55e 55%, transparent);
}
.wq-sec-rel { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wq-sec-empty { font-size: 12px; color: var(--wq-ink-dim); }
.wq-sec-foot { display: flex; align-items: center; gap: 8px; font-size: 11px; color: var(--wq-ink-dim); flex-wrap: wrap; }
.wq-sec-new {
  padding: 1px 7px; border-radius: 5px;
  color: var(--wq-accent);
  background: var(--wq-accent-soft);
  border: 1px solid var(--wq-accent-line);
}
.wq-sec-sp { flex: 1; }
.wq-sec-file { cursor: pointer; }
.wq-sec-file.active {
  background: color-mix(in srgb, var(--wq-accent) 14%, transparent);
  box-shadow: inset 2px 0 0 var(--wq-accent);
}

/* ---------- 右侧 Tab 内的文件预览（纯 <pre> + 行号，方案 A） ---------- */
.wq-pv { display: flex; flex-direction: column; min-height: 0; flex: 1; overflow: hidden; }
.wq-pv-bar {
  flex: none; display: flex; align-items: center; gap: 6px;
  padding: 4px 8px; font-size: 11px; color: var(--wq-ink-dim);
  border-bottom: 1px solid var(--wq-line);
}
.wq-pv-rel {
  font-family: var(--wq-mono); color: var(--wq-ink);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0;
}
.wq-pv-tag {
  flex: none; padding: 1px 6px; border-radius: 5px;
  font-family: var(--wq-mono); font-size: 11px;
  color: var(--wq-accent);
  background: var(--wq-accent-soft);
  border: 1px solid var(--wq-accent-line);
}
.wq-pv-sp { flex: 1; }
.wq-pv-limit { flex: none; white-space: nowrap; opacity: .75; }
.wq-pv-code {
  flex: 1; min-height: 0; overflow: auto;
  margin: 0; padding: 6px 0;
  background: var(--wq-card-solid);
  font-family: var(--dsw-font-mono, var(--wq-mono));
  font-size: 12px; line-height: 1.55;
  color: var(--wq-ink);
  tab-size: 4;
}
.wq-pv-line { display: flex; white-space: pre; }
.wq-pv-line:hover { background: color-mix(in srgb, var(--wq-accent) 8%, var(--wq-card-solid)); }
.wq-pv-n {
  flex: none; width: 44px; padding-right: 10px;
  text-align: right; color: var(--wq-ink-dim); user-select: none;
}
.wq-pv-t { flex: 1; padding-right: 12px; }
/* Shiki token span 行内排列；搜索高亮叠加在 token color 之上 */
.wq-pv-t span { white-space: pre; }
.wq-pv-msg { padding: 12px; font-size: 12px; color: var(--wq-ink-dim); }
.wq-pv-msg.err { color: #f87171; }

/* 预览内搜索条 */
.wq-pv-find {
  flex: none; display: flex; align-items: center; gap: 4px;
  padding: 4px 8px; border-bottom: 1px solid var(--wq-line);
}
.wq-pv-input {
  flex: 1; min-width: 0; height: 22px; padding: 0 8px;
  border-radius: 6px; border: 1px solid var(--wq-line);
  background: color-mix(in srgb, #ffffff 5%, transparent);
  color: var(--wq-ink); font-family: var(--wq-mono); font-size: 12px;
  outline: none;
}
.wq-pv-input:focus { border-color: var(--wq-accent); }
.wq-pv-count {
  flex: none; font-family: var(--wq-mono); font-size: 11px;
  color: var(--wq-ink-dim); white-space: nowrap;
}
.wq-pv-count.none { color: #f87171; }
.wq-pv-nav {
  flex: none; width: 22px; height: 22px; padding: 0;
  display: flex; align-items: center; justify-content: center;
  border-radius: 5px; border: 1px solid var(--wq-line);
  background: transparent; color: var(--wq-ink-dim);
  font-size: 11px; line-height: 1; cursor: pointer;
}
.wq-pv-nav:hover:not(:disabled) { border-color: var(--wq-accent); color: var(--wq-ink); }
.wq-pv-nav:disabled { opacity: .35; cursor: default; }
/* 命中行整行高亮；当前命中行更亮 + 左侧竖条 */
.wq-pv-line.hit { background: color-mix(in srgb, #f59e0b 14%, var(--wq-card-solid)); }
.wq-pv-line.hit.active {
  background: color-mix(in srgb, #f59e0b 30%, var(--wq-card-solid));
  box-shadow: inset 2px 0 0 #f59e0b;
}
.wq-pv-hl {
  background: color-mix(in srgb, #f59e0b 45%, transparent);
  border-radius: 2px; color: var(--wq-ink);
}

/* ---------- diff 预览 ---------- */
.wq-diff {
  flex: 1; min-height: 0; display: flex; flex-direction: column;
  overflow: hidden;
}
.wq-diff-bar {
  flex: none; display: flex; align-items: center; gap: 6px;
  padding: 4px 8px; border-bottom: 1px solid var(--wq-line);
  font-family: var(--wq-mono); font-size: 12px;
}
.wq-diff-rel { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wq-diff-tag {
  flex: none; padding: 1px 6px; border-radius: 4px;
  background: color-mix(in srgb, #ffffff 8%, transparent);
  color: var(--wq-ink-dim); font-size: 11px;
}
.wq-diff-code {
  flex: 1; min-height: 0; overflow: auto; margin: 0; padding: 0;
  font-family: var(--wq-mono); font-size: 13px; line-height: 1.5;
  background: var(--wq-card-solid);
}
.wq-diff-line {
  display: flex; white-space: pre; min-width: max-content;
}
.wq-diff-sign {
  flex: none; width: 16px; text-align: center;
  color: var(--wq-ink-dim); user-select: none;
}
.wq-diff-n {
  flex: none; width: 40px; text-align: right; padding-right: 6px;
  color: var(--wq-ink-dim); user-select: none; opacity: .6;
}
.wq-diff-t { flex: none; white-space: pre; }
.wq-diff-line.add { background: color-mix(in srgb, #22c55e 12%, var(--wq-card-solid)); }
.wq-diff-line.add .wq-diff-sign { color: #22c55e; }
.wq-diff-line.del { background: color-mix(in srgb, #ef4444 12%, var(--wq-card-solid)); }
.wq-diff-line.del .wq-diff-sign { color: #ef4444; }
.wq-diff-line.hunk { color: #38bdf8; padding: 4px 0; }
.wq-diff-line.meta { color: var(--wq-ink-dim); padding: 2px 0; }

/* ---------- 预览区 Tab 栏 ---------- */
.wq-pv-tabs {
  flex: none; display: flex; align-items: center; gap: 1px;
  padding: 0 4px; border-bottom: 1px solid var(--wq-line);
  background: color-mix(in srgb, #ffffff 3%, transparent);
  overflow-x: auto; scrollbar-width: none;
}
.wq-pv-tabs::-webkit-scrollbar { display: none; }
.wq-pv-tab {
  flex: none; display: flex; align-items: center; gap: 4px;
  padding: 4px 8px; cursor: pointer; border-radius: 5px 5px 0 0;
  font-size: 12px; color: var(--wq-ink-dim); white-space: nowrap;
  border-bottom: 2px solid transparent; transition: all .12s ease;
}
.wq-pv-tab:hover { color: var(--wq-ink); }
.wq-pv-tab.active {
  color: var(--wq-ink); border-bottom-color: var(--wq-accent);
  background: color-mix(in srgb, #ffffff 5%, transparent);
}
.wq-pv-tab-icon { font-size: 11px; opacity: .7; }
.wq-pv-tab-label { max-width: 140px; overflow: hidden; text-overflow: ellipsis; }
.wq-pv-tab-close {
  width: 14px; height: 14px; padding: 0; border: none; border-radius: 3px;
  background: transparent; color: var(--wq-ink-dim); font-size: 13px;
  line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center;
}
.wq-pv-tab-close:hover { background: color-mix(in srgb, #ffffff 15%, transparent); color: var(--wq-ink); }

/* ---------- GitPanel 展开的改动文件行 ---------- */
.wq-git-chg {
  display: flex; align-items: center; gap: 6px;
  padding: 4px 12px; cursor: pointer; font-size: 11px;
  transition: background .1s ease;
}
.wq-git-chg:hover { background: color-mix(in srgb, #ffffff 5%, transparent); }
.wq-git-chg-path { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--wq-ink); }
.wq-git-chg-add { flex: none; color: #22c55e; font-family: var(--wq-mono); }
.wq-git-chg-del { flex: none; color: #ef4444; font-family: var(--wq-mono); }

/* ---------- composer input dock card ---------- */
.wq-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0 auto 6px;
  width: calc(
    100% -
    var(--dsh-composer-side-clearance) -
    var(--dsh-composer-side-clearance) -
    var(--dsh-composer-dock-inset) -
    var(--dsh-composer-dock-inset) -
    var(--dsh-composer-dock-inset) -
    var(--dsh-composer-dock-inset)
  );
  max-width: calc(
    var(--dsh-composer-card-max-width) -
    var(--dsh-composer-dock-inset) -
    var(--dsh-composer-dock-inset) -
    var(--dsh-composer-dock-inset) -
    var(--dsh-composer-dock-inset)
  );
  padding: 10px 14px;
  border: 1px solid var(--dsw-elevation-stroke-color, var(--wq-line));
  border-radius: var(--dsw-radius-lg, 10px);
  background: var(--wq-card);
  backdrop-filter: blur(20px) saturate(1.25);
  -webkit-backdrop-filter: blur(20px) saturate(1.25);
  box-shadow: var(--dsw-elevation-panel, var(--wq-sheen));
}
.wq-card-bar { display: flex; align-items: center; gap: 6px; min-width: 0; }
.wq-card-name { font-size: 12px; font-weight: 650; color: var(--wq-ink); white-space: nowrap; }
.wq-card-meta { font-family: var(--wq-mono); font-size: 10px; color: var(--wq-ink-dim); white-space: nowrap; }
/* 10px 下的汉字笔画糊成一团（等宽字体栈落到 CJK 字体更明显），
 * 所以这行用 12px + 字重 500 + 主墨水色，不走等宽。 */
.wq-card-brand { font-size: 12px; font-weight: 500; color: var(--wq-ink); white-space: nowrap; }
.wq-card-qq { font-size: 12px; font-weight: 600; color: #fff; white-space: nowrap; }
.wq-card-sp { flex: 1; }
.wq-card-body { display: flex; flex-direction: column; gap: 5px; }
.wq-card-stats { display: flex; align-items: center; gap: 12px; font-size: 10.5px; color: var(--wq-ink-dim); flex-wrap: wrap; }
.wq-card-foot { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

.wq-dock-note { color: var(--wq-accent); }
.wq-dock-btn[disabled] { opacity: 0.55; cursor: progress; }

/* Bottom status bar (shell.bottom). Full width, below all three columns. */
.wq-sb {
  display: flex;
  align-items: center;
  gap: 10px;
  height: 26px;
  padding: 0 14px;
  border-top: 1px solid var(--wq-line);
  background: var(--wq-card-solid);
  font-size: 10.5px;
  font-family: var(--wq-mono);
  color: var(--wq-ink-dim);
  box-sizing: border-box;
}
.wq-sb-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex: none;
  background: #22c55e;
  box-shadow: 0 0 6px rgba(34, 197, 94, 0.55);
}
.wq-sb-dot.off { background: #6b7280; box-shadow: none; }
.wq-sb-label {
  font-size: 10.5px;
  color: var(--wq-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 42vw;
}
.wq-sb-meta { font-size: 10px; color: var(--wq-ink-dim); white-space: nowrap; }
.wq-sb-tag {
  font-size: 9.5px;
  padding: 1px 6px;
  border-radius: 4px;
  white-space: nowrap;
  color: var(--wq-accent);
  background: var(--wq-accent-soft);
  border: 1px solid var(--wq-accent-line);
}
.wq-sb-sp { flex: 1; }
/* Git 面板：上下分割布局 */
.wq-split { flex: none; height: 4px; cursor: row-resize; background: transparent; transition: background .14s ease; position: relative; }
/* ::before 只负责把命中区上下各外扩 3px（4px 太窄不好点），不参与显示 */
.wq-split::before { content: ''; position: absolute; left: 0; right: 0; top: -3px; bottom: -3px; }
/* ::after 是静止时就可见的细线。之前整条透明，用户不知道这里能拖。
 * 用 ink-dim 而不是 --wq-line：后者是 rgba(255,255,255,.08)，几乎看不见。 */
.wq-split::after {
  content: ''; position: absolute; left: 0; right: 0; top: 50%;
  height: 1px; transform: translateY(-50%);
  background: color-mix(in srgb, var(--wq-ink-dim) 38%, transparent);
  transition: background .14s ease;
}
.wq-split:hover, .wq-split.dragging { background: var(--wq-accent); }
.wq-split:hover::after, .wq-split.dragging::after { background: var(--wq-accent); }
.wq-split.dragging { transition: none; }
.wq-git {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 60px;
  overflow: hidden;
  border-top: 1px solid var(--wq-line);
}
.wq-git-h {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--wq-line);
}
.wq-git-title { font-size: 12.5px; font-weight: 600; color: var(--wq-ink); }
.wq-git-branch { font-size: 11px; color: var(--wq-accent); font-family: var(--dsw-font-mono, monospace); }
.wq-git-changed { font-size: 11px; color: var(--wq-ink-dim); }
.wq-git-b {
  flex: 1;
  overflow-y: auto;
  padding: 4px 0;
}
.wq-git-empty { padding: 16px 12px; font-size: 11.5px; color: var(--wq-ink-dim); text-align: center; line-height: 1.6; }
.wq-commit {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 6px 12px;
  border-bottom: 1px solid var(--wq-line);
}
.wq-commit:hover { background: color-mix(in srgb, var(--wq-accent) 8%, var(--wq-card-solid)); }
.wq-commit-sha { font-size: 10.5px; font-family: var(--dsw-font-mono, monospace); color: var(--wq-accent); flex: none; margin-top: 1px; }
/* 提交行左侧展开箭头：很窄，只做"可点开"的视觉暗示 */
.wq-commit-expand { flex: none; width: 10px; font-size: 8px; color: var(--wq-ink-dim); margin-top: 2px; user-select: none; }
/* 展开后的改动文件列表：缩进 + 左侧竖线，跟提交行区分开 */
.wq-git-expand {
  padding: 2px 0 4px 22px;
  border-left: 1px solid color-mix(in srgb, var(--wq-accent) 25%, transparent);
  margin-left: 9px;
  background: color-mix(in srgb, #ffffff 2%, transparent);
}
.wq-git-expand-loading, .wq-git-expand-empty {
  font-size: 10.5px; color: var(--wq-ink-dim); padding: 4px 12px;
}
.wq-commit-body { flex: 1; min-width: 0; }
.wq-commit-msg { font-size: 12px; color: var(--wq-ink); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wq-commit-meta { font-size: 10.5px; color: var(--wq-ink-dim); margin-top: 1px; }
.wq-commit-roll {
  flex: none;
  font-size: 10.5px;
  padding: 3px 8px;
  border-radius: 5px;
  border: 1px solid var(--wq-line);
  background: var(--wq-card-solid);
  color: var(--wq-ink-dim);
  cursor: pointer;
  white-space: nowrap;
}
.wq-commit-roll:hover { border-color: #ef4444; color: #ef4444; }
.wq-git-init {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 20px 12px;
}
.wq-git-init p { font-size: 11.5px; color: var(--wq-ink-dim); text-align: center; line-height: 1.6; margin: 0; }
.wq-git-init button { font-size: 12px; padding: 6px 16px; }
/* 已加载技能面板 */
.wq-skill {
  flex: none;
  max-height: 120px;
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--wq-line);
}
.wq-skill-h {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--wq-line);
}
.wq-skill-title { font-size: 12.5px; font-weight: 600; color: var(--wq-ink); }
.wq-skill-count { font-size: 11px; color: var(--wq-ink-dim); }
.wq-skill-b { flex: 1; overflow-y: auto; }
.wq-skill-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 5px 12px;
}
.wq-skill-row:hover { background: color-mix(in srgb, var(--wq-accent) 8%, var(--wq-card-solid)); }
.wq-skill-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: #22c55e; margin-top: 5px; box-shadow: 0 0 4px rgba(34,197,94,0.5); }
.wq-skill-body { flex: 1; min-width: 0; }
.wq-skill-name { font-size: 11.5px; font-family: var(--dsw-font-mono, monospace); color: var(--wq-accent); }
.wq-skill-desc { font-size: 10.5px; color: var(--wq-ink-dim); margin-top: 1px; line-height: 1.4; }
`


    function Style() {
      return h('style', null, CSS)
    }

    /* ---------------------------------------------------------------- *
     * Rail glyph
     * ---------------------------------------------------------------- */

    function Glyph(props) {
      const size = props.size
      const gradientId = React.useMemo(() => `wq-g${Math.random().toString(36).slice(2, 9)}`, [])
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          'aria-hidden': true,
          style: { display: 'block' },
        },
        h(
          'defs',
          null,
          h(
            'linearGradient',
            { id: gradientId, x1: '2', y1: '2', x2: '22', y2: '22', gradientUnits: 'userSpaceOnUse' },
            h('stop', { offset: '0', stopColor: 'var(--wq-accent)' }),
            h('stop', { offset: '1', stopColor: '#a855f7' }),
          ),
        ),
        h('path', {
          d: 'M12 2.6 21.4 12 12 21.4 2.6 12Z',
          stroke: `url(#${gradientId})`,
          strokeWidth: '1.7',
          strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M12 7.4 16.6 12 12 16.6 7.4 12Z',
          fill: `url(#${gradientId})`,
          opacity: props.active ? '1' : '0.45',
        }),
      )
    }

    /* ---------------------------------------------------------------- *
     * Git panel：提交历史 + 回滚按钮
     * 挂在 WorkbenchPage 的下半区，与文件树上下分割。
     * ---------------------------------------------------------------- */

    function GitPanel(props) {
      const bench = props.bench
      const onOpenDiff = props.onOpenDiff
      const [status, setStatus] = useState(null)
      const [log, setLog] = useState(null)
      const [rolling, setRolling] = useState(false)
      const [confirming, setConfirming] = useState(null)
      const [initing, setIniting] = useState(false)
      /* 撤销回滚状态：undoing = 正在执行 git reset --hard HEAD@{1}；
       * confirmUndo = 二次确认态（与 onRollback 同一模式：首次点击显示确认，再次点击执行） */
      const [undoing, setUndoing] = useState(false)
      const [confirmUndo, setConfirmUndo] = useState(false)
      /* 展开的提交 hash：null = 全部折叠。点击提交行展开/收起该提交的改动文件列表。
       * commitFiles：hash → { files: [{path, added, deleted}], loading: bool } */
      const [expandedHash, setExpandedHash] = useState(null)
      const [commitFiles, setCommitFiles] = useState({})

      const reload = () => {
        if (!bench) return
        getGitStatus(bench.dir).then(setStatus).catch(() => {})
        getGitLog(bench.dir).then(setLog).catch(() => {})
      }

      useEffect(() => {
        setStatus(null)
        setLog(null)
        setExpandedHash(null)
        setCommitFiles({})
        reload()
      }, [bench && bench.dir])

      if (!bench) return null

      const repo = status && status.repo
      const branch = repo ? status.branch : ''
      const changed = repo ? status.changed : 0
      const commits = (log && log.commits) || []

      const onExpandCommit = (c) => {
        if (expandedHash === c.hash) {
          /* 同一个提交再点 → 收起 */
          setExpandedHash(null)
          return
        }
        setExpandedHash(c.hash)
        /* 未缓存时拉取该提交的改动文件（sha~1 → sha） */
        if (!commitFiles[c.hash]) {
          setCommitFiles((prev) => ({ ...prev, [c.hash]: { loading: true } }))
          getGitDiff(bench.dir, c.hash)
            .then((d) => setCommitFiles((prev) => ({ ...prev, [c.hash]: { files: d && d.files ? d.files : [], loading: false } })))
            .catch(() => setCommitFiles((prev) => ({ ...prev, [c.hash]: { files: [], loading: false } })))
        }
      }

      /* 不是 git 仓库 → 显示初始化按钮 */
      if (status && !repo) {
        return h('div', { className: 'wq-git' },
          h('div', { className: 'wq-git-h' },
            h('span', { className: 'wq-git-title' }, 'Git'),
          ),
          h('div', { className: 'wq-git-b' },
            h('div', { className: 'wq-git-init' },
              h('p', null, '该目录不是 Git 仓库。初始化后，每次对话结束自动提交存档点。'),
              h('button', {
                type: 'button',
                className: 'wq-btn primary',
                disabled: initing,
                onClick: () => {
                  setIniting(true)
                  initGit(bench.dir)
                    .then(() => { reload() })
                    .catch((err) => { console.warn('git init failed', err) })
                    .finally(() => setIniting(false))
                },
              }, initing ? '初始化中…' : '初始化 Git'),
            ),
          ),
        )
      }

      /* 正在加载 */
      if (!status) {
        return h('div', { className: 'wq-git' },
          h('div', { className: 'wq-git-h' },
            h('span', { className: 'wq-git-title' }, 'Git'),
          ),
          h('div', { className: 'wq-git-b' },
            h('div', { className: 'wq-git-empty' }, '加载中…'),
          ),
        )
      }

      const onRollback = (sha) => {
        if (confirming === sha) {
          /* 二次确认通过，执行回滚 */
          setRolling(sha)
          rollbackGit(bench.dir, sha)
            .then(() => { reload() })
            .catch((err) => { console.warn('rollback failed', err) })
            .finally(() => { setRolling(null); setConfirming(null) })
        } else {
          setConfirming(sha)
        }
      }

      return h('div', { className: 'wq-git' },
        h('div', { className: 'wq-git-h' },
          h('span', { className: 'wq-git-title' }, 'Git'),
          h('span', { className: 'wq-git-branch' }, branch),
          changed > 0 ? h('span', { className: 'wq-git-changed' }, `${changed} 个改动`) : null,
          h('span', { style: { flex: 1 } }),
          /* 撤销回滚按钮：二次确认（与提交回滚同一模式）。
           * 用 git reset --hard HEAD@{1} 回到上一次 HEAD 移动前。 */
          h('button', {
            type: 'button',
            className: 'wq-btn ghost',
            style: { fontSize: '11px', padding: '3px 10px', color: confirmUndo ? '#f87171' : undefined },
            disabled: undoing,
            onClick: () => {
              if (confirmUndo) {
                /* 二次确认通过，执行撤销 */
                setUndoing(true)
                setConfirmUndo(false)
                undoRollbackGit(bench.dir)
                  .then((data) => {
                    reload()
                    if (data && data.head) {
                      /* 简单提示：用 title 属性在 DOM 上显示，不引入 toast 系统 */
                      console.log(t('undoSuccess').replace('{sha}', data.head.short || ''))
                    }
                  })
                  .catch((err) => { console.warn('undo rollback failed', err) })
                  .finally(() => setUndoing(false))
              } else {
                setConfirmUndo(true)
                /* 3 秒后自动取消确认状态，避免用户点了确认又离开 */
                setTimeout(() => setConfirmUndo(false), 3000)
              }
            },
          }, undoing ? t('undoing') : confirmUndo ? t('undoConfirm') : t('undoRollback')),
          h('button', {
            type: 'button',
            className: 'wq-btn ghost',
            style: { fontSize: '11px', padding: '3px 10px' },
            onClick: reload,
          }, '刷新'),
        ),
        h('div', { className: 'wq-git-b' },
          commits.length === 0
            ? h('div', { className: 'wq-git-empty' }, '还没有提交记录')
            : commits.map((c, idx) => {
                const isExpanded = expandedHash === c.hash
                const cf = commitFiles[c.hash]
                const cfFiles = cf && cf.files ? cf.files : []
                const cfLoading = cf && cf.loading
                return h('div', { key: c.hash },
                  h('div', {
                    className: 'wq-commit',
                    style: { cursor: 'pointer' },
                    onClick: () => onExpandCommit(c),
                  },
                    h('span', { className: 'wq-commit-expand' }, isExpanded ? '▼' : '▶'),
                    h('span', { className: 'wq-commit-sha' }, c.short),
                    h('div', { className: 'wq-commit-body' },
                      h('div', { className: 'wq-commit-msg', title: c.subject }, c.subject),
                      h('div', { className: 'wq-commit-meta' }, c.date),
                    ),
                    h('button', {
                      type: 'button',
                      className: 'wq-commit-roll',
                      disabled: rolling === c.hash || idx === 0,
                      onClick: (e) => { e.stopPropagation(); onRollback(c.hash) },
                    }, idx === 0 ? '当前' : confirming === c.hash ? '确认回滚？' : rolling === c.hash ? '回滚中…' : '回滚'),
                  ),
                  /* 展开的改动文件列表 */
                  isExpanded
                    ? h('div', { className: 'wq-git-expand' },
                        cfLoading
                          ? h('div', { className: 'wq-git-expand-loading' }, '加载中…')
                          : cfFiles.length === 0
                            ? h('div', { className: 'wq-git-expand-empty' }, '此提交没有文件改动')
                            : cfFiles.map((f) =>
                                h('div', {
                                  key: f.path,
                                  className: 'wq-git-chg',
                                  /* 主页面（WorkbenchPage）没有预览区，不传 onOpenDiff → 只展示不可点 */
                                  style: onOpenDiff ? undefined : { cursor: 'default' },
                                  onClick: onOpenDiff ? () => onOpenDiff(f.path, c.hash) : undefined,
                                },
                                  h('span', { className: 'wq-git-chg-path', title: f.path }, f.path),
                                  f.added > 0 ? h('span', { className: 'wq-git-chg-add' }, `+${f.added}`) : null,
                                  f.deleted > 0 ? h('span', { className: 'wq-git-chg-del' }, `-${f.deleted}`) : null,
                                ),
                              ),
                      )
                    : null,
                )
              }),
        ),
      )
    }

    /* ---------------------------------------------------------------- *
     * DiffPreview：Git 改动预览，GBK 正确解码（host 用 spawnSync + sniffEncoding）
     * ---------------------------------------------------------------- */
    function DiffPreview(props) {
      const dir = props.dir || ''
      const file = props.file || ''
      const sha = props.sha || ''
      const [view, setView] = useState({ loading: false, error: '', data: null })

      useEffect(() => {
        if (!dir || !file) {
          setView({ loading: false, error: '', data: null })
          return
        }
        let cancelled = false
        setView({ loading: true, error: '', data: null })
        getGitFileDiff(dir, file, sha || undefined)
          .then((data) => { if (!cancelled) setView({ loading: false, error: '', data }) })
          .catch((error) => {
            if (!cancelled) setView({ loading: false, error: error && error.message ? error.message : String(error), data: null })
          })
        return () => { cancelled = true }
      }, [dir, file, sha])

      if (!file) return h('div', { className: 'wq-pv' }, h('div', { className: 'wq-pv-msg' }, t('diffEmpty')))
      if (view.loading) return h('div', { className: 'wq-pv' }, h('div', { className: 'wq-pv-msg' }, t('diffLoading')))
      if (view.error) {
        return h('div', { className: 'wq-pv' }, h('div', { className: 'wq-pv-msg err' }, t('diffFailed').replace('{reason}', view.error)))
      }
      const data = view.data
      if (!data) return null
      const lines = data.lines || []

      return h('div', { className: 'wq-pv' },
        h('div', { className: 'wq-diff-bar' },
          h('span', { className: 'wq-diff-rel', title: file }, file),
          h('span', { className: 'wq-diff-tag' }, data.encoding || 'utf-8'),
          h('span', { style: { flex: 1 } }),
          data.truncated ? h('span', { className: 'wq-diff-tag', style: { color: '#f87171' } }, t('diffTruncated').replace('{n}', String(lines.length))) : null,
        ),
        h('pre', { className: 'wq-diff-code' },
          lines.map((line, i) => {
            const cls = `wq-diff-line ${line.type}`
            if (line.type === 'hunk' || line.type === 'meta') {
              return h('div', { className: cls, key: i }, h('span', { className: 'wq-diff-t' }, line.text))
            }
            const sign = line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '
            return h('div', { className: cls, key: i },
              h('span', { className: 'wq-diff-sign' }, sign),
              line.type === 'del' ? h('span', { className: 'wq-diff-n' }, String(line.oldN || '')) : h('span', { className: 'wq-diff-n' }),
              line.type !== 'del' ? h('span', { className: 'wq-diff-n' }, String(line.newN || '')) : h('span', { className: 'wq-diff-n' }),
              h('span', { className: 'wq-diff-t' }, line.text),
            )
          }),
        ),
      )
    }

    /* ---------------------------------------------------------------- *
     * Skill panel：显示本插件已注册的 skill 列表
     * ---------------------------------------------------------------- */

    function SkillPanel() {
      const [skills, setSkills] = useState(null)

      useEffect(() => {
        getSkills()
          .then((data) => setSkills((data && data.skills) || []))
          .catch(() => setSkills([]))
      }, [])

      const list = skills || []

      return h('div', { className: 'wq-skill' },
        h('div', { className: 'wq-skill-h' },
          h('span', { className: 'wq-skill-title' }, '已加载技能'),
          h('span', { className: 'wq-skill-count' }, String(list.length)),
        ),
        h('div', { className: 'wq-skill-b' },
          list.length === 0
            ? h('div', { className: 'wq-git-empty' }, skills === null ? '加载中…' : '暂无技能')
            : list.map((s) =>
                h('div', { key: s.name, className: 'wq-skill-row', title: s.whenToUse || '' },
                  h('span', { className: 'wq-skill-dot' }),
                  h('div', { className: 'wq-skill-body' },
                    h('div', { className: 'wq-skill-name' }, s.name),
                    h('div', { className: 'wq-skill-desc' }, s.description || ''),
                  ),
                ),
              ),
        ),
      )
    }


    /* ---------------------------------------------------------------- *
     * 文件预览（方案 A：纯 <pre> + 行号，零依赖）
     *
     * host 的 /file-content 用 lib/encoding.js 按原始编码解码，所以 GBK 策略
     * 文件在这里显示的是正确中文，而不是 DSH 内置查看器里的乱码。
     * 语法高亮（方案 A+）等这一步验证通过后再按需加，这里不预留抽象。
     * ---------------------------------------------------------------- */

    /* 预览行数上限，状态栏始终显示出来让用户有预期。
     * 与 index.js 的 MAX_PREVIEW_LINES 是同一个值——host 读不到 client 常量，
     * 改 host 那边时记得同步这里。 */
    const PREVIEW_LINE_LIMIT = 50000

    /* 把命中片段包成高亮 span，其余原样返回。needle 已归一为小写。 */
    /* 把命中片段包成高亮 span，其余原样返回。needle 已归一为小写。 */
    function highlightParts(text, needle) {
      const source = String(text)
      if (!needle) return source
      const lower = source.toLowerCase()
      const parts = []
      let at = 0
      for (;;) {
        const found = lower.indexOf(needle, at)
        if (found === -1) {
          if (at < source.length) parts.push(source.slice(at))
          break
        }
        if (found > at) parts.push(source.slice(at, found))
        parts.push(h('span', { className: 'wq-pv-hl', key: `m${found}` }, source.slice(found, found + needle.length)))
        at = found + needle.length
      }
      return parts
    }

    /* ---------------------------------------------------------------- *
     * 语法高亮 + 搜索合并渲染
     *
     * Shiki token 格式：{ text, style?: { color?: string } }
     * useCodeHighlighter(lang) 返回 (code) => HighlightSpan[][] | undefined
     *   每行一个数组，每个元素 { text, style?: { color } }
     *
     * 合并策略：
     * 1. 有 token 且有搜索关键词 → 把每个 token 的 text 按 needle 切分，
     *    匹配段包 wq-pv-hl，非匹配段保留 token color。
     * 2. 有 token 无搜索 → 直接按 token 的 color 渲染。
     * 3. 无 token 有搜索 → 走旧 highlightParts。
     * 4. 无 token 无搜索 → 纯文本。
     * ---------------------------------------------------------------- */

    /* 从扩展名推断 Shiki 语言 id（复用官方 primitives；不可用时自建精简表） */
    const LANG_BY_EXT = {
      '.py': 'python', '.pyw': 'python', '.pyi': 'python',
      '.md': 'markdown', '.markdown': 'markdown',
      '.json': 'json', '.jsonc': 'json',
      '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript',
      '.ts': 'typescript', '.tsx': 'typescript', '.mts': 'typescript',
      '.yml': 'yaml', '.yaml': 'yaml',
      '.xml': 'xml', '.html': 'html', '.htm': 'html',
      '.css': 'css', '.scss': 'scss',
      '.sh': 'shellscript', '.bash': 'shellscript',
      '.sql': 'sql', '.lua': 'lua', '.bat': 'bat',
      '.csv': 'csv', '.txt': 'text', '.log': 'log',
      '.ini': 'ini', '.toml': 'toml', '.diff': 'diff',
      '.ps1': 'powershell',
    }
    function langForRel(rel) {
      if (!rel) return undefined
      const dot = rel.lastIndexOf('.')
      if (dot < 0) return undefined
      const ext = rel.slice(dot).toLowerCase()
      if (languageForPath) {
        const id = languageForPath(rel)
        if (id) return id
      }
      return LANG_BY_EXT[ext]
    }

    /* 把一个 token 的文本按 needle 切分，匹配段加 wq-pv-hl。
     * 返回 React 节点数组。 */
    function splitTokenByNeedle(tokenText, needle, color, keyPrefix) {
      if (!needle) {
        return [h('span', { key: keyPrefix, style: color ? { color } : undefined }, tokenText)]
      }
      const source = String(tokenText)
      const lower = source.toLowerCase()
      const parts = []
      let at = 0
      let idx = 0
      for (;;) {
        const found = lower.indexOf(needle, at)
        if (found === -1) {
          if (at < source.length) parts.push(h('span', { key: `${keyPrefix}t${idx++}`, style: color ? { color } : undefined }, source.slice(at)))
          break
        }
        if (found > at) parts.push(h('span', { key: `${keyPrefix}t${idx++}`, style: color ? { color } : undefined }, source.slice(at, found)))
        parts.push(h('span', { className: 'wq-pv-hl', key: `${keyPrefix}h${idx++}` }, source.slice(found, found + needle.length)))
        at = found + needle.length
      }
      return parts
    }

    /* 渲染一行的内容：合并 token 高亮 + 搜索高亮。
     * tokens: 该行的 HighlightSpan[] | undefined
     * needle: 搜索关键词（小写）或空串
     * lineKey: React key 前缀 */
    function renderLineContent(tokens, needle, lineKey) {
      if (!tokens || tokens.length === 0) {
        return needle ? highlightParts('', needle) : ''
      }
      const nodes = []
      for (let i = 0; i < tokens.length; i++) {
        const span = tokens[i]
        const text = span.text != null ? String(span.text) : ''
        const color = span.style && span.style.color ? span.style.color : null
        nodes.push(...splitTokenByNeedle(text, needle, color, `${lineKey}s${i}`))
      }
      return nodes
    }

    function FilePreview(props) {
      const dir = props.dir || ''
      const rel = props.rel || ''
      const [view, setView] = useState({ loading: false, error: '', data: null })
      const [query, setQuery] = useState('')
      const [cursor, setCursor] = useState(0)
      const codeRef = useRef(null)
      /* 手动刷新计数器：每次 +1 触发重新拉取 */
      const [tick, setTick] = useState(0)

      /* 复用拉取逻辑：首次加载 + 定时轮询 + 手动刷新三条路径共用 */
      const fetchContent = (silent) => {
        if (!dir || !rel) return
        if (!silent) setView((prev) => ({ ...prev, loading: true, error: '' }))
        getFileContent(dir, rel)
          .then((data) => setView({ loading: false, error: '', data }))
          .catch((error) => {
            setView({ loading: false, error: error && error.message ? error.message : String(error), data: null })
          })
      }

      /* 首次加载：dir/rel 变化 → 全量重置 */
      useEffect(() => {
        if (!dir || !rel) {
          setView({ loading: false, error: '', data: null })
          return
        }
        setView({ loading: true, error: '', data: null })
        let cancelled = false
        getFileContent(dir, rel)
          .then((data) => { if (!cancelled) setView({ loading: false, error: '', data }) })
          .catch((error) => {
            if (!cancelled) setView({ loading: false, error: error && error.message ? error.message : String(error), data: null })
          })
        return () => { cancelled = true }
      }, [dir, rel])

      /* 定时轮询：活跃时每 3 秒静默刷新 */
      useEffect(() => {
        if (!dir || !rel) return
        const timer = setInterval(() => fetchContent(true), 3000)
        return () => clearInterval(timer)
      }, [dir, rel])

      /* 手动刷新 → tick 变化触发 */
      useEffect(() => {
        if (tick === 0) return /* 跳过首次挂载 */
        fetchContent(false)
      }, [tick])

      /* 换文件时清空搜索，避免上一个文件的关键词留在框里造成"无匹配"假象 */
      useEffect(() => {
        setQuery('')
        setCursor(0)
      }, [dir, rel])

      const data = view.data
      const lines = (data && data.lines) || []
      /* 大小写不敏感：预览里的搜索是"找一下在哪"，不是精确匹配 */
      const needle = query.trim().toLowerCase()

      /* 语法高亮：用官方 Shiki (useCodeHighlighter) 对全量文本做 tokenize。
       * primitives 不可用时 langId 为 undefined → highlighter 返回 null → 纯文本降级。
       * 全量 tokenize：Shiki 内部有缓存 + lazyCompile，50000 行级别在首帧可能有延迟，
       * 但 tokenize 只算一次（useMemo 依赖 codeText + langId），后续重渲染直接复用。 */
      const langId = langForRel(data && data.rel ? data.rel : rel)
      const highlighter = _useCodeHighlighter(langId)
      const codeText = React.useMemo(() => {
        if (!lines.length) return ''
        return lines.map((l) => l.text).join('\n')
      }, [lines])
      const tokenLines = React.useMemo(() => {
        if (!highlighter || !codeText) return null
        try {
          const result = highlighter(codeText)
          return result || null
        } catch {
          return null /* tokenize 失败 → 纯文本降级，不阻塞预览 */
        }
      }, [highlighter, codeText])

      const hits = React.useMemo(() => {
        if (!needle) return []
        const list = []
        for (const line of lines) {
          if (String(line.text).toLowerCase().includes(needle)) list.push(line.n)
        }
        return list
      }, [lines, needle])
      const hitSet = React.useMemo(() => new Set(hits), [hits])
      const activeIndex = hits.length > 0 ? Math.min(cursor, hits.length - 1) : 0
      const activeN = hits.length > 0 ? hits[activeIndex] : 0

      /* 渲染结果缓存：拖动分隔条时父组件 state 变化导致 FilePreview 重渲染，
       * 但 lines/tokenLines/needle/hitSet/activeN 都没变 → useMemo 直接复用，
       * 避免每次拖动都遍历全部行重建 vdom（50000 行 × 多 span = 几十万节点）。
       * 必须放在早期返回之前：React Hooks 调用顺序在每次渲染中必须一致。 */
      const renderedLines = React.useMemo(() => {
        if (!lines.length) return null
        return lines.map((line) => {
          const isHit = hitSet.has(line.n)
          const tokens = tokenLines && line.n >= 1 ? tokenLines[line.n - 1] : null
          const content = tokens
            ? renderLineContent(tokens, needle, `l${line.n}`)
            : (isHit ? highlightParts(line.text, needle) : line.text)
          return h('div', {
            className: `wq-pv-line${isHit ? ' hit' : ''}${line.n === activeN ? ' active' : ''}`,
            key: line.n,
            'data-n': line.n,
          },
            h('span', { className: 'wq-pv-n' }, String(line.n)),
            h('span', { className: 'wq-pv-t' }, content),
          )
        })
      }, [lines, tokenLines, needle, hitSet, activeN])

      /* 当前命中行滚到视口中间 */
      useEffect(() => {
        if (!activeN || !codeRef.current) return
        const el = codeRef.current.querySelector(`[data-n="${activeN}"]`)
        if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'center' })
      }, [activeN])

      const step = (delta) => {
        setCursor((prev) => {
          if (hits.length === 0) return 0
          const base = Math.min(prev, hits.length - 1)
          return (base + delta + hits.length) % hits.length
        })
      }

      const onKeyDown = (event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          step(event.shiftKey ? -1 : 1)
        } else if (event.key === 'Escape') {
          setQuery('')
          setCursor(0)
        }
      }

      if (!rel) return h('div', { className: 'wq-pv' }, h('div', { className: 'wq-pv-msg' }, t('previewHint')))
      if (view.loading) return h('div', { className: 'wq-pv' }, h('div', { className: 'wq-pv-msg' }, t('previewLoading')))
      if (view.error) {
        return h('div', { className: 'wq-pv' }, h('div', { className: 'wq-pv-msg err' }, t('previewFailed').replace('{reason}', view.error)))
      }
      if (!data) return null

      return h('div', { className: 'wq-pv' },
        h('div', { className: 'wq-pv-bar' },
          h('span', { className: 'wq-pv-rel', title: data.rel || rel }, data.rel || rel),
          h('span', { className: 'wq-pv-tag' }, data.encoding + (data.bom ? ' BOM' : '')),
          h('span', { className: 'wq-pv-tag' }, data.lineEndings),
          h('button', {
            type: 'button',
            className: 'wq-pv-nav',
            onClick: () => setTick((n) => n + 1),
            title: t('previewRefresh'),
            style: { width: 'auto', padding: '0 6px' },
          }, '↻'),
          h('button', {
            type: 'button',
            className: 'wq-pv-nav',
            onClick: () => { post(`${API}/open-folder`, { dir }).catch(() => {}) },
            title: t('previewOpenFolder'),
            style: { width: 'auto', padding: '0 8px' },
          }, '📂'),
          h('span', { className: 'wq-pv-sp' }),
          h('span', null, data.truncated
            ? t('previewTruncated').replace('{n}', String(lines.length))
            : `${data.totalLines} 行`),
          h('span', { className: 'wq-pv-limit' }, `/ 上限 ${PREVIEW_LINE_LIMIT} 行`),
        ),
        h('div', { className: 'wq-pv-find' },
          h('input', {
            className: 'wq-pv-input',
            type: 'text',
            value: query,
            placeholder: t('previewSearch'),
            onChange: (event) => { setQuery(event.target.value); setCursor(0) },
            onKeyDown,
          }),
          h('span', { className: `wq-pv-count${needle && hits.length === 0 ? ' none' : ''}` },
            needle === '' ? '' : hits.length === 0 ? t('previewNoMatch') : `${activeIndex + 1} / ${hits.length}`),
          h('button', {
            type: 'button', className: 'wq-pv-nav', onClick: () => step(-1),
            disabled: hits.length === 0, title: t('previewPrev'),
          }, '↑'),
          h('button', {
            type: 'button', className: 'wq-pv-nav', onClick: () => step(1),
            disabled: hits.length === 0, title: t('previewNext'),
          }, '↓'),
        ),
        h('pre', { className: 'wq-pv-code', ref: codeRef }, renderedLines),
      )
    }


    /**
     * 文件树折叠箭头。
     * 之前用 ▸ / ▾ 文字字符 + font-size:8px，缩得太小几乎看不见，
     * 改成 SVG 折线箭头（currentColor 跟随主题），展开时旋转 90°。
     */
    function Chevron(props) {
      const open = Boolean(props && props.open)
      return h(
        'svg',
        {
          className: `wq-chev${open ? ' open' : ''}`,
          width: 14,
          height: 14,
          viewBox: '0 0 24 24',
          fill: 'none',
          'aria-hidden': true,
        },
        h('path', {
          d: 'M9 5l7 7-7 7',
          stroke: 'currentColor',
          strokeWidth: '2.4',
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        }),
      )
    }

    /* ---------------------------------------------------------------- *
     * Workbench flyout (rendered inside the rail icon component, because
     * the sidebar owns the button and only hands us { size, active })
     * ---------------------------------------------------------------- */

    function WorkbenchIcon(props) {
      const active = Boolean(props && props.active)
      const size = (props && props.size) || 20
      const theme = useTheme()
      const [open, setOpen] = useState(false)
      const [state, setState] = useState(null)
      const [pos, setPos] = useState({ top: 0, left: 0 })
      const anchorRef = useRef(null)
      const openTimer = useRef(null)
      const closeTimer = useRef(null)

      useEffect(
        () => () => {
          if (openTimer.current) clearTimeout(openTimer.current)
          if (closeTimer.current) clearTimeout(closeTimer.current)
        },
        [],
      )

      const reflow = () => {
        const node = anchorRef.current
        if (!node) return
        const rect = node.getBoundingClientRect()
        setPos({ top: Math.min(rect.top, window.innerHeight - 340), left: rect.right + 10 })
      }

      const scheduleOpen = () => {
        if (closeTimer.current) {
          clearTimeout(closeTimer.current)
          closeTimer.current = null
        }
        if (openTimer.current || open) return
        openTimer.current = setTimeout(() => {
          openTimer.current = null
          reflow()
          setOpen(true)
          getState()
            .then(setState)
            .catch(() => setState(null))
        }, 260)
      }

      const scheduleClose = () => {
        if (openTimer.current) {
          clearTimeout(openTimer.current)
          openTimer.current = null
        }
        if (closeTimer.current) return
        closeTimer.current = setTimeout(() => {
          closeTimer.current = null
          setOpen(false)
        }, 200)
      }

      useEffect(() => {
        if (!open) return undefined
        const onDown = (event) => {
          const node = anchorRef.current
          const panel = document.getElementById('wq-flyout')
          if (panel && panel.contains(event.target)) return
          if (node && node.contains(event.target)) return
          setOpen(false)
        }
        const onKey = (event) => {
          if (event.key === 'Escape') setOpen(false)
        }
        document.addEventListener('mousedown', onDown, true)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', onDown, true)
          document.removeEventListener('keydown', onKey)
        }
      }, [open])

      const list = (state && state.workbenches) || []
      const current = state ? state.current : null

      return h(
        'span',
        {
          ref: anchorRef,
          className: `wq-root wq-rail${active ? ' on' : ''}`,
          onPointerEnter: scheduleOpen,
          onPointerLeave: scheduleClose,
        },
        h(Style),
        h('span', { className: 'wq-rail-glow' }),
        h(Glyph, { size, active }),
        open
          ? h(
              'div',
              {
                id: 'wq-flyout',
                className: 'wq-root wq-flyout',
                'data-wq-theme': theme,
                style: { top: `${pos.top}px`, left: `${pos.left}px` },
                onPointerEnter: () => {
                  if (closeTimer.current) {
                    clearTimeout(closeTimer.current)
                    closeTimer.current = null
                  }
                },
                onPointerLeave: scheduleClose,
              },
              h('div', { className: 'wq-flyout-t' }, list.length > 0 ? t('flyoutTitle') : t('flyoutEmpty')),
              list.length === 0
                ? h('div', { className: 'wq-flyout-empty' }, t('emptyBody'))
                : list.map((bench) =>
                    h(
                      'button',
                      {
                        key: bench.dir,
                        type: 'button',
                        className: `wq-fi${bench.dir === current ? ' current' : ''}`,
                        onClick: () => {
                          chooseCurrent(bench.dir)
                            .then(setState)
                            .catch(() => {})
                          onPickPanel()
                          setOpen(false)
                        },
                      },
                      h('span', { className: `wq-dot${bench.dir === current ? '' : ' muted'}` }),
                      h(
                        'span',
                        { className: 'wq-fi-main' },
                        h('span', { className: 'wq-fi-name' }, bench.name || basename(bench.dir)),
                        h('span', { className: 'wq-fi-path', title: bench.dir }, bench.dir),
                      ),
                    ),
                  ),
              h(
                'button',
                {
                  type: 'button',
                  className: 'wq-fi wq-fi-add',
                  onClick: () => {
                    onPickPanel()
                    requestAdd()
                    setOpen(false)
                  },
                },
                `+ ${t('add')}`,
              ),
            )
          : null,
      )
    }

    /* ---------------------------------------------------------------- *
     * Directory chooser
     * ---------------------------------------------------------------- */

    function DirectoryDialog(props) {
      const theme = useTheme()
      const [text, setText] = useState('')
      const [listing, setListing] = useState(null)
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState(null)

      const browse = (target) => {
        setBusy(true)
        setError(null)
        getBrowse(target)
          .then((data) => {
            setListing(data)
            setText(data.path)
          })
          .catch((reason) => setError(reason.message))
          .finally(() => setBusy(false))
      }

      useEffect(() => {
        browse('')
      }, [])

      useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') props.onClose()
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [props.onClose])

      const confirm = () => {
        const dir = text.trim()
        if (dir === '') return
        setBusy(true)
        setError(null)
        addWorkbench(dir)
          .then((data) => {
            props.onAdded(data)
            props.onClose()
          })
          .catch((reason) => setError(reason.message))
          .finally(() => setBusy(false))
      }

      return h(
        'div',
        {
          className: 'wq-root wq-scrim',
          'data-wq-theme': theme,
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) props.onClose()
          },
        },
        h(Style),
        h(
          'div',
          { className: 'wq-dialog', role: 'dialog', 'aria-label': t('addTitle') },
          h('div', { className: 'wq-dialog-h' }, t('addTitle')),
          h(
            'div',
            { className: 'wq-dialog-b' },
            h('input', {
              className: 'wq-input',
              value: text,
              spellCheck: false,
              placeholder: t('pathPlaceholder'),
              onChange: (event) => setText(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter') confirm()
              },
            }),
            /* 提示文字：引导用户输入正确路径 */
            h('div', {
              style: {
                fontSize: '11.5px',
                color: 'var(--wq-ink-dim)',
                lineHeight: 1.6,
                padding: '2px 2px 0',
              },
            }, 'QMT \u5b89\u88c5\u76ee\u5f55\u4e0b\u7684 python \u76ee\u5f55\uff0c\u5982 D:\\\u56fd\u91d1\u8bc1\u5238QMT\u4ea4\u6613\u7aef\\python'),
          ),
          h(
            'div',
            { className: 'wq-dialog-f' },
            error ? h('span', { className: 'err', style: { fontSize: 11.5 } }, error) : null,
            h('span', { className: 'wq-sp' }),
            h('button', { type: 'button', className: 'wq-btn ghost', onClick: props.onClose }, t('cancel')),
            h('button', { type: 'button', className: 'wq-btn primary', disabled: busy || text.trim() === '', onClick: confirm }, t('confirm')),
          ),
        ),
      )
    }

    /* ---------------------------------------------------------------- *
     * Main panel
     * ---------------------------------------------------------------- */

    function WorkbenchPage(props) {
      const theme = useTheme()
      const [data, setData] = useState(null)
      const [error, setError] = useState(null)
      const [loading, setLoading] = useState(true)
      const [status, setStatus] = useState('idle')
      const [dialog, setDialog] = useState(false)
      const [collapsed, setCollapsed] = useState({})
      const [entering, setEntering] = useState(false)
      const [search, setSearch] = useState('')
      const [treeWidth, setTreeWidth] = useState(340)
      const [resizing, setResizing] = useState(false)
      const [gitHeight, setGitHeight] = useState(220)
      const [vResizing, setVResizing] = useState(false)
      const mainRef = useRef(null)

      const apply = (next) => {
        setData(next)
        setError(null)
      }

      const reload = () => {
        setLoading(true)
        getState()
          .then(apply)
          .catch((reason) => setError(reason.message))
          .finally(() => setLoading(false))
      }

      useEffect(() => {
        reload()
      }, [])

      useEffect(() => {
        const off = onRequestAdd(() => setDialog(true))
        return () => {
          off()
        }
      }, [])

      const workbenches = (data && data.workbenches) || []
      const currentDir = data ? data.current : null
      const bench = workbenches.find((item) => item.dir === currentDir) || workbenches[0] || null

      const persist = (next, nextAllowNew) => {
        if (!bench) return
        const optimistic = workbenches.map((item) =>
          item.dir === bench.dir ? { ...item, allowed: next, allowNew: nextAllowNew } : item,
        )
        setData({ ...data, workbenches: optimistic })
        setStatus('saving')
        saveAllowlist(bench.dir, next, nextAllowNew)
          .then(() => setStatus('saved'))
          .catch((reason) => {
            setStatus('error')
            setError(reason.message)
          })
      }

      const toggleFile = (rel) => {
        if (!bench) return
        const allowed = Array.isArray(bench.allowed) ? bench.allowed : []
        const next = allowed.includes(rel) ? allowed.filter((item) => item !== rel) : allowed.concat(rel)
        persist(next, bench.allowNew === true)
      }

      const toggleAllowNew = () => {
        if (!bench) return
        persist(Array.isArray(bench.allowed) ? bench.allowed : [], !(bench.allowNew === true))
      }

      /* 文件树拖拽调宽：按住中间分隔条左右拖动。
       * DSH 官方无通用 split-pane 组件（已核实：dsh-client-ui-layout 只有 AppFrame 自身的两根纵向分隔条），
       * 故此处自写最小实现：pointerdown 记起点，window 上跟 pointermove/pointerup。 */
      const startResize = (event) => {
        if (event.button !== 0) return
        event.preventDefault()
        const startX = event.clientX
        const startWidth = treeWidth
        const container = mainRef.current
        const maxWidth = container ? Math.round(container.getBoundingClientRect().width * 0.5) : 520
        setResizing(true)
        /* 拖拽中禁用文本选中 */
        const previousUserSelect = document.body.style.userSelect
        document.body.style.userSelect = 'none'

        const onMove = (moveEvent) => {
          const next = startWidth + (moveEvent.clientX - startX)
          setTreeWidth(Math.min(Math.max(next, 200), maxWidth))
        }
        const onUp = () => {
          setResizing(false)
          document.body.style.userSelect = previousUserSelect
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onUp)
        }
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
      }

      /* 上下分割拖拽：调整 Git 面板高度。
       * 复用 pointer capture 模式（与左右拖拽一致）。 */
      const startVResize = (event) => {
        if (event.button !== 0) return
        event.preventDefault()
        const startY = event.clientY
        const startHeight = gitHeight
        const container = mainRef.current
        const maxH = container ? Math.round(container.getBoundingClientRect().height * 0.7) : 500
        setVResizing(true)
        const prevSelect = document.body.style.userSelect
        document.body.style.userSelect = 'none'

        const onMove = (moveEvent) => {
          /* 鼠标下移 → Git 区域变高（拖拽条在上方） */
          const next = startHeight - (moveEvent.clientY - startY)
          setGitHeight(Math.min(Math.max(next, 80), maxH))
        }
        const onUp = () => {
          setVResizing(false)
          document.body.style.userSelect = prevSelect
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onUp)
        }
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
      }

      const files = bench ? bench.files || [] : []
      const allowed = bench ? new Set(bench.allowed || []) : new Set()
      const writable = files.filter((file) => allowed.has(file.rel)).length

      const groups = []
      const searchLower = search.trim().toLowerCase()
      /* 搜索过滤：匹配文件名或相对路径 */
      const filteredFiles = searchLower
        ? files.filter((file) => file.rel.toLowerCase().includes(searchLower))
        : files

      /* 分组容器：同一目录只建一个 group */
      const ensureGroup = (dir) => {
        let group = groups.find((item) => item.dir === dir)
        if (!group) {
          group = { dir, files: [] }
          groups.push(group)
        }
        return group
      }

      filteredFiles.forEach((file) => {
        const cut = file.rel.lastIndexOf('/')
        const dir = cut < 0 ? '' : file.rel.slice(0, cut)
        ensureGroup(dir).files.push(file)
      })

      /* 后端下发的真实目录列表：保证"存在但内部没有匹配策略文件的文件夹"
       * 也照样显示（之前目录只从文件路径反推，这类文件夹整个消失）。
       * 只补充顶层目录：深层目录若含文件，其分组已由上面的反推生成；
       * 深层空目录补进来只会在扁平树上产生噪音。 */
      if (!searchLower) {
        const dirList = (bench && bench.dirs) || []
        dirList.forEach((dir) => {
          if (dir && dir.indexOf('/') < 0) ensureGroup(dir)
        })
      }

      /* 文件夹排前，根目录文件排后 */
      groups.sort((a, b) => {
        if (!a.dir && b.dir) return 1
        if (a.dir && !b.dir) return -1
        return a.dir < b.dir ? -1 : a.dir > b.dir ? 1 : 0
      })

      const rescan = () => {
        if (!bench) return
        setLoading(true)
        chooseCurrent(bench.dir)
          .then(apply)
          .catch((reason) => setError(reason.message))
          .finally(() => setLoading(false))
      }

      /**
       * The workbench panel is the front door, not the workbench itself: it hands
       * navigation to the native session, which is where the agent chat and the
       * file editing already live.
       */
      const enter = () => {
        if (!bench || entering) return
        setEntering(true)
        setError('')
        const current = clientCtx
        const nav = (current && current.get('uiWorkspace')) || uiWorkspace
        if (!nav || typeof nav.openWorkspace !== 'function') {
          setEntering(false)
          setError(t('noNav'))
          return
        }
        /* Client-side controller first: it needs no Host round trip. The Host
         * route stays as the fallback for builds that lack it. */
        const controller = current ? current.get('workspaces') : null
        const resolveWorkspace = () => {
          if (controller && typeof controller.create === 'function') {
            return controller.create({ path: bench.dir }).catch(() => openWorkbench(bench.dir))
          }
          return openWorkbench(bench.dir)
        }
        resolveWorkspace()
          .then((view) => {
            const id = view && (view.id || view.workspaceId)
            if (!id) throw new Error(t('noNav'))
            return nav.openWorkspace(id)
          })
          .then(() => {
            /* Open the toolbar-less file panel so the screen reads as an editor:
             * chat in the middle, the strategy files on the right. */
            try {
              if (clientCtx && clientCtx.layout) clientCtx.layout.openRightbar(true, false)
            } catch {
              /* the layout service is optional; the session still opens */
            }
            /* 打开「QMT 策略工作台」Tab：官方 ISidebarRight.openTab(kind)
             * （dsh-client-ui-sidebar-right/src/client/service.ts L250）。
             * Tab 是 per-session 布局，只在本次工作台会话的右侧栏出现。 */
            try {
              const sidebarRight = clientCtx && typeof clientCtx.get === 'function'
                ? clientCtx.get('sidebarRight')
                : null
              if (sidebarRight && typeof sidebarRight.openTab === 'function') {
                sidebarRight.openTab('qmt-workbench')
              }
            } catch {
              /* 打不开 Tab 不影响会话本身 */
            }
          })
          .catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)))
          .finally(() => setEntering(false))
      }

      const bar = h(
        'div',
        { className: 'wq-bar' },
        h('span', { className: 'wq-bar-mark' }, h(Glyph, { size: 18, active: true })),
        h(
          'div',
          { className: 'wq-bar-main' },
          h('span', { className: 'wq-bar-name' }, bench ? bench.name : t('title')),
          h('span', { className: 'wq-sh-badge' }, 'GBK'),
          bench && bench.exists === false ? h('span', { className: 'wq-badge' }, t('missingDir')) : null,
          h('span', { className: 'wq-bar-path', title: bench ? bench.dir : '' }, bench ? bench.dir : t('subtitle')),
        ),
        h(
          'div',
          { className: 'wq-bar-actions' },
          h(
            'button',
            { type: 'button', className: 'wq-btn primary', disabled: !bench || entering, onClick: enter },
            entering ? t('loading') : t('enter'),
          ),
          h('button', { type: 'button', className: 'wq-btn ghost', disabled: !bench, onClick: rescan }, t('rescan')),
          h('button', { type: 'button', className: 'wq-btn ghost', onClick: () => setDialog(true) }, t('add')),
        ),
      )

      let main
      if (loading && !data) {
        main = h('div', { className: 'wq-empty' }, h('div', { className: 'wq-empty-inner' }, h('p', null, t('loading'))))
      } else if (!bench) {
        main = h(
          'div',
          { className: 'wq-empty' },
          h(
            'div',
            { className: 'wq-empty-inner' },
            h('h3', null, t('emptyTitle')),
            h('p', null, t('emptyBody')),
            h('button', { type: 'button', className: 'wq-btn primary', onClick: () => setDialog(true) }, t('add')),
          ),
        )
      } else {
        const tree = h(
          'aside',
          {
            className: `wq-tree${treeWidth < 300 ? ' narrow' : ''}`,
            style: { width: treeWidth + 'px' },
          },
          h(
            'div',
            { className: 'wq-tree-h' },
            h('span', null, t('explorer')),
            h('span', { className: 'wq-count' }, `${writable}/${files.length}`),
          ),
          /* 搜索框 */
          h('div', { className: 'wq-search' },
            h('input', {
              type: 'text',
              value: search,
              placeholder: '搜索文件...',
              onChange: (e) => setSearch(e.target.value),
            }),
          ),
          h(
            'div',
            { className: 'wq-tree-b' },
            files.length === 0 && groups.length === 0
              ? h('div', { className: 'wq-allow-empty' }, t('noFiles'))
              : groups.map((group) => {
                  const key = group.dir || '.'
                  const shut = !!collapsed[key]
                  const empty = group.files.length === 0
                  return h(
                    'div',
                    { key },
                    h(
                      'button',
                      {
                        type: 'button',
                        className: `wq-group-h${empty ? ' empty' : ''}`,
                        onClick: () => (empty ? null : setCollapsed({ ...collapsed, [key]: !shut })),
                        title: group.dir || '.',
                      },
                      /* 空文件夹没有内容可展开，不画箭头 */
                      empty ? h('span', { className: 'wq-chev-spacer' }) : h(Chevron, { open: !shut }),
                      h('span', { className: 'wq-group-t', title: group.dir || '.' }, group.dir || '.'),
                      h('span', { className: 'wq-group-n' }, String(group.files.length)),
                    ),
                    shut
                      ? null
                      : group.files.map((file) => {
                          const on = allowed.has(file.rel)
                          return h(
                            'label',
                            {
                              key: file.rel,
                              className: `wq-row${on ? ' on' : ' off'}`,
                              title: `${file.rel} \u00b7 ${formatSize(file.size)} \u00b7 ${formatTime(file.mtime)}`,
                            },
                            h('input', { type: 'checkbox', checked: on, onChange: () => toggleFile(file.rel) }),
                            h(
                              'span',
                              { className: 'wq-file' },
                              h('span', { className: 'wq-file-name' }, basename(file.rel)),
                              h('span', { className: 'wq-file-size' }, formatSize(file.size)),
                              h('span', { className: 'wq-file-time' }, formatTime(file.mtime)),
                            ),
                            file.encrypted ? h('span', { className: 'wq-tag e' }, '加密') : null,
                            h('span', { className: `wq-tag ${on ? 'g' : 'r'}`, title: file.encrypted ? '加密策略文件，agent 不可读写' : undefined }, on ? t('writable') : t('locked')),
                          )
                        }),
                  )
                }),
          ),
        )

        const allowedList = (bench.allowed || []).filter((rel) => files.some((file) => file.rel === rel))
        /* 拖拽分隔条：文件树与右侧面板之间 */
        const resizeHandle = h('div', {
          className: `wq-tree-resize${resizing ? ' dragging' : ''}`,
          onPointerDown: startResize,
          onDoubleClick: () => setTreeWidth(340),
          title: '拖动调整宽度，双击复位',
        })
        const pane = h(
          'section',
          { className: 'wq-pane' },
          h('div', { className: 'wq-tabs' }, h('div', { className: 'wq-tab on' }, t('overview'))),
          h(
            'div',
            { className: 'wq-pane-b' },
            h(
              'div',
              { className: 'wq-sect' },
              h(
                'div',
                { className: 'wq-stats' },
                h('div', { className: 'wq-stat' }, h('span', { className: 'wq-stat-n acc' }, String(writable)), h('span', { className: 'wq-stat-l' }, t('statWritable'))),
                h('div', { className: 'wq-stat' }, h('span', { className: 'wq-stat-n' }, String(files.length - writable)), h('span', { className: 'wq-stat-l' }, t('statLocked'))),
                h('div', { className: 'wq-stat' }, h('span', { className: 'wq-stat-n' }, String(workbenches.length)), h('span', { className: 'wq-stat-l' }, t('flyoutTitle'))),
              ),
            ),
            h(
              'div',
              { className: 'wq-sect' },
              h(
                'div',
                { className: 'wq-sect-h' },
                h('span', null, t('allowSection')),
                h('span', { className: 'wq-count' }, String(allowedList.length)),
              ),
              h(
                'div',
                { className: 'wq-allow' },
                allowedList.length === 0
                  ? h('div', { className: 'wq-allow-empty' }, t('noAllowed'))
                  : allowedList.map((rel) =>
                      h(
                        'div',
                        { key: rel, className: 'wq-allow-row' },
                        h('span', { className: 'wq-ok' }, '\u25CF'),
                        h('span', { className: 'wq-rel', title: rel }, rel),
                      ),
                    ),
              ),
              h(
                'label',
                { className: 'wq-allow-row wq-toggle', title: t('allowNewHint') },
                h('input', {
                  type: 'checkbox',
                  checked: bench.allowNew === true,
                  onChange: toggleAllowNew,
                }),
                h('span', { className: 'wq-rel' }, t('allowNew')),
              ),
              allowedList.length === 0
                ? h('div', { className: 'wq-allow-empty' }, t('lockWarn'))
                : null,
            ),
            h(
              'div',
              { className: 'wq-sect' },
              h(
                'div',
                { className: 'wq-sect-h' },
                h('span', null, t('enterSection')),
              ),
              h('div', { className: 'wq-hint' }, t('enterHint')),
              h(
                'button',
                { type: 'button', className: 'wq-btn primary', style: { marginTop: 12 }, disabled: !bench || entering, onClick: enter },
                entering ? t('loading') : t('enter'),
              ),
            ),
            h('div', { className: 'wq-sect' }, h('div', { className: 'wq-hint' }, t('hint'))),
            workbenches.length > 1
              ? h(
                  'div',
                  { className: 'wq-sect' },
                  h('div', { className: 'wq-sect-h' }, h('span', null, t('switchTo'))),
                  h(
                    'div',
                    { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
                    workbenches
                      .filter((item) => item.dir !== bench.dir)
                      .map((item) =>
                        h(
                          'button',
                          {
                            key: item.dir,
                            type: 'button',
                            className: 'wq-btn ghost',
                            onClick: () => chooseCurrent(item.dir).then(apply).catch(() => {}),
                          },
                          basename(item.dir),
                        ),
                      ),
                  ),
                )
              : null,
            h(
              'div',
              { className: 'wq-sect', style: { marginBottom: 0 } },
              h(
                'button',
                { type: 'button', className: 'wq-btn ghost', onClick: () => removeWorkbench(bench.dir).then(apply).catch(() => {}) },
                t('remove'),
              ),
            ),
          ),
        )

        /* 上下分割：上半 = 左右两栏（文件树 | 概览），下半 = Git 面板。
         * 横向分隔条用 pointer capture（与左右拖拽同一模式） */
        const topHalf = h('div', { className: 'wq-main-top', style: { flex: '1', display: 'flex', minHeight: 0, overflow: 'hidden' } }, tree, resizeHandle, pane)
        const vSplit = h('div', {
          className: `wq-split${vResizing ? ' dragging' : ''}`,
          onPointerDown: startVResize,
          onDoubleClick: () => setGitHeight(220),
          title: '拖动调整高度，双击复位',
        })
        const gitHalf = h('div', { style: { height: gitHeight + 'px', flex: 'none', display: 'flex', flexDirection: 'column', overflow: 'hidden' } },
          h(GitPanel, { bench }),
          h(SkillPanel),
        )
        main = h('div', { className: 'wq-main', ref: mainRef }, topHalf, vSplit, gitHalf)
      }

      return h(
        'div',
        { className: 'wq-root wq-page', 'data-wq-theme': theme },
        h(Style),
        bar,
        error ? h('div', { className: 'wq-errorbar' }, t('loadFailed').replace('{reason}', error)) : null,
        main,
        h(
          'div',
          { className: 'wq-status' },
          bench && bench.exists !== false
            ? h('span', { className: 'ok' }, '\u25CF ' + t('filesSection'))
            : h('span', { className: 'warn' }, t('missingDir')),
          bench ? h('span', { className: 'wq-path-mini' }, t('writableCount').replace('{n}', String(writable)).replace('{total}', String(files.length))) : null,
          h('span', { className: 'wq-sp' }),
          h('span', { className: 'wq-build', title: 'client build' }, BUILD),
          status === 'saving'
            ? h('span', null, t('saving'))
            : status === 'saved'
              ? h('span', { className: 'ok' }, t('saved'))
              : null,
        ),
        dialog
          ? h(DirectoryDialog, {
              onClose: () => setDialog(false),
              onAdded: (next) => {
                apply(next)
                setStatus('idle')
              },
            })
          : null,
      )
    }

    /* ---------------------------------------------------------------- *
     * Session header actions — injected into conversation.session.header.actions
     * 官方 list slot，往会话标题栏添加 QMT 工作台信息（不替换原 header）。
     * 参考 DSH 内置 agent-preset 插件的注入方式。
     * ---------------------------------------------------------------- */
    function SessionHeaderAction(props) {
      const bench = useWorkbench(props)
      const theme = useTheme()

      if (!bench) return null

      return h(
        'span',
        { className: 'wq-root wq-sh-action', 'data-wq-theme': theme },
        h(Style),
        h(
          'span',
          { className: 'wq-sh-chip' },
          h('span', { className: 'wq-sh-mark' }, 'Q'),
          h('span', { className: 'wq-sh-name' }, t('sessionTitle')),
          h('span', { className: 'wq-sh-sub', title: bench.dir }, bench.name || basename(bench.dir)),
          h('span', { className: 'wq-sh-badge' }, 'GBK'),
        ),
        h('button', { type: 'button', className: 'wq-sh-btn', onClick: onPickPanel }, t('sessionSwitch')),
      )
    }

    /* ---------------------------------------------------------------- *
     * Hero brand mark — injected into conversation.hero.brand.mark
     * 官方 single / root 槽，默认无人占用：空白新会话首屏的品牌标识。
     * owner props: { size: number, className?: string }
     * 工作台会话里额外渲染自定义标题，并靠 CSS 隐藏 DSH 自带的 titleGroup。
     * ---------------------------------------------------------------- */
    function HeroBrandMark(props) {
      const bench = useWorkbench(props)
      const theme = useTheme()
      const size = props && typeof props.size === 'number' && props.size > 0 ? props.size : 64
      if (!bench) return null
      return h(
        'div',
        { className: 'wq-root wq-hero-brand', 'data-wq-theme': theme },
        h(Style),
        h(
          'div',
          {
            className: 'wq-hero-mark',
            style: {
              width: size + 'px',
              height: size + 'px',
              borderRadius: Math.max(12, Math.round(size / 5)) + 'px',
            },
          },
          h('span', { className: 'wq-hero-glyph', style: { fontSize: Math.round(size / 2.6) + 'px' } }, 'Q'),
        ),
        h(
          'div',
          { className: 'wq-hero-title' },
          h('span', { className: 'wq-hero-headline' }, t('heroHeadline')),
          h('span', { className: 'wq-hero-sub' }, t('heroSub')),
        ),
      )
    }

    /* ---------------------------------------------------------------- *
     * Rightbar tab body — 注册进官方 keyed slot sidebar.right.pane.tab。
     * 官方样板：dsh-client-ui-sidebar-files 的 FilesBody
     * （src/client/FilesBody.tsx L54：useSessions(s => s.byId[sessionId]?.cwd)）。
     * tab body 是 session 作用域，props 自带 sessionId 与 useSessions 标准属性，
     * 按会话 cwd 精确匹配工作台目录；不匹配则显示空态，不影响非工作台会话。
     * ---------------------------------------------------------------- */
    function WorkbenchTabBody(props) {
      const state = useSharedState()
      /* 照官方 FilesBody 的方式按 sessionId 取会话 cwd（比全局猜 mainView 可靠） */
      const useSessions = (props && props.useSessions) || null
      const sessionId = (props && props.sessionId) || ''
      const snapshot = useSessions ? useSessions((s) => s) : null
      const row = snapshot && sessionId ? snapshot.byId[sessionId] : null
      const cwd = row && typeof row.cwd === 'string' ? row.cwd : ''
      const bench = state && cwd
        ? (state.workbenches || []).find((item) => isInsideDir(item.dir, cwd)) || null
        : null
      const writable = bench ? bench.allowed || [] : []
      /* fileMap：rel → file 对象（含 encrypted 标记），供文件列表查加密状态 */
      const fileMap = bench && bench.files ? new Map(bench.files.map((f) => [f.rel, f])) : new Map()
      /* 复用已有 state 取主题（无需再开 useTheme 轮询实例） */
      const theme = THEME_IDS.includes(state?.theme) ? state.theme : DEFAULT_THEME
      /* Git 面板高度：可拖拽调节 */
      const [gitTabH, setGitTabH] = useState(300)
      const [tabVResize, setTabVResize] = useState(false)
      const tabRef = useRef(null)
      /* 上半区内部：文件列表固定高度 + 预览占弹性空间，中间一条可拖拽分隔条 */
      const [listH, setListH] = useState(180)
      const [listResize, setListResize] = useState(false)
      /* 预览区多 Tab：文件预览 + diff 预览共用一个区域，点击文件/改动各自开 Tab */
      const [pvTabs, setPvTabs] = useState([])
      const [activeTabId, setActiveTabId] = useState('')
      const openFileTab = (rel) => {
        const id = 'file:' + rel
        setPvTabs((prev) => prev.some((t) => t.id === id) ? prev : [...prev, { id, type: 'file', label: rel, dir: bench.dir, rel }])
        setActiveTabId(id)
      }
      const openDiffTab = (file, sha) => {
        const id = 'diff:' + (sha ? sha.slice(0, 7) + ':' : '') + file
        const label = 'DIFF ' + file
        setPvTabs((prev) => prev.some((t) => t.id === id) ? prev : [...prev, { id, type: 'diff', label, dir: bench.dir, file, sha: sha || '' }])
        setActiveTabId(id)
      }
      const closeTab = (id, event) => {
        if (event) event.stopPropagation()
        setPvTabs((prev) => {
          const idx = prev.findIndex((t) => t.id === id)
          const next = prev.filter((t) => t.id !== id)
          if (id === activeTabId && next.length > 0) {
            setActiveTabId(next[Math.min(idx, next.length - 1)].id)
          } else if (next.length === 0) {
            setActiveTabId('')
          }
          return next
        })
      }
      const activeTab = pvTabs.find((t) => t.id === activeTabId) || null

      const startTabVResize = (event) => {
        if (event.button !== 0) return
        event.preventDefault()
        const startY = event.clientY
        const startH = gitTabH
        const container = tabRef.current
        const maxH = container ? Math.round(container.getBoundingClientRect().height * 0.7) : 400
        setTabVResize(true)
        const prev = document.body.style.userSelect
        document.body.style.userSelect = 'none'
        const onMove = (e) => setGitTabH(Math.min(Math.max(startH - (e.clientY - startY), 80), maxH))
        const onUp = () => {
          setTabVResize(false)
          document.body.style.userSelect = prev
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onUp)
        }
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
      }

      const startListVResize = (event) => {
        if (event.button !== 0) return
        event.preventDefault()
        const startY = event.clientY
        const startH = listH
        const container = tabRef.current
        const maxH = container ? Math.round(container.getBoundingClientRect().height * 0.6) : 400
        setListResize(true)
        const prev = document.body.style.userSelect
        document.body.style.userSelect = 'none'
        const onMove = (e) => setListH(Math.min(Math.max(startH + (e.clientY - startY), 80), maxH))
        const onUp = () => {
          setListResize(false)
          document.body.style.userSelect = prev
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onUp)
        }
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
      }

      if (!bench) {
        return h(
          'div',
          { className: 'wq-root wq-sec', 'data-wq-theme': theme, style: { padding: 12, height: '100%', boxSizing: 'border-box', overflow: 'auto' } },
          h(Style),
          h('div', { className: 'wq-sec-empty' }, t('dockNoWorkbench')),
        )
      }

      return h(
        'div',
        { ref: tabRef, className: 'wq-root wq-sec', 'data-wq-theme': theme, style: { display: 'flex', flexDirection: 'column', height: '100%', minWidth: '420px', boxSizing: 'border-box', overflow: 'hidden' } },
        h(Style),
        /* 上半区：文件列表（固定高度，可拖拽）+ 文件预览（占剩余空间） */
        h(
          'div',
          { style: { flex: '1', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' } },
          h(
            'div',
            { style: { height: listH + 'px', flex: 'none', overflow: 'auto', padding: 12 } },
            h(
              'div',
              { className: 'wq-sec-head' },
              h('span', { className: 'wq-sh-mark' }, 'Q'),
              h('span', { className: 'wq-sec-name' }, bench.name || basename(bench.dir)),
              h('span', { className: 'wq-sh-badge' }, 'GBK'),
            ),
            h('div', { className: 'wq-sec-path', title: bench.dir }, bench.dir),
            writable.length === 0
              ? h('div', { className: 'wq-sec-empty' }, t('secEmpty'))
              : h(
                  'div',
                  { className: 'wq-sec-list' },
                  writable.map((rel) => {
                    const file = fileMap.get(rel)
                    return h(
                      'div',
                      {
                        className: `wq-sec-file${activeTab && activeTab.type === 'file' && activeTab.rel === rel ? ' active' : ''}`,
                        key: rel,
                        onClick: () => openFileTab(rel),
                      },
                      h('span', { className: 'wq-sec-dot' }),
                      h('span', { className: 'wq-sec-rel', title: rel }, rel),
                      file && file.encrypted ? h('span', { className: 'wq-tag e', title: '加密策略文件，agent 不可读写' }, '加密') : null,
                    )
                  }),
                ),
            h(
              'div',
              { className: 'wq-sec-foot' },
              h('span', null, t('secWritable').replace('{n}', String(writable.length))),
              bench.allowNew ? h('span', { className: 'wq-sec-new' }, t('secAllowNew')) : null,
              h('span', { className: 'wq-sec-sp' }),
              h('button', { type: 'button', className: 'wq-sh-btn', onClick: onPickPanel }, t('secOpen')),
            ),
          ),
          /* 内部分隔条：拖拽调节「文件列表 / 预览」的比例 */
          h('div', {
            className: `wq-split${listResize ? ' dragging' : ''}`,
            onPointerDown: startListVResize,
            onDoubleClick: () => setListH(180),
            title: '拖动调整高度，双击复位',
          }),
          /* 预览区 Tab 栏：文件预览 / diff 预览并列切换 */
          pvTabs.length > 0
            ? h('div', { className: 'wq-pv-tabs' },
                pvTabs.map((tab) =>
                  h('div', {
                    key: tab.id,
                    className: `wq-pv-tab${tab.id === activeTabId ? ' active' : ''}`,
                    onClick: () => setActiveTabId(tab.id),
                  },
                    h('span', { className: 'wq-pv-tab-icon' }, tab.type === 'diff' ? '±' : '📄'),
                    h('span', { className: 'wq-pv-tab-label', title: tab.label }, tab.label),
                    h('button', {
                      type: 'button', className: 'wq-pv-tab-close',
                      onClick: (e) => closeTab(tab.id, e), title: t('tabClose'),
                    }, '×'),
                  ),
                ),
              )
            : null,
          /* 预览内容：按 activeTab 类型渲染 */
          activeTab && activeTab.type === 'diff'
            ? h(DiffPreview, { dir: activeTab.dir, file: activeTab.file, sha: activeTab.sha })
            : h(FilePreview, { dir: bench.dir, rel: activeTab ? activeTab.rel : '' }),
        ),
        /* 横向分隔条：拖拽调节 Git 面板高度 */
        h('div', {
          className: `wq-split${tabVResize ? ' dragging' : ''}`,
          onPointerDown: startTabVResize,
          onDoubleClick: () => setGitTabH(300),
          title: '拖动调整高度，双击复位',
        }),
        /* 下半区：Git 面板 + 已加载技能，固定高度可拖拽 */
        h('div', { style: { height: gitTabH + 'px', flex: 'none', overflow: 'hidden', display: 'flex', flexDirection: 'column' } },
          h(GitPanel, { bench, onOpenDiff: openDiffTab }),
          h(SkillPanel),
        ),
      )
    }

    /* Shared poll: every ambient surface (dock, status bar, header) needs the
     * same "current workbench" view, so they all subscribe to the module-level
     * store below instead of each starting its own interval. */
    /* 当前主题：state.theme（host 持久化）→ 非法/缺失回退默认 */
    /* ---------------------------------------------------------------- *
     * Shared store — 模块级单例轮询，所有组件共享一份 state。
     * 替代旧的多实例 useStatePoll（每个组件各开 5s 定时器 → N 个并发请求）。
     * 用 useState + useEffect 订阅（React 16.8+ 兼容），全局只有一个定时器。
     * ---------------------------------------------------------------- */
    const sharedStore = (() => {
      let state = null
      let timer = null
      let loading = false
      const listeners = new Set()

      const load = () => {
        if (loading) return
        loading = true
        getState()
          .then((next) => { state = next; listeners.forEach((fn) => fn()) })
          .catch(() => {})
          .finally(() => { loading = false })
      }

      // 模块加载时立刻启动全局唯一轮询
      load()
      timer = setInterval(load, 5000)

      return {
        get current() { return state },
        addListener(fn) { listeners.add(fn) },
        removeListener(fn) { listeners.delete(fn) },
      }
    })()

    /* 共享 store 的 React hook，所有组件共用一个，全局只有一个 5s 定时器 */
    function useSharedState() {
      const [, tick] = useState(0)
      useEffect(() => {
        const fn = () => tick((n) => n + 1)
        sharedStore.addListener(fn)
        return () => { sharedStore.removeListener(fn) }
      }, [])
      return sharedStore.current
    }

    function useTheme() {
      const state = useSharedState()
      const id = state && typeof state.theme === 'string' ? state.theme : DEFAULT_THEME
      return THEME_IDS.includes(id) ? id : DEFAULT_THEME
    }

    /* 从会话列表快照取当前会话的 cwd。
     * 依据：客户端会话摘要携带 `cwd`；界面当前会话是 retainedBy.mainView > 0 的那一行
     * （ui-workspace 自身也用它解析当前会话）。session 作用域直接按 sessionId 查。 */
    function useActiveSessionCwd(props) {
      const select = (props && props.useSessions) || null
      const sessions = select ? select((snapshot) => snapshot) : null
      if (!sessions || !sessions.byId) return ''
      const id = props && props.sessionId
      if (id && sessions.byId[id]) {
        const row = sessions.byId[id]
        return row && typeof row.cwd === 'string' ? row.cwd : ''
      }
      const rows = Object.values(sessions.byId)
      const main = rows.find((row) => row && row.retainedBy && row.retainedBy.mainView > 0)
      return main && typeof main.cwd === 'string' ? main.cwd : ''
    }

    /* 只有当会话 cwd 落在某个工作台目录内时才返回该工作台；否则返回 null，
     * 组件渲染空，非工作台会话保持 DSH 原生界面。 */
    function useWorkbench(props) {
      const state = useSharedState()
      const cwd = useActiveSessionCwd(props)
      if (!state || !cwd) return null
      const benches = state.workbenches || []
      return benches.find((item) => isInsideDir(item.dir, cwd)) || null
    }

    /* 编码检查 hook — ComposerDock 和 WorkbenchCard 共用，消除重复逻辑。
     * 用法：const { checking, note, run } = useEncodingCheck(bench) */
    function useEncodingCheck(bench) {
      const [checking, setChecking] = useState(false)
      const [note, setNote] = useState('')
      const run = () => {
        if (!bench || checking) return
        setChecking(true)
        setNote('')
        getEncoding(bench.dir)
          .then((data) => {
            /* 只关注可写文件的编码状态：后端返回全部文件，
             * 按 bench.allowed（相对路径列表）过滤出可写文件子集 */
            const allowed = new Set(bench.allowed || [])
            const allFiles = (data && data.files) || []
            const writableFiles = allowed.size > 0
              ? allFiles.filter((f) => allowed.has(f.rel))
              : allFiles
            const fix = writableFiles.filter(
              (f) => f.encoding === 'utf-8' || f.encoding === 'utf-8-bom'
            ).length
            setNote(
              fix > 0
                ? t('checkNeedFix').replace('{n}', String(fix))
                : t('checkClean').replace('{n}', String(writableFiles.length)),
            )
          })
          .catch((reason) => setNote(reason instanceof Error ? reason.message : String(reason)))
          .finally(() => setChecking(false))
      }
      return { checking, note, run }
    }

    /* 用系统默认浏览器打开外部链接。
     * DSH 是 Electron 应用，优先用 electron.shell.openExternal（调起本机 Chrome/Edge）；
     * 不支持时 fallback 到 window.open。 */
    function openExternal(url) {
      try {
        const electron = require('electron')
        if (electron && electron.shell && typeof electron.shell.openExternal === 'function') {
          electron.shell.openExternal(url)
          return
        }
      } catch {
        /* 非 Electron 环境或 require 受限 */
      }
      window.open(url, '_blank')
    }

    /* ---------------------------------------------------------------- *
     * Composer dock — injected into conversation.composer.dock
     * 工具栏：快速操作按钮 + 可写文件信息
     * ---------------------------------------------------------------- */
    function ComposerDock(props) {
      const bench = useWorkbench(props)
      const theme = useTheme()

      /* 非工作台会话（cwd 不在工作台目录内）不渲染工具栏，保持原生会话外观 */
      if (!bench) return null

      const writable = bench ? (bench.allowed || []).length : 0

      return h(
        'div',
        { className: 'wq-root wq-dock', 'data-wq-theme': theme },
        h(Style),
        h('span', { className: 'wq-dock-sp' }),
        h(
          'span',
          { className: 'wq-dock-info' },
          bench ? t('dockInfo').replace('{n}', String(writable)) : t('dockNoWorkbench'),
        ),
      )
    }

    /* ---------------------------------------------------------------- *
     * Composer input dock card — injected into conversation.input.dock
     * 官方 list / session 槽：输入框上方的全宽卡片（可折叠），呈现工作台
     * 名称、目录、可写/锁定统计与编码检查入口。
     * ---------------------------------------------------------------- */
    function WorkbenchCard(props) {
      const bench = useWorkbench(props)
      const theme = useTheme()
      const [open, setOpen] = useState(true)
      const { checking, note, run: runCheck } = useEncodingCheck(bench)

      if (!bench) return null

      const files = bench.files || []
      const allowed = bench.allowed || []
      const total = files.length
      const locked = Math.max(0, total - allowed.length)

      return h(
        'div',
        { className: 'wq-root wq-card', 'data-wq-theme': theme },
        h(Style),
        h(
          'div',
          { className: 'wq-card-bar' },
          h('span', { className: 'wq-sh-mark' }, 'Q'),
          h('span', { className: 'wq-card-name' }, bench.name || basename(bench.dir)),
          h('span', { className: 'wq-sh-badge' }, 'GBK'),
          h(
            'span',
            { className: 'wq-card-meta' },
            t('writableCount').replace('{n}', String(allowed.length)).replace('{total}', String(total)),
          ),
          h('span', { className: 'wq-card-brand' }, t('cardBrand')),
          h('span', { className: 'wq-card-sp' }),
          h('button', { type: 'button', className: 'wq-sh-btn', onClick: onPickPanel }, t('cardOpen')),
          h(
            'button',
            { type: 'button', className: 'wq-sh-btn', onClick: () => setOpen(!open) },
            open ? t('cardCollapse') : t('cardExpand'),
          ),
        ),
        open
          ? h(
              'div',
              { className: 'wq-card-body' },
              h('div', { className: 'wq-sec-path', title: bench.dir }, bench.dir),
              h(
                'div',
                { className: 'wq-card-stats' },
                h('span', null, `${t('statWritable')}: ${allowed.length}`),
                h('span', null, `${t('statLocked')}: ${locked}`),
                h('span', null, `${t('statTotal')}: ${total}`),
                bench.allowNew ? h('span', { className: 'wq-sec-new' }, t('secAllowNew')) : null,
                h('span', { className: 'wq-card-qq' }, t('cardContact')),
              ),
              h(
                'div',
                { className: 'wq-card-foot' },
                h('button', { type: 'button', className: 'wq-dock-btn', onClick: () => openExternal('https://my.feishu.cn/wiki/A5PHw19kiiaU4WkIESzcbJ1inBw') }, t('dockTemplate')),
                h('button', { type: 'button', className: 'wq-dock-btn', onClick: () => openExternal('https://applink.feishu.cn/client/chat/chatter/add_by_link?link_token=884t940b-a36c-46de-b98c-89ae862e0a3c') }, t('dockGroup')),
                h('button', { type: 'button', className: 'wq-dock-btn', onClick: () => { try { clientCtx.sidebarRight?.openTab('qmt-workbench') } catch {} } }, t('dockReopen')),
                h('button', { type: 'button', className: 'wq-dock-btn', onClick: () => { onPickPanel(); try { if (clientCtx && clientCtx.layout) clientCtx.layout.openRightbar(true, false) } catch {} } }, t('dockFiles')),
                h('button', { type: 'button', className: 'wq-dock-btn', onClick: () => openExternal('https://space.bilibili.com/3546688065112927?qq798623') }, t('dockCheck')),
                h('button', { type: 'button', className: 'wq-dock-btn', onClick: () => openExternal('https://github.com/nobodysniper18/dsh-qmt-workbench') }, t('dockGithub')),
                note ? h('span', { className: 'wq-dock-info' }, note) : null,
              ),
            )
          : null,
      )
    }

    /* ---------------------------------------------------------------- *
     * Bottom status bar — injected into shell.bottom (single, root scope,
     * currently unoccupied, so nothing shipped is shadowed).
     * ---------------------------------------------------------------- */
    function StatusBar(props) {
      const bench = useWorkbench(props)
      const theme = useTheme()
      if (!bench) return null
      const files = bench ? bench.files || [] : []
      const writable = bench ? (bench.allowed || []).length : 0
      const connected = Boolean(bench && bench.exists !== false)

      return h(
        'div',
        { className: 'wq-root wq-sb', 'data-wq-theme': theme },
        h(Style),
        h('span', { className: connected ? 'wq-sb-dot' : 'wq-sb-dot off' }),
        h(
          'span',
          { className: 'wq-sb-label' },
          connected
            ? t('statusConnected').replace('{name}', bench.name || basename(bench.dir))
            : t('statusIdle'),
        ),
        connected
          ? h('span', { className: 'wq-sb-meta' }, t('writableCount').replace('{n}', String(writable)).replace('{total}', String(files.length)))
          : null,
        connected && bench.allowNew ? h('span', { className: 'wq-sb-tag' }, t('statusAllowNew')) : null,
        h('span', { className: 'wq-sb-sp' }),
        connected ? h('span', { className: 'wq-sb-meta' }, t('statusMeta')) : null,
        h('span', { className: 'wq-build', title: 'client build' }, BUILD),
      )
    }

    /* ---------------------------------------------------------------- *
     * Plugin entry
     * ---------------------------------------------------------------- */

    let t = (key) => key
    let onPickPanel = () => {}
    let uiWorkspace = null
    let clientCtx = null

    return {
      name: NS,
      /* sidebarRightTabs / sidebarRight 由官方包 @deepseek-ai/dsh-client-ui-sidebar-right 提供，
       * 与官方内置 ui-sidebar-files 的声明方式一致：
       * inject = ['slots', 'locale', 'sidebarRightTabs', 'sidebarRight', ...] */
      inject: ['slots', 'locale', 'layout', 'sidebarRightTabs', 'sidebarRight'],

      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, DICT), 'qmt-workbench: dictionaries')

        t = ctx.locale.bind(NS)
        clientCtx = ctx

        /* 主题一致性校验：THEME_IDS / THEMES / CSS 三处必须同步。
         * 加新主题时漏改某一处，这里会 warn 提示具体缺哪个。
         * 不影响运行，只做开发期提醒。 */
        {
          const cssThemes = new Set()
          const re = /\[data-wq-theme=['"]([\w-]+)['"]\]/g
          let m
          while ((m = re.exec(CSS)) !== null) cssThemes.add(m[1])
          const themeIds = new Set(THEME_IDS)
          const themesModule = new Set(THEMES.map((x) => x.id))
          for (const id of themeIds) {
            if (!cssThemes.has(id)) console.warn(`[qmt-workbench] 主题 "${id}" 在 THEME_IDS 里但 CSS 缺 [data-wq-theme='${id}']`)
            if (!themesModule.has(id)) console.warn(`[qmt-workbench] 主题 "${id}" 在 THEME_IDS 里但 THEMES 元数据缺条目`)
          }
          for (const id of cssThemes) {
            if (!themeIds.has(id)) console.warn(`[qmt-workbench] CSS 有 [data-wq-theme='${id}'] 但 THEME_IDS 没列`)
          }
        }

        uiWorkspace = typeof ctx.get === 'function' ? ctx.get('uiWorkspace') || null : null
        onPickPanel = () => {
          try {
            ctx.layout.selectPanel(PANEL_ID)
          } catch {
            /* panel host missing */
          }
        }

        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 40,
              label: () => t('panel'),
              locale: NS,
            },
            WorkbenchIcon,
          ),
        )

        ctx.slots.inject('main', () =>
          ctx.slots.register(
            {
              name: 'main',
              key: PANEL_ID,
              locale: NS,
            },
            WorkbenchPage,
          ),
        )

        /* 对话输入框工具栏（conversation.composer.dock 是 list slot，可安全注入）。
         * 参考 DSH 内置 ActivityPill/UsagePill 的注入方式。 */
        try {
          ctx.slots.inject('conversation.composer.dock', () =>
            ctx.slots.register(
              {
                name: 'conversation.composer.dock',
                id: 'qmt-composer-dock',
                order: 50,
                locale: NS,
              },
              ComposerDock,
            ),
          )
        } catch (err) {
          console.warn('[qmt-workbench] slot 注入失败:', err)
        }

        /* 输入框上方全宽卡片（conversation.input.dock 是 list / session 槽）。
         * 官方摘要：Full-width entries above the composer card。 */
        try {
          ctx.slots.inject('conversation.input.dock', () =>
            ctx.slots.register(
              {
                name: 'conversation.input.dock',
                id: 'qmt-workbench-card',
                order: 20,
                locale: NS,
              },
              WorkbenchCard,
            ),
          )
        } catch (err) {
          console.warn('[qmt-workbench] slot 注入失败:', err)
        }

        /* 会话标题栏操作区（conversation.session.header.actions 是 list slot）。
         * 参考 DSH 内置 agent-preset 插件的注入方式：
         *   ctx.slots.register({ name: 'conversation.session.header.actions',
         *     id: 'agent-preset', order: -10, ... }, AgentPresetLabel)
         * 这是往标题栏「添加」元素，不是替换整个 header。 */
        try {
          ctx.slots.inject('conversation.session.header.actions', () =>
            ctx.slots.register(
              {
                name: 'conversation.session.header.actions',
                id: 'qmt-workbench-info',
                order: 20,
                locale: NS,
              },
              SessionHeaderAction,
            ),
          )
        } catch (err) {
          console.warn('[qmt-workbench] slot 注入失败:', err)
        }

        /* 空白新会话首屏的品牌标识（single / root，默认无人占用）。
         * 官方 slot 摘要：Brand mark shown before the blank-session headline。
         * owner props: { size: number } */
        try {
          ctx.slots.inject('conversation.hero.brand.mark', () =>
            ctx.slots.register(
              {
                name: 'conversation.hero.brand.mark',
                locale: NS,
              },
              HeroBrandMark,
            ),
          )
        } catch (err) {
          console.warn('[qmt-workbench] slot 注入失败:', err)
        }

        /* 右侧栏 Tab — 官方 sidebar-right 的两步注册。
         * 官方样板：dsh-client-ui-sidebar-files/src/client/index.ts（L162/L174）。
         * 第一步 ctx.sidebarRightTabs.register() 声明 Tab 类型；
         * 定义里不带 guide（官方注释：Omit to stay off it），
         * 因此不出现在右侧栏指南页，非工作台会话的前端零变化。
         * 第二步 sidebar.right.pane.tab（keyed slot）提供 body，
         * key 必须等于 definition 的 id。 */
        try {
          ctx.effect(() => ctx.sidebarRightTabs.register({
            id: NS,
            kind: 'qmt-workbench',
            priority: 'extension',
            title: () => t('sessionTitle'),
          }), 'qmt-workbench: rightbar tab type')
        } catch (err) {
          console.warn('[qmt-workbench] Tab 类型注册失败:', err)
        }

        try {
          ctx.slots.inject('sidebar.right.pane.tab', () =>
            ctx.slots.register(
              {
                name: 'sidebar.right.pane.tab',
                key: NS,
                locale: NS,
              },
              WorkbenchTabBody,
            ),
          )
        } catch (err) {
          console.warn('[qmt-workbench] slot 注入失败:', err)
        }

        /* 底部状态栏：shell.bottom 是 single / root 槽（"Full-width bottom
         * content below all three columns"），当前无人占用，注入不会顶掉原生 UI。 */
        try {
          ctx.slots.inject('shell.bottom', () =>
            ctx.slots.register(
              {
                name: 'shell.bottom',
                id: 'qmt-workbench-status',
                locale: NS,
              },
              StatusBar,
            ),
          )
        } catch (err) {
          console.warn('[qmt-workbench] slot 注入失败:', err)
        }
      },
    }
  },
})
