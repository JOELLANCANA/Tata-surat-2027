/**
 * TataSurat API — Backend Google Apps Script
 * Manajemen Tata Persuratan UIN Ar-Raniry Banda Aceh
 *
 * Arsitektur:
 *   Frontend statis (Vercel) --POST JSON (text/plain)--> Web App ini
 *   Database : Google Spreadsheet (satu sheet per collection)
 *   File     : Google Drive (SK publik anyone-with-link, foto distribusi privat)
 *
 * KEAMANAN:
 *   - Kata sandi peran TIDAK ditulis di kode. Atur di
 *     Project Settings > Script Properties:
 *       PASS_SUPER_ADMIN, PASS_ADMIN_MASUK, PASS_ADMIN_KELUAR,
 *       PASS_ADMIN_DISTRIBUSI, PASS_ADMIN_SK
 *     Bila belum diatur, login peran itu gagal dengan pesan yang jelas.
 *   - SESSION_SECRET juga di Script Properties (bila kosong, dibuat otomatis
 *     dan disimpan saat login pertama).
 *   - SPREADSHEET_ID, DRIVE_FOLDER_ID, DISTRIBUSI_SPREADSHEET_ID boleh diatur
 *     di Script Properties untuk menimpa nilai bawaan di bawah.
 *
 * CORS:
 *   Apps Script Web App tidak bisa memasang header CORS kustom. Pola standar
 *   yang dipakai frontend: kirim POST dengan Content-Type text/plain berisi
 *   JSON (tanpa preflight), lalu ikuti redirect dari Google. Respons JSON
 *   dibaca apa adanya oleh frontend.
 *
 * Kontrak API lengkap ada di README.md di root repo.
 */

/* ======================================================================
 * KONFIGURASI
 * ====================================================================== */

// Nilai bawaan ID sumber data (boleh ditimpa lewat Script Properties).
// Database pusat TataSurat portabel: spreadsheet "Tata surat 2027".
var DEFAULT_SPREADSHEET_ID = '1mCyphMWJC4f5wMEbn8VWZeHXLK9A70PSScTI52v3EHs';
// Folder Drive pusat file TataSurat portabel: "Tata surat 2027"
// (PDF SK, foto surat distribusi, lampiran).
var DEFAULT_DRIVE_FOLDER_ID = '1c0RoGgN0F8DwclqzwIjszIG5hu20vRqY';
var DEFAULT_DISTRIBUSI_SPREADSHEET_ID = '1BzgDHRRa-N_OY-Dv_EfF7lfsVHNaN4h8jj7UWiM3B-s';

// Sumber sinkronisasi Base44.
var BASE44_SURAT_APP_URL = 'https://agendasurat2026.base44.app';
var BASE44_SK_APP_URL = 'https://arsipsk2026.base44.app';

// Entitas SK sudah terverifikasi dari versi Muse TataSurat.
var BASE44_SK_ENTITY = 'SK_Archive';

// Entitas surat terverifikasi 2026-12-24 dari API publik agendasurat2026:
// SuratMasuk dan SuratKeluar adalah entitas terpisah.
var BASE44_SURAT_ENTITY = '';
var BASE44_SURAT_ENTITY_MASUK = 'SuratMasuk';
var BASE44_SURAT_ENTITY_KELUAR = 'SuratKeluar';

// Tab pada spreadsheet distribusi sumber.
var DISTRIBUSI_TAB = 'Distribusi';
var DISTRIBUSI_MASTER_TAB = 'Master Surat';

var TIMEZONE = 'Asia/Jakarta';
var TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // token login berlaku 12 jam
var MAX_UPLOAD_BASE64_CHARS = 14 * 1024 * 1024; // ~10 MB file

/* ======================================================================
 * SKEMA COLLECTION
 * Satu collection = satu sheet. Header camelCase persis seperti di bawah.
 * setup()/ensureSheets() membuat sheet yang belum ada dan menambahkan
 * header yang kurang TANPA menghapus data/kolom yang sudah ada.
 * ====================================================================== */

var COLLECTIONS = {
  surat_masuk: {
    sheet: 'Surat Masuk',
    fields: ['id', 'nomorSurat', 'tanggalSurat', 'tanggalTerima', 'pengirim',
      'perihal', 'ditujukan', 'status', 'sifat', 'lampiranUrl',
      'createdAt', 'updatedAt']
  },
  surat_keluar: {
    sheet: 'Surat Keluar',
    fields: ['id', 'nomorSurat', 'tanggalSurat', 'tanggalKirim', 'tujuan',
      'perihal', 'status', 'sifat', 'lampiranUrl', 'createdAt', 'updatedAt']
  },
  surat_distribusi: {
    sheet: 'Surat Distribusi',
    fields: ['id', 'nomorSurat', 'tanggalSurat', 'perihal', 'suratKeluarId',
      'fotoUrl', 'petugasPengirim', 'catatan', 'createdAt', 'updatedAt']
  },
  distribusi: {
    sheet: 'Distribusi',
    fields: ['id', 'suratDistribusiId', 'nomorSurat', 'judulSurat', 'tanggal',
      'namaPenerima', 'jabatan', 'instansiPenerima', 'petugasPengirim',
      'status', 'lampiranUrl', 'tandaTanganUrl', 'createdAt', 'updatedAt']
  },
  arsip_sk: {
    sheet: 'Arsip SK',
    fields: ['id', 'nomorSk', 'tanggalSk', 'judul', 'kategori', 'penandatangan', 'pdfUrl', 'ukuranBerkas',
      'createdAt', 'updatedAt']
  },
  pengumuman: {
    sheet: 'Pengumuman',
    fields: ['id', 'judul', 'isi', 'tanggal', 'aktif', 'kategoriInfo', 'berkasUrl', 'namaBerkas', 'ukuranBerkas', 'createdAt', 'updatedAt']
  },
  penerima: {
    sheet: 'Penerima',
    fields: ['id', 'nama', 'jabatan', 'instansi', 'keterangan',
      'createdAt', 'updatedAt']
  },
  pengaturan: {
    sheet: 'Pengaturan',
    fields: ['id', 'judul', 'subjudul', 'fotoHero', 'fotoInformasi', 'updatedAt']
  }
};

var SINKRON_SHEET = 'Sinkronisasi';
var SINKRON_FIELDS = ['kunci', 'waktu', 'keterangan'];

/* ======================================================================
 * PERAN & HAK AKSES (ditegakkan di server)
 * Baca (list): semua peran yang login.
 * Tulis (save/delete): sesuai tabel ini. Semua peran boleh
 * pengumuman + pengaturan.
 * ====================================================================== */

var ROLES = {
  super_admin: { nama: 'Super Admin', passwordProperty: 'PASS_SUPER_ADMIN' },
  admin_masuk: { nama: 'Admin Surat Masuk', passwordProperty: 'PASS_ADMIN_MASUK' },
  admin_keluar: { nama: 'Admin Surat Keluar', passwordProperty: 'PASS_ADMIN_KELUAR' },
  admin_distribusi: { nama: 'Admin Distribusi Surat', passwordProperty: 'PASS_ADMIN_DISTRIBUSI' },
  admin_sk: { nama: 'Admin SK', passwordProperty: 'PASS_ADMIN_SK' }
};

var ALL_ROLES = ['super_admin', 'admin_masuk', 'admin_keluar',
  'admin_distribusi', 'admin_sk'];

var WRITE_PERMISSIONS = {
  surat_masuk: ['super_admin', 'admin_masuk'],
  surat_keluar: ['super_admin', 'admin_keluar'],
  surat_distribusi: ['super_admin', 'admin_distribusi', 'admin_masuk', 'admin_keluar'],
  distribusi: ['super_admin', 'admin_distribusi', 'admin_masuk', 'admin_keluar'],
  penerima: ['super_admin', 'admin_distribusi'],
  arsip_sk: ['super_admin', 'admin_sk'],
  pengumuman: ALL_ROLES,
  pengaturan: ALL_ROLES
};

// Hak upload per kategori file. Kategori lain (lampiran umum dsb.)
// boleh diunggah peran login mana pun.
var UPLOAD_PERMISSIONS = {
  sk: ['super_admin', 'admin_sk'],
  foto_distribusi: ['super_admin', 'admin_distribusi', 'admin_masuk', 'admin_keluar'],
  // Tanda tangan digital penerima distribusi: privat, peran distribusi.
  tanda_tangan_distribusi: ['super_admin', 'admin_distribusi', 'admin_masuk', 'admin_keluar'],
  // Foto hero landing page: hanya Super Admin.
  foto_hero: ['super_admin'],
  // Berkas Informasi Terbaru (edaran/undangan): semua admin, publik unduh.
  informasi: ALL_ROLES
};

var DEFAULT_PENGATURAN = {
  judul: 'TataSurat',
  subjudul: 'Manajemen Tata Persuratan UIN Ar-Raniry Banda Aceh'
};

/* ======================================================================
 * ENTRY POINT WEB APP
 * ====================================================================== */

function doGet(e) {
  try {
    var action = (e && e.parameter && e.parameter.action) || 'ping';
    if (action === 'ping') {
      return jsonOutput_({ ok: true, data: pingData_() });
    }
    if (action === 'publicData') {
      // Tambahan kemudahan debug; frontend resmi memakai POST.
      return jsonOutput_({ ok: true, data: publicData_({
        bulan: e.parameter.bulan || '',
        tahun: e.parameter.tahun || ''
      }) });
    }
    if (action === 'rekapTahun') {
      return jsonOutput_({ ok: true, data: rekapTahun_({
        tahun: e.parameter.tahun || ''
      }) });
    }
    return jsonOutput_({ ok: false, error: 'Action GET tidak dikenal: ' + action });
  } catch (err) {
    return jsonOutput_({ ok: false, error: String(err && err.message || err) });
  }
}

function doPost(e) {
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }
    var action = body.action || '';
    var payload = body.payload || {};
    var token = body.token || payload.token || '';

    switch (action) {
      case 'ping':
        return jsonOutput_({ ok: true, data: pingData_() });
      case 'publicData':
        return jsonOutput_({ ok: true, data: publicData_(payload) });
      case 'rekapTahun':
        return jsonOutput_({ ok: true, data: rekapTahun_(payload) });
      case 'login':
        return jsonOutput_({ ok: true, data: login_(payload) });
      case 'list':
        return jsonOutput_({ ok: true, data: list_(token, payload) });
      case 'adminData':
        return jsonOutput_({ ok: true, data: adminData_(token, payload) });
      case 'save':
        return jsonOutput_({ ok: true, data: save_(token, payload) });
      case 'delete':
        return jsonOutput_({ ok: true, data: delete_(token, payload) });
      case 'uploadFile':
        return jsonOutput_({ ok: true, data: uploadFile_(token, payload) });
      default:
        return jsonOutput_({ ok: false, error: 'Action tidak dikenal: ' + action });
    }
  } catch (err) {
    return jsonOutput_({ ok: false, error: String(err && err.message || err) });
  }
}

function jsonOutput_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function pingData_() {
  return { nama: 'TataSurat API', waktu: new Date().toISOString(), fitur: ['adminData', 'cacheCollection', 'cachePanjang'] };
}

/* ======================================================================
 * SCRIPT PROPERTIES & KONFIGURASI RUNTIME
 * ====================================================================== */

function prop_(key) {
  var value = PropertiesService.getScriptProperties().getProperty(key);
  return value === null ? '' : String(value).trim();
}

