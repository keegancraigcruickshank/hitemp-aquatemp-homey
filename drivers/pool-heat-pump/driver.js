'use strict';

const BaseDriver = require('../../lib/BaseDriver');

class PoolHeatPumpDriver extends BaseDriver {

  async onInit() {
    this._modeChangedTrigger = this.homey.flow
      .getDeviceTriggerCard('pool_mode_changed');

    this.homey.flow
      .getConditionCard('pool_mode_is')
      .registerRunListener(async args => {
        return args.device.getCapabilityValue('pool_mode') === args.mode;
      });

    this.homey.flow
      .getConditionCard('silent_mode_is')
      .registerRunListener(async args => {
        return args.device.getCapabilityValue('silent_mode') === true;
      });

    this.homey.flow
      .getActionCard('set_pool_mode')
      .registerRunListener(async args => {
        await args.device.setMode(args.mode);
      });

    this.homey.flow
      .getActionCard('set_silent_mode')
      .registerRunListener(async args => {
        await args.device.setSilentMode(args.state === 'on');
      });
  }

  triggerModeChanged(device, mode) {
    this._modeChangedTrigger
      .trigger(device, { mode })
      .catch(this.error);
  }

}

module.exports = PoolHeatPumpDriver;
