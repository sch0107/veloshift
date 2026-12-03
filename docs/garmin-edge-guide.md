# Garmin Edge + Wahoo KICKR CORE 2 + Zwift Click & Cog 完整使用与配置指南

> 适用设备：**Garmin Edge 530 / 540 / 830 / 840 / 1040 / 1050** + **Wahoo KICKR CORE 2** + **Zwift Click & Zwift Cog**（脱离 Zwift 订阅）
>
> 本文涵盖两种核心使用方式：
> 1. **方案 A（零 App 直连）**：仅用 Garmin Edge 码表直连控制 KICKR CORE 2（适合纯 ERG 功率课表）。
> 2. **方案 B（推荐黄金组合）**：用 **VeloShift App** 通过 BLE 控制骑行台（支持 Zwift Click 虚拟变速 + 一键切换 ERG / 自由骑行），同时用 **Garmin Edge** 通过 ANT+ 被动记录完整生理与功率数据，无缝保留 Garmin Connect 的 **训练状态 (Training Status)**、**最大摄氧量 (VO2max)** 与 **训练负荷 (Training Load)**。

---

## 一、方案速览与选型对比

| 维度 | 方案 A：Garmin Edge 直连控制（零 App） | 方案 B：VeloShift 控制 + Edge 记录（强烈推荐） | 方案 C：仅用 VeloShift（导出 `.fit`/`.tcx`） |
| :--- | :--- | :--- | :--- |
| **控制协议** | Edge 经 **ANT+ FE-C** 控制骑行台 | VeloShift 经 **BLE** 控制；Edge 经 **ANT+** 仅读数据 | VeloShift 经 **BLE** 控制并记录 |
| **ERG 结构化课表** | 支持（Garmin Connect / Intervals.icu / TrainingPeaks） | 支持（并支持随时用 Click 暂停/切出 ERG） | 支持 |
| **Zwift Click 虚拟变速** | **不支持**（单速飞轮 Zwift Cog 无法变速） | **完整支持**（24 速虚拟变速 / 自定义齿比） | **完整支持** |
| **骑行中一键开关 ERG** | **不支持**（需在码表菜单操作，且课表换段易被覆盖） | **支持**（Zwift Click 长按/组合键切换） | **支持** |
| **Garmin 训练状态 / VO2max / 训练负荷** | **原生完整支持** | **原生完整支持**（码表原生 Firstbeat 计算） | 手动导入 `.fit` 默认**不计入**训练负荷（详见第 4 节） |
| **所需额外设备** | 无（仅码表） | 电脑 / 平板 / 手机浏览器（Chrome 等支持 Web Bluetooth） | 电脑 / 平板 / 手机浏览器 |

---

## 二、硬件关键特性速查（Wahoo KICKR CORE 2）

在配置之前，先了解 **Wahoo KICKR CORE 2** 的通信与固件特性，可避免绝大多数配对冲突：

- **无线协议**：同时支持 **ANT+**、**ANT+ FE-C**、**Bluetooth Low Energy (BLE)**（最多支持 **3 个同时连接的 BLE 通道**），以及内置 **WiFi**（支持自动固件更新与 10 Hz Race Mode）。
- **广播独立性**：当骑行台通过 BLE 被 App（如 VeloShift）控制时，依然会持续通过 **ANT+** 广播功率（Cycling Power）与速度/踏频（Speed/Cadence），这使得**双端分工（BLE 控制 + ANT+ 记录）**天然可行。
- **自动校准 (Automatic Spindown)**：KICKR CORE 2 支持后台自动滑行校准（骑行中停止踩踏滑行时自动测算内部阻力），日常**无需**在骑行前手动执行 Spindown 校准；功率精度 ±2%，最大功率 1800W，模拟坡度 -10% 至 +16%。
- **内置踏频与 KICKR Bridge**：骑行台通过飞轮加速度内置估算踏频（无需额外安装曲柄踏频器）；支持 **KICKR Bridge**（可将 ANT+ 心率带桥接进骑行台的 BLE 数据流）。
- **Zwift Cog 单速飞轮说明**：Zwift Cog 替代了传统多片实体飞轮，兼容 8–13 速车架。使用时请将前拨/后拨调到**链条最直、最安静的档位**（双盘车通常挂小盘配合正对飞轮的位置即可），此后在物理上不再换挡。

