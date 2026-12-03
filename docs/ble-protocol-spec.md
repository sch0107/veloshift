# VeloShift — BLE Hardware & Protocol Technical Specification

> **Target Hardware:** Wahoo KICKR CORE 2 + Zwift Cog v2 + Zwift Click (v1 & v2)  
> **Target Runtime:** Standalone Web Bluetooth / Progressive Web App (PWA) — **no Zwift subscription or desktop app required**  
> **Scope:** Verified hardware specifications, GATT UUIDs, wire-level packet layouts, handshakes, encryption/lockout behavior, dual-engine Virtual Shifting & ERG control architecture, and Web Bluetooth cross-platform constraints.

---

## Table of Contents

1. [Executive Summary & Key Architectural Decisions](#1-executive-summary--key-architectural-decisions)
2. [Wahoo KICKR CORE 2 — Hardware & Connectivity Specification](#2-wahoo-kickr-core-2--hardware--connectivity-specification)
3. [Zwift Cog v2 & Zwift Click (v1 / v2) — BLE Protocol Specification](#3-zwift-cog-v2--zwift-click-v1--v2--ble-protocol-specification)
4. [Trainer Control Protocols — FTMS (`0x1826`), Native ZVS (`0xFC82`), and Wahoo Legacy (`A026E005`)](#4-trainer-control-protocols--ftms-0x1826-native-zvs-0xfc82-and-wahoo-legacy-a026e005)
5. [Telemetry Characteristics — Exact Flags & Byte-Level Parsing](#5-telemetry-characteristics--exact-flags--byte-level-parsing)
6. [Virtual Shifting & ERG Mode Control Architecture](#6-virtual-shifting--erg-mode-control-architecture)
7. [Web Bluetooth API Support, Browser Matrix & Implementation Caveats](#7-web-bluetooth-api-support-browser-matrix--implementation-caveats)
8. [Verification & Source References](#8-verification--source-references)

---

## 1. Executive Summary & Key Architectural Decisions

Our verification of 2025/2026 hardware, firmware, and open-source BLE implementations (`OpenBikeControl/bikecontrol`, `swift-gears/GearsCore`, `qdomyos-zwift`, `makinolo.com`, `Incyclist`, `GoldenCheetah`, `zwiftboard`, `zwahoo`) establishes **four decisive architectural findings** for VeloShift:

1. **KICKR CORE 2 Native Virtual Shifting Is Accessible Over Open BLE Protobuf (`0xFC82` / `HubCommand 0x04`):**  
   Wahoo KICKR CORE and KICKR CORE 2 implement Zwift's Virtual Shifting (ZVS) service (`0xFC82`, or `00000001-19ca-4651-86e5-fa29dcdd09d1` on earlier firmware). Its control characteristic (`00000003-19ca-4651-86e5-fa29dcdd09d1`) accepts **unencrypted Protocol Buffers** `HubCommand` (`0x04`) payloads containing `PhysicalParam.GearRatioX10000` and `SimulationParam`. This lets VeloShift drive **true zero-lag firmware-native virtual shifting** directly on KICKR CORE 2 without Zwift, while retaining a **standard FTMS (`0x1826`) physics-based fallback engine** so VeloShift also works on any non-ZVS FTMS trainer or if Wahoo changes ZVS firmware behavior.
2. **Zwift Click v2 Has a 60-Second Lockout on the Left Pod — Solved Cleanly by Right-Side-Only Mode:**  
   The KICKR CORE 2 bundle ships with **Zwift Click v2** (dual left/right handlebar pods) and **Zwift Cog v2**. While Click v2 streams **unencrypted** `0x23` (`RideKeyPadStatus`) Protobuf packets after a plaintext `"RideOn"` handshake, its **Left (master/bridged) pod** enforces a firmware security timeout that silently stops button notifications after **~50–60 seconds** unless paired briefly with the official Zwift app every ~24 hours. Proven in `OpenBikeControl/bikecontrol` v6.4+, connecting **only to the Right pod (`0x0A`)** (leaving the Left pod asleep) **completely bypasses the 60-second lockout** with zero Zwift app ever needed, while still providing 5 physical buttons (`+`, `A`, `B`, `Y`, `Z`) for Shift Up, Shift Down, ERG Toggle, and ERG Wattage ± adjustments.
3. **Zero-Conflict Hybrid Garmin Edge Recording Works Out of the Box:**  
   KICKR CORE 2 supports **up to 3 simultaneous BLE connections** plus **unlimited concurrent ANT+ listeners**, and continues broadcasting **ANT+ Power/Cadence while controlled over BLE**. Users can let VeloShift control the trainer over BLE while their Garmin Edge records via ANT+ Power + HR (with ANT+ FE-C smart trainer control disabled on the Edge to avoid dual-control fighting).
4. **Defensive Protocol Parsing & Interactive Button Learn Wizard Are Essential:**  
   Zwift Click v1 (`0x37`), Click v2 (`0x23`), and Zwift Ride (`0x23`) differ in framing and upper-bitmask positions across firmware revisions. VeloShift must implement a proper lightweight Protobuf varint decoder (never hardcoded byte offsets), auto-detect `0x37` vs `0x23`, ship verified presets (Click v1, Click v2 Right-Only, Click v2 Dual-Pod, Zwift Ride), and include a 10-second **"Press to Bind" Learn Wizard + Raw BLE Hex Inspector** in Settings.

---

## 2. Wahoo KICKR CORE 2 — Hardware & Connectivity Specification

### 2.1 Verified Hardware Specs (2025/2026 Model)

| Specification | Wahoo KICKR CORE 2 |
| :--- | :--- |
| **Power Accuracy** | ±2% (with automatic spindown calibration) |
| **Maximum Power Output** | 1,800 W |
| **Simulated Grade Range** | -10% (descent) to +16% (climb) |
| **Flywheel / Total Weight** | 5.4 kg (11.9 lb) flywheel / 13.6 kg (30 lb) total |
| **Max Rider Weight** | 113 kg (250 lb) |
| **Drivetrain Bundles** | **Zwift Cog v2 & Click v2** (pre-installed 14T single cog, 8–13 speed) OR standard 11-speed cassette |
| **Axle Compatibility** | 130/135 mm Quick Release (QR), 12×142 mm & 12×148 mm Thru-Axle |
| **BLE Simultaneous Connections** | **Up to 3 concurrent BLE connections** (only 1 client should actively send control commands) |
| **ANT+ / ANT+ FE-C** | **Unlimited concurrent ANT+ listeners**; broadcasts ANT+ Power/Cadence while controlled over BLE |
| **Wi-Fi** | **Built-in 2.4 GHz Wi-Fi** (auto firmware updates, low-latency LAN transport, Race Mode) |
| **Direct Connect (Wired RJ11)** | **Not present** on KICKR CORE 2 (wired RJ11 Direct Connect adapter port is reserved for flagship KICKR v5/v6/Move; CORE 2 uses built-in Wi-Fi instead) |
| **KICKR Race Mode** | **Up to 10 Hz** telemetry broadcast rate (vs ~1 Hz standard) over Wi-Fi (and supported BLE modes) |
| **KICKR Bridge** | **Built-in BLE sensor gateway** — pairs external BLE sensors (e.g., HRM) to the trainer and rebroadcasts data downstream |
| **Native Virtual Shifting** | **Yes** (Zwift Ready firmware exposing Zwift BLE service `0xFC82` / `00000001-19ca-...`) |

### 2.2 GATT Services Exposed by KICKR CORE 2 Over BLE

| Service | UUID (16-bit / 128-bit) | Role in VeloShift |
| :--- | :--- | :--- |
| **Fitness Machine Service (FTMS)** | `0x1826` (`00001826-0000-1000-8000-00805f9b34fb`) | **Primary ERG / SIM / Resistance control** (`0x2AD9`) and **primary telemetry** (`0x2AD2`) |
| **Zwift Virtual Shifting Service (ZVS)** | `0xFC82` (`0000fc82-0000-1000-8000-00805f9b34fb`) or legacy `00000001-19ca-4651-86e5-fa29dcdd09d1` | **Primary native Virtual Shifting** via `HubCommand` (`0x04`, `GearRatioX10000` + `SimulationParam`) on `00000003-19ca-...` |
| **Cycling Power Service (CPS)** | `0x1818` (`00001818-0000-1000-8000-00805f9b34fb`) | Redundant/higher-rate power & crank-revolution cadence (`0x2A63`), plus hosts Wahoo legacy control extension |
| **Wahoo Custom Trainer Control Extension** | Characteristic `A026E005-0A7D-4AB3-97FA-F1500F9FEB8B` (nested inside `0x1818`) | Legacy Wahoo ERG / SIM / Resistance fallback (`0x20` unlock, `0x42` ERG, `0x43`/`0x46` SIM) *(Note: `A026EE0B-...` is Wahoo's tilt/grade service on KICKR BIKE/CLIMB variants)* |
| **Heart Rate Service (HRS)** | `0x180D` (`0000180d-0000-1000-8000-00805f9b34fb`) | Optional direct BLE HRM or KICKR Bridge relayed HR (`0x2A37`) |
| **Device Information Service (DIS)** | `0x180A` | Manufacturer (`0x2A29`), Model (`0x2A24`), Firmware Revision (`0x2A26`) |

> **Connection Concurrency Rule:** Although KICKR CORE 2 accepts 3 simultaneous BLE centrals + unlimited ANT+ devices, **only one client may hold trainer control at a time**. When VeloShift connects over BLE, ensure the Wahoo app, Zwift, and Garmin Edge's ANT+ FE-C Smart Trainer profile are disconnected/disabled; Garmin Edge may still listen read-only via ANT+ Power + Speed/Cadence.

---

## 3. Zwift Cog v2 & Zwift Click (v1 / v2) — BLE Protocol Specification

### 3.1 Hardware Variants Overview

| Hardware | Physical Design | Power | BLE Advertising Topology | Encryption / Lockout Status |
| :--- | :--- | :--- | :--- | :--- |
| **Zwift Cog v2** | Single 14T sprocket + 10-position indexing dial (8–13 speed) | Passive mechanical | None | N/A |
| **Zwift Click v1** | Single small 2-button pod (`+` and `-`) | CR2032 coin cell | Single BLE peripheral (`Zwift Click`, mfr type `0x09`) | **Unencrypted** after `"RideOn"`. **No 1-minute lockout.** |
| **Zwift Click v2** | **Dual handlebar pods:** Left pod (D-pad `←↑→↓` + `-`) & Right pod (`A`, `B`, `Y`, `Z` + `+`) | CR2032 per pod | Left (`0x0B`) & Right (`0x0A`) advertise over BLE; when both wake, Right bridges internally to Left (1 host connection to Left). Waking **only Right** connects directly to Right (`0x0A`). | **Unencrypted** `0x23` Protobuf payloads after `"RideOn"`, **BUT** Left (master) pod drops notifications after **~50–60 s** unless unlocked via official Zwift app every ~24 h. **Right-Side-Only mode (`0x0A`) bypasses this lockout completely.** |
| **Zwift Ride** | Integrated drop-bar dual controllers (`Zwift SF2`) | Rechargeable | Bridged through Left (`0x08`) + Right (`0x07`) | **Unencrypted** `0x23` Protobuf after `"RideOn"` |
| **Zwift Play** | Dual drop-bar controllers (older gen) | Rechargeable | Two separate BLE connections (`0x02` R, `0x03` L) | Legacy firmware used NIST P-256 ECDH + HKDF-SHA256 + AES-128-CCM; later ecosystem devices dropped payload encryption |

### 3.2 BLE Service & Characteristic UUIDs (Click v1, Click v2, Ride, Play, and ZVS Trainers)

Both the legacy 128-bit service and the modern 16-bit SIG-assigned service expose the **exact same three 128-bit characteristic UUIDs**:

| Entity | UUID | GATT Properties | Purpose |
| :--- | :--- | :--- | :--- |
| **Service (Modern — Click v2 / Ride / Updated FW)** | `0xFC82` (`0000fc82-0000-1000-8000-00805f9b34fb`) | Primary Service | Zwift Accessory / Virtual Shifting Service (Bluetooth SIG 16-bit UUID) |
| **Service (Legacy — Click v1 / Play / Older FW)** | `00000001-19ca-4651-86e5-fa29dcdd09d1` | Primary Service | Zwift Race Controller (`RC1`) Service |
| **Async Char (Device → Host)** | `00000002-19ca-4651-86e5-fa29dcdd09d1` | `Notify` | Asynchronous button notifications (`0x37` / `0x23`), keepalive/idle (`0x15` / `0x19`), or trainer telemetry (`0x03`) |
| **Sync RX / Control Point (Host → Device)** | `00000003-19ca-4651-86e5-fa29dcdd09d1` | `Write`, `Write Without Response` | Handshake (`"RideOn"`), commands, trainer `HubCommand` (`0x04`) |
| **Sync TX / Response (Device → Host)** | `00000004-19ca-4651-86e5-fa29dcdd09d1` | `Indicate`, `Read` | Handshake acknowledgment (`"RideOn"`), synchronous command responses |
| **Battery Service / Level** | Service `0x180F` / Char `0x2A19` | `Read`, `Notify` | `uint8` battery percentage (`0–100`) |
| **Device Information Service** | Service `0x180A` | `Read` | `0x2A29` Manufacturer, `0x2A24` Model, `0x2A26` Firmware Rev, `0x2A27` Hardware Rev |

### 3.3 BLE Advertisement Manufacturer Data (`0x094A`)

Zwift, Inc. holds Bluetooth SIG Company Identifier **`0x094A`** (`4A 09` little-endian). BLE advertising Manufacturer Specific Data (5 bytes):

```text
Byte 0..1 : 0x4A, 0x09   (Company ID 0x094A LE — Zwift, Inc.)
Byte 2    : DeviceType   (see table below)
Byte 3..4 : ShortAddr    (typically last 2 bytes of peripheral BLE MAC)
```

| `DeviceType` Byte | Hardware Model | Common Local Name |
| :---: | :--- | :--- |
| `0x01` | Zwift Hub Trainer | `Zwift Hub` |
| `0x02` | Zwift Play (Right) | `Zwift Play` |
| `0x03` | Zwift Play (Left) | `Zwift Play` |
| `0x07` | Zwift Ride (Right) | `Zwift SF2` |
| `0x08` | Zwift Ride (Left) | `Zwift SF2` |
| `0x09` | **Zwift Click v1** | `Zwift Click` |
| `0x0A` | **Zwift Click v2 (Right)** | `Zwift Click` / `Zwift SF2` |
| `0x0B` | **Zwift Click v2 (Left)** | `Zwift Click` / `Zwift SF2` |

### 3.4 Connection & `"RideOn"` Handshake Sequence

1. **Wake the controller:** Press any button immediately before scanning (CR2032 sleep timer is aggressive — ~60 s idle sleep).  
   - *For Click v2 Right-Side-Only Mode:* Press a button **only on the Right pod** (`+` / `A` / `B` / `Y` / `Z`) and do **not** press the Left pod.
2. **Discover Service:** Look up `0xFC82` first; if `NotFoundError`, fall back to `00000001-19ca-4651-86e5-fa29dcdd09d1`.
3. **Discover Characteristics:** `00000002-...` (Async), `00000003-...` (Sync RX), `00000004-...` (Sync TX).
4. **Subscribe BEFORE writing (serialized!):**
   - `await asyncChar.startNotifications()` (listen on `characteristicvaluechanged`)
   - `await syncTxChar.startNotifications()` (Web Bluetooth enables GATT Indications automatically via `startNotifications()`)
5. **Send Handshake:** Write exact 6-byte ASCII `"RideOn"` to `00000003-19ca-4651-86e5-fa29dcdd09d1`:
   ```text
   Hex: 52 69 64 65 4F 6E
   ```
   *(Check `syncRxChar.properties.writeWithoutResponse` vs `write` dynamically; prefer `writeValueWithoutResponse` if supported, else `writeValueWithResponse`.)*
6. **Verify Acknowledgment:** Wait up to 3 s for an indication on `00000004-19ca-...` starting with `52 69 64 65 4F 6E` (`"RideOn"`).
   - If the response is `"RideOn"` (6 bytes, or `"RideOn"` followed by `0x01 0x03 ...` device info without ECDH challenge), the link is **unencrypted** and button events immediately stream on `00000002-...`.
   - Optionally read Battery Level (`0x180F` → `0x2A19`) and Firmware Revision (`0x180A` → `0x2A26`).

### 3.5 Notification Frame Parsing (`00000002-19ca-4651-86e5-fa29dcdd09d1`)

Every BLE notification starts with a **1-byte Message Opcode**, followed by a **raw Protocol Buffers (`proto2`) payload**:

| Opcode (Byte 0) | Name | Meaning |
| :---: | :--- | :--- |
| `0x15` / `0x19` | `Idle` / `Keepalive` | Periodic heartbeat frames (~1 Hz when connected). Ignore for button input, but **update `lastPacketTimestamp`** to detect Click v2's 60-second lockout! |
| `0x37` | `ClickKeyPadStatus` | **Zwift Click v1** button state frame |
| `0x23` | `RideKeyPadStatus` | **Zwift Click v2** & **Zwift Ride** unified keypad bitmask frame |
| `0x07` | `PlayKeyPadStatus` | Zwift Play controller frame (out of primary scope; documented for reference) |

#### A. Zwift Click v1 (`0x37` — `ClickKeyPadStatus`)

```protobuf
syntax = "proto2";

enum PlayButtonStatus {
  ON  = 0; // Active-Low: 0 = PRESSED
  OFF = 1; // Active-Low: 1 = RELEASED
}

// Notification byte 0 = 0x37, followed by serialized ClickKeyPadStatus
message ClickKeyPadStatus {
  optional PlayButtonStatus Button_Plus  = 1; // Wire tag 0x08 (field 1, varint)
  optional PlayButtonStatus Button_Minus = 2; // Wire tag 0x10 (field 2, varint)
}
```

**Verified Wire Examples (Active-Low: `0x00` = Pressed, `0x01` = Released):**
- **Plus (`+`) Pressed:** `37 08 00 10 01` *(or sparse `37 08 00`)*
- **Minus (`-`) Pressed:** `37 08 01 10 00` *(or sparse `37 10 00`)*
- **Both Pressed (`+` & `-` combo):** `37 08 00 10 00`
- **All Released:** `37 08 01 10 01`

> **Implementation Note:** Because proto2 fields may be omitted when unchanged, track `plusPressed` and `minusPressed` as stateful booleans updated whenever field 1 (`0x08`) or field 2 (`0x10`) is present in the decoded varint stream.

#### B. Zwift Click v2 & Zwift Ride (`0x23` — `RideKeyPadStatus`)

```protobuf
syntax = "proto2";

// Notification byte 0 = 0x23, followed by serialized RideKeyPadStatus
message RideKeyPadStatus {
  optional uint32 ButtonMap = 1;            // Wire tag 0x08, unsigned LEB128 varint (Active-Low!)
  optional RideAnalogKeyGroup AnalogButtons = 2; // Wire tag 0x12, length-delimited (Ride paddles/steering)
}
```

**Critical Decoding Rules:**
1. **Wire Encoding:** Field 1 (`ButtonMap`) is a Protobuf `uint32` encoded as an **unsigned LEB128 varint** (tag `0x08`, 1–5 bytes) — always parse with a proper Protobuf field loop, never fixed byte slicing.
2. **Active-Low Logic:** Every button bit is **`0` when pressed** and **`1` when released**. Compute active pressed mask as:
   ```ts
   // Only invert bits within the valid button mask (e.g., 0x0003FFFF) so unused high bits stay 0
   const pressedMask = (~buttonMap) & VALID_BUTTON_BITS;
   ```
3. **Edge Detection & Debouncing:** Controllers emit continuous state snapshots while buttons are held. Compute rising/falling edges against `prevPressedMask`:
   - `newlyPressed = pressedMask & ~prevPressedMask`
   - `newlyReleased = prevPressedMask & ~pressedMask`
   - Support **Short Press** (release < 450 ms), **Long Press** (held ≥ 600 ms, fires once), and **Multi-Button Combo** (e.g., `+` and `-` held together ≥ 500 ms).

**Verified Bitmask Table — Click v2 vs Zwift Ride:**

> **Important Divergence Warning:** Open-source captures show Bits 0–6 are identical across Click v2 and Zwift Ride, while upper bits (`Bit 7–14`) differ between standalone **Zwift Click v2** (`Spindro` / `zwiftboard` / Click v2 captures) and **Zwift Ride** (`makinolo.com` `RideButtonMask`). VeloShift must support both profiles AND an interactive **"Press to Bind" Learn Mode**.

| Bit | Hex Mask | Zwift Click v2 Mapping | Zwift Ride Mapping (`makinolo.com`) | Pod Side |
| :---: | :---: | :--- | :--- | :---: |
| 0 | `0x00001` | D-Pad Left (`←`) | `LEFT_BTN` | Left |
| 1 | `0x00002` | D-Pad Up (`↑`) | `UP_BTN` | Left |
| 2 | `0x00004` | D-Pad Right (`→`) | `RIGHT_BTN` | Left |
| 3 | `0x00008` | D-Pad Down (`↓`) | `DOWN_BTN` | Left |
| 4 | `0x00010` | `A` Button | `A_BTN` | Right |
| 5 | `0x00020` | `B` Button | `B_BTN` | Right |
| 6 | `0x00040` | `Y` Button | `Y_BTN` | Right |
| 7 | `0x00080` | `Z` Button *(Click v2)* | *(skipped in Ride enum)* | Right |
| 8 | `0x00100` | **`-` Shift Down** *(Click v2 verified)* | `Z_BTN` *(Ride)* | Left (Click v2) / Right (Ride) |
| 9 | `0x00200` | *(unused on Click v2)* | `SHFT_UP_L_BTN` | Left |
| 10 | `0x00400` | *(unused on Click v2)* | `SHFT_DN_L_BTN` | Left |
| 11 | `0x00800` | *(unused on Click v2)* | `POWERUP_L_BTN` | Left |
| 12 | `0x01000` | **`+` Shift Up** *(Click v2 verified)* | `ONOFF_L_BTN` | Right (Click v2) / Left (Ride) |
| 13 | `0x02000` | *(Ride alias for Shift Up R)* | `SHFT_UP_R_BTN` | Right |
| 14 | `0x04000` | *(Ride alias for Shift Down R)* | `SHFT_DN_R_BTN` | Right |
| 16 | `0x10000` | *(unused on Click v2)* | `POWERUP_R_BTN` | Right |
| 17 | `0x20000` | *(unused on Click v2)* | `ONOFF_R_BTN` | Right |

### 3.6 Handling the Click v2 60-Second Lockout in VeloShift

1. **Default Recommended Setup — Right-Side-Only Mode (Zero Zwift App Needed):**
   - Instruct the user to wake **only the Right pod** (or remove the battery from / leave untouched the Left pod).
   - Default VeloShift Right-Side-Only bindings:
     - **`+`** (`0x1000` / `0x2000`): **Shift Up (Harder)** in Virtual Shift mode; **+5 W** in ERG mode
     - **`B`** (`0x0020`): **Shift Down (Easier)** in Virtual Shift mode; **-5 W** in ERG mode
     - **`Z`** (`0x0080` / `0x0100`) or **Long-press `A`** (`0x0010`): **Toggle ERG ↔ Virtual Shift** (with bumpless gear matching!)
     - **`Y`** (`0x0040`): **ERG +10 W / Skip Interval** (short) / **Pause Workout** (long)
     - **`A`** (`0x0010`): **Lap Marker / Confirm**
2. **Dual-Pod Mode (Optional):**
   - Left `-` = Shift Down, Right `+` = Shift Up, `Z` or D-pad `↑`/`↓` = ERG Toggle / Wattage ±5 W / Simulated Grade ±1%.
   - **Automatic Lockout Watchdog:** Monitor `lastPacketTimestamp` on `00000002-...`. If a Click v2 stops emitting `0x15`/`0x19`/`0x23` packets or disconnects around 50–70 seconds post-connect, display an actionable alert explaining:
     1. Switch to **Right-Side-Only Mode** (recommended — never expires, never needs Zwift), OR
     2. Open the official Zwift app (no paid subscription needed — pairing screen suffices for 15–30 s) once per 24 h to refresh the Left pod's session token, then close Zwift completely and reconnect to VeloShift.
3. **Firmware Caution Banner:** Advise users **not** to install new Zwift Click v2 firmware updates via Zwift Companion until verified by the open-source community (`OpenBikeControl/bikecontrol`).

---

## 4. Trainer Control Protocols — FTMS (`0x1826`), Native ZVS (`0xFC82`), and Wahoo Legacy (`A026E005`)

### 4.1 Primary Standard Control: FTMS Control Point (`0x2AD9` under `0x1826`)

All multi-byte values are **Little-Endian**. **Mandatory initialization sequence:**
1. Subscribe to `0x2AD2` (Indoor Bike Data — Notify) and `0x2ADA` (Fitness Machine Status — Notify, optional).
2. Read `0x2ACC` (Fitness Machine Feature), `0x2AD6` (Supported Resistance Level Range), and `0x2AD8` (Supported Power Range) to learn valid min/max/increment bounds.
3. Subscribe to `0x2AD9` (Fitness Machine Control Point — **Indicate**, via `startNotifications()`).
4. Write `0x00` (`Request Control`) and await `0x80 0x00 0x01` (Success).
5. Write `0x07` (`Start or Resume`) and await `0x80 0x07 0x01` (Success).

#### Verified FTMS Control Point (`0x2AD9`) Command Reference

| Op Code | Name | Parameter Payload (Little-Endian) | Total Bytes | Notes / Exact Scaling |
| :---: | :--- | :--- | :---: | :--- |
| `0x00` | **Request Control** | *(none)* | 1 | Must succeed (`0x80 0x00 0x01`) before control commands |
| `0x01` | **Reset** | *(none)* | 1 | Resets trainer session state |
| `0x04` | **Set Target Resistance Level** | `level: uint8` (0.1 resolution) | **2** | **FTMS v1.0 Erratum Warning:** Strictly **1-byte `uint8`** per FTMS v1.0 Table 4.15 & Wahoo firmware (sending 2 bytes causes `0x03 Invalid Parameter`!). Also note: some Wahoo firmware versions acknowledge `0x04` with `0x01` Success without reliably changing physical brake load — prefer `0x11` (SIM) or ZVS `0x04` over FTMS `0x04`. |
| `0x05` | **Set Target Power (ERG)** | `watts: sint16` (1 W resolution) | 3 | Clamped to `0x2AD8` min/max (e.g., `220 W` = `0x00DC` → `[0x05, 0xDC, 0x00]`) |
| `0x07` | **Start or Resume** | *(none)* | 1 | Starts / resumes training session |
| `0x08` | **Stop or Pause** | `controlInfo: uint8` (`0x01`=Stop, `0x02`=Pause) | 2 | Stops or pauses session |
| `0x11` | **Set Indoor Bike Simulation Parameters** | `windSpeed: sint16` (0.001 m/s)<br>`grade: sint16` (0.01 %)<br>`crr: uint8` (0.0001)<br>`cw: uint8` (0.01 kg/m) | **7** | Example (`0 m/s`, `+4.50%`, `Crr=0.0040`, `Cw=0.51`):<br>`[0x11, 0x00, 0x00, 0xC2, 0x01, 0x28, 0x33]`<br>Example (`-3.00%` = `-300` = `0xFED4`):<br>`[0x11, 0x00, 0x00, 0xD4, 0xFE, 0x28, 0x33]` |
| `0x80` | **Response Code** *(Server Indication)* | `reqOpCode: uint8`<br>`resultCode: uint8` | 3+ | `0x01` Success, `0x02` OpCode Not Supported, `0x03` Invalid Parameter, `0x04` Operation Failed, `0x05` Control Not Permitted |

#### Related FTMS Capability Characteristics (Read Once at Connect)

- **Supported Resistance Level Range (`0x2AD6`, 6 bytes):** `min: sint16` (0.1), `max: sint16` (0.1), `increment: uint16` (0.1).
- **Supported Power Range (`0x2AD8`, 6 bytes):** `min: sint16` (1 W), `max: sint16` (1 W), `increment: uint16` (1 W).
- **Fitness Machine Feature (`0x2ACC`, 8 bytes):** `machineFeatures: uint32` (Bit 1 = Cadence, Bit 7 = Resistance Level, Bit 14 = Power Measurement) + `targetSettingFeatures: uint32` (Bit 2 = Resistance Target, Bit 3 = Power Target / ERG, Bit 13 = Indoor Bike Simulation).

---

### 4.2 Trainer-Native Zwift Virtual Shifting Protocol (`0xFC82` / `HubCommand 0x04`)

Verified across `makinolo.com`, `swift-gears/GearsCore` (`Zwift.swift`), `qdomyos-zwift`, and Wahoo KICKR CORE / CORE 2 Zwift-Ready firmware.

- **Service UUID:** `0xFC82` (try first), fallback `00000001-19ca-4651-86e5-fa29dcdd09d1`
- **Control Point Characteristic (Write):** `00000003-19ca-4651-86e5-fa29dcdd09d1`
- **Telemetry Notify Characteristic (Optional):** `00000002-19ca-4651-86e5-fa29dcdd09d1` (`0x03` `HubRidingData`)
- **Sync Response Characteristic (Indicate):** `00000004-19ca-4651-86e5-fa29dcdd09d1`
- **Initialization:** Subscribe to `00000002-...` and `00000004-...`. Although some trainers accept `0x04` `HubCommand` directly without `"RideOn"`, writing `"RideOn"` (`52 69 64 65 4F 6E`) cleanly initializes trainers that expect a session start (gracefully ignore timeout if trainer doesn't echo).

#### Exact Protobuf Schema (`proto2`)

```protobuf
syntax = "proto2";

// Prefix byte 0x04 written to 00000003-19ca-4651-86e5-fa29dcdd09d1
message HubCommand {
  optional uint32 PowerTarget = 3;         // ERG target power in Watts (varint)
  optional SimulationParam Simulation = 4; // Road physics simulation (length-delimited)
  optional PhysicalParam Physical = 5;     // Virtual gear ratio + weights (length-delimited)
}

message SimulationParam {
  optional sint32 Wind        = 1; // Wind speed in m/s * 100 (ZigZag varint! Negative = tailwind)
  optional sint32 InclineX100 = 2; // Road grade in % * 100 (ZigZag varint! e.g., +4.5% = 450, -3.0% = -300)
  optional uint32 CWa         = 3; // Aero Cd*A * 10000 (varint; Zwift default = 5100 -> 0.51 m^2)
  optional uint32 Crr         = 4; // Rolling resistance Crr * 100000 (varint; Zwift default = 400 -> 0.004)
}

message PhysicalParam {
  optional uint32 GearRatioX10000 = 2; // Virtual gear ratio * 10000 (varint; e.g., 2.40 -> 24000)
  optional uint32 BikeWeightx100  = 4; // Bike mass in kg * 100 (varint; e.g., 8.5 kg -> 850)
  optional uint32 RiderWeightx100 = 5; // Rider mass in kg * 100 (varint; e.g., 72.0 kg -> 7200)
}

// Prefix byte 0x03 received via Notify on 00000002-19ca-4651-86e5-fa29dcdd09d1
message HubRidingData {
  optional uint32 Power     = 1; // Watts
  optional uint32 Cadence   = 2; // RPM
  optional uint32 SpeedX100 = 3; // km/h * 100
  optional uint32 HR        = 4; // BPM (if bridged via KICKR Bridge)
}
```

#### Worked Wire-Byte Verification Examples (Zero-Dependency Encoder)

No external protobuf library is required (~35 lines of TypeScript for unsigned LEB128 varint + ZigZag `(n << 1) ^ (n >> 31)`):

1. **Set Virtual Gear 12 (`ratio = 2.40` → `24000`, bike `8.5 kg` → `850`, rider `72.0 kg` → `7200`):**
   - `field 2 (0x10)` `24000` → `10 C0 BB 01`
   - `field 4 (0x20)` `850` → `20 D2 06`
   - `field 5 (0x28)` `7200` → `28 A0 38`
   - Wrapped in `HubCommand` (`0x04`) `field 5 (0x2A, len 0x0A)`:
   ```text
   04 2A 0A 10 C0 BB 01 20 D2 06 28 A0 38
   ```
2. **Set Road Simulation (`wind = 0`, `grade = +4.50%` → `450`, `CWa = 5100`, `Crr = 400`):**
   - `field 1 (0x08)` ZigZag(`0`) = `0` → `08 00`
   - `field 2 (0x10)` ZigZag(`450`) = `900` → `10 84 07` *(Note: for `-3.00%` (`-300`), ZigZag(`-300`) = `599` → `10 D7 04`)*
   - `field 3 (0x18)` `5100` → `18 EC 27`
   - `field 4 (0x20)` `400` → `20 90 03`
   - Wrapped in `HubCommand` (`0x04`) `field 4 (0x22, len 0x0B)`:
   ```text
   04 22 0B 08 00 10 84 07 18 EC 27 20 90 03
   ```
3. **Set ERG Target Power (`220 W`) via ZVS `HubCommand`:**
   - `field 3 (0x18)` `220` → `18 DC 01`
   ```text
   04 18 DC 01
   ```

> **CRITICAL Dual-Service Arbitration Rule on KICKR CORE 2:**  
> Never interleave FTMS `0x2AD9` simulation writes and ZVS `0x04` writes concurrently! When Native ZVS mode is detected and active on KICKR CORE 2:
> - **Option 1A (Cleanest — Single Control Channel):** Use ZVS `0x04` for **both** Virtual Shifting (`PhysicalParam` + `SimulationParam`) **and** ERG (`HubCommand.PowerTarget`), while reading telemetry from standard FTMS `0x2AD2` (and/or `0x2A63` / `HubRidingData 0x03`).
> - **Option 1B (Hybrid Fallback):** If `HubCommand.PowerTarget` does not engage ERG on a specific firmware build, allow switching cleanly between FTMS `0x2AD9` (`0x05`) for ERG and ZVS `0x04` (`PhysicalParam` + `SimulationParam`) for Virtual Shift (re-sending `SimulationParam` immediately upon exiting ERG so the trainer leaves ERG mode deterministically). Expose a **Control Engine Selector** (`Auto [Native ZVS]`, `FTMS SIM Physics`, `FTMS ERG Curve`) in VeloShift Settings!

---

### 4.3 Wahoo Legacy Custom BLE Control Point (`A026E005` Fallback)

Nested as a characteristic inside standard **Cycling Power Service (`0x1818`)**:
- **Characteristic UUID:** `A026E005-0A7D-4AB3-97FA-F1500F9FEB8B` (Write / Indicate)

Only needed if FTMS (`0x1826`) is unavailable or rejected (primarily older KICKR generations; KICKR CORE 2 natively prioritizes FTMS `0x1826` and ZVS `0xFC82`):

| Op Code | Operation | Verified Payload (Little-Endian) | Notes |
| :---: | :--- | :--- | :--- |
| `0x20` | **Unlock / Request Control** | `[0x20, 0xEE, 0xFC]` | Required prior to mode commands |
| `0x40` | **Resistance Mode** | `[0x40, val_lsb, val_msb]` (`uint16` LE, `0–16383`) | Brake force level (historically inverted `(1 - pct) * 16383` in GoldenCheetah) |
| `0x41` | **Standard (Level) Mode** | `[0x41, level_u8]` | Fluid-trainer curve level (`0–9`) |
| `0x42` | **ERG Mode (Target Power)** | `[0x42, watts_lsb, watts_msb]` (`uint16` LE, 1 W) | Example 200 W: `[0x42, 0xC8, 0x00]` |
| `0x43` | **Set Sim Parameters** | `[0x43, weight_u16, crr_u16, cw_u16]` | Note: scaling differs across firmware revisions (`Crr` ×1000 vs ×10000); avoid unless legacy fallback is needed |
| `0x46` | **Set Sim Grade** | `[0x46, grade_lsb, grade_msb]` | Slope command (`(grade + 1.0) * 32768` in legacy KICKR protocol) |
| `0x47` | **Set Wind Speed** | `[0x47, wind_lsb, wind_msb]` | Wind speed offset |
| `0x48` | **Set Wheel Circumference** | `[0x48, circ_lsb, circ_msb]` (`uint16` LE, **0.1 mm**) | Example 2105 mm → `21050` (`0x523A`) → `[0x48, 0x3A, 0x52]` |

---

## 5. Telemetry Characteristics — Exact Flags & Byte-Level Parsing

All multi-byte integers are **Little-Endian**. Always bounds-check `byteOffset` against `dataView.byteLength` before reading each optional field.

### 5.1 FTMS Indoor Bike Data (`0x2AD2` under `0x1826`)

Starts with a 2-byte `flags: uint16` (Bytes 0–1). Fields appear strictly in the table order below:

| Flag Bit | Mask | Presence Condition | Field(s) | Type & Size | Resolution & Unit |
| :---: | :---: | :--- | :--- | :--- | :--- |
| **Bit 0** | `0x0001` | **INVERTED! Present when Bit 0 == `0`** (`More Data == 0`) | **Instantaneous Speed** | `uint16` (2 B) | `0.01 km/h` (divide by 100) |
| Bit 1 | `0x0002` | Present when Bit 1 == `1` | Average Speed | `uint16` (2 B) | `0.01 km/h` |
| **Bit 2** | `0x0004` | Present when Bit 2 == `1` | **Instantaneous Cadence** | `uint16` (2 B) | **`0.5 rpm`** (divide by 2) |
| Bit 3 | `0x0008` | Present when Bit 3 == `1` | Average Cadence | `uint16` (2 B) | `0.5 rpm` |
| Bit 4 | `0x0010` | Present when Bit 4 == `1` | Total Distance | **`uint24`** (3 B LE) | `1 m` (`b0 \| (b1 << 8) \| (b2 << 16)`) |
| **Bit 5** | `0x0020` | Present when Bit 5 == `1` | **Resistance Level** | `sint16` (2 B) | Unitless (resolution per `0x2AD6`) |
| **Bit 6** | `0x0040` | Present when Bit 6 == `1` | **Instantaneous Power** | `sint16` (2 B) | `1 W` |
| Bit 7 | `0x0080` | Present when Bit 7 == `1` | Average Power | `sint16` (2 B) | `1 W` |
| Bit 8 | `0x0100` | Present when Bit 8 == `1` | Expended Energy | `uint16` + `uint16` + `uint8` (**5 B**) | Total (kcal), Per Hour (kcal), Per Min (kcal) |
| **Bit 9** | `0x0200` | Present when Bit 9 == `1` | **Heart Rate** | `uint8` (1 B) | `1 bpm` *(populated via KICKR Bridge!)* |
| Bit 10 | `0x0400` | Present when Bit 10 == `1` | Metabolic Equivalent | `uint8` (1 B) | `0.1 MET` |
| Bit 11 | `0x0800` | Present when Bit 11 == `1` | Elapsed Time | `uint16` (2 B) | `1 s` |
| Bit 12 | `0x1000` | Present when Bit 12 == `1` | Remaining Time | `uint16` (2 B) | `1 s` |

**Worked Hex Parsing Example (`44 00 D0 07 B4 00 DC 00`):**
- `flags = 0x0044` → Bit 0 is `0` (Speed present), Bit 2 is `1` (Cadence present), Bit 6 is `1` (Power present)
- Bytes 2–3 `D0 07` = `2000` → **`20.00 km/h`**
- Bytes 4–5 `B4 00` = `180` → **`90.0 rpm`**
- Bytes 6–7 `DC 00` = `220` → **`220 W`**

> **Split-Packet Note (`More Data == 1`):** If a trainer splits telemetry across two notifications, the first packet sets `Bit 0 = 1` (omitting Instantaneous Speed) and the second carries the remaining fields. Maintain a merged telemetry state object rather than overwriting absent fields with `0`!

### 5.2 Cycling Power Measurement (`0x2A63` under `0x1818` — Bluetooth SIG CPS v1.1)

Bytes 0–1 = `flags: uint16`; Bytes 2–3 = **`instantaneousPower: sint16`** (1 W, **always present**). Optional fields follow strictly in order:

| Flag Bit | Mask | Field Name | Type & Size | Resolution / Notes |
| :---: | :---: | :--- | :--- | :--- |
| Bit 0 | `0x0001` | Pedal Power Balance | `uint8` (1 B) | `0.5 %` (Bit 1 `0x0002`: `0`=Unknown, `1`=Left reference — flag only, no extra bytes) |
| Bit 2 | `0x0004` | Accumulated Torque | `uint16` (2 B) | `1/32 N·m` (Bit 3 `0x0008`: `0`=Wheel, `1`=Crank — flag only, no extra bytes) |
| **Bit 4** | `0x0010` | **Wheel Revolution Data** | `uint32` (4 B) + `uint16` (2 B) = **6 B** | Cumulative Wheel Revs + Last Wheel Event Time (`1/2048 s`) |
| **Bit 5** | `0x0020` | **Crank Revolution Data** | `uint16` (2 B) + `uint16` (2 B) = **4 B** | Cumulative Crank Revs + Last Crank Event Time (`1/1024 s`) |
| Bit 6 | `0x0040` | Extreme Force Magnitudes | `sint16` + `sint16` (4 B) | Max / Min Force (`1 N`) |
| Bit 7 | `0x0080` | Extreme Torque Magnitudes | `sint16` + `sint16` (4 B) | Max / Min Torque (`1/32 N·m`) |
| Bit 8 | `0x0100` | Extreme Angles | `uint24` (3 B) | Packed 12-bit Max + 12-bit Min Angle (`1°`) |
| Bit 9 | `0x0200` | Top Dead Spot Angle | `uint16` (2 B) | `1°` |
| Bit 10 | `0x0400` | Bottom Dead Spot Angle | `uint16` (2 B) | `1°` |
| Bit 11 | `0x0800` | Accumulated Energy | `uint16` (2 B) | `1 kJ` |

**Rollover-Safe Cadence Derivation from `0x2A63` (Bit 5):**
```ts
const dRevs = (crankRevs - prevCrankRevs) & 0xFFFF;
const dTimeTicks = (crankTime - prevCrankTime) & 0xFFFF; // 1/1024 s ticks
if (dTimeTicks > 0 && dRevs > 0) {
  cadenceRpm = (dRevs / (dTimeTicks / 1024)) * 60;
  lastCrankChangeAt = now;
} else if (now - lastCrankChangeAt > 2500) {
  cadenceRpm = 0; // Coasting / stopped timeout
}
```

### 5.3 Heart Rate Measurement (`0x2A37` under `0x180D`)

Byte 0 = `flags: uint8`:
- **Bit 0 (`0x01`):** `0` → HR is `uint8` (Byte 1); `1` → HR is `uint16` LE (Bytes 1–2), in BPM.
- **Bits 1–2 (`0x06`):** Sensor Contact (`10` = supported/no contact, `11` = supported/contact detected).
- **Bit 3 (`0x08`):** Energy Expended present (`uint16` LE, 2 B, kJ).
- **Bit 4 (`0x10`):** RR-Intervals present (`N × uint16` LE, units of `1/1024 s`).

---

## 6. Virtual Shifting & ERG Mode Control Architecture

### 6.1 Virtual Drivetrain Gear Tables

#### A. Zwift Default 1×24 Mixed-Terrain Virtual Gear Ratios (Verified via Zwift Insider)

| Gear | Ratio | `GearRatioX10000` | Gear | Ratio | `GearRatioX10000` | Gear | Ratio | `GearRatioX10000` |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **1** | `0.75` | `7500` | **9** | `1.86` | `18600` | **17** | `3.49` | `34900` |
| **2** | `0.87` | `8700` | **10** | `2.04` | `20400` | **18** | `3.74` | `37400` |
| **3** | `0.99` | `9900` | **11** | `2.22` | `22200` | **19** | `3.99` | `39900` |
| **4** | `1.11` | `11100` | **12** | `2.40` | `24000` | **20** | `4.24` | `42400` |
| **5** | `1.23` | `12300` | **13** | `2.61` | `26100` | **21** | `4.54` | `45400` |
| **6** | `1.38` | `13800` | **14** | `2.82` | `28200` | **22** | `4.84` | `48400` |
| **7** | `1.53` | `15300` | **15** | `3.03` | `30300` | **23** | `5.14` | `51400` |
| **8** | `1.68` | `16800` | **16** | `3.24` | `32400` | **24** | `5.49` | `54900` |

#### B. Customizable 2×12 Road Presets (Optional UX Mode)
For riders who prefer real road gear callouts (e.g., `52×17` instead of `Gear 15`), VeloShift can also compute `ratio = chainring / cog` from selectable presets:
- **Shimano Compact 2×12:** `50/34T` × `[34, 30, 27, 24, 21, 19, 17, 15, 14, 13, 12, 11]` (`1.00` – `4.55`)
- **Mid-Compact 2×12:** `52/36T` × `[30, 27, 24, 21, 19, 17, 16, 15, 14, 13, 12, 11]` (`1.20` – `4.73`)
- **Sequential 1×24 (Default):** Zwift 24-speed table above (`0.75` – `5.49`, ~7–16% per click, single `+`/`-` indexing)

### 6.2 Comparing Virtual Shifting Engines (Dual-Engine Strategy)

| Approach | BLE Channel | Shift Feel & Latency | Pros | Cons / Risks | Recommendation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Option 1: Trainer-Native ZVS (`HubCommand 0x04`)** | `0xFC82` → `00000003-19ca-...` | **Instant (~20–50 ms), true flywheel inertia**, zero cadence-loop hunting | Hardware-native virtual shifting inside KICKR CORE 2 firmware; realistic sprints & coasting; supports independent virtual road grade (`InclineX100`) | Only works on Zwift-Ready trainers (KICKR CORE / CORE 2 / v6 / Move / Zwift Hub / JetBlack Victory); proprietary protocol could change in future firmware | **PRIMARY ENGINE** on KICKR CORE 2 (auto-selected when `0xFC82` / `00000001-19ca-...` is present) |
| **Option 2A: FTMS SIM Grade Modulation (`0x11`)** | `0x1826` → `0x2AD9` | **Fast (~100–200 ms), natural inertia** | Standard Bluetooth SIG FTMS (works on all modern smart trainers); preserves realistic road feel | KICKR CORE 2 clamps grade at `[-10%, +16%]`, so extreme gear ratios at steep virtual climbs/descents can saturate; physical chainring/cog ratio (`r_p`) must be configured (e.g., `42/14 = 3.0`) | **PRIMARY FALLBACK** when ZVS is absent/disabled |
| **Option 2B: FTMS ERG Power-Curve Emulation (`0x05`)** | `0x1826` → `0x2AD9` | **Moderate (~300–800 ms)** | Works on 100% of ERG-capable trainers regardless of grade clamps or `0x04` bugs; exact mathematical power curve at any virtual gear & slope | Requires 2–4 Hz closed-loop cadence→power updates; slightly less snappy on standing sprints; needs low-cadence guard | **SECONDARY FALLBACK** (selectable in Settings if `0x11` saturates) |
| **Option 2C: FTMS Resistance Level (`0x04`)** | `0x1826` → `0x2AD9` | Inconsistent on Wahoo | Simple 1-byte `uint8` command | Known Wahoo firmware quirk where `0x04` acks Success (`0x01`) without always altering brake force | **Not recommended** as primary on KICKR CORE 2 |

### 6.3 Physics Model for FTMS Fallbacks (Option 2A & Option 2B)

Define rider/environment constants:
- $m$: total mass `riderKg + bikeKg` (default `80 kg`)
- $g$: `9.80665 m/s²`, $\rho$: air density `1.225 kg/m³`
- $C_{rr}$: rolling resistance (`0.0040`), $C_d A$: aerodynamic drag area (`0.38–0.51 m²`, Zwift uses `0.51` in `SimulationParam` / `0.38` for realistic hoods speed)
- $C_w$: wheel circumference (`2.105 m` for 700×25c)
- $r_v$: active virtual gear ratio (from 24-speed table)
- $r_p$: physical drivetrain ratio on trainer (`frontChainring / 14` for Zwift Cog v2, e.g., `36 / 14 = 2.571` or `50 / 14 = 3.571`)
- $\omega$: rider cadence (RPM), $s_{\text{road}}$: user-selected virtual road slope (e.g. `0.00` for flat, `0.04` for +4% climb)

1. **Virtual Road Speed from Cadence & Virtual Gear:**
   $$v_v = \frac{\omega}{60} \cdot r_v \cdot C_w \quad [\text{m/s}]$$
2. **Target Road Resistance Power at Virtual Gear $r_v$ and Slope $s_{\text{road}}$:**
   $$P_{\text{target}}(v_v, s_{\text{road}}) = \max\!\Big(P_{\min},\; \big(m g (s_{\text{road}} + C_{rr}) + \tfrac{1}{2}\rho C_d A \, v_v^2\big) \cdot v_v\Big)$$
   *(Used directly by Option 2B at 2–4 Hz with EMA-smoothed cadence $\omega_{\text{smooth}}$ and clamp $[30\text{ W}, 1800\text{ W}]$.)*
3. **Equivalent FTMS SIM Grade for Option 2A (`0x11`):**  
   Because the trainer's flywheel spins at physical speed $v_p = \frac{\omega}{60} \cdot r_p \cdot C_w$, the trainer applies power $P_{\text{trainer}} \approx \big(m g (s_{\text{eff}} + C_{rr}) + \tfrac{1}{2}\rho C_d A \, v_p^2\big) \cdot v_p$. Setting $P_{\text{trainer}} = P_{\text{target}}$ and solving for effective FTMS grade $s_{\text{eff}}$:
   $$s_{\text{eff}} = \operatorname{clamp}\!\left(\frac{P_{\text{target}}(v_v, s_{\text{road}}) / \max(v_p, 1.5) - \tfrac{1}{2}\rho C_d A \, v_p^2}{m g} - C_{rr},\; -0.10,\; +0.16\right)$$
   - Send `grade = Math.round(s_eff * 10000)` (`0.01%` units) via FTMS `0x11` whenever the rider shifts gears or when cadence changes significantly (throttled to ≤ 2 Hz, deadband ≥ `0.15%` grade so the trainer never chatters!).

### 6.4 Bumpless Mode Transitions (ERG ↔ Virtual Shifting) & Safety Guards

1. **ERG → Virtual Shifting ("Bumpless Gear Matching"):**
   - Given current cadence $\omega$ (clamped to `[65, 105]` RPM if momentarily coasting), current ERG wattage $P_{\text{erg}}$, and current virtual road slope $s_{\text{road}}$, search gears $g \in \{1..24\}$ for the gear $g^*$ minimizing $|P_{\text{target}}(v_v(g, \omega), s_{\text{road}}) - P_{\text{erg}}|$.
   - Immediately command gear $g^*$ (via ZVS `0x04` `PhysicalParam` + `SimulationParam`, or FTMS `0x11` SIM) so pedal feel transitions seamlessly with **zero sudden resistance cliff**.
2. **Virtual Shifting → ERG Mode:**
   - User-configurable policy:
     - **Resume Target (Default for workouts):** Restore saved ERG setpoint (or active structured workout interval wattage).
     - **Lock Current Power (Free-ride convenience):** Set ERG target to current 3-second rolling average power (rounded to nearest 5 W).
   - Send `0x05 Set Target Power` (FTMS) or `0x04 HubCommand.PowerTarget` (ZVS).
3. **ERG Spiral-of-Death Protection (Auto-Pause / Recovery):**
   - If in ERG mode and `cadence < 45 rpm` continuously for `> 3.0 s` while `targetPower > 100 W`: temporarily drop commanded target power to a safe recovery floor (`Math.min(80, targetPower * 0.45)`) and flag `ERG_RECOVERY` in UI.
   - Once `cadence >= 60 rpm` for `1.5 s`, linearly ramp target power back to `targetPower` over `3.0 s`.
4. **Click Controls Summary (Consistent Across v1 & v2):**
   - **Virtual Shift Mode:** `+` = Shift Up, `-` (or `B` in Right-Only) = Shift Down; Long-press `+`/`-` combo (v1) or `Z` / long-press `A` (v2) = **Toggle ERG ↔ Virtual Shift**.
   - **ERG Mode:** `+` = Target Power `+5 W` (long-press `+25 W`), `-` (or `B`) = Target Power `-5 W` (long-press `-25 W`); Combo / `Z` = **Toggle back to Virtual Shift** (with Bumpless Gear Matching!).

---

## 7. Web Bluetooth API Support, Browser Matrix & Implementation Caveats

### 7.1 Platform & Browser Compatibility Matrix

| Platform | Browser | Status | Required Setup / Caveats |
| :--- | :--- | :---: | :--- |
| **macOS** | Chrome 56+ / Edge 79+ | **Full Support** | Grant Bluetooth permission to Chrome in *System Settings → Privacy & Security → Bluetooth*. Safari & Firefox are **unsupported**. |
| **Windows 10/11** | Chrome 70+ / Edge 79+ | **Full Support** | Requires BLE 4.0+ adapter (Intel / BT 5.0+ strongly recommended; cheap CSR dongles drop FTMS notifications). Disable USB selective suspend if dropouts occur. |
| **Android** | Chrome / Edge / Samsung Internet | **Full Support** | Android requires **Location Services ON** (Android ≤ 11) / **Nearby Devices** permission (Android 12+) for BLE scan. Keep screen awake (backgrounding kills BLE). |
| **Linux** | Chrome / Edge / Chromium | **Conditional** | Requires BlueZ ≥ 5.41 and `chrome://flags/#enable-experimental-web-platform-features` enabled. |
| **iOS / iPadOS** | Safari / Chrome / Edge | **Not Supported** | Apple enforces WebKit (no Web Bluetooth API). |
| **iOS / iPadOS** | **Bluefy** / **WebBLE** | **Workaround Supported** | Standalone iOS Web Bluetooth wrapper browsers. Grant Bluetooth permission in iOS Settings. **Serialize all multi-device GATT connections sequentially** (connect trainer fully before scanning for Click). |

### 7.2 Mandatory Web Bluetooth Engineering Rules for VeloShift

1. **HTTPS / `localhost` Only:** `navigator.bluetooth` is undefined on plain HTTP origins.
2. **Explicit User Gesture Per Device:** Trigger `requestDevice()` directly from a click handler (`Connect Trainer` button and `Connect Shifter` button — never chained after an async delay that expires user activation!).
3. **Mandatory `optionalServices` Whitelists:**
   ```ts
   // Wahoo KICKR CORE 2 (and any FTMS trainer)
   const TRAINER_REQUEST_OPTIONS: RequestDeviceOptions = {
     filters: [
       { services: [0x1826] }, // FTMS
       { services: [0x1818] }, // Cycling Power
       { namePrefix: 'KICKR' },
       { namePrefix: 'WAHOO' },
     ],
     optionalServices: [
       0x1826, // FTMS
       0x1818, // Cycling Power (+ Wahoo A026E005)
       0x180D, // Heart Rate (KICKR Bridge)
       0x180A, // Device Information
       0xFC82, // Zwift Virtual Shifting (16-bit)
       '00000001-19ca-4651-86e5-fa29dcdd09d1', // Zwift Virtual Shifting (legacy 128-bit)
     ],
   };

   // Zwift Click v1 / v2 / Ride
   const CLICK_REQUEST_OPTIONS: RequestDeviceOptions = {
     filters: [
       { services: [0xFC82] },
       { services: ['00000001-19ca-4651-86e5-fa29dcdd09d1'] },
       { namePrefix: 'Zwift' },
     ],
     optionalServices: [
       0xFC82,
       '00000001-19ca-4651-86e5-fa29dcdd09d1',
       0x180F, // Battery Service
       0x180A, // Device Information
     ],
   };
   ```
   > **Avoid `manufacturerData` Filters in `requestDevice()`:** While Chrome 92+ desktop/Android added `manufacturerData` filters, Bluefy (iOS) and older BlueZ stacks reject or ignore them. Use `services` + `namePrefix` filters above (plus an "All BLE Devices" fallback button using `acceptAllDevices: true` with the same `optionalServices`).
4. **Strict Per-Device Async GATT Operation Queue:** Web Bluetooth throws `NetworkError: GATT operation already in progress` whenever two `readValue` / `writeValue*` / `startNotifications` calls overlap. Wrap every device's GATT calls in a promise-chaining FIFO queue with retry-on-transient-error and command coalescing (e.g., if the user clicks `+` 4 times rapidly in 150 ms, coalesce queued gear writes to send only the latest target gear!).
5. **Indications via `startNotifications()`:** Web Bluetooth exposes no separate `startIndications()` method — `characteristic.startNotifications()` automatically writes the right CCCD (`0x0002` for Indicate on `0x2AD9` and `00000004-19ca-...`, `0x0001` for Notify on `0x2AD2` and `00000002-19ca-...`).
6. **Dynamic Write Method Selection:** Check `char.properties.write` vs `char.properties.writeWithoutResponse`:
   - FTMS `0x2AD9`: Always use `writeValueWithResponse()` (wait for `0x80` indication or 1.5 s timeout).
   - Zwift `00000003-19ca-...`: Prefer `writeValueWithoutResponse()` when available (lowest latency for rapid virtual shifts, avoids Bluefy ACK stalls), falling back to `writeValueWithResponse()`.
7. **Auto-Reconnect & Wake Lock:**
   - Listen to `device.addEventListener('gattserverdisconnected', ...)` and run bounded exponential backoff reconnect (`device.gatt.connect()` + full re-subscribe + re-apply current mode/gear/ERG target!).
   - Acquire `navigator.wakeLock.request('screen')` during active rides so mobile/laptop power management does not suspend BLE sockets.

---

## 8. Verification & Source References

### Hardware & Trainer Specifications
- **Wahoo Fitness — KICKR CORE 2 Product & Specs (Wi-Fi, KICKR Bridge, Race Mode 10 Hz, ±2%, 1800 W, -10%/+16%, Virtual Shifting):** https://www.wahoofitness.com/devices/indoor-cycling/bike-trainers/kickr-core-buy
- **DC Rainmaker — Wahoo KICKR CORE 2 In-Depth Review (3 simultaneous BLE connections, unlimited ANT+/FE-C, Wi-Fi vs Direct Connect, Zwift Cog v2 & Click v2):** https://www.dcrainmaker.com/
- **Zwift Insider — Zwift Virtual Shifting 24-Gear Ratio Chart (`0.75` – `5.49`) & Zwift Cog v2 14T Indexing:** https://zwiftinsider.com/virtual-shifting/

### Zwift BLE Protocol (`0xFC82`, `00000001-19ca-...`, Click v1/v2, Ride, ZVS Trainer `HubCommand`)
- **Makinolo — Reverse Engineering Zwift Play, Zwift Ride (`0x23` `RideKeyPadStatus`, `RideButtonMask`), and Zwift Hub/Trainer Protocol (`0x04` `HubCommand`, `SimulationParam`, `PhysicalParam`, `GearRatioX10000`, `0x03` `HubRidingData`):** https://www.makinolo.com/blog/
- **OpenBikeControl (`bikecontrol`, formerly `SwiftControl`) — Zwift Click v1/v2 Support, 1-Minute / 24-Hour Encryption Timeout Analysis, and Right-Side-Only Mode (v6.4+):** https://bikecontrol.app/ and https://github.com/OpenBikeControl/bikecontrol
- **`swift-gears/GearsCore` (`Zwift.swift`) — Verified `HubCommand` (`0x04`) & `GearRatioX10000` Protobuf Encoding for Wahoo KICKR CORE Native Virtual Shifting:** https://github.com/swift-gears/GearsCore
- **`qdomyos-zwift` (QZ) — `zwiftclickremote.cpp` & Wahoo KICKR BLE/FTMS Implementations:** https://github.com/cagnulein/qdomyos-zwift
- **`jat255/zwift_click_handling` — Unencrypted Zwift Click v1 BLE Connection & Button Handling:** https://github.com/jat255/zwift_click_handling
- **`thomaschampagne/zwiftboard` & `jespern/zwahoo` & `Atlanwhite147/openzclick` — Zwift Click v2 `0xFC82` / `0x23` Bitmask & Handshake References:** https://github.com/thomaschampagne/zwiftboard , https://github.com/jespern/zwahoo , https://github.com/Atlanwhite147/openzclick
- **`ajchellew/zwiftplay` — Legacy Zwift Play ECDH/AES-CCM Protocol Research:** https://github.com/ajchellew/zwiftplay
- **Rustine (`crates/proto/src/zwift.rs`) — Zwift BLE Manufacturer Device Type IDs (`0x09` Click v1, `0x0A`/`0x0B` Click v2) & Opcode Mapping (`0x37`, `0x23`):** https://sw-servers.net/

### Bluetooth SIG Standards & Legacy Wahoo Protocol
- **Bluetooth SIG — Fitness Machine Service (FTMS v1.0, `0x1826`, `0x2AD2`, `0x2AD6`, `0x2AD8`, `0x2AD9`, `0x2ADA`), Cycling Power Service (CPS v1.1, `0x1818`, `0x2A63`), Heart Rate Service (`0x180D`, `0x2A37`), Assigned Numbers (`0x094A` Zwift Inc., `0xFC82`):** https://www.bluetooth.com/specifications/specs/
- **GoldenCheetah / Incyclist — Wahoo KICKR Custom Control Point (`A026E005-0A7D-4AB3-97FA-F1500F9FEB8B`) Opcodes (`0x20`, `0x40`–`0x48`):** https://github.com/GoldenCheetah/GoldenCheetah and https://incyclist.com/
- **W3C Web Bluetooth API Specification & Browser Compatibility:** https://webbluetoothcg.github.io/web-bluetooth/
