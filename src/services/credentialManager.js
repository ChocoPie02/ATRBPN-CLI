import readlineSync from "readline-sync";
import { readEnvConfig, upsertEnvValues } from "../utils/envLoader.js";

class CredentialManager {
  async getCredentials(log) {
    const env = await readEnvConfig();
    let username = String(env.USERNAME || "").trim();
    let password = String(env.PASSWORD || "").trim();
    let kantorId = String(env.KANTOR_ID || "").trim();

    const missingCredential = !username || !password;

    if (missingCredential) {
      log.info("Username/password belum ada di .env, minta input user...");

      username = readlineSync.question("Masukkan username: ").trim();
      password = readlineSync.question("Masukkan password: ", { hideEchoBack: true }).trim();

      if (!username || !password) {
        throw new Error("Username dan password wajib diisi");
      }

      const saveChoice = readlineSync.keyInYN("Simpan username/password ke .env untuk run berikutnya? ");
      if (saveChoice) {
        await upsertEnvValues({ USERNAME: username, PASSWORD: password });
        log.success("Username/password disimpan ke .env");
      }
    }

    return {
      username,
      password,
      kantorId,
      baseUrl: env.BASE_URL,
      loginUrl: env.LOGIN_URL,
    };
  }

  async saveKantorId(kantorId, log) {
    if (!kantorId) {
      return;
    }

    await upsertEnvValues({ KANTOR_ID: kantorId });
    log.info("KANTOR_ID disimpan ke .env");
  }
}

export default new CredentialManager();
