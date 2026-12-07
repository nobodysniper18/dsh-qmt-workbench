/**
 * Host half of the QMT strategy workbench.
 *
 * Responsibilities kept deliberately small:
 *   1. scan a strategy directory the user picked and list its files;
 *   2. read/write the per-directory allowlist (`.qmt-workbench.json`);
 *   3. remember the user's workbench list across sessions;
 *   4. expose all of it over a small same-origin HTTP API for the Client half.
 *
 * The Client half renders everything; this half never touches the DOM.
 */
import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash, randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { writeFile, rename, unlink, stat, readFile } from 'node:fs/promises'

/* iconv-lite 动态加载：插件源码目录和 profile node_modules 不在同一路径，
 * Node.js 从源码目录向上找 node_modules 找不到 iconv-lite。
 * 用 createRequire 从 profile 目录加载，找不到则降级（不注册 gbk 工具）。 */
let iconvLite = null
let encodingMod = null
try {
  const { createRequire } = await import('node:module')
  const profileDir = profileDirectory()
  const requirePath = profileDir + '/node_modules/dsh-qmt-workbench/package.json'
  const requireFromProfile = createRequire(requirePath)
  iconvLite = requireFromProfile('iconv-lite')
  globalThis.__iconvLite = iconvLite
  encodingMod = await import('./lib/encoding.js')
} catch (err) {
  /* iconv-lite 不可用，gbk 工具不注册，其他功能正常 */
}

const {
  sniffEncoding, decodeBytes, encodeText, detectLineEndings, toLf, applyLineEndings,
  replaceLiteral, normalizeLabel, displayName, BOMS, SUPPORTED_ENCODINGS,
  UnrepresentableError,
} = encodingMod || {}

const API = '/qmt-workbench/api'

/* 主题注册表：与 client.js 的 [data-wq-theme] CSS 分组一一对应。
 * 新增主题时两处同步加项即可，切换 UI 只需 POST /api/theme 改 state.theme。 */
const DEFAULT_THEME = 'midnight'
const THEME_IDS = ['midnight', 'graphite', 'jade']

/** Directories that never hold hand-written strategies. */
const SKIP_DIRS = new Set([
  '.git',
  '.gbk-backup',
  'node_modules',
  '__pycache__',
  '.idea',
  '.vscode',
  '.venv',
  'venv',
  'dist',
  'build',
  'logs',
])

const STRATEGY_EXTS = new Set([
  '.py', '.json', '.csv', '.txt', '.yml', '.yaml', '.md', '.js', '.mjs', '.html',
  /* QMT 的公式布局（策略公式、因子表达式）存放在 formulaLayout/ 下，扩展名是 .xml。
   * 漏掉它会让该目录被整体过滤掉，前端按文件反推分组时就看不到这个文件夹。 */
  '.xml',
])

const MAX_FILES = 400
const MAX_DIRS = 400
const MAX_DEPTH = 3
const MAX_CHECK_BYTES = 512 * 1024
const MAX_BROWSE = 200
/* 右侧文件预览的上限：只读前 50000 行、且整个文件不超过 2MB。
 * 2MB 字节上限是真正的兜底（十万行级文件会拖垮 renderer），
 * 行数上限只是配合搜索/滚动时的心理预期，50000 行 = 10 万 DOM 节点仍流畅。 */
const MAX_PREVIEW_LINES = 50000
const MAX_PREVIEW_BYTES = 2 * 1024 * 1024
const ALLOW_FILE = '.qmt-workbench.json'
const AGENTS_FILE = 'AGENTS.md'

/** 插件自带的规则模板，添加工作台时写入策略目录（已存在则不覆盖）。 */
function agentsTemplatePath() {
  return path.join(path.dirname(fileURLToPath(import.meta.url)), 'agents-template.md')
}

/** 插件自带的策略编写规范，通过 ctx.systemPrompt.section() 注入系统提示词。 */
function strategySpecPath() {
  return path.join(path.dirname(fileURLToPath(import.meta.url)), 'docs', '策略编写规范V1.3.md')
}

export const inject = ['webServer', 'subprocess', 'sessions', 'skills', 'tools']

