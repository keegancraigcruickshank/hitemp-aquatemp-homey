'use strict';

/**
 * Constants for the AquaTemp / HiTemp cloud API.
 *
 * All endpoint paths, parameter names and protocol codes were sourced from
 * community reverse-engineering efforts. See the README "Credits" section.
 */

const API_BASE_URL = 'https://cloud.linked-go.com:449/crmservice/api';

const ENDPOINTS = {
  LOGIN: '/app/user/login',
  USER_INFO: '/app/user/getUserInfo',
  DEVICE_LIST: '/app/device/deviceList',
  SHARED_DEVICES: '/app/device/getMyAppectDeviceShareDataList',
  DEVICE_DATA: '/app/device/getDataByCode',
  DEVICE_CONTROL: '/app/device/control',
  DEVICE_STATUS: '/app/device/getDeviceStatus',
  DEVICE_FAULT: '/app/device/getFaultDataByDeviceCode',
};

/**
 * Product IDs registered on the AquaTemp/HiTemp cloud platform.
 * Used when requesting the device list.
 */
const PRODUCT_IDS = [
  '1245226668902080512', // HiTemp (domestic hot water)
  '1132174963097280512', // AquaTemp
  '1656269521923575808', // AquaTemp
  '1663080854333558784', // AquaTemp
  '1596427678569979904', // AquaTemp
  '1674238226096406528', // AquaTemp
  '1650063968998252544', // AquaTemp
  '1668781858447085568', // AquaTemp
  '1186904563333062656', // AquaTemp
  '1158905952238313472', // AquaTemp
  '1442284873216843776', // AquaTemp
  '1732565142225256450', // AquaTemp
  '1548963836789501952', // AquaTemp
  '1669159229372477440', // AquaTemp
  '1650758828508766208', // AquaTemp
  '1664085465655808000', // AquaTemp
];

/**
 * One email address can have SEVERAL separate accounts on this cloud — one
 * per mobile app it was registered through (the `appId` "realm"). A login
 * without an appId resolves to a default realm which may not be the one the
 * device is bound to, so pairing sweeps these known realms. Unknown appIds
 * are harmless: the server falls back to the default account.
 *
 * Known so far: 14 = HiTemp app, 13 = AquaTemp app.
 */
const APP_ID_REALMS = [null, '14', '13', '1', '2', '21'];

/** API error code returned when the x-token has expired or been replaced. */
const ERROR_CODE_INVALID_TOKEN = '-100';

/** Poll interval bounds (seconds). The official apps poll every 5 minutes. */
const POLL_INTERVAL_DEFAULT = 300;
const POLL_INTERVAL_MIN = 60;
const POLL_INTERVAL_MAX = 900;

/**
 * Hot water heat pump (HiTemp / EvoHeat DHW) protocol codes.
 * Verified by live capture against HiTemp units.
 */
const HOT_WATER = {
  POWER: 'Power', // '0' standby / '1' on
  TARGET_TEMP: 'R01', // Target temperature; allowed range is reported by the unit
  HYSTERESIS: 'R03', // Restart hysteresis
  MODE: 'Mode',
  TEMP_CODES: ['T01', 'T02', 'T03', 'T04'],
  MODES: { eco: '2', hybrid: '3', fast: '4' },
  TEMP_MIN: 38,
  TEMP_MAX: 75,
  HYSTERESIS_MIN: 1,
  HYSTERESIS_MAX: 20,
  // Two sensor layouts exist in the wild (differs per firmware generation).
  // 'alternate' verified live on an EvoHeat DHW unit (product 1245226668902080512).
  SENSOR_MAPPINGS: {
    standard: { bottom: 'T01', top: 'T02', coil: 'T03', ambient: 'T04' },
    alternate: { ambient: 'T01', bottom: 'T02', top: 'T03', coil: 'T04' },
  },
};

/**
 * Pool heat pump (AquaTemp platform) protocol codes.
 */
const POOL = {
  POWER: 'Power', // '0' off / '1' on
  MODE: 'Mode',
  SET_TEMP: 'Set_Temp', // Written alongside the per-mode setpoint
  SILENT: 'Manual-mute', // '0' normal / '1' silent
  MODES: { cool: '0', heat: '1', auto: '2' },
  // Per-mode target temperature setpoints
  TARGET_TEMP: { cool: 'R01', heat: 'R02', auto: 'R03' },
  // Per-mode allowed setpoint range, reported by the unit itself
  RANGE: {
    cool: { min: 'R08', max: 'R09' },
    heat: { min: 'R10', max: 'R11' },
    auto: { min: 'R08', max: 'R11' },
  },
  TEMPS: { inlet: 'T02', outlet: 'T03', ambient: 'T05' },
  TEMP_MIN: 12,
  TEMP_MAX: 42,
};

module.exports = {
  API_BASE_URL,
  ENDPOINTS,
  PRODUCT_IDS,
  APP_ID_REALMS,
  ERROR_CODE_INVALID_TOKEN,
  POLL_INTERVAL_DEFAULT,
  POLL_INTERVAL_MIN,
  POLL_INTERVAL_MAX,
  HOT_WATER,
  POOL,
};
