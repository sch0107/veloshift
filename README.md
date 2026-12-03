# VeloShift

**脱离 Zwift 订阅的独立室内骑行控制器（Web Bluetooth / PWA）**  
专为 **Wahoo KICKR CORE 2** + **Zwift Click (v1 / v2) & Zwift Cog v2** + **Garmin Edge** 混合工作流打造。

无需安装客户端，无需 Zwift 会员，打开浏览器即可直接使用 **Zwift Click 实体手柄虚拟变速（24 速 / 自定义虚拟套件）**、**一键无缝切换 ERG 恒功率 ↔ 虚拟变速**、**结构化功率课表** 与 **`.FIT` / `.TCX` 活动导出**。

---

## 为什么做 VeloShift？

购买带有 **Zwift Cog v2（单速 14T 飞轮）+ Zwift Click** 的 **Wahoo KICKR CORE 2** 后，一旦退订 Zwift，车友通常会立刻撞上三个痛点：

1. **物理单速无法变速**：实体飞轮只有 1 片齿，没有软件接管时无法在自由骑行或坡度模拟中换挡。
2. **Garmin Edge 无法直连 Zwift Click**：Zwift Click 使用私有 BLE 协议（非 ANT+ 电变协议），且 Garmin Connect IQ 存在 20 字节固定 MTU 与无法接管底层 FE-C 控制等限制，码表原生不支持虚拟变速与一键开关 ERG。
3. **纯码表跑课表难以自由切出 ERG**：Garmin Edge 原生没有一键暂停 ERG 的实体手边快捷方式，且课表进入下一分段时往往会强制覆盖手动阻力。

**VeloShift 的解法（黄金混合工作流）**：
- **VeloShift（浏览器 Web Bluetooth）**：直连 **KICKR CORE 2** 与 **Zwift Click v1/v2**，通过原生 ZVS (`0xFC82`) 或标准 FTMS 协议负责毫秒级虚拟变速、ERG 课表与手柄一键切换。
- **Garmin Edge（ANT+ 只读记录）**：关闭码表的 ANT+ FE-C 智能骑行台控制，仅以 **ANT+ 功率传感器 + 心率带** 只读记录并同步到 Garmin Connect，**零双端抢控冲突**，100% 原生保留 Garmin Firstbeat **训练状态 (Training Status)**、**VO2max** 与 **训练负荷 (Training Load)**。

---

## 快速开始 (Quick Start)

需要 **Node.js 18+**（推荐 20+）。

```bash
# 1. 安装依赖
npm install

# 2. 启动本地开发服务器（localhost 自动具备 Web Bluetooth 所需的 Secure Context）
npm run dev

# 3. 类型检查 + 生产构建
npm run build

# 4. 运行全部单元测试与零 Mock 全栈集成测试
npm test
```

### 零硬件立即体验：内置模拟器演示模式 (Simulator Mode)

即使手边暂时没有骑行台或手柄，也可以立刻完整体验所有功能：

1. 执行 `npm run dev` 并在浏览器打开本地地址（默认 `http://localhost:5173`）。
2. 点击顶部状态栏的 **「模拟器演示」** 按钮。
3. 系统会自动连接模拟的 **KICKR CORE 2 (`Native ZVS`)**、**Zwift Click v2 (`Click v2 右手柄`)** 与 **心率带 (HRM)**，并立即输出带飞轮惯性与心率滞后的实时物理遥测数据。
4. 直接点击屏幕上的 **虚拟 Zwift Click 按键面板**（`+` / `B` / `Z` / `Y` / `A`，或切到 Click v1 的 `+` / `−` / 组合键），即可实时测试虚拟换挡、无感 ERG 切换、课表暂停/恢复、按键学习向导、BLE 原始抓包和 `.fit`/`.tcx` 导出。

---

## 真实硬件连接指南 (Real Hardware Pairing Guide)

> **前置提醒**：使用 Web Bluetooth 时，**不要**在电脑或手机的系统蓝牙设置面板中配对 KICKR CORE 2 或 Zwift Click（若已配对请先「忘记设备」）；同时关闭后台的 Zwift / Wahoo Fitness App，避免抢占骑行台 BLE 控制通道。

