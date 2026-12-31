# StickerForge 表情包工坊

跨平台表情包互导与管理工具：把微信、QQ、Telegram、Discord 的表情包统一导入到本地库，分类打标签，一键转换成目标平台需要的格式和尺寸，再导出到对应目录。

![表情包库](docs/screenshot-library.jpg)

![表情详情](docs/screenshot-detail.jpg)

## v1.1.0 优化内容

> v1.0.0 只是一个能编译的骨架：导入把 base64 当文件路径传、导出只返回路径不写文件、动图转换会丢帧、窗口按钮无效、设置页是摆设。v1.1.0 把整条链路补全并打磨成可直接安装使用的桌面软件。

### 修复的核心问题

- **导入链路重写**：按平台适配器扫描文件/文件夹 → 读取文件头识别真实格式 → SHA-256 去重 → 原样保留原始文件字节（不二次压缩、不丢动画）→ 生成 320px 缩略图 → 写入 SQLite。
- **导出真正落盘**：按平台规格转换并写入目标目录，自动处理重名、文件大小超限时自动降质量/降分辨率。
- **动图不再变静图**：GIF、动态 WebP、APNG 均可完整解码全部帧并重新编码；动态 WebP 使用 sharp 多页合成，APNG 使用内置纯 JS 封装器生成。
- **格式识别修正**：正确区分 PNG / APNG（检查 `acTL` 块）、WebP（校验 `RIFF....WEBP`）、AVIF、WebM、TGS 等。
- **数据持久化**：sql.js 导出改为「先写临时文件再原子替换」，退出前落盘，避免数据库损坏。
- **自定义协议安全**：`sticker://` 注册为特权协议，只允许按 id 读取库内文件，渲染进程无法借此读取任意路径。
- **窗口控制补全**：无边框标题栏的最小化 / 最大化（含双击）/ 关闭按钮真正可用，并同步最大化图标状态。

### 新增 / 完善的功能

- **导入**
  - 支持选择多个图片文件、整个文件夹，或直接把图片/文件夹拖进窗口。
  - 平台适配器：通用、微信（自动识别 `WeChat Files` / `xwechat_files` 下的 `CustomEmoticons`）、QQ（`CustomFace`、NT 版表情目录）、Telegram（解析 `emoji__author.webp` 文件名中的 emoji）、Discord。
  - 微信 / QQ 支持「自动查找本机目录」，导入时实时进度、可取消，结束后汇总成功 / 重复 / 不支持 / 失败数量与原因。
  - 重复表情按文件哈希自动跳过。
- **表情包库**
  - 网格 / 列表双视图，悬停显示勾选框，卡片显示格式、大小、动图标记。
  - 按名称 / 标签 / emoji 搜索，按格式、动图/静态、标签筛选，滚动自动加载更多，全选 / 反选。
  - 详情弹窗：原图动图实时预览、修改名称、设置标签（可直接输入新标签）、加入多个合集、复制图片到剪贴板、另存为、打开文件位置、删除（同时清理磁盘文件）。
- **合集管理**
  - 支持多级合集（新建子合集、重命名、上级合集调整），删除合集时级联清理子合集但不删除表情包。
  - 侧边栏显示合集快捷入口；在合集内可批量移出表情包。
- **格式转换**
  - 支持 GIF / WebP / APNG / PNG / JPEG 互转，可设质量、最大宽高、是否保留动画，批量转换并展示前后体积与输出位置。
- **平台导出规格**

  | 方案 | 动图处理 | 静态处理 | 尺寸 / 体积限制 |
  | --- | --- | --- | --- |
  | 通用原图 | 原样复制 | 原样复制 | 无 |
  | 微信 / QQ 表情 | 转 GIF | 转 PNG | 无 |
  | Telegram 贴纸 | 取首帧转 WebP | 转 WebP | 512px，≤512KB |
  | Discord 贴纸 | 转 APNG | 转 PNG | 320px，≤512KB |

  > 说明：Telegram 的**动态**贴纸官方要求 VP9 编码的 `.webm` 视频，本工具离线环境未内置视频编码器，因此动态表情导出为 512px 静态 WebP（取首帧），可直接作为 Telegram 静态贴纸使用。`.tgs` / `.webm` 输入文件会被识别但跳过。

- **体验与工程**
  - 全新 UI：品牌标题栏、侧边栏合集入口、状态栏实时统计（总数 / 动图数 / 占用空间）、空状态引导、拖拽遮罩。
  - 设置页真正生效：默认导入平台、默认导出方案、默认导出目录、WebP/JPEG 质量，并展示数据目录与库统计。
  - 单实例运行、外链用系统浏览器打开、阻止页面内跳转。
  - `vitest` 单元/集成测试 14 项（格式识别、GIF/WebP/APNG 编解码往返、缩放、导入管线、服务层端到端），`npm run typecheck` 主进程与渲染进程零错误。
  - 应用图标（`resources/icon.png`）由 `scripts/make-icon.cjs` 生成；electron-builder 打包 Windows 安装版 + 免安装便携版。

## 安装使用

在 [Releases](../../releases) 下载：

- `StickerForge-1.1.0-Setup.exe`：Windows 安装版（可选安装目录，创建桌面和开始菜单快捷方式）。
- `StickerForge-1.1.0-Portable.exe`：免安装便携版，双击即用。

系统要求：Windows 10/11 x64。

数据默认保存在 `%APPDATA%/stickerforge/stickerforge`（数据库 `stickers.db`、原文件 `files/`、缩略图 `thumbnails/`、默认导出目录 `exports/`），全部在本机，不联网、不上传。

## 开发

```bash
npm install          # 安装依赖
npm run dev          # 开发模式（Vite + Electron）
npm run typecheck    # 类型检查
npm run test:run     # 运行测试
npm run build        # 构建主进程 / 预加载 / 渲染进程
npm run dist         # 打包 Windows 安装版与便携版到 release/
```

## 项目结构

```
src/
  main/                 主进程
    adapters/           平台适配器（通用 / 微信 / QQ / Telegram / Discord）
    db/                 sql.js 数据库、迁移、仓储
    ipc/                IPC 接口、sticker:// 协议、窗口控制
    processing/         格式识别、解码、编码（GIF/WebP/APNG/PNG/JPEG）、缩略图
    services/           导入、导出、转换、表情包、合集
    utils/              路径、哈希
  preload/              contextBridge 安全 API
  renderer/             React 18 + Ant Design 5 界面
  shared/               共享类型与常量
test/                   测试（vitest）
scripts/                开发脚本、图标生成
resources/              打包资源（应用图标）
```

## 已知限制

- APNG 导入时按静态图记录元数据（首帧预览），但原始文件完整保留，详情页可正常播放动画；再次导出时按动图处理取决于目标格式。
- `.tgs`（Lottie）与 `.webm`（视频贴纸）暂不支持解码转换，导入时会跳过并在结果中提示。
- 复制到剪贴板为静态首帧（Windows 剪贴板对动态图支持有限）；动态表情建议用「另存为」或直接拖拽导出文件。