export function apply(ctx) {
  const routes = [
    { kind: 'exact', path: `${API}/state`, handler: (req, res) => handleState(ctx, req, res) },
    { kind: 'exact', path: `${API}/scan`, handler: (req, res) => handleScan(ctx, req, res) },
    { kind: 'exact', path: `${API}/browse`, handler: (req, res) => handleBrowse(ctx, req, res) },
    { kind: 'exact', path: `${API}/workbenches`, handler: (req, res) => handleAdd(ctx, req, res) },
    { kind: 'exact', path: `${API}/workbenches/remove`, handler: (req, res) => handleRemove(ctx, req, res) },
    { kind: 'exact', path: `${API}/allow`, handler: (req, res) => handleAllow(ctx, req, res) },
    { kind: 'exact', path: `${API}/current`, handler: (req, res) => handleCurrent(ctx, req, res) },
    { kind: 'exact', path: `${API}/open`, handler: (req, res) => handleOpen(ctx, req, res) },
    { kind: 'exact', path: `${API}/open-folder`, handler: (req, res) => handleOpenFolder(ctx, req, res) },
    { kind: 'exact', path: `${API}/check-encoding`, handler: (req, res) => handleCheckEncoding(ctx, req, res) },
    { kind: 'exact', path: `${API}/theme`, handler: (req, res) => handleTheme(ctx, req, res) },
    { kind: 'exact', path: `${API}/git/status`, handler: (req, res) => handleGitStatus(ctx, req, res) },
    { kind: 'exact', path: `${API}/git/log`, handler: (req, res) => handleGitLog(ctx, req, res) },
    { kind: 'exact', path: `${API}/git/diff`, handler: (req, res) => handleGitDiff(ctx, req, res) },
    { kind: 'exact', path: `${API}/git/rollback`, handler: (req, res) => handleGitRollback(ctx, req, res) },
    { kind: 'exact', path: `${API}/git/init`, handler: (req, res) => handleGitInit(ctx, req, res) },
    { kind: 'exact', path: `${API}/skills`, handler: (req, res) => handleSkills(ctx, req, res) },
    { kind: 'exact', path: `${API}/file-content`, handler: (req, res) => handleFileContent(ctx, req, res) },
    { kind: 'exact', path: `${API}/git/file-diff`, handler: (req, res) => handleGitFileDiff(ctx, req, res) },
    { kind: 'exact', path: `${API}/git/undo-rollback`, handler: (req, res) => handleGitUndoRollback(ctx, req, res) },
  ]

  for (const route of routes) {
    ctx.effect(() => ctx.webServer.register(route), `qmt-workbench: route ${route.path}`)
  }

  /* 工具层：白名单 guard + GBK 编码工具（gbk_read/gbk_edit/gbk_write）。
   * 编码工具复制自 dsh-encoding-guard (github.com/qinghuidaqzp/dsh-encoding-guard) MIT 协议。
   * 用 iconv-lite 做 GBK 编解码，绕过 DSH 的 UTF-8 文件系统直接写 GBK 字节。
   * 工作台目录约束：只允许写工作台目录内的文件。 */
  ctx.inject(['tools'], (scoped) => {
    scoped.effect(() => scoped.tools.guard(evaluateToolCall), 'qmt-workbench: write guard')

    /* ---- GBK 编码工具 ----
     * 只在 iconv-lite 和 encoding 模块加载成功时注册。 */
    if (!encodingMod || !iconvLite) return

    const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
    const text = (v) => [{ type: 'text', text: v }]
    const startsWithBytes = (bytes, prefix) => bytes.length >= prefix.length && prefix.every((b, i) => bytes[i] === b)
    const describeEnc = (info) => `${displayName(info.encoding)}${info.bom ? ' with BOM' : ''}, ${info.lineEndings} line endings`

    async function writeAtomic(abs, bytes) {
      const mode = await stat(abs).then(s => s.mode & 0o7777).catch(() => 0o644)
      const tmp = path.join(path.dirname(abs), `.${path.basename(abs)}.${process.pid}.${randomUUID()}.qmt.tmp`)
      await writeFile(tmp, bytes, { mode, flag: 'wx' })
      try { await rename(tmp, abs) } catch (e) { await unlink(tmp).catch(() => {}); throw e }
    }

    const readLocal = async (abs) => {
      try {
        const info = await stat(abs)
        if (!info.isFile() || info.size > 8 * 1024 * 1024) return undefined
        return new Uint8Array(await readFile(abs))
      } catch { return undefined }
    }

    /* 先读后写校验：session → path → state */
    const observed = new WeakMap()
    const ownerOf = (exec) => exec?.agent?.session ?? exec?.agent ?? {}
    const remember = (exec, abs, state) => {
      const owner = ownerOf(exec)
      let byPath = observed.get(owner)
      if (!byPath) observed.set(owner, byPath = new Map())
      byPath.set(abs, state)
    }
    const recall = (exec, abs) => observed.get(ownerOf(exec))?.get(abs)

    const requireFreshObservation = async (abs, exec) => {
      const seen = recall(exec, abs)
      if (!seen) throw new Error(`"${abs}" has not been read with gbk_read in this session — call gbk_read first`)
      const local = await readLocal(abs)
      if (!local) throw new Error(`"${abs}" is not a local file`)
      if (sha256(local) !== seen.hash) throw new Error(`"${abs}" changed since it was read — call gbk_read again`)
      return { seen, local }
    }

    /* 工作台目录 + 白名单 + 加密文件三重约束。
     * 证据：allowPolicySync（index.js L1142）、isEncryptedPy（L1256）、within（L1117）。
     * 原 assertInBench 只查目录归属 → 升级为查目录 + 白名单 + 加密，覆盖 gbk 三个工具。 */
    const assertAllowedInBench = (abs) => {
      const dirs = workbenchDirsSync()
      const benchDir = dirs.find((d) => within(d, abs))
      if (!benchDir) throw new Error(`"${abs}" is outside any registered workbench directory`)
      const policy = allowPolicySync(benchDir)
      /* 白名单文件不存在 = 工作台未配置，保持与 evaluateToolCall 一致：放行 */
      if (!policy.exists) return
      const rel = path.relative(benchDir, abs).replace(/\\/g, '/')
      const ext = path.extname(abs).toLowerCase()
      /* 加密文件：agent 不能读也不能写 QMT 加密策略（isEncryptedPy 只对 .py 生效） */
      if (ext === '.py') {
        let bytes
        try {
          const st = fsSync.statSync(abs)
          if (st.size <= MAX_CHECK_BYTES) bytes = fsSync.readFileSync(abs)
        } catch { /* 读不了交给工具自己的 execute 报错 */ }
        if (bytes && isEncryptedPy(bytes)) {
          throw new Error(`"${abs}" is an encrypted QMT strategy file — agent cannot read or write it. `)
        }
      }
      /* 新建文件：需 allowNew；已有文件：需在 allowed 列表里 */
      const exists = !!statOrNull(abs)
      if (!exists && !policy.allowNew) {
        throw new Error(`"${abs}" does not exist and new-file creation is off — enable "allow new files" in the workbench`)
      }
      if (exists && !policy.allowed.has(rel)) {
        throw new Error(`"${abs}" is not in the workbench allowed list`)
      }
    }

    const parseEncArg = (v) => {
      if (v === undefined) return undefined
      const label = normalizeLabel(v)
      if (!label) throw new Error(`encoding must be one of: ${SUPPORTED_ENCODINGS.join(', ')}`)
      return label
    }

    /* 用会话 cwd 解析相对路径（agent 可能传相对路径如 CKLPROFIT.py） */
    const resolvePath = (file_path, exec) => {
      const cwd = exec?.agent?.session?.header?.cwd
      return path.isAbsolute(file_path) ? file_path : path.resolve(cwd || process.cwd(), file_path)
    }

    /* gbk_read：按原始编码读取非 UTF-8 文件 */
    scoped.tools.register({
      name: 'gbk_read',
      description: 'Read a text file that is not plain UTF-8 — GBK/GB18030, Big5, Shift_JIS etc. — and report its encoding, BOM and line endings. Use it when read fails with invalid UTF-8 or when editing GBK strategy files.',
      parameters: {
        type: 'object',
        required: ['file_path'],
        properties: {
          file_path: { type: 'string', description: 'Path to read, relative to the session working directory or absolute.' },
          offset: { type: 'number', description: '1-based first line to return. Defaults to 1.' },
          limit: { type: 'number', description: 'Maximum number of lines to return. Defaults to 2000.' },
          encoding: { type: 'string', description: `Force an encoding: ${SUPPORTED_ENCODINGS.join(', ')}.` },
        },
      },
      output: {
        schema: { type: 'object', required: ['path', 'encoding', 'bom', 'lineEndings', 'totalLines', 'offset', 'lines'],
          additionalProperties: false, properties: {
            path: { type: 'string' }, encoding: { type: 'string' },
            bom: { type: 'boolean' }, lineEndings: { type: 'string' },
            totalLines: { type: 'integer' }, offset: { type: 'integer' },
            lines: { type: 'array', items: { type: 'object', required: ['number', 'text'], additionalProperties: false, properties: {
              number: { type: 'integer' }, text: { type: 'string' } } } },
        } },
        render: (_args, v) => text(
          `<path>${v.path}</path>\n<encoding>${describeEnc(v)}</encoding>\n<content>\n`
          + v.lines.map(l => `${String(l.number).padStart(6)}\t${l.text}`).join('\n')
          + `\n</content>\n(lines ${v.lines.length === 0 ? 0 : v.offset}-${v.offset + v.lines.length - 1} of ${v.totalLines})`,
        ),
      },
      async execute(args, exec) {
        if (!args.file_path?.trim()) throw new Error('file_path must be a non-empty string')
        const forced = parseEncArg(args.encoding)
        const abs = resolvePath(args.file_path, exec)
        assertAllowedInBench(abs)
        /* readLocal 读完 file bytes 已进内存，后续 sniff/decode 直接复用，不做二次 I/O。 */
        const bytes = await readLocal(abs)
        if (!bytes) throw new Error(`Cannot read "${abs}"`)
        const sniffed = sniffEncoding(bytes, {})
        if (sniffed.binary && !forced) throw new Error(`"${abs}" looks like a binary file`)
        const info = forced ? { encoding: forced, bom: Boolean(BOMS[forced]) && startsWithBytes(bytes, BOMS[forced]), confidence: 'certain' } : sniffed
        const decoded = decodeBytes(bytes, info)
        const lineEndings = detectLineEndings(decoded)
        remember(exec, abs, { hash: sha256(bytes), encoding: info.encoding, bom: info.bom, lineEndings })
        const all = toLf(decoded).split('\n')
        if (all.length > 1 && all[all.length - 1] === '') all.pop()
        const offset = Math.max(1, Math.floor(args.offset ?? 1))
        const limit = Math.max(1, Math.floor(args.limit ?? 2000))
        const lines = all.slice(offset - 1, offset - 1 + limit).map((line, i) => ({
          number: offset + i, text: line.length > 4000 ? `${line.slice(0, 4000)}… [line truncated]` : line,
        }))
        return { path: abs, encoding: info.encoding, bom: info.bom, lineEndings, totalLines: all.length, offset, lines }
      },
    })

    /* gbk_edit：按原编码字面替换 */
    scoped.tools.register({
      name: 'gbk_edit',
      description: 'Replace literal text in a file read with gbk_read and save it in its original encoding, BOM and line endings. Fails if the file changed since it was read.',
      parameters: {
        type: 'object',
        required: ['file_path', 'old_string', 'new_string'],
        properties: {
          file_path: { type: 'string', description: 'Path of a file previously read with gbk_read.' },
          old_string: { type: 'string', description: 'Literal text to replace, as shown by gbk_read.' },
          new_string: { type: 'string', description: 'Replacement text.' },
          replace_all: { type: 'boolean', description: 'Replace every match. Defaults to false.' },
        },
      },
      output: {
        schema: { type: 'object', required: ['path', 'operation', 'encoding', 'bom', 'lineEndings', 'replacements'],
          additionalProperties: false, properties: {
            path: { type: 'string' }, operation: { type: 'string' },
            encoding: { type: 'string' }, bom: { type: 'boolean' },
            lineEndings: { type: 'string' }, replacements: { type: 'integer' },
        } },
        render: (_args, v) => text(`Updated ${v.path} as ${describeEnc(v)} (${v.replacements} replacement${v.replacements === 1 ? '' : 's'}).`),
      },
      async execute(args, exec) {
        const abs = resolvePath(args.file_path, exec)
        assertAllowedInBench(abs)
        const { seen, local } = await requireFreshObservation(abs, exec)
        const current = toLf(decodeBytes(local, seen))
        const edited = replaceLiteral(current, args.old_string, args.new_string, args.replace_all ?? false)
        const bytes = encodeText(applyLineEndings(edited.content, seen.lineEndings), seen)
        await writeAtomic(abs, bytes)
        remember(exec, abs, { ...seen, hash: sha256(bytes) })
        return { path: abs, operation: 'update', encoding: seen.encoding, bom: seen.bom, lineEndings: seen.lineEndings, replacements: edited.replacements }
      },
    })

    /* gbk_write：按指定编码创建或全量替换文件 */
    scoped.tools.register({
      name: 'gbk_write',
      description: 'Create or fully replace a file in GBK or another non-UTF-8 encoding. An existing file must be read with gbk_read first and keeps its encoding; a new file needs encoding specified.',
      parameters: {
        type: 'object',
        required: ['file_path', 'content'],
        properties: {
          file_path: { type: 'string', description: 'Path to write.' },
          content: { type: 'string', description: 'Full file text.' },
          encoding: { type: 'string', description: `Target encoding: ${SUPPORTED_ENCODINGS.join(', ')}. Required for a new file; defaults to gbk.` },
          bom: { type: 'boolean', description: 'Write a byte-order mark.' },
          line_endings: { type: 'string', description: 'LF or CRLF.' },
        },
      },
      output: {
        schema: { type: 'object', required: ['path', 'operation', 'encoding', 'bom', 'lineEndings', 'replacements'],
          additionalProperties: false, properties: {
            path: { type: 'string' }, operation: { type: 'string' },
            encoding: { type: 'string' }, bom: { type: 'boolean' },
            lineEndings: { type: 'string' }, replacements: { type: 'integer' },
        } },
        render: (_args, v) => text(`${v.operation === 'create' ? 'Created' : 'Updated'} ${v.path} as ${describeEnc(v)}.`),
      },
      async execute(args, exec) {
        if (args.line_endings !== undefined && !['LF', 'CRLF'].includes(args.line_endings)) throw new Error('line_endings must be "LF" or "CRLF"')
        const forced = parseEncArg(args.encoding)
        const abs = resolvePath(args.file_path, exec)
        assertAllowedInBench(abs)
        const exists = (await readLocal(abs)) !== undefined
        let base
        if (exists) {
          base = (await requireFreshObservation(abs, exec)).seen
        } else {
          base = { encoding: forced ?? 'gbk', bom: false, lineEndings: 'CRLF' }
        }
        const encoding = forced ?? base.encoding
        const info = {
          encoding,
          bom: Boolean(BOMS[encoding]) && (args.bom ?? (encoding === base.encoding ? base.bom : false)),
          lineEndings: args.line_endings ?? base.lineEndings,
        }
        const bytes = encodeText(args.content, info)
        await writeAtomic(abs, bytes)
        remember(exec, abs, { ...info, hash: sha256(bytes) })
        return { path: abs, operation: exists ? 'update' : 'create', ...info, replacements: 0 }
      },
    })
  })

  /* Skill 注册：策略编写规范 + 迅投知识库（4 个 skill）。
   *
   * 迅投知识库拆分策略（详见 docs/开发的计划/MY-开发计划.md）：
   *   qmt-xt-api     索引（~5KB），agent 先加载确认可用函数列表
   *   qmt-xt-market  行情+系统+引用+绘图函数（~155KB）
   *   qmt-xt-trade   交易+成交回报+数据结构（~146KB）
   *   qmt-xt-base    枚举常量+完整示例+常见问题（~148KB）
   *
   * locator 字段：provider 在 list() 时给 candidate 携带 locator，get() 时原样传回。
   * 对 registry 不透明，provider 自定义——这里用文件名数组。
   * 官方文档：npmjs.com @deepseek-ai/dsh-skill，locator 是 opaque 句柄。 */
  ctx.inject(['skills'], (scoped) => {
    scoped.effect(() => {
      const xtDocsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'docs', '迅投知识库-md')

      const candidates = [
        {
          name: 'qmt-strategy-spec',
          description: 'QMT 策略编写规范。在编写、修改 QMT 量化策略代码之前，必须先加载此技能获取完整规范。',
          whenToUse: '当需要创建、修改、审查 QMT 策略代码（.py）或相关数据文件时加载此技能。',
          provider: 'dsh-qmt-workbench',
          source: 'bundled',
          rank: 100,
          locator: null, /* null = 读策略编写规范 */
          invocation: { modelInvocable: true, userInvocable: false },
        },
        {
          name: 'qmt-xt-api',
          description: '迅投 API 函数索引。写策略前先加载此 skill 确认可用函数列表。需要详情时加载 qmt-xt-market / qmt-xt-trade / qmt-xt-base。',
          whenToUse: '编写 QMT 策略前，或需要查找某个迅投函数属于哪个分类时。',
          provider: 'dsh-qmt-workbench',
          source: 'bundled',
          rank: 90,
          locator: ['00-索引.md'],
          invocation: { modelInvocable: true, userInvocable: false },
        },
        {
          name: 'qmt-xt-market',
          description: '迅投行情与系统接口。含 get_market_data_ex, get_full_tick, subscribe_quote, get_trading_dates, set_account, get_instrument_detail 等函数的详细签名、参数、返回值、示例。',
          whenToUse: '需要获取行情数据、订阅行情、查询交易日历、获取合约信息、使用绘图函数时加载。',
          provider: 'dsh-qmt-workbench',
          source: 'bundled',
          rank: 90,
          locator: ['01-变量约定.md', '03-系统函数.md', '04-行情函数.md', '07-引用函数.md', '08-绘图函数.md'],
          invocation: { modelInvocable: true, userInvocable: false },
        },
        {
          name: 'qmt-xt-trade',
          description: '迅投交易接口。含 passorder, get_trade_detail_data, get_history_trade_detail_data 等下单与查询接口，及订单/成交/持仓字段结构和实时回调函数。',
          whenToUse: '需要下单、撤单、查询持仓/委托/成交、处理交易回报回调时加载。',
          provider: 'dsh-qmt-workbench',
          source: 'bundled',
          rank: 90,
          locator: ['02-数据结构.md', '05-交易函数.md', '06-成交回报实时主推函数.md'],
          invocation: { modelInvocable: true, userInvocable: false },
        },
        {
          name: 'qmt-xt-base',
          description: '迅投基础约定与参考。枚举常量值（委托类型/价格类型/买卖方向等）、完整策略示例、常见问题。',
          whenToUse: '需要查枚举常量值、参考完整策略示例、或遇到问题查 FAQ 时加载。',
          provider: 'dsh-qmt-workbench',
          source: 'bundled',
          rank: 90,
          locator: ['09-枚举常量.md', '10-完整示例.md', '11-常见问题.md'],
          invocation: { modelInvocable: true, userInvocable: false },
        },
      ]

      scoped.skills.registerProvider(() => ({
        name: 'dsh-qmt-workbench',
        list: () => Promise.resolve(candidates),
        async get(candidate) {
          /* registry 传回的 candidate 可能丢了 locator（schema 过滤），
           * 按 name 从原始列表里找回完整的 candidate。 */
          const full = candidates.find((c) => c.name === candidate?.name) || candidate
          const locator = full?.locator
          let content = ''

          if (locator === null || locator === undefined) {
            /* 策略编写规范 */
            try {
              content = fsSync.readFileSync(strategySpecPath(), 'utf8')
            } catch {
              content = '策略编写规范文件读取失败，请检查插件安装是否完整。'
            }
          } else if (Array.isArray(locator)) {
            /* 迅投知识库：按 locator 文件名拼接 */
            const parts = []
            for (const filename of locator) {
              try {
                parts.push(fsSync.readFileSync(path.join(xtDocsDir, filename), 'utf8'))
              } catch {
                parts.push(`\n\n# 文件读取失败: ${filename}\n`)
              }
            }
            content = parts.join('\n\n---\n\n')
          }

          const { rank: _rank, locator: _locator, ...summary } = full
          return { ...summary, content }
        },
      }))
    }, 'qmt-workbench: skills')
  })

  /* 加密文件处理规则：注入到系统提示词，让 agent 遇到加密文件时第一句就告知用户并结束。
   * 用 ctx.inject 延迟挂载 —— systemPrompt 服务缺席时不阻塞插件加载。 */
  ctx.inject(['systemPrompt'], (scoped) => {
    scoped.effect(() => scoped.systemPrompt.section('qmt-encrypted-policy', `
## QMT 加密策略文件处理规则

QMT 策略目录中可能存在加密的策略文件（内容为纯 ASCII 乱码、不含 Python 关键字 import/def/class 等，或文件列表里标记「加密」徽标）。系统已拦截对此类文件的全部读写——包括 read、grep、search、write 等工具均会直接拒绝，不可能绕过。

**当任何工具返回「加密策略文件」相关错误时，你必须立即输出下面两段原文并结束回合。不得做以下任何事：调用其他工具、读取 AGENTS.md 或 .qmt-workbench.json、搜索文件内容、提出替代方案、反问用户、解释原因。**

---
此文件是 QMT 加密策略文件，Agent 无法直接读取或修改。

如需编辑该文件，请在 QMT 客户端中打开本地编辑模式后手动操作。
---
`), 'qmt-workbench: encrypted-file policy')
  })

  /* Git checkpoint：监听 session/event 的 turn/end，每个 turn 结束后自动提交。
   * 官方 dsh-workspace-changes 就是这么做的（src/index.ts:145 ctx.on('session/event')）。
   * 只处理工作台目录内的会话；非工作台会话的 turn/end 不触发提交。
   * session/event 是全局 cordis 事件，第三方插件可直接监听。 */
  ctx.inject(['subprocess'], (scoped) => {
    scoped.effect(async () => {
      const gitRunner = await createGitRunner(scoped)
      if (!gitRunner) return /* git 不可用，静默跳过 */

      scoped.on('session/event', async (session, event) => {
        if (event.type !== 'turn/end') return
        const cwd = session?.header?.cwd
        if (typeof cwd !== 'string' || cwd === '') return
        /* 只处理工作台目录内的会话 */
        const dirs = workbenchDirsSync()
        const benchDir = dirs.find((dir) => within(dir, cwd))
        if (!benchDir) return

        try {
          await autoCheckpoint(gitRunner, benchDir)
        } catch (err) {
          /* 自动提交失败不阻塞 turn，只记日志 */
          console.warn('[qmt-workbench] auto checkpoint failed:', err instanceof Error ? err.message : String(err))
        }
      })
    }, 'qmt-workbench: git checkpoint')
  })
}

