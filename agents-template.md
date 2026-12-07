# QMT 量化策略工作区

本工作区用于 QMT（迅投 QMT / 极智灵）量化策略的编写。

> 注意：本文件（AGENTS.md）本身必须保存为 **UTF-8**，否则 DeepSeek Harness 无法正确读取。
> 下面的 GBK 约定针对的是本工作区的**业务代码和数据文件**。

## 文件编码约定（适用于策略代码与数据文件）

- 本工作区的策略代码（`.py`）与数据文件（`.csv` / `.txt` / `.json` 等）统一使用 **GBK 编码**（简体中文 Windows 的系统 ANSI 编码，代码页 936）。
- 用编辑器保存时，请确认编码显示为 **GBK** 或 **简体中文 (GBK)**，不要误存成 UTF-8。
- 混用编码会导致中文乱码（UTF-8 文件被按 GBK 读时出现乱码，反之亦然）。
- 在 Python 脚本中读写文本时，显式指定编码：`open(path, encoding="gbk")`；写文件时用 `open(path, "w", encoding="gbk")`。
- 例外：`AGENTS.md`、`.gitignore`、Markdown 文档等供人和 Harness 阅读的文件，保持 UTF-8。

### GBK 文件读写工具（必须使用）

**内置的 `read`/`write`/`edit` 工具只支持 UTF-8，不能读写 GBK 文件。** 当 `read` 工具报 `invalid UTF-8` 时，说明文件是 GBK 编码，**必须改用以下工具**：

- **`gbk_read`**：按原始编码读取非 UTF-8 文件。返回带行号的内容 + 编码/BOM/换行符信息。`read` 报 invalid UTF-8 时必须改用此工具。
- **`gbk_edit`**：按原编码修改文件（字面替换）。必须先用 `gbk_read` 读过才能编辑。保持原 GBK 编码、BOM、换行符不变。
- **`gbk_write`**：按 GBK 编码创建或全量替换文件。新建文件默认 GBK + CRLF。已有文件必须先用 `gbk_read` 读过。

**禁止用 shell 命令（cat/type/powershell）读写 GBK 文件**——会导致编码错误和权限问题。遇到 GBK 文件，一律走 `gbk_read` → `gbk_edit`/`gbk_write` 流程。

### 写 GBK 代码时的硬性要求

1. **`.py` 第一或第二行必须写** `# -*- coding: gbk -*-`，否则 QMT 里的 Python 3 读不了。
2. 代码中**不要用 emoji**（🌟 ✅ ❌ 等）和 GBK 无法表示的生僻字。
3. 如果工作区提供了编码转换脚本（如 `tools/convert_to_gbk.py`），**任何 `.py` / `.csv` / `.txt` / `.json` 文件写入或修改后都要跑一次**。

### 加密策略文件

工作区可能存在 QMT 加密的策略文件（文件列表里标「加密」徽标，内容为纯 ASCII 乱码、不含 Python 关键字）。这类文件 agent **无法读取也无法修改**——`read`、`grep`、`search`、`write`、`edit` 全部会被工作台拦截。

遇到"加密策略文件"相关错误时，**直接告知用户**：该文件是加密策略，需在 QMT 客户端中打开本地编辑模式后手动操作。不要尝试用其他工具绕过。

## 编码转换工具（如果工作区提供）

```powershell
# 写入后转成 GBK（幂等；.py 会自动同步 PEP 263 编码声明）
python tools/convert_to_gbk.py --to-gbk  <文件...>
python tools/convert_to_gbk.py --to-gbk --recursive <目录>

# 只检查不改写
python tools/convert_to_gbk.py --check --recursive <目录>

# 按 GBK 读出内容（避免乱码）
python tools/convert_to_gbk.py --show <文件...>
```


## 说明

- 策略在 QMT 客户端内运行，Python 版本由 QMT 提供（通常为 3.6~3.8），避免使用 3.9+ 语法特性（如 `dict | dict`、`list[str]` 类型注解）。
- 实盘下单前请先在模拟盘（回测 / 仿真交易）验证。

## 迅投 API 知识库

本工作区的 DSH 插件已注册迅投知识库 skill（`qmt-xt-*` 系列），涵盖：
- 函数索引（`qmt-xt-api`）：所有函数名列表，写策略前先加载
- 行情与系统接口（`qmt-xt-market`）：get_market_data_ex, subscribe_quote, get_trading_dates 等
- 交易接口（`qmt-xt-trade`）：passorder, get_trade_detail_data 等，及订单/成交/持仓字段结构和回调
- 基础约定与参考（`qmt-xt-base`）：枚举常量值、完整策略示例、常见问题

编写策略时，如需使用非策略编写规范 §11.1 核心白名单内的迅投接口，先加载 `qmt-xt-api` 索引确认函数存在，再加载对应详情 skill 确认函数签名和参数。

## 工作台权限

本目录已纳入 QMT 策略工作台管理。只有在面板中勾选为「可写」的文件才允许被 agent 修改，其余文件保持锁定。如果用户在面板中开启了「允许新建文件」，agent 可以新建当前不存在的文件；已存在但未勾选的文件仍然锁定。

### 写入未授权文件时的行为约定

- 如果你需要修改的文件**没有在工作台面板中勾选为「可写」**，**禁止自行尝试写入**。
- 你必须**先向用户说明情况**，明确告知：哪个文件需要修改、为什么要修改、修改什么内容。
- **等用户确认后**，由用户在 DeepSeek Harness 的「工作台」面板中勾选该文件为「可写」，你再进行修改。
- 在用户完成勾选之前，**不得对该文件执行任何写入操作**（包括但不限于 write、edit、apply_patch、shell 重定向）。
- 如果用户拒绝勾选，尊重用户的决定，不得绕过权限限制。

如需修改权限，请在 DeepSeek Harness 的「工作台」面板中调整勾选。