---

## 三、方案 A：Garmin Edge 直连控制 KICKR CORE 2（零 App 方案）

如果你今天只想跑一节纯粹的 **ERG 功率课表**，不想打开电脑或手机，可以直接用 Garmin Edge 控制 KICKR CORE 2。

### 3.1 配对步骤：优先 ANT+ FE-C，避免用 BLE 控制

> [!IMPORTANT]
> Garmin Edge 系列的原生骑行台控制引擎是围绕 **ANT+ FE-C (Fitness Equipment Control)** 构建的。虽然新款 Edge（540/840/1040/1050）也支持部分 BLE 传感器，但原生 BLE FTMS 双向控制稳定性与功能完整性远不如 ANT+ FE-C，且占用 BLE 通道。**码表直连控制请务必使用 ANT+ FE-C。**

1. **准备工作**：关闭手机/电脑上可能自动抢连骑行台的 App（如 Wahoo Fitness、Zwift、VeloShift），给 KICKR CORE 2 通电并轻踩几圈曲柄唤醒广播。
2. **进入配对菜单**：
   - **Edge 540 / 840 / 1040 / 1050**：主页进入 **菜单 (Menu) > 传感器 (Sensors) > 添加传感器 (Add Sensor) > 智能骑行台 (Smart Trainer)**（部分固件版本显示为 **室内骑行台 (`Indoor Trainer`)**）；或者直接进入 **训练 (Training) > 智能骑行台 (Smart Trainer) > 配对 ANT+ 自行车骑行台 (`Pair ANT+ Bike Trainer`)**。
   - **Edge 530 / 830**：进入 **菜单 (Menu) > 传感器 (Sensors) > 添加传感器 (Add Sensor) > 室内骑行台 (`Indoor Trainer`)**，或 **训练 (Training) > 室内骑行台 (`Indoor Trainer`) > 配对 ANT+ 自行车骑行台 (`Pair ANT+ Bike Trainer`)**。
3. **确认图标与协议**：在搜索列表中选择 **ANT+** 协议的 KICKR CORE 2（通常显示骑行台图标 + 一串数字 ID，如 `FE-C xxxxx`），点击 **添加 (`Add`)**。
4. **室内活动配置**：通过骑行台菜单启动骑行时，Garmin Edge 会**自动关闭 GPS**。建议平时也使用或新建一个 **`Indoor`（室内骑行）** 活动配置文件，确认 **活动配置 (`Activity Profiles`) > 室内 (`Indoor`) > GPS > 关 (`Off`)**。

### 3.2 Garmin Edge 内置 6 种室内骑行台控制模式详解

配对成功后，在码表上进入 **训练 (`Training`) > 智能骑行台 (`Smart Trainer`) / 室内骑行台 (`Indoor Trainer`)**，即可看到以下全部内置模式：

1. **设定目标功率 (`Set Target Power`) — 纯 ERG 模式**
   - **原理**：锁定恒定输出瓦数（例如 180W）。踩得慢阻力自动变重，踩得快阻力自动变轻，维持目标功率不变。
   - **操作**：进入 **训练 (`Training`) > 智能骑行台 (`Smart Trainer`) > 设定目标功率 (`Set Target Power`)** → 输入目标瓦数 → 按 **开始 (`Start`)**。
   - **与 Zwift Cog 适配度**：**★★★★★（完美适配）**。不需要物理变速或虚拟变速即可完成稳态训练。

