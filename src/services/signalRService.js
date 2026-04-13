import axios from "axios";

function isAbsoluteUrl(value) {
  return /^https?:\/\//i.test(String(value || ""));
}

function toAbsoluteUrl(base, value) {
  if (isAbsoluteUrl(value)) {
    return value;
  }
  return new URL(value, base).toString();
}

export default class SignalRService {
  constructor(config, cookieJar, log) {
    this.config = config;
    this.cookieJar = cookieJar;
    this.log = log;

    this.connectionToken = "";
    this.connectionId = "";
    this.keepAliveMs = Number(config.signalR?.pingFallbackMs || 20000);

    this.interval = null;
    this.failCount = 0;

    this.http = axios.create({
      timeout: Number(config.http?.timeoutMs || 30000),
      maxRedirects: 0,
      validateStatus: () => true,
    });
  }

  buildCookieHeader() {
    return this.cookieJar?.toHeader?.() || "";
  }

  async request(options) {
    const headers = { ...(options.headers || {}) };
    const cookie = this.buildCookieHeader();
    if (cookie) {
      headers.Cookie = cookie;
    }

    const response = await this.http.request({
      ...options,
      headers,
      validateStatus: () => true,
    });

    this.cookieJar?.mergeSetCookie?.(response.headers?.["set-cookie"]);
    return response;
  }

  connectionData() {
    return JSON.stringify([{ name: this.config.signalR?.hubName || "myhub" }]);
  }

  async negotiate() {
    const url = toAbsoluteUrl(this.config.baseUrl, this.config.paths.signalrNegotiate);

    const response = await this.request({
      method: "GET",
      url,
      params: {
        clientProtocol: this.config.signalR?.clientProtocol || "1.5",
        connectionData: this.connectionData(),
        _: Date.now(),
      },
      headers: {
        Accept: "text/plain, */*; q=0.01",
        "X-Requested-With": "XMLHttpRequest",
      },
    });

    if (response.status !== 200) {
      throw new Error(`SignalR negotiate gagal, status ${response.status}`);
    }

    const payload = typeof response.data === "string" ? JSON.parse(response.data) : response.data;
    if (!payload?.ConnectionToken) {
      throw new Error("SignalR negotiate response tidak valid");
    }

    this.connectionToken = payload.ConnectionToken;
    this.connectionId = payload.ConnectionId || "";

    if (payload.KeepAliveTimeout) {
      this.keepAliveMs = Math.max(5000, Math.floor(Number(payload.KeepAliveTimeout) * 1000));
    }

    this.log.info("SignalR negotiate sukses", {
      connectionId: this.connectionId,
      keepAliveMs: this.keepAliveMs,
    });
  }

  async startTransport() {
    const url = toAbsoluteUrl(this.config.baseUrl, this.config.paths.signalrStart);

    const response = await this.request({
      method: "GET",
      url,
      params: {
        transport: this.config.signalR?.transport || "webSockets",
        clientProtocol: this.config.signalR?.clientProtocol || "1.5",
        connectionToken: this.connectionToken,
        connectionData: this.connectionData(),
        _: Date.now(),
      },
      headers: {
        Accept: "text/plain, */*; q=0.01",
        "X-Requested-With": "XMLHttpRequest",
      },
    });

    if (response.status !== 200) {
      throw new Error(`SignalR start gagal, status ${response.status}`);
    }

    this.log.info("SignalR start sukses");
  }

  async ping() {
    const url = toAbsoluteUrl(this.config.baseUrl, this.config.paths.signalrPing);

    const response = await this.request({
      method: "GET",
      url,
      params: { _: Date.now() },
      headers: {
        Accept: "text/plain, */*; q=0.01",
        "X-Requested-With": "XMLHttpRequest",
      },
    });

    if (response.status !== 200) {
      throw new Error(`SignalR ping status ${response.status}`);
    }

    return true;
  }

  async reconnect() {
    const maxRetry = Number(this.config.signalR?.reconnectMaxRetry || 1);
    for (let attempt = 1; attempt <= maxRetry; attempt += 1) {
      try {
        this.log.warn(`SignalR reconnect attempt ${attempt}/${maxRetry}`);
        await this.negotiate();
        await this.startTransport();
        this.failCount = 0;
        this.log.success("SignalR reconnect sukses");
        return true;
      } catch (error) {
        this.log.warn("SignalR reconnect gagal", error.message || String(error));
      }
    }

    return false;
  }

  async startKeepAlive() {
    await this.negotiate();
    await this.startTransport();

    if (this.interval) {
      clearInterval(this.interval);
    }

    this.interval = setInterval(async () => {
      try {
        await this.ping();
        this.failCount = 0;
      } catch (error) {
        this.failCount += 1;
        this.log.warn("SignalR ping gagal", error.message || String(error));

        const threshold = Number(this.config.signalR?.pingFailThreshold || 3);
        if (this.failCount >= threshold) {
          const recovered = await this.reconnect();
          if (!recovered) {
            this.log.warn("SignalR tetap gagal setelah reconnect, lanjut tanpa keepalive");
            this.stopKeepAlive();
          }
        }
      }
    }, this.keepAliveMs);

    this.log.info(`SignalR keepalive aktif setiap ${this.keepAliveMs} ms`);
  }

  stopKeepAlive() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = null;
      this.log.info("SignalR keepalive dihentikan");
    }
  }
}