### 1. 浏览器与平台兼容矩阵 (Browser Matrix)

Web Bluetooth 必须在 **HTTPS** 或 **`localhost`** 环境下运行。

| 平台 | 推荐浏览器 | 支持状态 | 注意事项 |
| :--- | :--- | :---: | :--- |
| **macOS** | Chrome 56+ / Edge 79+ | 完整支持 | 在「系统设置 → 隐私与安全性 → 蓝牙」中授予浏览器蓝牙权限；不支持 Safari / Firefox |
| **Windows 10/11** | Chrome 70+ / Edge 79+ | 完整支持 | 建议使用蓝牙 5.0+（Intel 网卡体验最佳）；若频繁断流请关闭 USB 选择性暂停 |
| **Android** | Chrome / Edge / Samsung Internet | 完整支持 | 需授予「附近设备」权限（Android ≤ 11 需开启位置服务）；骑行时保持亮屏（VeloShift 会自动申请 Screen Wake Lock） |
| **Linux** | Chrome / Edge / Chromium | 条件支持 | 需 BlueZ ≥ 5.41，并在 `chrome://flags` 中启用 `#enable-experimental-web-platform-features` |
| **iOS / iPadOS** | **Bluefy**（App Store 免费） | 兼容支持 | iOS 系统 Safari / Chrome 均受 WebKit 限制不支持 Web Bluetooth；在 Bluefy 中请**逐个依次连接**（先连完 KICKR CORE 2 再连 Zwift Click） |

---

### 2. Zwift Click v2「仅右手柄模式」避坑指南（永久绕过 60 秒断连！）

Wahoo KICKR CORE 2 套装附带的 **Zwift Click v2**（左右分体双手柄）在固件中存在一个安全机制：**左手柄（主控/桥接端）** 在非官方 Zwift 环境下连接约 **50–60 秒** 后会静默停止发送按键通知，除非每 24 小时打开一次官方 Zwift App 刷新会话令牌。

VeloShift 默认推荐并预置 **「Click v2 仅右手柄模式 (`click_v2_right_only`)」**，**彻底免装、免开 Zwift App**：

1. 配对时**只按右侧手柄**（`+` / `A` / `B` / `Y` / `Z`）唤醒指示灯，**切勿按左手柄**（让左手柄保持休眠，或取出左手柄电池）。
2. 在 VeloShift 顶部点击连接 **虚拟变速手柄**，直连右手柄（蓝牙设备类型 `0x0A`）。右手柄**无 60 秒断连锁定**，可稳定连续骑行数小时。
3. **默认单手 5 键映射**：

| 右手柄按键 | 原始掩码 | 虚拟变速 / 自由骑行模式 | ERG 恒功率模式 |
| :---: | :---: | :--- | :--- |
| **`+`** | `0x1000` | 升档变重 (`SHIFT_UP`) | 目标功率 `+步长`（默认 `+5W`） |
| **`B`** | `0x0020` | 降档变轻 (`SHIFT_DOWN`) | 目标功率 `-步长`（默认 `-5W`） |
| **`Z`** | `0x0080` | **一键切入 ERG 模式** (`TOGGLE_ERG`) | **一键切回虚拟变速**（带无感档位匹配） |
| **`Y`** | `0x0040` | ERG 目标功率上调 (`ERG_UP`) | 目标功率 `+步长` |
| **`A`** | `0x0010` | ERG 目标功率下调 (`ERG_DOWN`) | 目标功率 `-步长` |

- **Zwift Click v1（老款单颗双键手柄）**：无 60 秒锁定。在「设置与协议 → Zwift Click 与学习」中切换预设为 **Click v1**，`+` 升档、`−` 降档、**`+` & `−` 组合键或长按 `+`** 一键切换 ERG ↔ 虚拟变速。
- **双柄模式看门狗**：若你选择使用 Click v2 双手柄模式 (`click_v2_dual`)，VeloShift 内置的 60 秒锁定看门狗会在通知中断时立即弹出中文提示并支持一键切回右手柄模式。
- **固件提醒**：在开源社区确认安全前，请勿通过 Zwift Companion 随意升级 Zwift Click v2 新固件。

---

### 3. Garmin Edge 黄金混合记录快速检查清单