function spreadsheetId_() {
  return prop_('SPREADSHEET_ID') || DEFAULT_SPREADSHEET_ID;
}

function driveFolderId_() {
  return prop_('DRIVE_FOLDER_ID') || DEFAULT_DRIVE_FOLDER_ID;
}

function distribusiSpreadsheetId_() {
  return prop_('DISTRIBUSI_SPREADSHEET_ID') || DEFAULT_DISTRIBUSI_SPREADSHEET_ID;
}

function getSpreadsheet_() {
  return SpreadsheetApp.openById(spreadsheetId_());
}

function sessionSecret_() {
  var secret = prop_('SESSION_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + Utilities.getUuid();
    PropertiesService.getScriptProperties().setProperty('SESSION_SECRET', secret);
  }
  return secret;
}

/* ======================================================================
 * SHEET HELPERS
 * ====================================================================== */

/**
 * Pastikan semua sheet collection + sheet Sinkronisasi ada dengan header
 * lengkap. Header yang kurang ditambahkan di kolom berikutnya; data dan
 * kolom tambahan yang sudah ada tidak dihapus/diubah urutannya.
 */
function ensureSheets() {
  var ss = getSpreadsheet_();
  Object.keys(COLLECTIONS).forEach(function (name) {
    ensureSheet_(ss, COLLECTIONS[name].sheet, COLLECTIONS[name].fields);
  });
  ensureSheet_(ss, SINKRON_SHEET, SINKRON_FIELDS);
  return ss;
}

function ensureSheet_(ss, sheetName, fields) {
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
  var isEmptyHeader = headers.every(function (h) { return h === ''; });

  if (isEmptyHeader) {
    sheet.getRange(1, 1, 1, fields.length).setValues([fields]);
    sheet.setFrozenRows(1);
    return sheet;
  }

  var missing = fields.filter(function (f) { return headers.indexOf(f) === -1; });
  if (missing.length > 0) {
    var startCol = headers.length + 1;
    // Abaikan kolom kosong di ujung kanan saat menentukan posisi tambah.
    while (startCol > 1 && headers[startCol - 2] === '') startCol--;
    sheet.getRange(1, startCol, 1, missing.length).setValues([missing]);
  }
  sheet.setFrozenRows(1);
  return sheet;
}

function sheetHeaders_(sheet) {
  var lastCol = Math.max(sheet.getLastColumn(), 1);
  return sheet.getRange(1, 1, 1, lastCol).getValues()[0]
    .map(function (h) { return String(h || '').trim(); });
}

/** Baca satu collection menjadi array objek (hanya field skema).
 * Hasil di-cache di CacheService (dipecah <80 KB per entri, TTL 3600
 * detik) dengan versi per collection: save/delete/sinkronisasi hanya
 * menaikkan versi collection yang berubah, jadi daftar admin dan
 * publicData tidak membaca ulang seluruh sheet (ribuan baris) pada
 * setiap panggilan. Edit langsung di spreadsheet tampil paling lambat
 * setelah TTL habis. */
function collectionCacheVersion_(name) {
  try { return CacheService.getScriptCache().get('colVer_' + name) || '0'; }
  catch (e) { return '0'; }
}
function invalidateCollectionCache_(name) {
  try {
    CacheService.getScriptCache().put('colVer_' + name, String(Date.now()), 21600);
  } catch (e) {}
}
function readCollection_(name) {
  var def = COLLECTIONS[name];
  if (!def) throw new Error('Collection tidak dikenal: ' + name);
  var cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) {}
  var kunci = 'col_' + name + '_' + collectionCacheVersion_(name);
  if (cache) {
    try {
      var meta = cache.get(kunci + '_meta');
      if (meta) {
        var n = parseInt(meta, 10), bagian = [];
        for (var i = 0; i < n; i++) {
          var potong = cache.get(kunci + '_' + i);
          if (potong === null) { bagian = null; break; }
          bagian.push(potong);
        }
        if (bagian) return JSON.parse(bagian.join(''));
      }
    } catch (e) { /* cache gagal: lanjut baca sheet */ }
  }
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(def.sheet) || ensureSheet_(ss, def.sheet, def.fields);
  var rows = readSheetAsObjects_(sheet, def.fields);
  if (cache) {
    try {
      var teks = JSON.stringify(rows), ukuran = 80000;
      var jumlah = Math.max(1, Math.ceil(teks.length / ukuran)), peta = {};
      for (var j = 0; j < jumlah; j++) {
        peta[kunci + '_' + j] = teks.substring(j * ukuran, (j + 1) * ukuran);
      }
      peta[kunci + '_meta'] = String(jumlah);
      cache.putAll(peta, 3600);
    } catch (e) { /* abaikan: data tetap dikembalikan */ }
  }
  return rows;
}

function readSheetAsObjects_(sheet, fields) {
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  var headers = values[0].map(function (h) { return String(h || '').trim(); });
  var index = {};
  fields.forEach(function (f) { index[f] = headers.indexOf(f); });

  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var isEmpty = row.every(function (c) { return c === '' || c === null; });
    if (isEmpty) continue;
    var obj = {};
    fields.forEach(function (f) {
      var i = index[f];
      obj[f] = i === -1 ? '' : cellToValue_(f, row[i]);
    });
    rows.push(obj);
  }
  return rows;
}

function cellToValue_(field, cell) {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) {
    // Kolom tanggal disimpan teks YYYY-MM-DD; timestamp ISO untuk audit.
    if (field === 'createdAt' || field === 'updatedAt') return cell.toISOString();
    return Utilities.formatDate(cell, TIMEZONE, 'yyyy-MM-dd');
  }
  if (field === 'aktif') return toBoolean_(cell);
  return typeof cell === 'string' ? cell : String(cell);
}

function toBoolean_(value) {
  if (value === true) return true;
  var s = String(value).trim().toLowerCase();
  return s === 'true' || s === 'ya' || s === '1' || s === 'aktif';
}

/** Normalisasi nilai sebelum ditulis: tanggal -> YYYY-MM-DD, teks di-trim. */
function normalizeRecord_(name, record) {
  var def = COLLECTIONS[name];
  var out = {};
  def.fields.forEach(function (f) {
    var v = record ? record[f] : '';
    if (v === null || v === undefined) v = '';
    if (f === 'aktif') {
      out[f] = toBoolean_(v);
    } else if (/^tanggal/.test(f)) {
      out[f] = normalizeDate_(v);
    } else if (typeof v === 'string') {
      out[f] = v.trim();
    } else {
      out[f] = String(v);
    }
  });
  return out;
}

function normalizeDate_(value) {
  if (!value) return '';
  if (value instanceof Date) {
    return Utilities.formatDate(value, TIMEZONE, 'yyyy-MM-dd');
  }
  var s = String(value).trim();
  var iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
  var dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (dmy) {
    return dmy[3] + '-' + pad2_(dmy[2]) + '-' + pad2_(dmy[1]);
  }
  var parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, TIMEZONE, 'yyyy-MM-dd');
  }
  return s;
}

function pad2_(n) {
  n = String(n);
  return n.length < 2 ? '0' + n : n;
}

/** Susun baris sheet mengikuti urutan header aktual di sheet. */
function recordToRow_(headers, fields, record, existingRow) {
  return headers.map(function (h, i) {
    if (fields.indexOf(h) !== -1) {
      var v = record[h];
      return v === null || v === undefined ? '' : v;
    }
    // Kolom di luar skema: pertahankan nilai lama (bila update).
    return existingRow ? existingRow[i] : '';
  });
}

/**
 * Upsert banyak record sekaligus (dipakai sinkronisasi).
 * keyFn(record) -> kunci dedupe. Record lama yang kuncinya sama
 * diperbarui (id & createdAt dipertahankan), sisanya ditambahkan
 * dalam satu batch. Mengembalikan {baru, diperbarui}.
 * mergeFn(existing, incoming) opsional: gabungkan record masuk dengan
 * record lama sebelum ditulis (mis. mempertahankan tautan PDF Drive
 * pusat dan field yang kosong di sumber, lihat mergeSk_).
 * Header skema yang belum ada di sheet ditambahkan dulu (tanpa
 * menghapus data/kolom lama) agar field baru tidak hilang diam-diam.
 */
function upsertMany_(name, records, keyFn, mergeFn) {
  var def = COLLECTIONS[name];
  var ss = getSpreadsheet_();
  var sheet = ensureSheet_(ss, def.sheet, def.fields);
  var headers = sheetHeaders_(sheet);
  var values = sheet.getDataRange().getValues();

  var rowByKey = {};
  for (var r = 1; r < values.length; r++) {
    var existing = {};
    def.fields.forEach(function (f) {
      var i = headers.indexOf(f);
      existing[f] = i === -1 ? '' : cellToValue_(f, values[r][i]);
    });
    if (!existing.id && !keyFn(existing)) continue;
    var k = keyFn(existing);
    // Bila sheet terlanjur punya duplikat berkunci sama, perbarui baris
    // pertama (yang tertua); sisanya dibersihkan fungsi pembersih
    // khusus collection itu (mis. bersihkanDuplikatSk_ untuk SK).
    if (k && !rowByKey[k]) {
      rowByKey[k] = { rowNumber: r + 1, record: existing, raw: values[r] };
    }
  }

  var now = new Date().toISOString();
  var newRows = [];
  var baru = 0;
  var diperbarui = 0;
  var seenInBatch = {};

  records.forEach(function (input) {
    var record = normalizeRecord_(name, input);
    var key = keyFn(record);
    if (!key) return;
    if (seenInBatch[key]) return; // dedupe di dalam batch sumber
    seenInBatch[key] = true;

    var found = rowByKey[key];
    if (found) {
      if (mergeFn) record = mergeFn(found.record, record);
      record.id = found.record.id || Utilities.getUuid();
      if (def.fields.indexOf('createdAt') !== -1) {
        record.createdAt = found.record.createdAt || now;
      }
      if (def.fields.indexOf('updatedAt') !== -1) record.updatedAt = now;
      sheet.getRange(found.rowNumber, 1, 1, headers.length)
        .setValues([recordToRow_(headers, def.fields, record, found.raw)]);
      diperbarui++;
    } else {
      if (!record.id) record.id = Utilities.getUuid();
      if (def.fields.indexOf('createdAt') !== -1 && !record.createdAt) {
        record.createdAt = now;
      }
      if (def.fields.indexOf('updatedAt') !== -1) record.updatedAt = now;
      newRows.push(recordToRow_(headers, def.fields, record, null));
      baru++;
    }
  });

  if (newRows.length > 0) {
    sheet.getRange(sheet.getLastRow() + 1, 1, newRows.length, headers.length)
      .setValues(newRows);
  }
  return { baru: baru, diperbarui: diperbarui };
}

/* ======================================================================
 * AUTENTIKASI — token bertanda tangan HMAC-SHA256, berlaku 12 jam
 * Format token: base64url(JSON {role, exp}) + '.' + base64url(HMAC)
 * ====================================================================== */

function login_(payload) {
  var role = String(payload.role || '').trim();
  var password = String(payload.password || '');
  var def = ROLES[role];
  if (!def) throw new Error('Peran tidak dikenal: ' + role);

  var expected = prop_(def.passwordProperty);
  if (!expected) {
    throw new Error('Kata sandi untuk peran ' + def.nama +
      ' belum diatur. Administrator perlu mengisi Script Property ' +
      def.passwordProperty + ' di proyek Apps Script.');
  }
  if (!safeEqual_(password, expected)) {
    throw new Error('Kata sandi salah untuk peran ' + def.nama + '.');
  }

  var exp = Date.now() + TOKEN_TTL_MS;
  var body = Utilities.base64EncodeWebSafe(
    JSON.stringify({ role: role, exp: exp }));
  var signature = Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(body, sessionSecret_()));
  return { token: body + '.' + signature, role: role, namaRole: def.nama };
}

