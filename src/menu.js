import readlineSync from "readline-sync";
import AuthService from "./services/authService.js";
import credentialManager from "./services/credentialManager.js";
import DataService from "./services/dataService.js";
import SignalRService from "./services/signalRService.js";
import log from "./utils/logger.js";
import { loadSession, saveSession, clearSession } from "./utils/sessionStore.js";

class Menu {
	constructor(config) {
		this.config = config;
		this.dataService = new DataService(config, log);
	}

	showMenu() {
		console.log("\n=== MENU ===");
		const selected = readlineSync.keyInSelect(
			["Ambil Informasi Berkas", "Keluar"],
			"Pilih mode:"
		);

		if (selected === 0) {
			return "AMBIL_INFO_BERKAS";
		}

		return "EXIT";
	}

	chooseKantor(kantorOptions, suggestedKantorId = "") {
		if (!Array.isArray(kantorOptions) || kantorOptions.length === 0) {
			throw new Error("Daftar kantor kosong");
		}

		if (suggestedKantorId) {
			const found = kantorOptions.find((item) => String(item.kantorid) === String(suggestedKantorId));
			if (found) {
				log.info("Menggunakan KANTOR_ID dari .env", found.kantorname);
				return found;
			}
		}

		if (kantorOptions.length === 1) {
			return kantorOptions[0];
		}

		const labels = kantorOptions.map((item) => `${item.kantorname} (${item.kantorid})`);
		const selected = readlineSync.keyInSelect(labels, "Pilih kantor:");
		if (selected < 0) {
			throw new Error("Pemilihan kantor dibatalkan");
		}

		return kantorOptions[selected];
	}

	async authenticate() {
		const credentials = await credentialManager.getCredentials(log);
		const authService = new AuthService(this.config, log);
		const sessionFile = this.config.files?.sessionFile || ".session.json";

		let kantorId = credentials.kantorId || "";
		let reusedSession = false;

		const savedSession = await loadSession(sessionFile);
		if (
			savedSession &&
			savedSession.username === credentials.username &&
			savedSession.cookies &&
			typeof savedSession.cookies === "object"
		) {
			authService.loadCookies(savedSession.cookies);
			if (!kantorId && savedSession.kantorId) {
				kantorId = String(savedSession.kantorId);
			}

			log.info("Mencoba reuse cookie session dari .session.json...");
			const valid = await authService.validateAuthenticatedSession();
			if (valid) {
				reusedSession = true;
				log.success("Session cookie masih valid, login ulang dilewati");
			} else {
				log.warn("Session cookie kadaluwarsa, login ulang dibutuhkan");
				await clearSession(sessionFile);
			}
		}

		if (!reusedSession) {
			const loginAction = await authService.getInitialLoginAction();
			const kantorOptions = await authService.requestKantorOptions(
				credentials.username,
				credentials.password
			);

			const selectedKantor = this.chooseKantor(kantorOptions, kantorId);
			kantorId = String(selectedKantor.kantorid || "");
			authService.setKantorId(kantorId);

			const otpAction = await authService.requestOtpChallenge(
				loginAction,
				credentials.username,
				credentials.password,
				kantorId
			);

			log.info("OTP diminta. Silakan cek OTP dari sistem.");
			const otpCode = readlineSync.question("Masukkan OTP: ").trim();
			if (!otpCode) {
				throw new Error("OTP tidak boleh kosong");
			}

			await authService.submitOtp(otpAction, otpCode);
			await saveSession(
				{
					username: credentials.username,
					kantorId,
					cookies: authService.getCookieSnapshot(),
				},
				sessionFile
			);
			await credentialManager.saveKantorId(kantorId, log);
			log.success("Login sukses, credentials dan cookie session tersimpan");
		}

		return {
			authService,
			kantorId,
		};
	}

	async runAmbilInformasiBerkas() {
		const authResult = await this.authenticate();
		const signalR = new SignalRService(this.config, authResult.authService.getCookieJar(), log);

		try {
			try {
				await signalR.startKeepAlive();
			} catch (error) {
				log.warn("SignalR keepalive tidak aktif, lanjut proses data", error.message || String(error));
			}

			const rows = await this.dataService.loadRows();
			if (rows.length === 0) {
				log.warn("data.csv kosong. Tambahkan NomorBerkas/TahunBerkas terlebih dahulu.");
				return;
			}

			let successCount = 0;
			const updatedRows = [];

			for (const row of rows) {
				const nomorBerkas = String(row.NomorBerkas || "").trim();
				const tahunBerkas = String(row.TahunBerkas || "").trim();

				if (!nomorBerkas || !tahunBerkas) {
					updatedRows.push(row);
					continue;
				}

				const kantorId = String(row.KantorId || "").trim() || authResult.kantorId;
				if (!kantorId) {
					log.warn(`[${nomorBerkas}/${tahunBerkas}] KantorId tidak tersedia, skip`);
					updatedRows.push(row);
					continue;
				}

				try {
					const html = await authResult.authService.fetchBerkasInfo(kantorId, nomorBerkas, tahunBerkas);
					const parsed = this.dataService.parseBerkasHtml(html);
					const merged = this.dataService.mergeRowWithResult(row, parsed, kantorId);
					updatedRows.push(merged);
					successCount += 1;
					log.success(`[${nomorBerkas}/${tahunBerkas}] data berkas berhasil diambil`);
				} catch (error) {
					log.warn(
						`[${nomorBerkas}/${tahunBerkas}] gagal mengambil data`,
						error.message || String(error)
					);
					updatedRows.push(row);
				}
			}

			await this.dataService.saveRows(updatedRows);
			log.success(`Selesai. ${successCount} berkas berhasil diproses.`);
		} finally {
			signalR.stopKeepAlive();
		}
	}

	async start() {
		while (true) {
			const mode = this.showMenu();
			if (mode === "EXIT") {
				log.info("Program selesai.");
				return;
			}

			if (mode === "AMBIL_INFO_BERKAS") {
				await this.runAmbilInformasiBerkas();
			}
		}
	}
}

export default Menu;
