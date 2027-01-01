/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

/**
 * From https://github.com/keyz/identity-obj-proxy/blob/master/src/index.js, changed to support the ES named exports of
 * styles.
 */
module.exports = new Proxy({}, {
  get: function getter(target, key) {
    if (key === '__esModule') {
      return true;
    }
    if (key === 'default') {
      return new Proxy({}, { get: (_, k) => k });
    }
    return typeof key === 'string' ? key : target[key];
  }
})