2. **跟随训练课程 (`Follow a Workout`) — 结构化 ERG 间歇课表**
   - **原理**：按分段自动切换目标功率（热身 → 间歇 → 恢复 → 冷身）。只要课表分段包含功率目标，Garmin Edge 会自动将 KICKR CORE 2 切入 **ERG 模式**。
   - **课表来源与同步方法**：
     - **Garmin Connect**：在手机/网页端 **训练与计划 (`Training & Planning`) > 训练 (`Workouts`) > 创建训练 (`Create a Workout`) > 骑行 (`Cycling`)**，保存后点 **发送到设备 (`Send to Device`)**。
     - **Intervals.icu（免费且极好用）**：登录 Intervals.icu → 进入 **设置 (`Settings`) > 连接 (`Connections`)** → 绑定 **Garmin Connect** → 务必勾选 **上传计划训练 (`Upload planned workouts`)** → 在日历 (`Calendar`) 当天添加带功率目标（Watts 或 `% FTP`）的骑行课表 → 同步 Garmin Connect App 后，课表会自动出现在码表的 **训练 (`Training`) > 训练 (`Workouts`)** 中。
     - **TrainingPeaks**：在 TrainingPeaks 账号设置中关联 Garmin Connect，当日安排的功率课表会自动推送到码表。
   - **操作**：**训练 (`Training`) > 智能骑行台 (`Smart Trainer`) > 跟随训练课程 (`Follow a Workout`)** → 选择课表 → **骑行 (`Ride`)** → 按 **开始 (`Start`)**。
   - **与 Zwift Cog 适配度**：**★★★★☆（很好，但遇无 ERG 冲刺段时受限）**。

3. **跟随路线 (`Follow a Course`) — 真实路线坡度模拟**
   - **原理**：读取码表中保存的户外历史骑行或 GPX/TCX 路线高程数据，实时下发坡度阻力到骑行台。
   - **操作**：**训练 (`Training`) > 智能骑行台 (`Smart Trainer`) > 跟随路线 (`Follow a Course`)** → 选择路线 → **骑行 (`Ride`)** → 按 **开始 (`Start`)**。
   - **与 Zwift Cog 适配度**：**★☆☆☆☆（不推荐直连）**。因为 Zwift Cog 只有 1 片实体飞轮且码表不支持 Zwift Click，爬陡坡时无法降档，极易踩不动；平路下坡时又可能踩空。

4. **设定阻力 (`Set Resistance`) — 固定阻力百分比模式**
   - **原理**：类似动感单车，手动设定固定制动阻力级别/百分比，阻力不随踏频反向锁死，输出功率随踏频升高而升高。
   - **操作**：**训练 (`Training`) > 智能骑行台 (`Smart Trainer`) > 设定阻力 (`Set Resistance`)** → 用加减/上下键调节阻力 → 按 **开始 (`Start`)**。
   - **与 Zwift Cog 适配度**：**★★☆☆☆**（只能伸手点按码表屏幕调阻力，无法通过手变位置的 Zwift Click 快速“换挡”）。

5. **设定坡度 (`Set Grade`) — 固定虚拟坡度模拟**
   - **原理**：手动设定恒定坡度百分比（如 `+3.0%`），骑行台按真实爬坡曲线提供阻力。
   - **操作**：**训练 (`Training`) > 智能骑行台 (`Smart Trainer`) > 设定坡度 (`Set Grade`)** → 设定坡度 → 按 **开始 (`Start`)**。
   - **与 Zwift Cog 适配度**：**★★☆☆☆**（同上，缺少手边变速手段）。

6. **自由骑行 (`Free Ride`) — 渐进风阻/液阻模拟**
   - **原理**：不绑定路线、课表或目标功率，模拟常规渐进式阻力骑行台，可在码表上手动微调基准阻力。
   - **操作**：**训练 (`Training`) > 智能骑行台 (`Smart Trainer`) > 自由骑行 (`Free Ride`)** → 按 **开始 (`Start`)**。
   - **与 Zwift Cog 适配度**：**★★☆☆☆**。

### 3.3 骑行中调整 ERG 目标功率与切换阻力/自由骑行

- **在 `Set Target Power`（手动 ERG）模式中调瓦数**：
  - 翻页到码表的 **智能骑行台控制页 (`Smart Trainer` / `Indoor Trainer` Data Screen)**，直接点击屏幕上的 **`+` / `-`**（Edge 830/840/1040/1050）或按实体 **上/下键**（Edge 530/540）实时增减目标瓦数。
  - 若找不到控制页，可在骑行中按菜单键/轻触屏幕 → 进入 **训练 (`Training`) > 智能骑行台 (`Smart Trainer`) > 设定目标功率 (`Set Target Power`)** 调整。
