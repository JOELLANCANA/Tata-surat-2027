# TataSurat — Manajemen Tata Persuratan UIN Ar-Raniry Banda Aceh

TataSurat adalah aplikasi web tata persuratan untuk UIN Ar-Raniry Banda Aceh:
riwayat surat masuk & keluar, distribusi surat ke penerima, arsip SK (PDF),
pengumuman, dan agenda. Versi ini adalah versi **mandiri** yang bisa
di-deploy dan dirawat sendiri di luar Muse:

- **Frontend** statis (HTML/CSS/JS) di-hosting di **Vercel**.
- **Backend** berupa **Google Apps Script Web App** (`apps-script/Code.gs`).
- **Database** berupa **Google Spreadsheet** (satu sheet per jenis data).
- **File** (PDF SK, foto distribusi) disimpan di **Google Drive**.

Tidak ada server yang perlu dirawat dan tidak ada biaya hosting selain akun
Google dan Vercel (paket gratis cukup untuk skala tata usaha).

---

## Arsitektur

```
 Pengunjung / Admin (browser, Android)
            |
            v
 Frontend statis di Vercel  (index.html, assets/, config.js)
            |
            |  POST JSON {action, token, payload}
            |  Content-Type: text/plain  (menghindari preflight CORS)
            v
 Google Apps Script Web App  (apps-script/Code.gs)
     |                |                    |
     v                v                    v
 Spreadsheet      Google Drive     Sumber sinkronisasi
 (database)       (file SK/foto)   - Base44 agendasurat2026 (surat)
                                   - Base44 arsipsk2026 (SK_Archive)
                                   - Spreadsheet distribusi
```

Alur data:

- Halaman publik memanggil action `publicData` (tanpa login) untuk statistik,
  riwayat bulan berjalan/terpilih, arsip SK, dan pengumuman aktif.
  Surat bersifat **Rahasia** dimasking di server sebelum dikirim.
- Admin login per peran, menerima token bertanda tangan HMAC-SHA256
  (berlaku 12 jam), lalu membaca/menulis data lewat action
  `list` / `save` / `delete` / `uploadFile`. Hak tulis ditegakkan di server,
  bukan hanya disembunyikan di tampilan.
- Sinkronisasi harian (trigger Apps Script sekitar jam 06.00 WIB) menarik
  data surat, distribusi, dan SK dari sumber-sumber di atas ke Spreadsheet
  database, dengan dedupe agar tidak dobel.

Arsip distribusi di dashboard admin berkelompok per surat: tombol
**Cetak per Surat** mencetak satu surat lengkap dengan seluruh penerimanya
(nama, jabatan, instansi/fakultas/unit, tanggal, status, petugas, foto surat
bila ada), dan tombol **Cetak per Bulan** mencetak semua surat yang
didistribusikan pada bulan terpilih (termasuk bulan arsip tahun lalu),
berkelompok per surat beserta ringkasan jumlah surat/penerima. Keduanya
berkop logo UIN Ar-Raniry dan siap cetak/unduh PDF A4.

