<p align="center">
  <img src="assets/images/large.png" alt="HiTemp & AquaTemp for Homey" width="420"/>
</p>

<h1 align="center">HiTemp & AquaTemp for Homey</h1>

<p align="center">
  Control your <strong>HiTemp</strong> and <strong>AquaTemp</strong>-compatible heat pumps
  (including <strong>EvoHeat</strong> and <strong>Midas</strong> branded units) from
  <a href="https://homey.app">Homey</a> — hot water tanks and pool heaters alike.
</p>

<p align="center">
  <a href="https://github.com/keegancraigcruickshank/hitemp-aquatemp-homey/actions/workflows/validate.yml">
    <img src="https://github.com/keegancraigcruickshank/hitemp-aquatemp-homey/actions/workflows/validate.yml/badge.svg" alt="Validate Homey App"/>
  </a>
  <img src="https://img.shields.io/badge/Homey%20SDK-v3-00e6a0" alt="Homey SDK v3"/>
  <img src="https://img.shields.io/badge/dependencies-zero-brightgreen" alt="Zero runtime dependencies"/>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT License"/></a>
</p>

---

Many heat pumps sold under the **HiTemp**, **EvoHeat**, **AquaTemp**, **Midas** and similar brands
are connected to the same cloud platform (`cloud.linked-go.com`). If you control your heat pump
with the *HiTemp* or *AquaTemp* mobile app, this Homey app can control it too.

## ✨ Features

|  | Hot Water Heat Pump | Pool Heat Pump |
|---|---|---|
| Target temperature | ✅ follows the unit's own range | ✅ per-mode setpoint |
| Operating mode | ✅ Eco / Hybrid / Fast | ✅ Heating / Cooling / Auto |
| Power on/off | ✅ | ✅ |
| Silent mode | — | ✅ |
| Temperature sensors | Tank top & bottom, coil, ambient | Water inlet & outlet, ambient |
| Fault alarm | ✅ with fault description | ✅ with fault description |
| Restart hysteresis | ✅ (device setting) | — |
| Flow cards | ✅ triggers, conditions & actions | ✅ triggers, conditions & actions |

Everything is exposed as native Homey capabilities, so temperatures show up in **Insights**,
mode changes can **trigger Flows**, and the thermostat dial works from the Homey app,
widgets and voice assistants.

## 🚀 Getting started

### 1. Create a dedicated account (strongly recommended)

The HiTemp/AquaTemp cloud allows **only one active session per account**. If Homey and your
phone share an account they will constantly log each other out.

1. Create a second account in the HiTemp/AquaTemp mobile app.
2. From your main account, **share your device** to the new account (device sharing is built
   into the app).
3. Use the new account's credentials when pairing with Homey.

### 2. Install the app