- **在 `Follow a Workout`（结构化课表）中调整或切出 ERG**：
  - 可以在课表界面按百分比微调当前训练强度，或在骑行中打开 **菜单 (`Menu`) > 训练 (`Training`) > 智能骑行台 (`Smart Trainer`)**，临时切到 **设定阻力 (`Set Resistance`)**、**设定坡度 (`Set Grade`)** 或 **自由骑行 (`Free Ride`)**。
  - **关键限制（实测痛点）**：Garmin Edge 原生固件**没有“一键开关 ERG”的快捷按钮**；更麻烦的是，在运行结构化 `.FIT` 课表时，即使你从菜单里临时切成了 `Set Resistance` 或 `Set Grade`，**每当课表进入下一个间歇分段时，码表往往会自动强制切回 ERG 模式并覆盖你的手动设置**。
- **ERG “死亡螺旋 (Death Spiral)” 脱困技巧**：如果踩踏太慢导致阻力越拉越重直到踩不动，请**完全停脚 3–5 秒**，让骑行台释放阻力后再把踏频拉回 85–95 RPM。

### 3.4 为什么仅靠 Garmin Edge 无法使用 Zwift Click？（含 Connect IQ 技术限制）

很多车友会问：“能不能把 Zwift Click 直接配对给 Garmin Edge，或者写个 Connect IQ 插件来实现虚拟变速 / 一键开关 ERG？”答案是**目前原生不可行，Connect IQ 也存在硬性瓶颈**：

1. **私有 BLE 协议，而非标准电变协议**：
   - Shimano Di2 / SRAM AXS 使用公开或标准的 ANT+ Shifting 协议，码表可直接识别档位信号。
   - **Zwift Click 本质上只是一个哑终端 BLE 按键控制器**，采用 Zwift 私有的蓝牙 GATT 服务与指令格式，它本身**不能**直接跟 KICKR CORE 2 通信。所有虚拟变速逻辑都必须由**宿主软件**（Zwift 或我们的 **VeloShift App**）完成：接收 Click 按键 → 计算虚拟齿比与目标阻力/模拟参数 → 下发给骑行台。Garmin Edge 原生固件不认识 Zwift Click 数据包，也不含虚拟传动比引擎。
2. **Garmin Connect IQ (CIQ) 的 `Toybox.BluetoothLowEnergy` 硬性限制**：
   - **20 字节固定 MTU 上限**：Connect IQ 不支持动态 ATT MTU 协商（无 `requestMtu` / Long Write），任何超过 **20 字节** 的读写或通知包都会触发 `InvalidRequestException`，无法承载较长的协议帧或加密握手包。
   - **缺乏持久化配对绑定 (Bonding) 与完整加密支持**：`pairDevice()` 绑定关系在 App 关闭或码表重启后不会持久保存，且对 SMP 加密特征值认证支持薄弱（特别是新款 Zwift Click v2 / 新版固件的加密握手）。
   - **BLE 配置文件数量与沙盒限制**：单个 CIQ 应用最多仅允许注册 **3 个 BLE Profile (`registerProfile`)**，后台内存与调度受严格限制，高频按键响应易断连或延迟。
   - **无法接管原生骑行台控制引擎**：CIQ 数据字段 (Data Field) 处于沙盒内，无法在原生 Garmin 骑行/课表过程中无缝拦截并改写系统底层的 ANT+ FE-C 骑行台阻力指令。

**结论**：想要在脱离 Zwift 的前提下，把 **Zwift Click + Zwift Cog + KICKR CORE 2 + Garmin Edge** 发挥到极致，必须采用下面的 **方案 B（黄金混合工作流）**。

---

## 四、方案 B：黄金混合工作流（VeloShift 控制 + Garmin Edge 记录）【强烈推荐】

这是目前体验最好、数据最完整的方案：**让最擅长交互与 BLE 协议的 VeloShift App 负责控制，让最擅长记录与生理分析的 Garmin Edge 负责记账。**

### 4.1 通信架构总览

```mermaid
flowchart LR
    Click["Zwift Click (按键)"] -- "BLE 私有协议" --> App["VeloShift App (浏览器/PWA)"]
    App -- "BLE 控制 (FTMS/Wahoo)<br/>虚拟变速 / ERG 课表 / 一键切换 ERG" --> Trainer["Wahoo KICKR CORE 2"]
    Trainer -- "ANT+ 功率 (Power)<br/>ANT+ 速度/踏频 (仅只读! 禁用 FE-C)" --> Edge["Garmin Edge 码表"]
    HRM["心率带 (ANT+ / BLE)"] -- "ANT+ 心率" --> Edge
    HRM -. "BLE 心率 (可选)" .-> App
    Edge -- "自动同步" --> GC["Garmin Connect<br/>完整保留 Training Status / VO2max / Load"]
```

