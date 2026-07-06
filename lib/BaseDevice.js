'use strict';

const Homey = require('homey');
const {
  POLL_INTERVAL_DEFAULT,
  POLL_INTERVAL_MIN,
  POLL_INTERVAL_MAX,
} = require('./constants');

/**
 * Shared device logic: polling loop, availability, fault alarms and
 * credential handling. Subclasses implement:
 *
 * - `getProtocolCodes()` — the codes to read every poll
 * - `applyState(values, ranges)` — map the returned values onto capabilities
 */
class BaseDevice extends Homey.Device {

  async onInit() {
    this.deviceCode = this.getData().id;
    this._pollTimer = null;
    this._failedPolls = 0;

    this._initApi();

    // Poll immediately, then on the configured interval
    this._poll().catch(err => this.error('Initial poll failed:', err.message));
    this._startPolling();
  }

  _initApi() {
    this.api = this.homey.app.getApi({
      username: this.getStoreValue('username'),
      password: this.getStoreValue('password'),
      appId: this.getStoreValue('appId') || null,
    });
  }

  /** Called by the driver after a repair updated the credentials. */
  async onCredentialsChanged() {
    this._initApi();
    await this._poll();
  }

  _startPolling() {
    if (this._pollTimer) this.homey.clearInterval(this._pollTimer);

    let interval = this.getSetting('poll_interval') || POLL_INTERVAL_DEFAULT;
    interval = Math.max(POLL_INTERVAL_MIN, Math.min(POLL_INTERVAL_MAX, interval));

    this._pollTimer = this.homey.setInterval(() => {
      this._poll().catch(err => this.error('Poll failed:', err.message));
    }, interval * 1000);
  }

  async _poll() {
    try {
      const status = await this.api.getStatus(this.deviceCode);

      if (status.deviceStatus && status.deviceStatus !== 'ONLINE') {
        await this.setUnavailable(this.homey.__('device.offline')).catch(this.error);
        return;
      }

      await this._updateFaultState(status.isFault);

      const { values, ranges } = await this.api.getData(this.deviceCode, this.getProtocolCodes());
      await this.applyState(values, ranges);

      this._failedPolls = 0;
      await this.setAvailable().catch(this.error);
    } catch (err) {
      this._failedPolls += 1;

      // Tolerate transient cloud errors before marking unavailable
      if (this._failedPolls >= 3) {
        await this.setUnavailable(err.message).catch(this.error);
      }

      throw err;
    }
  }

  async _updateFaultState(isFault) {
    if (!this.hasCapability('alarm_generic')) return;

    const wasFault = this.getCapabilityValue('alarm_generic') === true;
    await this.setCapabilityValue('alarm_generic', isFault).catch(this.error);

    if (isFault && !wasFault) {
      const description = await this.api.getFaultDescription(this.deviceCode)
        .catch(() => null);
      await this.setWarning(description || this.homey.__('device.fault')).catch(this.error);
    } else if (!isFault && wasFault) {
      await this.unsetWarning().catch(this.error);
    }
  }

  /**
   * Write protocol codes to the unit and poll shortly after, so the
   * capability values reflect what the unit actually accepted.
   */
  async controlAndRefresh(values) {
    await this.api.control(this.deviceCode, values);

    this.homey.setTimeout(() => {
      this._poll().catch(err => this.error('Refresh after control failed:', err.message));
    }, 2000);
  }

  /** Set a capability value only if the capability exists and value is valid. */
  async setCapabilitySafe(capability, value) {
    if (!this.hasCapability(capability)) return;
    if (value === null || value === undefined || Number.isNaN(value)) return;
    await this.setCapabilityValue(capability, value).catch(err => {
      this.error(`Failed to set ${capability}:`, err.message);
    });
  }

  /**
   * Apply the unit's own reported min/max for a writable code to a
   * capability (e.g. target_temperature), so the Homey UI matches what the
   * unit actually accepts.
   */
  async applyCapabilityRange(capability, range) {
    if (!range || !this.hasCapability(capability)) return;

    this._appliedRanges = this._appliedRanges || {};
    const previous = this._appliedRanges[capability];
    if (previous && previous.min === range.min && previous.max === range.max) return;

    try {
      const options = this.getCapabilityOptions(capability);
      await this.setCapabilityOptions(capability, {
        ...options,
        min: range.min,
        max: range.max,
      });
      this._appliedRanges[capability] = range;
      this.log(`Applied ${capability} range ${range.min}–${range.max} from unit`);
    } catch (err) {
      this.error(`Failed to apply ${capability} range:`, err.message);
    }
  }

  /** Parse a protocol value as a float, or null. */
  static toNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const num = parseFloat(value);
    return Number.isNaN(num) ? null : num;
  }

  async onSettings({ changedKeys }) {
    if (changedKeys.includes('poll_interval')) {
      // Restart the timer after the settings transaction completes
      this.homey.setTimeout(() => this._startPolling(), 500);
    }
  }

  async onDeleted() {
    if (this._pollTimer) this.homey.clearInterval(this._pollTimer);
  }

}

module.exports = BaseDevice;
