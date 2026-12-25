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
      'status', 'lampiranUrl', 'createdAt', 'updatedAt']
  },
  arsip_sk: {
    sheet: 'Arsip SK',
    fields: ['id', 'nomorSk', 'tanggalSk', 'judul', 'kategori', 'penandatangan', 'pdfUrl', 'ukuranBerkas',
      'createdAt', 'updatedAt']
  },
  pengumuman: {
    sheet: 'Pengumuman',
    fields: ['id', 'judul', 'isi', 'tanggal', 'aktif', 'createdAt', 'updatedAt']
  },
  penerima: {
    sheet: 'Penerima',
    fields: ['id', 'nama', 'jabatan', 'instansi', 'keterangan',
      'createdAt', 'updatedAt']
  },
  pengaturan: {
    sheet: 'Pengaturan',
    fields: ['id', 'judul', 'subjudul', 'updatedAt']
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
  surat_distribusi: ['super_admin', 'admin_distribusi'],
  distribusi: ['super_admin', 'admin_distribusi'],
  penerima: ['super_admin', 'admin_distribusi'],
  arsip_sk: ['super_admin', 'admin_sk'],
  pengumuman: ALL_ROLES,
  pengaturan: ALL_ROLES
};

// Hak upload per kategori file. Kategori lain (lampiran umum dsb.)
// boleh diunggah peran login mana pun.
var UPLOAD_PERMISSIONS = {
  sk: ['super_admin', 'admin_sk'],
  foto_distribusi: ['super_admin', 'admin_distribusi']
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
      var bulan = e.parameter.bulan || '';
      return jsonOutput_({ ok: true, data: publicData_({ bulan: bulan }) });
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
      case 'login':
        return jsonOutput_({ ok: true, data: login_(payload) });
      case 'list':
        return jsonOutput_({ ok: true, data: list_(token, payload) });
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
  return { nama: 'TataSurat API', waktu: new Date().toISOString() };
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

/** Baca satu collection menjadi array objek (hanya field skema). */
function readCollection_(name) {
  var def = COLLECTIONS[name];
  if (!def) throw new Error('Collection tidak dikenal: ' + name);
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(def.sheet) || ensureSheet_(ss, def.sheet, def.fields);
  return readSheetAsObjects_(sheet, def.fields);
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
 */
function upsertMany_(name, records, keyFn) {
  var def = COLLECTIONS[name];
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(def.sheet) || ensureSheet_(ss, def.sheet, def.fields);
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
    if (k) rowByKey[k] = { rowNumber: r + 1, record: existing, raw: values[r] };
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

/** list: semua peran login boleh membaca semua collection. */
function list_(token, payload) {
  requireAuth_(token);
  var collection = validCollection_(payload);
  return readCollection_(collection);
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
  var record = normalizeRecord_(collection, input);
  var def = COLLECTIONS[collection];
  var now = new Date().toISOString();

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = getSpreadsheet_();
    var sheet = ss.getSheetByName(def.sheet) ||
      ensureSheet_(ss, def.sheet, def.fields);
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
    for (var r = 1; r < values.length; r++) {
      if (String(values[r][idCol] || '') === id) {
        sheet.deleteRow(r + 1);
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

  var folder = DriveApp.getFolderById(driveFolderId_());
  var subfolderName = kategori === 'sk' ? 'SK'
    : kategori === 'foto_distribusi' ? 'Foto Distribusi'
    : sanitizeFolderName_(kategori);
  var subfolder = getOrCreateSubfolder_(folder, subfolderName);

  var bytes = Utilities.base64Decode(base64);
  var blob = Utilities.newBlob(bytes, mime, nama);
  var file = subfolder.createFile(blob);

  if (kategori === 'sk') {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  }

  return { fileId: file.getId(), url: file.getUrl(), kategori: kategori, ukuranBerkas: file.getSize() };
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
 * DATA PUBLIK (tanpa login)
 * payload {bulan:"YYYY-MM"} — riwayat hanya bulan yang diminta,
 * arsip SK semua, pengumuman hanya yang aktif.
 * Surat bersifat Rahasia dimasking: perihal & pengirim/tujuan menjadi
 * "Surat rahasia" dan lampiran disembunyikan.
 * ====================================================================== */

function publicDataFresh_(payload) {
  var bulan = String((payload && payload.bulan) || '').trim();
  if (!/^\d{4}-\d{2}$/.test(bulan)) {
    bulan = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM');
  }

  var semuaSuratMasuk = readCollection_('surat_masuk');
  var suratMasuk = semuaSuratMasuk
    .filter(function (r) {
      return monthOf_(r.tanggalTerima || r.tanggalSurat) === bulan;
    })
    .map(maskRahasia_)
    .sort(byDateDesc_('tanggalTerima', 'tanggalSurat'));

  var semuaSuratKeluar = readCollection_('surat_keluar');
  var suratKeluar = semuaSuratKeluar
    .filter(function (r) {
      return monthOf_(r.tanggalSurat || r.tanggalKirim) === bulan;
    })
    .map(maskRahasia_)
    .sort(byDateDesc_('tanggalSurat', 'tanggalKirim'));

  var semuaDistribusi = readCollection_('distribusi');
  var distribusi = semuaDistribusi
    .filter(function (r) { return monthOf_(r.tanggal) === bulan; })
    .sort(byDateDesc_('tanggal'));

  var arsipSk = readCollection_('arsip_sk')
    .sort(byDateDesc_('tanggalSk'));

  var pengumuman = readCollection_('pengumuman')
    .filter(function (r) { return r.aktif === true; })
    .sort(byDateDesc_('tanggal'));

  var pengaturanRows = readCollection_('pengaturan');
  var pengaturan = pengaturanRows.length > 0
    ? {
        judul: pengaturanRows[0].judul || DEFAULT_PENGATURAN.judul,
        subjudul: pengaturanRows[0].subjudul || DEFAULT_PENGATURAN.subjudul
      }
    : { judul: DEFAULT_PENGATURAN.judul, subjudul: DEFAULT_PENGATURAN.subjudul };

  var ringkasanBulan = {};
  function catatBulan_(ym, kunci) {
    if (!/^\d{4}-\d{2}$/.test(ym)) return;
    if (!ringkasanBulan[ym]) ringkasanBulan[ym] = { masuk: 0, keluar: 0, distribusi: 0 };
    ringkasanBulan[ym][kunci]++;
  }
  semuaSuratMasuk.forEach(function (r) { catatBulan_(monthOf_(r.tanggalTerima || r.tanggalSurat), 'masuk'); });
  semuaSuratKeluar.forEach(function (r) { catatBulan_(monthOf_(r.tanggalSurat || r.tanggalKirim), 'keluar'); });
  semuaDistribusi.forEach(function (r) { catatBulan_(monthOf_(r.tanggal), 'distribusi'); });

  return {
    bulan: bulan,
    ringkasanBulan: ringkasanBulan,
    pengaturan: pengaturan,
    statistik: {
      suratMasuk: semuaSuratMasuk.length,
      suratKeluar: semuaSuratKeluar.length,
      distribusi: semuaDistribusi.length,
      sk: arsipSk.length
    },
    suratMasuk: suratMasuk,
    suratKeluar: suratKeluar,
    distribusi: distribusi,
    arsipSk: arsipSk,
    pengumuman: pengumuman,
    sinkronisasi: readSinkronisasi_()
  };
}

/* Cache data publik di CacheService (dipecah <90 KB per entri) agar
   landing page tidak membaca seluruh spreadsheet pada setiap kunjungan.
   TTL 120 detik; save/delete menaikkan versi cache sehingga data baru
   langsung tampil. Frontend lama tetap kompatibel (bentuk data sama,
   hanya field internal id/createdAt/updatedAt yang tidak dikirim). */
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
  var bulan = String((payload && payload.bulan) || '').trim();
  if (!/^\d{4}-\d{2}$/.test(bulan)) {
    bulan = Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM');
  }
  var cache = null;
  try { cache = CacheService.getScriptCache(); } catch (e) {}
  var kunci = 'publik_' + publicCacheVersion_() + '_' + bulan;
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
  var data = publicDataFresh_({ bulan: bulan });
  data.suratMasuk = pickFields_(data.suratMasuk,
    ['nomorSurat', 'tanggalSurat', 'tanggalTerima', 'pengirim', 'perihal', 'ditujukan', 'status', 'sifat', 'lampiranUrl']);
  data.suratKeluar = pickFields_(data.suratKeluar,
    ['nomorSurat', 'tanggalSurat', 'tanggalKirim', 'tujuan', 'perihal', 'status', 'sifat', 'lampiranUrl']);
  data.distribusi = pickFields_(data.distribusi,
    ['nomorSurat', 'judulSurat', 'tanggal', 'namaPenerima', 'jabatan', 'instansiPenerima', 'status', 'lampiranUrl']);
  data.arsipSk = pickFields_(data.arsipSk,
    ['nomorSk', 'tanggalSk', 'judul', 'kategori', 'penandatangan', 'pdfUrl', 'ukuranBerkas']);
  data.pengumuman = pickFields_(data.pengumuman, ['judul', 'isi', 'tanggal']);
  if (cache) {
    try {
      var teks = JSON.stringify(data), ukuran = 80000, jumlah = Math.ceil(teks.length / ukuran), peta = {};
      for (var j = 0; j < jumlah; j++) peta[kunci + '_' + j] = teks.substring(j * ukuran, (j + 1) * ukuran);
      peta[kunci + '_meta'] = String(jumlah);
      cache.putAll(peta, 120);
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

/**
 * Sinkron arsip SK dari Base44 arsipsk2026, entitas SK_Archive
 * (sudah terverifikasi dari versi Muse). Dedupe nomor+tanggal+PDF.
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

    // Nomor SK bisa berulang untuk SK berbeda, jadi kunci dedupe memakai
    // nomor + tanggal + URL PDF agar tidak ada SK yang tertimpa.
    var hasil = upsertMany_('arsip_sk', records, function (r) {
      var nomor = String(r.nomorSk || '').trim().toLowerCase();
      if (!nomor && !r.judul) return '';
      return nomor + '|' + normalizeDate_(r.tanggalSk || '') + '|' +
        String(r.pdfUrl || r.judul || '').toLowerCase();
    });
    var keterangan = 'Arsip SK: ' + hasil.baru + ' baru, ' +
      hasil.diperbarui + ' diperbarui dari ' + records.length + ' SK sumber.';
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