### 4.2 为什么要坚持用 Garmin Edge 记录？（Garmin Firstbeat 生理指标原理）

你可能会问：“既然 VeloShift 也能记录骑行并导出 `.fit` 文件，为什么还要多开一个 Garmin Edge？”

核心原因在于 **Garmin Connect 的 Firstbeat 生理算法架构**：
- **码表原生记录**：Garmin Edge 固件内置 Firstbeat 引擎，保存活动瞬间即在本地算出 **有氧/无氧训练效果 (`Training Effect`)**、**运动负荷 (`Exercise Load`)**，同步后无缝更新 **急性负荷 (`Acute Load`)**、**训练状态 (`Training Status`)**、**恢复时间 (`Recovery Time`)** 和 **骑行最大摄氧量 (`Cycling VO2max`)**。
- **手动导入第三方 `.fit`/`.tcx` 文件的痛点**：如果你在 Garmin Connect 网页端手动导入未认证第三方 App 生成的 `.fit` 文件，Garmin 会检查文件头中的 `Manufacturer / Product` 设备标识——非 Garmin 设备且未走官方合作云端 API（目前仅 Zwift、TrainerRoad、Rouvy、Tacx 等少数授权平台）的手动上传文件，通常会出现 **训练负荷 = 0、训练效果缺失、不刷新训练状态与 VO2max** 的情况。
- **重要前提**：想让 Garmin Edge 正常计算 **骑行 VO2max** 与 **训练状态**，码表必须同时收到 **功率数据（来自 KICKR CORE 2 的 ANT+ 功率通道）** 和 **心率数据（来自 ANT+ 心率带或佳明手表广播心率）**。

### 4.3 核心避坑：彻底解决 ANT+ FE-C 与 BLE 双端抢控冲突

> [!WARNING]
> **什么是双端抢控冲突？**
> 当 **VeloShift App** 通过 BLE 控制 KICKR CORE 2，而你的 **Garmin Edge** 同时还以 **智能骑行台 (`Smart Trainer / Indoor Trainer`, ANT+ FE-C)** 身份连着这台骑行台时，两端会同时向飞轮发阻力指令！
>
> **典型症状**：阻力莫名其妙锁死在固定瓦数、用 Zwift Click 虚拟换挡后过 2 秒阻力又被弹回原样、ERG 目标功率乱跳或完全不响应。

请严格按以下 **4 步** 配置 Garmin Edge，一劳永逸杜绝冲突：

#### 步骤 1：在 Garmin Edge 上禁用或移除“智能骑行台 (FE-C)”控制传感器
1. 打开 Garmin Edge，进入 **菜单 (`Menu`) > 传感器 (`Sensors`)**。
2. 在已配对传感器列表中仔细查看：同一台 KICKR CORE 2 可能会显示多个条目（如 **骑行台图标 `Smart Trainer / Indoor Trainer`**、**功率图标 `Power`**、**速度/踏频图标 `Speed/Cadence`**）。
3. 找到带有 **骑行台图标（FE-C 控制通道）** 的那一项，点进去选择 **移除 (`Remove`)**（如果以后完全不打算用码表直连），或者将状态开关设为 **停用 (`Disable` / 关闭)**（如果你想保留以便偶尔切回方案 A）。

#### 步骤 2：仅以“纯 ANT+ 功率传感器”身份重新配对 KICKR CORE 2
1. 轻踩几下脚踏唤醒 KICKR CORE 2。
2. 在 Garmin Edge 上进入 **菜单 (`Menu`) > 传感器 (`Sensors`) > 添加传感器 (`Add Sensor`) > 功率 (`Power`)**（**千万不要选** `Smart Trainer / Indoor Trainer`！）。
3. 在搜索结果中选择 **ANT+** 协议的 KICKR CORE 2 功率源（务必选 ANT+，不要选 BLE，以免占用骑行台蓝牙通道或产生协议重叠）。
4. **效果验证**：此时在传感器列表里，KICKR CORE 2 只是一个普通的 **功率计图标（Power）**（ANT+ Cycling Power 协议本身已包含踏频数据；若需速度也可再单独添加一个 ANT+ `Speed/Cadence` 传感器）。Garmin Edge 此时**只有只读权限，绝对无法下发任何阻力指令**！