让 **VeloShift 走 BLE 控制**，**Garmin Edge 走 ANT+ 只读记录**，请确认以下 4 步：

- [ ] **1. 停用 Edge 上的「智能骑行台 (ANT+ FE-C)」**：进入码表 `菜单 > 传感器`，找到带骑行台图标的 KICKR CORE 2（FE-C），设为 **停用 (`Disable`)** 或 **移除 (`Remove`)**，杜绝双端抢控导致阻力乱跳或换挡弹回。
- [ ] **2. 仅以只读「ANT+ 功率传感器」重新配对**：进入 `菜单 > 传感器 > 添加传感器 > 功率 (Power)`（**不要选** Smart Trainer），添加 ANT+ KICKR CORE 2（ANT+ Power 自带踏频且完全只读）。
- [ ] **3. 使用 `Indoor` 室内配置（关 GPS）+ ANT+ 心率带**：确认码表同时收到 ANT+ 功率与心率，保证 Firstbeat 正常计算骑行 VO2max 与训练负荷。
- [ ] **4. 遵守黄金启动顺序**：关闭后台 Zwift/Wahoo App → 先在 VeloShift 中连接骑行台和 Zwift Click → 最后在 Edge 的 `Indoor` 配置下**直接按物理 Start 键开始记录**（切勿进入 `训练 > 智能骑行台` 菜单）。

> 详细图文步骤、纯码表零 App 跑 ERG 方案（方案 A）以及常见问题排查，请参阅完整文档：
> - 📘 **[Garmin Edge + KICKR CORE 2 完整使用与配置指南](docs/garmin-edge-guide.md)**
> - 📡 **[BLE 硬件与私有协议技术规范（FTMS / Native ZVS `0xFC82` / Click v1 & v2）](docs/ble-protocol-spec.md)**

---

## 核心功能一览 (Feature Overview)

### 1. 多引擎虚拟变速架构（Native ZVS + FTMS 双重兜底）
- **KICKR 原生虚拟变速 (`NATIVE_ZVS`, `0xFC82` / `00000001-19ca-...`)**：自动探测并完成 `"RideOn"` 握手，通过 `00000003-19ca-...` 直接发送未加密 Protobuf `HubCommand (0x04)`（`PhysicalParam.GearRatioX10000` + `SimulationParam` + `PowerTarget`），实现零延迟固件级虚拟换挡。
- **标准 FTMS 坡度物理引擎 (`FTMS_SIM`, `0x1826` / `0x2AD9` `0x11`)**：当骑行台不支持 ZVS 或手动切换时，根据虚拟齿比、物理齿比、踏频与道路坡度实时解算等效 FTMS 模拟坡度（带死区抑制防止通讯抖动）。
- **FTMS ERG 功率曲线兜底 (`FTMS_ERG_CURVE`, `0x2AD9` `0x05`)**：兼容任意支持 ERG 的骑行台，基于空气阻力与滚动阻力模型按踏频实时输出对应档位的目标功率曲线。
- **4 套虚拟套件齿比方案**：Zwift 原厂 1×24 (`0.75–5.49`)、公路半压缩盘 2×12 (`52/36 × 11–30`)、爬坡压缩盘 2×12 (`50/34 × 11–34`)、Gravel 单盘 1×12 (`42T × 10–44`)。

### 2. 无感模式切换与防卡死保护
- **无感档位匹配 (Bumpless Gear Matching)**：从 ERG 切回虚拟变速时，自动按当前 3 秒功率、踏频与虚拟坡度搜索最接近的虚拟档位，消除切出 ERG 瞬间的脚感落差。
- **虚拟变速 → ERG 切换策略**：支持「恢复已设定 / 课表目标瓦数 (`resume_target`)」或「锁定当前 3 秒功率并取整至 5W (`lock_current_power`)」。
- **ERG 死亡螺旋防卡死保护 (Spiral-of-Death Guard)**：ERG 模式下若踏频持续 3 秒低于 45 RPM（且目标功率 > 100W），自动卸力至安全恢复功率；踏频回到 65 RPM 以上后平滑爬升回目标值。