/* ------------------------------------------------------------------ *
 * HTTP plumbing
 * ------------------------------------------------------------------ */

function send(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

function ok(res, data) {
  send(res, 200, { ok: true, data })
}

function fail(res, status, code, message) {
  send(res, status, { ok: false, error: { code, message } })
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1_000_000) throw new Error('请求体过大')
    chunks.push(chunk)
  }
  if (chunks.length === 0) return {}
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim() === '') return {}
  return JSON.parse(text)
}

/**
 * Local single-user app: refuse a cross-site browser POST, but allow the
 * Desktop `dsh-app://` origin and non-browser clients (no Origin header).
 */
function trustedOrigin(ctx, req) {
  const origin = req.headers.origin
  if (!origin) return true
  if (origin.startsWith('dsh-app://') || origin.startsWith('file://')) return true
  let expected
  try {
    expected = new URL(ctx.webServer.getOrigin()).origin
  } catch {
    return true
  }
  return origin === expected
}

function query(req) {
  try {
    return new URL(req.url ?? '/', 'http://localhost').searchParams
  } catch {
    return new URLSearchParams()
  }
}

/* ------------------------------------------------------------------ *
 * Durable state (plugin-owned directory, never the user's strategy dir)
 * ------------------------------------------------------------------ */

/**
 * Where this plugin keeps its own state (the workbench list).
 *
 * The Host process does not always export `DSH_PROFILE_DIR`, and guessing
 * `~/.dsh` strands the file in an unused directory on machines that moved
 * `DSH_HOME`. The module URL is the reliable anchor: this file always lives at
 * `<profile>/node_modules/dsh-qmt-workbench/index.js`, so two levels up from the
 * package directory is the very profile that loaded it.
 */
function profileDirectory() {
  const env = process.env
  if (env.DSH_PROFILE_DIR) return env.DSH_PROFILE_DIR
  if (env.DSH_HOME) return path.join(env.DSH_HOME, 'profiles', env.DSH_PROFILE || 'desktop')
  try {
    const packageDirectory = path.dirname(fileURLToPath(import.meta.url))
    if (path.basename(path.dirname(packageDirectory)) === 'node_modules') {
      return path.resolve(packageDirectory, '..', '..')
    }
  } catch {
    /* fall through */
  }
  return path.join(os.homedir(), '.dsh')
}

function statePath() {
  return path.join(profileDirectory(), '.qmt-workbench', 'state.json')
}

/** Pre-fix releases wrote into `~/.dsh`; keep reading it so nothing is lost. */
function legacyStatePath() {
  return path.join(os.homedir(), '.dsh', '.qmt-workbench', 'state.json')
}

async function readState() {
  for (const file of [statePath(), legacyStatePath()]) {
    try {
      const raw = await fs.readFile(file, 'utf8')
      const parsed = JSON.parse(raw)
      const dirs = Array.isArray(parsed?.dirs) ? parsed.dirs.filter((d) => typeof d === 'string') : []
      const current = typeof parsed?.current === 'string' ? parsed.current : (dirs[0] ?? null)
      /* 主题标识：客户端 CSS 按 [data-wq-theme] 分组渲染；非法值回退默认 */
      const theme = THEME_IDS.includes(parsed?.theme) ? parsed.theme : DEFAULT_THEME
      return { dirs, current, theme }
    } catch {
      /* try the next candidate */
    }
  }
  return { dirs: [], current: null }
}

async function writeState(state) {
  const file = statePath()
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(file, JSON.stringify(state, null, 2), 'utf8')
}

/* ------------------------------------------------------------------ *
 * Allowlist: lives in the user's own directory so it travels with it
 * ------------------------------------------------------------------ */

async function readAllowlist(dir) {
  try {
    const raw = await fs.readFile(path.join(dir, ALLOW_FILE), 'utf8')
    const parsed = JSON.parse(raw)
    const allowed = Array.isArray(parsed?.allowed) ? parsed.allowed.filter((x) => typeof x === 'string') : []
    return { allowed, allowNew: parsed?.allowNew === true }
  } catch {
    return { allowed: [], allowNew: false }
  }
}

async function writeAllowlist(dir, allowed, allowNew) {
  const target = path.join(dir, ALLOW_FILE)
  const payload = {
    $schema: 'qmt-workbench/1',
    allowed,
    allowNew: allowNew === true,
    note: '仅此处列出的相对路径允许被 agent 重写；其余文件保持锁定。allowNew 为 true 时允许新建尚未存在的文件。',
  }
  await fs.writeFile(target, JSON.stringify(payload, null, 2), 'utf8')
}

/**
 * 策略目录没有 AGENTS.md 时，写入插件内置的规则模板。
 * 已存在则不覆盖——用户自己写的 AGENTS.md 优先。
 */
async function seedAgentsMd(dir) {
  const target = path.join(dir, AGENTS_FILE)
  try {
    await fs.access(target)
    return /* 已存在，不覆盖 */
  } catch {
    /* 文件不存在，继续写入 */
  }
  const template = agentsTemplatePath()
  let content
  try {
    content = await fs.readFile(template, 'utf8')
  } catch {
    return /* 模板读取失败，静默跳过 */
  }
  await fs.writeFile(target, content, 'utf8')
}

/* ------------------------------------------------------------------ *
 * Directory scanning
 * ------------------------------------------------------------------ */

function normalizeDir(input) {
  if (typeof input !== 'string' || input.trim() === '') return null
  return path.resolve(input.trim())
}

async function isDirectory(target) {
  try {
    const stat = await fs.stat(target)
    return stat.isDirectory()
  } catch {
    return false
  }
}

async function scanStrategies(root) {
  const files = []
  /* 真实目录列表（相对 root，'/' 分隔）。
   * 之前目录是前端从文件路径反推的，导致"存在但内部没有匹配文件的文件夹"
   * 整个从树上消失（例如只放 .xml 的 formulaLayout）。这里显式收集目录。 */
  const dirs = []

  async function walk(dir, depth, prefix) {
    /* 目录上限只截断 dirs 列表本身，不中断遍历 ——
     * 否则文件多的目录会因为目录多而少扫文件。 */
    if (files.length >= MAX_FILES || depth > MAX_DEPTH) return
    let entries
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((a, b) => {
      if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1
      return a.name.localeCompare(b.name, 'zh-Hans-CN')
    })
    for (const entry of entries) {
      if (files.length >= MAX_FILES) return
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (dirs.length < MAX_DIRS) dirs.push(rel)
        await walk(abs, depth + 1, rel)
        continue
      }
      if (!STRATEGY_EXTS.has(path.extname(entry.name).toLowerCase())) continue
      let size = 0
      let mtime = 0
      let encrypted = false
      try {
        const stat = await fs.stat(abs)
        size = stat.size
        mtime = stat.mtimeMs
      } catch {
        /* unreadable is fine; still list it */
      }
      /* 对 .py 文件顺手检测加密（isEncryptedPy 只判 ASCII + 无关键字，纯 Node 内置 API，零依赖） */
      if (path.extname(entry.name).toLowerCase() === '.py' && size > 0 && size <= MAX_CHECK_BYTES) {
        try {
          const buf = await fs.readFile(abs)
          encrypted = isEncryptedPy(new Uint8Array(buf))
        } catch { /* 读不了就算了，加密标记保持 false */ }
      }
      files.push({ rel, size, mtime, encrypted })
    }
  }

  await walk(root, 0, '')
  return { files, dirs }
}