/** Verifikasi token, kembalikan role. Lempar error bila tidak sah/kedaluwarsa. */
function requireAuth_(token) {
  if (!token) throw new Error('Token login diperlukan. Silakan login ulang.');
  var parts = String(token).split('.');
  if (parts.length !== 2) throw new Error('Token tidak sah. Silakan login ulang.');

  var expectedSig = Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(parts[0], sessionSecret_()));
  if (!safeEqual_(parts[1], expectedSig)) {
    throw new Error('Token tidak sah. Silakan login ulang.');
  }

  var data;
  try {
    data = JSON.parse(Utilities.newBlob(
      Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  } catch (err) {
    throw new Error('Token tidak sah. Silakan login ulang.');
  }
  if (!ROLES[data.role]) throw new Error('Token tidak sah. Silakan login ulang.');
  if (!data.exp || Date.now() > data.exp) {
    throw new Error('Sesi login kedaluwarsa. Silakan login ulang.');
  }
  return data.role;
}

function requireWrite_(role, collection) {
  var allowed = WRITE_PERMISSIONS[collection] || [];
  if (allowed.indexOf(role) === -1) {
    throw new Error('Peran ' + ROLES[role].nama +
      ' tidak berhak mengubah data ' + collection + '.');
  }
}

function safeEqual_(a, b) {
  a = String(a); b = String(b);
  var diff = a.length ^ b.length;
  var len = Math.max(a.length, b.length);
  for (var i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i % Math.max(a.length, 1)) || 0) ^
            (b.charCodeAt(i % Math.max(b.length, 1)) || 0);
  }
  return diff === 0;
}

/* ======================================================================
 * CRUD (butuh token)
 * ====================================================================== */

function validCollection_(payload) {
  var collection = String(payload.collection || '').trim();
  if (!COLLECTIONS[collection]) {
    throw new Error('Collection tidak dikenal: ' + collection +
      '. Pilihan: ' + Object.keys(COLLECTIONS).join(', '));
  }
  return collection;
}

/**
 * list: semua peran login boleh membaca semua collection.
 * payload opsional {tahun, bulan} untuk arsip per tahun di dashboard:
 * tanpa parameter = semua record (perilaku lama). bulan boleh
 * "YYYY-MM" atau angka 1-12 bila tahun diisi. Penyaringan memakai
 * tanggal acuan collection (lihat tanggalAcuan_); collection tanpa
 * tanggal (penerima, pengaturan) selalu dikembalikan utuh.
 * Catatan: arsip_sk TIDAK didedupe di sini agar admin melihat baris
 * apa adanya di spreadsheet.
 */
function saringCollection_(collection, rows, tahun, bulan) {
  if (!tahun && !bulan) return rows;
  if (collection === 'penerima' || collection === 'pengaturan') return rows;
  return rows.filter(function (r) {
    var ym = monthOf_(tanggalAcuan_(collection, r));
    if (!ym) return false;
    if (bulan) return ym === bulan;
    return parseInt(ym.substring(0, 4), 10) === tahun;
  });
}
function list_(token, payload) {
  requireAuth_(token);
  var collection = validCollection_(payload);
  var rows = readCollection_(collection);
  var tahun = parseTahun_(payload.tahun);
  var bulan = parseBulanParam_(payload.bulan, tahun);
  var hasil = saringCollection_(collection, rows, tahun, bulan);
  return { rows: hasil, total: hasil.length };
}

/**
 * adminData: SATU panggilan untuk semua menu admin (pengganti 8
 * panggilan list berurutan saat prefetch). Butuh token; semua peran
 * login boleh membaca semua collection sama seperti list, hak tulis
 * tetap ditegakkan save/delete. payload {tahun}: surat masuk,
 * distribusi, surat distribusi, dan SK disaring tahun itu; surat
 * keluar dikirim utuh (kecil, dipakai daftar Surat Siap lintas tahun);
 * pengumuman, penerima, pengaturan utuh.
 */
function adminData_(token, payload) {
  requireAuth_(token);
  payload = payload || {};
  var tahun = parseTahun_(payload.tahun) ||
    parseInt(bulanBerjalan_().substring(0, 4), 10);
  var perTahun = ['surat_masuk', 'distribusi', 'surat_distribusi', 'arsip_sk'];
  var utuh = ['surat_keluar', 'pengumuman', 'penerima', 'pengaturan'];
  var collections = {};
  perTahun.forEach(function (name) {
    collections[name] = saringCollection_(name, readCollection_(name), tahun, '');
  });
  utuh.forEach(function (name) {
    collections[name] = readCollection_(name);
  });
  return { tahun: tahun, collections: collections };
}

/**
 * save: upsert satu record.
 * payload {collection, record:{...}} — field boleh juga dikirim rata
 * di payload. id kosong -> dibuat UUID. pengaturan bersifat singleton:
 * bila id kosong dan sudah ada baris, baris pertama yang diperbarui.
 */
function save_(token, payload) {
  var role = requireAuth_(token);
  var collection = validCollection_(payload);
  requireWrite_(role, collection);

  var input = payload.record || payload.data || payload;
  // Foto hero hanya boleh diubah Super Admin, walau pengaturan umumnya
  // boleh ditulis semua peran.
  if (collection === 'pengaturan' &&
      (Object.prototype.hasOwnProperty.call(input, 'fotoHero') ||
       Object.prototype.hasOwnProperty.call(input, 'fotoInformasi')) &&
      role !== 'super_admin') {
    throw new Error('Foto hero dan foto informasi hanya dapat diubah oleh Super Admin.');
  }
  // Record pengumuman khusus foto landing juga hanya Super Admin.
  if (collection === 'pengumuman' && role !== 'super_admin' &&
      ['[FOTO_HERO_TATASURAT]', '[FOTO_INFORMASI_TATASURAT]']
        .indexOf(String(input.judul || '').trim()) !== -1) {
    throw new Error('Foto landing page hanya dapat diubah oleh Super Admin.');
  }
  var record = normalizeRecord_(collection, input);
  var def = COLLECTIONS[collection];
  var now = new Date().toISOString();

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = getSpreadsheet_();
    var sheet = ensureSheet_(ss, def.sheet, def.fields);
    var headers = sheetHeaders_(sheet);
    var values = sheet.getDataRange().getValues();
    var idCol = headers.indexOf('id');

    var foundRow = -1;
    var foundRaw = null;
    var foundExisting = null;
    for (var r = 1; r < values.length; r++) {
      var rowId = idCol === -1 ? '' : String(values[r][idCol] || '');
      var match = record.id ? rowId === record.id
        : (collection === 'pengaturan' && rowId !== '');
      if (match) {
        foundRow = r + 1;
        foundRaw = values[r];
        foundExisting = {};
        def.fields.forEach(function (f) {
          var i = headers.indexOf(f);
          foundExisting[f] = i === -1 ? '' : cellToValue_(f, values[r][i]);
        });
        break;
      }
    }

    if (foundRow !== -1) {
      // Field pengaturan yang tidak dikirim dipertahankan (mis. peran
      // lain menyimpan judul tanpa mengirim fotoHero).
      if (collection === 'pengaturan') {
        def.fields.forEach(function (f) {
          if (!Object.prototype.hasOwnProperty.call(input, f) &&
              foundExisting[f] !== '' && foundExisting[f] != null) {
            record[f] = foundExisting[f];
          }
        });
      }
      record.id = foundExisting.id || record.id || Utilities.getUuid();
      if (def.fields.indexOf('createdAt') !== -1) {
        record.createdAt = foundExisting.createdAt || record.createdAt || now;
      }
      if (def.fields.indexOf('updatedAt') !== -1) record.updatedAt = now;
      sheet.getRange(foundRow, 1, 1, headers.length)
        .setValues([recordToRow_(headers, def.fields, record, foundRaw)]);
    } else {
      if (!record.id) record.id = Utilities.getUuid();
      if (def.fields.indexOf('createdAt') !== -1 && !record.createdAt) {
        record.createdAt = now;
      }
      if (def.fields.indexOf('updatedAt') !== -1) record.updatedAt = now;
      sheet.appendRow(recordToRow_(headers, def.fields, record, null));
    }
    invalidateCollectionCache_(collection);
    invalidatePublicCache_();
    return record;
  } finally {
    lock.releaseLock();
  }
}

/** delete: payload {collection, id}. */
function delete_(token, payload) {
  var role = requireAuth_(token);
  var collection = validCollection_(payload);
  requireWrite_(role, collection);
  var id = String(payload.id || '').trim();
  if (!id) throw new Error('id record yang akan dihapus wajib diisi.');

  var def = COLLECTIONS[collection];
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = getSpreadsheet_();
    var sheet = ss.getSheetByName(def.sheet);
    if (!sheet) throw new Error('Sheet ' + def.sheet + ' belum ada.');
    var headers = sheetHeaders_(sheet);
    var idCol = headers.indexOf('id');
    var values = sheet.getDataRange().getValues();
    var judulCol = headers.indexOf('judul');
    for (var r = 1; r < values.length; r++) {
      if (String(values[r][idCol] || '') === id) {
        // Record khusus foto landing tidak boleh dihapus peran selain
        // Super Admin lewat menu pengumuman.
        if (collection === 'pengumuman' && role !== 'super_admin' && judulCol !== -1 &&
            ['[FOTO_HERO_TATASURAT]', '[FOTO_INFORMASI_TATASURAT]']
              .indexOf(String(values[r][judulCol] || '').trim()) !== -1) {
          throw new Error('Foto landing page hanya dapat diubah oleh Super Admin.');
        }
        sheet.deleteRow(r + 1);
        invalidateCollectionCache_(collection);
        invalidatePublicCache_();
        return { deleted: true, id: id, collection: collection };
      }
    }
    throw new Error('Record dengan id ' + id + ' tidak ditemukan di ' +
      collection + '.');
  } finally {
    lock.releaseLock();
  }
}

/* ======================================================================
 * UPLOAD FILE KE DRIVE (butuh token)
 * payload {nama, mime, base64, kategori}
 * - kategori "sk": subfolder SK, file anyone-with-link (view) agar PDF
 *   bisa dibuka publik dari halaman arsip.
 * - kategori "foto_distribusi": subfolder Foto Distribusi, tetap privat.
 * - kategori "foto_hero": subfolder Foto Hero, anyone-with-link (view),
 *   hanya Super Admin (foto hero landing page).
 * - kategori lain: subfolder sesuai nama kategori, tetap privat.
 * ====================================================================== */

