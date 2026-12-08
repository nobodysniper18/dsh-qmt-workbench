# 🐟 dsh-qmt-workbench

> QMT 量化策略工作台 V1.0 —— 在 DeepSeek Harness 里为你的策略目录打造一个安全、可控的编写环境。

[![DSH Plugin](https://img.shields.io/badge/DSH-Plugin-blueviolet)](https://github.com/deepseek-ai/deepseek-harness)
[![Version](https://img.shields.io/badge/version-1.0-success)]()
[![License](https://img.shields.io/badge/license-MIT%20%2B%20Commercial-green)]()

### 🎬 点击下方图片观看演示视频

[![演示视频](./docs/软件界面截图/首页.png)](https://www.bilibili.com/video/BV18ZCFz1ECH/)

---

## ✨ 它能做什么

在 DSH 左侧栏加一个工作台入口，把你的 QMT 策略目录纳管起来：

- **文件级权限控制** — 勾选哪些文件允许 agent 修改，没勾的一律锁定
- **GBK 编码读写** — 内置 `gbk_read` / `gbk_edit` / `gbk_write` 工具，正确处理 GBK/GB18030/Big5/Shift_JIS 编码文件，保持原编码、BOM、换行符不变
- **加密文件保护** — 自动识别 QMT 加密策略文件，拦截读写，防止 agent 误操作
- **Git 自动存档** — 每次对话回合结束自动 `git add + commit`，支持回滚和撤销回滚
- **语法高亮预览** — 右侧栏文件预览支持 Python / Markdown 等语法高亮（Shiki），GBK 中文正确显示
- **策略规范注入** — 添加工作台时自动写入 `AGENTS.md`，内置 QMT 策略编写规范和迅投 API 知识库
- **三套主题** — 午夜星辰 / 石墨蓝调 / 翡青流金，随 DSH 主题切换

---

## 🖼️ 界面预览

**DSH 左侧栏 —— 一键进入工作台**

![首页](./docs/软件界面截图/首页.png)

> 安装后 DSH 左侧栏出现菱形图标，点击即可进入 QMT 策略工作台。

**工作台主面板 —— 策略目录一屏掌握**

![工作台主面板](./docs/软件界面截图/配置页.png)

> 左侧策略目录文件树，中间逐个勾选「可写」，右侧一屏汇总概览统计（可写文件 / 跟踪文件 / 工作台）、Git 存档历史与已加载技能。**哪些文件允许 AI 动手，你说了算。**

**对话中实时管控 —— 每一次改动都看得见**

![对话页](./docs/软件界面截图/对话页.png)

> agent 正在分析你的 QMT 策略，右侧栏同步展示可写文件列表、文件预览与 Git 改动记录。**改了什么、什么时候改的，随时一键回滚。**

---

## 🎯 解决什么问题

| 痛点 | 这个插件的做法 |
|---|---|
| 策略目录里几十个文件，agent 不能随便改 | 逐个勾选「可写」，**没勾的一律锁定** |
| GBK 文件用 `read` 报 `invalid UTF-8` | 自动切换到 `gbk_read`，中文正确显示 |
| 编码写回去变成乱码 | 先读后写 + SHA-256 校验，保持原编码/BOM/换行符 |
| 不知道 agent 改了什么 | Git 自动存档，右侧栏看 diff，支持回滚 |
| 加密策略被误读误写 | 自动识别 + 拦截，告知用户手动处理 |
| 编码规范靠嘴说 | `AGENTS.md` 自动注入，知识库按需加载 |

---

## 📦 安装

### 方式一：在对话中让大模型安装（推荐，最简单）

直接在 DSH 对话中发给大模型：

```
帮我安装 dsh-qmt-workbench 插件
```

大模型会自动执行安装命令。


### 方式二：从 npm 安装

```bash
dsh plugin --profile desktop add dsh-qmt-workbench
```

### 方式三：从 GitHub 安装

```bash
dsh plugin --profile desktop add https://github.com/nobodysniper18/dsh-qmt-workbench
```

### 方式四：本地安装

把整个文件夹拖给 DSH，说"帮我安装这个插件"，DSH 也会自动执行安装命令

重启 DSH，左侧栏出现菱形图标即安装成功。

### 方式五：从 DSH 插件市场安装

在 DSH 插件市场（Discover 标签页），点击右上角的添加插件，输入 "dsh-qmt-workbench"，点击安装。

---

## ☕ 请我喝杯咖啡

用心开发制作不易，如果这个插件帮到了你，欢迎请我喝杯咖啡：）

<img src="./docs/coffee-qr.png" width="240" alt="请我喝杯咖啡">

---

## 🚀 快速上手

1. **添加工作台** — 点击左侧栏菱形图标 → 「添加工作台」→ 选择你的 QMT 策略目录
2. **勾选可写文件** — 在文件列表里勾选允许 agent 修改的文件
3. **进入会话** — 点击「进入会话」，右侧栏自动打开工作台 Tab
4. **开始对话** — agent 在会话里读写文件，白名单外的写入会被自动拦截

---

## 🛡️ 写入守卫

插件注册了同步守卫（`ctx.tools.guard`），三层过滤：

```
agent 调 write/edit/apply_patch/shell
  → 白名单检查：目标文件在 allowed 里吗？
  → 编码检查：GBK 文件不能用 UTF-8 写入
  → 加密检查：加密 .py 文件拒绝读写
  → 通过 → 放行；未通过 → 拒绝并告知原因
```

- `.qmt-workbench.json` 不存在时**放行**（目录还没配置，不主动锁死）
- `allowNew` 开启时，允许新建尚不存在的文件
- Shell 命令的重定向目标也会检查

---

## 🔧 GBK 工具

| 工具 | 作用 | 关键约束 |
|---|---|---|
| `gbk_read` | 按原编码读取，返回带行号内容 + 编码/BOM/换行符 | 超过 8MB 拒绝 |
| `gbk_edit` | 字面替换后按原编码写回 | 必须先 `gbk_read`，且文件未变 |
| `gbk_write` | 创建或全量替换文件 | 已有文件保持原编码；新文件默认 GBK + CRLF |

GBK 无法表示的字符（emoji、生僻字）直接报错，**不写 `?`**。

---

## 📚 内置技能

| 技能 | 内容 |
|---|---|
| `qmt-strategy-spec` | QMT 策略编写规范 V1.3 |
| `qmt-xt-api` | 迅投 API 函数索引 |
| `qmt-xt-market` | 行情 + 系统 + 引用 + 绘图函数 |
| `qmt-xt-trade` | 交易 + 成交回报 + 数据结构 |
| `qmt-xt-base` | 枚举常量 + 完整示例 + 常见问题 |

---

## 🎨 界面

- **左侧栏**：菱形图标，悬停浮出工作台列表
- **主面板**：文件树 + 概览统计 + Git 历史 + 已加载技能
- **右侧栏 Tab**：可写文件列表 + 文件预览（语法高亮 + 搜索）+ Git 改动 diff
- **输入框卡片**：工作台信息 + 快捷导航
- **底部状态栏**：当前工作台 + 可写文件数

三套主题色随 DSH 切换，深色体系自洽，不依赖外部主题色。

---

## 📁 数据存储

| 数据 | 位置 | 说明 |
|---|---|---|
| 工作台列表 | `<DSH_PROFILE_DIR>/.qmt-workbench/state.json` | 插件自己的状态，不碰策略目录 |
| 可写文件白名单 | `<策略目录>/.qmt-workbench.json` | 跟着目录走，换机器也在 |
| 策略规则 | `<策略目录>/AGENTS.md` | 添加工作台时自动写入，已存在不覆盖 |
| Git 存档 | `<策略目录>/.git` | 每回合自动提交，提交信息为时间戳 |

---

## ⚙️ 技术细节

- **零构建步骤**：`client.js` 是单文件惰性 CJS 闭包，无 TypeScript 编译、无 webpack
- **零第三方前端依赖**：客户端只 `require('react')`，样式全部内联
- **Host 与 Client 通信**：同源 HTTP 路由 `/qmt-workbench/api/*`
- **iconv-lite**：通过 `createRequire` 从 profile 目录加载，加载失败降级不注册 GBK 工具
- **Python 3.6+ 兼容**：策略规范不使用 3.9+ 语法

---

## 📋 要求

- DeepSeek Harness ≥ 0.2.1
- Node.js（DSH 自带）
- Git（可选，没有的话 Git 功能静默跳过）
- Windows / macOS

---

## 🙏 致谢

本项目的 GBK 编码工具链（`gbk_read` / `gbk_edit` / `gbk_write`）基于以下开源项目改编：

- **[dsh-encoding-guard](https://github.com/qinghuidaqzp/dsh-encoding-guard)**（MIT，原作者 qinghuidaqzp）—— 编码探测、iconv-lite 编解码、BOM/CRLF 处理与原子写入的核心实现，源自其 `lib/encoding.js`、`lib/mojibake.js`、`lib/patch.js`。

其余依赖与资料来源：

- **[iconv-lite](https://github.com/ashtuchkin/iconv-lite)**（MIT，原作者 Andrey Sitnik）—— 唯一的运行时 npm 依赖，提供 GBK / GB18030 / Big5 / Shift_JIS 等编码的编解码能力。
- **DeepSeek Harness 内置 `@deepseek-ai/dsh-client-ui-primitives`（Shiki）**—— 文件预览的语法高亮，直接复用 DSH 随包提供的官方模块，未引入额外前端依赖。
- **[迅投官方 API 文档](https://dict.thinktrader.net/innerApi/)**—— 内置 `qmt-xt-*` 知识库（函数索引 / 行情 / 交易 / 数据结构 / 枚举 / 示例 / 常见问题）整理自官方文档，每个文件头部均标注了对应的原始页面地址。

---

## 📝 License

**MIT License + 商业使用附加条款**

个人学习、研究、非商业性质的使用与修改免费，无需授权；再分发需取得作者书面授权。

**若用于商业用途**（付费销售、SaaS 服务、企业内部部署、嵌入商业产品、二次开发后对外提供收费服务等），须**事先取得作者书面授权**。

商务授权与定制开发请联系作者：**QQ 798623**

完整条款见 [LICENSE](./LICENSE)。
