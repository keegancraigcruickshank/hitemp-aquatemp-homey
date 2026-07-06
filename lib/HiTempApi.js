'use strict';

const crypto = require('crypto');
const https = require('https');
const { URL } = require('url');

const {
  API_BASE_URL,
  ENDPOINTS,
  PRODUCT_IDS,
  ERROR_CODE_INVALID_TOKEN,
} = require('./constants');

/** Thrown when the cloud rejects the login credentials. */
class LoginError extends Error {}

/** Thrown when the cloud reports the token is no longer valid. */
class InvalidTokenError extends Error {}

/**
 * Minimal client for the AquaTemp / HiTemp cloud API (cloud.linked-go.com).
 *
 * - Passwords are sent as an MD5 hex digest (an API requirement, not a
 *   security feature — treat your credentials as sensitive regardless).
 * - Authentication uses an `x-token` header obtained from the login call.
 * - When the cloud responds with error code -100 the token has expired or
 *   another client logged in; the request is retried once after re-login.
 *
 * The cloud allows only ONE active session per account. Using the same
 * account in the mobile app will log this client out and vice versa.
 * Create a dedicated account and share your device to it.
 */
class HiTempApi {

  /**
   * @param {object} options
   * @param {string} options.username - Account email address
   * @param {string} options.password - Account password (plain text)
   * @param {string|null} [options.appId] - Account realm to log in to. One
   *   email can have several accounts on this cloud, one per mobile app it
   *   was registered through (e.g. '14' = HiTemp, '13' = AquaTemp).
   * @param {Function} [options.log] - Optional log function
   */
  constructor({ username, password, appId = null, log }) {
    this.username = username;
    this.passwordHash = crypto.createHash('md5').update(password, 'utf8').digest('hex');
    this.appId = appId;
    this.log = log || (() => {});

    this._token = null;
    this._userId = null;
    this._loginPromise = null;
  }

  /**
   * Log in and store the session token. Concurrent callers share one
   * in-flight login request.
   */
  async login() {
    if (this._loginPromise) return this._loginPromise;

    this._loginPromise = (async () => {
      const body = {
        userName: this.username,
        password: this.passwordHash,
      };
      if (this.appId) body.appId = this.appId;

      const result = await this._post(ENDPOINTS.LOGIN, body, { skipAuth: true });

      const token = result.objectResult && result.objectResult['x-token'];
      if (!token) {
        throw new LoginError(result.error_msg || 'Login failed, check your credentials');
      }

      this._token = token;
      this._userId = result.objectResult.userId || null;
      this.log('Logged in to HiTemp/AquaTemp cloud');
    })();

    try {
      await this._loginPromise;
    } finally {
      this._loginPromise = null;
    }
  }

  /**
   * List all devices registered to the account, including devices shared
   * from other accounts.
   *
   * @returns {Promise<Array<object>>} Raw device objects from the cloud
   */
  async getDevices() {
    const own = await this._request(ENDPOINTS.DEVICE_LIST, {
      productIds: PRODUCT_IDS,
      pageIndex: 1,
      pageSize: 999,
    });

    let shared = [];
    try {
      const userId = await this._getUserId();
      shared = await this._request(ENDPOINTS.SHARED_DEVICES, {
        productIds: PRODUCT_IDS,
        toUser: userId,
        pageIndex: 1,
        pageSize: 999,
      });
    } catch (err) {
      // Shared-device listing is best-effort; some accounts reject it.
      this.log(`Could not list shared devices: ${err.message}`);
    }

    const devices = [...(own || []), ...(shared || [])];

    // De-duplicate by device code
    const seen = new Set();
    return devices.filter(device => {
      const code = device.deviceCode;
      if (!code || seen.has(code)) return false;
      seen.add(code);
      return true;
    });
  }