#### 步骤 3：配置专属的室内骑行页面 (`Indoor` Profile)
1. 在 Garmin Edge 上选择（或新建）活动配置 **`Indoor`（室内骑行）**。
2. 进入 **活动配置 (`Activity Profiles`) > 室内 (`Indoor`) > GPS > 关 (`Off`)**。
3. 确认已配对你的 **ANT+ 心率带**（或开启佳明手表心率广播）。
4. 推荐数据页字段：`3s 功率 (3s Power)`、`踏频 (Cadence)`、`心率 (Heart Rate)`、`单圈功率 (Lap Power)`、`标准化功率 (NP)`、`时间 (Timer)`。

#### 步骤 4：每次室内骑行的“黄金启动顺序”
1. **清理后台抢连 App**：确保手机/平板/电脑上没有在后台运行 Wahoo Fitness App、Zwift 或其他骑行台软件（防止抢占 BLE 控制权）。
2. **唤醒硬件**：给 KICKR CORE 2 通电；按一下 Zwift Click 的 `+` 或 `-` 唤醒手柄（指示灯闪烁）。
3. **先连 VeloShift App**：在浏览器打开 VeloShift，依次通过 BLE 连接 **KICKR CORE 2** 和 **Zwift Click**，确认界面显示已获取骑行台控制权，试按 Click 确认虚拟档位或 ERG 控制正常。
4. **后开 Garmin Edge 开始记录**：
   - 打开 Garmin Edge，直接选择 **`Indoor` 活动配置**。
   - **切记：绝对不要进入 `训练 (Training) > 智能骑行台 (Smart Trainer)` 菜单！** 进入该菜单会迫使码表尝试接管骑行台。
   - 确认屏幕顶部 ANT+ 功率计与心率带图标亮起，直接按物理 **开始 (`Start`)** 键记录即可。

> [!TIP]
> **关于速度与里程差异的正常现象**
> 在方案 B 中，VeloShift 显示的速度与里程是基于“虚拟档位 + 虚拟坡度物理模型”计算的；而 Garmin Edge 读到的是骑行台飞轮的原始物理转速（Zwift Cog 固定单速，飞轮转速可能较慢或较快），因此**码表上的速度/里程可能与 VeloShift 不同**。这是完全正常的！室内训练所有核心指标（功率、NP、TSS、IF、训练负荷、VO2max、消耗热量）**只取决于功率与心率，与虚拟里程无关**。

> [!NOTE]
> **如何在方案 A（码表直连）与方案 B（VeloShift 控制）之间快速切换？**
> - **日常跑方案 B**：在码表 `Sensors` 中保持 `Smart Trainer (FE-C)` 为 **Disable（关闭）**，只启用 `ANT+ Power`。
> - **偶尔想用方案 A**：关闭 VeloShift 页面，在码表 `Sensors` 中重新开启 `Smart Trainer (FE-C)`，即可直接走 `Training > Smart Trainer` 控制骑行台。用完记得再把 `Smart Trainer` 关掉即可。

---

## 五、方案 C：从 VeloShift 导出 `.fit` / `.tcx`（无码表记录或数据合并）

如果你某次没带码表、码表没电，或者希望把 VeloShift 计算出的**虚拟速度、虚拟里程、爬升与虚拟档位信息**完整保留到骑行记录中，可以直接使用 VeloShift 内置的骑行记录与导出功能：

### 5.1 文件格式选择
- **`.fit`（Flexible and Interoperable Data Transfer，首选）**：二进制行业标准格式，体积小，完整支持功率、踏频、心率、速度、距离、分段 (Laps) 及扩展元数据，兼容 Garmin Connect、Strava、Intervals.icu、TrainingPeaks、GoldenCheetah。
- **`.tcx`（Training Center XML，备用）**：纯文本 XML 格式，易于人工排查或导入老旧分析软件，但不包含部分 FIT 专属高级字段。

