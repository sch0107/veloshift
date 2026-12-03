import type { Language } from './types';

export type { Language };

const en = {
  // Brand & Header
  'app.name': 'VeloShift',
  'app.tagline': 'Standalone Virtual Shifting & ERG Controller',
  'app.subtitle': 'Wahoo KICKR CORE 2 · Zwift Click & Cog v2 · Garmin Edge Hybrid',
  'app.langToggle': '中文',

  // Navigation Tabs
  'nav.cockpit': 'Cockpit',
  'nav.workouts': 'Workouts',
  'nav.garminGuide': 'Garmin Guide',
  'nav.settings': 'Settings',
  'nav.inspector': 'BLE Inspector',

  // Transport Mode & Browser Support
  'transport.ble': 'BLE Hardware',
  'transport.simulator': 'Simulator Demo',
  'transport.bleHint': 'Direct Web Bluetooth control for KICKR CORE 2 & Zwift Click',
  'transport.simHint': 'Interactive offline physics simulator — test shifting, ERG & workouts with no hardware',
  'ble.unsupportedTitle': 'Web Bluetooth Not Available in This Browser',
  'ble.unsupportedBody':
    'Use Chrome or Edge on macOS, Windows, or Android (HTTPS or localhost), or Bluefy on iOS. You can explore every feature right now in Simulator Demo mode.',
  'ble.switchToSim': 'Switch to Simulator Demo',

  // Devices Panel
  'devices.title': 'Devices',
  'devices.trainer': 'Smart Trainer',
  'devices.trainerSubtitle': 'KICKR CORE 2 / FTMS',
  'devices.shifter': 'Virtual Shifter',
  'devices.shifterSubtitle': 'Zwift Click v1/v2 / Ride',
  'devices.hrm': 'Heart Rate',
  'devices.hrmSubtitle': 'BLE HRM (Optional)',
  'devices.connect': 'Connect',
  'devices.disconnect': 'Disconnect',
  'devices.scanAll': 'All BLE Devices',
  'devices.status.disconnected': 'Disconnected',
  'devices.status.connecting': 'Connecting…',
  'devices.status.connected': 'Connected',
  'devices.status.reconnecting': 'Reconnecting…',
  'devices.status.error': 'Error',
  'devices.battery': 'Battery',
  'devices.firmware': 'FW',
  'devices.protocol': 'Protocol',
  'devices.noDevice': 'Not paired',

  // Control Modes
  'mode.label': 'Control Mode',
  'mode.VIRTUAL_SHIFT': 'Virtual Shift',
  'mode.ERG': 'ERG Power',
  'mode.SIM_GRADE': 'SIM Grade',
  'mode.RESISTANCE': 'Resistance',
  'mode.toggleErgToShift': 'Switch to Virtual Shift',
  'mode.toggleShiftToErg': 'Switch to ERG Mode',
  'mode.ergActiveBadge': 'ERG LOCKED',
  'mode.virtualShiftBadge': 'VIRTUAL SHIFT',
  'mode.simGradeBadge': 'SLOPE SIM',
  'mode.resistanceBadge': 'RESISTANCE',

  // Shift Engines
  'engine.label': 'Shift Engine',
  'engine.AUTO': 'Auto (Prefer Native ZVS)',
  'engine.NATIVE_ZVS': 'Native ZVS (KICKR 0xFC82)',
  'engine.FTMS_SIM': 'FTMS SIM Physics (0x11)',
  'engine.FTMS_ERG_CURVE': 'FTMS ERG Curve (0x05)',
  'engine.active': 'Active Engine',

  // Cockpit Metrics & Controls
  'metric.power': 'Power',
  'metric.power3s': '3s Power',
  'metric.targetPower': 'Target',
  'metric.cadence': 'Cadence',
  'metric.speed': 'Virtual Speed',
  'metric.heartRate': 'Heart Rate',
  'metric.gear': 'Virtual Gear',
  'metric.ratio': 'Ratio',
  'metric.grade': 'Road Grade',
  'metric.resistance': 'Resistance',
  'metric.elapsed': 'Time',
  'metric.distance': 'Distance',
  'metric.avgPower': 'Avg Power',
  'metric.maxPower': 'Max Power',
  'metric.np': 'NP',
  'metric.if': 'IF',
  'metric.tss': 'TSS',
  'metric.work': 'Work',
  'metric.avgCadence': 'Avg Cadence',
  'metric.avgHr': 'Avg HR',
  'metric.maxHr': 'Max HR',
  'metric.wattsUnit': 'W',
  'metric.rpmUnit': 'RPM',
  'metric.kmhUnit': 'km/h',
  'metric.bpmUnit': 'BPM',
  'metric.kmUnit': 'km',
  'metric.kjUnit': 'kJ',

  'controls.shiftUp': 'Shift Up (+)',
  'controls.shiftDown': 'Shift Down (-)',
  'controls.ergMinus': '-{step}W',
  'controls.ergPlus': '+{step}W',
  'controls.gradeMinus': '-{step}%',
  'controls.gradePlus': '+{step}%',
  'controls.targetWatts': 'ERG Target Power',
  'controls.gradeSlope': 'Virtual Road Slope',
  'controls.resistanceLevel': 'Brake Resistance',
  'controls.virtualShifterTitle': 'Virtual Zwift Click Pad',
  'controls.virtualShifterHint': 'Test single press, long-press, or chord actions directly from the screen',
  'controls.lastEvent': 'Last Shifter Event',

  // Safety & Transition Alerts
  'alert.spiralGuardTitle': 'ERG Spiral-of-Death Guard Active',
  'alert.spiralGuardBody':
    'Cadence dropped below 45 RPM — power temporarily reduced to recovery floor. Spin back above 65 RPM to ramp smoothly back to target.',
  'alert.bumplessEnabled': 'Bumpless Gear Matching ON',
  'alert.ergPausedByShifter': 'Workout ERG paused by shifter — press ERG toggle to resume interval target',

  // Click v2 Right-Only Guidance & Lockout Warning
  'shifter.title': 'Zwift Click / Ride Configuration',
  'shifter.presetLabel': 'Controller Preset',
  'shifter.preset.click_v2_right_only': 'Click v2 Right-Only (Recommended · No 60s Lockout)',
  'shifter.preset.click_v2_dual': 'Click v2 Dual-Pod (Left + Right)',
  'shifter.preset.click_v1': 'Click v1 (Classic 2-Button +/-)',
  'shifter.preset.zwift_ride': 'Zwift Ride Dual Handlebars',
  'shifter.preset.custom': 'Custom Learned Mapping',
  'shifter.rightOnlyBannerTitle': 'Click v2 Pro Tip: Use Right-Side-Only Mode (Zero Zwift App Needed)',
  'shifter.rightOnlyBannerBody':
    'Wake ONLY the Right pod (+ / A / B / Y / Z) and leave the Left pod asleep. Connecting directly to the Right pod completely bypasses Zwift Click v2\'s 60-second Left-pod lockout while giving you 5 buttons (+ Shift Up, B Shift Down, Z Toggle ERG, Y +10W / Skip, A Long-Press Toggle ERG).',
  'shifter.lockoutTitle': 'Zwift Click v2 60-Second Left-Pod Lockout Detected',
  'shifter.lockoutBody':
    'Notifications stopped ~60s after connecting. Fix permanently by switching to Right-Side-Only Mode (leave Left pod asleep), OR open the free Zwift pairing screen for 20 seconds once every 24h to refresh the Left pod token, then close Zwift and reconnect.',
  'shifter.firmwareCaution':
    'Firmware Tip: Avoid updating Zwift Click v2 firmware via Zwift Companion until verified safe by the open-source community.',
  'shifter.bindingsTitle': 'Button Bindings & Learn Wizard',
  'shifter.learnButton': 'Press to Bind',
  'shifter.learningPrompt': 'Listening for {action}… Press any button on your Zwift Click now',
  'shifter.cancelLearn': 'Cancel',
  'shifter.resetPreset': 'Reset to Preset Defaults',
  'shifter.colButton': 'Button / Mask',
  'shifter.colGesture': 'Gesture',
  'shifter.colAction': 'Action',
  'shifter.gesture.press': 'Short Press',
  'shifter.gesture.long_press': 'Long Press',
  'shifter.gesture.chord': 'Combo / Chord',

  // Shifter Actions
  'action.SHIFT_UP': 'Shift Up (Harder)',
  'action.SHIFT_DOWN': 'Shift Down (Easier)',
  'action.TOGGLE_ERG': 'Toggle ERG ↔ Virtual Shift',
  'action.ERG_UP': 'ERG Target +Step',
  'action.ERG_DOWN': 'ERG Target -Step',
  'action.GRADE_UP': 'Road Grade +Step',
  'action.GRADE_DOWN': 'Road Grade -Step',
  'action.WORKOUT_SKIP': 'Skip Workout Step',
  'action.NONE': 'Unassigned',

  // Workouts
  'workout.title': 'Structured ERG Workouts',
  'workout.library': 'Built-in Workouts',
  'workout.import': 'Import .ZWO / .ERG / .MRC',
  'workout.importSuccess': 'Loaded workout: {name}',
  'workout.importError': 'Could not parse workout file',
  'workout.start': 'Start Workout',
  'workout.pause': 'Pause',
  'workout.resume': 'Resume',
  'workout.stop': 'Stop',
  'workout.prevStep': 'Prev Step',
  'workout.nextStep': 'Next Step',
  'workout.bias': 'Intensity Bias',
  'workout.currentStep': 'Current Interval',
  'workout.nextUp': 'Up Next',
  'workout.stepRemaining': 'Step Remaining',
  'workout.totalRemaining': 'Total Remaining',
  'workout.completed': 'Workout Completed!',
  'workout.noWorkout': 'Select a built-in workout or import a .zwo / .erg / .mrc file.',
  'workout.status.idle': 'Ready',
  'workout.status.running': 'Running',
  'workout.status.paused': 'Paused',
  'workout.status.completed': 'Completed',
  'workout.stepType.warmup': 'Warmup',
  'workout.stepType.steady': 'Steady',
  'workout.stepType.interval': 'Interval',
  'workout.stepType.recovery': 'Recovery',
  'workout.stepType.cooldown': 'Cooldown',
  'workout.stepType.freeride': 'Free Ride',

  // Ride Recording & Export
  'ride.recording': 'Recording',
  'ride.startRecord': 'Start Ride',
  'ride.pauseRecord': 'Pause Ride',
  'ride.resumeRecord': 'Resume Ride',
  'ride.resetRide': 'Reset',
  'ride.exportTitle': 'Export Activity File',
  'ride.exportFit': 'Export .FIT (Recommended)',
  'ride.exportTcx': 'Export .TCX (XML)',
  'ride.exportCsv': 'Export .CSV',
  'ride.exportJson': 'Export .JSON',
  'ride.exportGarminNote':
    'Hybrid Tip: If your Garmin Edge already recorded this ride via ANT+ Power + HR, keep Edge\'s sync to avoid duplicate activities and preserve Firstbeat Training Load / VO2max.',

  // Settings & Drivetrain
  'settings.title': 'Rider, Drivetrain & Protocol Settings',
  'settings.riderSection': 'Rider & Bike Physics',
  'settings.ftp': 'FTP (Watts)',
  'settings.riderWeight': 'Rider Weight (kg)',
  'settings.bikeWeight': 'Bike Weight (kg)',
  'settings.wheelCircumference': 'Wheel Circumference (mm)',
  'settings.physicalGearRatio': 'Physical Ratio (Chainring ÷ 14T Cog)',
  'settings.ergStep': 'ERG Step Increment (W)',
  'settings.gradeStep': 'Grade Step Increment (%)',
  'settings.drivetrainSection': 'Virtual Drivetrain Profile',
  'settings.drivetrain.zwift_24': 'Zwift 1×24 Mixed-Terrain (0.75–5.49)',
  'settings.drivetrain.road_52_36': 'Road Mid-Compact 2×12 (52/36 × 11–30)',
  'settings.drivetrain.climbing_50_34': 'Climbing Compact 2×12 (50/34 × 11–34)',
  'settings.drivetrain.gravel_1x12': 'Gravel 1×12 (42T × 10–44)',
  'settings.safetySection': 'Transitions & Safety Guards',
  'settings.bumplessGearMatch': 'Bumpless Gear Matching (ERG → Virtual Shift)',
  'settings.bumplessGearMatchDesc':
    'Automatically selects the closest virtual gear to match current ERG watts and cadence with zero resistance cliff.',
  'settings.spiralOfDeathGuard': 'ERG Spiral-of-Death Protection',
  'settings.spiralOfDeathGuardDesc':
    'Drops target power to a safe recovery floor if cadence falls below 45 RPM for 3s, then ramps back smoothly above 65 RPM.',
  'settings.ergResumePolicy': 'Virtual Shift → ERG Transition Policy',
  'settings.ergResumePolicy.resume_target': 'Resume Saved / Workout Target Watts',
  'settings.ergResumePolicy.lock_current_power': 'Lock Current 3s Power (Nearest 5W)',

  // Garmin Edge Hybrid Workflow Guide
  'garmin.title': 'Garmin Edge + KICKR CORE 2 Hybrid Setup Checklist',
  'garmin.subtitle':
    'Let VeloShift control Virtual Shifting & ERG over BLE while Garmin Edge records via ANT+ Power + HR — preserving native Garmin Training Status, VO2max & Exercise Load with zero dual-control conflict.',
  'garmin.step1Title': '1. Disable Smart Trainer (ANT+ FE-C) on Garmin Edge',
  'garmin.step1Desc':
    'Open Menu > Sensors on Edge. Find the KICKR CORE 2 entry with the Smart Trainer / Indoor Trainer icon (FE-C) and set it to Disable (or Remove). Leaving FE-C active causes resistance fighting and gear snap-back.',
  'garmin.step2Title': '2. Pair KICKR CORE 2 as Read-Only ANT+ Power Sensor',
  'garmin.step2Desc':
    'Go to Menu > Sensors > Add Sensor > Power (NOT Smart Trainer) and select the ANT+ KICKR CORE 2 power source. ANT+ Power includes cadence and is strictly read-only.',
  'garmin.step3Title': '3. Use Indoor Profile (GPS Off) + ANT+ Heart Rate Monitor',
  'garmin.step3Desc':
    'Select an Indoor activity profile with GPS turned Off and pair your ANT+ HRM (or Garmin watch HR broadcast). Both Power and HR are required for Firstbeat Cycling VO2max & Training Load.',
  'garmin.step4Title': '4. Follow the Golden Startup Order Every Ride',
  'garmin.step4Desc':
    'Close background Wahoo/Zwift apps → Connect KICKR CORE 2 & Zwift Click in VeloShift first → Press Start directly on Edge Indoor profile (NEVER enter Training > Smart Trainer menu).',
  'garmin.noteSpeedTitle': 'Why do speed & distance differ between Edge and VeloShift?',
  'garmin.noteSpeedDesc':
    'Totally normal: VeloShift computes virtual speed from virtual gear + slope, while Edge reads the physical flywheel speed on the single-speed Zwift Cog. All key training metrics (Power, NP, TSS, Training Load, VO2max) depend solely on Power and Heart Rate.',
  'garmin.noteCiqTitle': 'Why can\'t Garmin Edge connect directly to Zwift Click?',
  'garmin.noteCiqDesc':
    'Zwift Click uses a proprietary BLE protocol (not ANT+ Shifting), and Garmin Connect IQ BLE has a fixed 20-byte ATT MTU, no persistent bonding, and cannot override native trainer control. VeloShift bridges that gap cleanly.',
  'garmin.zeroAppTitle': 'Want a Zero-App Pure ERG Ride?',
  'garmin.zeroAppDesc':
    'Close VeloShift, re-enable Smart Trainer (ANT+ FE-C) in Edge Sensors, and launch Training > Smart Trainer > Set Target Power or Follow a Workout (Garmin Connect / Intervals.icu / TrainingPeaks). Disable FE-C again when returning to VeloShift.',

  // BLE Raw Inspector
  'inspector.title': 'Raw BLE Packet Inspector',
  'inspector.subtitle': 'Live RX/TX hex frames across Trainer (FTMS / ZVS), Shifter (0x37 / 0x23), and HRM',
  'inspector.filterAll': 'All',
  'inspector.filterTrainer': 'Trainer',
  'inspector.filterShifter': 'Shifter',
  'inspector.filterHrm': 'HRM',
  'inspector.clear': 'Clear Log',
  'inspector.copy': 'Copy Log',
  'inspector.empty': 'No BLE packets captured yet. Connect a device or switch to Simulator Demo to inspect live frames.',
  'inspector.colTime': 'Time',
  'inspector.colDevice': 'Device',
  'inspector.colDir': 'Dir',
  'inspector.colChar': 'Char',
  'inspector.colHex': 'Hex Payload',
  'inspector.colDecoded': 'Decoded',
} as const;