  /**
   * Read protocol codes from a device.
   *
   * @param {string} deviceCode - 12-character device code
   * @param {Array<string>} protocolCodes - e.g. ['R01', 'Mode', 'T02']
   * @returns {Promise<{values: object, ranges: object}>} `values` maps each
   *   protocol code to its value; `ranges` maps writable codes to the
   *   `{min, max}` range the unit reports for them.
   */
  async getData(deviceCode, protocolCodes) {
    const result = await this._request(ENDPOINTS.DEVICE_DATA, {
      deviceCode,
      protocalCodes: protocolCodes, // (sic) — the API expects this typo
    });

    const values = {};
    const ranges = {};
    for (const item of result || []) {
      if (item.value !== '' && item.value !== undefined) {
        values[item.code] = item.value;
      }

      const min = parseFloat(item.rangeStart);
      const max = parseFloat(item.rangeEnd);
      if (!Number.isNaN(min) && !Number.isNaN(max) && max > min) {
        ranges[item.code] = { min, max };
      }
    }
    return { values, ranges };
  }

  /**
   * Write one or more protocol codes to a device.
   *
   * @param {string} deviceCode
   * @param {object} values - Map of protocol code to value, e.g. { R01: '55' }
   */
  async control(deviceCode, values) {
    const param = Object.entries(values).map(([protocolCode, value]) => ({
      deviceCode,
      protocolCode,
      value: String(value),
    }));

    await this._request(ENDPOINTS.DEVICE_CONTROL, { param });
  }

  /**
   * Get the online/fault status of a device.
   *
   * @param {string} deviceCode
   * @returns {Promise<{isFault: boolean, deviceStatus: string}>}
   */
  async getStatus(deviceCode) {
    const result = await this._request(ENDPOINTS.DEVICE_STATUS, { deviceCode });
    return {
      isFault: String(result.isFault) === 'true' || result.isFault === true,
      deviceStatus: result.deviceStatus,
    };
  }

  /**
   * Get the most recent fault description for a device, if any.
   *
   * @param {string} deviceCode
   * @returns {Promise<string|null>}
   */
  async getFaultDescription(deviceCode) {
    const result = await this._request(ENDPOINTS.DEVICE_FAULT, { deviceCode });
    if (Array.isArray(result) && result.length > 0) {
      return result[0].description || null;
    }
    return null;
  }

  async _getUserId() {
    if (this._userId) return this._userId;
    const result = await this._request(ENDPOINTS.USER_INFO, {});
    this._userId = result.userId;
    return this._userId;
  }

  /**
   * Perform an authenticated request, logging in (again) when needed.
   * Returns the `objectResult` payload.
   */
  async _request(endpoint, body, isRetry = false) {
    if (!this._token) await this.login();

    let result;
    try {
      result = await this._post(endpoint, body);
    } catch (err) {
      if (err instanceof InvalidTokenError && !isRetry) {
        this._token = null;
        return this._request(endpoint, body, true);
      }
      throw err;
    }

    return result.objectResult;
  }

  /**
   * Low-level POST. Resolves with the parsed JSON body, throws on transport
   * errors, API-level failures and invalid tokens.
   */
  _post(endpoint, body, { skipAuth = false } = {}) {
    const url = new URL(API_BASE_URL + endpoint);
    const payload = JSON.stringify(body);

    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(payload),
    };
    if (!skipAuth && this._token) headers['x-token'] = this._token;

    return new Promise((resolve, reject) => {
      const req = https.request({
        hostname: url.hostname,
        port: url.port || 443,
        path: url.pathname,
        method: 'POST',
        headers,
        timeout: 15000,
      }, res => {
        let raw = '';
        res.on('data', chunk => { raw += chunk; });
        res.on('end', () => {
          if (res.statusCode === 401) {
            return reject(new InvalidTokenError('Unauthorized (HTTP 401)'));
          }
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(`HTTP ${res.statusCode} from ${endpoint}`));
          }

          let result;
          try {
            result = JSON.parse(raw);
          } catch (err) {
            return reject(new Error(`Invalid JSON from ${endpoint}`));
          }

          if (String(result.error_code) === ERROR_CODE_INVALID_TOKEN) {
            return reject(new InvalidTokenError(result.error_msg || 'Session expired'));
          }

          // The API signals success via `isReusltSuc` (sic) and/or error_msg
          const success = result.isReusltSuc === true || result.error_msg === 'Success';
          if (!success) {
            return reject(new Error(result.error_msg || `Request to ${endpoint} failed`));
          }

          resolve(result);
        });
      });

      req.on('timeout', () => req.destroy(new Error(`Timeout calling ${endpoint}`)));
      req.on('error', reject);
      req.write(payload);
      req.end();
    });
  }

}

module.exports = { HiTempApi, LoginError, InvalidTokenError };