Agenda kegiatan ditampilkan dari aplikasi agenda eksternal
(https://agendaumum07.vercel.app/) sebagai tautan/iframe dari frontend;
backend ini tidak menyimpan data agenda.

## Struktur repo

```
tatasurat-deploy/
├── index.html                  # frontend (halaman publik + dashboard admin)
├── config.js                   # API_URL backend Apps Script (diisi manual)
├── vercel.json                 # konfigurasi hosting Vercel
├── assets/                     # CSS/JS/gambar frontend
├── apps-script/
│   ├── Code.gs                 # backend lengkap, siap tempel/deploy
│   ├── appsscript.json         # manifest Apps Script (zona waktu, scope, webapp)
│   └── .clasp.json.example     # contoh konfigurasi clasp (opsional)
└── README.md                   # dokumen ini
```

## Peran & hak akses

Login memakai **satu kata sandi bersama per peran** (bukan akun per orang).
Kata sandi diatur di Script Properties — lihat langkah deployment.
Semua peran yang login boleh **membaca** (`list`) semua data; hak **menulis**
(`save`/`delete`/`uploadFile`) dibatasi sebagai berikut:

| Peran (role)         | Nama tampil          | Boleh menulis |
|----------------------|----------------------|---------------|
| `super_admin`        | Super Admin          | Semua collection |
| `admin_masuk`        | Admin Surat Masuk    | `surat_masuk` |
| `admin_keluar`       | Admin Surat Keluar   | `surat_keluar` |
| `admin_distribusi`   | Admin Distribusi Surat | `distribusi`, `surat_distribusi`, `penerima` |
| `admin_sk`           | Admin SK       | `arsip_sk` |
| *(semua peran)*      | —                    | `pengumuman`, `pengaturan` |

Upload file mengikuti peran yang sama: kategori `sk` hanya
`super_admin`/`admin_sk`, kategori `foto_distribusi` hanya
`super_admin`/`admin_distribusi`, kategori lain boleh peran login mana pun.

## Kontrak API

Endpoint adalah URL Web App Apps Script hasil deployment
(`https://script.google.com/macros/s/.../exec`).

- **POST** menerima JSON `{action, token, payload}`. Frontend mengirimnya
  dengan `Content-Type: text/plain` agar browser tidak melakukan preflight
  CORS — Apps Script Web App **tidak bisa memasang header CORS kustom**,
  dan pola `text/plain` + mengikuti redirect Google adalah cara standar
  yang didukung. Isi body tetap JSON.
- **GET** mendukung `?action=ping` (cek hidup),
  `?action=publicData&bulan=YYYY-MM&tahun=YYYY`, dan
  `?action=rekapTahun&tahun=YYYY` (kemudahan debug; frontend resmi memakai POST).
- Respons selalu JSON: `{ok: true, data: ...}` atau `{ok: false, error: "..."}`.

| Action       | Token | Payload | Data balasan |
|--------------|-------|---------|--------------|
| `ping`       | tidak | — | `{nama: "TataSurat API", waktu}` |
| `publicData` | tidak | `{tahun?, bulan?}` | lihat di bawah |
| `rekapTahun` | tidak | `{tahun?}` | rekap tahunan ringan (tanpa riwayat) |
| `login`      | tidak | `{role, password}` | `{token, role, namaRole}` |
| `list`       | ya    | `{collection, tahun?, bulan?}` | array record collection itu (tersaring tahun/bulan bila diminta) |
| `save`       | ya    | `{collection, record}` | record tersimpan (upsert per `id`; `id` kosong dibuatkan UUID) |
| `delete`     | ya    | `{collection, id}` | `{deleted: true, id, collection}` |
| `uploadFile` | ya    | `{nama, mime, base64, kategori}` | `{fileId, url, kategori, ukuranBerkas}` |

`publicData` mengembalikan:

```json
{
  "bulan": "2026-12",
  "tahun": 2026,
  "tahunBerjalan": 2026,
  "daftarTahun": [2026],
  "ringkasanBulan": {"2026-12": {"masuk": 484, "keluar": 1, "distribusi": 114, "sk": 0}},
  "galeriBulan": [
    {"bulan": "2026-01", "nomorBulan": 1, "namaBulan": "Januari",
     "masuk": 0, "keluar": 0, "distribusi": 0, "sk": 0}
    // ... selalu 12 entri, Januari-Desember tahun terpilih
  ],
  "rekapTahun": {
    "tahun": 2026, "suratMasuk": 3070, "suratKeluar": 606,
    "distribusi": 2475, "sk": 57,
    "total": {"suratMasuk": 3070, "suratKeluar": 606, "distribusi": 2475, "sk": 57},
    "perBulan": [ /* sama dengan galeriBulan */ ]
  },
  "rekapSemuaTahun": [
    {"tahun": 2026, "suratMasuk": 3070, "suratKeluar": 606, "distribusi": 2475, "sk": 57}
  ],
  "pengaturan": {"judul": "...", "subjudul": "..."},
  "statistik": {"suratMasuk": 3070, "suratKeluar": 606, "distribusi": 2475, "sk": 57},
  "statistikTahun": {"tahun": 2026, "suratMasuk": 3070, "suratKeluar": 606, "distribusi": 2475, "sk": 57},
  "statistikSemua": {"suratMasuk": 3070, "suratKeluar": 606, "distribusi": 2475, "sk": 57},
  "suratMasuk": [ ... ],
  "suratKeluar": [ ... ],
  "distribusi": [ ... ],
  "arsipSk": [ ... ],
  "pengumuman": [ ... ],
  "sinkronisasi": {
    "surat":      {"waktu": "...", "keterangan": "..."},
    "distribusi": {"waktu": "...", "keterangan": "..."},
    "sk":         {"waktu": "...", "keterangan": "..."}
  }
}
```

Catatan perilaku `publicData` dan pengarsipan per tahun:

- **Tanpa parameter** (frontend lama): perilaku persis seperti sebelumnya —
  riwayat/distribusi bulan berjalan, `arsipSk` semua tahun, `statistik`
  total semua tahun. Tahun berjalan tampil bawaan.
- **Dengan `bulan` saja** (`"YYYY-MM"`, frontend lama): riwayat bulan itu;
  `statistik` dan `arsipSk` tetap total/semua tahun seperti sebelumnya.
- **Dengan `tahun`** (mis. `{tahun: 2026}`, `{tahun: "2026", bulan: 12}`,
  atau `{tahun: 2026, bulan: "2026-12"}`): mode arsip per tahun.
  `statistik` = total tahun terpilih, `arsipSk` hanya tahun terpilih,
  riwayat/distribusi bulan terpilih di tahun itu. Bulan yang tahunnya
  tidak cocok diselaraskan ke tahun terpilih. Tahun tanpa bulan: bulan
  berjalan bila tahun berjalan, selain itu bulan terakhir yang ada
  datanya di tahun itu (Desember bila kosong). Jadi rekap 2026 tetap
  bisa dibuka setelah masuk 2027, tanpa data 2026 dihapus/dipindah —
  tahun hanya penyaring bacaan, bukan pemindahan sheet.
- `daftarTahun` (terbaru dulu, selalu memuat tahun berjalan) dan
  `rekapSemuaTahun` memberi tahu tahun apa saja yang tersedia beserta
  totalnya; `rekapTahun`/`galeriBulan` memberi total + rincian 12 bulan
  tahun terpilih untuk Galeri Surat per tahun. Action `rekapTahun`
  mengembalikan bagian rekap itu saja (tanpa riwayat).
- Tanggal acuan pengelompokan: surat masuk `tanggalTerima` (cadangan
  `tanggalSurat`), surat keluar `tanggalSurat` (cadangan `tanggalKirim`),
  distribusi `tanggal`, SK `tanggalSk`. Record tanpa tanggal valid tidak
  masuk rekap tahun mana pun, tetapi tetap terhitung di `statistikSemua`.
- `ringkasanBulan` berisi jumlah masuk/keluar/distribusi/sk **semua bulan
  berdata** untuk dropdown bulan dan Galeri Surat.
- `arsipSk` didedupe saat dibaca (satu baris per SK unik, tautan PDF
  Drive pusat dipertahankan) agar duplikat lama di sheet tidak
  menggandakan tampilan/statistik; `pengumuman` hanya yang `aktif` dan
  tidak disaring tahun.
- `list` (admin) menerima `tahun`/`bulan` opsional dengan tanggal acuan
  yang sama, agar dashboard bisa membuka arsip tahun lalu; tanpa
  parameter semua record dikembalikan seperti sebelumnya. `arsip_sk`
  tidak didedupe di `list` agar admin melihat baris apa adanya.
- Surat dengan `sifat: "Rahasia"` dimasking: `perihal` dan
  `pengirim`/`tujuan` menjadi `"Surat rahasia"`, `lampiranUrl` dikosongkan.
- `sinkronisasi.*` bernilai `null` bila sinkronisasi itu belum pernah jalan.

`uploadFile`: file disimpan ke folder Drive (subfolder per kategori:
`SK`, `Foto Distribusi`, atau nama kategori lain). Kategori `sk` dibuat
**anyone-with-link (view)** agar PDF bisa dibuka publik dari halaman arsip;
`foto_distribusi` dan kategori lain **tetap privat**. Ukuran maksimal
sekitar 10 MB per file.

### Collection & field (sheet database)

Satu collection = satu sheet, header camelCase persis seperti ini.
Sheet dibuat otomatis oleh `setup()`; header yang kurang ditambahkan
tanpa menghapus data yang sudah ada. Tanggal disimpan teks `YYYY-MM-DD`,
`id` berupa UUID.

| Collection | Sheet | Field |
|------------|-------|-------|
| `surat_masuk` | Surat Masuk | `id, nomorSurat, tanggalSurat, tanggalTerima, pengirim, perihal, ditujukan, status, sifat, lampiranUrl, createdAt, updatedAt` |
| `surat_keluar` | Surat Keluar | `id, nomorSurat, tanggalSurat, tanggalKirim, tujuan, perihal, status, sifat, lampiranUrl, createdAt, updatedAt` |
| `surat_distribusi` | Surat Distribusi | `id, nomorSurat, tanggalSurat, perihal, suratKeluarId, fotoUrl, petugasPengirim, catatan, createdAt, updatedAt` |
| `distribusi` | Distribusi | `id, suratDistribusiId, nomorSurat, judulSurat, tanggal, namaPenerima, jabatan, instansiPenerima, petugasPengirim, status, lampiranUrl, createdAt, updatedAt` |
| `arsip_sk` | Arsip SK | `id, nomorSk, tanggalSk, judul, kategori, penandatangan, pdfUrl, createdAt, updatedAt` |
| `pengumuman` | Pengumuman | `id, judul, isi, tanggal, aktif, createdAt, updatedAt` |
| `penerima` | Penerima | `id, nama, jabatan, instansi, keterangan, createdAt, updatedAt` |
| `pengaturan` | Pengaturan | `id, judul, subjudul, updatedAt` (singleton: satu baris) |

Ditambah sheet **Sinkronisasi** (`kunci, waktu, keterangan`) untuk status
sinkronisasi terakhir per sumber (`surat`, `distribusi`, `sk`).

---

## Deployment

Urutan yang disarankan: **1) backend Apps Script → 2) isi `API_URL` →
3) Vercel → 4) GitHub** (repo GitHub sebenarnya dibuat sebelum import ke
Vercel; langkah 3 dan 4 saling terkait), lalu **5) sinkronisasi**.

