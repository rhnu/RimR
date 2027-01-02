# 开发说明

## 本地开发

使用 Node.js 24 或以上、`package.json` 指定的 pnpm，以及稳定版 Rust。桌面运行还需要对应平台的 Tauri 系统依赖；Windows 是主要开发与支持环境。

从仓库根目录执行：

```powershell
pnpm install --frozen-lockfile
pnpm tauri dev
```

`pnpm dev` 单独启动前端开发服务器。`pnpm build` 检查并构建前端；`pnpm build:assets` 仅构建资源，供已完成类型检查的流水线使用。`pnpm build:bin` 构建本地桌面可执行文件，`pnpm bundle` 构建当前平台的安装包。

桌面开发和打包入口会按目标平台构建 Steam 辅助程序，将它放在 RimR 可执行文件旁。修改辅助程序后需要重新执行 `pnpm tauri dev`。Steam 操作使用配置的 RimWorld 安装目录中的运行库。

Windows 发布版（MSVC）直接启动安装目录中的辅助程序。[启动代码](../modules/rimr-app/src/workshop_runtime.rs)通过子进程环境变量 `RIMR_STEAM_LIBRARY` 传入 DLL 绝对路径。[延迟加载](../modules/rimr-steam-native/build.rs)让[辅助程序入口](../modules/rimr-steam-native/src/main.rs)可以先关闭该子进程的系统错误弹窗，再[加载运行库](../modules/rimr-steam-native/src/session/windows.rs)并检查所需入口。实际 App ID 由同一份 DLL 的 SteamUtils v010 或 v011 提供。更新 Steamworks 调用时同步核对所需入口。

其他构建仍在临时目录中将辅助程序与游戏运行库放在一起。Linux 包中的辅助程序使用 gzip 压缩。

macOS 发布签名沿用现有 Apple 签名凭据。Steam 辅助程序单独签名，并获得加载游戏所带 Valve 动态库所需的权限。

## 版本与发布

应用版本只在根 `Cargo.toml` 的 `workspace.package.version` 定义。Rust 成员继承它，Tauri 配置不再单独声明版本，前端通过 Tauri API 读取实际运行版本。不要给 private 的 Node 包添加应用版本，也不要从 tag 覆盖构建版本。

开发期间，将用户可见的变化写到[英文更新日志](../CHANGELOG.md)和[简体中文更新日志](../CHANGELOG.zh-CN.md)的 `## Unreleased` 下。每项用一条简短的列表说明，便于在 GitHub 和应用内阅读。

准备发版时，将两份日志的本次条目分别移到对应的二级版本标题下，例如 `## 0.5.0`，保留 `Unreleased` 供后续开发使用。标题使用完整 Cargo 版本，预发布也有独立条目，例如 `## 0.5.0-rc.1`。更新根 `Cargo.toml` 的版本后运行 `cargo update --workspace`，将更新日志、版本和 `Cargo.lock` 一起合并到 main。

在需要发布的那次提交上手动创建带注释的 tag，并单独推送该 tag。例如发布 0.5.0 时执行以下命令。

```powershell
git tag -a v0.5.0 -m "RimR v0.5.0"
git push origin v0.5.0
```

发布版本按 SemVer 递增。安装器要求三个数字分量各不超过 65535，版本省略 build metadata，预发布标识内部不能带连字符，以兼容 RPM。

推送 `v<semver>` tag 触发发布。CI 核对 tag 指向 main 历史中的提交、tag 与该提交的 Cargo 版本一致，并在构建前读取对应版本的非空更新条目。重试同一版本时，可在 CI 的手动入口选择 main 并填入已有 tag。检查、构建和读取更新日志始终使用 tag 指向的提交。

GitHub Release 在 `Changelog` 下显示英文和简体中文条目，`Installer signatures` 与其同级。应用更新清单 `latest.json` 的 `notesByLocale` 提供 `en` 和 `zh-CN`，`notes` 使用英文作为兼容和缺译时的默认正文。重试草稿时从 tag 中的更新日志重新生成正文和清单。

Windows x86_64 发布 NSIS 安装程序，Linux x86_64 发布 AppImage、deb 和 rpm，macOS arm64 发布 DMG 与应用更新归档。全部产物验证提交、版本、架构、类型、SHA256 及 Tauri 更新签名后才公开 Release；失败保留草稿，重试可补齐草稿，已经公开的版本拒绝覆盖。校验文件为 `SHA256SUMS`，更新清单为 `latest.json`。稳定版更新端点固定为 `https://github.com/rhnu/rimr/releases/latest/download/latest.json`；预发布不替换稳定更新源。