function uploadFile_(token, payload) {
  var role = requireAuth_(token);
  var kategori = String(payload.kategori || 'lampiran').trim().toLowerCase();
  var allowed = UPLOAD_PERMISSIONS[kategori];
  if (allowed && allowed.indexOf(role) === -1) {
    throw new Error('Peran ' + ROLES[role].nama +
      ' tidak berhak mengunggah file kategori ' + kategori + '.');
  }

  var nama = String(payload.nama || 'file').trim() || 'file';
  var mime = String(payload.mime || 'application/octet-stream').trim();
  var base64 = String(payload.base64 || '');
  // Terima juga format data URL: data:<mime>;base64,....
  var comma = base64.indexOf(',');
  if (base64.indexOf('data:') === 0 && comma !== -1) {
    base64 = base64.substring(comma + 1);
  }
  if (!base64) throw new Error('Isi file (base64) kosong.');
  if (base64.length > MAX_UPLOAD_BASE64_CHARS) {
    throw new Error('File terlalu besar (maksimal sekitar 10 MB).');
  }

  var folder;
  try {
    folder = DriveApp.getFolderById(driveFolderId_());
  } catch (errDrive) {
    throw new Error('Backend belum bisa mengakses Google Drive. ' +
      'Buka editor Apps Script, jalankan fungsi setup() sekali dan ' +
      'izinkan akses Drive (Review permissions > Allow), lalu ' +
      'Deploy > Manage deployments > Edit > New version > Deploy.');
  }
  var subfolderName = kategori === 'sk' ? 'SK'
    : kategori === 'foto_distribusi' ? 'Foto Distribusi'
    : kategori === 'tanda_tangan_distribusi' ? 'Tanda Tangan Distribusi'
    : kategori === 'foto_hero' ? 'Foto Hero'
    : kategori === 'informasi' ? 'Informasi Terbaru'
    : kategori === 'lampiran' ? 'Lampiran Surat'
    : sanitizeFolderName_(kategori);
  var subfolder = getOrCreateSubfolder_(folder, subfolderName);

  var bytes = Utilities.base64Decode(base64);
  var blob = Utilities.newBlob(bytes, mime, nama);
  var file = subfolder.createFile(blob);

  var peringatanBerbagi = '';
  if (kategori === 'sk' || kategori === 'foto_hero' || kategori === 'informasi') {
    // PDF SK, foto hero, dan berkas Informasi Terbaru untuk publik.
    // Kategori lain (foto distribusi, lampiran) tetap privat.
    // Berkas SUDAH tersimpan di folder pusat pada titik ini; penolakan
    // berbagi publik (kebijakan domain kampus sering melarang
    // anyone-with-link) tidak boleh menggagalkan seluruh simpan —
    // berkas tetap mewarisi berbagi folder pusatnya.
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (errBerbagi) {
      peringatanBerbagi = 'Berkas tersimpan di Drive, tetapi berbagi ' +
        'publiknya ditolak kebijakan domain; tautan mengikuti ' +
        'pengaturan folder pusat.';
    }
  }

  return { fileId: file.getId(), url: file.getUrl(), kategori: kategori,
    ukuranBerkas: file.getSize(), peringatanBerbagi: peringatanBerbagi };
}

