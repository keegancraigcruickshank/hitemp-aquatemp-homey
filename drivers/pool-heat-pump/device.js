'use strict';

const BaseDevice = require('../../lib/BaseDevice');
const { POOL } = require('../../lib/constants');

const MODE_TO_VALUE = POOL.MODES;
const VALUE_TO_MODE = Object.fromEntries(
  Object.entries(POOL.MODES).map(([mode, value]) => [value, mode]),
);

class PoolHeatPumpDevice extends BaseDevice {

  async onInit() {
    this.registerCapabilityListener('onoff', async value => {
      await this.controlAndRefresh({ [POOL.POWER]: value ? '1' : '0' });
    });

    this.registerCapabilityListener('target_temperature', async value => {
      await this.setTargetTemperature(value);
    });

    this.registerCapabilityListener('pool_mode', async value => {
      await this.setMode(value);
    });

    this.registerCapabilityListener('silent_mode', async value => {
      await this.setSilentMode(value);
    });

    await super.onInit();
  }

  getProtocolCodes() {
    return [
      POOL.POWER,
      POOL.MODE,
      POOL.SILENT,
      ...Object.values(POOL.TARGET_TEMP),
      ...Object.values(POOL.TEMPS),
    ];
  }

  async applyState(values, ranges) {
    await this.setCapabilitySafe('onoff', values[POOL.POWER] === '1');

    await this.setCapabilitySafe('measure_temperature',
      BaseDevice.toNumber(values[POOL.TEMPS.inlet]));
    await this.setCapabilitySafe('measure_temperature.outlet',
      BaseDevice.toNumber(values[POOL.TEMPS.outlet]));
    await this.setCapabilitySafe('measure_temperature.ambient',
      BaseDevice.toNumber(values[POOL.TEMPS.ambient]));

    await this.setCapabilitySafe('silent_mode', values[POOL.SILENT] === '1');

    const mode = VALUE_TO_MODE[values[POOL.MODE]];
    if (mode) {
      const previousMode = this.getCapabilityValue('pool_mode');
      if (mode !== previousMode) {
        await this.setCapabilitySafe('pool_mode', mode);
        // Don't trigger on the very first poll after pairing
        if (previousMode !== null) this.driver.triggerModeChanged(this, mode);
      }

      // The active setpoint (and its allowed range) depend on the mode
      await this.applyCapabilityRange('target_temperature', ranges[POOL.TARGET_TEMP[mode]]);
      await this.setCapabilitySafe('target_temperature',
        BaseDevice.toNumber(values[POOL.TARGET_TEMP[mode]]));
    }
  }

  async setTargetTemperature(value) {
    const mode = this.getCapabilityValue('pool_mode') || 'heat';

    // Write both the per-mode setpoint and Set_Temp, matching the
    // behaviour of the official app.
    await this.controlAndRefresh({
      [POOL.TARGET_TEMP[mode]]: value,
      [POOL.SET_TEMP]: value,
    });
  }

  async setMode(mode) {
    const value = MODE_TO_VALUE[mode];
    if (value === undefined) throw new Error(`Unknown mode: ${mode}`);

    // Ensure the unit is powered on before switching mode
    if (this.getCapabilityValue('onoff') === false) {
      await this.api.control(this.deviceCode, { [POOL.POWER]: '1' });
    }

    await this.controlAndRefresh({ [POOL.MODE]: value });
    await this.setCapabilitySafe('pool_mode', mode);
  }

  async setSilentMode(enabled) {
    await this.controlAndRefresh({ [POOL.SILENT]: enabled ? '1' : '0' });
    await this.setCapabilitySafe('silent_mode', enabled);
  }

}

module.exports = PoolHeatPumpDevice;