export type TranslationKey = keyof typeof en;

const zhCN: Record<TranslationKey, string> = {
  // Brand & Header
  'app.name': 'VeloShift',
  'app.tagline': '脱离 Zwift 的独立虚拟变速与 ERG 控制器',
  'app.subtitle': 'Wahoo KICKR CORE 2 · Zwift Click & Cog v2 · Garmin Edge 混合工作流',
  'app.langToggle': 'EN',

  // Navigation Tabs
  'nav.cockpit': '骑行仪表盘',
  'nav.workouts': 'ERG 课表',
  'nav.garminGuide': 'Garmin 指南',
  'nav.settings': '设置与协议',
  'nav.inspector': 'BLE 抓包',

  // Transport Mode & Browser Support
  'transport.ble': '真实蓝牙硬件',
  'transport.simulator': '模拟器演示',
  'transport.bleHint': '通过 Web Bluetooth 直接连接控制 KICKR CORE 2 与 Zwift Click',
  'transport.simHint': '内置物理模拟器 — 无需硬件即可完整体验虚拟变速、ERG 一键切换与课表',
  'ble.unsupportedTitle': '当前浏览器不支持 Web Bluetooth',
  'ble.unsupportedBody':
    '请使用 macOS / Windows / Android 上的 Chrome 或 Edge（HTTPS 或 localhost），iOS 请使用 Bluefy 浏览器。你也可以立即切换到「模拟器演示」体验全部功能。',
  'ble.switchToSim': '切换到模拟器演示',

  // Devices Panel
  'devices.title': '蓝牙设备连接',
  'devices.trainer': '智能骑行台',
  'devices.trainerSubtitle': 'KICKR CORE 2 / FTMS',
  'devices.shifter': '虚拟变速手柄',
  'devices.shifterSubtitle': 'Zwift Click v1/v2 / Ride',
  'devices.hrm': '心率带',
  'devices.hrmSubtitle': 'BLE 心率计（可选）',
  'devices.connect': '连接',
  'devices.disconnect': '断开',
  'devices.scanAll': '扫描全部蓝牙设备',
  'devices.status.disconnected': '未连接',
  'devices.status.connecting': '连接中…',
  'devices.status.connected': '已连接',
  'devices.status.reconnecting': '重连中…',
  'devices.status.error': '连接异常',
  'devices.battery': '电量',
  'devices.firmware': '固件',
  'devices.protocol': '协议',
  'devices.noDevice': '未配对',

  // Control Modes
  'mode.label': '控制模式',
  'mode.VIRTUAL_SHIFT': '虚拟变速',
  'mode.ERG': 'ERG 恒功率',
  'mode.SIM_GRADE': '坡度模拟',
  'mode.RESISTANCE': '固定阻力',
  'mode.toggleErgToShift': '切到虚拟变速',
  'mode.toggleShiftToErg': '一键开启 ERG',
  'mode.ergActiveBadge': 'ERG 功率锁定',
  'mode.virtualShiftBadge': '虚拟变速',
  'mode.simGradeBadge': '坡度模拟',
  'mode.resistanceBadge': '阻力模式',

  // Shift Engines
  'engine.label': '虚拟变速引擎',
  'engine.AUTO': '自动（优先原生 ZVS）',
  'engine.NATIVE_ZVS': 'KICKR 原生虚拟变速 (0xFC82)',
  'engine.FTMS_SIM': '标准 FTMS 坡度物理引擎 (0x11)',
  'engine.FTMS_ERG_CURVE': 'FTMS ERG 功率曲线兜底 (0x05)',
  'engine.active': '当前生效引擎',

  // Cockpit Metrics & Controls
  'metric.power': '实时功率',
  'metric.power3s': '3秒功率',
  'metric.targetPower': '目标功率',
  'metric.cadence': '踏频',
  'metric.speed': '虚拟速度',
  'metric.heartRate': '心率',
  'metric.gear': '虚拟档位',
  'metric.ratio': '虚拟齿比',
  'metric.grade': '模拟坡度',
  'metric.resistance': '制动阻力',
  'metric.elapsed': '骑行时长',
  'metric.distance': '虚拟里程',
  'metric.avgPower': '平均功率',
  'metric.maxPower': '最大功率',
  'metric.np': '标准化功率 NP',
  'metric.if': '强度系数 IF',
  'metric.tss': '训练压力 TSS',
  'metric.work': '总做功',
  'metric.avgCadence': '平均踏频',
  'metric.avgHr': '平均心率',
  'metric.maxHr': '最大心率',
  'metric.wattsUnit': 'W',
  'metric.rpmUnit': 'RPM',
  'metric.kmhUnit': 'km/h',
  'metric.bpmUnit': 'BPM',
  'metric.kmUnit': 'km',
  'metric.kjUnit': 'kJ',

  'controls.shiftUp': '升档变重 (+)',
  'controls.shiftDown': '降档变轻 (-)',
  'controls.ergMinus': '-{step}W',
  'controls.ergPlus': '+{step}W',
  'controls.gradeMinus': '-{step}%',
  'controls.gradePlus': '+{step}%',
  'controls.targetWatts': 'ERG 目标瓦数',
  'controls.gradeSlope': '虚拟道路坡度',
  'controls.resistanceLevel': '固定阻力百分比',
  'controls.virtualShifterTitle': '虚拟 Zwift Click 模拟按键面板',
  'controls.virtualShifterHint': '支持直接点击屏幕模拟单击、长按或组合键，随时测试换挡与 ERG 切换',
  'controls.lastEvent': '最近按键事件',

  // Safety & Transition Alerts
  'alert.spiralGuardTitle': 'ERG 死亡螺旋防卡死保护已触发',
  'alert.spiralGuardBody':
    '踏频持续低于 45 RPM，系统已临时降低目标阻力防止踩死。请将踏频恢复至 65 RPM 以上，功率将平滑爬升回目标值。',
  'alert.bumplessEnabled': '无感匹配档位已开启',
  'alert.ergPausedByShifter': '课表 ERG 已被手柄暂停 — 再次按下 ERG 切换键即可无缝恢复当前分段目标瓦数',

  // Click v2 Right-Only Guidance & Lockout Warning
  'shifter.title': 'Zwift Click / Ride 手柄按键配置',
  'shifter.presetLabel': '手柄预设方案',
  'shifter.preset.click_v2_right_only': 'Click v2 仅右手柄模式（强烈推荐 · 永久绕过 60 秒断连）',
  'shifter.preset.click_v2_dual': 'Click v2 双手柄模式（左+右）',
  'shifter.preset.click_v1': 'Click v1 经典双键版（+ / -）',
  'shifter.preset.zwift_ride': 'Zwift Ride 一体式双柄',
  'shifter.preset.custom': '自定义学习按键',
  'shifter.rightOnlyBannerTitle': 'Click v2 避坑秘籍：推荐「仅右手柄模式」（彻底摆脱 Zwift App）',
  'shifter.rightOnlyBannerBody':
    '配对时只按右侧手柄（+ / A / B / Y / Z）唤醒，不要唤醒左手柄！直连右手柄可 100% 绕过 Click v2 左主控 60 秒加密断连锁定，且单手 5 键即可搞定全部操作：+ 升档、B 降档、Z 一键开关 ERG、Y 加 10W/跳段、长按 A 切换 ERG。',
  'shifter.lockoutTitle': '检测到 Zwift Click v2 左手柄 60 秒安全断连锁定',
  'shifter.lockoutBody':
    '连接约 60 秒后按键通知已停止。推荐永久解决方案：切换为「仅右手柄模式」（让左手柄保持休眠）；或者每 24 小时打开一次免费版 Zwift 配对界面约 20 秒刷新左手柄令牌，关闭 Zwift 后再重连 VeloShift。',
  'shifter.firmwareCaution':
    '固件提醒：在开源社区验证确认前，请勿通过 Zwift Companion 随意升级 Zwift Click v2 新固件。',
  'shifter.bindingsTitle': '按键映射与 10 秒学习向导',
  'shifter.learnButton': '按下手柄绑定',
  'shifter.learningPrompt': '正在监听「{action}」… 请立即按下你的 Zwift Click 按键',
  'shifter.cancelLearn': '取消绑定',
  'shifter.resetPreset': '恢复当前预设默认映射',
  'shifter.colButton': '按键 / 掩码',
  'shifter.colGesture': '触发手势',
  'shifter.colAction': '绑定功能',
  'shifter.gesture.press': '短按',
  'shifter.gesture.long_press': '长按',
  'shifter.gesture.chord': '组合键',

  // Shifter Actions
  'action.SHIFT_UP': '升档（变重）',
  'action.SHIFT_DOWN': '降档（变轻）',
  'action.TOGGLE_ERG': '一键切换 ERG ↔ 虚拟变速',
  'action.ERG_UP': 'ERG 功率上调',
  'action.ERG_DOWN': 'ERG 功率下调',
  'action.GRADE_UP': '坡度增加',
  'action.GRADE_DOWN': '坡度减小',
  'action.WORKOUT_SKIP': '跳过当前课表分段',
  'action.NONE': '未分配',

  // Workouts
  'workout.title': '结构化 ERG 功率课表',
  'workout.library': '内置经典课表',
  'workout.import': '导入 .ZWO / .ERG / .MRC',
  'workout.importSuccess': '已加载课表：{name}',
  'workout.importError': '无法解析该课表文件，请检查格式',
  'workout.start': '开始课表',
  'workout.pause': '暂停',
  'workout.resume': '继续',
  'workout.stop': '结束课表',
  'workout.prevStep': '上一段',
  'workout.nextStep': '下一段',
  'workout.bias': '强度偏置',
  'workout.currentStep': '当前分段',
  'workout.nextUp': '下一分段',
  'workout.stepRemaining': '本段剩余',
  'workout.totalRemaining': '总计剩余',
  'workout.completed': '课表已完成！',
  'workout.noWorkout': '请选择一个内置课表，或导入 .zwo / .erg / .mrc 功率课表文件。',
  'workout.status.idle': '待开始',
  'workout.status.running': '进行中',
  'workout.status.paused': '已暂停',
  'workout.status.completed': '已完成',
  'workout.stepType.warmup': '热身',
  'workout.stepType.steady': '稳态',
  'workout.stepType.interval': '间歇',
  'workout.stepType.recovery': '恢复',
  'workout.stepType.cooldown': '冷身',
  'workout.stepType.freeride': '自由骑行',

  // Ride Recording & Export
  'ride.recording': '记录中',
  'ride.startRecord': '开始记录',
  'ride.pauseRecord': '暂停记录',
  'ride.resumeRecord': '继续记录',
  'ride.resetRide': '重置数据',
  'ride.exportTitle': '导出骑行记录文件',
  'ride.exportFit': '导出 .FIT（推荐 · 通用标准）',
  'ride.exportTcx': '导出 .TCX（XML 备用）',
  'ride.exportCsv': '导出 .CSV',
  'ride.exportJson': '导出 .JSON',
  'ride.exportGarminNote':
    '混合工作流提醒：若本次已用 Garmin Edge 通过 ANT+ 功率 + 心率原生记录，保留码表同步即可，避免在 Garmin Connect 产生重复活动并完整保留 Firstbeat 训练负荷与 VO2max。',

  // Settings & Drivetrain
  'settings.title': '骑手参数、虚拟传动与协议设置',
  'settings.riderSection': '骑手与物理模拟参数',
  'settings.ftp': 'FTP 阈值功率 (W)',
  'settings.riderWeight': '骑手体重 (kg)',
  'settings.bikeWeight': '车辆重量 (kg)',
  'settings.wheelCircumference': '轮组周长 (mm)',
  'settings.physicalGearRatio': '物理传动比（牙盘齿数 ÷ 14T Cog）',
  'settings.ergStep': 'ERG 单次微调步长 (W)',
  'settings.gradeStep': '坡度单次微调步长 (%)',
  'settings.drivetrainSection': '虚拟套件齿比方案',
  'settings.drivetrain.zwift_24': 'Zwift 原厂 1×24 综合虚拟变速 (0.75–5.49)',
  'settings.drivetrain.road_52_36': '公路半压缩盘 2×12 (52/36 × 11–30)',
  'settings.drivetrain.climbing_50_34': '爬坡压缩盘 2×12 (50/34 × 11–34)',
  'settings.drivetrain.gravel_1x12': 'Gravel 单盘 1×12 (42T × 10–44)',
  'settings.safetySection': '模式切换与防卡死保护',
  'settings.bumplessGearMatch': '无感档位匹配（ERG → 虚拟变速）',
  'settings.bumplessGearMatchDesc':
    '从 ERG 切回虚拟变速时，自动匹配与当前踏频和功率最接近的虚拟档位，消除脚感突变。',
  'settings.spiralOfDeathGuard': 'ERG 死亡螺旋防卡死保护',
  'settings.spiralOfDeathGuardDesc':
    '当 ERG 模式下踏频连续 3 秒低于 45 RPM 时自动释放阻力至安全恢复值，踏频回到 65 RPM 以上后平滑恢复。',
  'settings.ergResumePolicy': '虚拟变速 → ERG 切换策略',
  'settings.ergResumePolicy.resume_target': '恢复已设定目标 / 课表目标瓦数',
  'settings.ergResumePolicy.lock_current_power': '锁定当前 3 秒平均功率（四舍五入至 5W）',

  // Garmin Edge Hybrid Workflow Guide
  'garmin.title': 'Garmin Edge + KICKR CORE 2 黄金混合工作流检查清单',
  'garmin.subtitle':
    'VeloShift 走 BLE 控制虚拟变速与 ERG，Garmin Edge 走 ANT+ 只读记录功率与心率 — 零双端抢控冲突，原生保留 Garmin 训练状态、VO2max 与训练负荷。',
  'garmin.step1Title': '1. 在 Garmin Edge 上停用/移除「智能骑行台 (ANT+ FE-C)」',
  'garmin.step1Desc':
    '进入码表「菜单 > 传感器」，找到带骑行台图标的 KICKR CORE 2（FE-C 控制通道），设为停用 (Disable) 或移除。若保留开启，码表会与 VeloShift 双端抢控导致阻力乱跳或换挡弹回。',
  'garmin.step2Title': '2. 仅以只读「ANT+ 功率传感器」重新配对 KICKR CORE 2',
  'garmin.step2Desc':
    '进入「菜单 > 传感器 > 添加传感器 > 功率 (Power)」（千万不要选智能骑行台！），选择 ANT+ 协议的 KICKR CORE 2。ANT+ 功率协议自带踏频且只有只读权限，绝对不会干扰阻力。',
  'garmin.step3Title': '3. 使用 Indoor 室内配置（关 GPS）并连接 ANT+ 心率带',
  'garmin.step3Desc':
    '选择或新建 Indoor 室内骑行配置，确认 GPS 设为关 (Off)，并连接 ANT+ 心率带或佳明手表心率广播。码表同时收到功率与心率才能计算骑行 VO2max 与训练状态。',
  'garmin.step4Title': '4. 每次骑行遵守「黄金启动顺序」',
  'garmin.step4Desc':
    '先关掉手机/电脑后台的 Wahoo/Zwift App → 在 VeloShift 里连接 KICKR CORE 2 和 Zwift Click → 最后直接打开 Edge 的 Indoor 配置按物理 Start 键记录（切勿进入「训练 > 智能骑行台」菜单！）。',
  'garmin.noteSpeedTitle': '为什么码表与 VeloShift 的速度和里程不一致？',
  'garmin.noteSpeedDesc':
    '完全正常！VeloShift 按虚拟齿比与坡度计算虚拟速度，而码表读取的是单速 Zwift Cog 飞轮物理转速。所有核心生理指标（功率、NP、TSS、训练负荷、VO2max）均只取决于功率与心率，与虚拟里程无关。',
  'garmin.noteCiqTitle': '为什么不能把 Zwift Click 直接配对给 Garmin Edge？',
  'garmin.noteCiqDesc':
    'Zwift Click 使用私有 BLE 协议（并非 ANT+ 电变协议）；Garmin Connect IQ 蓝牙接口固定 20 字节 MTU、缺乏持久配对且无法接管底层 FE-C 控制引擎。通过 VeloShift 桥接是目前最稳定的解法。',
  'garmin.zeroAppTitle': '偶尔想用纯码表零 App 跑 ERG 课表？',
  'garmin.zeroAppDesc':
    '关闭 VeloShift 页面，在码表「传感器」中重新启用 Smart Trainer (FE-C)，即可通过「训练 > 智能骑行台 > 设定目标功率 / 跟随训练课程」（同步自 Garmin Connect / Intervals.icu / TrainingPeaks）直控骑行台；用完记得再停用 FE-C。',

  // BLE Raw Inspector
  'inspector.title': '原始 BLE 数据包实时抓包器',
  'inspector.subtitle': '实时查看骑行台 (FTMS / ZVS)、手柄 (0x37 / 0x23) 与心率带的 RX/TX 十六进制帧',
  'inspector.filterAll': '全部',
  'inspector.filterTrainer': '骑行台',
  'inspector.filterShifter': '变速手柄',
  'inspector.filterHrm': '心率带',
  'inspector.clear': '清空日志',
  'inspector.copy': '复制日志',
  'inspector.empty': '暂未捕获 BLE 数据包。连接蓝牙设备或切换至「模拟器演示」即可查看实时协议帧。',
  'inspector.colTime': '时间',
  'inspector.colDevice': '设备',
  'inspector.colDir': '方向',
  'inspector.colChar': '特征值',
  'inspector.colHex': '十六进制数据',
  'inspector.colDecoded': '解码说明',
};

export const dictionaries: Record<Language, Record<TranslationKey, string>> = {
  'zh-CN': zhCN,
  en,
};

/**
 * Typed bilingual translation lookup with optional `{param}` interpolation.
 */
export function t(
  lang: Language,
  key: TranslationKey,
  params?: Record<string, string | number>,
): string {
  const dict = dictionaries[lang] ?? dictionaries['zh-CN'];
  let text = dict[key] ?? en[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replaceAll(`{${k}}`, String(v));
    }
  }
  return text;
}