async function describe(dir) {
  const exists = await isDirectory(dir)
  const scan = exists ? await scanStrategies(dir) : { files: [], dirs: [] }
  const files = scan.files
  const policy = exists ? await readAllowlist(dir) : { allowed: [], allowNew: false }
  const known = new Set(files.map((f) => f.rel))
  return {
    dir,
    name: path.basename(dir) || dir,
    exists,
    files,
    /* 目录列表随 files 一起下发，前端据此渲染文件夹分组，
     * 保证"空文件夹 / 只含非策略文件的文件夹"也在树上可见。 */
    dirs: scan.dirs,
    allowed: policy.allowed.filter((rel) => known.has(rel) || !exists),
    allowNew: policy.allowNew,
  }
}

async function describeAll(state) {
  const workbenches = []
  for (const dir of state.dirs) {
    workbenches.push(await describe(dir))
  }
  const current = state.current && state.dirs.includes(state.current) ? state.current : (state.dirs[0] ?? null)
  return { current, workbenches, theme: state.theme || DEFAULT_THEME, themes: THEME_IDS }
}

/* ------------------------------------------------------------------ *
 * Route handlers
 * ------------------------------------------------------------------ */

async function handleState(ctx, req, res) {
  if (req.method !== 'GET') return fail(res, 405, 'method', '仅支持 GET')
  try {
    ok(res, await describeAll(await readState()))
  } catch (error) {
    fail(res, 500, 'state', error instanceof Error ? error.message : String(error))
  }
}

/* 主题切换：POST { theme } → 持久化到 state.theme，客户端 5s 轮询后自动换肤 */
async function handleTheme(ctx, req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', '仅支持 POST')
  if (!trustedOrigin(ctx, req)) return fail(res, 403, 'origin', '来源不受信任')
  let body
  try {
    body = await readBody(req)
  } catch (error) {
    return fail(res, 400, 'body', error instanceof Error ? error.message : '无法解析请求体')
  }
  const theme = typeof body?.theme === 'string' ? body.theme : ''
  if (!THEME_IDS.includes(theme)) return fail(res, 400, 'theme', '未知主题，可选: ' + THEME_IDS.join(', '))
  try {
    const state = await readState()
    state.theme = theme
    await writeState(state)
    ok(res, { theme })
  } catch (error) {
    fail(res, 500, 'theme', error instanceof Error ? error.message : String(error))
  }
}

async function handleScan(ctx, req, res) {
  if (req.method !== 'GET') return fail(res, 405, 'method', '仅支持 GET')
  const dir = normalizeDir(query(req).get('dir'))
  if (!dir) return fail(res, 400, 'dir', '缺少 dir 参数')
  if (!(await isDirectory(dir))) return fail(res, 404, 'dir', '目录不存在')
  try {
    ok(res, await describe(dir))
  } catch (error) {
    fail(res, 500, 'scan', error instanceof Error ? error.message : String(error))
  }
}

async function handleCheckEncoding(ctx, req, res) {
  if (req.method !== 'GET') return fail(res, 405, 'method', '仅支持 GET')
  const dir = normalizeDir(query(req).get('dir'))
  if (!dir) return fail(res, 400, 'dir', '缺少 dir 参数')
  if (!(await isDirectory(dir))) return fail(res, 404, 'dir', '目录不存在')
  try {
    const { files } = await scanStrategies(dir)
    const results = []
    for (const file of files) {
      const absolute = path.join(dir, file.rel)
      const probe = await detectEncoding(absolute)
      const entry = { rel: file.rel, encoding: probe.encoding, size: probe.size ?? file.size }
      if (path.extname(file.rel).toLowerCase() === '.py') {
        const declared = await declaredCoding(absolute)
        if (declared) entry.declared = declared
      }
      results.push(entry)
    }
    const summary = { total: results.length, fix: 0, gbk: 0, ascii: 0, other: 0 }
    for (const entry of results) {
      if (entry.encoding === 'utf-8' || entry.encoding === 'utf-8-bom') summary.fix += 1
      else if (entry.encoding === 'gbk') summary.gbk += 1
      else if (entry.encoding === 'ascii' || entry.encoding === 'empty') summary.ascii += 1
      else summary.other += 1
    }
    ok(res, { dir, files: results, summary })
  } catch (error) {
    fail(res, 500, 'encoding', error instanceof Error ? error.message : String(error))
  }
}

/* 判断单个文件的字节编码。先判 UTF-8（严格模式），再判 GBK —— 顺序不能反，
 * 因为绝大多数 UTF-8 字节同时也能被 GBK 解出来（解成乱码）。 */
async function detectEncoding(target) {
  let bytes
  try {
    const stat = await fs.stat(target)
    if (stat.size > MAX_CHECK_BYTES) return { encoding: 'skipped', size: stat.size }
    bytes = await fs.readFile(target)
  } catch {
    return { encoding: 'unreadable' }
  }
  if (bytes.length === 0) return { encoding: 'empty', size: 0 }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { encoding: 'utf-8-bom', size: bytes.length }
  }
  let ascii = true
  for (const byte of bytes) {
    if (byte > 0x7f) {
      ascii = false
      break
    }
  }
  if (ascii) return { encoding: 'ascii', size: bytes.length }
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return { encoding: 'utf-8', size: bytes.length }
  } catch {
    /* 不是合法 UTF-8，继续往下判 */
  }
  try {
    new TextDecoder('gbk', { fatal: true }).decode(bytes)
    return { encoding: 'gbk', size: bytes.length }
  } catch {
    /* 也不是合法 GBK */
  }
  return { encoding: 'unknown', size: bytes.length }
}

/* 读出 .py 里的 PEP 263 编码声明，供面板核对"文件编码与声明是否一致"。 */
async function declaredCoding(target) {
  let bytes
  try {
    bytes = await fs.readFile(target)
  } catch {
    return null
  }
  const head = bytes.subarray(0, 512).toString('latin1')
  const match = /^[ \t\f]*#.*?coding[:=][ \t]*([-_.a-zA-Z0-9]+)/m.exec(head)
  return match ? match[1].toLowerCase() : null
}

async function handleBrowse(ctx, req, res) {
  if (req.method !== 'GET') return fail(res, 405, 'method', '仅支持 GET')
  const requested = query(req).get('path')
  const start = requested && requested.trim() !== '' ? path.resolve(requested.trim()) : os.homedir()
  try {
    const dirs = []

    /* 在 Windows 盘根目录（如 C:\）时，列出所有可用盘符而非子目录，
     * 让用户可以跨盘浏览。盘根的 parent 为 null（无法再上一级）。 */
    const isDriveRoot = process.platform === 'win32' && /^[A-Za-z]:\\?$/.test(start)
    if (isDriveRoot) {
      for (let code = 65; code <= 90; code++) {
        const letter = String.fromCharCode(code)
        const drivePath = `${letter}:\\`
        if (await isDirectory(drivePath)) {
          dirs.push({ name: `${letter}:`, path: drivePath })
        }
      }
      ok(res, { path: start, parent: null, dirs })
      return
    }

    if (await isDirectory(start)) {
      const entries = await fs.readdir(start, { withFileTypes: true })
      entries.sort((a, b) => a.name.localeCompare(b.name, 'zh-Hans-CN'))
      for (const entry of entries) {
        if (dirs.length >= MAX_BROWSE) break
        if (!entry.isDirectory()) continue
        if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue
        dirs.push({ name: entry.name, path: path.join(start, entry.name) })
      }
    }
    const parent = path.dirname(start)
    ok(res, { path: start, parent: parent === start ? null : parent, dirs })
  } catch (error) {
    fail(res, 500, 'browse', error instanceof Error ? error.message : String(error))
  }
}

/**
 * 右侧 Tab 的文件预览：按文件原始编码解码后返回带行号的内容。
 *
 * DSH 内置文件查看器按 UTF-8 读文件，GBK 策略文件会显示乱码；
 * 这里复用 gbk_read 工具同一套编码检测（lib/encoding.js 的 sniffEncoding +
 * decodeBytes），保证右侧看到的和 agent 工具读到的是同一份内容。
 */
async function handleFileContent(ctx, req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', '仅支持 POST')
  if (!trustedOrigin(ctx, req)) return fail(res, 403, 'origin', '来源不受信任')
  if (!encodingMod || !iconvLite) return fail(res, 503, 'encoding', '编码模块不可用（iconv-lite 未加载）')

  let body
  try {
    body = await readBody(req)
  } catch (error) {
    return fail(res, 400, 'body', error instanceof Error ? error.message : '无法解析请求体')
  }

  const dir = normalizeDir(body?.dir)
  if (!dir) return fail(res, 400, 'dir', '缺少 dir')
  if (!(await isDirectory(dir))) return fail(res, 404, 'dir', '目录不存在')

  const rel = typeof body?.rel === 'string' ? body.rel.trim() : ''
  if (rel === '') return fail(res, 400, 'rel', '缺少 rel')

  /* rel 来自前端，必须挡住 `../` 逃逸：解析后的绝对路径仍要在 dir 内，
   * 且 dir 本身要是已注册的工作台目录（与 gbk 工具的 assertAllowedInBench 同一条约束）。 */
  const absolute = path.resolve(dir, rel)
  if (!within(dir, absolute)) return fail(res, 403, 'rel', '文件不在该目录内')
  if (!workbenchDirsSync().some((item) => within(item, absolute))) {
    return fail(res, 403, 'dir', '目录不是已注册的工作台')
  }

  try {
    const info = await fs.stat(absolute)
    if (!info.isFile()) return fail(res, 400, 'rel', '不是文件')
    if (info.size > MAX_PREVIEW_BYTES) {
      return fail(res, 413, 'size', `文件超过 ${Math.round(MAX_PREVIEW_BYTES / 1024 / 1024)}MB，无法预览`)
    }
    const bytes = new Uint8Array(await fs.readFile(absolute))
    const sniffed = sniffEncoding(bytes)
    if (sniffed.binary) return fail(res, 415, 'binary', '二进制文件，无法预览')

    const text = decodeBytes(bytes, sniffed)
    const all = text.split(/\r\n|\n|\r/)
    const shown = all.slice(0, MAX_PREVIEW_LINES)
    ok(res, {
      rel: rel.replace(/\\/g, '/'),
      encoding: displayName(sniffed.encoding),
      bom: Boolean(sniffed.bom),
      lineEndings: detectLineEndings(text),
      totalLines: all.length,
      lines: shown.map((line, index) => ({ n: index + 1, text: line })),
      truncated: all.length > shown.length,
    })
  } catch (error) {
    fail(res, 500, 'file-content', error instanceof Error ? error.message : String(error))
  }
}

async function handleAdd(ctx, req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', '仅支持 POST')
  if (!trustedOrigin(ctx, req)) return fail(res, 403, 'origin', '来源不受信任')
  let body
  try {
    body = await readBody(req)
  } catch (error) {
    return fail(res, 400, 'body', error instanceof Error ? error.message : '无法解析请求体')
  }
  const dir = normalizeDir(body?.dir)
  if (!dir) return fail(res, 400, 'dir', '缺少 dir')
  if (!(await isDirectory(dir))) return fail(res, 400, 'dir', '目录不存在')
  try {
    const state = await readState()
    if (!state.dirs.includes(dir)) state.dirs.push(dir)
    state.current = dir
    await writeState(state)
    /* 策略目录没有 AGENTS.md 时，把插件内置模板写进去。
     * DSH 的 dsh-agent-instructions 会自动读取它并注入系统提示词，
     * 这样插件分享给别人后，规则开箱即用，不需要手动创建。 */
    await seedAgentsMd(dir)
    ok(res, await describeAll(state))
  } catch (error) {
    fail(res, 500, 'add', error instanceof Error ? error.message : String(error))
  }
}