function getOrCreateSubfolder_(parent, name) {
  var it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

function sanitizeFolderName_(name) {
  var clean = String(name).replace(/[\\\/:*?"<>|]/g, ' ').trim();
  if (!clean) return 'Lainnya';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/* ======================================================================
 * DATA PUBLIK (tanpa login) + PENGARSIPAN PER TAHUN
 *
 * payload publicData {tahun, bulan} — keduanya opsional:
 *   - Tanpa tahun & bulan (frontend lama): perilaku persis seperti
 *     sebelumnya. Riwayat/distribusi bulan berjalan, arsipSk semua
 *     tahun, statistik total semua tahun.
 *   - Dengan bulan "YYYY-MM" saja (frontend lama): riwayat bulan itu,
 *     statistik & arsipSk tetap total semua tahun seperti sebelumnya.
 *   - Dengan tahun (mis. {tahun: 2026} atau {tahun: "2026", bulan: 12}
 *     atau {tahun: 2026, bulan: "2026-12"}): mode arsip per tahun.
 *     statistik = total tahun terpilih, arsipSk hanya tahun terpilih,
 *     riwayat/distribusi bulan terpilih di tahun itu. Bulan yang
 *     tahunnya tidak cocok diselaraskan ke tahun terpilih. Tahun tanpa
 *     bulan: bulan berjalan bila tahun berjalan, selain itu bulan
 *     terakhir yang ada datanya di tahun itu (Desember bila kosong).
 * Tahun berjalan selalu tampil bawaan; tahun lalu (mis. rekap 2026
 * saat sudah 2027) tetap bisa diminta lewat parameter tahun, dan
 * daftarTahun/rekapSemuaTahun memberi tahu tahun apa saja yang ada.
 * Data lama tidak pernah dihapus/dipindah oleh pengarsipan ini —
 * tahun hanya penyaring bacaan, bukan pemindahan sheet.
 *
 * Tanggal acuan pengelompokan tahun/bulan (konsisten di semua tempat):
 *   surat masuk tanggalTerima (cadangan tanggalSurat),
 *   surat keluar tanggalSurat (cadangan tanggalKirim),
 *   distribusi tanggal, SK tanggalSk.
 * Record tanpa tanggal valid tidak masuk rekap tahun mana pun, tetapi
 * tetap terhitung di statistikSemua.
 *
 * Surat bersifat Rahasia dimasking: perihal & pengirim/tujuan menjadi
 * "Surat rahasia" dan lampiran disembunyikan. Arsip SK didedupe saat
 * dibaca (kunciSk_) agar duplikat lama di sheet tidak menggandakan
 * tampilan/statistik; baris dengan PDF Drive pusat yang dipertahankan.
 * ====================================================================== */

var NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];

/** Tahun valid 2000-2100 dari angka/teks, selain itu 0 (= tidak diminta). */
function parseTahun_(value) {
  var n = parseInt(String(value === null || value === undefined ? '' : value).trim(), 10);
  return (n >= 2000 && n <= 2100) ? n : 0;
}

/**
 * Normalisasi parameter bulan menjadi "YYYY-MM" atau ''.
 * Menerima "YYYY-MM" dan angka/teks 1-12 (perlu tahun untuk yang ini).
 */
function parseBulanParam_(value, tahun) {
  var s = String(value === null || value === undefined ? '' : value).trim();
  var ym = s.match(/^(\d{4})-(\d{1,2})$/);
  if (ym) {
    var m = parseInt(ym[2], 10);
    if (m >= 1 && m <= 12) return ym[1] + '-' + pad2_(m);
    return '';
  }
  if (/^\d{1,2}$/.test(s) && tahun) {
    var mm = parseInt(s, 10);
    if (mm >= 1 && mm <= 12) return tahun + '-' + pad2_(mm);
  }
  return '';
}

function bulanBerjalan_() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM');
}

/** Tanggal acuan satu record untuk pengelompokan bulan/tahun. */
function tanggalAcuan_(collection, record) {
  switch (collection) {
    case 'surat_masuk': return record.tanggalTerima || record.tanggalSurat || '';
    case 'surat_keluar': return record.tanggalSurat || record.tanggalKirim || '';
    case 'surat_distribusi': return record.tanggalSurat || '';
    case 'distribusi': return record.tanggal || '';
    case 'arsip_sk': return record.tanggalSk || '';
    case 'pengumuman': return record.tanggal || '';
    default: return '';
  }
}

/* Daftar foto hero tersimpan sebagai JSON di pengaturan.fotoHero:
   [{url, keterangan}, ...] maks. 8, hanya URL https. */
function parseFotoHero_(v) {
  var list = v;
  if (typeof v === 'string') {
    try { list = JSON.parse(v || '[]'); } catch (e) { list = []; }
  }
  if (!Array.isArray(list)) return [];
  return list.map(function (x) {
    return typeof x === 'string'
      ? { url: x, keterangan: '' }
      : { url: String((x && x.url) || ''), keterangan: String((x && x.keterangan) || '') };
  }).filter(function (x) { return /^https:\/\//.test(x.url); }).slice(0, 8);
}

/* Foto informasi landing (satu foto di atas footer) tersimpan sebagai
   JSON di pengaturan.fotoInformasi: {url, keterangan}, hanya https. */
function parseFotoInformasi_(v) {
  var x = v;
  if (typeof v === 'string') {
    if (!v.trim()) return null;
    try { x = JSON.parse(v); } catch (e) { x = v; }
  }
  if (Array.isArray(x)) x = x[0];
  if (typeof x === 'string') x = { url: x, keterangan: '' };
  var url = String((x && x.url) || '').trim();
  if (!/^https:\/\//.test(url)) return null;
  return { url: url, keterangan: String((x && x.keterangan) || '') };
}

function publicDataFresh_(payload) {
  payload = payload || {};
  var tahunDiminta = parseTahun_(payload.tahun);
  var bulanDiminta = parseBulanParam_(payload.bulan, tahunDiminta);
  var bulanDistribusiDiminta = parseBulanParam_(payload.bulanDistribusi, tahunDiminta);
  var bulanIni = bulanBerjalan_();
  var tahunBerjalan = parseInt(bulanIni.substring(0, 4), 10);
  var tahun = tahunDiminta ||
    (bulanDiminta ? parseInt(bulanDiminta.substring(0, 4), 10) : tahunBerjalan);

  var semuaSuratMasuk = readCollection_('surat_masuk');
  var semuaSuratKeluar = readCollection_('surat_keluar');
  var semuaDistribusi = readCollection_('distribusi');
  // SK unik saja: duplikat lama di sheet tidak menggandakan publik.
  var semuaSk = dedupeSk_(readCollection_('arsip_sk'));

  /* ---- Rekap per bulan & per tahun dari seluruh data ---- */
  var ringkasanBulan = {}; // "YYYY-MM" -> {masuk, keluar, distribusi, sk}
  var perTahun = {};       // 2026 -> {suratMasuk, suratKeluar, distribusi, sk}
  function catat_(ym, kunciBulan, kunciTahun) {
    if (!/^\d{4}-\d{2}$/.test(ym)) return;
    if (!ringkasanBulan[ym]) {
      ringkasanBulan[ym] = { masuk: 0, keluar: 0, distribusi: 0, sk: 0 };
    }
    ringkasanBulan[ym][kunciBulan]++;
    var th = parseInt(ym.substring(0, 4), 10);
    if (!perTahun[th]) {
      perTahun[th] = { suratMasuk: 0, suratKeluar: 0, distribusi: 0, sk: 0 };
    }
    perTahun[th][kunciTahun]++;
  }
  semuaSuratMasuk.forEach(function (r) {
    catat_(monthOf_(tanggalAcuan_('surat_masuk', r)), 'masuk', 'suratMasuk');
  });
  semuaSuratKeluar.forEach(function (r) {
    catat_(monthOf_(tanggalAcuan_('surat_keluar', r)), 'keluar', 'suratKeluar');
  });
  semuaDistribusi.forEach(function (r) {
    catat_(monthOf_(tanggalAcuan_('distribusi', r)), 'distribusi', 'distribusi');
  });
  semuaSk.forEach(function (r) {
    catat_(monthOf_(tanggalAcuan_('arsip_sk', r)), 'sk', 'sk');
  });
  if (!perTahun[tahunBerjalan]) {
    perTahun[tahunBerjalan] = { suratMasuk: 0, suratKeluar: 0, distribusi: 0, sk: 0 };
  }
  if (!perTahun[tahun]) {
    perTahun[tahun] = { suratMasuk: 0, suratKeluar: 0, distribusi: 0, sk: 0 };
  }

  var daftarTahun = Object.keys(perTahun)
    .map(function (th) { return parseInt(th, 10); })
    .sort(function (a, b) { return b - a; });
  var rekapSemuaTahun = daftarTahun.map(function (th) {
    var t = perTahun[th];
    return {
      tahun: th,
      suratMasuk: t.suratMasuk,
      suratKeluar: t.suratKeluar,
      distribusi: t.distribusi,
      sk: t.sk
    };
  });

  /* ---- Bulan terpilih ---- */
  var bulan = bulanDiminta;
  if (bulan && tahunDiminta &&
      parseInt(bulan.substring(0, 4), 10) !== tahun) {
    bulan = tahun + '-' + bulan.substring(5, 7);
  }
  if (!bulan) {
    if (tahun === tahunBerjalan) {
      bulan = bulanIni;
    } else {
      // Tahun arsip: tampilkan bulan terakhir yang ada datanya.
      var bulanBerdata = Object.keys(ringkasanBulan)
        .filter(function (ym) {
          return parseInt(ym.substring(0, 4), 10) === tahun;
        })
        .sort();
      bulan = bulanBerdata.length > 0
        ? bulanBerdata[bulanBerdata.length - 1]
        : tahun + '-12';
    }
  }

  /* ---- Galeri 12 bulan + rekap tahun terpilih ---- */
  var galeriBulan = [];
  for (var i = 1; i <= 12; i++) {
    var ymGaleri = tahun + '-' + pad2_(i);
    var g = ringkasanBulan[ymGaleri] ||
      { masuk: 0, keluar: 0, distribusi: 0, sk: 0 };
    galeriBulan.push({
      bulan: ymGaleri,
      nomorBulan: i,
      namaBulan: NAMA_BULAN[i - 1],
      masuk: g.masuk,
      keluar: g.keluar,
      distribusi: g.distribusi,
      sk: g.sk
    });
  }
  var totalTahun = perTahun[tahun];
  var rekapTahun = {
    tahun: tahun,
    suratMasuk: totalTahun.suratMasuk,
    suratKeluar: totalTahun.suratKeluar,
    distribusi: totalTahun.distribusi,
    sk: totalTahun.sk,
    total: {
      suratMasuk: totalTahun.suratMasuk,
      suratKeluar: totalTahun.suratKeluar,
      distribusi: totalTahun.distribusi,
      sk: totalTahun.sk
    },
    perBulan: galeriBulan
  };

  /* ---- Statistik: mode per tahun vs perilaku lama ---- */
  var statistikSemua = {
    suratMasuk: semuaSuratMasuk.length,
    suratKeluar: semuaSuratKeluar.length,
    distribusi: semuaDistribusi.length,
    sk: semuaSk.length
  };
  var statistikTahun = {
    tahun: tahun,
    suratMasuk: totalTahun.suratMasuk,
    suratKeluar: totalTahun.suratKeluar,
    distribusi: totalTahun.distribusi,
    sk: totalTahun.sk
  };
  // Tanpa parameter tahun, statistik tetap total semua tahun persis
  // seperti frontend lama mengharapkannya.
  var statistik = tahunDiminta
    ? {
        suratMasuk: statistikTahun.suratMasuk,
        suratKeluar: statistikTahun.suratKeluar,
        distribusi: statistikTahun.distribusi,
        sk: statistikTahun.sk
      }
    : statistikSemua;

  /* ---- Riwayat bulan terpilih & arsip SK ---- */
  var suratMasuk = semuaSuratMasuk
    .filter(function (r) {
      return monthOf_(tanggalAcuan_('surat_masuk', r)) === bulan;
    })
    .map(maskRahasia_)
    .sort(byDateDesc_('tanggalTerima', 'tanggalSurat'));

  var suratKeluar = semuaSuratKeluar
    .filter(function (r) {
      return monthOf_(tanggalAcuan_('surat_keluar', r)) === bulan;
    })
    .map(maskRahasia_)
    .sort(byDateDesc_('tanggalSurat', 'tanggalKirim'));

  var bulanDistribusi = (bulanDistribusiDiminta &&
      parseInt(bulanDistribusiDiminta.substring(0, 4), 10) === tahun)
    ? bulanDistribusiDiminta : bulan;
  var distribusi = semuaDistribusi
    .filter(function (r) {
      return monthOf_(tanggalAcuan_('distribusi', r)) === bulanDistribusi;
    })
    .sort(byDateDesc_('tanggal'));

  // Semua tahun: frontend menyaring per tahun terpilih dan menyediakan
  // pilihan "Semua tahun"; jumlah SK kecil sehingga tetap ringan.
  var arsipSk = semuaSk.slice().sort(byDateDesc_('tanggalSk'));

  var pengumuman = readCollection_('pengumuman')
    .filter(function (r) { return r.aktif === true; })
    .sort(byDateDesc_('tanggal'));

  var pengaturanRows = readCollection_('pengaturan');
  var pengaturan = pengaturanRows.length > 0
    ? {
        judul: pengaturanRows[0].judul || DEFAULT_PENGATURAN.judul,
        subjudul: pengaturanRows[0].subjudul || DEFAULT_PENGATURAN.subjudul,
        fotoHero: parseFotoHero_(pengaturanRows[0].fotoHero),
        fotoInformasi: parseFotoInformasi_(pengaturanRows[0].fotoInformasi)
      }
    : { judul: DEFAULT_PENGATURAN.judul, subjudul: DEFAULT_PENGATURAN.subjudul,
        fotoHero: [], fotoInformasi: null };

  return {
    bulan: bulan,
    tahun: tahun,
    tahunBerjalan: tahunBerjalan,
    daftarTahun: daftarTahun,
    ringkasanBulan: ringkasanBulan,
    galeriBulan: galeriBulan,
    rekapTahun: rekapTahun,
    rekapTahunan: {
      tahun: tahun,
      totalMasuk: totalTahun.suratMasuk,
      totalKeluar: totalTahun.suratKeluar,
      totalDistribusi: totalTahun.distribusi,
      totalSk: totalTahun.sk,
      perBulan: galeriBulan
    },
    rekapSemuaTahun: rekapSemuaTahun,
    pengaturan: pengaturan,
    statistik: statistik,
    statistikTahun: statistikTahun,
    statistikSemua: statistikSemua,
    statistikTotal: statistikSemua,
    suratMasuk: suratMasuk,
    suratKeluar: suratKeluar,
    distribusi: distribusi,
    arsipSk: arsipSk,
    pengumuman: pengumuman,
    sinkronisasi: readSinkronisasi_()
  };
}

/**
 * Rekap tahunan ringan (tanpa riwayat): total + rincian 12 bulan
 * tahun terpilih, daftar tahun, dan rekap semua tahun. payload
 * {tahun} opsional; kosong = tahun berjalan. Memakai cache
 * publicData yang sama.
 */
function rekapTahun_(payload) {
  var tahun = parseTahun_(payload && payload.tahun) ||
    parseInt(bulanBerjalan_().substring(0, 4), 10);
  var data = publicData_({ tahun: tahun });
  return {
    tahun: data.tahun,
    tahunBerjalan: data.tahunBerjalan,
    daftarTahun: data.daftarTahun,
    statistik: data.statistik,
    statistikSemua: data.statistikSemua,
    statistikTotal: data.statistikTotal,
    galeriBulan: data.galeriBulan,
    rekapTahun: data.rekapTahun,
    rekapTahunan: data.rekapTahunan,
    rekapSemuaTahun: data.rekapSemuaTahun,
    sinkronisasi: data.sinkronisasi
  };
}

/* Cache data publik di CacheService (dipecah <90 KB per entri) agar
   landing page tidak membaca seluruh spreadsheet pada setiap kunjungan.
   TTL 3600 detik; save/delete menaikkan versi cache sehingga data baru
   langsung tampil. Kunci cache memuat tahun+bulan yang diminta agar
   arsip tahun lalu tidak tertukar dengan tahun berjalan. Frontend lama
   tetap kompatibel (bentuk data lama dipertahankan, field per tahun
   hanya tambahan; field internal id/createdAt/updatedAt tidak dikirim). */
function publicCacheVersion_() {
  try { return CacheService.getScriptCache().get('publikVer') || '0'; }
  catch (e) { return '0'; }
}
function invalidatePublicCache_() {
  try { CacheService.getScriptCache().put('publikVer', String(Date.now()), 21600); } catch (e) {}
}
function pickFields_(rows, fields) {
  return rows.map(function (r) {
    var o = {};
    fields.forEach(function (f) { o[f] = r[f] === undefined ? '' : r[f]; });
    return o;
  });
}
function publicData_(payload) {
  payload = payload || {};
  var tahunDiminta = parseTahun_(payload.tahun);
  var bulanDiminta = parseBulanParam_(payload.bulan, tahunDiminta);
  var bulanDistribusiDiminta = parseBulanParam_(payload.bulanDistribusi, tahunDiminta);
  var cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) {}
  var kunci = 'publik_' + publicCacheVersion_() + '_' +
    (tahunDiminta || 'semua') + '_' + (bulanDiminta || 'bawaan') +
    '_' + (bulanDistribusiDiminta || 'bawaan');
  if (cache) {
    try {
      var meta = cache.get(kunci + '_meta');
      if (meta) {
        var n = parseInt(meta, 10), bagian = [];
        for (var i = 0; i < n; i++) {
          var potong = cache.get(kunci + '_' + i);
          if (potong === null) { bagian = null; break; }
          bagian.push(potong);
        }
        if (bagian) return JSON.parse(bagian.join(''));
      }
    } catch (e) { /* cache gagal: lanjut baca spreadsheet */ }
  }
  var data = publicDataFresh_({ tahun: tahunDiminta, bulan: bulanDiminta, bulanDistribusi: bulanDistribusiDiminta });
  data.suratMasuk = pickFields_(data.suratMasuk,
    ['nomorSurat', 'tanggalSurat', 'tanggalTerima', 'pengirim', 'perihal', 'ditujukan', 'status', 'sifat', 'lampiranUrl']);
  data.suratKeluar = pickFields_(data.suratKeluar,
    ['nomorSurat', 'tanggalSurat', 'tanggalKirim', 'tujuan', 'perihal', 'status', 'sifat', 'lampiranUrl']);
  data.distribusi = pickFields_(data.distribusi,
    ['nomorSurat', 'judulSurat', 'tanggal', 'namaPenerima', 'jabatan', 'instansiPenerima', 'status', 'lampiranUrl']);
  data.arsipSk = pickFields_(data.arsipSk,
    ['nomorSk', 'tanggalSk', 'judul', 'kategori', 'penandatangan', 'pdfUrl', 'ukuranBerkas']);
  data.pengumuman = pickFields_(data.pengumuman,
    ['judul', 'isi', 'tanggal', 'kategoriInfo', 'berkasUrl', 'namaBerkas', 'ukuranBerkas']);
  if (cache) {
    try {
      var teks = JSON.stringify(data), ukuran = 80000, jumlah = Math.ceil(teks.length / ukuran), peta = {};
      for (var j = 0; j < jumlah; j++) peta[kunci + '_' + j] = teks.substring(j * ukuran, (j + 1) * ukuran);
      peta[kunci + '_meta'] = String(jumlah);
      cache.putAll(peta, 3600);
    } catch (e) { /* abaikan */ }
  }
  return data;
}

function monthOf_(dateStr) {
  var s = normalizeDate_(dateStr);
  return /^\d{4}-\d{2}/.test(s) ? s.substring(0, 7) : '';
}

function maskRahasia_(record) {
  var sifat = String(record.sifat || '').trim().toLowerCase();
  if (sifat !== 'rahasia') return record;
  var copy = {};
  Object.keys(record).forEach(function (k) { copy[k] = record[k]; });
  copy.perihal = 'Surat rahasia';
  if ('pengirim' in copy) copy.pengirim = 'Surat rahasia';
  if ('tujuan' in copy) copy.tujuan = 'Surat rahasia';
  if ('lampiranUrl' in copy) copy.lampiranUrl = '';
  return copy;
}

function byDateDesc_(primaryField, fallbackField) {
  return function (a, b) {
    var da = String(a[primaryField] || (fallbackField ? a[fallbackField] : '') || '');
    var db = String(b[primaryField] || (fallbackField ? b[fallbackField] : '') || '');
    return db.localeCompare(da);
  };
}

/** Status sinkronisasi terakhir: {surat, distribusi, sk} masing-masing
 *  {waktu, keterangan} atau null bila belum pernah sinkron. */
function readSinkronisasi_() {
  var result = { surat: null, distribusi: null, sk: null };
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(SINKRON_SHEET);
  if (!sheet) return result;
  var rows = readSheetAsObjects_(sheet, SINKRON_FIELDS);
  rows.forEach(function (row) {
    var kunci = String(row.kunci || '').trim();
    if (kunci in result) {
      result[kunci] = {
        waktu: String(row.waktu || ''),
        keterangan: String(row.keterangan || '')
      };
    }
  });
  return result;
}

/** Catat status sinkronisasi terakhir untuk satu kunci (surat/distribusi/sk). */
function catatSinkron(kunci, keterangan) {
  var petaCollection = {
    surat: ['surat_masuk', 'surat_keluar'],
    distribusi: ['distribusi', 'surat_distribusi'],
    sk: ['arsip_sk']
  };
  (petaCollection[kunci] || []).forEach(invalidateCollectionCache_);
  invalidatePublicCache_();
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(SINKRON_SHEET) ||
    ensureSheet_(ss, SINKRON_SHEET, SINKRON_FIELDS);
  var headers = sheetHeaders_(sheet);
  var kunciCol = headers.indexOf('kunci');
  var values = sheet.getDataRange().getValues();
  var row = recordToRow_(headers, SINKRON_FIELDS, {
    kunci: kunci,
    waktu: new Date().toISOString(),
    keterangan: String(keterangan || '')
  }, null);
  for (var r = 1; r < values.length; r++) {
    if (String(values[r][kunciCol] || '') === kunci) {
      sheet.getRange(r + 1, 1, 1, headers.length).setValues([row]);
      return;
    }
  }
  sheet.appendRow(row);
}

/* ======================================================================
 * SETUP & TRIGGER — dijalankan manual dari editor Apps Script
 * ====================================================================== */

/**
 * Jalankan SEKALI setelah menempel kode & mengisi Script Properties.
 * Membuat semua sheet + header, mengisi pengaturan bawaan bila kosong,
 * memeriksa akses folder Drive, dan melaporkan Script Properties mana
 * yang belum diatur (tanpa menampilkan isinya). Fungsi ini juga yang
 * memicu dialog otorisasi Google pertama kali.
 */
function setup() {
  ensureSheets();

  if (readCollection_('pengaturan').length === 0) {
    var sheet = getSpreadsheet_().getSheetByName(COLLECTIONS.pengaturan.sheet);
    var headers = sheetHeaders_(sheet);
    sheet.appendRow(recordToRow_(headers, COLLECTIONS.pengaturan.fields, {
      id: Utilities.getUuid(),
      judul: DEFAULT_PENGATURAN.judul,
      subjudul: DEFAULT_PENGATURAN.subjudul,
      updatedAt: new Date().toISOString()
    }, null));
  }

  var folderName = '';
  try {
    folderName = DriveApp.getFolderById(driveFolderId_()).getName();
  } catch (err) {
    folderName = '(tidak bisa diakses: ' + err.message + ')';
  }

  var missingPasswords = ALL_ROLES.filter(function (role) {
    return !prop_(ROLES[role].passwordProperty);
  }).map(function (role) { return ROLES[role].passwordProperty; });

  var summary = {
    spreadsheet: getSpreadsheet_().getName(),
    spreadsheetId: spreadsheetId_(),
    folderDrive: folderName,
    driveFolderId: driveFolderId_(),
    distribusiSpreadsheetId: distribusiSpreadsheetId_(),
    scriptPropertiesBelumDiatur: missingPasswords,
    sessionSecret: prop_('SESSION_SECRET')
      ? 'sudah diatur'
      : 'belum diatur (akan dibuat otomatis saat login pertama)'
  };
  Logger.log('Setup TataSurat selesai: ' + JSON.stringify(summary, null, 2));
  if (missingPasswords.length > 0) {
    Logger.log('PERHATIAN: isi Script Properties berikut agar login bisa ' +
      'dipakai: ' + missingPasswords.join(', '));
  }
  Logger.log('Langkah berikutnya: Deploy > New deployment > Web app, ' +
    'lalu jalankan buatTriggerHarian() untuk sinkronisasi otomatis.');
  return summary;
}

/**
 * Buat trigger harian sinkronisasi sekitar jam 06.00 WIB
 * (zona waktu proyek Asia/Jakarta): surat 06.00, distribusi 06.20,
 * SK 06.40. Trigger lama untuk ketiga fungsi ini diganti.
 */
function buatTriggerHarian() {
  var jobs = [
    { fn: 'sinkronSuratBase44', hour: 6, minute: 0 },
    { fn: 'sinkronDistribusiSheet', hour: 6, minute: 20 },
    { fn: 'sinkronSkBase44', hour: 6, minute: 40 }
  ];
  var names = jobs.map(function (j) { return j.fn; });
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (names.indexOf(trigger.getHandlerFunction()) !== -1) {
      ScriptApp.deleteTrigger(trigger);
    }
  });
  jobs.forEach(function (job) {
    ScriptApp.newTrigger(job.fn)
      .timeBased()
      .everyDays(1)
      .atHour(job.hour)
      .nearMinute(job.minute)
      .create();
  });
  Logger.log('Trigger harian dibuat: ' + jobs.map(function (j) {
    return j.fn + ' ~' + pad2_(j.hour) + '.' + pad2_(j.minute) + ' WIB';
  }).join(', '));
}

/**
 * Sinkronisasi otomatis tiap 1 menit (batas minimum trigger Apps Script).
 * Menarik surat (Base44), distribusi (spreadsheet sumber), dan SK+PDF
 * (Base44/Drive) ke spreadsheet pusat, lalu mengosongkan cache publik
 * sehingga landing page yang polling tiap 60 detik langsung menampilkan
 * data terbaru. Kunci mencegah tumpang tindih bila satu putaran >1 menit.
 * Catatan kuota: trigger 1 menit memakai kuota runtime Apps Script jauh
 * lebih cepat; bila kuota habis, kembali ke buatTriggerHarian().
 */
function sinkronSemua1Menit() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) { Logger.log('Sinkronisasi sebelumnya masih berjalan, lewati.'); return; }
  try {
    try { sinkronSuratBase44(); } catch (e) { Logger.log('surat: ' + e); }
    try { sinkronDistribusiSheet(); } catch (e) { Logger.log('distribusi: ' + e); }
    try { sinkronSkBase44(); } catch (e) { Logger.log('SK: ' + e); }
    invalidatePublicCache_();
  } finally { lock.releaseLock(); }
}
function buatTriggerSinkronisasi1Menit() {
  var ganti = ['sinkronSemua1Menit', 'sinkronSuratBase44', 'sinkronDistribusiSheet', 'sinkronSkBase44'];
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (ganti.indexOf(trigger.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger('sinkronSemua1Menit').timeBased().everyMinutes(1).create();
  Logger.log('Trigger sinkronisasi tiap 1 menit dibuat (menggantikan trigger harian).');
}

/* ======================================================================
 * SINKRONISASI BASE44
 * Pola umum API publik Base44:
 *   GET https://<app>.base44.app/api/entities/<Entitas>?limit=..&skip=..
 * Kegagalan dicatat di log + sheet Sinkronisasi, tidak melempar error
 * agar trigger lain tetap berjalan.
 * ====================================================================== */

function fetchBase44Entities_(appUrl, entity) {
  var pageSize = 500;
  var all = [];
  var firstIdSeen = {};
  for (var page = 0; page < 50; page++) {
    var url = appUrl + '/api/entities/' + encodeURIComponent(entity) +
      '?limit=' + pageSize + '&skip=' + (page * pageSize);
    var response = UrlFetchApp.fetch(url, {
      method: 'get',
      muteHttpExceptions: true,
      headers: { Accept: 'application/json' }
    });
    var code = response.getResponseCode();
    if (code !== 200) {
      throw new Error('Base44 menjawab HTTP ' + code + ' untuk entitas ' +
        entity + ' (' + url + ').');
    }
    var parsed = JSON.parse(response.getContentText());
    var items = Array.isArray(parsed) ? parsed
      : parsed.data || parsed.items || parsed.results || [];
    if (!Array.isArray(items) || items.length === 0) break;

    // Jaga-jaga bila API mengabaikan skip: halaman yang sama tidak diulang.
    var firstId = String(items[0].id || items[0]._id || '');
    if (firstId && firstIdSeen[firstId]) break;
    if (firstId) firstIdSeen[firstId] = true;

    all = all.concat(items);
    if (items.length < pageSize) break;
  }
  return all;
}

/** Ambil field pertama yang ada dari daftar alias nama field sumber. */
function pick_(obj, aliases) {
  for (var i = 0; i < aliases.length; i++) {
    var v = obj[aliases[i]];
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      return String(v).trim();
    }
  }
  return '';
}

function kapitalAwal_(v) {
  v = String(v || '').trim().toLowerCase();
  return v ? v.charAt(0).toUpperCase() + v.slice(1) : '';
}

function statusSuratMasuk_(item) {
  if (pick_(item, ['status_arsip']) === 'diarsipkan') return 'Diarsipkan';
  var d = pick_(item, ['status_distribusi', 'status']);
  if (d === 'sudah_didistribusi') return 'Selesai';
  if (d === 'sedang_diproses') return 'Diproses';
  if (d === 'belum_didistribusi') return 'Diterima';
  return d || 'Diterima';
}

function mapSuratMasukBase44_(item) {
  return {
    nomorSurat: pick_(item, ['nomorSurat', 'nomor_surat', 'nomor', 'no_surat', 'noSurat']),
    tanggalSurat: pick_(item, ['tanggalSurat', 'tanggal_surat', 'tanggal']),
    tanggalTerima: pick_(item, ['tanggalTerima', 'tanggal_terima', 'tgl_terima']),
    pengirim: pick_(item, ['pengirim', 'dari', 'instansi_pengirim', 'asal']),
    perihal: pick_(item, ['perihal', 'judul', 'isi_ringkas', 'isiRingkas']),
    ditujukan: pick_(item, ['ditujukan_kepada', 'ditujukan', 'kepada', 'tujuan', 'disposisi']),
    status: statusSuratMasuk_(item),
    sifat: kapitalAwal_(pick_(item, ['sifat', 'klasifikasi'])) || 'Biasa',
    lampiranUrl: pick_(item, ['file_surat', 'lampiranUrl', 'lampiran_url', 'file_url', 'url_lampiran', 'lampiran'])
  };
}

function mapSuratKeluarBase44_(item) {
  return {
    nomorSurat: pick_(item, ['nomorSurat', 'nomor_surat', 'nomor', 'no_surat', 'noSurat']),
    tanggalSurat: pick_(item, ['tanggalSurat', 'tanggal_surat', 'tanggal']),
    tanggalKirim: pick_(item, ['tanggalKirim', 'tanggal_kirim', 'tgl_kirim']),
    tujuan: pick_(item, ['tujuan', 'kepada', 'ditujukan', 'instansi_tujuan']),
    perihal: pick_(item, ['perihal', 'judul', 'isi_ringkas', 'isiRingkas']),
    status: pick_(item, ['status_arsip']) === 'diarsipkan'
      ? 'Diarsipkan' : (pick_(item, ['status']) || 'Terkirim'),
    sifat: kapitalAwal_(pick_(item, ['sifat', 'klasifikasi'])) || 'Biasa',
    lampiranUrl: pick_(item, ['file_surat', 'lampiranUrl', 'lampiran_url', 'file_url', 'url_lampiran', 'lampiran'])
  };
}

function kunciSurat_(record) {
  var nomor = String(record.nomorSurat || '').trim().toLowerCase();
  // Nomor murni angka: "096" dan "96" adalah surat yang sama.
  if (/^\d+$/.test(nomor)) nomor = String(parseInt(nomor, 10));
  var tanggal = normalizeDate_(record.tanggalSurat || '');
  if (!nomor && !tanggal) return '';
  return nomor + '|' + tanggal;
}

/**
 * Sinkron surat masuk/keluar dari Base44 agendasurat2026.
 * Dedupe berdasarkan nomorSurat + tanggalSurat (upsert).
 * Nama entitas WAJIB diisi dulu di konstanta BASE44_SURAT_ENTITY*
 * di atas file ini — lihat komentar di sana.
 */
function sinkronSuratBase44() {
  try {
    if (!BASE44_SURAT_ENTITY && !BASE44_SURAT_ENTITY_MASUK &&
        !BASE44_SURAT_ENTITY_KELUAR) {
      var pesan = 'Belum dikonfigurasi: isi BASE44_SURAT_ENTITY (atau ' +
        'BASE44_SURAT_ENTITY_MASUK/KELUAR) di Code.gs dengan nama entitas ' +
        'surat dari aplikasi agendasurat2026, lalu deploy ulang.';
      Logger.log('sinkronSuratBase44: ' + pesan);
      catatSinkron('surat', pesan);
      return { ok: false, error: pesan };
    }

    var masuk = [];
    var keluar = [];

    if (BASE44_SURAT_ENTITY) {
      var items = fetchBase44Entities_(BASE44_SURAT_APP_URL, BASE44_SURAT_ENTITY);
      items.forEach(function (item) {
        var jenis = pick_(item, ['jenis', 'tipe', 'jenis_surat', 'kategori'])
          .toLowerCase();
        if (jenis.indexOf('keluar') !== -1) {
          keluar.push(mapSuratKeluarBase44_(item));
        } else {
          masuk.push(mapSuratMasukBase44_(item));
        }
      });
    }
    if (BASE44_SURAT_ENTITY_MASUK) {
      masuk = masuk.concat(
        fetchBase44Entities_(BASE44_SURAT_APP_URL, BASE44_SURAT_ENTITY_MASUK)
          .map(mapSuratMasukBase44_));
    }
    if (BASE44_SURAT_ENTITY_KELUAR) {
      keluar = keluar.concat(
        fetchBase44Entities_(BASE44_SURAT_APP_URL, BASE44_SURAT_ENTITY_KELUAR)
          .map(mapSuratKeluarBase44_));
    }

    var hasilMasuk = upsertMany_('surat_masuk', masuk, kunciSurat_);
    var hasilKeluar = upsertMany_('surat_keluar', keluar, kunciSurat_);
    var keterangan = 'Surat masuk: ' + hasilMasuk.baru + ' baru, ' +
      hasilMasuk.diperbarui + ' diperbarui. Surat keluar: ' +
      hasilKeluar.baru + ' baru, ' + hasilKeluar.diperbarui + ' diperbarui.';
    Logger.log('sinkronSuratBase44: ' + keterangan);
    catatSinkron('surat', keterangan);
    return { ok: true, masuk: hasilMasuk, keluar: hasilKeluar };
  } catch (err) {
    Logger.log('sinkronSuratBase44 gagal: ' + err.message);
    catatSinkron('surat', 'Gagal: ' + err.message);
    return { ok: false, error: err.message };
  }
}

/* ---- Kunci dedupe SK yang stabil ----
 * Penyebab duplikasi 114 = 57 x 2 (Des 2026): kunci lama memuat
 * pdfUrl mentah. Baris awal memakai tautan PDF Drive pusat, hasil
 * sinkronisasi Base44 membawa tautan PDF Base44 untuk SK yang sama,
 * sehingga kunci berbeda dan 57 SK dimasukkan lagi sebagai baris baru.
 * Kunci sekarang TIDAK memuat URL PDF: nomor ternormalisasi + judul
 * ternormalisasi + tanggal SK. Nomor saja tidak cukup (nomor SK bisa
 * berulang untuk SK berbeda), judul membedakannya, tanggal menjaga
 * SK tahunan bernomor+berjudul sama tetap terpisah. URL PDF hanya
 * dipakai memilih baris terbaik saat menggabung duplikat: tautan
 * Drive pusat dipertahankan, tautan sumber tidak menimpanya.
 */
function normalizeTeks_(value) {
  return String(value || '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeNomorSk_(value) {
  // "SK NO.378", "No. 378" dan "378" dianggap nomor yang sama.
  var s = String(value || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  s = s.replace(/^sknomor(?=\d)/, '').replace(/^skno(?=\d)/, '')
    .replace(/^nomor(?=\d)/, '').replace(/^no(?=\d)/, '');
  return s;
}

function kunciSk_(record) {
  var nomor = normalizeNomorSk_(record.nomorSk);
  var judul = normalizeTeks_(record.judul);
  var tanggal = normalizeDate_(record.tanggalSk || '');
  if (!nomor && !judul) return '';
  if (judul) return nomor + '|' + judul + '|' + tanggal;
  return nomor + '|' + tanggal;
}

function isDriveUrl_(url) {
  return /^https?:\/\/drive\.google\.com\//i.test(String(url || '').trim());
}

/** Skor kelengkapan baris SK untuk memilih baris yang dipertahankan. */
function skorSk_(record) {
  var skor = 0;
  if (isDriveUrl_(record.pdfUrl)) skor += 8;
  else if (String(record.pdfUrl || '').trim()) skor += 4;
  if (String(record.kategori || '').trim()) skor += 2;
  if (String(record.penandatangan || '').trim()) skor += 1;
  if (String(record.ukuranBerkas || '').trim()) skor += 1;
  return skor;
}

/**
 * Gabung duplikat SK: mulai dari baris terbaik (skorSk_ tertinggi,
 * seri -> createdAt tertua), field kosong dilengkapi dari baris lain,
 * pdfUrl Drive pusat tidak pernah diganti tautan non-Drive.
 */
function gabungSk_(records) {
  var urut = records.slice().sort(function (a, b) {
    var selisih = skorSk_(b) - skorSk_(a);
    if (selisih !== 0) return selisih;
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
  var hasil = {};
  COLLECTIONS.arsip_sk.fields.forEach(function (f) { hasil[f] = urut[0][f]; });
  urut.slice(1).forEach(function (r) {
    COLLECTIONS.arsip_sk.fields.forEach(function (f) {
      if (f === 'id' || f === 'createdAt' || f === 'updatedAt') return;
      if (!String(hasil[f] || '').trim() && String(r[f] || '').trim()) {
        hasil[f] = r[f];
      }
    });
    if (!isDriveUrl_(hasil.pdfUrl) && isDriveUrl_(r.pdfUrl)) {
      hasil.pdfUrl = r.pdfUrl;
    }
  });
  return hasil;
}

/** Dedupe daftar SK di memori (untuk tampilan publik/statistik). */
function dedupeSk_(records) {
  var grup = {};
  var urutan = [];
  records.forEach(function (r, i) {
    var kunci = kunciSk_(r) || ('__tanpa_kunci_' + i);
    if (!grup[kunci]) { grup[kunci] = []; urutan.push(kunci); }
    grup[kunci].push(r);
  });
  return urutan.map(function (kunci) {
    return grup[kunci].length === 1 ? grup[kunci][0] : gabungSk_(grup[kunci]);
  });
}

/**
 * Gabungan saat sinkronisasi memperbarui SK lama: field kosong di
 * sumber tidak menghapus data lama (mis. kategori "Rektor"), dan
 * tautan PDF Drive pusat tidak ditimpa tautan PDF sumber Base44.
 */
function mergeSk_(existing, incoming) {
  var hasil = {};
  COLLECTIONS.arsip_sk.fields.forEach(function (f) { hasil[f] = incoming[f]; });
  ['nomorSk', 'tanggalSk', 'judul', 'kategori', 'penandatangan',
    'ukuranBerkas'].forEach(function (f) {
    if (!String(hasil[f] || '').trim() && String(existing[f] || '').trim()) {
      hasil[f] = existing[f];
    }
  });
  if (isDriveUrl_(existing.pdfUrl) && !isDriveUrl_(hasil.pdfUrl)) {
    hasil.pdfUrl = existing.pdfUrl;
  } else if (!String(hasil.pdfUrl || '').trim()) {
    hasil.pdfUrl = existing.pdfUrl || '';
  }
  return hasil;
}

/**
 * Bersihkan baris SK duplikat di sheet Arsip SK (kunciSk_ sama):
 * satu baris dipertahankan (PDF Drive pusat diutamakan, field kosong
 * dilengkapi dari duplikatnya), baris duplikat lain dihapus.
 * Idempoten dan hanya menyentuh sheet Arsip SK. Mengembalikan
 * {sebelum, sesudah, dihapus}.
 */
function bersihkanDuplikatSk_() {
  var def = COLLECTIONS.arsip_sk;
  var ss = getSpreadsheet_();
  var sheet = ensureSheet_(ss, def.sheet, def.fields);
  var headers = sheetHeaders_(sheet);
  var values = sheet.getDataRange().getValues();

  var grup = {};
  var total = 0;
  for (var r = 1; r < values.length; r++) {
    var record = {};
    def.fields.forEach(function (f) {
      var i = headers.indexOf(f);
      record[f] = i === -1 ? '' : cellToValue_(f, values[r][i]);
    });
    var kosong = def.fields.every(function (f) {
      return !String(record[f] || '').trim();
    });
    if (kosong) continue;
    total++;
    var kunci = kunciSk_(record);
    if (!kunci) continue; // tanpa nomor & judul: jangan disentuh
    if (!grup[kunci]) grup[kunci] = [];
    grup[kunci].push({ rowNumber: r + 1, record: record, raw: values[r] });
  }

  var barisHapus = [];
  var now = new Date().toISOString();
  Object.keys(grup).forEach(function (kunci) {
    var anggota = grup[kunci];
    if (anggota.length < 2) return;
    var gabungan = gabungSk_(anggota.map(function (a) { return a.record; }));
    // Baris yang dipertahankan = pemilik id hasil gabungan (terbaik).
    var penjaga = anggota.filter(function (a) {
      return a.record.id === gabungan.id;
    })[0] || anggota[0];
    gabungan.id = penjaga.record.id || gabungan.id;
    gabungan.createdAt = penjaga.record.createdAt || gabungan.createdAt;
    gabungan.updatedAt = now;
    sheet.getRange(penjaga.rowNumber, 1, 1, headers.length)
      .setValues([recordToRow_(headers, def.fields, gabungan, penjaga.raw)]);
    anggota.forEach(function (a) {
      if (a.rowNumber !== penjaga.rowNumber) barisHapus.push(a.rowNumber);
    });
  });

  // Hapus dari bawah agar nomor baris lain tidak bergeser.
  barisHapus.sort(function (a, b) { return b - a; });
  barisHapus.forEach(function (rowNumber) { sheet.deleteRow(rowNumber); });
  if (barisHapus.length > 0) { invalidateCollectionCache_('arsip_sk'); invalidatePublicCache_(); }
  return { sebelum: total, sesudah: total - barisHapus.length, dihapus: barisHapus.length };
}

/**
 * Jalankan manual dari editor Apps Script bila arsip SK terlanjur
 * duplikat: menyisakan satu baris per SK unik (PDF Drive pusat
 * dipertahankan). Sinkronisasi SK juga menjalankannya otomatis.
 */
function bersihkanDuplikatSk() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var hasil = bersihkanDuplikatSk_();
    Logger.log('bersihkanDuplikatSk: ' + hasil.sebelum + ' baris -> ' +
      hasil.sesudah + ' SK unik (' + hasil.dihapus + ' duplikat dihapus).');
    return hasil;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Sinkron arsip SK dari Base44 arsipsk2026, entitas SK_Archive
 * (sudah terverifikasi dari versi Muse). Dedupe kunciSk_
 * (nomor+judul+tanggal, tanpa URL PDF), tautan PDF Drive pusat dan
 * field lama yang kosong di sumber dipertahankan (mergeSk_), lalu
 * duplikat lama di sheet dibersihkan otomatis.
 */
function sinkronSkBase44() {
  try {
    var items = fetchBase44Entities_(BASE44_SK_APP_URL, BASE44_SK_ENTITY);
    var records = items.map(function (item) {
      return {
        nomorSk: pick_(item, ['nomorSk', 'nomor_sk', 'nomor', 'no_sk']),
        tanggalSk: pick_(item, ['tanggalSk', 'tanggal_sk', 'tanggal']),
        judul: pick_(item, ['judul_sk', 'judul', 'title', 'nama', 'perihal']),
        kategori: pick_(item, ['kategori', 'category', 'jenis']),
        penandatangan: pick_(item, ['penandatangan', 'signer', 'ditandatangani_oleh']),
        ukuranBerkas: pick_(item, ['ukuranBerkas', 'ukuran_berkas', 'ukuran', 'file_size', 'fileSize', 'size']),
        pdfUrl: pick_(item, ['pdfUrl', 'pdf_url', 'file_url', 'url_pdf',
          'lampiran_url', 'url'])
      };
    }).filter(function (r) { return r.nomorSk || r.judul; });

    var hasil = upsertMany_('arsip_sk', records, kunciSk_, mergeSk_);
    var bersih = bersihkanDuplikatSk_();
    var keterangan = 'Arsip SK: ' + hasil.baru + ' baru, ' +
      hasil.diperbarui + ' diperbarui dari ' + records.length + ' SK sumber' +
      (bersih.dihapus > 0
        ? '; ' + bersih.dihapus + ' duplikat lama dihapus, tersisa ' +
          bersih.sesudah + ' SK unik.'
        : '; total ' + bersih.sesudah + ' SK unik.');
    Logger.log('sinkronSkBase44: ' + keterangan);
    catatSinkron('sk', keterangan);
    return { ok: true, hasil: hasil };
  } catch (err) {
    Logger.log('sinkronSkBase44 gagal: ' + err.message);
    catatSinkron('sk', 'Gagal: ' + err.message);
    return { ok: false, error: err.message };
  }
}

/* ======================================================================
 * SINKRONISASI DISTRIBUSI DARI SPREADSHEET SUMBER
 * Spreadsheet "E DISTRIBUSI SURAT 2026 OK", tab "Distribusi" +
 * "Master Surat". URL foto dari Master Surat digabung ke baris
 * Distribusi berdasarkan Nomor Surat. Nama kolom dicocokkan secara
 * longgar (huruf kecil, tanpa spasi/simbol) lewat daftar alias.
 * ====================================================================== */

function normalizeHeader_(header) {
  return String(header || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Baca sheet sumber menjadi array objek berkunci header ternormalisasi. */
function readSourceSheet_(spreadsheet, tabName) {
  var sheet = spreadsheet.getSheetByName(tabName);
  if (!sheet) {
    throw new Error('Tab "' + tabName + '" tidak ditemukan di spreadsheet ' +
      'distribusi sumber.');
  }
  var values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  var headers = values[0].map(normalizeHeader_);
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var obj = {};
    var hasValue = false;
    headers.forEach(function (h, i) {
      if (!h) return;
      var cell = values[r][i];
      if (cell instanceof Date) {
        obj[h] = Utilities.formatDate(cell, TIMEZONE, 'yyyy-MM-dd');
      } else {
        obj[h] = cell === null || cell === undefined ? '' : String(cell).trim();
      }
      if (obj[h] !== '') hasValue = true;
    });
    if (hasValue) rows.push(obj);
  }
  return rows;
}

function pickSource_(row, aliases) {
  for (var i = 0; i < aliases.length; i++) {
    var v = row[aliases[i]];
    if (v !== null && v !== undefined && String(v).trim() !== '') {
      return String(v).trim();
    }
  }
  return '';
}

var SRC = {
  nomorSurat: ['nomorsurat', 'nosurat', 'nomor', 'no'],
  tanggalSurat: ['tanggalsurat', 'tanggal', 'tglsurat'],
  tanggalDistribusi: ['tanggaldistribusi', 'tanggalterima', 'tanggal', 'tgldistribusi'],
  perihal: ['perihal', 'judulsurat', 'judul', 'isirringkas', 'isiringkas'],
  judulSurat: ['judulsurat', 'judul', 'perihal'],
  fotoUrl: ['fotourl', 'urlfoto', 'foto', 'linkfoto', 'lampiranurl',
    'urllampiran', 'lampiran', 'buktifoto'],
  namaPenerima: ['namapenerima', 'penerima', 'nama'],
  jabatan: ['jabatan'],
  instansiPenerima: ['instansipenerima', 'unitpenerima', 'instansi', 'unit', 'fakultasunit'],
  petugasPengirim: ['petugaspengirim', 'petugas', 'pembuat', 'pengirim'],
  status: ['status', 'statusdistribusi'],
  catatan: ['catatan', 'keterangan']
};

/**
 * Sinkron distribusi:
 * - Tab "Master Surat" -> collection surat_distribusi (termasuk fotoUrl),
 *   dedupe nomorSurat + tanggalSurat.
 * - Tab "Distribusi" -> collection distribusi per penerima, lampiranUrl
 *   diisi URL foto dari Master Surat (digabung per Nomor Surat),
 *   dedupe nomorSurat + tanggal + namaPenerima.
 */
function sinkronDistribusiSheet() {
  try {
    var source = SpreadsheetApp.openById(distribusiSpreadsheetId_());
    var masterRows = readSourceSheet_(source, DISTRIBUSI_MASTER_TAB);
    var distribusiRows = readSourceSheet_(source, DISTRIBUSI_TAB);

    var fotoByNomor = {};
    var judulByNomor = {};
    var pembuatByNomor = {};
    var masterRecords = [];
    masterRows.forEach(function (row) {
      var nomor = pickSource_(row, SRC.nomorSurat);
      var foto = pickSource_(row, SRC.fotoUrl);
      if (nomor && foto && !fotoByNomor[nomor.toLowerCase()]) {
        fotoByNomor[nomor.toLowerCase()] = foto;
      }
      if (nomor && !judulByNomor[nomor.toLowerCase()]) {
        judulByNomor[nomor.toLowerCase()] = pickSource_(row, SRC.perihal);
      }
      if (nomor && !pembuatByNomor[nomor.toLowerCase()]) {
        pembuatByNomor[nomor.toLowerCase()] =
          pickSource_(row, SRC.petugasPengirim);
      }
      if (!nomor) return;
      masterRecords.push({
        nomorSurat: nomor,
        tanggalSurat: pickSource_(row, SRC.tanggalSurat),
        perihal: pickSource_(row, SRC.perihal),
        fotoUrl: foto,
        petugasPengirim: pickSource_(row, SRC.petugasPengirim),
        catatan: pickSource_(row, SRC.catatan)
      });
    });

    var hasilMaster = upsertMany_('surat_distribusi', masterRecords,
      kunciSurat_);

    // Peta nomor surat -> id surat_distribusi untuk relasi distribusi.
    var idByNomor = {};
    readCollection_('surat_distribusi').forEach(function (r) {
      var nomor = String(r.nomorSurat || '').trim().toLowerCase();
      if (nomor && !idByNomor[nomor]) idByNomor[nomor] = r.id;
    });

    var distribusiRecords = [];
    distribusiRows.forEach(function (row) {
      var nomor = pickSource_(row, SRC.nomorSurat);
      var namaPenerima = pickSource_(row, SRC.namaPenerima);
      if (!nomor && !namaPenerima) return;
      var foto = pickSource_(row, SRC.fotoUrl) ||
        fotoByNomor[nomor.toLowerCase()] || '';
      distribusiRecords.push({
        suratDistribusiId: idByNomor[nomor.toLowerCase()] || '',
        nomorSurat: nomor,
        judulSurat: pickSource_(row, SRC.judulSurat) ||
          judulByNomor[nomor.toLowerCase()] || '',
        tanggal: pickSource_(row, SRC.tanggalDistribusi),
        namaPenerima: namaPenerima,
        jabatan: pickSource_(row, SRC.jabatan),
        instansiPenerima: pickSource_(row, SRC.instansiPenerima),
        petugasPengirim: pickSource_(row, SRC.petugasPengirim) ||
          pembuatByNomor[nomor.toLowerCase()] || 'Irfani',
        status: pickSource_(row, SRC.status) ||
          (pickSource_(row, SRC.tanggalDistribusi) ? 'Diterima' : 'Terkirim'),
        lampiranUrl: foto
      });
    });

    var hasilDistribusi = upsertMany_('distribusi', distribusiRecords,
      function (r) {
        var nomor = String(r.nomorSurat || '').trim().toLowerCase();
        var penerima = String(r.namaPenerima || '').trim().toLowerCase();
        if (!nomor && !penerima) return '';
        return nomor + '|' + normalizeDate_(r.tanggal || '') + '|' + penerima +
          '|' + String(r.instansiPenerima || '').trim().toLowerCase() +
          '|' + String(r.jabatan || '').trim().toLowerCase();
      },
      function (lama, baru) {
        // Tanda tangan digital penerima tidak ada di sumber sinkron;
        // pertahankan yang sudah digambar admin agar tidak terhapus.
        if (lama.tandaTanganUrl) baru.tandaTanganUrl = lama.tandaTanganUrl;
        return baru;
      });

    var keterangan = 'Surat distribusi: ' + hasilMaster.baru + ' baru, ' +
      hasilMaster.diperbarui + ' diperbarui. Distribusi: ' +
      hasilDistribusi.baru + ' baru, ' + hasilDistribusi.diperbarui +
      ' diperbarui.';
    Logger.log('sinkronDistribusiSheet: ' + keterangan);
    catatSinkron('distribusi', keterangan);
    return { ok: true, master: hasilMaster, distribusi: hasilDistribusi };
  } catch (err) {
    Logger.log('sinkronDistribusiSheet gagal: ' + err.message);
    catatSinkron('distribusi', 'Gagal: ' + err.message);
    return { ok: false, error: err.message };
  }
}