### 1. Backend Google Apps Script

Cara manual (tanpa install apa pun):

1. Buka https://script.google.com/ dengan akun Google pengelola TataSurat,
   klik **New project**, beri nama misalnya `TataSurat API`.
2. Hapus isi file `Code.gs` bawaan, lalu tempel seluruh isi
   `apps-script/Code.gs` dari repo ini.
3. Tampilkan file manifest: **Project Settings** (ikon gerigi) → centang
   **Show "appsscript.json" manifest file in editor**. Buka `appsscript.json`
   dan ganti isinya dengan isi `apps-script/appsscript.json` dari repo ini.
   Manifest ini mengatur zona waktu `Asia/Jakarta`, Web App berjalan sebagai
   pemilik (`USER_DEPLOYING`) dan bisa diakses siapa saja
   (`ANYONE_ANONYMOUS` — halaman publik memang tanpa login; data admin tetap
   dilindungi token), serta scope Spreadsheet, Drive, dan permintaan
   eksternal (untuk sinkronisasi Base44).
4. Atur **Script Properties**: Project Settings → **Script Properties** →
   **Add script property**, isi satu per satu:

   | Property | Wajib? | Isi |
   |----------|--------|-----|
   | `PASS_SUPER_ADMIN` | wajib | Kata sandi Super Admin (pilih sendiri, jangan pakai kata sandi akun Google) |
   | `PASS_ADMIN_MASUK` | wajib | Kata sandi Admin Surat Masuk |
   | `PASS_ADMIN_KELUAR` | wajib | Kata sandi Admin Surat Keluar |
   | `PASS_ADMIN_DISTRIBUSI` | wajib | Kata sandi Admin Distribusi Surat |
   | `PASS_ADMIN_SK` | wajib | Kata sandi Admin SK |
   | `SESSION_SECRET` | opsional | Rahasia penanda tangan token; bila kosong dibuat otomatis dan disimpan saat login pertama |
   | `SPREADSHEET_ID` | opsional | ID spreadsheet database; kosong = memakai spreadsheet database pusat "Tata surat 2027" (https://docs.google.com/spreadsheets/d/1mCyphMWJC4f5wMEbn8VWZeHXLK9A70PSScTI52v3EHs/edit) |
   | `DRIVE_FOLDER_ID` | opsional | ID folder Drive untuk file SK/foto; kosong = memakai folder Drive pusat "Tata surat 2027" (https://drive.google.com/drive/folders/1c0RoGgN0F8DwclqzwIjszIG5hu20vRqY) |
   | `DISTRIBUSI_SPREADSHEET_ID` | opsional | ID spreadsheet distribusi sumber; kosong = memakai spreadsheet "E DISTRIBUSI SURAT 2026 OK" yang sudah terhubung |

   Kata sandi **tidak punya nilai bawaan** di kode: peran yang kata sandinya
   belum diatur tidak bisa login, dan pesan errornya menyebut property mana
   yang kurang. Jangan pernah menulis kata sandi asli ke kode atau repo.
5. Jalankan `setup()` sekali: di editor, pilih fungsi `setup` pada dropdown
   lalu klik **Run**. Google akan meminta otorisasi (Spreadsheet, Drive,
   permintaan eksternal) — setujui dengan akun pengelola. `setup()` membuat
   semua sheet + header, mengisi judul/subjudul bawaan, dan melaporkan di
   **Execution log** property mana yang belum diatur.
6. Deploy sebagai Web App: **Deploy → New deployment → Web app**, atur
   *Execute as:* **Me** dan *Who has access:* **Anyone**, lalu **Deploy**.
7. Salin **Web app URL** (`https://script.google.com/macros/s/.../exec`).
   URL inilah yang diisi ke `config.js` pada langkah 2.
8. Uji cepat: buka `<URL>?action=ping` di browser — harus tampil JSON
   `{"ok":true,"data":{"nama":"TataSurat API",...}}`.

> **Penting setiap mengubah `Code.gs`:** perubahan tidak langsung berlaku di
> URL yang sama. Buka **Deploy → Manage deployments → Edit (pensil) →
> Version: New version → Deploy**. URL tetap sama, isinya yang diperbarui.

#### Alternatif: clasp (command line)

Untuk yang nyaman dengan terminal, [clasp](https://github.com/google/clasp)
bisa mendorong kode dari repo ini ke proyek Apps Script:

```bash
npm install -g @google/clasp
clasp login                      # login Google Anda sendiri di browser
cp apps-script/.clasp.json.example .clasp.json
# edit .clasp.json: isi scriptId dari Project Settings proyek Apps Script
# (atau buat proyek baru: clasp create --type webapp --rootDir apps-script)
clasp push                       # unggah Code.gs + appsscript.json
clasp deploy                     # buat deployment Web App, salin URL-nya
```

Catatan: clasp membutuhkan login akun Google pengelola sendiri dan API
Apps Script harus diaktifkan di https://script.google.com/home/usersettings
("Google Apps Script API" → On). Script Properties tetap diatur manual di
editor (langkah 4 di atas) — clasp tidak mengaturnya. Jangan commit
`.clasp.json` asli ke repo publik; tambahkan ke `.gitignore`.

### 2. Isi API_URL di config.js

Buka `config.js` di root repo dan isi `API_URL` dengan Web app URL dari
langkah 1.7:

```js
window.TATASURAT_CONFIG = {
  API_URL: "https://script.google.com/macros/s/XXXX/exec"
};
```

(Sesuaikan dengan format persis yang ada di file `config.js` repo ini —
intinya hanya mengganti nilai URL-nya.)

### 3. Frontend di Vercel

1. Pastikan repo sudah ada di GitHub (langkah 4).
2. Buka https://vercel.com/ → **Add New → Project** → **Import** repo
   TataSurat dari GitHub.
3. Framework Preset: **Other**. Build Command dan Output Directory
   dikosongkan (situs statis apa adanya dari root repo).
4. Klik **Deploy**. Setelah selesai, Vercel memberi URL publik
   (mis. `https://tatasurat.vercel.app`) — itulah alamat TataSurat.
5. Setiap `git push` ke branch utama akan men-deploy ulang frontend
   secara otomatis. Mengubah backend Apps Script **tidak** lewat Vercel;
   ikuti catatan "New version" pada langkah 1.

### 4. GitHub

1. Buat repo baru di GitHub (boleh privat), misalnya `tatasurat`.
2. Dari folder repo ini:

   ```bash
   git init
   git add .
   git commit -m "TataSurat: frontend Vercel + backend Apps Script"
   git branch -M main
   git remote add origin https://github.com/<akun>/tatasurat.git
   git push -u origin main
   ```

3. Periksa sebelum push: tidak ada kata sandi di file mana pun
   (`grep -ri "PASS_" .` hanya boleh menemukan *nama* property di
   `Code.gs`/README, bukan isinya), dan `.clasp.json` asli tidak ikut.

### 5. Sinkronisasi & trigger harian

Backend menyediakan tiga fungsi sinkronisasi (dijalankan manual dari editor
atau oleh trigger, **bukan** action publik):

| Fungsi | Sumber | Tujuan | Dedupe |
|--------|--------|--------|--------|
| `sinkronSuratBase44()` | Base44 https://agendasurat2026.base44.app/ | `surat_masuk`, `surat_keluar` | `nomorSurat` + `tanggalSurat` |
| `sinkronSkBase44()` | Base44 https://arsipsk2026.base44.app/arsip, entitas `SK_Archive` | `arsip_sk` | nomor + judul + tanggal SK (tanpa URL PDF) |
| `sinkronDistribusiSheet()` | Spreadsheet "E DISTRIBUSI SURAT 2026 OK", tab `Distribusi` + `Master Surat` (URL foto digabung per Nomor Surat) | `surat_distribusi`, `distribusi` | master: `nomorSurat`+`tanggalSurat`; distribusi: `nomorSurat`+`tanggal`+`namaPenerima` |

Record yang kuncinya sama diperbarui (upsert), bukan diduplikat; record
manual yang tidak ada di sumber tidak dihapus. Khusus SK: kunci dedupe
tidak memuat URL PDF (tautan Drive pusat vs tautan Base44 untuk SK yang
sama pernah menggandakan 57 SK menjadi 114), tautan PDF Drive pusat dan
field lama yang kosong di sumber (mis. kategori) tidak ditimpa, dan
duplikat lama di sheet dibersihkan otomatis setiap sinkronisasi SK.
Fungsi `bersihkanDuplikatSk()` juga bisa dijalankan manual dari editor
untuk membersihkan duplikat tanpa menunggu sinkronisasi. Hasil tiap sinkronisasi
dicatat di sheet **Sinkronisasi** dan tampil di halaman publik sebagai
status sinkron terakhir. Kegagalan (mis. sumber tidak terjangkau) dicatat
sebagai keterangan `Gagal: ...` dan tidak menghentikan sinkronisasi lain.

Aktifkan jadwal harian sekali saja dari editor Apps Script: jalankan fungsi
**`buatTriggerHarian()`**. Trigger dibuat sekitar jam 06.00 WIB
(zona waktu proyek Asia/Jakarta): surat 06.00, distribusi 06.20, SK 06.40.
Menjalankannya lagi akan mengganti trigger lama, bukan menumpuk.

Disarankan menjalankan ketiga fungsi sinkronisasi **sekali manual** setelah
`setup()` untuk mengisi data awal dan memastikan tidak ada error, sebelum
mengandalkan trigger.

> **Nama entitas surat di Base44 sudah terverifikasi** (2026-12-24):
> `SuratMasuk` dan `SuratKeluar` adalah entitas terpisah di
> agendasurat2026, dan konstanta `BASE44_SURAT_ENTITY_MASUK` /
> `BASE44_SURAT_ENTITY_KELUAR` di `Code.gs` sudah terisi. Jadi
> `sinkronSuratBase44()` langsung bisa dijalankan.

### 6. Keamanan kata sandi & akses

- Kata sandi peran hanya hidup di **Script Properties** proyek Apps Script.
  Jangan menuliskannya ke kode, README, repo GitHub, atau chat. Siapa pun
  yang bisa membuka editor proyek Apps Script bisa melihat/menggantinya,
  jadi batasi akses proyek itu ke pengelola tepercaya.
- Ganti kata sandi = ubah nilai property-nya; berlaku seketika untuk login
  berikutnya. Token yang sudah terbit tetap berlaku sampai kedaluwarsa
  (maks. 12 jam). Untuk mencabut semua sesi seketika, ganti `SESSION_SECRET`
  dengan nilai acak baru — semua token lama langsung tidak sah.
- Web App sengaja `ANYONE_ANONYMOUS` agar halaman publik bisa membaca
  `publicData` tanpa login. Yang bisa diakses tanpa token hanya `ping` dan
  `publicData` (sudah dimasking untuk surat rahasia); semua baca-tulis admin
  wajib token dan hak tulisnya dicek di server.
- PDF SK yang diunggah lewat dashboard dibuat anyone-with-link agar publik
  bisa membukanya — jangan unggah dokumen rahasia sebagai kategori `sk`.
  Foto distribusi tetap privat di Drive; yang tampil ke publik hanya URL
  lampiran yang memang berasal dari spreadsheet distribusi sumber.
- Gunakan kata sandi berbeda untuk tiap peran, dan berbeda dari kata sandi
  akun Google pengelola.

### 7. Keterbatasan jujur (dibanding versi Muse)

Versi mandiri ini fungsional setara untuk pemakaian sehari-hari, tetapi ada
perbedaan yang perlu diketahui:

- **Tidak real-time.** Data publik diambil saat halaman dibuka; perubahan
  admin/sinkronisasi baru terlihat setelah halaman dimuat ulang. Apps Script
  juga punya jeda mulai (*cold start*) beberapa detik pada panggilan pertama.
- **Spreadsheet sebagai database** punya batas: ribuan–puluhan ribu baris
  masih nyaman, tetapi jauh di atas itu `publicData`/`list` akan melambat
  karena seluruh sheet dibaca. Tidak ada transaksi; penulisan bersamaan
  diantrikan dengan lock sederhana.
- **Autentikasi per peran, bukan per orang.** Satu kata sandi bersama per
  peran berarti tidak ada jejak audit "siapa mengubah apa", dan mengganti
  kata sandi berdampak ke semua pemegang peran itu. Token disimpan frontend
  (localStorage), jadi keamanan sesi bergantung pada kebersihan browser admin.
- **Kuota Apps Script** akun Google gratis berlaku (waktu eksekusi harian,
  UrlFetch, email, dll.). Untuk volume tata usaha kampus ini longgar, tetapi
  sinkronisasi yang sangat sering/besar bisa menabrak kuota.
- **Sinkronisasi bergantung pada sumber eksternal.** Bila aplikasi Base44
  sumber berubah nama entitas/field atau spreadsheet distribusi berubah nama
  tab/kolom, sinkronisasi terkait akan gagal dan mencatatnya di status —
  perlu penyesuaian konstanta/alias di `Code.gs`. Nama entitas surat Base44 (`SuratMasuk`/`SuratKeluar`) sudah
  terverifikasi dan terisi di kode.
- **Upload file** dibatasi ±10 MB per file oleh jalur base64; PDF SK besar
  perlu dikompres dulu atau diunggah manual ke folder Drive lalu URL-nya
  ditempel di dashboard.
- Fitur yang di versi Muse ditangani platform (mis. pengelolaan pengguna,
  riwayat perubahan, backup otomatis) di sini menjadi tanggung jawab
  pengelola: backup = salin Spreadsheet & folder Drive secara berkala,
  dan riwayat versi kode = GitHub.

## Pemecahan masalah singkat

| Gejala | Kemungkinan sebab & perbaikan |
|--------|-------------------------------|
| Login gagal "belum diatur" | Script Property kata sandi peran itu belum diisi (langkah 1.4). |
| Login gagal "kata sandi salah" | Peran/kata sandi tidak cocok; periksa tidak ada spasi ekstra saat mengisi property. |
| Halaman publik kosong / error CORS | `API_URL` di `config.js` salah, atau Web App belum di-deploy "Anyone". Uji `<API_URL>?action=ping`. Pastikan frontend mengirim `text/plain`. |
| Ubah `Code.gs` tapi perilaku tidak berubah | Belum deploy **New version** (Deploy → Manage deployments → Edit → Version: New version). |
| `publicData` kosong padahal sheet terisi | Bulan yang diminta tidak cocok dengan tanggal data, atau sheet belum dibuat — jalankan `setup()`. |
| Sinkronisasi surat "Belum dikonfigurasi" | Konstanta entitas Base44 belum diisi — lihat langkah 5. |
| Sinkronisasi gagal HTTP 404/500 | Nama entitas/tab sumber berubah; cek Execution log Apps Script dan status di sheet Sinkronisasi. |
| Upload SK tidak bisa dibuka publik | File lama sebelum aturan sharing; unggah ulang lewat dashboard kategori `sk`, atau ubah sharing file di Drive menjadi anyone-with-link. |

## Checklist go-live

- [ ] Script Properties kata sandi kelima peran terisi
- [ ] `setup()` dijalankan, sheet terbentuk, log bersih
- [ ] Web App ter-deploy (Anyone), `?action=ping` menjawab JSON
- [ ] `API_URL` di `config.js` terisi URL Web App
- [ ] Repo ter-push ke GitHub (tanpa kata sandi, tanpa `.clasp.json` asli)
- [ ] Vercel terhubung ke repo, URL publik membuka halaman TataSurat
- [ ] Login kelima peran dicoba; hak tulis tiap peran sesuai tabel
- [x] Nama entitas surat Base44 terverifikasi & konstanta terisi
- [ ] Ketiga sinkronisasi dijalankan manual sekali, hasil & status dicek
- [ ] `buatTriggerHarian()` dijalankan untuk jadwal 06.00-an WIB

## Kecepatan & real-time landing page (25 Des 2026)

- Landing tampil seketika: seksi statis + skeleton, data terakhir dari cache
  peramban tampil dulu lalu diperbarui diam-diam (stale-while-revalidate).
- Tabel awal dibatasi 25 baris dengan tombol "Tampilkan semua".
- Data diperbarui otomatis tiap 60 detik saat tab terlihat dan saat kembali
  ke tab, tanpa memuat ulang halaman.
- Backend `publicData` memakai CacheService (TTL 120 detik, dipecah per
  <90 KB) dan payload dirampingkan; simpan/hapus data menaikkan versi cache
  sehingga perubahan langsung tampil. Setelah memperbarui `Code.gs` di
  editor Apps Script, deploy versi baru agar cache server aktif; frontend
  tetap bekerja dengan backend lama.

## Sinkronisasi otomatis tiap 1 menit

- Landing page polling data terbaru tiap 60 detik saat tab terlihat (dan saat
  kembali ke tab), tanpa muat ulang dan tanpa menggeser halaman/paginasi.
- Input dashboard langsung tertulis ke Spreadsheet pusat; berkas/foto/PDF
  langsung tersimpan ke folder Google Drive pusat oleh backend.
- Di editor Apps Script jalankan sekali `buatTriggerSinkronisasi1Menit()`
  agar sumber eksternal (surat Base44, distribusi, SK/PDF) ditarik ke
  Spreadsheet pusat tiap 1 menit — batas minimum trigger Apps Script.
  Peringatan kuota: putaran 1 menit memakai kuota runtime jauh lebih cepat;
  bila kuota habis, jalankan `buatTriggerHarian()` untuk kembali harian.

## Pengarsipan per tahun & memperbarui backend (Des 2026)

- Backend mendukung arsip per tahun: `publicData`/`rekapTahun` menerima
  parameter `tahun` (dan `bulan`), `list` admin juga. Tanpa parameter,
  perilaku lama dipertahankan (tahun berjalan tampil bawaan, statistik
  total semua tahun), jadi frontend lama tetap jalan. Rincian kontrak
  ada di bagian "Kontrak API" di atas.
- Data tahun lama tidak dihapus/dipindah; 2026 direkap lewat
  `daftarTahun`/`rekapSemuaTahun`/`rekapTahun` dan tetap bisa dibuka
  dari landing maupun dashboard setelah tahun berganti.
- Langkah memperbarui backend secara manual: tempel ulang seluruh isi
  `apps-script/Code.gs` ke proyek Apps Script yang sama (Script
  Properties tidak berubah), lalu **Deploy → Manage deployments →
  Edit → Version: New version → Deploy** agar URL yang sama memakai
  kode baru. Trigger yang sudah ada tidak perlu dibuat ulang. Bila
  arsip SK masih duplikat, jalankan `bersihkanDuplikatSk()` sekali dari
  editor (atau tunggu sinkronisasi SK berikutnya). Uji cepat:
  `<API_URL>?action=rekapTahun&tahun=2026` harus menampilkan rekap 2026.

- Perbaikan statistik strip (25 Des 2026): dengan backend lama yang belum
  mengirim `ringkasanBulan`/`rekapTahunan`, frontend kini menurunkan total
  tahun terpilih seketika dari `statistik` backend lama (total semua
  tahun), mengambil jumlah seluruh bulan secara paralel (bukan berurutan
  per 3 bulan), menampilkan cache ringkasan bulan lebih dulu lalu
  menyegarkannya di latar, dan mencoba ulang bulan yang gagal. Catatan
  "masih dilengkapi" hilang begitu semua bulan terisi.
- Foto hero landing page (25 Des 2026): menu dashboard **Foto Hero**
  khusus Super Admin untuk upload beberapa foto (maks. 8) ke subfolder
  Drive pusat "Foto Hero", mengatur urutan/keterangan, dan menghapusnya.
  Daftar foto tersimpan sebagai JSON di `pengaturan.fotoHero`; landing
  menampilkannya bergantian dengan animasi push (geser), titik indikator,
  dan swipe ponsel. Peran lain tidak melihat menu ini dan backend menolak
  upload kategori `foto_hero`/perubahan `fotoHero` dari peran selain
  Super Admin. Yang tampil hanya foto unggahan admin; bila daftar kosong, tidak ada foto hero yang tampil (tanpa foto bawaan, tanpa kilasan gambar default; foto unggahan terakhir di-cache di perangkat agar tampil seketika).
  Backend lama belum mengenal `fotoHero` (26 Des 2026): daftar foto juga
  disimpan sebagai record pengumuman khusus `[FOTO_HERO_TATASURAT]` yang
  ikut terkirim `publicData` backend lama dan disembunyikan dari daftar
  pengumuman, sehingga upload foto hero normal tanpa menunggu tempel
  `Code.gs` baru. Upload dicoba ulang otomatis sampai 3 kali (Apps Script
  kadang memutus koneksi di tengah redirect) dan foto dikompres di
  browser ke maks. 1280px / sekitar 300 KB.

- Rekap Tahunan tampil ringkas (26 Des 2026): rincian/kartu per bulan
  dihilangkan dari halaman landing dan dashboard; yang tampil kartu total
  tahun terpilih, total keseluruhan, pemilih tahun, dan perbandingan antar
  tahun. Cetak Rekap/Unduh CSV tetap memuat rincian per bulan lengkap,
  tetapi sejak 27 Des 2026 hanya tersedia di dashboard admin; Rekap
  Tahunan di landing page publik hanya untuk dilihat, tanpa akses
  cetak/unduh.
- Landing page menampilkan maksimal **3 data terbaru** per halaman untuk
  Riwayat Surat Masuk, Riwayat Surat Keluar, Riwayat Distribusi, dan
  Arsip SK, dengan tombol **Next/Prev** serta keterangan halaman/jumlah;
  ganti tahun/bulan/filter kembali ke halaman pertama. Dashboard admin
  tetap menampilkan arsip lengkapnya untuk pengelolaan.

- Arsip SK (landing page dan dashboard admin) memakai model **kartu
  buka-tutup** saja: kartu tertutup ringkas (tanggal, kategori, judul,
  nomor), diketuk membuka rincian lengkap (judul penuh, nomor, tanggal,
  kategori, penandatangan, keterangan, ukuran berkas) beserta tombol
  **Lihat PDF/Unduh** di kartu yang sama, diketuk lagi menutup; hanya
  satu kartu terbuka dalam satu daftar, animasi halus dan menghormati
  `prefers-reduced-motion`. Di dashboard, tombol Edit/Hapus (sesuai
  peran) berada di dalam rincian kartu.

- Upload foto hero dipercepat: foto dikompres di browser sebelum kirim
  (sisi terpanjang maks. 1600px, JPEG 0,82; foto kecil tidak diperbesar),
  kemajuan tampil per foto (mengompres → persen unggah → tersimpan),
  beberapa foto diunggah paralel terbatas 3, ada batas waktu 2 menit dan
  tombol **Coba lagi** per foto yang gagal.

- Landing page memiliki **chat box popup** (tombol melayang "Tanya
  TataSurat", hanya di halaman publik): asisten berbasis data situs
  sendiri (bukan AI eksternal) yang bisa pencarian surat
  masuk/keluar/distribusi/SK (termasuk menelusuri bulan lain tahun
  terpilih), mengecek agenda/aula kosong per tanggal atau bulan,
  kendaraan yang dipakai/tersedia, statistik/rekap, data terbaru,
  pengumuman, dan cara login admin, dengan saran pertanyaan cepat.
  Surat Rahasia tetap tersamar, foto distribusi privat dan data admin
  tidak ditampilkan, dan kata sandi tidak pernah diminta/ditampilkan.

- Foto Informasi landing page (27 Des 2026): foto besar di bawah hero
  (seksi Informasi Layanan, di atas footer) kini juga dapat diganti
  khusus Super Admin lewat menu dashboard **Foto Hero & Informasi**,
  bagian **Foto Informasi Landing Page**: satu foto utama, upload/ganti
  dengan kompresi browser + progres + coba lagi (kategori `foto_hero`
  yang sama), keterangan dapat diubah, Hapus menghilangkan foto dari halaman depan tanpa mengembalikan foto bawaan
  Baiturrahman senja. Tersimpan sebagai record pengumuman khusus
  `[FOTO_INFORMASI_TATASURAT]` (disembunyikan dari daftar pengumuman)
  sekaligus `pengaturan.fotoInformasi`, sehingga bekerja dengan backend
  lama tanpa tempel `Code.gs` baru; backend baru menolak perubahan
  `fotoInformasi`/record khusus dari peran selain Super Admin.

- Notifikasi real-time pembaruan distribusi (27 Des 2026): polling
  landing 45 detik; setiap pembaruan distribusi bulan berjalan
  memunculkan banner meluncur di bagian atas landing page — distribusi
  baru yang tercatat (Menunggu), surat terkirim untuk didistribusikan,
  berhasil diterima, selesai, dan perubahan status lainnya — berisi
  jenis pembaruan, perihal/nomor ringkas, penerima/instansi, status
  (termasuk transisinya, mis. Terkirim -> Diterima), waktu, tombol
  tutup, hilang otomatis 9 detik, antre bila beberapa sekaligus
  (maksimal 5, sisanya diringkas). Data pertama menjadi garis dasar
  sehingga data lama tidak membanjiri notifikasi, snapshot status di
  memori membuat payload yang sama tidak berulang, surat Rahasia
  tersamar, dan foto/lampiran privat tidak ditampilkan. Karena APK
  memuat situs live, notifikasi yang sama tampil di APK saat aplikasi
  terbuka; notifikasi saat aplikasi tertutup (push Android) butuh
  layanan push terpisah dan belum termasuk.

- Login admin dipercepat (27 Des 2026): dashboard Ringkasan/Rekap
  tampil seketika setelah login dari data landing/cache terakhir lalu
  disegarkan di latar (sebelumnya menunggu `publicData` backend lama
  yang terukur belasan detik di layar "Memuat…"); server dihangatkan
  dan data publik di-prefetch paralel sejak tombol/form login disentuh;
  daftar admin memakai cache memori stale-while-revalidate 45 detik
  (dikosongkan setiap simpan/hapus/upload) plus prefetch latar menu
  berikutnya; sesi login diingat di perangkat selama masa berlaku
  token 12 jam sehingga membuka lagi website/APK langsung masuk
  dashboard — logout menghapus sesi dan cache admin. Data admin tidak
  ditampilkan sebelum login sah, dan cache daftar admin tidak disimpan
  ke localStorage.

- Bukti terima A5 dobel (27 Des 2026): setelah petugas menekan
  **Simpan Surat Masuk** (juga Surat Keluar) dan data tersimpan,
  muncul opsi **Cetak Bukti Terima A5 Dobel**, **Cetak A4
  (2 rangkap)**, atau **Tidak mencetak**. Cetakan A5 dobel berisi
  2 rangkap A5 melintang (210x148 mm) dalam 1 lembar A4 tegak
  dengan garis potong di tengah — rangkap 1 untuk
  pengirim/penerima, rangkap 2 untuk admin/arsip — berkop logo
  UIN Ar-Raniry, aksen hijau zamrud/emas hemat tinta, kolom tanda
  tangan pengirim dan petugas. Cetak ulang tersedia dari tombol
  **Bukti** di Arsip Surat Masuk/Keluar.

## Arsip surat masuk/keluar + update distribusi (27 Des 2026)
- Dashboard Surat Masuk/Keluar: arsip terbaru lebih dulu, pencarian nomor/perihal/pengirim/ditujukan/tanggal + filter tahun/bulan, tombol Lihat (rincian + status distribusi), Bukti (tanda terima A5 dobel/A4), Edit, Hapus (konfirmasi), dan Update Distribusi.
- Tiap surat menampilkan status distribusi (belum/sudah terdistribusi ke unit mana, berapa diterima) dari data distribusi yang cocok (master surat_distribusi atau nomor+perihal sama).
- Update Distribusi mencatat surat_distribusi + distribusi ke unit lain (pilih fakultas/unit atau manual, penerima tersimpan/manual, tanggal, status, petugas), anti-dobel unit+penerima+tanggal sama.
- Hak: Super Admin & Admin Distribusi selalu bisa; Admin Surat Masuk/Keluar bisa untuk suratnya setelah Code.gs terbaru ditempel (WRITE_PERMISSIONS distribusi/surat_distribusi diperluas). Backend lama menolak peran masuk/keluar dengan pesan jujur.

- Arsip per bulan di dashboard admin Surat Masuk/Keluar (27 Des 2026):
  chip Semua Bulan + 12 bulan dengan jumlah surat tiap bulan dan
  pemilih bulan, klik bulan menampilkan surat bulan itu (dimuat dari
  backend bila belum ada), pencarian bekerja dalam bulan terpilih
  maupun lintas bulan pada Semua Bulan, ringkasan pemantauan total /
  sudah / belum terdistribusi. Dataset arsip lokal per tahun agar
  tidak tertimpa cache menu lain.
- Seksi Layanan Persuratan dihilangkan dari landing page (27 Des 2026)
  beserta tautan menu/footer/hero yang menunjuk ke sana.
- Performa ponsel/APK (27 Des 2026): ringkasan bulan dimuat 2 bulan
  sekali jalan dengan jeda (bukan 11 paralel), agenda digeser dari
  polling utama, blur header/bayangan berat dimatikan di layar kecil,
  seksi bawah layar dirender saat mendekat, pencarian di-debounce,
  foto hero w1024. APK v1.4: akselerasi GPU WebView, pra-raster,
  zoom cubit mati, timer dijeda saat aplikasi di latar.
- Urutan landing (27 Des 2026): Hero paling atas (judul, subjudul,
  foto unggahan admin), lalu blok tombol Rekap Tahunan/Galeri Surat
  per Bulan + Tahun arsip + Statistik + bulan ini + sinkronisasi
  terakhir tepat di bawah Hero, sebelum Akses Cepat dan seksi lain.
- Footer landing (27 Des 2026): baris tautan footer (Home, Galeri
  Surat, Rekap Tahunan, Riwayat Surat, Distribusi, Arsip SK,
  Pengumuman, Agenda, Informasi, Login Admin) dihilangkan; footer
  hanya memuat institusi, alamat resmi, dan keterangan login admin
  internal. Menu atas dan Akses Cepat tidak berubah.

## Navigasi UI/UX responsif semua perangkat (27 Des 2026)

- Ponsel Android/iOS (≤767px): header ringkas (logo, nama, Login Admin,
  hamburger), menu atas menjadi panel meluncur, dan navigasi bawah ala
  aplikasi 5 item (Beranda, Galeri, Riwayat, Agenda, Menu) dengan penanda
  aktif mengikuti seksi; safe-area notch/home-indicator dihormati, tombol
  chat melayang di atas nav bawah, input 16px agar iOS tidak zoom otomatis.
- Tablet (768–1099px): navigasi atas gulir horizontal satu baris.
- Desktop (≥1100px): navigasi atas penuh.
- Dashboard: nav bawah 5 item + sheet Lainnya 2 kolom (ponsel ≤820px),
  rel ikon 92px (tablet 821–1024px), sidebar penuh (≥1025px), tombol
  kembali "← Lihat Situs" di header.
- Aset `?v=20261227s`.
- Menu atas sejajar ke samping (27 Des 2026): di ponsel & tablet
  (≤1099px) menu Home–Informasi tetap di atas sebagai satu baris chip
  pill yang melebar ke kanan dan bisa digeser menyamping, bukan panel
  memanjang ke bawah; hamburger disembunyikan, penanda aktif hijau
  mengikuti seksi, nav bawah ponsel tetap ada.
- App Workspace modern (27 Des 2026): beranda fokus Hero + Ringkasan
  Tahun Berjalan (4 KPI sejajar penuh) + Akses Cepat + Galeri 12 bulan
  + Rekap + Pengumuman + Agenda Terdekat + Informasi; Riwayat Surat,
  Distribusi, Arsip SK, dan Kalender Agenda menjadi tampilan/tab
  terpisah. Satu pemilih tahun global di bilah atas konten. Desktop
  ≥1024px sidebar kiri tetap 240px berkelompok Utama/Persuratan/
  Agenda & Info, header judul halaman aktif + pencarian global +
  Login Admin, Galeri 4×3 (6×2 layar sangat lebar), filter sebaris.
  Tablet 768–1023px menu atas geser samping. Android/iOS ≤767px
  header ringkas logo+judul singkat+ikon Login (tanpa hamburger),
  bottom navigation 5 tab, Menu membuka sheet, Galeri 2 kolom,
  Akses Cepat baris ikon geser samping label singkat, filter
  pencarian + tombol Filter bottom sheet, footer hijau tua kontras
  krem/putih, chat ikon bulat kecil di atas nav bawah, label
  terkecil 12px. Aset `?v=20261227t`.
- Informasi Layanan dihapus (27 Des 2026): seksi Informasi Layanan
  dihilangkan dari landing; blok Perbandingan Antar Tahun dipindah
  dari Rekap Tahunan ke bekas posisinya (setelah Agenda Terdekat),
  menu Informasi menjadi Perbandingan Tahun, angka mengikuti
  pemilih tahun global, foto informasi unggahan admin tetap tampil
  di seksi itu bila ada. Aset `?v=20261227v`.
- Filter kategori surat + statistik kategori + ikon lonceng
  (27 Des 2026): Riwayat Surat landing dan arsip dashboard dapat
  difilter per kategori topik dari kata kunci perihal (Permintaan
  Perbaikan, Permohonan Dana, Izin Penggunaan/Pemakaian Gedung,
  Izin Rekomendasi, Keringanan UKT & Beasiswa, dan lain-lain)
  lewat chip geser samping dan pilihan Kategori di filter, bekerja
  bersama pencarian, bulan, dan tahun; surat Rahasia tidak
  dikategorikan di publik. Beranda memuat tabel Statistik Surat
  per Kategori tahun terpilih (masuk, keluar, total, persen;
  baris diketuk untuk memfilter Riwayat), dihitung progresif dari
  muatan bulan yang sudah berjalan dan di-cache di perangkat.
  Ikon lonceng notifikasi di sudut atas header landing dan
  dashboard dengan badge belum dilihat; ketuk membuka daftar
  pembaruan distribusi terakhir, banner real-time tetap berjalan.
  Baris footer alamat resmi/keterangan login dihapus (canonical
  meta tetap). Aset `?v=20261227w`.
- Blok ringkasan atas dihapus (27 Des 2026): tombol Rekap
  Tahunan/Galeri dan kartu statistik tahun berjalan di bawah Hero
  dihilangkan karena sudah ada di bagian bawah (kartu total di
  Rekap Tahunan); baris bulan ini dan sinkronisasi terakhir
  dipindah ke bawah kartu Rekap Tahunan agar tidak hilang.
  Aset `?v=20261227x`.
- Agenda Terdekat gaya tombol (27 Des 2026): Kegiatan Hari Ini,
  Kegiatan Tiga Hari ke Depan, dan Pinjam Kendaraan Terdekat di
  landing page tampil sebagai tombol/kartu tombol gaya timbul palet
  UIN (ikon, judul, tanggal/waktu, tempat atau peminjam/tujuan,
  status kendaraan, panah ketuk); diketuk membuka rincian agenda
  atau peminjaman kendaraan beserta tautan Kalender Agenda.
  Aset `?v=20261227y`.
- Galeri model Notes (27 Des 2026): kartu Galeri Surat per Bulan
  menjadi sticky notes kertas kuning lembut dengan strip perekat
  di atas, sedikit miring bergantian, bayangan kertas, dan sudut
  bawah terangkat; nama bulan, badge total, progress, angka
  Masuk/Keluar/Distribusi, dan tombol Riwayat tetap terbaca,
  bulan terpilih menonjol, ponsel 2 kolom, desktop grid.
  Aset `?v=20261227aa`.
- Agenda model Notes (27 Des 2026): tombol Agenda Terdekat dan
  Pinjam Kendaraan Terdekat memakai latar sticky notes kuning
  yang sama dengan Galeri, tetap jelas diketuk dan membuka rincian.
- Statistik kategori auto hidden (27 Des 2026): seksi Statistik
  Surat per Kategori awalnya tertutup, hanya judul, ringkasan
  singkat (jumlah kategori dan surat terkategori tahun terpilih),
  dan tombol Buka/Tutup statistik; tabel lengkap terbuka dengan
  animasi halus, pilihan terbuka/tertutup diingat di perangkat,
  angka mengikuti tahun terpilih, ketuk baris tetap memfilter.
  Aset `?v=20261227ab`.
- Galeri auto hidden (27 Des 2026): Galeri Surat per Bulan awalnya
  hanya menampilkan 3 bulan terakhir tahun terpilih (tahun berjalan:
  bulan ini dan dua sebelumnya; tahun arsip: tiga bulan terakhir
  yang ada datanya), bulan selebihnya auto hidden dan muncul lengkap
  hanya ketika tombol Lihat semua bulan diklik (label berubah
  Sembunyikan, animasi halus, pilihan diingat di perangkat).
  Kartu sticky Notes dan tombol Riwayat tetap bekerja.
  Aset `?v=20261227ac`.