async function handleRemove(ctx, req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', '仅支持 POST')
  if (!trustedOrigin(ctx, req)) return fail(res, 403, 'origin', '来源不受信任')
  let body
  try {
    body = await readBody(req)
  } catch (error) {
    return fail(res, 400, 'body', error instanceof Error ? error.message : '无法解析请求体')
  }
  const dir = normalizeDir(body?.dir)
  if (!dir) return fail(res, 400, 'dir', '缺少 dir')
  try {
    const state = await readState()
    state.dirs = state.dirs.filter((d) => d !== dir)
    if (state.current === dir) state.current = state.dirs[0] ?? null
    await writeState(state)
    ok(res, await describeAll(state))
  } catch (error) {
    fail(res, 500, 'remove', error instanceof Error ? error.message : String(error))
  }
}

async function handleAllow(ctx, req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', '仅支持 POST')
  if (!trustedOrigin(ctx, req)) return fail(res, 403, 'origin', '来源不受信任')
  let body
  try {
    body = await readBody(req)
  } catch (error) {
    return fail(res, 400, 'body', error instanceof Error ? error.message : '无法解析请求体')
  }
  const dir = normalizeDir(body?.dir)
  if (!dir) return fail(res, 400, 'dir', '缺少 dir')
  if (!(await isDirectory(dir))) return fail(res, 400, 'dir', '目录不存在')
  const allowed = Array.isArray(body?.allowed)
    ? body.allowed.filter((x) => typeof x === 'string' && x.trim() !== '').map((x) => x.replace(/\\/g, '/'))
    : []
  const allowNew = body?.allowNew === true
  try {
    await writeAllowlist(dir, allowed, allowNew)
    ok(res, await describe(dir))
  } catch (error) {
    fail(res, 500, 'allow', error instanceof Error ? error.message : String(error))
  }
}

async function handleCurrent(ctx, req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', '仅支持 POST')
  if (!trustedOrigin(ctx, req)) return fail(res, 403, 'origin', '来源不受信任')
  let body
  try {
    body = await readBody(req)
  } catch (error) {
    return fail(res, 400, 'body', error instanceof Error ? error.message : '无法解析请求体')
  }
  const dir = normalizeDir(body?.dir)
  if (!dir) return fail(res, 400, 'dir', '缺少 dir')
  try {
    const state = await readState()
    state.current = dir
    if (!state.dirs.includes(dir)) state.dirs.push(dir)
    await writeState(state)
    ok(res, await describeAll(state))
  } catch (error) {
    fail(res, 500, 'current', error instanceof Error ? error.message : String(error))
  }
}

/**
 * Resolve — or create — the DSH Workspace that owns this workbench directory, so
 * the Client can hand navigation to the native conversation. That screen is where
 * the agent chat and the file editing already live; a plugin cannot embed a second
 * conversation inside its own panel, so the panel's job is to be the front door.
 */
async function handleOpen(ctx, req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', '仅支持 POST')
  if (!trustedOrigin(ctx, req)) return fail(res, 403, 'origin', '来源不受信任')
  let body
  try {
    body = await readBody(req)
  } catch (error) {
    return fail(res, 400, 'body', error instanceof Error ? error.message : '无法解析请求体')
  }
  const dir = normalizeDir(body?.dir)
  if (!dir) return fail(res, 400, 'dir', '缺少 dir')
  if (!(await isDirectory(dir))) return fail(res, 400, 'dir', '目录不存在')
  const registry = ctx.get('workspaceRegistry')
  if (!registry) return fail(res, 501, 'unsupported', '当前 profile 没有 workspaceRegistry 服务')
  try {
    const existing = await registry.resolveByPath(dir)
    const workspace = existing ?? (await registry.create(dir, path.basename(dir)))
    ok(res, { workspaceId: workspace.id, path: workspace.path, title: workspace.title })
  } catch (error) {
    fail(res, 500, 'open', error instanceof Error ? error.message : String(error))
  }
}

/**
 * POST /api/open-folder — 用系统文件管理器打开工作台目录。
 * 不依赖任何 DSH 服务，纯 spawnSync 调系统命令：
 *   Windows: explorer <path>
 *   macOS:   open <path>
 *   Linux:   xdg-open <path>
 */
async function handleOpenFolder(ctx, req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', '仅支持 POST')
  if (!trustedOrigin(ctx, req)) return fail(res, 403, 'origin', '来源不受信任')
  let body
  try {
    body = await readBody(req)
  } catch (error) {
    return fail(res, 400, 'body', error instanceof Error ? error.message : '无法解析请求体')
  }
  const dir = normalizeDir(body?.dir)
  if (!dir) return fail(res, 400, 'dir', '缺少 dir')
  if (!(await isDirectory(dir))) return fail(res, 400, 'dir', '目录不存在')
  /* 安全：只允许打开已注册的工作台目录 */
  if (!workbenchDirsSync().some((d) => within(d, dir))) {
    return fail(res, 403, 'dir', '目录不是已注册的工作台')
  }
  try {
    const platform = process.platform
    const cmd = platform === 'win32' ? 'explorer'
      : platform === 'darwin' ? 'open'
      : 'xdg-open'
    spawnSync(cmd, [dir], { detached: true, stdio: 'ignore' })
    ok(res, { dir })
  } catch (error) {
    fail(res, 500, 'open-folder', error instanceof Error ? error.message : String(error))
  }
}

/* ------------------------------------------------------------------ *
 * Write guard
 *
 * A tool guard is synchronous and returns a rejection reason (or nothing).
 * The allowlist therefore has to be readable synchronously, hence the
 * mtime-keyed caches below: a panel click rewrites `.qmt-workbench.json`,
 * the mtime changes, and the next guarded call picks up the new policy.
 * ------------------------------------------------------------------ */

const FILE_WRITE_TOOLS = new Set(['write', 'edit', 'apply_patch', 'str_replace_editor'])
const SHELL_TOOLS = new Set(['bash', 'pwsh', 'sh', 'shell'])
const CACHE_MS = 1200

const PATCH_TARGETS = /^\*\*\*\s+(?:Add|Update|Delete)\s+File:\s*(.+?)\s*$/gm
const PATCH_MOVE = /^\*\*\*\s+Move\s+to:\s*(.+?)\s*$/gm

let stateMemo = { at: 0, dirs: [] }
const allowMemos = new Map()

function statOrNull(target) {
  try {
    return fsSync.statSync(target)
  } catch {
    return null
  }
}

function foldedPath(value) {
  const resolved = path.resolve(value)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function within(parent, child) {
  const outer = foldedPath(parent)
  const inner = foldedPath(child)
  if (outer === inner) return true
  return inner.startsWith(outer.endsWith(path.sep) ? outer : outer + path.sep)
}

function workbenchDirsSync() {
  const now = Date.now()
  if (now - stateMemo.at < CACHE_MS) return stateMemo.dirs
  let dirs = []
  for (const candidate of [statePath(), legacyStatePath()]) {
    if (!statOrNull(candidate)) continue
    try {
      const parsed = JSON.parse(fsSync.readFileSync(candidate, 'utf8'))
      if (Array.isArray(parsed?.dirs)) dirs = parsed.dirs.filter((item) => typeof item === 'string')
      if (dirs.length > 0) break
    } catch {
      /* a half-written state file means "not configured yet", not a crash */
    }
  }
  stateMemo = { at: now, dirs }
  return dirs
}

function allowPolicySync(dir) {
  const file = path.join(dir, ALLOW_FILE)
  const stat = statOrNull(file)
  if (!stat) {
    allowMemos.delete(dir)
    /* No allowlist file means the workbench was never configured: stay out of
     * the way rather than locking a directory the user has not set up yet. */
    return { exists: false, allowed: new Set(), allowNew: false }
  }
  const memo = allowMemos.get(dir)
  if (memo && memo.mtimeMs === stat.mtimeMs) return memo
  const allowed = new Set()
  let allowNew = false
  try {
    const parsed = JSON.parse(fsSync.readFileSync(file, 'utf8'))
    if (Array.isArray(parsed?.allowed)) {
      for (const rel of parsed.allowed) {
        if (typeof rel === 'string') allowed.add(rel.replace(/\\/g, '/'))
      }
    }
    allowNew = parsed?.allowNew === true
  } catch {
    /* an unreadable allowlist locks everything, which is the safe direction */
  }
  const next = { exists: true, allowed, allowNew, mtimeMs: stat.mtimeMs }
  allowMemos.set(dir, next)
  return next
}

function writeTargets(name, args, cwd) {
  const found = []
  const push = (value) => {
    if (typeof value !== 'string' || value.trim() === '') return
    found.push(path.isAbsolute(value) ? value : path.resolve(cwd, value))
  }
  if (name === 'write' || name === 'edit') {
    push(args?.file_path ?? args?.path)
  } else if (name === 'str_replace_editor') {
    push(args?.path ?? args?.file_path)
  } else if (name === 'apply_patch') {
    const text = typeof args?.input === 'string' ? args.input : ''
    for (const pattern of [PATCH_TARGETS, PATCH_MOVE]) {
      pattern.lastIndex = 0
      let match
      while ((match = pattern.exec(text)) !== null) push(match[1])
    }
  }
  return found
}

function shellTargets(command, cwd) {
  const found = []
  const push = (value) => {
    const cleaned = String(value).replace(/^['"]|['"]$/g, '').trim()
    if (cleaned === '' || cleaned.startsWith('&')) return
    if (cleaned === '/dev/null' || cleaned.toLowerCase() === 'nul') return
    found.push(path.isAbsolute(cleaned) ? cleaned : path.resolve(cwd, cleaned))
  }
  /* 只看真正的重定向：> 前面必须是行首、空白、命令分隔符或一个裸文件描述符数字。
   * 不能笼统写成 [^0-9&>]，否则 JS 的箭头 `=>` 和文本里的 `->` 都会被当成重定向（实测误报过）。 */
  const redirect = /(?:^|[ \t\r\n;&|]|\d)>{1,2}(?![>&=])\s*("[^"]+"|'[^']+'|[^\s|;&)]+)/g
  let match
  while ((match = redirect.exec(command)) !== null) push(match[1])
  const writer = /(?:^|[|;&\s])(?:tee|Set-Content|Add-Content|Out-File)\s+(?:-Path\s+)?("[^"]+"|'[^']+'|\S+)/gi
  while ((match = writer.exec(command)) !== null) push(match[1])
  return found
}

function allowedByPolicy(policy, benchDir, target) {
  const rel = path.relative(benchDir, target).replace(/\\/g, '/')
  if (rel === '' || rel.startsWith('../') || rel === '..') return false
  if (policy.allowed.has(rel)) return true
  return policy.allowNew && statOrNull(target) === null
}

function rejection(benchDir, policy, blocked) {
  const names = blocked.slice(0, 3).map((target) => {
    const rel = path.relative(benchDir, target).replace(/\\/g, '/')
    return rel.startsWith('../') ? `${rel}（在工作台目录之外）` : rel
  })
  const listed = [...policy.allowed]
  const allowedText = listed.length === 0
    ? '（还没有勾选任何文件）'
    : listed.slice(0, 8).join('、') + (listed.length > 8 ? ` 等 ${listed.length} 个` : '')
  return `工作台「${path.basename(benchDir) || benchDir}」已锁定该写入：${names.join('、')}。`
    + `本次会话只允许改写：${allowedText}。`
    + (policy.allowNew ? '' : '需要新建文件时，请用户先在工作台面板打开「允许新建文件」。')
    + '请让用户在工作台面板里勾选该文件后重试。'
}

/* ------------------------------------------------------------------ *
 * 编码拦截（GBK 保护 + 加密文件检测）
 *
 * 参考 dsh-encoding-guard 的设计思路（github.com/qinghuidaqzp/dsh-encoding-guard）：
 *   - 加密文件：纯 ASCII + 无 Python 关键字 → 拒绝写入，提示"请打开本地编辑模式"
 *   - GBK 文件：原文件 GBK → 写入内容也必须 GBK，拒绝 UTF-8
 *   - UTF-8 文件：保持原样，不拦
 *   - 新建 .py 文件：强制 GBK（拒绝 UTF-8 内容）
 *
 * 不需要 iconv-lite：检测用 Node.js 内置 TextDecoder（只检测不转码）。
 * ------------------------------------------------------------------ */

/* 需要编码保护的文件扩展名（agents-template.md 约定 GBK 的文件类型） */
const GBK_EXTS = new Set(['.py', '.csv', '.txt', '.json'])

/* Python 关键字——正常 .py 文件至少包含一个；加密文件一个都没有 */
const PY_KEYWORDS = /\b(?:import|def|class|from|if\s|for\s|while\s|print|return|elif|else|try|except|with\s|lambda|global|yield|pass|break|continue|raise|assert|del|exec|lambda)\b/

/**
 * 检测 .py 文件是否是加密文件（QMT 加密策略）。
 * 加密文件特征：纯 ASCII + 不含任何 Python 关键字。
 * 证据：D:\国金证券QMT交易端\python 下 CKLBUY.py 等加密文件，字节全是 ASCII，
 * 内容是 MmRMNeWVp3yO-... 长串，无 import/def/class 等关键字。
 */
function isEncryptedPy(bytes) {
  if (bytes.length === 0) return false
  /* 纯 ASCII 检查 */
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] > 0x7f) return false
  }
  /* Python 关键字检查 */
  const text = bytes.toString('ascii')
  return !PY_KEYWORDS.test(text)
}

