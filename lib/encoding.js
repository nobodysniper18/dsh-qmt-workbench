/**
 * 编码检测 + iconv-lite 编解码 + BOM/CRLF 处理。
 * 复制自 dsh-encoding-guard (github.com/qinghuidaqzp/dsh-encoding-guard) lib/encoding.js
 * MIT 协议，原作者 qinghuidaqzp。
 * @module dsh-qmt-workbench/lib/encoding
 */

/* iconv-lite 动态加载：优先用 index.js 通过全局变量传入的实例，
 * 否则自己尝试加载（可能失败）。 */
let iconv = globalThis.__iconvLite || null
if (!iconv) {
  try { iconv = (await import('iconv-lite')).default } catch { /* 尝试失败 */ }
}

/** Byte-order marks this module recognises, keyed by encoding label. */
export const BOMS = Object.freeze({
  'utf-8': Uint8Array.of(0xEF, 0xBB, 0xBF),
  'utf-16le': Uint8Array.of(0xFF, 0xFE),
  'utf-16be': Uint8Array.of(0xFE, 0xFF),
})

/** Legacy encodings tried, in order, when a file is not valid UTF-8. */
export const DEFAULT_CANDIDATES = Object.freeze(['gbk', 'big5', 'shift_jis', 'euc-kr'])

/** Every label the tools accept for an explicit `encoding` argument. */
export const SUPPORTED_ENCODINGS = Object.freeze([
  'utf-8', 'gbk', 'gb18030', 'big5', 'shift_jis', 'euc-jp', 'euc-kr', 'utf-16le', 'utf-16be',
])

/** Human-readable names used in tool output. */
const DISPLAY = {
  'utf-8': 'UTF-8',
  gbk: 'GBK',
  gb18030: 'GB18030',
  big5: 'Big5',
  shift_jis: 'Shift_JIS',
  'euc-jp': 'EUC-JP',
  'euc-kr': 'EUC-KR',
  'utf-16le': 'UTF-16LE',
  'utf-16be': 'UTF-16BE',
}

const COMMON_HANS = new Set([...'的一是不了人我在有他这中大来上国个到说们为子和你地出道也时年得就那要下以生会自着去之过家学对可她里后小么心多天而能好都然没日于起还发成事只作当想看文无开手十用主行方又如前所本见经头面公同三已老从动两长知民样现分将外但身些与高意进把法此实回二理美点月明其种声全工己话儿者向情部正名定女问力机给等几很业最间新什打便位因重被走电四第门相次东政海口使教西再平真听世气信北少关并内加化由却代军产入先山五太水万市眼体别处总才场师书比住员九笑性通目华报立马命张活难神数件安表原车白应路期叫死常提感金何更反合放做系计或司利受光王果亲界及今京务制解各任至清物台象记边共风战干接它许八特觉望直服毛林题建南度统色字请交爱让认算论百吃义科怎元社术结六功指思非流每青管夫连远资队跟带花快条院变联言权往展该领传近留红治决周保达办运武半候七必城父强步完革深区即求品士转量空甚众技轻程告江语英基派满式李息写呢识极令黄德收脸钱党倒未持音跑投类般数据文件配置函数参数返回错误错误值输入输出读取写入删除修改添加获取设置初始化注释测试调用接口用户系统服务模块版本'])
const COMMON_HANT = new Set([...'的一是不了人我在有他這中大來上國個到說們為子和你地出道也時年得就那要下以生會自著去之過家學對可她裡後小麼心多天而能好都然沒日於起還發成事只作當想看文無開手十用主行方又如前所本見經頭面公同三已老從動兩長知民樣現分將外但身些與高意進把法此實回二理美點月明其種聲全工己話兒者向情部正名定女問力機給等幾很業最間新什打便位因重被走電四第門相次東政海口使教西再平真聽世氣信北少關並內加化由卻代軍產入先山五太水萬市眼體別處總才場師書比住員九笑性通目華報立馬命張活難神數件安表原車白應路期叫死常提感金何更反合放做系計或司利受光王果親界及今京務制解各任至清物臺象記邊共風戰乾接它許八特覺望直服毛林題建南度統色字請交愛讓認算論百吃義科怎元社術結六功指思非流每青管夫連遠資隊跟帶花快條院變聯言權往展該領傳近留紅治決周保達辦運武半候七必城父強步完革深區即求品士轉量空甚眾技輕程告江語英基派滿式李息寫呢識極令黃德收臉錢黨倒未持音跑投類般資料檔案設定函式參數回傳錯誤輸入輸出讀取寫入刪除修改新增取得設置初始化註解測試呼叫介面使用者系統服務模組版本'])
const isKana = (cp) => cp >= 0x3040 && cp <= 0x30FF
const isHangul = (cp) => (cp >= 0xAC00 && cp <= 0xD7A3) || (cp >= 0x3130 && cp <= 0x318F)
const isCjk = (cp) => cp >= 0x4E00 && cp <= 0x9FFF

