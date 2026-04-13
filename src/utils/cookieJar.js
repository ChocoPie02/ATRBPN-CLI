export default class CookieJar {
  constructor(initialCookies = {}) {
    this.cookies = new Map();
    this.import(initialCookies);
  }

  import(cookieObj) {
    if (!cookieObj || typeof cookieObj !== "object") {
      return;
    }

    for (const [name, value] of Object.entries(cookieObj)) {
      if (name && value !== undefined && value !== null) {
        this.cookies.set(name, String(value));
      }
    }
  }

  mergeSetCookie(setCookieHeader) {
    if (!setCookieHeader) {
      return;
    }

    const entries = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];

    for (const entry of entries) {
      if (typeof entry !== "string") {
        continue;
      }

      const firstPart = entry.split(";")[0];
      const idx = firstPart.indexOf("=");
      if (idx === -1) {
        continue;
      }

      const name = firstPart.slice(0, idx).trim();
      const value = firstPart.slice(idx + 1).trim();

      if (name) {
        this.cookies.set(name, value);
      }
    }
  }

  get(name) {
    return this.cookies.get(name);
  }

  set(name, value) {
    if (name) {
      this.cookies.set(name, String(value));
    }
  }

  has(name) {
    return this.cookies.has(name);
  }

  keys() {
    return Array.from(this.cookies.keys());
  }

  hasPrefix(prefix) {
    return this.keys().some((key) => key.startsWith(prefix));
  }

  toHeader() {
    if (this.cookies.size === 0) {
      return "";
    }

    return Array.from(this.cookies.entries())
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
  }

  toJSON() {
    return Object.fromEntries(this.cookies.entries());
  }

  hasSkbSessionCookie() {
    return this.has("atrbpnkcmitra") || this.has("atrbpnkcmitraC1") || this.has("atrbpnkcmitraC2");
  }
}