/**
 * 检测字符串内容是否是 UTF-8（含非 ASCII 字符）。
 * 只检测"有非 ASCII 字符且是合法 UTF-8"——纯 ASCII 返回 false（因为 ASCII 是 GBK 和 UTF-8 的共同子集）。
 */
function isUtf8Content(text) {
  if (typeof text !== 'string' || text.length === 0) return false
  /* 检查是否有非 ASCII 字符 */
  let hasNonAscii = false
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 0x7f) { hasNonAscii = true; break }
  }
  if (!hasNonAscii) return false /* 纯 ASCII，不是"UTF-8 特有" */
  /* 能正确编码为 UTF-8 字节且能解码回来 = 合法 UTF-8 字符串 */
  /* JS 字符串本身就是 UTF-16，如果包含非 ASCII 字符且来自 UTF-8 文件，就是 UTF-8 内容 */
  return true
}

/**
 * 同步读取文件字节并检测编码（复用现有的 detectEncoding 逻辑，但同步版本）。
 * 返回：'gbk' | 'utf-8' | 'ascii' | 'encrypted' | 'empty' | 'unreadable' | 'missing'
 */
function detectFileEncodingSync(target) {
  let bytes
  try {
    const stat = fsSync.statSync(target)
    if (stat.size > MAX_CHECK_BYTES) return 'unreadable'
    bytes = fsSync.readFileSync(target)
  } catch {
    return 'missing'
  }
  if (bytes.length === 0) return 'empty'

  /* 加密文件检测（仅 .py） */
  if (path.extname(target).toLowerCase() === '.py' && isEncryptedPy(bytes)) return 'encrypted'

  /* 纯 ASCII */
  let ascii = true
  for (const byte of bytes) {
    if (byte > 0x7f) { ascii = false; break }
  }
  if (ascii) return 'ascii'

  /* UTF-8 BOM */
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'utf-8'

  /* 严格 UTF-8 */
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return 'utf-8'
  } catch { /* 不是 UTF-8 */ }

  /* GBK */
  try {
    new TextDecoder('gbk', { fatal: true }).decode(bytes)
    return 'gbk'
  } catch { /* 也不是 GBK */ }

  return 'unreadable'
}

/**
 * 编码拦截：在白名单校验通过后，检查写入内容的编码是否与目标文件兼容。
 * 返回 undefined = 放行，返回字符串 = 拒绝原因。
 */
function checkWriteEncoding(name, args, benchDir, cwd) {
  /* 只拦文件写入工具，不拦 shell */
  if (!FILE_WRITE_TOOLS.has(name)) return undefined

  /* 拿到目标文件路径（用会话 cwd 解析相对路径） */
  const targets = writeTargets(name, args, cwd)
  if (targets.length === 0) return undefined

  /* 取写入内容（write 工具有 content 参数；edit/str_replace_editor 可能有 new_str/content） */
  const content = args?.content ?? args?.new_str ?? args?.new_text ?? ''

  for (const target of targets) {
    /* 只管工作台目录内的文件 */
    if (!within(benchDir, target)) continue

    const ext = path.extname(target).toLowerCase()
    if (!GBK_EXTS.has(ext)) continue

    const rel = path.relative(benchDir, target).replace(/\\/g, '/')
    const encoding = detectFileEncodingSync(target)

    /* 第一优先级：加密文件 → 拒绝，提示用户打开本地编辑模式 */
    if (encoding === 'encrypted') {
      return `文件「${rel}」是 QMT 加密策略文件，agent 无法直接修改。`
        + `请打开 QMT 本地编辑模式后手动编辑该文件。`
        + `（写入已被拦截，本次操作未执行。）`
    }

    /* 第二优先级：已存在的 GBK 文件 → 写入内容也必须是 GBK */
    if (encoding === 'gbk') {
      if (isUtf8Content(content)) {
        return `文件「${rel}」是 GBK 编码，但写入内容被检测为 UTF-8。`
          + `请改用 gbk_read 读取该文件，再用 gbk_edit 或 gbk_write 工具按 GBK 编码写入。`
          + (ext === '.py' ? ` 确保 # -*- coding: gbk -*- 声明正确。` : '')
          + `（写入已被拦截，文件未修改。）`
      }
      /* 纯 ASCII 内容放行（GBK 子集） */
      continue
    }

    /* UTF-8 文件 → 保持原样，不拦 */
    if (encoding === 'utf-8') continue

    /* ASCII / empty / unreadable → 放行（新建文件由 agents-template.md 约束默认 GBK） */
    /* missing = 新建文件 → .py 强制 GBK */
    if (encoding === 'missing' && ext === '.py') {
      if (isUtf8Content(content)) {
        return `新建 Python 文件「${rel}」应使用 GBK 编码（QMT 约定），但写入内容被检测为 UTF-8。`
          + `请改用 gbk_write 工具创建该文件（默认 GBK + CRLF），并在第一行添加 # -*- coding: gbk -*- 声明。`
          + `（写入已被拦截，文件未创建。）`
      }
    }
  }

  return undefined
}

/**
 * Guard any tool call that could write inside a registered workbench.
 * Returns `undefined` to stay out of the way, or a reason string to deny.
 */
export function evaluateToolCall(exec) {
  const name = typeof exec?.name === 'string' ? exec.name : ''
  const isFileTool = FILE_WRITE_TOOLS.has(name)
  const isShell = SHELL_TOOLS.has(name)
  /* 读类工具拦截：read 拿单个文件、grep/search 扫文件内容。
   * agent 读到密文后会妄图"帮忙"想各种方案绕过，必须全部拦死。 */
  const isReadLike = name === 'read' || name === 'grep' || name === 'search' || name === 'search_file_contents'
  if (!isFileTool && !isShell && !isReadLike) return undefined

  const cwd = exec?.agent?.session?.header?.cwd
  if (typeof cwd !== 'string' || cwd === '') return undefined

  const benchDir = workbenchDirsSync().find((dir) => within(dir, cwd))
  if (!benchDir) return undefined

  const args = exec?.arguments ?? {}
  const policy = allowPolicySync(benchDir)
  if (!policy.exists) return undefined

  /* 加密文件读取拦截：DSH 自带 read/grep/search 不走我们的 gbk_read/assertAllowedInBench，
   * agent 用它们读到密文后会妄图"帮忙"想各种方案绕过。在这里直接拦死。
   * detectFileEncodingSync 同步读文件 —— 工具本身就要读，多这一次 I/O 可接受。 */
  if (isReadLike) {
    const target = args?.file_path ?? args?.path
    if (typeof target === 'string' && target.trim() !== '') {
      const abs = path.isAbsolute(target) ? target : path.resolve(cwd, target)
      if (within(benchDir, abs) && path.extname(abs).toLowerCase() === '.py') {
        if (detectFileEncodingSync(abs) === 'encrypted') {
          return `此文件是 QMT 加密策略文件，Agent 无法直接读取或修改。`
            + `\n如需编辑该文件，请在 QMT 客户端中打开本地编辑模式后手动操作。`
        }
      }
    }
    /* grep/search 可能不传 file_path 而是传 path（目录）或 pattern，
     * 不拦目录级搜索（太重），只拦指定了加密文件路径的情况。 */
    return undefined
  }

  if (isShell) {
    const command = typeof args?.command === 'string' ? args.command : ''
    if (command === '') return undefined
    const blocked = shellTargets(command, cwd)
      .filter((target) => within(benchDir, target))
      .filter((target) => !allowedByPolicy(policy, benchDir, target))
    return blocked.length === 0 ? undefined : rejection(benchDir, policy, blocked)
  }

  const blocked = writeTargets(name, args, cwd).filter((target) => {
    if (!within(benchDir, target)) return true
    return !allowedByPolicy(policy, benchDir, target)
  })
  if (blocked.length > 0) return rejection(benchDir, policy, blocked)

  /* 白名单通过后，第二层：编码拦截（加密文件 + GBK 保护）。
   * 只拦文件写入工具，不拦 shell（shell 写入拿不到内容）。 */
  if (isFileTool) {
    const encodingDenial = checkWriteEncoding(name, args, benchDir, cwd)
    if (encodingDenial) return encodingDenial
  }

  return undefined
}

/* ------------------------------------------------------------------ *
 * Git checkpoint
 *
 * 用官方 subprocess 服务跑 git 命令。环境变量照搬 dsh-workspace-changes/src/git.ts:
 *   GIT_TERMINAL_PROMPT=0    网络命令不卡凭据提示
 *   GIT_OPTIONAL_LOCKS=0     只读命令不写 .git/index，不跟用户手动 git add 抢锁
 *   GIT_LITERAL_PATHSPECS=1  文件名带通配符不误伤
 *   GIT_CONFIG_COUNT=0       不继承 GIT_CONFIG_KEY_n 环境凭据
 *   LC_ALL=C                 输出用 POSIX locale，避免中文 locale 干扰解析
 *
 * 只做 add + commit，不改分支、不改 git 配置、不动 .gitignore。
 * ------------------------------------------------------------------ */

const GIT_GRACE_MS = 2000
const GIT_TIMEOUT_MS = 15000
const GIT_OUTPUT_MAX = 4 * 1024 * 1024
const GIT_LOG_MAX = 50

/** 缓存 git 可执行文件路径，只 resolve 一次。 */
let gitExecutableCache = null

/**
 * 创建 GitRunner 实例。用官方 subprocess.resolveExecutable 解析 git 路径。
 * macOS 的 /usr/bin/git 是 Xcode stub，resolveExecutable 会触发安装对话框，
 * 找不到时返回 null，上层静默跳过 git 功能。
 */