export function displayName(encoding) {
  return DISPLAY[encoding] ?? encoding.toUpperCase()
}

export function normalizeLabel(label) {
  const key = String(label).trim().toLowerCase().replace(/[\s_]+/g, '_')
  const aliases = {
    utf8: 'utf-8', 'utf-8': 'utf-8', utf_8: 'utf-8', 'utf-8-bom': 'utf-8', utf8bom: 'utf-8',
    gbk: 'gbk', cp936: 'gbk', 'windows-936': 'gbk', gb2312: 'gbk', 'gb-2312': 'gbk',
    gb18030: 'gb18030', 'gb-18030': 'gb18030',
    big5: 'big5', 'big-5': 'big5', cp950: 'big5', 'big5-hkscs': 'big5',
    shift_jis: 'shift_jis', 'shift-jis': 'shift_jis', sjis: 'shift_jis', cp932: 'shift_jis', 'windows-31j': 'shift_jis',
    'euc-jp': 'euc-jp', eucjp: 'euc-jp', euc_jp: 'euc-jp',
    'euc-kr': 'euc-kr', euckr: 'euc-kr', euc_kr: 'euc-kr', cp949: 'euc-kr', uhc: 'euc-kr',
    'utf-16le': 'utf-16le', utf16le: 'utf-16le', utf_16le: 'utf-16le', 'utf-16': 'utf-16le', utf16: 'utf-16le', ucs2: 'utf-16le',
    'utf-16be': 'utf-16be', utf16be: 'utf-16be', utf_16be: 'utf-16be',
  }
  return aliases[key]
}

function startsWith(bytes, prefix) {
  if (bytes.length < prefix.length) return false
  for (let i = 0; i < prefix.length; i++) if (bytes[i] !== prefix[i]) return false
  return true
}

function isValidUtf8(bytes) {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    return true
  } catch {
    return false
  }
}

function sniffUtf16(bytes) {
  const n = Math.min(bytes.length - (bytes.length % 2), 4096)
  if (n < 4) return undefined
  let evenNul = 0
  let oddNul = 0
  for (let i = 0; i < n; i += 2) {
    if (bytes[i] === 0) evenNul++
    if (bytes[i + 1] === 0) oddNul++
  }
  const pairs = n / 2
  const le = oddNul / pairs > 0.3 && evenNul / pairs < 0.05
  const be = evenNul / pairs > 0.3 && oddNul / pairs < 0.05
  if (!le && !be) return undefined
  const printable = (b) => b === 0x09 || b === 0x0A || b === 0x0D || (b >= 0x20 && b <= 0x7E)
  let ascii = 0
  let ok = 0
  for (let i = 0; i < n; i += 2) {
    const [hi, lo] = le ? [bytes[i + 1], bytes[i]] : [bytes[i], bytes[i + 1]]
    if (hi !== 0) continue
    ascii++
    if (printable(lo)) ok++
  }
  if (ascii === 0 || ok / ascii < 0.95) return undefined
  return le ? 'utf-16le' : 'utf-16be'
}

function plausibility(text, encoding) {
  let replacement = 0
  let nonAscii = 0
  let hits = 0
  for (const ch of text) {
    const cp = ch.codePointAt(0)
    if (cp < 0x80) continue
    nonAscii++
    if (cp === 0xFFFD) { replacement++; continue }
    if (encoding === 'gbk' || encoding === 'gb18030') { if (COMMON_HANS.has(ch)) hits++ }
    else if (encoding === 'big5') { if (COMMON_HANT.has(ch)) hits++ }
    else if (encoding === 'shift_jis' || encoding === 'euc-jp') { if (isKana(cp) || COMMON_HANS.has(ch) || COMMON_HANT.has(ch)) hits++ }
    else if (encoding === 'euc-kr') { if (isHangul(cp)) hits++ }
  }
  if (nonAscii === 0) return 0
  return hits / nonAscii - (replacement / nonAscii) * 10
}