Until the app is available in the Homey App Store, install it with the
[Homey CLI](https://apps.developer.homey.app/the-basics/getting-started):

```bash
npm install -g homey
git clone https://github.com/keegancraigcruickshank/hitemp-aquatemp-homey.git
cd hitemp-aquatemp-homey
homey app install
```

### 3. Pair your heat pump

1. In Homey, go to **Devices → Add device → HiTemp & AquaTemp**.
2. Pick **Hot Water Heat Pump** (home hot water tank) or **Pool Heat Pump**.
3. Log in with your (dedicated) HiTemp/AquaTemp account.
4. Select your device from the list — done!

## 🔧 Device settings

| Setting | Driver | Description |
|---|---|---|
| Poll interval | both | How often Homey fetches fresh values (60–900 s, default 300 s — the same interval the official app uses) |
| Restart hysteresis | hot water | How far the temperature may drop below the target before the pump restarts (`R03`) |
| Temperature sensor layout | hot water | Some firmware generations report the tank sensors on different codes; switch this if your readings look swapped |

## 🧩 Flow cards

**Hot Water Heat Pump**

- *Trigger:* The operating mode changed (with `mode` token)
- *Condition:* The operating mode is / isn't Eco · Hybrid · Fast
- *Action:* Set the operating mode to Eco · Hybrid · Fast
- Plus all standard cards for target temperature, measured temperatures and the fault alarm

**Pool Heat Pump**

- *Trigger:* The operating mode changed (with `mode` token)
- *Condition:* The operating mode is / isn't Heating · Cooling · Auto
- *Condition:* Silent mode is / isn't on
- *Action:* Set the operating mode · Turn silent mode on/off
- Plus all standard cards for on/off, target temperature, measured temperatures and the fault alarm

## 🌐 Cloud API

This app talks to the HiTemp/AquaTemp cloud REST API. There is no official documentation —
everything below was reverse-engineered by the community (see [Credits](#-credits)).

**Base URL:** `https://cloud.linked-go.com:449/crmservice/api`

| Endpoint | Purpose |
|---|---|
| `POST /app/user/login` | Log in with `userName` + MD5-hashed `password`, returns an `x-token` |
| `POST /app/user/getUserInfo` | Returns the `userId` (needed for shared-device listing) |
| `POST /app/device/deviceList` | List devices registered to the account |
| `POST /app/device/getMyAppectDeviceShareDataList` | List devices shared to the account |
| `POST /app/device/getDataByCode` | Read protocol codes (`deviceCode` + `protocalCodes[]`) |
| `POST /app/device/control` | Write protocol codes (`param[]` of `deviceCode`/`protocolCode`/`value`) |
| `POST /app/device/getDeviceStatus` | Online/fault status of a device |
| `POST /app/device/getFaultDataByDeviceCode` | Human-readable fault history |

All authenticated calls send the `x-token` header. When the cloud returns `error_code: -100`
the session has expired (or another client logged in) and the app transparently re-authenticates.

### Account realms (`appId`)

One email address can have **several separate accounts** on this cloud — one per mobile app
it was registered through. The login endpoint accepts an optional `appId` in the body that
selects the realm (observed: `14` = HiTemp app, `13` = AquaTemp app). A login without an
`appId` resolves to a default realm, which may not be the one your device is bound to —
if you ever registered in more than one of the vendor apps, your device can be "invisible"
even though your credentials work. This app sweeps the known realms during pairing and
remembers the realm each device was found in. Unknown `appId` values are harmless; the
server falls back to the default account.

### Protocol codes — hot water (HiTemp / EvoHeat DHW)

| Code | Meaning | Access |
|---|---|---|
| `Power` | `0` standby · `1` on | read/write |
| `R01` | Target temperature (unit reports its own range, e.g. 38–75 °C) | read/write |
| `R03` | Restart hysteresis | read/write |
| `Mode` | Operating mode (values vary per firmware¹) | read/write |
| `T01`–`T04` | Ambient / tank bottom / tank top / coil temperature² | read |

¹ Some firmwares use `2` Eco · `3` Hybrid · `4` Fast; others use a `0`–`7` enum.
The `getDataByCode` response includes each code's allowed range, which the app uses to
size the temperature dial.

² Two sensor layouts exist in the wild (some units report tank bottom on `T01` instead of
ambient); the driver has a setting to switch between them.

### Protocol codes — pool (AquaTemp platform)

| Code | Meaning | Access |
|---|---|---|
| `Power` | `0` off · `1` on | read/write |
| `Mode` | `0` Cooling · `1` Heating · `2` Auto | read/write |
| `R01` / `R02` / `R03` | Setpoint for cool / heat / auto mode | read/write |
| `Set_Temp` | Written alongside the per-mode setpoint | write |
| `R08`–`R11` | Min/max allowed setpoints per mode | read |
| `T02` / `T03` / `T05` | Water inlet / water outlet / ambient temperature | read |
| `Manual-mute` | Silent mode: `0` normal · `1` silent | read/write |

## 🩺 Troubleshooting

**Login works but no devices are found while pairing**
→ Your email probably has multiple accounts on the vendor cloud (one per mobile app you
ever registered with — see [Account realms](#account-realms-appid)). The app sweeps the
known realms automatically; if your device still doesn't show, open an issue with the
app you use and we'll add its realm.

**The device keeps going unavailable / "please login again" errors**
→ You're sharing the account with the mobile app or another integration. Use a dedicated
account (see [Getting started](#-getting-started)).

**Temperatures look swapped (ambient shows tank temperature)**
→ Open the device settings and switch **Temperature sensor layout** to *Alternate*.

**Values lag behind reality**
→ The cloud itself only refreshes every few minutes; lowering the poll interval below 60 s
doesn't help and may trip session limits. This is a limitation of the vendor cloud, not Homey.

## 🙏 Credits

This app builds on the reverse-engineering work of the open source community:

- [europer/hitemp-aquatemp-home_assisent](https://github.com/europer/hitemp-aquatemp-home_assisent) — HiTemp MQTT proxy; verified the DHW protocol codes and mode values by live capture
- [radical-squared/aquatemp](https://github.com/radical-squared/aquatemp) — Home Assistant AquaTemp integration; endpoint paths, product IDs and pool protocol mappings
- [dst6se/aquatemp](https://github.com/dst6se/aquatemp) — original AquaTemp reverse-engineering work
- [MiRo1310/ioBroker.midas-aquatemp](https://github.com/MiRo1310/ioBroker.midas-aquatemp) — ioBroker adapter confirming the API structure

## ⚠️ Disclaimer

This is an unofficial app. It is **not** affiliated with, endorsed by, or supported by
HiTemp, EvoHeat, AquaTemp, Aquark, or any heat pump manufacturer. Product names are used
solely to describe compatibility. Use at your own risk — you are sending commands to your
own heating equipment.

## 🤝 Contributing

Issues and pull requests are welcome! If your heat pump uses different protocol codes,
please open an issue with the device model and (redacted) API responses so support can
be added. Validate changes locally with:

```bash
homey app validate --level publish
```

## 📄 License

[MIT](LICENSE) © Keegan Cruickshank