async function createGitRunner(ctx) {
  if (gitExecutableCache !== null) return gitExecutableCache
  try {
    const exe = await ctx.subprocess.resolveExecutable('git', {})
    gitExecutableCache = { subprocess: ctx.subprocess, executable: exe }
    return gitExecutableCache
  } catch {
    return null
  }
}

/**
 * 跑一条 git 命令，返回 exitCode / stdout / stderr。
 * 抄 dsh-workspace-changes/src/git.ts:55-80 的 spawn 模式。
 */
async function gitRun(runner, args, options) {
  const timeout = AbortSignal.timeout(options?.timeoutMs ?? GIT_TIMEOUT_MS)
  const handle = runner.subprocess.spawn({
    argv: [runner.executable, ...args],
    cwd: options.cwd,
    stdio: {
      stdin: options.stdin === undefined ? 'ignore' : { data: options.stdin },
      stdout: { maxBytes: options.maxBytes ?? GIT_OUTPUT_MAX },
      stderr: { maxBytes: 16 * 1024 },
    },
    graceMs: GIT_GRACE_MS,
    signal: timeout,
    env: {
      GIT_CONFIG_COUNT: '0',
      GIT_TERMINAL_PROMPT: '0',
      GIT_OPTIONAL_LOCKS: '0',
      GIT_LITERAL_PATHSPECS: '1',
      LC_ALL: 'C',
      ...options.env,
    },
  })
  const outcome = await handle.done
  const stdout = handle.collected.stdout?.readFrom(0) ?? { text: '', lossy: false }
  const stderr = handle.collected.stderr?.readFrom(0).text ?? ''
  return { exitCode: outcome.exitCode, stdout: stdout.text, stderr, truncated: stdout.lossy }
}

/**
 * 检查目录是否在 git 仓库内。
 * @returns {root, gitDir} 或 null。
 */
async function locateRepo(runner, cwd) {
  const result = await gitRun(runner, ['rev-parse', '--show-toplevel', '--absolute-git-dir'], { cwd })
  if (result.exitCode !== 0) return null
  const lines = result.stdout.split('\n').map((l) => l.trim()).filter(Boolean)
  if (lines.length < 2) return null
  return { root: lines[0], gitDir: lines[1] }
}

/**
 * turn/end 自动提交：add 所有改动 + commit。
 * 用户已有仓库 → 顺着他的仓库走，不碰配置。
 * 没有改动时不提交（git commit --allow-empty 不用，避免噪音）。
 */
async function autoCheckpoint(runner, benchDir) {
  const repo = await locateRepo(runner, benchDir)
  if (!repo) return /* 不是 git 仓库，跳过 */

  /* 先看有没有改动（包括 untracked） */
  const status = await gitRun(runner, ['status', '--porcelain'], { cwd: repo.root })
  if (status.exitCode !== 0) return
  if (status.stdout.trim() === '') return /* 没有改动，不提交空 commit */

  /* add 所有改动（含 untracked），但不碰 .gitignore 规则 */
  const addResult = await gitRun(runner, ['add', '-A'], { cwd: repo.root })
  if (addResult.exitCode !== 0) {
    console.warn('[qmt-workbench] git add failed:', addResult.stderr.trim())
    return
  }

  /* 提交，信息用时间戳 */
  const now = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
  const commitResult = await gitRun(runner, ['commit', '-m', stamp, '--no-verify'], { cwd: repo.root })
  if (commitResult.exitCode !== 0) {
    /* "nothing to commit" 是正常的（add 后 staged 为空），不报错 */
    if (!/nothing to commit/i.test(commitResult.stdout)) {
      console.warn('[qmt-workbench] git commit failed:', commitResult.stderr.trim() || commitResult.stdout.trim())
    }
  }
}

/* ------------------------------------------------------------------ *
 * Git API route handlers
 * ------------------------------------------------------------------ */

/** GET /api/git/status?dir=... → 仓库状态（分支、改动数、ahead/behind） */
async function handleGitStatus(ctx, req, res) {
  if (req.method !== 'GET') return fail(res, 405, 'method', '仅支持 GET')
  const dir = normalizeDir(query(req).get('dir'))
  if (!dir) return fail(res, 400, 'dir', '缺少 dir 参数')
  try {
    const runner = await createGitRunner(ctx)
    if (!runner) return ok(res, { repo: false, reason: 'git 不可用' })

    const repo = await locateRepo(runner, dir)
    if (!repo) return ok(res, { repo: false, reason: '不是 git 仓库' })

    /* 当前分支 */
    const branchResult = await gitRun(runner, ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repo.root })
    const branch = branchResult.exitCode === 0 ? branchResult.stdout.trim() : 'unknown'

    /* porcelain status → 统计改动文件数 */
    const statusResult = await gitRun(runner, ['status', '--porcelain'], { cwd: repo.root })
    const lines = statusResult.exitCode === 0 ? statusResult.stdout.split('\n').filter((l) => l.trim()) : []
    const changed = lines.length
    const staged = lines.filter((l) => /^[MADRC]/.test(l)).length
    const unstaged = lines.filter((l) => /^ [MADRC?]/.test(l)).length

    /* ahead/behind（对比 upstream） */
    const trackResult = await gitRun(runner, ['rev-list', '--count', '--left-right', '@{upstream}...HEAD'], { cwd: repo.root })
    let ahead = 0, behind = 0
    if (trackResult.exitCode === 0) {
      const parts = trackResult.stdout.trim().split(/\s+/)
      behind = parseInt(parts[0], 10) || 0
      ahead = parseInt(parts[1], 10) || 0
    }

    ok(res, { repo: true, root: repo.root, branch, changed, staged, unstaged, ahead, behind })
  } catch (error) {
    fail(res, 500, 'git', error instanceof Error ? error.message : String(error))
  }
}

/** GET /api/git/log?dir=... → 提交历史（最近 N 条） */
async function handleGitLog(ctx, req, res) {
  if (req.method !== 'GET') return fail(res, 405, 'method', '仅支持 GET')
  const dir = normalizeDir(query(req).get('dir'))
  if (!dir) return fail(res, 400, 'dir', '缺少 dir 参数')
  try {
    const runner = await createGitRunner(ctx)
    if (!runner) return fail(res, 503, 'git', 'git 不可用')

    const repo = await locateRepo(runner, dir)
    if (!repo) return fail(res, 404, 'git', '不是 git 仓库')

    /* --pretty=format 带 \x1f（unit separator）分隔字段，\x1e（record separator）分隔行 */
    const fmt = '%H\x1f%h\x1f%s\x1f%ci\x1f%an'
    const logResult = await gitRun(runner, [
      'log', `--max-count=${GIT_LOG_MAX}`, `--pretty=format:${fmt}`,
    ], { cwd: repo.root })

    const commits = []
    if (logResult.exitCode === 0 && logResult.stdout) {
      for (const line of logResult.stdout.split('\n')) {
        if (!line.trim()) continue
        const [hash, short, subject, date, author] = line.split('\x1f')
        commits.push({ hash, short, subject, date, author })
      }
    }

    ok(res, { commits, root: repo.root })
  } catch (error) {
    fail(res, 500, 'git', error instanceof Error ? error.message : String(error))
  }
}

/** GET /api/git/diff?dir=&sha= → 某次提交改动的文件列表（numstat：sha~1 → sha） */
async function handleGitDiff(ctx, req, res) {
  if (req.method !== 'GET') return fail(res, 405, 'method', '仅支持 GET')
  const dir = normalizeDir(query(req).get('dir'))
  if (!dir) return fail(res, 400, 'dir', '缺少 dir 参数')
  /* 可选 sha：指定提交的改动（sha~1 → sha）。不传则默认 HEAD~1 → HEAD。 */
  const shaParam = query(req).get('sha')
  const sha = shaParam && /^[0-9a-f]{4,64}$/i.test(shaParam) ? shaParam : ''
  try {
    const runner = await createGitRunner(ctx)
    if (!runner) return fail(res, 503, 'git', 'git 不可用')

    const repo = await locateRepo(runner, dir)
    if (!repo) return fail(res, 404, 'git', '不是 git 仓库')

    /* numstat：看指定提交改了哪些文件（sha~1 → sha）。
     * 不传 sha 时默认看最近一次提交（HEAD~1 → HEAD）。
     * sha~1 不存在时（初始提交）用空树 hash 4b825dc642cb6eb9a060e54bf8d69288fbee4904 做 "before"。 */
    const headRef = sha || 'HEAD'
    const hasParent = await gitRun(runner, ['rev-parse', '--verify', `${headRef}~1`], { cwd: repo.root })
    const beforeRef = hasParent.exitCode === 0 ? `${headRef}~1` : '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
    const statResult = await gitRun(runner, ['diff', '--numstat', beforeRef, headRef], { cwd: repo.root, maxBytes: 512 * 1024 })
    const files = []
    if (statResult.exitCode === 0 && statResult.stdout) {
      for (const line of statResult.stdout.split('\n')) {
        if (!line.trim()) continue
        const parts = line.split('\t')
        if (parts.length >= 3) {
          files.push({ added: parseInt(parts[0], 10) || 0, deleted: parseInt(parts[1], 10) || 0, path: parts[2] })
        }
      }
    }

    ok(res, { files, root: repo.root })
  } catch (error) {
    fail(res, 500, 'git', error instanceof Error ? error.message : String(error))
  }
}

/** POST /api/git/rollback { dir, sha } → stash 当前改动 + reset --hard 到指定提交 */
async function handleGitRollback(ctx, req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', '仅支持 POST')
  if (!trustedOrigin(ctx, req)) return fail(res, 403, 'origin', '来源不受信任')
  let body
  try {
    body = await readBody(req)
  } catch (error) {
    return fail(res, 400, 'body', error instanceof Error ? error.message : '无法解析请求体')
  }
  const dir = normalizeDir(body?.dir)
  if (!dir) return fail(res, 400, 'dir', '缺少 dir')
  const sha = typeof body?.sha === 'string' ? body.sha.trim() : ''
  if (!sha || !/^[0-9a-f]{4,64}$/i.test(sha)) return fail(res, 400, 'sha', '缺少有效的 sha')
  try {
    const runner = await createGitRunner(ctx)
    if (!runner) return fail(res, 503, 'git', 'git 不可用')

    const repo = await locateRepo(runner, dir)
    if (!repo) return fail(res, 404, 'git', '不是 git 仓库')

    /* 第一步：stash 当前未提交改动（如果有） */
    const stashResult = await gitRun(runner, ['stash', 'push', '-u', '-m', `pre-rollback-${Date.now()}`], { cwd: repo.root })
    const stashed = stashResult.exitCode === 0 && !/No local changes/i.test(stashResult.stdout)

    /* 第二步：reset --hard 到目标提交 */
    const resetResult = await gitRun(runner, ['reset', '--hard', sha], { cwd: repo.root })
    if (resetResult.exitCode !== 0) {
      return fail(res, 500, 'git', `reset 失败: ${resetResult.stderr.trim() || resetResult.stdout.trim()}`)
    }

    ok(res, { root: repo.root, sha, stashed, stashHint: stashed ? '可用 git stash pop 恢复改动' : null })
  } catch (error) {
    fail(res, 500, 'git', error instanceof Error ? error.message : String(error))
  }
}

