'use strict';

const Homey = require('homey');
const { LoginError } = require('./HiTempApi');
const { APP_ID_REALMS } = require('./constants');

/**
 * Shared driver logic: cloud login and device discovery during pairing,
 * and credential updates during repair.
 */
class BaseDriver extends Homey.Driver {

  async onPair(session) {
    let credentials = null;

    session.setHandler('login', async data => {
      const api = this.homey.app.getApi({
        username: data.username,
        password: data.password,
      });

      try {
        await api.login();
      } catch (err) {
        if (err instanceof LoginError) return false;
        throw err;
      }

      credentials = { username: data.username, password: data.password };
      return true;
    });

    session.setHandler('list_devices', async () => {
      return this._discoverDevices(credentials);
    });
  }

  /**
   * One email address can have several accounts on this cloud — one per
   * mobile app it was registered through (the appId "realm"). The device is
   * only visible in the realm it was registered in, so sweep all known
   * realms and merge the results.
   */
  async _discoverDevices(credentials) {
    const found = new Map(); // deviceCode -> pairing entry
    const seenUsers = new Set(); // unknown appIds fall back to the default account

    for (const appId of APP_ID_REALMS) {
      try {
        const api = this.homey.app.getApi({ ...credentials, appId });
        await api.login();

        if (seenUsers.has(api._userId)) continue;
        seenUsers.add(api._userId);

        const devices = await api.getDevices();
        this.log(`Realm ${appId || 'default'}: ${devices.length} device(s)`);

        for (const device of devices) {
          if (found.has(device.deviceCode)) continue;

          found.set(device.deviceCode, {
            name: device.deviceNickName || device.deviceCode,
            data: {
              id: device.deviceCode,
            },
            store: {
              username: credentials.username,
              password: credentials.password,
              appId,
              productId: device.productId || null,
            },
          });
        }
      } catch (err) {
        // A realm that rejects the credentials simply doesn't exist for
        // this email — keep sweeping the others.
        this.log(`Realm ${appId || 'default'} failed: ${err.message}`);
      }
    }

    return [...found.values()];
  }

  async onRepair(session, device) {
    session.setHandler('login', async data => {
      const api = this.homey.app.getApi({
        username: data.username,
        password: data.password,
        appId: device.getStoreValue('appId') || null,
      });

      try {
        await api.login();
      } catch (err) {
        if (err instanceof LoginError) return false;
        throw err;
      }

      await device.setStoreValue('username', data.username);
      await device.setStoreValue('password', data.password);
      await device.onCredentialsChanged();

      return true;
    });
  }

}

module.exports = BaseDriver;
