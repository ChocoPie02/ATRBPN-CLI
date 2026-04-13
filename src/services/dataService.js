import fs from "fs/promises";
import { createReadStream } from "fs";
import path from "path";
import csv from "csv-parser";
import { stringify } from "csv-stringify/sync";
import * as cheerio from "cheerio";

const CSV_COLUMNS = [
  "NomorBerkas",
  "TahunBerkas",
  "KantorId",
  "KantorName",
  "Tanggal",
  "Kegiatan",
  "PemberiKuasa",
  "NIK",
  "Pemohon",
  "DaftarIsian302",
  "DaftarIsian305",
  "GambarUkurNomor",
  "GambarUkurTanggal",
  "NomorIdentifikasiBidang",
  "PetaBidangTanah",
  "Kecamatan",
  "DesaKelurahan",
];

function normalizeText(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function removePrefix(value, prefix) {
  const text = normalizeText(value);
  if (text.toLowerCase().startsWith(prefix.toLowerCase())) {
    return normalizeText(text.slice(prefix.length));
  }
  return text;
}

function getBlockByTitle($, title) {
  const target = title.toLowerCase();
  const node = $("h2.title")
    .filter((_, el) => normalizeText($(el).text()).toLowerCase() === target)
    .first();

  if (!node.length) {
    return null;
  }

  return node.closest(".block_content");
}

function findLineByPrefix(lines, prefix) {
  const found = lines.find((line) => normalizeText(line).toLowerCase().startsWith(prefix.toLowerCase()));
  return found ? removePrefix(found, prefix) : "";
}

export default class DataService {
  constructor(config, log) {
    this.config = config;
    this.log = log;
    this.filePath = path.join(process.cwd(), config.files?.dataCsv || "data.csv");
  }

  async ensureDataFile() {
    try {
      await fs.access(this.filePath);
    } catch {
      const headerOnly = stringify([], { header: true, columns: CSV_COLUMNS });
      await fs.writeFile(this.filePath, headerOnly, "utf8");
    }
  }

  async loadRows() {
    await this.ensureDataFile();

    return new Promise((resolve, reject) => {
      const rows = [];
      createReadStream(this.filePath)
        .pipe(csv())
        .on("data", (row) => rows.push(row))
        .on("end", () => resolve(rows))
        .on("error", (error) => reject(error));
    });
  }

  async saveRows(rows) {
    const normalized = rows.map((row) => {
      const next = {};
      for (const column of CSV_COLUMNS) {
        next[column] = row[column] ?? "";
      }
      return next;
    });

    const csvText = stringify(normalized, {
      header: true,
      columns: CSV_COLUMNS,
    });

    await fs.writeFile(this.filePath, csvText, "utf8");
  }

  parseBerkasHtml(html) {
    const $ = cheerio.load(html || "");

    const kantorBlock = getBlockByTitle($, "Kantor");
    const berkasBlock = getBlockByTitle($, "Berkas");
    const pemberiBlock = getBlockByTitle($, "Pemberi Kuasa");
    const pemohonBlock = getBlockByTitle($, "Pemohon");
    const daftarBlock = getBlockByTitle($, "Daftar Isian");
    const dokumenBlock = getBlockByTitle($, "Dokumen");

    const kantorName = kantorBlock ? normalizeText(kantorBlock.find("p").first().text()) : "";

    const berkasLines = berkasBlock
      ? berkasBlock
          .find("p")
          .map((_, el) => normalizeText($(el).text()))
          .get()
      : [];

    const tanggal = findLineByPrefix(berkasLines, "Tanggal:");
    const kegiatan = findLineByPrefix(berkasLines, "Kegiatan:");

    const pemberiText = pemberiBlock
      ? normalizeText(pemberiBlock.find("li").first().text())
      : "";

    let pemberiKuasa = "";
    let nik = "";
    if (pemberiText) {
      const match = pemberiText.match(/Nama:\s*(.*?)(?:,\s*NIK\s*:\s*(.*))?$/i);
      if (match) {
        pemberiKuasa = normalizeText(match[1]);
        nik = normalizeText(match[2]);
      } else {
        pemberiKuasa = pemberiText;
      }
    }

    const pemohon = pemohonBlock
      ? pemohonBlock
          .find("li")
          .map((_, el) => normalizeText($(el).text()))
          .get()
          .filter(Boolean)
          .join(" | ")
      : "";

    const daftarLines = daftarBlock
      ? daftarBlock
          .find("p")
          .map((_, el) => normalizeText($(el).text()))
          .get()
      : [];

    const daftarIsian302 = findLineByPrefix(daftarLines, "Daftar Isian 302:");
    const daftarIsian305 = findLineByPrefix(daftarLines, "Daftar Isian 305:");

    const dokumenLines = dokumenBlock
      ? dokumenBlock
          .find("p")
          .map((_, el) => normalizeText($(el).text()))
          .get()
      : [];

    let gambarUkurNomor = "";
    let gambarUkurTanggal = "";
    const gambarLine = dokumenLines.find((line) => line.toLowerCase().startsWith("gambar ukur:"));
    if (gambarLine) {
      const match = gambarLine.match(/Gambar Ukur:\s*Nomor\s*(.*?),\s*Tanggal\s*(.*)$/i);
      if (match) {
        gambarUkurNomor = normalizeText(match[1]);
        gambarUkurTanggal = normalizeText(match[2]);
      }
    }

    const nomorIdentifikasiBidang = findLineByPrefix(dokumenLines, "Nomor Identifikasi Bidang:");
    const petaBidangTanah = findLineByPrefix(dokumenLines, "Peta Bidang Tanah:");
    const kecamatan = findLineByPrefix(dokumenLines, "Kecamatan:");
    const desaKelurahan = findLineByPrefix(dokumenLines, "Desa/Kelurahan:");

    return {
      KantorName: kantorName,
      Tanggal: tanggal,
      Kegiatan: kegiatan,
      PemberiKuasa: pemberiKuasa,
      NIK: nik,
      Pemohon: pemohon,
      DaftarIsian302: daftarIsian302,
      DaftarIsian305: daftarIsian305,
      GambarUkurNomor: gambarUkurNomor,
      GambarUkurTanggal: gambarUkurTanggal,
      NomorIdentifikasiBidang: nomorIdentifikasiBidang,
      PetaBidangTanah: petaBidangTanah,
      Kecamatan: kecamatan,
      DesaKelurahan: desaKelurahan,
    };
  }

  mergeRowWithResult(row, parsed, kantorId) {
    return {
      ...row,
      KantorId: kantorId || row.KantorId || "",
      KantorName: parsed.KantorName || row.KantorName || "",
      Tanggal: parsed.Tanggal || row.Tanggal || "",
      Kegiatan: parsed.Kegiatan || row.Kegiatan || "",
      PemberiKuasa: parsed.PemberiKuasa || row.PemberiKuasa || "",
      NIK: parsed.NIK || row.NIK || "",
      Pemohon: parsed.Pemohon || row.Pemohon || "",
      DaftarIsian302: parsed.DaftarIsian302 || row.DaftarIsian302 || "",
      DaftarIsian305: parsed.DaftarIsian305 || row.DaftarIsian305 || "",
      GambarUkurNomor: parsed.GambarUkurNomor || row.GambarUkurNomor || "",
      GambarUkurTanggal: parsed.GambarUkurTanggal || row.GambarUkurTanggal || "",
      NomorIdentifikasiBidang: parsed.NomorIdentifikasiBidang || row.NomorIdentifikasiBidang || "",
      PetaBidangTanah: parsed.PetaBidangTanah || row.PetaBidangTanah || "",
      Kecamatan: parsed.Kecamatan || row.Kecamatan || "",
      DesaKelurahan: parsed.DesaKelurahan || row.DesaKelurahan || "",
    };
  }
}
