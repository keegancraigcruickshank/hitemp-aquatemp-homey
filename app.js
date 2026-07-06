'use strict';

const Homey = require('homey');
const { HiTempApi } = require('./lib/HiTempApi');

class HiTempAquaTempApp extends Homey.App {

  async onInit() {
    /**
     * API clients keyed by account username, so multiple devices on the
     * same account share a single cloud session. The cloud only allows one
     * active session per account, so this matters.
     */
    this._apiClients = new Map();

    this.log('HiTemp & AquaTemp app has been initialized');
  }

  /**
   * Get (or create) a shared API client for the given credentials.
   *
   * @param {object} credentials
   * @param {string} credentials.username
   * @param {string} credentials.password
   * @param {string|null} [credentials.appId] - Account realm (see HiTempApi)
   * @returns {HiTempApi}
   */
  getApi({ username, password, appId = null }) {
    const key = `${username.trim().toLowerCase()}|${appId || ''}`;

    let api = this._apiClients.get(key);
    if (!api) {
      api = new HiTempApi({
        username: username.trim(),
        password,
        appId,
        log: (...args) => this.log('[api]', ...args),
      });
      this._apiClients.set(key, api);
    }

    return api;
  }

}

module.exports = HiTempAquaTempApp;
