# VeloShift

**Standalone Web Bluetooth PWA for Indoor Cycling — Virtual Shifting & ERG Without a Zwift Subscription**  
**脱离 Zwift 订阅的独立室内骑行控制器（Web Bluetooth / PWA）**

Built for **Wahoo KICKR CORE 2** · **Zwift Click (v1 / v2) & Zwift Cog v2** · **Garmin Edge** hybrid workflows.  
专为 **Wahoo KICKR CORE 2** · **Zwift Click (v1 / v2) & Zwift Cog v2** · **Garmin Edge** 混合工作流打造。

**Live App (GitHub Pages HTTPS):** [https://sch0107.github.io/veloshift/](https://sch0107.github.io/veloshift/)  
**在线体验（GitHub Pages HTTPS）：** [https://sch0107.github.io/veloshift/](https://sch0107.github.io/veloshift/)

> **Static Web Bluetooth PWA** — Zero backend, zero native installer. Deployable directly to **GitHub Pages (HTTPS)**, since Web Bluetooth requires a Secure Context (**HTTPS** or **`localhost`**) in Chrome, Edge, and Bluefy (iOS).  
> **纯静态 Web Bluetooth PWA** — 无需后端、无需安装客户端，可直接部署至 **GitHub Pages（HTTPS）**（Chrome、Edge 与 iOS Bluefy 均要求 Web Bluetooth 运行在 **HTTPS** 或 **`localhost`** 安全上下文中）。

[English](#english) | [简体中文](#简体中文)

---

## English

### Overview — What VeloShift Solves

When you buy a **Wahoo KICKR CORE 2** bundled with the single-speed **Zwift Cog v2 (14T)** and **Zwift Click**, cancelling Zwift immediately surfaces three frustrations:

1. **Single-speed hardware cannot shift physically**: With only one 14T cog on the trainer, you have no gearing for free rides or gradient simulation unless software controls virtual gear ratios.
2. **Garmin Edge cannot pair directly with Zwift Click**: Zwift Click uses a proprietary BLE protocol (not ANT+ Shifting), and Garmin Connect IQ BLE has a fixed 20-byte ATT MTU and cannot override native FE-C trainer control.
3. **Hard to bail out of ERG mid-workout on a head unit alone**: Garmin Edge has no handlebar button to toggle ERG on/off instantaneously, and crossing a workout interval boundary often overwrites manual resistance.

**The VeloShift Solution (Golden Hybrid Workflow)**:
- **VeloShift (Browser via Web Bluetooth)**: Connects directly to **KICKR CORE 2** and **Zwift Click v1/v2**, delivering zero-lag virtual shifting via Native ZVS (`0xFC82`) or standard FTMS fallback, structured ERG workouts, and one-click handlebar ERG toggling.
- **Garmin Edge (ANT+ Read-Only Recording)**: Disables ANT+ FE-C trainer control on the Edge and records strictly via **ANT+ Power + Heart Rate Monitor** — **zero dual-controller conflict**, while preserving 100% native Garmin Firstbeat **Training Status**, **VO2max**, and **Training Load**.

---

### Key Features

#### 1. Multi-Engine Virtual Shifting (Native ZVS + FTMS Fallback)
- **KICKR Native Virtual Shifting (`NATIVE_ZVS`, `0xFC82` / `00000001-19ca-...`)**: Automatically probes and completes the `"RideOn"` handshake, sending unencrypted Protobuf `HubCommand (0x04)` frames (`PhysicalParam.GearRatioX10000` + `SimulationParam` + `PowerTarget`) on `00000003-19ca-...` for instant firmware-level shifting.
- **Standard FTMS Grade Physics Engine (`FTMS_SIM`, `0x1826` / `0x2AD9` `0x11`)**: Computes equivalent FTMS simulation grades in real time from virtual gear ratio, physical gear ratio, cadence, and road slope (with deadband hysteresis to eliminate BLE chatter).
- **FTMS ERG Power Curve Fallback (`FTMS_ERG_CURVE`, `0x2AD9` `0x05`)**: Works on any ERG-capable trainer by mapping gear ratio and cadence to a realistic aerodynamic + rolling-resistance target wattage curve.
- **4 Virtual Drivetrain Presets**:
  - Zwift Stock 1×24 (`0.75–5.49`)
  - Road Mid-Compact 2×12 (`52/36 × 11–30`)
  - Climbing Compact 2×12 (`50/34 × 11–34`)
  - Gravel 1×12 (`42T × 10–44`)

#### 2. Bumpless Mode Transitions & ERG Safety Guard
- **Bumpless Gear Matching (ERG → Virtual Shift)**: When exiting ERG mode, VeloShift searches for the virtual gear closest to your current 3-second power, cadence, and virtual grade so resistance transitions smoothly with no sudden drop or spike.
- **Virtual Shift → ERG Policy**: Choose between resuming your saved / workout target wattage (`resume_target`) or locking your current 3-second power rounded to the nearest 5W (`lock_current_power`).
- **ERG Spiral-of-Death Guard**: If cadence drops below **45 RPM** for 3 consecutive seconds while target power exceeds **100W**, VeloShift automatically drops target power to a safe recovery floor and ramps smoothly back once cadence recovers above **65 RPM**.

#### 3. Structured ERG Workout Studio (`.zwo` / `.mrc` / `.erg` / `.json`)
- **5 Built-in Workouts**: `Zone 2 Endurance (45 min)`, `Sweet Spot 2×15 (50 min)`, `VO2max 4×4 (42 min)`, `FTP Ramp Test (25 min)`, and `Hybrid ERG + Zwift Click Sprints (30 min)` (featuring automatic Free-Shift sprint blocks).
- **Local File Import**: Click or drag-and-drop `.zwo` (Zwift XML), `.mrc`, `.erg`, and `.json` workouts with live color-coded power zone charts, playhead tracking, and `50%–150%` live intensity **Bias** adjustment.
- **Shifter Priority (`ergPausedByShifter`)**: Toggle out of ERG anytime during a workout with your Zwift Click to free-shift; advancing across ramps or interval boundaries will never forcibly yank you back into ERG until you press the ERG toggle again.

#### 4. Ride Recording & Industry-Standard Export (`.fit` / `.tcx` / `.csv` / `.json`)
- Built-in 1 Hz activity recorder computing **3s Power, NP (Normalized Power), IF (Intensity Factor), TSS, Work (kJ), Avg/Max Power, Cadence, and Heart Rate**.
- **Binary `.FIT` Export**: Fully compliant with Garmin FIT Protocol 2.0 / Profile 21.40 (14-byte header, `.FIT` magic bytes, FIT CRC-16 header & trailing file CRC) — ready for Intervals.icu, Strava, TrainingPeaks, and GoldenCheetah.
- **Secondary `.TCX` / `.CSV` / `.JSON` Export**: TCX includes full `<TrainingCenterDatabase>` structure with Garmin `ActivityExtension/v2` `<ns3:Watts>`.

#### 5. 10-Second Learn Wizard, Raw BLE Inspector & Bilingual UI
- **Press-to-Bind Learn Wizard**: Under **Settings → Zwift Click / Ride Configuration**, click **Press to Bind** next to any action and press a physical button on your controller to capture its bitmask/gesture and persist it in `localStorage`.
- **Live Raw BLE Packet Inspector**: Inspect real-time RX/TX hex frames and decoded summaries across Trainer (`FTMS` / `ZVS`), Shifter (`0x37` / `0x23` / `0x15`), and HRM (`0x2A37`), with per-device filtering, one-click copy, and clear.
- **Live Bilingual UI**: Switch between English and Simplified Chinese directly from the top bar.

---

### Quick Start

#### Local Development

Requires **Node.js 18+** (20+ recommended).

```bash
# 1. Install dependencies
npm install

# 2. Start the local dev server (localhost automatically provides a Web Bluetooth Secure Context)
npm run dev

# 3. Type-check + production build (outputs static PWA bundle to dist/)
npm run build

# 4. Run all unit tests and zero-mock full-stack integration tests
npm test
```

#### Static Deployment on GitHub Pages (HTTPS)

Web Bluetooth requires **HTTPS** outside `localhost`. VeloShift is a 100% static client-side PWA with subpath-safe assets and an automated GitHub Actions deployment workflow (`.github/workflows/deploy.yml`):

1. Push the repository to GitHub (`main` branch).
2. In your repository **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Every push to `main` (or manual `workflow_dispatch`) runs type-checking, tests, builds `dist/`, and publishes the HTTPS PWA to `https://<username>.github.io/<repo>/`.
4. Open the HTTPS URL directly in Chrome/Edge (macOS, Windows, Android) or Bluefy (iOS) — you can also install it to your home screen / desktop as a PWA.

#### Zero-Hardware Experience: Built-in Simulator Demo Mode

You can test every feature immediately without a trainer or shifter:

1. Open VeloShift (via your GitHub Pages HTTPS URL or `http://localhost:5173` after `npm run dev`).
2. Click **Simulator Demo** in the top bar.
3. VeloShift automatically connects a simulated **KICKR CORE 2 (`Native ZVS`)**, **Zwift Click v2 (`Click v2 Right-Only`)**, and **Heart Rate Monitor (HRM)** with realistic flywheel inertia and HR lag.
4. Click the on-screen **Virtual Zwift Click Pad** (`+` / `B` / `Z` / `Y` / `A`, or switch presets to Click v1 `+` / `−` / chord) to test virtual shifting, bumpless ERG transitions, workout pause/resume, the Learn Wizard, raw BLE packet inspection, and `.fit`/`.tcx` exports.

---

### Real Hardware Pairing Guide

> **Important Prerequisite**: When using Web Bluetooth, do **NOT** pair KICKR CORE 2 or Zwift Click in your OS Bluetooth settings menu (if previously paired, click **Forget Device** first). Also close background Zwift or Wahoo Fitness apps so they do not claim the trainer's BLE control channel.

#### 1. Browser & Platform Compatibility Matrix

Web Bluetooth requires **HTTPS** (e.g., GitHub Pages) or **`localhost`**.

| Platform | Recommended Browser | Support | Notes |
| :--- | :--- | :---: | :--- |
| **macOS** | Chrome 56+ / Edge 79+ | Full | Grant Bluetooth permission under *System Settings → Privacy & Security → Bluetooth*; Safari and Firefox are not supported |
| **Windows 10/11** | Chrome 70+ / Edge 79+ | Full | Bluetooth 5.0+ recommended (Intel adapters perform best); disable USB Selective Suspend if dropouts occur |
| **Android** | Chrome / Edge / Samsung Internet | Full | Grant *Nearby Devices* permission (Android ≤ 11 also requires Location); keep screen awake (VeloShift requests Screen Wake Lock automatically) |
| **Linux** | Chrome / Edge / Chromium | Conditional | Requires BlueZ ≥ 5.41 and enabling `#enable-experimental-web-platform-features` in `chrome://flags` |
| **iOS / iPadOS** | **Bluefy** (free on App Store) | Supported | iOS Safari/Chrome lack Web Bluetooth due to WebKit limits; in Bluefy, connect devices **one at a time** (KICKR CORE 2 first, then Zwift Click) |

#### 2. Pairing KICKR CORE 2 & Zwift Click (v2 Right-Only vs Dual vs v1)

**Why Click v2 Right-Side-Only Mode (`click_v2_right_only`) is strongly recommended:**  
The **Zwift Click v2** (split left/right pods) shipped with Wahoo KICKR CORE 2 includes a firmware lockout on the **Left pod (primary/bridge)**: outside the official Zwift app, button notifications silently stop after **~50–60 seconds** unless you refresh its session token in Zwift every 24 hours.

VeloShift defaults to **Click v2 Right-Only (`click_v2_right_only`)**, which **permanently bypasses the 60-second lockout with zero Zwift App required**:

1. Press **ONLY the Right pod** (`+` / `A` / `B` / `Y` / `Z`) to wake its LED — do **NOT** wake the Left pod (leave it asleep or remove its battery).
2. Connect **Virtual Shifter** in VeloShift to pair directly with the Right pod (BLE device type `0x0A`). It has **no 60-second timeout** and runs reliably for hours.

**Built-in Controller Presets & Button Mappings:**

| Preset | Button / Gesture | Raw Mask / Key | Virtual Shift / Free Ride | ERG Mode / Workout | Lockout Notes |
| :--- | :---: | :---: | :--- | :--- | :--- |
| **Click v2 Right-Only** *(Default & Recommended)* | **`+`** | `0x1000` | Shift Up (`SHIFT_UP`) | Target Power `+Step` (default `+5W`) | **No 60s lockout** (Right pod `0x0A` direct; zero Zwift App needed) |
| | **`B`** | `0x0020` | Shift Down (`SHIFT_DOWN`) | Target Power `-Step` (default `-5W`) | |
| | **`Z`** | `0x0080` | **Toggle into ERG** (`TOGGLE_ERG`) | **Toggle to Virtual Shift** (bumpless gear match) | |
| | **`Y`** | `0x0040` | ERG Target `+Step` (`ERG_UP`) | Target Power `+Step` | |
| | **`A`** | `0x0010` | ERG Target `-Step` (`ERG_DOWN`) | Target Power `-Step` | |
| **Click v2 Dual-Pod** (`click_v2_dual`) | **`+`** (R) / **`−`** (L) | `0x1000` / `0x0100` | Shift Up / Shift Down | Target Power `+Step` / `-Step` | **Subject to ~60s Left-pod lockout** unless refreshed via Zwift every 24h; VeloShift's built-in 60s watchdog alerts you and offers 1-click switch to Right-Only |
| | **`Z`** (R) | `0x0080` | Toggle ERG ↔ Virtual Shift | Toggle ERG ↔ Virtual Shift | |
| | **`Y`** (R) / **`A`** (R) | `0x0040` / `0x0010` | ERG Target `+Step` / `-Step` | Target Power `+Step` / `-Step` | |
| | **`↑`** (L) / **`↓`** (L) | `0x0002` / `0x0008` | Road Grade `+Step` / `-Step` | Road Grade `+Step` / `-Step` | |
| | **`B`** (R) | `0x0020` | Skip Workout Step (`WORKOUT_SKIP`) | Skip Workout Step | |
| **Click v1** (`click_v1`) | **`+`** / **`−`** | `plus` / `minus` | Shift Up / Shift Down | Target Power `+Step` / `-Step` | **No 60s lockout** (classic single-pod 2-button controller) |
| | **`+` & `−` Chord** or **Long-Press `+`** | `plus+minus` / `plus` (hold) | **Toggle ERG ↔ Virtual Shift** | **Toggle ERG ↔ Virtual Shift** | |

- **Zwift Ride** (`zwift_ride`) is also included as a built-in preset.
- **Firmware Caution**: Avoid updating Zwift Click v2 firmware via Zwift Companion until the open-source community confirms compatibility.

---

### Garmin Edge Hybrid Recording Checklist

Run **VeloShift over BLE for trainer control** and **Garmin Edge over ANT+ for read-only recording** with these 4 checks:

- [ ] **1. Disable Smart Trainer (ANT+ FE-C) on Garmin Edge**: Go to `Menu > Sensors`, find KICKR CORE 2 with the trainer icon (FE-C), and set it to **Disable** or **Remove**. This eliminates dual-control resistance fighting and gear snap-back.
- [ ] **2. Pair KICKR CORE 2 as Read-Only ANT+ Power Sensor**: Go to `Menu > Sensors > Add Sensor > Power` (**do NOT choose** Smart Trainer) and add the ANT+ KICKR CORE 2 power source (ANT+ Power includes cadence and is strictly read-only).
- [ ] **3. Use an `Indoor` Profile (GPS Off) + ANT+ Heart Rate Monitor**: Ensure Edge receives both ANT+ Power and Heart Rate so Firstbeat computes Cycling VO2max, Training Status, and Training Load.
- [ ] **4. Follow the Golden Startup Order**: Close background Zwift/Wahoo apps → Connect KICKR CORE 2 & Zwift Click in VeloShift first → Press the physical **Start** button directly on Edge's `Indoor` profile (**never** enter `Training > Smart Trainer`).

> Detailed walkthroughs, pure zero-app Garmin Edge ERG mode (Option A), and troubleshooting:
> - 📘 **[Garmin Edge + KICKR CORE 2 Complete Setup Guide](docs/garmin-edge-guide.md)**
> - 📡 **[BLE Hardware & Protocol Technical Spec (FTMS / Native ZVS `0xFC82` / Click v1 & v2)](docs/ble-protocol-spec.md)**

---

### Keyboard Shortcuts

Active whenever no text input is focused and no modal is open:

| Key | Action |
| :---: | :--- |
| `↑` / `→` | Virtual Shift Up (in ERG mode: Target Power `+Step`) |
| `↓` / `←` | Virtual Shift Down (in ERG mode: Target Power `-Step`) |
| `E` | Toggle **ERG Mode ↔ Virtual Shift** |
| `Space` | Start / Pause / Resume current structured workout |
| `Esc` | Close active modal |

---

### Project Structure & Documentation

```text
veloshift/
├── .github/workflows/
│   └── deploy.yml               # GitHub Actions workflow for GitHub Pages (HTTPS)
├── docs/
│   ├── ble-protocol-spec.md     # KICKR CORE 2 / Native ZVS 0xFC82 / FTMS / Click v1 & v2 spec
│   └── garmin-edge-guide.md     # Garmin Edge hybrid workflow & direct FE-C setup guide
├── src/
│   ├── ble/                     # Web Bluetooth transports, FTMS/ZVS/Protobuf/Click codecs & simulator
│   ├── engine/                  # Virtual drivetrains, physics, controller, workouts, FIT/TCX encoders
│   ├── ui/                      # React cockpit, controls, live SVG charts, workouts, settings & inspector
│   ├── __tests__/               # Zero-mock full-stack integration tests (fullStack.test.tsx)
│   ├── types.ts                 # Shared TypeScript contracts across modules
│   └── i18n.ts                  # English & Simplified Chinese UI dictionary (live toggle)
└── README.md
```

---

## 简体中文

### 为什么做 VeloShift？

无需安装客户端，无需 Zwift 会员，打开浏览器即可直接使用 **Zwift Click 实体手柄虚拟变速（24 速 / 自定义虚拟套件）**、**一键无缝切换 ERG 恒功率 ↔ 虚拟变速**、**结构化功率课表** 与 **`.FIT` / `.TCX` 活动导出**。

购买带有 **Zwift Cog v2（单速 14T 飞轮）+ Zwift Click** 的 **Wahoo KICKR CORE 2** 后，一旦退订 Zwift，车友通常会立刻撞上三个痛点：

1. **物理单速无法变速**：实体飞轮只有 1 片齿，没有软件接管时无法在自由骑行或坡度模拟中换挡。
2. **Garmin Edge 无法直连 Zwift Click**：Zwift Click 使用私有 BLE 协议（非 ANT+ 电变协议），且 Garmin Connect IQ 存在 20 字节固定 MTU 与无法接管底层 FE-C 控制等限制，码表原生不支持虚拟变速与一键开关 ERG。
3. **纯码表跑课表难以自由切出 ERG**：Garmin Edge 原生没有一键暂停 ERG 的实体手边快捷方式，且课表进入下一分段时往往会强制覆盖手动阻力。

**VeloShift 的解法（黄金混合工作流）**：
- **VeloShift（浏览器 Web Bluetooth）**：直连 **KICKR CORE 2** 与 **Zwift Click v1/v2**，通过原生 ZVS (`0xFC82`) 或标准 FTMS 协议负责毫秒级虚拟变速、ERG 课表与手柄一键切换。
- **Garmin Edge（ANT+ 只读记录）**：关闭码表的 ANT+ FE-C 智能骑行台控制，仅以 **ANT+ 功率传感器 + 心率带** 只读记录并同步到 Garmin Connect，**零双端抢控冲突**，100% 原生保留 Garmin Firstbeat **训练状态 (Training Status)**、**VO2max** 与 **训练负荷 (Training Load)**。

---

### 核心功能一览

#### 1. 多引擎虚拟变速架构（Native ZVS + FTMS 双重兜底）
- **KICKR 原生虚拟变速 (`NATIVE_ZVS`, `0xFC82` / `00000001-19ca-...`)**：自动探测并完成 `"RideOn"` 握手，通过 `00000003-19ca-...` 直接发送未加密 Protobuf `HubCommand (0x04)`（`PhysicalParam.GearRatioX10000` + `SimulationParam` + `PowerTarget`），实现零延迟固件级虚拟换挡。
- **标准 FTMS 坡度物理引擎 (`FTMS_SIM`, `0x1826` / `0x2AD9` `0x11`)**：当骑行台不支持 ZVS 或手动切换时，根据虚拟齿比、物理齿比、踏频与道路坡度实时解算等效 FTMS 模拟坡度（带死区抑制防止通讯抖动）。
- **FTMS ERG 功率曲线兜底 (`FTMS_ERG_CURVE`, `0x2AD9` `0x05`)**：兼容任意支持 ERG 的骑行台，基于空气阻力与滚动阻力模型按踏频实时输出对应档位的目标功率曲线。
- **4 套虚拟套件齿比方案**：
  - Zwift 原厂 1×24 (`0.75–5.49`)
  - 公路半压缩盘 2×12 (`52/36 × 11–30`)
  - 爬坡压缩盘 2×12 (`50/34 × 11–34`)
  - Gravel 单盘 1×12 (`42T × 10–44`)

#### 2. 无感模式切换与防卡死保护
- **无感档位匹配 (Bumpless Gear Matching)**：从 ERG 切回虚拟变速时，自动按当前 3 秒功率、踏频与虚拟坡度搜索最接近的虚拟档位，消除切出 ERG 瞬间的脚感落差。
- **虚拟变速 → ERG 切换策略**：支持「恢复已设定 / 课表目标瓦数 (`resume_target`)」或「锁定当前 3 秒功率并取整至 5W (`lock_current_power`)」。
- **ERG 死亡螺旋防卡死保护 (Spiral-of-Death Guard)**：ERG 模式下若踏频持续 3 秒低于 **45 RPM**（且目标功率 > **100W**），自动卸力至安全恢复功率；踏频回到 **65 RPM** 以上后平滑爬升回目标值。

#### 3. 结构化 ERG 课表工作室 (`.zwo` / `.mrc` / `.erg` / `.json`)
- **内置 5 套经典课表**：`Zone 2 Endurance (45 min)`、`Sweet Spot 2×15 (50 min)`、`VO2max 4×4 (42 min)`、`FTP Ramp Test (25 min)`、`Hybrid ERG + Zwift Click Sprints (30 min)`（含自动切出 ERG 的 Free-Shift 冲刺段）。
- **本地课表导入**：支持点击选择或拖拽导入 `.zwo`（Zwift XML）、`.mrc`、`.erg` 与 `.json` 课表，实时渲染彩色功率区间曲线与进度指针，并支持 `50%–150%` 强度偏置 (`Bias`) 实时微调。
- **课表内手柄优先权 (`ergPausedByShifter`)**：跑课表期间随时按 Zwift Click 切出 ERG 自由换挡，即使课表时间继续推进或跨越斜坡/分段边界，也不会强行把你拉回 ERG；再次按 ERG 切换键即可无缝衔接当前分段目标瓦数。

#### 4. 骑行记录与行业标准文件导出 (`.fit` / `.tcx` / `.csv` / `.json`)
- 内置 1 Hz 骑行记录器，实时统计 **3s 功率、NP（标准化功率）、IF（强度系数）、TSS、做功 (kJ)、均功/最大功率、踏频与心率**。
- **标准二进制 `.FIT` 导出**：严格遵循 Garmin FIT Protocol 2.0 / Profile 21.40 规范（含 14 字节头、`.FIT` 魔数、标准 FIT CRC-16 头部校验与整文件尾校验），可直接上传 Intervals.icu / Strava / TrainingPeaks / GoldenCheetah。
- **备用 `.TCX` / `.CSV` / `.JSON` 导出**：TCX 包含完整 `<TrainingCenterDatabase>` 与 Garmin `ActivityExtension/v2` `<ns3:Watts>` 字段。

#### 5. 10 秒按键学习向导、BLE 原始抓包器与中英双语界面
- **按下手柄绑定 (Press to Bind)**：在「设置与协议 → Zwift Click 与学习」中点击任意功能后的「按下手柄绑定」，直接按一下真实手柄按键即可自动捕获原始掩码/手势并持久化到 `localStorage`，兼容不同固件版本。
- **BLE 原始数据包实时抓包器**：在「BLE 抓包」中实时查看骑行台 (`FTMS` / `ZVS`)、变速手柄 (`0x37` / `0x23` / `0x15`) 与心率带 (`0x2A37`) 的 RX/TX 原始十六进制帧与人类可读解码说明，支持按设备筛选、一键复制和清空。
- **中英双语实时切换**：页面右上角支持一键切换简体中文 / English 界面。

---

### 快速开始

#### 本地开发与构建

需要 **Node.js 18+**（推荐 20+）。

```bash
# 1. 安装依赖
npm install

# 2. 启动本地开发服务器（localhost 自动具备 Web Bluetooth 所需的 Secure Context）
npm run dev

# 3. 类型检查 + 生产构建（输出纯静态 PWA 至 dist/）
npm run build

# 4. 运行全部单元测试与零 Mock 全栈集成测试
npm test
```

#### 部署到 GitHub Pages（HTTPS）

除 `localhost` 外，Web Bluetooth 必须在 **HTTPS** 环境下才能在 Chrome、Edge 和 iOS Bluefy 中工作。VeloShift 是纯静态前端 PWA，已适配子路径资源并内置 GitHub Actions 自动部署流程（`.github/workflows/deploy.yml`）：

1. 将仓库推送至 GitHub 的 `main` 分支。
2. 在仓库 **Settings → Pages** 中将 **Source** 选择为 **GitHub Actions**。
3. 每次推送到 `main`（或手动触发 `workflow_dispatch`）都会自动完成类型检查、测试、构建 `dist/`，并发布到 `https://<用户名>.github.io/<仓库名>/`。
4. 直接在 Chrome / Edge（macOS、Windows、Android）或 Bluefy（iOS）打开该 HTTPS 链接即可直连蓝牙，也支持添加到桌面作为离线 PWA 使用。

#### 零硬件立即体验：内置模拟器演示模式

即使手边暂时没有骑行台或手柄，也可以立刻完整体验所有功能：

1. 打开已部署的 GitHub Pages HTTPS 地址，或运行 `npm run dev` 打开 `http://localhost:5173`。
2. 点击顶部状态栏的 **「模拟器演示」** 按钮。
3. 系统会自动连接模拟的 **KICKR CORE 2 (`Native ZVS`)**、**Zwift Click v2 (`Click v2 右手柄`)** 与 **心率带 (HRM)**，并立即输出带飞轮惯性与心率滞后的实时物理遥测数据。
4. 直接点击屏幕上的 **虚拟 Zwift Click 模拟按键面板**（`+` / `B` / `Z` / `Y` / `A`，或切换至 Click v1 的 `+` / `−` / 组合键），即可实时测试虚拟换挡、无感 ERG 切换、课表暂停/恢复、按键学习向导、BLE 原始抓包和 `.fit`/`.tcx` 导出。

---

### 真实硬件连接指南

> **前置提醒**：使用 Web Bluetooth 时，**不要**在电脑或手机的系统蓝牙设置面板中配对 KICKR CORE 2 或 Zwift Click（若已配对请先「忘记设备」）；同时关闭后台的 Zwift / Wahoo Fitness App，避免抢占骑行台 BLE 控制通道。

#### 1. 浏览器与平台兼容矩阵

Web Bluetooth 必须在 **HTTPS**（如 GitHub Pages）或 **`localhost`** 环境下运行。

| 平台 | 推荐浏览器 | 支持状态 | 注意事项 |
| :--- | :--- | :---: | :--- |
| **macOS** | Chrome 56+ / Edge 79+ | 完整支持 | 在「系统设置 → 隐私与安全性 → 蓝牙」中授予浏览器蓝牙权限；不支持 Safari / Firefox |
| **Windows 10/11** | Chrome 70+ / Edge 79+ | 完整支持 | 建议使用蓝牙 5.0+（Intel 网卡体验最佳）；若频繁断流请关闭 USB 选择性暂停 |
| **Android** | Chrome / Edge / Samsung Internet | 完整支持 | 需授予「附近设备」权限（Android ≤ 11 需开启位置服务）；骑行时保持亮屏（VeloShift 会自动申请 Screen Wake Lock） |
| **Linux** | Chrome / Edge / Chromium | 条件支持 | 需 BlueZ ≥ 5.41，并在 `chrome://flags` 中启用 `#enable-experimental-web-platform-features` |
| **iOS / iPadOS** | **Bluefy**（App Store 免费） | 兼容支持 | iOS 系统 Safari / Chrome 均受 WebKit 限制不支持 Web Bluetooth；在 Bluefy 中请**逐个依次连接**（先连完 KICKR CORE 2 再连 Zwift Click） |

#### 2. 连接 KICKR CORE 2 与 Zwift Click（v2 仅右手柄 / 双手柄 / v1 对照）

**为什么强烈推荐 Click v2「仅右手柄模式 (`click_v2_right_only`)」？**  
Wahoo KICKR CORE 2 套装附带的 **Zwift Click v2**（左右分体双手柄）在固件中存在安全机制：**左手柄（主控/桥接端）** 在非官方 Zwift 环境下连接约 **50–60 秒** 后会静默停止发送按键通知，除非每 24 小时打开一次官方 Zwift App 刷新会话令牌。

VeloShift 默认预置 **「Click v2 仅右手柄模式 (`click_v2_right_only`)」**，**永久绕过 60 秒断连，彻底免装、免开 Zwift App**：

1. 配对时**只按右侧手柄**（`+` / `A` / `B` / `Y` / `Z`）唤醒指示灯，**切勿按左手柄**（让左手柄保持休眠，或取出左手柄电池）。
2. 在 VeloShift 顶部点击连接 **虚拟变速手柄**，直连右手柄（蓝牙设备类型 `0x0A`）。右手柄**无 60 秒断连锁定**，可稳定连续骑行数小时。

**内置手柄预设与按键映射对照表：**

| 预设模式 | 按键 / 手势 | 原始掩码 / 键值 | 虚拟变速 / 自由骑行模式 | ERG 恒功率 / 课表模式 | 锁定与使用说明 |
| :--- | :---: | :---: | :--- | :--- | :--- |
| **Click v2 仅右手柄** *（默认推荐）* | **`+`** | `0x1000` | 升档变重 (`SHIFT_UP`) | 目标功率 `+步长`（默认 `+5W`） | **无 60 秒锁定**（直连右手柄 `0x0A`，无需 Zwift App） |
| | **`B`** | `0x0020` | 降档变轻 (`SHIFT_DOWN`) | 目标功率 `-步长`（默认 `-5W`） | |
| | **`Z`** | `0x0080` | **一键切入 ERG** (`TOGGLE_ERG`) | **一键切回虚拟变速**（无感档位匹配） | |
| | **`Y`** | `0x0040` | ERG 目标功率上调 (`ERG_UP`) | 目标功率 `+步长` | |
| | **`A`** | `0x0010` | ERG 目标功率下调 (`ERG_DOWN`) | 目标功率 `-步长` | |
| **Click v2 双手柄** (`click_v2_dual`) | **`+`** (右) / **`−`** (左) | `0x1000` / `0x0100` | 升档变重 / 降档变轻 | 目标功率 `+步长` / `-步长` | **受左手柄约 60 秒锁定限制**（需每 24h 用 Zwift 刷新）；内置 60 秒看门狗会在断连时弹窗并支持一键切回右手柄模式 |
| | **`Z`** (右) | `0x0080` | 一键切换 ERG ↔ 虚拟变速 | 一键切换 ERG ↔ 虚拟变速 | |
| | **`Y`** (右) / **`A`** (右) | `0x0040` / `0x0010` | ERG 功率 `+步长` / `-步长` | 目标功率 `+步长` / `-步长` | |
| | **`↑`** (左) / **`↓`** (左) | `0x0002` / `0x0008` | 模拟坡度 `+步长` / `-步长` | 模拟坡度 `+步长` / `-步长` | |
| | **`B`** (右) | `0x0020` | 跳过当前课表分段 (`WORKOUT_SKIP`) | 跳过当前课表分段 | |
| **Click v1** (`click_v1`) | **`+`** / **`−`** | `plus` / `minus` | 升档变重 / 降档变轻 | 目标功率 `+步长` / `-步长` | **无 60 秒锁定**（经典单颗双键手柄） |
| | **`+` & `−` 组合键** 或 **长按 `+`** | `plus+minus` / `plus` (长按) | **一键切换 ERG ↔ 虚拟变速** | **一键切换 ERG ↔ 虚拟变速** | |

- 同时内置 **Zwift Ride** (`zwift_ride`) 一体式双柄预设。
- **固件提醒**：在开源社区确认安全前，请勿通过 Zwift Companion 随意升级 Zwift Click v2 新固件。

---

### Garmin Edge 黄金混合记录快速检查清单

让 **VeloShift 走 BLE 控制**，**Garmin Edge 走 ANT+ 只读记录**，请确认以下 4 步：

- [ ] **1. 停用 Edge 上的「智能骑行台 (ANT+ FE-C)」**：进入码表 `菜单 > 传感器`，找到带骑行台图标的 KICKR CORE 2（FE-C），设为 **停用 (`Disable`)** 或 **移除 (`Remove`)**，杜绝双端抢控导致阻力乱跳或换挡弹回。
- [ ] **2. 仅以只读「ANT+ 功率传感器」重新配对**：进入 `菜单 > 传感器 > 添加传感器 > 功率 (Power)`（**不要选** Smart Trainer），添加 ANT+ KICKR CORE 2（ANT+ Power 自带踏频且完全只读）。
- [ ] **3. 使用 `Indoor` 室内配置（关 GPS）+ ANT+ 心率带**：确认码表同时收到 ANT+ 功率与心率，保证 Firstbeat 正常计算骑行 VO2max 与训练负荷。
- [ ] **4. 遵守黄金启动顺序**：关闭后台 Zwift/Wahoo App → 先在 VeloShift 中连接骑行台和 Zwift Click → 最后在 Edge 的 `Indoor` 配置下**直接按物理 Start 键开始记录**（切勿进入 `训练 > 智能骑行台` 菜单）。

> 详细图文步骤、纯码表零 App 跑 ERG 方案（方案 A）以及常见问题排查，请参阅完整文档：
> - 📘 **[Garmin Edge + KICKR CORE 2 完整使用与配置指南](docs/garmin-edge-guide.md)**
> - 📡 **[BLE 硬件与私有协议技术规范（FTMS / Native ZVS `0xFC82` / Click v1 & v2）](docs/ble-protocol-spec.md)**

---

### 键盘快捷键

在非输入框聚焦且无弹窗打开时，可直接使用键盘操控：

| 快捷键 | 功能 |
| :---: | :--- |
| `↑` / `→` | 虚拟变速升档（ERG 模式下目标功率 `+步长`） |
| `↓` / `←` | 虚拟变速降档（ERG 模式下目标功率 `-步长`） |
| `E` | 一键切换 **ERG 恒功率 ↔ 虚拟变速** |
| `Space` | 开始 / 暂停 / 继续当前结构化课表 |
| `Esc` | 关闭当前弹窗 |

---

### 项目结构与技术文档

```text
veloshift/
├── .github/workflows/
│   └── deploy.yml               # GitHub Pages (HTTPS) 自动构建与部署工作流
├── docs/
│   ├── ble-protocol-spec.md     # KICKR CORE 2 / Native ZVS 0xFC82 / FTMS / Click v1 & v2 协议规范
│   └── garmin-edge-guide.md     # Garmin Edge 混合工作流与直连 FE-C 配置指南
├── src/
│   ├── ble/                     # Web Bluetooth 传输层、FTMS/ZVS/Protobuf/Click 编解码与物理模拟器
│   ├── engine/                  # 虚拟传动比、物理引擎、Controller、课表解析、FIT/TCX 编码器
│   ├── ui/                      # React 仪表盘、控制面板、实时 SVG 曲线与课表、设置/抓包/导出弹窗
│   ├── __tests__/               # 零 Mock 全栈端到端集成测试 (fullStack.test.tsx)
│   ├── types.ts                 # 跨模块共享 TypeScript 契约
│   └── i18n.ts                  # 中英双语词典（支持实时切换）
└── README.md
```