预发布的程序仍保留完整 SemVer，原生安装器元数据从它派生。例如 `0.3.0-rc.1` 的 deb 版本为 `0.3.0~rc.1`，RPM 为版本 `0.3.0`、release `0.rc.1`，使正式版能够正常升级覆盖 rc；macOS 安装包使用数字版本 `0.3.0`。这些值只在打包时生成，不另建版本定义或重编译程序。

当前 Windows 安装包未配置证书签名。macOS 可通过仓库 secrets 配置 `APPLE_CERTIFICATE`、`APPLE_CERTIFICATE_PASSWORD`、`APPLE_SIGNING_IDENTITY`，并使用 `APPLE_ID`、`APPLE_PASSWORD`、`APPLE_TEAM_ID` 公证；未配置时按未签名或临时签名分发，Release 会列出实际签名状态。缺少签名的包可能需要系统额外确认。

### 更新签名

Tauri 更新签名与操作系统证书签名独立。`tauri.conf.json` 内置公钥，启用更新产物和 `requireSignedVersion`；客户端在安装前验证更新包及签名所绑定的版本。Windows 使用 NSIS，macOS 使用 `.app.tar.gz`，Linux 应用内安装使用 AppImage；deb/rpm 在界面中保持手动下载更新。

本机私钥为 `.secrets/rimr-updater.key`，密码为 `.secrets/rimr-updater.password`，公钥副本为 `.secrets/rimr-updater.key.pub`。整个目录被 Git 忽略，私钥与密码应另行安全备份；不要重新生成密钥覆盖已有文件，否则已安装版本无法验证后续更新。本地 `pnpm bundle` 在没有签名环境变量时读取这些文件。

CI 使用仓库 Secrets `TAURI_SIGNING_PRIVATE_KEY` 和 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`，缺少私钥时构建失败。私钥内容与密码不能写入工作流、日志或提交。环境变量可覆盖本机文件，例如：

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = (Resolve-Path .secrets/rimr-updater.key).Path
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = Get-Content -Raw .secrets/rimr-updater.password
pnpm bundle
```

构建和发布脚本使用官方 Tauri signer 生成签名，并通过 `@kaito-tokyo/minisign-verify` 验证文件签名、可信注释及版本。预发布的原生包元数据调整完成后，按应用完整 SemVer 重新签名，避免签名引用修改前的内容或仅有数字的安装器版本。

PR 和 main 推送按变更范围并行检查，发布 tag 运行完整检查。main 更新 Cargo 缓存，PR 和 tag 构建可读取 main 的缓存。前端资源受 Tauri 平台环境影响，各平台打包时分别构建，不跨平台复用 `dist`。

## Rust 边界

应用用例、会话管理、启动流程、当前存储和文件来源适配器集中在 `rimr-app`。`rimr-core` 保持领域、规则和 RimWorld 格式处理的纯逻辑；不要因“复用”把文件系统或宿主状态重新放回 core。

`rimr-bindings` 只定义传输 DTO 并生成 TypeScript。领域类型与存储类型独立定义，在 IPC 边界转换；不要让 core 反向依赖 bindings，也不要把 DTO 直接作为仓储模型。Tauri 命令只转交应用用例并处理宿主边界，插件注册留在桌面宿主。

[扫描模组](../modules/rimr-app/src/services/scan.rs)时，[文件来源](../modules/rimr-app/src/source.rs)查询当前账户的工坊订阅顺序。退订从[桌面命令](../app/src-tauri/src/commands/mods.rs)进入[应用用例](../modules/rimr-app/src/state/workshop.rs)，按来源解析工坊条目。两者都通过[进程通信](../modules/rimr-app/src/workshop.rs)和 [rimr-steam 协议](../modules/rimr-steam/src/native.rs)传递请求与结果。[rimr-steam-native](../modules/rimr-steam-native/src/session.rs)负责登录会话、Steamworks 调用及其回调。独立进程把 Steam App ID 环境变量和原生运行库的生命周期限定在一次请求内，主程序可在超时时终止它并保留已确认的结果。

