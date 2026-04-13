# SKB Berkas Automation

CLI automation untuk:
- login ke SKB menggunakan username/password + OTP,
- menjaga sesi tetap aktif dengan SignalR ping,
- mengambil informasi berkas dari `data.csv`,
- menulis hasil response kembali ke `data.csv`.

## Requirements

- Node.js 18+ (disarankan Node.js 20/22)
- npm 9+
- Akun SKB aktif (username/password + OTP)
- Koneksi internet stabil

Dependency utama (otomatis dari `package.json`):
- axios
- cheerio
- csv-parser
- csv-stringify
- dotenv
- readline-sync
- chalk

## Struktur File Penting

- `main.js` -> entry point aplikasi
- `config.json` -> endpoint API dan pengaturan timeout/signalr
- `.env` -> kredensial login
- `.session.json` -> session cookie login (dibuat otomatis)
- `data.csv` -> input NomorBerkas/TahunBerkas + output hasil parsing
- `src/menu.js` -> menu aplikasi
- `src/services/authService.js` -> flow login + OTP + validasi cookie
- `src/services/signalRService.js` -> negotiate/start/ping SignalR
- `src/services/dataService.js` -> baca/tulis CSV dan parsing HTML response

## Setup

1. Install dependency

```bash
npm install
```

2. Siapkan file `.env`

Jika belum ada, copy dari `.env.example`:

```bash
copy .env.example .env
```

Isi minimal:

```env
USERNAME=isi_username
PASSWORD=isi_password
BASE_URL=https://skb.atrbpn.go.id
LOGIN_URL=https://login.atrbpn.go.id
KANTOR_ID=
LOG_LEVEL=info
```

Catatan:
- Jika `KANTOR_ID` kosong dan akun memiliki lebih dari satu kantor, aplikasi akan meminta pilihan kantor saat runtime.

3. Siapkan `data.csv`

Minimal isi kolom berikut:
- `NomorBerkas`
- `TahunBerkas`

Contoh:

```csv
NomorBerkas,TahunBerkas,KantorId,KantorName,Tanggal,Kegiatan,PemberiKuasa,NIK,Pemohon,DaftarIsian302,DaftarIsian305,GambarUkurNomor,GambarUkurTanggal,NomorIdentifikasiBidang,PetaBidangTanah,Kecamatan,DesaKelurahan
38543,2026,,,,,,,,,,,,,,,
```

## Cara Menjalankan

```bash
npm start
```

Lalu pilih menu:
- `Ambil Informasi Berkas`

Flow runtime:
1. Coba reuse cookie dari `.session.json`
2. Jika tidak valid -> login ulang (username/password)
3. Request OTP + pilih kantor (jika multi kantor)
4. Input OTP
5. OIDC form-post callback untuk dapat cookie aplikasi SKB
6. Start SignalR keepalive
7. Ambil data per baris `data.csv`
8. Simpan hasil kembali ke `data.csv`

## Cookie yang Diverifikasi Setelah Login

Sebelum fetch berkas, aplikasi memverifikasi cookie penting tersedia:
- `atrbpnkcmitra`
- `atrbpnkcmitraC1`
- `atrbpnkcmitraC2`
- `OpenIdConnect.*`
- `TS*` (contoh `TS018935ac`)

Jika belum lengkap, proses fetch akan dihentikan dengan error yang jelas.

## Upload ke GitHub

`.gitignore` root sudah disiapkan untuk mengabaikan:
- `Api/`
- `Reference/`
- `.env`
- `.session.json`
- `node_modules/`

### Langkah push pertama kali

1. Pastikan status file:

```bash
git status --short
```

2. Add dan commit:

```bash
git add .
git commit -m "Initial SKB automation commit"
```

3. Ubah branch ke `main` (opsional tapi disarankan):

```bash
git branch -M main
```

4. Buat repository baru di GitHub, lalu jalankan:

```bash
git remote add origin https://github.com/<username>/<repo>.git
git push -u origin main
```

Jika remote sudah pernah ada:

```bash
git remote set-url origin https://github.com/<username>/<repo>.git
git push -u origin main
```

## Troubleshooting

- OTP kosong / salah:
  - ulangi proses dan masukkan OTP valid.
- Session expired:
  - hapus `.session.json`, lalu login ulang.
- Data tidak terisi di CSV:
  - cek `NomorBerkas`, `TahunBerkas`, dan `KantorId`.
- Gagal ping SignalR:
  - proses fetch tetap bisa lanjut, tapi stabilitas sesi bisa menurun.

## Catatan Keamanan

- Jangan commit `.env` dan `.session.json`.
- Jangan share cookie/session ke pihak lain.
- Ganti password jika pernah terpapar.
