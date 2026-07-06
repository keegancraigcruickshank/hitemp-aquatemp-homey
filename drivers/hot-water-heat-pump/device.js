'use strict';

const BaseDevice = require('../../lib/BaseDevice');
const { HOT_WATER } = require('../../lib/constants');

const MODE_TO_VALUE = HOT_WATER.MODES;
const VALUE_TO_MODE = Object.fromEntries(
  Object.entries(HOT_WATER.MODES).map(([mode, value]) => [value, mode]),
);

class HotWaterHeatPumpDevice extends BaseDevice {

  async onInit() {
    // Devices paired before v1.0.1 don't have onoff yet
    if (!this.hasCapability('onoff')) {
      await this.addCapability('onoff').catch(this.error);
    }

    this.registerCapabilityListener('onoff', async value => {
      await this.controlAndRefresh({ [HOT_WATER.POWER]: value ? '1' : '0' });
    });

    this.registerCapabilityListener('target_temperature', async value => {
      await this.controlAndRefresh({ [HOT_WATER.TARGET_TEMP]: value });
    });

    this.registerCapabilityListener('hot_water_mode', async value => {
      await this.setMode(value);
    });

    await super.onInit();
  }

  getProtocolCodes() {
    return [
      HOT_WATER.POWER,
      HOT_WATER.TARGET_TEMP,
      HOT_WATER.HYSTERESIS,
      HOT_WATER.MODE,
      ...HOT_WATER.TEMP_CODES,
    ];
  }

  async applyState(values, ranges) {
    const sensors = HOT_WATER.SENSOR_MAPPINGS[this.getSetting('sensor_mapping')]
      || HOT_WATER.SENSOR_MAPPINGS.alternate;

    // The unit reports its own allowed target range (e.g. 38–75 °C)
    await this.applyCapabilityRange('target_temperature', ranges[HOT_WATER.TARGET_TEMP]);

    if (values[HOT_WATER.POWER] !== undefined) {
      await this.setCapabilitySafe('onoff', values[HOT_WATER.POWER] === '1');
    }

    await this.setCapabilitySafe('target_temperature',
      BaseDevice.toNumber(values[HOT_WATER.TARGET_TEMP]));

    const top = BaseDevice.toNumber(values[sensors.top]);
    await this.setCapabilitySafe('measure_temperature', top);
    await this.setCapabilitySafe('measure_temperature.top', top);
    await this.setCapabilitySafe('measure_temperature.bottom',
      BaseDevice.toNumber(values[sensors.bottom]));
    await this.setCapabilitySafe('measure_temperature.coil',
      BaseDevice.toNumber(values[sensors.coil]));
    await this.setCapabilitySafe('measure_temperature.ambient',
      BaseDevice.toNumber(values[sensors.ambient]));

    const mode = VALUE_TO_MODE[values[HOT_WATER.MODE]];
    const previousMode = this.getCapabilityValue('hot_water_mode');
    if (mode && mode !== previousMode) {
      await this.setCapabilitySafe('hot_water_mode', mode);
      // Don't trigger on the very first poll after pairing
      if (previousMode !== null) this.driver.triggerModeChanged(this, mode);
    } else if (!mode && values[HOT_WATER.MODE] !== undefined) {
      // Unknown mode value — log it so unmapped firmwares can be reported
      this.log(`Unmapped mode value: ${values[HOT_WATER.MODE]}`);
    }

    // Keep the hysteresis setting in sync with the unit
    const hysteresis = BaseDevice.toNumber(values[HOT_WATER.HYSTERESIS]);
    if (hysteresis !== null && hysteresis !== this.getSetting('hysteresis')) {
      await this.setSettings({ hysteresis }).catch(this.error);
    }
  }

  async setMode(mode) {
    const value = MODE_TO_VALUE[mode];
    if (!value) throw new Error(`Unknown mode: ${mode}`);

    await this.controlAndRefresh({ [HOT_WATER.MODE]: value });
    await this.setCapabilitySafe('hot_water_mode', mode);
  }

  async onSettings({ oldSettings, newSettings, changedKeys }) {
    await super.onSettings({ oldSettings, newSettings, changedKeys });

    if (changedKeys.includes('hysteresis')) {
      const value = Math.max(
        HOT_WATER.HYSTERESIS_MIN,
        Math.min(HOT_WATER.HYSTERESIS_MAX, newSettings.hysteresis),
      );
      await this.api.control(this.deviceCode, { [HOT_WATER.HYSTERESIS]: value });
    }

    if (changedKeys.includes('sensor_mapping')) {
      this.homey.setTimeout(() => {
        this._poll().catch(err => this.error('Poll failed:', err.message));
      }, 500);
    }
  }

}

module.exports = HotWaterHeatPumpDevice;