export function sniffEncoding(bytes, options = {}) {
  const candidates = options.candidates?.length ? options.candidates : DEFAULT_CANDIDATES
  for (const [encoding, bom] of Object.entries(BOMS)) {
    if (startsWith(bytes, bom)) return { encoding, bom: true, confidence: 'certain', binary: false }
  }
  const utf16 = sniffUtf16(bytes)
  if (utf16) return { encoding: utf16, bom: false, confidence: 'high', binary: false }
  if (bytes.subarray(0, 8192).includes(0)) return { encoding: 'utf-8', bom: false, confidence: 'low', binary: true }
  if (isValidUtf8(bytes)) return { encoding: 'utf-8', bom: false, confidence: 'certain', binary: false }
  let best = { encoding: candidates[0], score: -Infinity }
  for (const candidate of candidates) {
    const label = normalizeLabel(candidate)
    if (!label || label === 'utf-8' || label.startsWith('utf-16')) continue
    const score = plausibility(iconv.decode(Buffer.from(bytes), label, { stripBOM: false }), label)
    if (score > best.score) best = { encoding: label, score }
  }
  if (best.encoding === 'gbk' && iconv.decode(Buffer.from(bytes), 'gbk').includes('\uFFFD')
    && !iconv.decode(Buffer.from(bytes), 'gb18030').includes('\uFFFD')) {
    best = { encoding: 'gb18030', score: best.score }
  }
  return { encoding: best.encoding, bom: false, confidence: best.score >= 0.25 ? 'high' : 'low', binary: false }
}

export function decodeBytes(bytes, info) {
  const bom = BOMS[info.encoding]
  const body = info.bom && bom && startsWith(bytes, bom) ? bytes.subarray(bom.length) : bytes
  if (info.encoding === 'utf-8') return new TextDecoder('utf-8', { ignoreBOM: true }).decode(body)
  return iconv.decode(Buffer.from(body), info.encoding, { stripBOM: false })
}

export class UnrepresentableError extends Error {
  constructor(encoding, characters) {
    const shown = characters.map(ch => `"${ch}" (U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')})`).join(', ')
    super(`${displayName(encoding)} cannot store ${shown}; rewrite them with characters ${displayName(encoding)} supports, or pass encoding: "gb18030"/"utf-8" to convert the file deliberately`)
    this.name = 'UnrepresentableError'
    this.code = 'ENCODING_UNREPRESENTABLE'
    this.encoding = encoding
    this.characters = characters
  }
}

export function encodeText(text, info) {
  let body
  if (info.encoding === 'utf-8') {
    body = new TextEncoder().encode(text)
  } else {
    body = iconv.encode(text, info.encoding, { addBOM: false })
    if (iconv.decode(body, info.encoding, { stripBOM: false }) !== text) {
      const bad = []
      for (const ch of new Set(text)) {
        if (iconv.decode(iconv.encode(ch, info.encoding), info.encoding) !== ch) bad.push(ch)
        if (bad.length >= 5) break
      }
      throw new UnrepresentableError(info.encoding, bad)
    }
  }
  const bom = info.bom ? BOMS[info.encoding] : undefined
  if (!bom) return body
  const out = new Uint8Array(bom.length + body.length)
  out.set(bom, 0)
  out.set(body, bom.length)
  return out
}

export function detectLineEndings(text) {
  const sample = text.length > 65536 ? text.slice(0, 65536) : text
  const crlf = sample.split('\r\n').length - 1
  const lf = sample.split('\n').length - 1 - crlf
  return crlf > lf ? 'CRLF' : 'LF'
}

export function toLf(text) {
  return text.replaceAll('\r\n', '\n')
}

export function applyLineEndings(text, style) {
  const lf = toLf(text)
  return style === 'CRLF' ? lf.replaceAll('\n', '\r\n') : lf
}

export function replaceLiteral(content, oldString, newString, replaceAll) {
  const needle = toLf(oldString)
  const replacement = toLf(newString)
  if (needle.length === 0) throw new Error('old_string must not be empty')
  let count = 0
  for (let at = content.indexOf(needle); at !== -1; at = content.indexOf(needle, at + needle.length)) count++
  if (count === 0) throw Object.assign(new Error('old_string was not found in the file'), { code: 'EDIT_NOT_FOUND' })
  if (count > 1 && !replaceAll) {
    throw Object.assign(new Error(`old_string matches ${count} places; add surrounding context or set replace_all: true`), { code: 'AMBIGUOUS_EDIT' })
  }
  return { content: content.split(needle).join(replacement), replacements: count }
}

export { isCjk }