扫描期间持有工作区操作锁，因此查询订阅顺序最多等待 2 秒。查询失败时记录原因并按本机文件继续扫描，保留可能的工坊副本。只有 Steam 成功返回空列表才表示没有对应订阅。用户发起的退订单独等待逐项确认。

内部错误保留类型、操作上下文和 `source` 原因链；到宿主边界才转换为稳定 IPC 错误码。最终失败由处理边界记录一次，其他层补充上下文并传播。日志由桌面入口统一初始化，应用用例使用 tracing span 关联操作；普通取消和非阻断诊断不应当作重复错误记录。

调整 DTO 后执行 `pnpm bindings`，提交生成结果。`pnpm bindings:check` 检查生成内容是否一致；不要手工修补 `app/src/commands/generated/types.ts`。

## 存储与启动约束

桌面主窗口创建时保持隐藏。[Tauri 入口](../app/src-tauri/src/lib.rs)按系统主题设置背景后显示窗口，窗口状态插件负责恢复几何位置和大小。[启动 HTML](../app/index.html)在 React 接管前使用同一组背景色。

[启动](../modules/rimr-app/src/bootstrap.rs)与[切换数据目录](../modules/rimr-app/src/state.rs)先调用[数据库准备流程](../modules/rimr-app/src/storage/schema.rs)。配置文件独立记录数据目录。配置 v1 允许从 0.5.4 的 JSON 库首次转换，v2 要求已配置的数据库存在。启动成功后才更新配置。切换目录先准备目标库，不会把原库复制过去。

SQLite 随程序编译。库用 `application_id` 区分文件类型，`rusqlite_migration` 独占 `user_version`。从[初始结构](../modules/rimr-app/src/storage/migrations/0001_initial.sql)开始，每次变更新增一个按序编号的 SQL 文件，并在 `schema.rs` 的 `STEPS` 末尾注册。已发布的迁移不改写、不调序。每个连接开启外键。已有库升级前使用 SQLite 备份接口保留原库，迁移出错、库损坏或版本过高时停止打开。

[仓储](../modules/rimr-app/src/storage.rs)只处理准备好的当前结构。写事务在检查修订号前取得写锁。保存列表只替换该列表的条目，设置按变化的记录写入。读取、校验和写入不能跨越异步文件操作。版本化文件的解码和转换留在[交换格式](../modules/rimr-app/src/portable.rs)或[首次快照转换](../modules/rimr-app/src/storage/snapshot.rs)中，业务用例不判断文件版本。数据库结构、路径配置、各类交换格式、程序发布版本和编辑修订号分别演进。

`entries` 是列表结构与顺序的唯一事实。`activeMods` 必须派生；不能为修复不一致而在多个层分别维护两份数组。`ModListId`、`EntryId`、`TagId` 是独立 UUID v4 强类型，不能从名称或 package ID 派生。迁移和导入分配新身份时要同时维护全部引用。

逻辑 package ID 关联依赖、共享别名和标签。列表条目、同步和 Apply 使用游戏加载标识。文件操作通过 source 定位具体安装副本。扫描接收显式目标游戏版本，由 [Rust 模组目录](../modules/rimr-core/src/domain/catalog.rs) 解析来源并通过生成绑定提供给前端。

## 前端状态归属

前端使用 React、TypeScript、TanStack Query／Router、Zustand、Tailwind、Radix 与 dnd-kit。`app` 组装启动、路由与全局操作。`commands` 封装 IPC 和桌面插件。`queries` 持有服务数据，并负责请求、缓存和失效。`features` 组织具体用例，把视图所需的数据和动作传给布局与展示组件。`components` 提供共享组件及其自身的交互。

| 数据                             | 唯一归属                            |
| -------------------------------- | ----------------------------------- |
| 配置、库、扫描结果和日志         | Query                               |
| 主题、语言和列表搜索模式         | `stores` 中的 Zustand persist store |
| 跨页排序草稿、对话框和操作意图   | `stores` 中的会话 store             |
| 设置路径草稿                     | 初始设置和设置共用的路径编辑会话    |
| 选择、搜索词、排序选项和拖放反馈 | 排序工作区内的交互状态              |
| 纯业务规则、转换和选择器         | `domain` 或对应功能的纯逻辑 `model` |

前端源文件统一使用 kebab-case，例如 `order-page.tsx`、`use-order-data.ts` 和 `order-draft-store.ts`。组件符号保持 PascalCase，函数与变量保持 camelCase；文件名不沿用组件符号的大小写。

