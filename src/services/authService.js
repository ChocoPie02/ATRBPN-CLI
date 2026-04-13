import axios from "axios";
import * as cheerio from "cheerio";
import CookieJar from "../utils/cookieJar.js";

const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

function isAbsoluteUrl(value) {
  return /^https?:\/\//i.test(String(value || ""));
}

function toAbsoluteUrl(base, value) {
  if (isAbsoluteUrl(value)) {
    return value;
  }
  return new URL(value, base).toString();
}

function toFormData(payload) {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(payload)) {
    body.set(key, value ?? "");
  }
  return body.toString();
}

export default class AuthService {
  constructor(config, log) {
    this.config = config;
    this.log = log;
    this.cookieJar = new CookieJar();
    this.kantorId = "";

    this.http = axios.create({
      timeout: Number(config.http?.timeoutMs || 30000),
      maxRedirects: Number(config.http?.maxRedirects || 0),
      validateStatus: () => true,
    });
  }

  getCookieJar() {
    return this.cookieJar;
  }

  loadCookies(cookieObj) {
    this.cookieJar = new CookieJar(cookieObj || {});
  }

  getCookieSnapshot() {
    return this.cookieJar.toJSON();
  }

  setKantorId(kantorId) {
    this.kantorId = kantorId || "";
  }

  getKantorId() {
    return this.kantorId;
  }

  async request(options) {
    const headers = { ...(options.headers || {}) };
    const cookieHeader = this.cookieJar.toHeader();
    if (cookieHeader) {
      headers.Cookie = cookieHeader;
    }

    const response = await this.http.request({
      ...options,
      headers,
      validateStatus: () => true,
    });

    this.cookieJar.mergeSetCookie(response.headers?.["set-cookie"]);
    return response;
  }

  extractFormAction(html, selector) {
    const $ = cheerio.load(html);
    const action = $(selector).attr("action") || "";
    return action.trim();
  }

  extractOidcFormPost(html, currentUrl) {
    const $ = cheerio.load(html || "");
    const form = $("form").first();
    if (!form.length) {
      return null;
    }

    const action = (form.attr("action") || "").trim();
    if (!action) {
      return null;
    }

    const payload = {};
    form.find("input").each((_, el) => {
      const name = ($(el).attr("name") || "").trim();
      if (!name) {
        return;
      }
      payload[name] = ($(el).attr("value") || "").trim();
    });

    if (!payload.code || !payload.state) {
      return null;
    }

    return {
      action: toAbsoluteUrl(currentUrl, action),
      payload,
    };
  }

  getCookieDiagnostics() {
    const keys = this.cookieJar.keys();
    const missing = [];

    if (!this.cookieJar.has("atrbpnkcmitra")) {
      missing.push("atrbpnkcmitra");
    }
    if (!this.cookieJar.has("atrbpnkcmitraC1")) {
      missing.push("atrbpnkcmitraC1");
    }
    if (!this.cookieJar.has("atrbpnkcmitraC2")) {
      missing.push("atrbpnkcmitraC2");
    }
    if (!this.cookieJar.hasPrefix("OpenIdConnect.")) {
      missing.push("OpenIdConnect.*");
    }

    const hasTsCookie = this.cookieJar.has("TS018935ac") || this.cookieJar.hasPrefix("TS");
    if (!hasTsCookie) {
      missing.push("TS018935ac/TS*");
    }

    const important = keys.filter(
      (key) =>
        key.startsWith("atrbpnkcmitra") ||
        key.startsWith("OpenIdConnect.") ||
        key.startsWith("TS")
    );

    return {
      hasRequired: missing.length === 0,
      missing,
      important,
    };
  }

  async followRedirects(initialResponse, initialUrl, maxStep = 8) {
    let response = initialResponse;
    let currentUrl = initialUrl;

    for (let step = 0; step < maxStep; step += 1) {
      if (!REDIRECT_STATUS.has(response.status)) {
        break;
      }

      const location = response.headers?.location;
      if (!location) {
        break;
      }

      currentUrl = toAbsoluteUrl(currentUrl, location);
      response = await this.request({
        method: "GET",
        url: currentUrl,
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });
    }

    return { response, url: currentUrl };
  }

  async getInitialLoginAction() {
    this.log.info("Mendapatkan login page...");

    let currentUrl = this.config.baseUrl;
    for (let step = 0; step < 10; step += 1) {
      const response = await this.request({
        method: "GET",
        url: currentUrl,
        headers: {
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        },
      });

      if (REDIRECT_STATUS.has(response.status) && response.headers?.location) {
        currentUrl = toAbsoluteUrl(currentUrl, response.headers.location);
        continue;
      }

      if (response.status === 200 && typeof response.data === "string") {
        const action = this.extractFormAction(response.data, "#kc-form-login");
        if (!action) {
          throw new Error("Form login tidak ditemukan di response halaman login");
        }
        return toAbsoluteUrl(currentUrl, action);
      }

      throw new Error(`Gagal membuka login page, status ${response.status}`);
    }

    throw new Error("Terlalu banyak redirect saat membuka login page");
  }