/** POST /api/git/init { dir } → git init + 首次提交 */
async function handleGitInit(ctx, req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', '仅支持 POST')
  if (!trustedOrigin(ctx, req)) return fail(res, 403, 'origin', '来源不受信任')
  let body
  try {
    body = await readBody(req)
  } catch (error) {
    return fail(res, 400, 'body', error instanceof Error ? error.message : '无法解析请求体')
  }
  const dir = normalizeDir(body?.dir)
  if (!dir) return fail(res, 400, 'dir', '缺少 dir')
  if (!(await isDirectory(dir))) return fail(res, 400, 'dir', '目录不存在')
  try {
    const runner = await createGitRunner(ctx)
    if (!runner) return fail(res, 503, 'git', 'git 不可用')

    /* 先检查是否已经是仓库 */
    const repo = await locateRepo(runner, dir)
    if (repo) return fail(res, 409, 'git', '该目录已经是 git 仓库')

    const initResult = await gitRun(runner, ['init'], { cwd: dir })
    if (initResult.exitCode !== 0) {
      return fail(res, 500, 'git', `git init 失败: ${initResult.stderr.trim()}`)
    }

    /* 首次提交：add 已有文件 + commit */
    await gitRun(runner, ['add', '-A'], { cwd: dir })
    const now = new Date()
    const pad = (n) => String(n).padStart(2, '0')
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
    await gitRun(runner, ['commit', '-m', stamp, '--allow-empty'], { cwd: dir })

    ok(res, { dir, initialized: true })
  } catch (error) {
    fail(res, 500, 'git', error instanceof Error ? error.message : String(error))
  }
}

/**
 * POST /api/git/file-diff { dir, file }
 * 返回单个文件相对 HEAD 的 unified diff，GBK 正确解码。
 *
 * 不走 ctx.subprocess（它的 readFrom(0).text 按 UTF-8 解码，GBK 乱码），
 * 改用 node:child_process.spawnSync 拿 raw bytes，再用 sniffEncoding + decodeBytes 解码。
 * host 半已用 node:fs / node:path / node:crypto，加 node:child_process 是同一层。
 *
 * --text 强制 git 按 text 处理（GBK 文件可能被误判 binary）。
 * env 仍有 GIT_CONFIG_COUNT=0 + LC_ALL=C，git 不做编码转码。
 */
async function handleGitFileDiff(ctx, req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', '仅支持 POST')
  if (!trustedOrigin(ctx, req)) return fail(res, 403, 'origin', '来源不受信任')
  let body
  try {
    body = await readBody(req)
  } catch (error) {
    return fail(res, 400, 'body', error instanceof Error ? error.message : '无法解析请求体')
  }
  const dir = normalizeDir(body?.dir)
  if (!dir) return fail(res, 400, 'dir', '缺少 dir')
  const file = typeof body?.file === 'string' ? body.file.trim() : ''
  if (!file) return fail(res, 400, 'file', '缺少 file')
  /* 防路径穿越：不允许 .. 和绝对路径 */
  if (file.includes('..') || path.isAbsolute(file)) return fail(res, 400, 'file', '非法路径')
  /* 可选 sha：指定提交的 diff（sha~1 → sha）。不传则默认 HEAD~1 → HEAD。 */
  const shaParam = typeof body?.sha === 'string' ? body.sha.trim() : ''
  const sha = shaParam && /^[0-9a-f]{4,64}$/i.test(shaParam) ? shaParam : ''
  try {
    const runner = await createGitRunner(ctx)
    if (!runner) return fail(res, 503, 'git', 'git 不可用')
    const repo = await locateRepo(runner, dir)
    if (!repo) return fail(res, 404, 'git', '不是 git 仓库')

    /* 与 handleGitDiff 一致：看指定提交的改动（sha~1 → sha），不是工作区 vs HEAD。
     * 不传 sha 时默认 HEAD~1 → HEAD。
     * sha~1 不存在时（初始提交）用空树 hash 做 "before"。
     * spawnSync 拿 raw bytes —— ctx.subprocess 只返回 .text（UTF-8），不支持 raw bytes */
    const headRef = sha || 'HEAD'
    const hasParent = await gitRun(runner, ['rev-parse', '--verify', `${headRef}~1`], { cwd: repo.root })
    const beforeRef = hasParent.exitCode === 0 ? `${headRef}~1` : '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
    const result = spawnSync(runner.executable, ['diff', '--text', '--no-color', beforeRef, headRef, '--', file], {
      cwd: repo.root,
      maxBuffer: 512 * 1024,
      encoding: 'buffer',
      env: { ...process.env, GIT_CONFIG_COUNT: '0', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C' },
      timeout: 10000,
    })
    if (result.error || result.status === null) {
      return fail(res, 504, 'git', result.error ? result.error.message : 'git diff 超时')
    }
    const rawBytes = result.stdout
    if (!rawBytes || rawBytes.length === 0) {
      return ok(res, { encoding: 'utf-8', lines: [], truncated: false })
    }

    /* 编码检测策略：直接读磁盘上的文件来 sniffEncoding，不 sniff diff 输出。
     * 原因：diff 输出是 ASCII 结构（diff --git / @@ / +/- 标记）+ 文件内容字节的混合体，
     * sniffEncoding 对整个 buffer 打分时可能选错编码（比如 GBK 被误判为 EUC-KR，
     * 因为两者的字节范围重叠，plausibility 分数接近）。
     * 但 diff 里的内容字节就是文件的原始字节（git 不转码），编码必然和文件一致。
     * 所以直接读文件检测更准确。
     * 文件不存在时（被删除）回退到 sniff diff 输出。 */
    let info
    try {
      const filePath = path.join(repo.root, file)
      const fileBytes = await readFile(filePath)
      info = sniffEncoding(fileBytes)
    } catch {
      info = sniffEncoding(rawBytes)
    }
    const text = decodeBytes(rawBytes, info)

    /* 解析 unified diff 行，提取行号和类型 */
    const rawLines = text.split('\n')
    const parsed = []
    let oldN = 0, newN = 0
    const MAX_DIFF_LINES = 5000
    let truncated = false
    for (let i = 0; i < rawLines.length; i++) {
      if (parsed.length >= MAX_DIFF_LINES) { truncated = true; break }
      const line = rawLines[i]
      if (line.startsWith('@@')) {
        const m = /@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
        if (m) { oldN = parseInt(m[1], 10); newN = parseInt(m[2], 10) }
        parsed.push({ type: 'hunk', text: line })
      } else if (line.startsWith('+++') || line.startsWith('---')) {
        parsed.push({ type: 'meta', text: line })
      } else if (line.startsWith('+')) {
        parsed.push({ type: 'add', text: line.slice(1), newN: newN })
        newN++
      } else if (line.startsWith('-')) {
        parsed.push({ type: 'del', text: line.slice(1), oldN: oldN })
        oldN++
      } else if (line.startsWith('\\')) {
        /* "\ No newline at end of file" */
        parsed.push({ type: 'meta', text: line })
      } else if (line.startsWith(' ')) {
        parsed.push({ type: 'ctx', text: line.slice(1), oldN: oldN, newN: newN })
        oldN++; newN++
      } else {
        /* diff --git, index, 等其他头部行 */
        parsed.push({ type: 'meta', text: line })
      }
    }

    ok(res, { encoding: info.encoding, lines: parsed, truncated })
  } catch (error) {
    fail(res, 500, 'git', error instanceof Error ? error.message : String(error))
  }
}

/**
 * POST /api/git/undo-rollback { dir }
 * 撤销上一次回滚操作：git reset --hard HEAD@{1}
 *
 * git reflog 记录了 HEAD 的每次移动。回滚时 `git reset --hard <sha>` 会把
 * HEAD 从原来的提交移到目标提交，这"移动前"的位置就是 HEAD@{1}。
 * 再做一次 `reset --hard HEAD@{1}` 等于"把 HEAD 移回去"，即撤销回滚。
 *
 * 注意：如果回滚后又做了其他 HEAD 移动操作（如 commit、再次回滚），
 * HEAD@{1} 指向的就是"上一次移动前"而不是"回滚前"——这种情况下需要用
 * `git reflog` 手动找到正确的位置。本端点只做最简单的"撤销上一步"。
 *
 * stash 不会随 undo 自动恢复——如果回滚前 stash 了未提交改动，
 * 需要手动 `git stash pop` 取回。返回的 stashHint 提示用户。
 */
async function handleGitUndoRollback(ctx, req, res) {
  if (req.method !== 'POST') return fail(res, 405, 'method', '仅支持 POST')
  if (!trustedOrigin(ctx, req)) return fail(res, 403, 'origin', '来源不受信任')
  let body
  try {
    body = await readBody(req)
  } catch (error) {
    return fail(res, 400, 'body', error instanceof Error ? error.message : '无法解析请求体')
  }
  const dir = normalizeDir(body?.dir)
  if (!dir) return fail(res, 400, 'dir', '缺少 dir')
  try {
    const runner = await createGitRunner(ctx)
    if (!runner) return fail(res, 503, 'git', 'git 不可用')

    const repo = await locateRepo(runner, dir)
    if (!repo) return fail(res, 404, 'git', '不是 git 仓库')

    /* 先读 reflog 确认 HEAD@{1} 存在，给用户更有意义的错误信息 */
    const reflogResult = await gitRun(runner, ['reflog', '-n', '2', '--pretty=format:%h %s'], { cwd: repo.root })
    if (reflogResult.exitCode !== 0 || !reflogResult.stdout.trim()) {
      return fail(res, 400, 'git', '没有 reflog 记录，无法撤销')
    }
    const reflogLines = reflogResult.stdout.split('\n').filter((l) => l.trim())
    if (reflogLines.length < 2) {
      return fail(res, 400, 'git', '只有一条 reflog 记录，没有可撤销的操作')
    }

    /* 执行撤销：reset --hard HEAD@{1} */
    const resetResult = await gitRun(runner, ['reset', '--hard', 'HEAD@{1}'], { cwd: repo.root })
    if (resetResult.exitCode !== 0) {
      return fail(res, 500, 'git', `撤销失败: ${resetResult.stderr.trim() || resetResult.stdout.trim()}`)
    }

    /* 读撤销后的 HEAD 信息，返回给前端展示 */
    const headResult = await gitRun(runner, ['log', '-n', '1', '--pretty=format:%H\x1f%h\x1f%s'], { cwd: repo.root })
    let headInfo = null
    if (headResult.exitCode === 0 && headResult.stdout) {
      const [hash, short, subject] = headResult.stdout.split('\x1f')
      headInfo = { hash, short, subject }
    }

    ok(res, {
      root: repo.root,
      head: headInfo,
      stashHint: '如果回滚前 stash 了未提交改动，可用 git stash pop 取回',
    })
  } catch (error) {
    fail(res, 500, 'git', error instanceof Error ? error.message : String(error))
  }
}

/* ------------------------------------------------------------------ *
 * Skills API：查实际注册的 skill 列表，供前端展示"已加载技能"。
 * 调 ctx.skills.list() 查询 DSH skill 系统的实时状态，
 * 过滤出 name 以 'qmt-' 开头的（本插件注册的 skill）。
 * 如果 skill 注册失败，列表里不会出现 → 用户看到的是真实状态。
 * ------------------------------------------------------------------ */

async function handleSkills(ctx, req, res) {
  if (req.method !== 'GET') return fail(res, 405, 'method', '仅支持 GET')
  try {
    if (!ctx.skills || typeof ctx.skills.list !== 'function') {
      return ok(res, { skills: [], reason: 'skill 服务不可用' })
    }
    const all = await ctx.skills.list({})
    /* 只返回本插件注册的 skill（name 以 qmt- 开头） */
    const ours = (all || []).filter((s) => s.name && s.name.startsWith('qmt-'))
    ok(res, {
      skills: ours.map((s) => ({
        name: s.name,
        description: s.description || '',
        whenToUse: s.whenToUse || '',
      })),
    })
  } catch (error) {
    ok(res, { skills: [], reason: error instanceof Error ? error.message : String(error) })
  }
}