### 5.2 导入到各大平台
- **Garmin Connect**：登录网页版 [connect.garmin.com](https://connect.garmin.com) → 点击右上角云朵上传图标 → **导入数据 (`Import Data`)** → 拖入 `.fit` 或 `.tcx` 文件。
- **Strava**：网页端右上角 `+` → **上传活动 (`Upload Activity`)** → 选择 **文件 (`File`)** 导入。
- **Intervals.icu**：在活动列表页点击 **上传 (`Upload`)** 直接拖入 `.fit` 文件（Intervals.icu 会基于功率与心率独立计算 Fitness / Fatigue / Form，不受 Garmin 限制）。

### 5.3 关于手动导入 Garmin Connect 与数据合并的注意事项
1. **避免重复记录**：如果同时用了 **方案 B（Garmin Edge 记录）** 又手动把 VeloShift 的 `.fit` 上传到 Garmin Connect，会导致当天出现**两条重复活动**，使周骑行时长和负荷翻倍！使用方案 B 时，通常只需保留 Garmin Edge 自动同步到 Garmin Connect / Strava 的那一条记录即可。
2. **仅用 VeloShift 导出却想要 Garmin 训练状态**：如第 4.2 节所述，直接手动导入第三方 `.fit` 文件到 Garmin Connect 通常不会计入 Firstbeat `Training Load / Training Status`。社区常见做法是借助 [FitFileTools](https://www.fitfiletools.com/)（`Device Changer` 工具）或 [GOTOES](https://gotoes.org/strava/) 合并心率流或修改设备标识后再上传；但最省心、零折腾的依然是直接采用 **方案 B（开机按一下 Garmin Edge 开始键）**。

---

## 六、常见问题排查清单 (Troubleshooting FAQ)

| 现象 | 常见原因 | 解决方案 |
| :--- | :--- | :--- |
| **阻力乱跳 / 换挡后 2 秒弹回 / ERG 卡死** | Garmin Edge 仍连着 **ANT+ FE-C 智能骑行台**，或手机后台开着 Wahoo/Zwift App | 在 Edge 的 `Menu > Sensors` 中彻底 **Disable / Remove** 骑行台图标（只保留 `ANT+ Power`）；杀掉手机/电脑其他骑行 App 后台 |
| **VeloShift 搜不到 KICKR CORE 2** | 骑行台的 3 个 BLE 通道已占满，或被系统蓝牙设置直接配对锁死 | 断开其他设备蓝牙连接；在电脑/手机系统蓝牙设置中**忘记/取消配对** KICKR CORE 2（Web Bluetooth 需由浏览器直接连接，不要在系统蓝牙面板配对）；断电重启骑行台 10 秒 |
| **Garmin Edge 没刷新训练状态 / VO2max** | 未连心率带，或只手动导入了第三方 `.fit` 文件 | 确认骑行时 Edge 同时收到 **ANT+ 功率 + 心率**，且由 Edge 直接记录并同步 |
| **心率带只能连一个设备怎么办？** | 老款纯单模心率带不支持多路并发 | 1) 双模心率带（如 Garmin HRM-Pro / Polar H10 / 迈金 H303 等）：**ANT+ 连 Garmin Edge，BLE 连 VeloShift**；2) 若只有纯 ANT+ 心率带：ANT+ 天生支持广播，可同时连 Garmin Edge 和 **KICKR CORE 2 的 KICKR Bridge**，由骑行台桥接给 VeloShift |
| **用 Zwift Cog 骑行链条异响较大** | 后拨未对准 Zwift Cog 中心线，或前盘挂大盘导致链条偏斜过大 | 微调后拨限位/微调旋钮使导轮正对 Zwift Cog；优先使用前小盘（或单盘系统居中位置）保持直线链线 |

---

## 参考资料

- Garmin Edge 530 / 540 / 830 / 840 / 1040 / 1050 官方用户手册（Indoor Trainer / Smart Trainer 控制模式与传感器管理）
- Wahoo Fitness 官方规格文档（Wahoo KICKR CORE 2：ANT+ / ANT+ FE-C / 3x BLE / WiFi / KICKR Bridge / 自动校准）
- Garmin Connect IQ SDK 文档（`Toybox.BluetoothLowEnergy`：20-byte ATT MTU、3 Profile 限制、配对持久化说明）
- Intervals.icu & Garmin Connect 官方同步与 Firstbeat 训练状态计算机制说明