  async requestKantorOptions(username, password) {
    this.log.info("Request OTP token (daftar kantor)...");

    const tokenUrl = toAbsoluteUrl(this.config.loginUrl, this.config.paths.requestOtp);
    const response = await this.request({
      method: "POST",
      url: tokenUrl,
      headers: {
        Accept: "application/json, text/plain, */*",
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "X-Requested-With": "XMLHttpRequest",
      },
      data: toFormData({
        username,
        password,
        client_id: "public-client",
        scope: "openid",
        grant_type: "password",
      }),
    });

    if (response.status !== 200) {
      throw new Error(`Request OTP gagal dengan status ${response.status}`);
    }

    const payload = typeof response.data === "string" ? JSON.parse(response.data) : response.data;
    const kantor = Array.isArray(payload?.kantor) ? payload.kantor : [];
    if (kantor.length === 0) {
      throw new Error("Response request OTP tidak mengandung daftar kantor");
    }

    return kantor;
  }

  async requestOtpChallenge(loginActionUrl, username, password, kantorId) {
    this.log.info("Mengirim username/password + kantor untuk memicu OTP form...");

    const firstResponse = await this.request({
      method: "POST",
      url: loginActionUrl,
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      data: toFormData({
        username,
        password,
        kantor: kantorId,
        rememberMe: "on",
      }),
    });

    const { response, url } = await this.followRedirects(firstResponse, loginActionUrl);

    if (response.status !== 200 || typeof response.data !== "string") {
      throw new Error(`Gagal mendapatkan form OTP, status ${response.status}`);
    }

    const otpAction = this.extractFormAction(response.data, "#kc-otp-login-form");
    if (!otpAction) {
      throw new Error("Form OTP tidak ditemukan");
    }

    return toAbsoluteUrl(url, otpAction);
  }

  async submitOtp(otpActionUrl, otpCode) {
    this.log.info("Mengirim OTP...");

    const firstResponse = await this.request({
      method: "POST",
      url: otpActionUrl,
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      data: toFormData({
        otp: otpCode,
        login: "Sign In",
      }),
    });

    let lastResponse = firstResponse;
    let lastUrl = otpActionUrl;

    if (firstResponse.status === 200 && typeof firstResponse.data === "string") {
      const oidcFormPost = this.extractOidcFormPost(firstResponse.data, otpActionUrl);
      if (oidcFormPost) {
        this.log.info("Menjalankan OIDC form-post callback untuk mengambil cookie aplikasi SKB...");
        const formPostResponse = await this.request({
          method: "POST",
          url: oidcFormPost.action,
          headers: {
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Content-Type": "application/x-www-form-urlencoded",
          },
          data: toFormData(oidcFormPost.payload),
        });
        lastResponse = formPostResponse;
        lastUrl = oidcFormPost.action;
      }
    }

    await this.followRedirects(lastResponse, lastUrl);

    await this.request({
      method: "GET",
      url: this.config.baseUrl,
      headers: {
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      },
    });

    const cookieCheck = this.getCookieDiagnostics();
    this.log.info("Cookie pasca-login", cookieCheck.important);

    if (!cookieCheck.hasRequired) {
      throw new Error(`Cookie login belum lengkap: ${cookieCheck.missing.join(", ")}`);
    }

    const validSession = await this.validateAuthenticatedSession();
    if (!validSession) {
      throw new Error("OTP terkirim tetapi sesi login tidak valid");
    }

    return true;
  }

  async validateAuthenticatedSession() {
    try {
      const negotiateUrl = toAbsoluteUrl(this.config.baseUrl, this.config.paths.signalrNegotiate);
      const connectionData = JSON.stringify([{ name: this.config.signalR?.hubName || "myhub" }]);

      const response = await this.request({
        method: "GET",
        url: negotiateUrl,
        params: {
          clientProtocol: this.config.signalR?.clientProtocol || "1.5",
          connectionData,
          _: Date.now(),
        },
        headers: {
          Accept: "text/plain, */*; q=0.01",
          "X-Requested-With": "XMLHttpRequest",
        },
      });

      if (response.status !== 200) {
        return false;
      }

      const payload = typeof response.data === "string" ? JSON.parse(response.data) : response.data;
      return Boolean(payload?.ConnectionToken);
    } catch {
      return false;
    }
  }

  async fetchBerkasInfo(kantorDefault, nomorBerkas, tahunBerkas) {
    const cookieCheck = this.getCookieDiagnostics();
    if (!cookieCheck.hasRequired) {
      throw new Error(
        `Cookie untuk fetchBerkasInfo belum lengkap: ${cookieCheck.missing.join(", ")}`
      );
    }

    const endpoint = toAbsoluteUrl(this.config.baseUrl, this.config.paths.showInformasiBerkas);

    const response = await this.request({
      method: "POST",
      url: endpoint,
      headers: {
        Accept: "*/*",
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "X-Requested-With": "XMLHttpRequest",
      },
      data: toFormData({
        KantorDefault: kantorDefault,
        NomorBerkas: nomorBerkas,
        TahunBerkas: tahunBerkas,
      }),
    });

    if (response.status !== 200 || typeof response.data !== "string") {
      throw new Error(`Gagal request informasi berkas ${nomorBerkas}/${tahunBerkas}, status ${response.status}`);
    }

    return response.data;
  }
}