草稿是独立的编辑会话，保留基线 revision；它不是将 Query 数据持续镜像一遍。不要用 effect 在 `useState`、store 与 Query 间相互同步。本机界面偏好由前端独立管理。

保存列表或重命名成功后，[列表写入](../app/src/queries/library.ts)先用返回版本更新对应的编辑会话，再发布库缓存。保存期间继续编辑的内容保留在草稿里。重命名时，基于旧版本的草稿仍会保留冲突状态。

用有区分标记的类型表达加载、成功、失败和编辑状态，避免多个布尔值组成不可能状态。请求结果绑定对应 revision 或 generation；列表切换、重扫或新的保存发生后，旧响应不能覆盖当前草稿、目录或验证结果。缓存失效应与真正受影响的数据一致。

缓存刷新推进工作区代际，保留当前排序草稿。路径配置实际变化时，结束旧的排序编辑会话。跨页的存档导入必须核对发起时的工作区代际和列表 ID。见[工作区失效处理](../app/src/queries/workspace.ts)和[跨页排序意图](../app/src/stores/order-command-store.ts)。

排序页面负责读取数据和初始化草稿，工作区连接编辑、诊断、选择与拖放，视图按面板消费所需状态。见[排序入口](../app/src/features/order/order-page.tsx)和[排序工作区](../app/src/features/order/workspace/order-workspace.tsx)。路径编辑会话仅记录改过的字段，自动检测和保存共享写入状态。见[路径编辑](../app/src/features/settings/path-settings-provider.tsx)和[配置查询](../app/src/queries/config.ts)。

## 跨层行为保证

- Save 只保存 RimR 列表；Apply 仅显式写 `ModsConfig.xml`，接受 dirty draft，并且不隐式 Save。
- 同步与导入不直接写游戏；预览和确认使用同一份草稿与解析结果，避免预览后应用另一版本。
- 应用时按原位置展开分组中的 active 子项，忽略分隔线与未启用项。跳过缺失模组必须报告；诊断本身不阻断操作。
- 写游戏配置时保留与顺序无关的游戏版本和已知 DLC 信息。存档读取支持普通 XML、gzip、zstd，仅提取模组 ID，不改存档。
- 英语和简体中文必须同时维护。界面布局与行为遵守 [界面规范](ui-style.md)。

## 测试取舍

测试重点是能改变用户结果的纯逻辑与真实边界：条目展开、身份与引用、同步结构、规则诊断、格式读取、迁移完整性、过期保存拒绝及写入失败恢复。使用可控输入验证不变量，不依赖真实用户模组目录。

重构时删除已失效、重复、只锁定旧 API 或实现细节的测试，保留仍有效的行为保证。不要为每个组件、转发函数或目录结构机械新增测试，也不要用测试数量代替风险判断。

## 质量检查

日常按改动范围选择检查，覆盖受影响的模块、调用方和依赖。只读调查无需运行项目检查。仅修改 Markdown 时只检查改动的文档。

前端按需检查格式、lint、类型和相关单元测试。可向 `pnpm test` 传入测试文件路径。以下命令覆盖整个前端。

```powershell
pnpm fmt:check
pnpm lint
pnpm typecheck
pnpm test
```

Rust 局部改动可用 `cargo check -p <包名> --locked` 和 `cargo test -p <包名> --locked --lib <测试名过滤词>`，并按影响范围执行 Rusteward 格式和 lint 检查。跨包改动需要检查整个 workspace 时使用以下命令。

```powershell
cargo check --workspace --locked
cargo dev format --check --diff --locked
cargo dev lint --locked
cargo test --workspace --locked
```

`cargo dev` 来自 Rusteward，开发环境需安装相应工具。Markdown 由项目配置下的 rumdl 检查；修改完成后对改动文件执行 `rumdl check --fix <文件...>`，再检查剩余诊断。`pnpm docs:check` 和 `pnpm docs:fix` 是仓库入口。

推送或发布前必须对待推送或发布的版本执行完整汇总检查。

```powershell
pnpm check
```

它按工作区脚本检查 CI 脚本单元测试、绑定、格式、lint、类型、前端构建与测试，以及 Rust 检查、格式、lint 和测试。修改 workflow 时还需运行 `actionlint`；CI 的仓库规范检查会安装并执行它。范围检查用于工作中的快速反馈，完整检查用于发现跨层遗漏；未执行或失败的部分应在交付中如实说明。
