'use strict';

const BaseDriver = require('../../lib/BaseDriver');

class HotWaterHeatPumpDriver extends BaseDriver {

  async onInit() {
    this._modeChangedTrigger = this.homey.flow
      .getDeviceTriggerCard('hot_water_mode_changed');

    this.homey.flow
      .getConditionCard('hot_water_mode_is')
      .registerRunListener(async args => {
        return args.device.getCapabilityValue('hot_water_mode') === args.mode;
      });

    this.homey.flow
      .getActionCard('set_hot_water_mode')
      .registerRunListener(async args => {
        await args.device.setMode(args.mode);
      });
  }

  triggerModeChanged(device, mode) {
    this._modeChangedTrigger
      .trigger(device, { mode })
      .catch(this.error);
  }

}

module.exports = HotWaterHeatPumpDriver;