### 3. 结构化 ERG 课表工作室 (`.zwo` / `.mrc` / `.erg` / `.json`)
- **内置 5 套经典课表**：`Zone 2 Endurance (45 min)`、`Sweet Spot 2×15 (50 min)`、`VO2max 4×4 (42 min)`、`FTP Ramp Test (25 min)`、`Hybrid ERG + Zwift Click Sprints (30 min)`（含自动切出 ERG 的 Free-Shift 冲刺段）。
- **本地课表导入**：支持点击选择或拖拽导入 `.zwo`（Zwift XML）、`.mrc`、`.erg` 与 `.json` 课表，实时渲染彩色功率区间曲线与进度指针，并支持 `50%–150%` 强度偏置 (`Bias`) 实时微调。
- **课表内手柄优先权 (`ergPausedByShifter`)**：跑课表期间随时按 Zwift Click 切出 ERG 自由换挡，即使课表时间继续推进或跨越斜坡/分段边界，也不会强行把你拉回 ERG；再次按 ERG 切换键即可无缝衔接当前分段目标瓦数。

### 4. 骑行记录与行业标准文件导出 (`.fit` / `.tcx` / `.csv` / `.json`)
- 内置 1 Hz 骑行记录器，实时统计 **3s 功率、NP（标准化功率）、IF（强度系数）、TSS、做功 (kJ)、均功/最大功率、踏频与心率**。
- **标准二进制 `.FIT` 导出**：严格遵循 Garmin FIT Protocol 2.0 / Profile 21.40 规范（含 14 字节头、`.FIT` 魔数、标准 FIT CRC-16 头部校验与整文件尾校验），可直接上传 Intervals.icu / Strava / TrainingPeaks / GoldenCheetah。
- **备用 `.TCX` / `.CSV` / `.JSON` 导出**：TCX 包含完整 `<TrainingCenterDatabase>` 与 Garmin `ActivityExtension/v2` `<ns3:Watts>` 字段。

### 5. 10 秒按键学习向导 (Learn Wizard) 与 BLE 原始抓包器 (Hex Inspector)
- **按下手柄绑定 (Press to Bind)**：在「设置与协议 → Zwift Click 与学习」中点击任意功能后的「按下手柄绑定」，直接按一下你的真实手柄按键即可自动捕获原始掩码/手势并持久化到 `localStorage`，兼容不同固件版本。
- **BLE 原始数据包实时抓包器**：在「设置与协议 → BLE 抓包」中实时查看骑行台 (`FTMS` / `ZVS`)、变速手柄 (`0x37` / `0x23` / `0x15`) 与心率带 (`0x2A37`) 的 RX/TX 原始十六进制帧与人类可读解码说明，支持按设备筛选、一键复制和清空。

### 6. 键盘快捷键 (Keyboard Shortcuts)

在非输入框聚焦且无弹窗打开时，可直接使用键盘操控：

| 快捷键 | 功能 |
| :---: | :--- |
| `↑` / `→` | 虚拟变速升档（ERG 模式下目标功率 `+步长`） |
| `↓` / `←` | 虚拟变速降档（ERG 模式下目标功率 `-步长`） |
| `E` | 一键切换 **ERG 恒功率 ↔ 虚拟变速** |
| `Space` | 开始 / 暂停 / 继续当前结构化课表 |
| `Esc` | 关闭当前弹窗 |

---

## 项目结构概览

```text
veloshift/
├── docs/
│   ├── ble-protocol-spec.md     # KICKR CORE 2 / ZVS / Click v1 & v2 协议技术规范
│   └── garmin-edge-guide.md     # Garmin Edge 混合工作流与直连配置指南
├── src/
│   ├── ble/                     # Web Bluetooth 传输层、FTMS/ZVS/Protobuf/Click 编解码与物理模拟器
│   ├── engine/                  # 虚拟传动比、物理引擎、Controller、课表解析、FIT/TCX 编码器
│   ├── ui/                      # React 仪表盘、控制面板、实时 SVG 曲线与课表、设置/抓包/导出弹窗
│   ├── __tests__/               # 零 Mock 全栈端到端集成测试 (fullStack.test.tsx)
│   ├── types.ts                 # 跨模块共享 TypeScript 契约
│   └── i18n.ts                  # 中英双语词典（默认简体中文，支持实时切换）
└── README.md
```
