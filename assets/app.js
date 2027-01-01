"use strict";
/* TataSurat — frontend statis portabel (vanilla JS, tanpa dependensi).
   Backend: Google Apps Script Web App, POST text/plain JSON {action,token,payload}.
   API_URL kosong di config.js = Mode Demo (localStorage). */
const CFG = window.TATASURAT_CONFIG || {};
const API_URL = (CFG.API_URL || "").trim();
const DEMO = !API_URL;
const LOGO = "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/af/Lambang_UIN_Ar-Raniry.png/250px-Lambang_UIN_Ar-Raniry.png";
const NAMA_INSTANSI = CFG.NAMA_INSTANSI || "UIN Ar-Raniry Banda Aceh";

const ROLES = {
  super_admin: "Super Admin",
  admin_masuk: "Admin Surat Masuk",
  admin_keluar: "Admin Surat Keluar",
  admin_distribusi: "Admin Distribusi Surat",
  admin_sk: "Admin SK"
};
const FAKULTAS = ["Fakultas Syariah dan Hukum","Fakultas Tarbiyah dan Keguruan","Fakultas Ushuluddin dan Filsafat","Fakultas Dakwah dan Komunikasi","Fakultas Adab dan Humaniora","Fakultas Ekonomi dan Bisnis Islam","Fakultas Sains dan Teknologi","Fakultas Psikologi","Fakultas Ilmu Sosial dan Ilmu Pemerintahan","Fakultas Kedokteran"];
const UNIT = ["Pascasarjana","Rektorat","Biro AUPK","Biro AAKK","SPI","LP2M","LPM","UPT Perpustakaan","PTIPD","Pengembangan Bahasa","Layanan Internasional","Ma'had Al-Jami'ah","Pengembangan Bisnis","Percetakan","Pusat Halal"];
const STATUS_SURAT = ["Diterima","Diproses","Didisposisikan","Selesai","Diarsipkan"];
const STATUS_KELUAR = ["Draf","Ditandatangani","Terkirim","Selesai","Diarsipkan"];
const STATUS_DISTRIBUSI = ["Menunggu","Terkirim","Diterima","Selesai"];
const SIFAT = ["Biasa","Penting","Segera","Rahasia"];
const KATEGORI_SK = ["Pengangkatan","Pemberhentian","Penetapan","Tugas","Lainnya"];

/* Hari libur nasional & cuti bersama mengikuti SKB 3 Menteri; daftar ini
   perlu diperbarui setiap tahun mengikuti SKB terbaru. Hanya tanggal yang
   pasti yang dicantumkan. Format kunci: YYYY-MM-DD. */
const HARI_LIBUR = {
  "2026-01-01":"Tahun Baru 2026 Masehi",
  "2026-01-16":"Isra Mikraj Nabi Muhammad SAW",
  "2026-02-17":"Tahun Baru Imlek 2577 Kongzili",
  "2026-03-19":"Hari Suci Nyepi Tahun Baru Saka 1948",
  "2026-03-20":"Hari Raya Idulfitri 1447 H",
  "2026-03-21":"Hari Raya Idulfitri 1447 H",
  "2026-04-03":"Wafat Yesus Kristus (Jumat Agung)",
  "2026-04-05":"Kebangkitan Yesus Kristus (Paskah)",
  "2026-05-01":"Hari Buruh Internasional",
  "2026-05-14":"Kenaikan Yesus Kristus",
  "2026-05-27":"Hari Raya Iduladha 1447 H",
  "2026-05-31":"Hari Raya Waisak 2570 BE",
  "2026-06-01":"Hari Lahir Pancasila",
  "2026-06-16":"Tahun Baru Islam 1448 H",
  "2026-08-17":"Hari Kemerdekaan Republik Indonesia",
  "2026-08-25":"Maulid Nabi Muhammad SAW",
  "2026-12-24":"Cuti Bersama Hari Raya Natal",
  "2026-12-25":"Hari Raya Natal",
  "2027-01-01":"Tahun Baru 2027 Masehi",
  "2027-01-05":"Isra Mikraj Nabi Muhammad SAW",
  "2027-05-01":"Hari Buruh Internasional",
  "2027-06-01":"Hari Lahir Pancasila",
  "2027-08-17":"Hari Kemerdekaan Republik Indonesia",
  "2027-12-25":"Hari Raya Natal"
};

/* Sesi login diingat di perangkat (localStorage) selama masa berlaku
   token backend (12 jam), agar membuka lagi website/APK langsung masuk
   dashboard tanpa login dan tanpa memuat dari nol. Logout menghapusnya;
   di perangkat bersama, admin tetap harus logout setelah selesai. */
const SESI_TTL_MS = 12 * 60 * 60 * 1000;
function bacaSesiTersimpan() {
  try {
    const sampai = Number(localStorage.getItem("tatasurat_sesi_sampai") || 0);
    if (sampai && sampai < Date.now()) { hapusSesiTersimpan(); return { token: "", role: "", namaRole: "" }; }
    return {
      token: localStorage.getItem("tatasurat_token") || sessionStorage.getItem("tatasurat_token") || "",
      role: localStorage.getItem("tatasurat_role") || sessionStorage.getItem("tatasurat_role") || "",
      namaRole: localStorage.getItem("tatasurat_namaRole") || sessionStorage.getItem("tatasurat_namaRole") || ""
    };
  } catch (e) { return { token: "", role: "", namaRole: "" }; }
}
function simpanSesiTersimpan() {
  try {
    localStorage.setItem("tatasurat_token", state.token);
    localStorage.setItem("tatasurat_role", state.role);
    localStorage.setItem("tatasurat_namaRole", state.namaRole);
    localStorage.setItem("tatasurat_sesi_sampai", String(Date.now() + SESI_TTL_MS));
    sessionStorage.setItem("tatasurat_token", state.token);
    sessionStorage.setItem("tatasurat_role", state.role);
    sessionStorage.setItem("tatasurat_namaRole", state.namaRole);
  } catch (e) { /* penyimpanan penuh/diblokir: sesi hanya di memori */ }
}
function hapusSesiTersimpan() {
  try {
    ["tatasurat_token", "tatasurat_role", "tatasurat_namaRole", "tatasurat_sesi_sampai"].forEach(k => {
      localStorage.removeItem(k); sessionStorage.removeItem(k);
    });
  } catch (e) { /* abaikan */ }
}
const SESI_AWAL = bacaSesiTersimpan();
const state = {
  token: SESI_AWAL.token,
  role: SESI_AWAL.role,
  namaRole: SESI_AWAL.namaRole,
  publik: null,
  riwayatTab: "masuk",
  riwayatKategori: "",  // filter kategori topik surat (landing)
  kategoriBulan: {},    // ym -> {masuk:{kat:n}, keluar:{kat:n}} statistik kategori
  notifRiwayat: [],     // pembaruan distribusi terdeteksi (panel lonceng)
  notifBelumDibaca: 0,  // badge ikon lonceng
  notifTerbaru: [],     // distribusi terakhir bulan berjalan (isi panel)
  calCursor: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  dashView: "ringkasan",
  cache: {},           // collection -> rows (dashboard)
  editId: {},          // collection -> id yang sedang diedit
  suratDistribusiAktif: null,
  halaman: { riwayat: 1, distribusi: 1, sk: 1 },
  skTerbuka: "",        // id kartu SK landing yang sedang terbuka (accordion)
  publikBulan: "",
  publikSig: "",
  memuatPublik: false,
  muatPublikBerikut: false,
  /* Pengarsipan per tahun: bawaan tahun berjalan menurut tanggal hari ini
     (2026 sekarang; otomatis 2027 mulai 1 Jan 2027). Tahun sebelumnya
     tetap dapat dipilih penuh; data hanya disaring menurut tanggal. */
  tahunTerpilih: new Date().getFullYear(),
  tahunTersedia: [],
  rekapBackend: {},          // tahun -> rekap ternormalisasi dari backend
  statistikTahunBackend: {}, // tahun -> statistik scoped tahun dari backend
  statistikTotal: null,      // statistik semua tahun (bila backend mengirim)
  ringkasanBulan: {},
  ringkasanDariBackend: false,
  ringkasanCakupanTahun: {}, // tahun yang ringkasanBulan-nya lengkap dari backend
  melengkapiRingkasan: false,
  tahunMelengkapi: null,
  lengkapiBerikut: null,
  ringkasanGagalTahun: {},   // tahun -> true bila pelengkapan bulan gagal (dicoba lagi saat polling)
  rekapCepatTerakhir: {},    // tahun -> waktu rekapTahun terakhir berhasil
  rekapCepatBerjalan: {},    // tahun -> true bila rekapTahun sedang berjalan
  skTahunDiinisialisasi: false,
  agenda: null,
  agendaDiperbarui: null,
  agendaGagal: false,
  memuatAgenda: false,
  heroFotoSig: "",
  heroSlideIdx: 0,
  heroSlideTimer: null,
  infoFotoSig: "",
  notifDistBaseline: false, // data pertama = garis dasar, tidak dinotifikasikan
  notifDistBulan: "",       // bulan snapshot notifikasi yang sedang dipantau
  notifDistSnapshot: null,  // identitas distribusi -> jumlah per status
  notifDistAntrean: [],
  notifDistAktif: false,
  notifDistTimer: null,
  notifDistCekTerakhir: 0,
  notifDistMemuat: false,
  ringkasanSeq: 0,     // penjaga balapan render Ringkasan/Rekap latar
  prefetchAdminJalan: false
};
/* Landing page: hanya 3 data terbaru tampil per halaman (surat masuk,
   surat keluar, distribusi, SK); selebihnya lewat tombol Next/Prev.
   Dashboard admin tidak memakai batas ini (arsipnya tetap lengkap). */
const BARIS_PER_HALAMAN = 3;

/* ---------- Kategori topik surat (filter + statistik landing) ----------
   Kategori ditentukan dari kata kunci perihal, urutan dari yang paling
   spesifik. Daftar dan polanya disusun dari perihal nyata tahun 2026
   (3.073 masuk + 606 keluar): keringanan UKT terbanyak, lalu perbaikan,
   gedung/aula, dana, rekomendasi, dan seterusnya. Satu surat masuk ke
   satu kategori pertama yang cocok agar statistik tidak dobel. Surat
   Rahasia tidak dikategorikan di permukaan publik (null) agar topiknya
   tidak bocor lewat filter/statistik. */
const KATEGORI_SURAT = [
  ["ukt", "Keringanan UKT & Beasiswa", /keringanan|keriganan|pengurangan ukt|\bukt\b|beasiswa|slip spp|\bspp\b/],
  ["perbaikan", "Permintaan Perbaikan", /perbaikan|rehabilitasi|renovasi|pemeliharaan|perawatan|kerusakan|\brusak\b|pergantian|service|servis/],
  ["dana", "Permohonan Dana", /(permohonan|pengajuan|permintaan|mohon|pencairan|bantuan).{0,45}(dana|hibah)|dana (kegiatan|operasional|bantuan)/],
  ["gedung", "Izin Penggunaan/Pemakaian Gedung", /(izin|ijin|permohonan|penggunaan|pemakaian|peminjaman|pinjam|mohon).{0,55}(gedung|aula|ruang|ruangan|auditorium|lapangan|balai|tempat|masjid|venue)/],
  ["rekomendasi", "Izin Rekomendasi", /rekomendasi/],
  ["kendaraan", "Kendaraan & Fasilitas", /mobil dinas|kendaraan|transportasi|pemakaian mobil|peminjaman mobil|fasilitas/],
  ["barang", "Barang & Pengadaan", /permintaan barang|pengadaan|\batk\b|inventaris|\bbmn\b|aset|permohonan barang|permintaan blangko/],
  ["undangan", "Undangan & Audiensi", /undangan|undnagan|mengundang|audiensi/],
  ["tugas", "Surat Tugas & Perjalanan Dinas", /surat tugas|penugasan|perjalanan dinas|tugas belajar|\bsppd\b|\bspd\b|\bst dan\b|mohon st\b/],
  ["akademik", "Akademik & Mahasiswa", /ijazah|transkrip|pindah kuliah|mahasiswa|pddikti|wisuda|gelar|penelitian|seminar|ujian|sidang|skripsi|tesis|disertasi|kurikulum|magang|\bkkn\b|akademik|blangko|izin belajar|kuliah/],
  ["kepegawaian", "Kepegawaian", /pangkat|jabatan|pegawai|dosen|\basn\b|\bpns\b|\bcpns\b|mutasi|pensiun|cuti|\bplh\b|\bspk\b|lembur|hukdis|disiplin|kenaikan|pengangkatan|pemberhentian/],
  ["keuangan", "Keuangan & Anggaran", /anggaran|rka-kl|keuangan|pembayaran|pengembalian|pajak|honor|gaji|tunjangan|bendahara|pencairan/],
  ["kerjasama", "Kerja Sama & MoU", /kerja ?sama|\bmou\b|nota kesepahaman|kemitraan/],
  ["laporan", "Laporan, Edaran & Pemberitahuan", /laporan|edaran|pemberitahuan|pengumuman|penyampaian/],
  ["keterangan", "Keterangan, Pernyataan & Pengantar", /surat keterangan|surat pernyataan|surat pengantar|\bsptjm\b|pengantar|pernyataan|keterangan/],
  ["lamaran", "Lamaran Pekerjaan", /lamaran/],
  ["izin", "Perizinan Lainnya", /\bizin\b|\bijin\b|perizinan/],
  ["permohonan", "Permohonan Lainnya", /permohonan|permintaan|mohon|pengajuan|usulan/],
  ["lainnya", "Lainnya", null]
];
const LABEL_KATEGORI = {};
KATEGORI_SURAT.forEach(k => { LABEL_KATEGORI[k[0]] = k[1]; });
function kategoriSurat(r, publik) {
  if (!r) return "lainnya";
  if (publik !== false && isRahasia(r)) return null;
  const perihal = String(r.perihal || r.judulSurat || "").toLowerCase();
  for (const k of KATEGORI_SURAT) {
    if (k[2] && k[2].test(perihal)) return k[0];
  }
  return "lainnya";
}
function hitungKategoriRows(rows) {
  const hasil = {};
  (rows || []).forEach(r => {
    const kat = kategoriSurat(r, true);
    if (kat) hasil[kat] = (hasil[kat] || 0) + 1;
  });
  return hasil;
}
const CACHE_KATEGORI_KEY = "tatasurat_kategori_bulan_v1";
function catatKategoriBulan(ym, masukRows, keluarRows) {
  if (!/^\d{4}-\d{2}$/.test(ym || "")) return;
  state.kategoriBulan[ym] = {
    masuk: hitungKategoriRows(masukRows),
    keluar: hitungKategoriRows(keluarRows),
    waktu: Date.now()
  };
  simpanCacheKategori();
}
function muatCacheKategori() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_KATEGORI_KEY) || "null");
    if (!c || !c.data || Date.now() - c.waktu > 7 * 24 * 60 * 60 * 1000) return;
    Object.keys(c.data).forEach(ym => {
      if (!state.kategoriBulan[ym]) state.kategoriBulan[ym] = c.data[ym];
    });
  } catch (e) { /* abaikan */ }
}
function simpanCacheKategori() {
  try {
    localStorage.setItem(CACHE_KATEGORI_KEY,
      JSON.stringify({ waktu: Date.now(), data: state.kategoriBulan }));
  } catch (e) { /* kuota penuh: abaikan */ }
}
function opsiKategoriHtml(terpilih) {
  return '<option value="">Semua kategori</option>' + KATEGORI_SURAT.map(k =>
    '<option value="' + k[0] + '"' + (k[0] === terpilih ? " selected" : "") + ">" +
    esc(k[1]) + "</option>").join("");
}
const CACHE_PUBLIK_KEY = "tatasurat_publik_v4";
const CACHE_PUBLIK_LAMA_KEY = "tatasurat_publik_v3";
const CACHE_SNAPSHOT_KEY = "tatasurat_snapshot_publik_v1";

/* ---------- Util ---------- */
const $ = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid = () => "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
const bulanIni = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); };
const hariIni = () => { const d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };

/* ---------- Pengarsipan per tahun ---------- */
const tahunBerjalan = () => new Date().getFullYear();
function tahunDariNilai(v) {
  const m = String(v == null ? "" : v).match(/^(\d{4})/);
  const th = m ? Number(m[1]) : NaN;
  return th >= 2000 && th <= 2100 ? th : null;
}
function catatTahunTersedia(daftar) {
  (Array.isArray(daftar) ? daftar : [daftar]).forEach(v => {
    const th = tahunDariNilai(v);
    if (th && !state.tahunTersedia.includes(th)) state.tahunTersedia.push(th);
  });
}
/* Pilihan tahun: semua tahun berdata yang diketahui + tahun berjalan +
   tahun sebelumnya (arsip selalu dapat dibuka) + tahun terpilih. */
function daftarTahunPilihan() {
  const set = new Set(state.tahunTersedia);
  Object.keys(state.ringkasanBulan).forEach(ym => { const th = tahunDariNilai(ym); if (th) set.add(th); });
  Object.keys(state.rekapBackend).forEach(th => set.add(Number(th)));
  set.add(tahunBerjalan()); set.add(tahunBerjalan() - 1); set.add(state.tahunTerpilih);
  return Array.from(set).filter(th => th >= 2000 && th <= 2100).sort((a, b) => b - a);
}
function statusTahun(th) {
  th = Number(th);
  return th === tahunBerjalan() ? "tahun berjalan" : th < tahunBerjalan() ? "arsip" : "mendatang";
}
function labelTahun(th) { return th + " (" + statusTahun(th) + ")"; }
function opsiTahunHtml(terpilih, denganSemua) {
  return (denganSemua ? '<option value="">Semua tahun</option>' : "") +
    daftarTahunPilihan().map(th =>
      '<option value="' + th + '"' + (String(th) === String(terpilih) ? " selected" : "") + ">" + esc(labelTahun(th)) + "</option>").join("");
}
/* Semua pemilih tahun global ([data-tahun-select] di landing & dashboard)
   selalu sinkron; label tahun pada judul seksi ikut diperbarui. Polling
   memanggil ini tanpa mengubah pilihan pengguna. */
function isiPemilihTahun() {
  $$("[data-tahun-select]").forEach(sel => {
    sel.innerHTML = opsiTahunHtml(state.tahunTerpilih, false);
    sel.value = String(state.tahunTerpilih);
  });
  $$(".tahun-label").forEach(el => { el.textContent = "— " + state.tahunTerpilih; });
  $$("[data-tahun-status]").forEach(el => {
    el.textContent = state.tahunTerpilih === tahunBerjalan()
      ? "Menampilkan tahun berjalan " + state.tahunTerpilih
      : "Menampilkan arsip " + state.tahunTerpilih;
  });
}
/* Bulan-bulan dalam satu tahun, terbaru lebih dulu. Tahun berjalan hanya
   sampai bulan ini; tahun arsip/mendatang menampilkan 12 bulan penuh. */
function bulanDalamTahun(th) {
  th = Number(th);
  const batas = th === tahunBerjalan() ? new Date().getMonth() + 1 : 12;
  const out = [];
  for (let m = batas; m >= 1; m--) out.push(th + "-" + String(m).padStart(2, "0"));
  return out;
}
function bulanBawaanTahun(th) {
  th = Number(th);
  if (th === tahunBerjalan()) return bulanIni();
  const berdata = bulanDalamTahun(th).filter(ym => {
    const r = state.ringkasanBulan[ym] || {};
    return (r.masuk || 0) + (r.keluar || 0) + (r.distribusi || 0) + (r.sk || 0) > 0;
  });
  return berdata[0] || th + "-12";
}
function sinkronBulanLanding() {
  const bawaan = bulanBawaanTahun(state.tahunTerpilih);
  isiDropdownBulan();
  const selR = $("#riwayatBulan"), selD = $("#distribusiBulan");
  if (selR) selR.value = bawaan;
  if (selD) selD.value = bawaan;
  const selSk = $("#skTahun");
  if (selSk) selSk.value = String(state.tahunTerpilih);
  const selSkB = $("#skBulan");
  if (selSkB) selSkB.value = "";
}
/* Ganti tahun arsip yang ditampilkan di seluruh landing (statistik,
   galeri, riwayat, distribusi, SK, rekap). Data tidak dihapus/dipindah. */
function gantiTahun(th, opsi) {
  th = tahunDariNilai(th);
  if (!th) return;
  state.tahunTerpilih = th;
  state.halaman = { riwayat: 1, distribusi: 1, sk: 1 };
  isiPemilihTahun();
  sinkronBulanLanding();
  if (state.publik) isiDropdownSk(state.publik.arsipSk || []);
  renderGaleri(); renderStatistikTahun(); renderRekapPublik(); renderSkPublik(); renderStatistikKategori();
  if (!opsi || !opsi.tanpaMuat) {
    if (!$("#landing").hidden) { lengkapiRingkasanBulan(); loadPublik(); }
  }
}
function tglIndo(iso) {
  if (!iso) return "-";
  const d = new Date(String(iso).slice(0, 10) + "T00:00:00");
  if (isNaN(d)) return esc(iso);
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
}
function tglSingkat(iso) {
  if (!iso) return "-";
  const d = new Date(String(iso).slice(0, 10) + "T00:00:00");
  return isNaN(d) ? esc(iso) : d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}
function waktuIndo(v) {
  if (!v) return "-";
  if (typeof v === "object") v = v.waktu || v.keterangan || "";
  const d = new Date(v);
  return isNaN(d) ? String(v) : d.toLocaleString("id-ID", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }) + " WIB";
}
let toastTimer;
function toast(msg, isError) {
  const t = $("#toast"); t.textContent = msg; t.className = "toast" + (isError ? " error" : ""); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 4200);
}
/* ---------- Notifikasi real-time pembaruan distribusi ----------
   Banner meluncur di bagian atas landing page (juga tampil di APK
   karena APK memuat situs live) untuk setiap pembaruan distribusi
   bulan berjalan sejak polling sebelumnya: distribusi baru yang
   tercatat/terkirim maupun perubahan status (mis. Terkirim ->
   Diterima/Selesai). Data pertama yang termuat menjadi garis dasar
   (data lama tidak dibanjiri notifikasi), snapshot status di memori
   membuat payload yang sama tidak berulang, surat Rahasia tersamar,
   dan foto/lampiran privat tidak pernah ditampilkan. Polling tetap
   45 detik yang sudah ada, tanpa panggilan tambahan. Notifikasi saat
   aplikasi tertutup (push Android) butuh layanan push terpisah. */
const statusNotifDist = r => String((r && r.status) || "").trim().toLowerCase() || "menunggu";
const labelStatusNotifDist = status => ({
  menunggu: "Menunggu", terkirim: "Terkirim",
  diterima: "Diterima", selesai: "Selesai"
}[status] || (status ? status.charAt(0).toUpperCase() + status.slice(1) : "Menunggu"));
const peringkatStatusNotifDist = status => ({
  menunggu: 0, terkirim: 1, diterima: 2, selesai: 3
}[status] == null ? 4 : { menunggu: 0, terkirim: 1, diterima: 2, selesai: 3 }[status]);
/* Backend publik tidak selalu mengirim id/sifat, jadi identitas memakai
   id bila ada atau gabungan field yang stabil untuk satu penerima.
   Status sengaja tidak masuk identitas agar transisinya terdeteksi. */
function identitasNotifDist(r) {
  if (r && r.id) return "id:" + String(r.id);
  return ["nomorSurat", "judulSurat", "namaPenerima", "jabatan",
    "instansiPenerima", "tanggal"].map(f =>
      String((r && r[f]) || "").trim().toLowerCase()).join("|");
}
function snapshotNotifDist(rows) {
  const snapshot = {};
  (rows || []).forEach(r => {
    if (!r || typeof r !== "object") return;
    const id = identitasNotifDist(r), status = statusNotifDist(r);
    if (!snapshot[id]) snapshot[id] = { jumlah: {}, contoh: {} };
    snapshot[id].jumlah[status] = (snapshot[id].jumlah[status] || 0) + 1;
    if (!snapshot[id].contoh[status]) snapshot[id].contoh[status] = r;
  });
  return snapshot;
}
function jenisNotifDist(statusBaru, baru) {
  if (statusBaru === "diterima") return "Surat berhasil diterima";
  if (statusBaru === "selesai") return "Distribusi surat selesai";
  if (statusBaru === "terkirim") return "Surat terkirim untuk didistribusikan";
  if (statusBaru === "menunggu")
    return baru ? "Distribusi surat baru tercatat" : "Distribusi surat menunggu pengantaran";
  return "Pembaruan distribusi surat";
}
function deteksiNotifikasiDistribusi(rows, bulanDist) {
  if (bulanDist !== bulanIni()) return [];
  const snapshotBaru = snapshotNotifDist(rows);
  /* Garis dasar: muatan pertama bulan berjalan (termasuk pergantian
     bulan saat halaman tetap terbuka) tidak dinotifikasikan. */
  catatDistribusiTerbaru(rows);
  if (!state.notifDistBaseline || state.notifDistBulan !== bulanDist) {
    state.notifDistBaseline = true;
    state.notifDistBulan = bulanDist;
    state.notifDistSnapshot = snapshotBaru;
    return [];
  }
  const snapshotLama = state.notifDistSnapshot || {};
  const peristiwa = [];
  Object.keys(snapshotBaru).forEach(id => {
    const baru = snapshotBaru[id], lama = snapshotLama[id];
    if (!lama) {
      Object.keys(baru.jumlah).forEach(status => {
        for (let i = 0; i < baru.jumlah[status]; i++)
          peristiwa.push({ baris: baru.contoh[status], statusBaru: status,
            statusSebelumnya: "", baru: true });
      });
      return;
    }
    /* Bandingkan jumlah per status (bukan sekadar ada/tidak) agar baris
       identik yang bertambah tetap terdeteksi dan payload duplikat
       yang sama persis tidak memunculkan banner lagi. Selisih positif
       yang berpasangan dengan selisih negatif = transisi status;
       sisa positif = distribusi baru; penghapusan tidak dinotifikasikan. */
    const statusSemua = Array.from(new Set(
      Object.keys(lama.jumlah).concat(Object.keys(baru.jumlah))));
    const naik = [], turun = [];
    statusSemua.forEach(status => {
      const selisih = (baru.jumlah[status] || 0) - (lama.jumlah[status] || 0);
      if (selisih > 0) naik.push({ status: status, jumlah: selisih });
      else if (selisih < 0) turun.push({ status: status, jumlah: -selisih });
    });
    const urutStatus = (a, b) =>
      peringkatStatusNotifDist(a.status) - peringkatStatusNotifDist(b.status);
    naik.sort(urutStatus); turun.sort(urutStatus);
    let iNaik = 0, iTurun = 0;
    while (iNaik < naik.length && iTurun < turun.length) {
      const n = Math.min(naik[iNaik].jumlah, turun[iTurun].jumlah);
      for (let i = 0; i < n; i++)
        peristiwa.push({ baris: baru.contoh[naik[iNaik].status],
          statusBaru: naik[iNaik].status,
          statusSebelumnya: turun[iTurun].status, baru: false });
      naik[iNaik].jumlah -= n; turun[iTurun].jumlah -= n;
      if (!naik[iNaik].jumlah) iNaik++;
      if (!turun[iTurun].jumlah) iTurun++;
    }
    while (iNaik < naik.length) {
      for (let i = 0; i < naik[iNaik].jumlah; i++)
        peristiwa.push({ baris: baru.contoh[naik[iNaik].status],
          statusBaru: naik[iNaik].status, statusSebelumnya: "", baru: true });
      iNaik++;
    }
  });
  state.notifDistSnapshot = snapshotBaru;
  if (!peristiwa.length) return [];
  /* Antre maksimal 5 banner; sisanya diringkas satu banner. Semua
     peristiwa juga dicatat ke riwayat panel lonceng + badge. */
  const tampil = peristiwa.slice(0, 5);
  state.notifDistAntrean.push.apply(state.notifDistAntrean, tampil);
  if (peristiwa.length > tampil.length)
    state.notifDistAntrean.push({ ringkasan: peristiwa.length - tampil.length });
  catatRiwayatNotifikasi(peristiwa);
  tampilNotifikasiDistribusi();
  return peristiwa;
}
/* Format satu peristiwa notifikasi (dipakai banner + panel lonceng).
   Surat Rahasia tersamar penuh: tanpa perihal/nomor/penerima. */
function formatNotifDist(item) {
  let judul, rincian, meta, ikon;
  if (item.ringkasan) {
    judul = item.ringkasan + " pembaruan distribusi lain";
    rincian = "Lihat Riwayat Distribusi untuk rinciannya.";
    meta = "";
    ikon = '<path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6"/><path d="M10 20a2 2 0 0 0 4 0"/>';
  } else {
    const baris = item.baris || {};
    const rahasia = isRahasia(baris) ||
      String(baris.sifatSurat || "").trim().toLowerCase() === "rahasia";
    const jenis = jenisNotifDist(item.statusBaru, item.baru);
    judul = rahasia ? jenis.replace(/^Surat/, "Surat rahasia")
      .replace(/^Distribusi surat/, "Distribusi surat rahasia")
      .replace(/^Pembaruan distribusi surat/, "Pembaruan distribusi surat rahasia")
      : jenis;
    if (rahasia) {
      rincian = "Ada pembaruan distribusi surat rahasia.";
    } else {
      const kataPenerima = item.statusBaru === "diterima" || item.statusBaru === "selesai"
        ? "diterima " : item.statusBaru === "terkirim" ? "menuju " : "untuk ";
      rincian = (baris.judulSurat || baris.nomorSurat || "Surat") +
        (baris.namaPenerima ? " — " + kataPenerima + baris.namaPenerima : "") +
        (baris.instansiPenerima ? " · " + baris.instansiPenerima : "");
    }
    const statusMeta = item.statusSebelumnya
      ? labelStatusNotifDist(item.statusSebelumnya) + " → " +
        labelStatusNotifDist(item.statusBaru)
      : "Status: " + labelStatusNotifDist(item.statusBaru);
    const waktu = baris.updatedAt || baris.createdAt
      ? waktuIndo(baris.updatedAt || baris.createdAt)
      : (baris.tanggal ? tglSingkat(baris.tanggal) : "");
    meta = [rahasia ? "" : baris.nomorSurat, statusMeta, waktu]
      .filter(Boolean).join(" · ");
    ikon = item.statusBaru === "diterima" || item.statusBaru === "selesai"
      ? '<path d="m4 12.5 5 5L20 6.5"/>'
      : item.statusBaru === "terkirim"
        ? '<path d="m21 3-9.5 9.5"/><path d="M21 3 14 21l-2.5-8.5L3 10z"/>'
        : '<path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6"/><path d="M10 20a2 2 0 0 0 4 0"/>';
  }
  return { judul: judul, rincian: rincian, meta: meta, ikon: ikon };
}
/* ---------- Ikon lonceng notifikasi di sudut atas ----------
   Badge = pembaruan distribusi terdeteksi yang belum dilihat.
   Ketuk lonceng membuka daftar pembaruan terakhir; banner real-time
   yang sudah ada tetap berjalan seperti sebelumnya. */
const CACHE_NOTIF_KEY = "tatasurat_notif_distribusi_v1";
function simpanCacheNotifikasi() {
  try {
    localStorage.setItem(CACHE_NOTIF_KEY, JSON.stringify({
      riwayat: state.notifRiwayat.slice(0, 30),
      belumDibaca: state.notifBelumDibaca
    }));
  } catch (e) { /* abaikan */ }
}
function muatCacheNotifikasi() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_NOTIF_KEY) || "null");
    if (!c) return;
    state.notifRiwayat = Array.isArray(c.riwayat) ? c.riwayat.slice(0, 30) : [];
    state.notifBelumDibaca = Math.max(0, Number(c.belumDibaca) || 0);
  } catch (e) { /* abaikan */ }
}
function renderBadgeNotifikasi() {
  $$("[data-notif-badge]").forEach(b => {
    b.hidden = !state.notifBelumDibaca;
    b.textContent = state.notifBelumDibaca > 99 ? "99+" : String(state.notifBelumDibaca);
  });
  $$("[data-btn-notif]").forEach(b => b.setAttribute("aria-label",
    "Notifikasi pembaruan distribusi" + (state.notifBelumDibaca
      ? ", " + state.notifBelumDibaca + " belum dilihat" : "")));
}
function catatRiwayatNotifikasi(peristiwa) {
  const kini = new Date().toISOString();
  peristiwa.forEach(item => {
    const f = formatNotifDist(item);
    state.notifRiwayat.unshift({ judul: f.judul, rincian: f.rincian,
      meta: f.meta, waktu: kini });
  });
  state.notifRiwayat = state.notifRiwayat.slice(0, 30);
  state.notifBelumDibaca += peristiwa.length;
  simpanCacheNotifikasi();
  renderBadgeNotifikasi();
  renderPanelNotifikasi();
}
/* Distribusi terakhir bulan berjalan untuk isi panel sebelum ada
   pembaruan terdeteksi; tidak menambah badge. */
function catatDistribusiTerbaru(rows) {
  state.notifTerbaru = (rows || []).slice()
    .sort((a, b) => String(b.tanggal || "").localeCompare(String(a.tanggal || "")))
    .slice(0, 8)
    .map(r => formatNotifDist({ baris: r,
      statusBaru: statusNotifDist(r), statusSebelumnya: "", baru: false }));
  renderPanelNotifikasi();
}
function renderPanelNotifikasi() {
  const isi = $("#notifPanelIsi");
  if (!isi) return;
  const itemHtml = (n, baru) => '<article class="notif-item' + (baru ? " baru" : "") + '">' +
    "<strong>" + esc(n.judul) + "</strong><span>" + esc(n.rincian) + "</span>" +
    (n.meta ? "<small>" + esc(n.meta) + "</small>" : "") +
    (n.waktu ? "<small>Terdeteksi " + esc(waktuIndo(n.waktu)) + "</small>" : "") +
    "</article>";
  let html = "";
  if (state.notifRiwayat.length) {
    html += '<p class="notif-panel-sub">Pembaruan terdeteksi</p>' +
      state.notifRiwayat.slice(0, 15).map((n, i) =>
        itemHtml(n, i < state.notifBelumDibaca)).join("");
  }
  if (state.notifTerbaru.length) {
    html += '<p class="notif-panel-sub">Distribusi terakhir bulan ini</p>' +
      state.notifTerbaru.slice(0, 5).map(n => itemHtml(n, false)).join("");
  }
  isi.innerHTML = html ||
    '<p class="muted small">Belum ada pembaruan distribusi yang terdeteksi. ' +
    "Pembaruan baru akan muncul di sini dan sebagai banner di bagian atas halaman.</p>";
}
function pasangNotifikasi() {
  muatCacheNotifikasi();
  renderBadgeNotifikasi();
  renderPanelNotifikasi();
  const panel = $("#notifPanel");
  if (!panel) return;
  const tutup = () => {
    panel.hidden = true;
    $$("[data-btn-notif]").forEach(b => b.setAttribute("aria-expanded", "false"));
  };
  $$("[data-btn-notif]").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation();
    const buka = panel.hidden;
    if (buka) {
      renderPanelNotifikasi();
      panel.hidden = false;
      b.setAttribute("aria-expanded", "true");
      /* Sudah dilihat: badge dikosongkan setelah panel dibuka. */
      if (state.notifBelumDibaca) {
        state.notifBelumDibaca = 0;
        simpanCacheNotifikasi();
        renderBadgeNotifikasi();
      }
    } else tutup();
  }));
  const btnTutup = $("#notifPanelTutup");
  if (btnTutup) btnTutup.addEventListener("click", tutup);
  const btnLihat = $("#notifLihatDistribusi");
  if (btnLihat) btnLihat.addEventListener("click", () => {
    tutup();
    if (!$("#dashboard").hidden) renderDashView("arsip-distribusi");
    else tampilkanTampilan("distribusi", "distribusi-publik");
  });
  document.addEventListener("click", e => {
    if (!panel.hidden && !panel.contains(e.target) &&
        !e.target.closest("[data-btn-notif]")) tutup();
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") tutup(); });
}
function tampilNotifikasiDistribusi() {
  const wadah = $("#notifDistribusi");
  if (!wadah || state.notifDistAktif || !state.notifDistAntrean.length) return;
  const item = state.notifDistAntrean.shift();
  state.notifDistAktif = true;
  const f = formatNotifDist(item);
  wadah.innerHTML = '<div class="notif-dist-kartu" role="status">' +
    '<span class="notif-dist-ikon" aria-hidden="true"><svg viewBox="0 0 24 24">' + f.ikon + "</svg></span>" +
    '<span class="notif-dist-teks"><strong>' + esc(f.judul) + "</strong>" +
    "<span>" + esc(f.rincian) + "</span>" +
    (f.meta ? '<small>' + esc(f.meta) + "</small>" : "") + "</span>" +
    '<button type="button" class="notif-dist-tutup" aria-label="Tutup notifikasi">×</button></div>';
  const tutup = () => {
    clearTimeout(state.notifDistTimer);
    wadah.innerHTML = "";
    state.notifDistAktif = false;
    tampilNotifikasiDistribusi();
  };
  wadah.querySelector(".notif-dist-tutup").addEventListener("click", tutup);
  state.notifDistTimer = setTimeout(tutup, 9000);
}
/* Bila pengguna sedang membuka arsip bulan lain, distribusi bulan
   berjalan tetap dicek berkala (lebih jarang) agar notifikasi tidak
   terlewat, tanpa membebani backend lama. */
async function cekDistribusiTerkini() {
  if (DEMO || state.notifDistMemuat || document.hidden || $("#landing").hidden ||
      state.memuatPublik || state.melengkapiRingkasan) return;
  if (($("#distribusiBulan") || {}).value === bulanIni()) return;
  if (Date.now() - state.notifDistCekTerakhir < 85000) return;
  state.notifDistCekTerakhir = Date.now();
  state.notifDistMemuat = true;
  try {
    const data = await api("publicData", { tahun: new Date().getFullYear(),
      bulan: bulanIni(), bulanDistribusi: bulanIni() }, { percobaan: 1 });
    deteksiNotifikasiDistribusi(data.distribusi || [], bulanIni());
  } catch (e) { /* polling berikutnya mencoba lagi */ }
  finally { state.notifDistMemuat = false; }
}
function openModal(title, bodyHtml, footHtml, wide) {
  if (!String(title || "").trim() && !String(bodyHtml || "").trim()) return;
  $("#modalTitle").textContent = title;
  $("#modalBody").innerHTML = bodyHtml;
  $("#modalFoot").innerHTML = footHtml || '<button type="button" class="btn btn-outline" data-close-modal>Tutup</button>';
  $(".modal").classList.toggle("wide", !!wide);
  $("#modalBackdrop").hidden = false;
}
function closeModal() { $("#modalBackdrop").hidden = true; $("#modalBody").innerHTML = ""; }
document.addEventListener("click", e => {
  if (e.target.closest("[data-close-modal]") || e.target === $("#modalBackdrop")) closeModal();
});
document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

/* ---------- Mode Demo: data contoh di localStorage ---------- */
const DEMO_KEY = "tatasurat_demo_v1";
function seedDemo() {
  const b = bulanIni(), t = hariIni();
  const d = n => b + "-" + String(Math.min(n, 28)).padStart(2, "0");
  /* Contoh arsip tahun sebelumnya agar pemilih tahun/rekap dapat dicoba. */
  const thLalu = tahunBerjalan() - 1, bLalu = thLalu + "-12";
  const dLalu = n => bLalu + "-" + String(Math.min(n, 28)).padStart(2, "0");
  return {
    surat_masuk: [
      { id: "demo-sm-1", nomorSurat: "B-101/Un.08/PP.00.9/" + b, tanggalSurat: d(2), tanggalTerima: d(3), pengirim: "Fakultas Syariah dan Hukum", perihal: "Permohonan persetujuan kegiatan seminar nasional", ditujukan: "Rektor " + NAMA_INSTANSI, status: "Diproses", sifat: "Biasa", lampiranUrl: "" },
      { id: "demo-sm-2", nomorSurat: "B-102/Un.08/KP.01/" + b, tanggalSurat: d(5), tanggalTerima: d(6), pengirim: "Biro AUPK", perihal: "Undangan rapat koordinasi kepegawaian", ditujukan: "Rektor " + NAMA_INSTANSI, status: "Didisposisikan", sifat: "Penting", lampiranUrl: "" },
      { id: "demo-sm-3", nomorSurat: "RHS-01/" + b, tanggalSurat: d(7), tanggalTerima: d(7), pengirim: "SPI", perihal: "Dokumen pemeriksaan internal", ditujukan: "Rektor " + NAMA_INSTANSI, status: "Diterima", sifat: "Rahasia", lampiranUrl: "" },
      { id: "demo-sm-lalu-1", nomorSurat: "B-900/Un.08/PP.00.9/" + bLalu, tanggalSurat: dLalu(10), tanggalTerima: dLalu(11), pengirim: "Fakultas Dakwah dan Komunikasi", perihal: "Laporan kegiatan pengabdian masyarakat tahun " + thLalu, ditujukan: "Rektor " + NAMA_INSTANSI, status: "Diarsipkan", sifat: "Biasa", lampiranUrl: "" },
      { id: "demo-sm-lalu-2", nomorSurat: "B-901/Un.08/KP.01/" + bLalu, tanggalSurat: dLalu(15), tanggalTerima: dLalu(16), pengirim: "Biro AAKK", perihal: "Rekap wisuda dan ijazah tahun " + thLalu, ditujukan: "Rektor " + NAMA_INSTANSI, status: "Diarsipkan", sifat: "Biasa", lampiranUrl: "" }
    ],
    surat_keluar: [
      { id: "demo-sk-1", nomorSurat: "B-201/Un.08/R/HM.01/" + b, tanggalSurat: d(4), tanggalKirim: d(5), tujuan: "Seluruh Fakultas dan Unit", perihal: "Edaran pelaksanaan apel pagi dan disiplin kerja", status: "Terkirim", sifat: "Biasa", lampiranUrl: "" },
      { id: "demo-sk-2", nomorSurat: "B-202/Un.08/R/PP.00/" + b, tanggalSurat: d(9), tanggalKirim: "", tujuan: "Kementerian Agama RI", perihal: "Laporan capaian kinerja triwulan", status: "Ditandatangani", sifat: "Penting", lampiranUrl: "" },
      { id: "demo-sk-lalu-1", nomorSurat: "B-800/Un.08/R/HM.01/" + bLalu, tanggalSurat: dLalu(12), tanggalKirim: dLalu(13), tujuan: "Seluruh Fakultas dan Unit", perihal: "Edaran penutupan tahun anggaran " + thLalu, status: "Diarsipkan", sifat: "Biasa", lampiranUrl: "" }
    ],
    surat_distribusi: [
      { id: "demo-sd-1", nomorSurat: "B-201/Un.08/R/HM.01/" + b, tanggalSurat: d(4), perihal: "Edaran pelaksanaan apel pagi dan disiplin kerja", suratKeluarId: "demo-sk-1", fotoUrl: "", petugasPengirim: "Irfani", catatan: "" }
    ],
    distribusi: [
      { id: "demo-d-1", suratDistribusiId: "demo-sd-1", nomorSurat: "B-201/Un.08/R/HM.01/" + b, judulSurat: "Edaran pelaksanaan apel pagi dan disiplin kerja", tanggal: d(5), namaPenerima: "Dekan Fakultas Syariah dan Hukum", jabatan: "Dekan", instansiPenerima: "Fakultas Syariah dan Hukum", petugasPengirim: "Irfani", status: "Diterima", lampiranUrl: "" },
      { id: "demo-d-2", suratDistribusiId: "demo-sd-1", nomorSurat: "B-201/Un.08/R/HM.01/" + b, judulSurat: "Edaran pelaksanaan apel pagi dan disiplin kerja", tanggal: d(5), namaPenerima: "Kepala UPT Perpustakaan", jabatan: "Kepala UPT", instansiPenerima: "UPT Perpustakaan", petugasPengirim: "Irfani", status: "Terkirim", lampiranUrl: "" },
      { id: "demo-d-lalu-1", suratDistribusiId: "", nomorSurat: "B-800/Un.08/R/HM.01/" + bLalu, judulSurat: "Edaran penutupan tahun anggaran " + thLalu, tanggal: dLalu(14), namaPenerima: "Dekan Fakultas Dakwah dan Komunikasi", jabatan: "Dekan", instansiPenerima: "Fakultas Dakwah dan Komunikasi", petugasPengirim: "Irfani", status: "Diterima", lampiranUrl: "" }
    ],
    arsip_sk: [
      { id: "demo-ask-1", nomorSk: "SK-001/Un.08/R/KP.07/" + new Date().getFullYear(), tanggalSk: d(3), judul: "Penetapan panitia wisuda sarjana", kategori: "Penetapan", penandatangan: "Rektor " + NAMA_INSTANSI, pdfUrl: CFG.LINK_DRIVE_SK || "" },
      { id: "demo-ask-2", nomorSk: "SK-002/Un.08/R/KP.07/" + new Date().getFullYear(), tanggalSk: d(8), judul: "Pengangkatan tim penyusun borang akreditasi", kategori: "Pengangkatan", pdfUrl: CFG.LINK_DRIVE_SK || "" },
      { id: "demo-ask-lalu-1", nomorSk: "SK-900/Un.08/R/KP.07/" + thLalu, tanggalSk: dLalu(18), judul: "Penetapan kalender akademik tahun " + thLalu, kategori: "Penetapan", penandatangan: "Rektor " + NAMA_INSTANSI, pdfUrl: CFG.LINK_DRIVE_SK || "" }
    ],
    pengumuman: [
      { id: "demo-p-1", judul: "Layanan persuratan", isi: "Pengajuan surat masuk dan keluar dilayani pada hari kerja pukul 08.00–16.30 WIB di Bagian Tata Usaha Rektorat.", tanggal: t, aktif: true }
    ],
    penerima: [
      { id: "demo-r-1", nama: "Dekan Fakultas Syariah dan Hukum", jabatan: "Dekan", instansi: "Fakultas Syariah dan Hukum", keterangan: "" },
      { id: "demo-r-2", nama: "Kepala UPT Perpustakaan", jabatan: "Kepala UPT", instansi: "UPT Perpustakaan", keterangan: "" },
      { id: "demo-r-3", nama: "Direktur Pascasarjana", jabatan: "Direktur", instansi: "Pascasarjana", keterangan: "" }
    ],
    pengaturan: [{ id: "utama", judul: CFG.JUDUL || "Manajemen Tata Persuratan", subjudul: CFG.SUBJUDUL || "", fotoHero: "[]", fotoInformasi: "" }]
  };
}
function demoDb() {
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { /* abaikan */ }
  const db = seedDemo();
  try { localStorage.setItem(DEMO_KEY, JSON.stringify(db)); } catch (e) { /* abaikan */ }
  return db;
}
function demoSave(db) { try { localStorage.setItem(DEMO_KEY, JSON.stringify(db)); } catch (e) { /* abaikan */ } }
const DATE_FIELD = { surat_masuk: "tanggalTerima", surat_keluar: "tanggalSurat", distribusi: "tanggal", surat_distribusi: "tanggalSurat", arsip_sk: "tanggalSk", pengumuman: "tanggal" };
function filterRows(rows, collection, cari, bulan, tahun) {
  let out = rows.slice();
  const df = DATE_FIELD[collection];
  if (bulan && df) out = out.filter(r => String(r[df] || r.tanggalSurat || "").slice(0, 7) === bulan);
  if (tahun && df) out = out.filter(r => String(r[df] || r.tanggalSurat || "").slice(0, 4) === String(tahun));
  if (cari) {
    const q = cari.toLowerCase();
    out = out.filter(r => Object.values(r).join(" ").toLowerCase().includes(q));
  }
  out.sort((a, b2) => String(b2[df] || b2.tanggalSurat || "").localeCompare(String(a[df] || a.tanggalSurat || "")));
  return out;
}
function demoApi(action, payload) {
  const db = demoDb(); payload = payload || {};
  if (action === "ping") return { nama: "TataSurat (Demo)", waktu: new Date().toISOString() };
  if (action === "login") {
    if (payload.password !== "demo") throw new Error("Kata sandi demo salah. Gunakan kata sandi: demo");
    if (!ROLES[payload.role]) throw new Error("Peran tidak dikenal.");
    return { token: "demo-token", role: payload.role, namaRole: ROLES[payload.role] };
  }
  if (action === "publicData") {
    /* Kontrak pengarsipan per tahun (juga diharapkan dari backend asli):
       payload {tahun, bulan, bulanDistribusi}; statistik = tahun terpilih,
       statistikTotal = semua tahun, daftarTahun + ringkasanBulan (termasuk
       sk) mencakup semua tahun berdata, rekapTahunan = rincian 12 bulan. */
    const tahun = tahunDariNilai(payload.tahun) || tahunBerjalan();
    const bulan = payload.bulan || bulanBawaanTahun(tahun);
    const bulanDist = payload.bulanDistribusi || bulan;
    const peng = db.pengaturan[0] || {};
    const ringkasanBulan = (() => { const r = {};
      const catat = (ym, k) => { if (/^\d{4}-\d{2}$/.test(ym || "")) { r[ym] = r[ym] || { masuk: 0, keluar: 0, distribusi: 0, sk: 0 }; r[ym][k]++; } };
      db.surat_masuk.forEach(x => catat(String(x.tanggalTerima || x.tanggalSurat || "").slice(0, 7), "masuk"));
      db.surat_keluar.forEach(x => catat(String(x.tanggalSurat || x.tanggalKirim || "").slice(0, 7), "keluar"));
      db.distribusi.forEach(x => catat(String(x.tanggal || "").slice(0, 7), "distribusi"));
      db.arsip_sk.forEach(x => catat(String(x.tanggalSk || "").slice(0, 7), "sk")); return r; })();
    const perBulan = [];
    for (let m = 1; m <= 12; m++) {
      const ym = tahun + "-" + String(m).padStart(2, "0");
      const r = ringkasanBulan[ym] || { masuk: 0, keluar: 0, distribusi: 0, sk: 0 };
      perBulan.push({ bulan: ym, masuk: r.masuk, keluar: r.keluar, distribusi: r.distribusi, sk: r.sk });
    }
    const jumlah = k => perBulan.reduce((a, r) => a + r[k], 0);
    return {
      tahun: tahun,
      daftarTahun: Array.from(new Set(Object.keys(ringkasanBulan).map(ym => Number(ym.slice(0, 4)))
        .concat([tahunBerjalan(), tahunBerjalan() - 1]))).sort((a, b) => b - a),
      pengaturan: { judul: peng.judul || CFG.JUDUL, subjudul: peng.subjudul || CFG.SUBJUDUL, fotoHero: parseFotoHero(peng.fotoHero), fotoInformasi: parseFotoInformasi(peng.fotoInformasi) },
      statistik: { suratMasuk: jumlah("masuk"), suratKeluar: jumlah("keluar"), distribusi: jumlah("distribusi"), sk: jumlah("sk") },
      statistikTotal: { suratMasuk: db.surat_masuk.length, suratKeluar: db.surat_keluar.length, distribusi: db.distribusi.length, sk: db.arsip_sk.length },
      rekapTahunan: { tahun: tahun, totalMasuk: jumlah("masuk"), totalKeluar: jumlah("keluar"),
        totalDistribusi: jumlah("distribusi"), totalSk: jumlah("sk"), perBulan: perBulan },
      suratMasuk: filterRows(db.surat_masuk, "surat_masuk", "", bulan),
      suratKeluar: filterRows(db.surat_keluar, "surat_keluar", "", bulan),
      distribusi: filterRows(db.distribusi, "distribusi", "", bulanDist),
      arsipSk: filterRows(db.arsip_sk, "arsip_sk", "", ""),
      ringkasanBulan: ringkasanBulan,
      pengumuman: db.pengumuman.filter(p => p.aktif !== false && p.aktif !== "false"),
      sinkronisasi: { surat: null, distribusi: null, sk: null }
    };
  }
  if (action === "adminData") {
    const th = payload.tahun || tahunBerjalan();
    const perTahun = ["surat_masuk", "distribusi", "surat_distribusi", "arsip_sk"];
    const collections = {};
    perTahun.forEach(c => collections[c] = filterRows(db[c] || [], c, "", "", th));
    ["surat_keluar", "pengumuman", "penerima", "pengaturan"].forEach(c =>
      collections[c] = filterRows(db[c] || [], c, "", "", ""));
    return { tahun: th, collections: collections };
  }
  if (action === "list") {
    const rows = filterRows(db[payload.collection] || [], payload.collection, payload.cari || "", payload.bulan || "", payload.tahun || "");
    return { rows: payload.limit ? rows.slice(0, payload.limit) : rows, total: rows.length };
  }
  if (action === "save") {
    const col = payload.collection, rec = Object.assign({}, payload.record);
    if (!db[col]) db[col] = [];
    if (col === "pengaturan") rec.id = "utama";
    if (!rec.id) { rec.id = uid(); db[col].push(rec); }
    else {
      const i = db[col].findIndex(r => r.id === rec.id);
      if (i >= 0) db[col][i] = Object.assign({}, db[col][i], rec); else db[col].push(rec);
    }
    demoSave(db); return { record: rec };
  }
  if (action === "delete") {
    db[payload.collection] = (db[payload.collection] || []).filter(r => r.id !== payload.id);
    demoSave(db); return { id: payload.id };
  }
  if (action === "uploadFile") {
    return { fileId: "demo-" + uid(), url: "data:" + (payload.mime || "application/octet-stream") + ";base64," + (payload.base64 || "") };
  }
  throw new Error("Action tidak dikenal: " + action);
}

/* ---------- API backend Apps Script ---------- */
/* Panggilan publicData yang sama digabung: loadPublik, pelengkapan
   12 bulan, polling, dan cek distribusi tidak lagi meminta bulan yang
   sama berkali-kali bersamaan. Hasil segar dipakai ulang 15 detik
   (stale-while-revalidate singkat); salinan dikembalikan agar mutasi
   pemanggil tidak menimpa cache. */
const janjiPublik = new Map(), hasilPublik = new Map();
const salinJson = v => v == null ? v : JSON.parse(JSON.stringify(v));
/* Panggilan BACA yang aman/idempoten dicoba ulang diam-diam bila
   server dingin/lambat (rekapTahun dingin terukur 28 detik, mepet
   batas lama 30 detik sehingga peringatan "terlalu lama" muncul
   padahal data hampir tiba). Aksi tulis (login/save/delete/upload)
   TIDAK pernah diulang di sini agar tidak menggandakan data;
   upload punya retry-nya sendiri. Panggilan latar berkala
   (polling/pelengkapan bulan) memakai opsi.percobaan=1 karena
   siklus berikutnya sudah menjadi percobaan ulangnya. */
const AKSI_BACA_ULANG = { publicData: 3, rekapTahun: 3, list: 2, adminData: 2 };
async function apiBacaUlang(action, payload, opsi) {
  const maks = (opsi && opsi.percobaan) || AKSI_BACA_ULANG[action] || 1;
  let terakhir = null;
  for (let i = 1; i <= maks; i++) {
    try { return await apiMentah(action, payload, opsi); }
    catch (e) {
      terakhir = e;
      /* Kesalahan dari server (ok:false, mis. action tidak dikenal di
         backend lama) tidak akan berubah dengan pengulangan. */
      if (e && e.dariServer) throw e;
      if (i < maks) await new Promise(res => setTimeout(res, i * 2500));
    }
  }
  throw terakhir;
}
async function api(action, payload, opsi) {
  if (DEMO) return demoApi(action, payload);
  if (action === "publicData") {
    const kunci = JSON.stringify(payload || {});
    const hasil = hasilPublik.get(kunci);
    if (hasil && Date.now() - hasil.waktu < 15000) return salinJson(hasil.data);
    if (janjiPublik.has(kunci)) return salinJson(await janjiPublik.get(kunci));
    const janji = apiBacaUlang(action, payload, opsi).then(data => {
      hasilPublik.set(kunci, { waktu: Date.now(), data: data });
      return data;
    }).finally(() => janjiPublik.delete(kunci));
    janjiPublik.set(kunci, janji);
    return salinJson(await janji);
  }
  return apiBacaUlang(action, payload, opsi);
}
async function apiMentah(action, payload, opsi) {
  let res;
  /* Upload berkas lewat Apps Script bisa jauh lebih lama dari panggilan
     biasa, apalagi dari APK di jaringan seluler: batas waktunya 120 detik
     agar tidak putus di tengah saat berkas sebenarnya sedang terkirim. */
  /* Batas waktu per jenis: baca besar (publicData/list admin) 60 detik,
     rekap kecil 45 detik, tulis 45 detik, upload 120 detik. */
  const batasMs = (opsi && opsi.batasMs) || (action === "uploadFile" ? 120000
    : (action === "publicData" || action === "list" || action === "adminData") ? 60000
    : action === "ping" ? 20000 : 45000);
  const pengendali = window.AbortController ? new AbortController() : null;
  const timerBatas = pengendali ? setTimeout(() => pengendali.abort(), batasMs) : null;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action: action, token: state.token || "", payload: payload || {} }),
      signal: pengendali ? pengendali.signal : undefined
    });
  } catch (e) {
    if (e && e.name === "AbortError")
      throw new Error("Data belum dapat dimuat. Koneksi atau server sedang " +
        "lambat, silakan coba lagi sebentar lagi.");
    throw new Error("Tidak dapat menghubungi server. Periksa koneksi internet, lalu coba lagi.");
  } finally { if (timerBatas) clearTimeout(timerBatas); }
  let json;
  try { json = await res.json(); } catch (e) { throw new Error("Respons server tidak valid (HTTP " + res.status + ")."); }
  if (!json || json.ok !== true) {
    let pesan = (json && json.error) || "Permintaan gagal.";
    /* Backend lama melempar error Drive mentah ("Akses ditolak:
       DriveApp.") padahal berkasnya sering sudah masuk folder pusat
       dan yang ditolak hanya berbagi publiknya. Tampilkan langkah
       persisnya, bukan pesan teknis. */
    if (/DriveApp|Akses ditolak/i.test(pesan))
      pesan = "Berkas belum dapat disimpan ke Google Drive. Backend " +
        "perlu izin Drive: buka editor Apps Script, jalankan setup() " +
        "sekali dan izinkan akses Drive, lalu deploy versi baru. " +
        "Sesudah itu coba simpan lagi.";
    const err = new Error(pesan);
    err.dariServer = true; throw err;
  }
  if (action === "save" || action === "delete" || action === "uploadFile") {
    hasilPublik.clear();
    cacheListAdmin.clear();
    /* Input dashboard langsung tertulis ke Spreadsheet/Drive oleh backend;
       segarkan data publik di latar agar landing ikut terbaru <1 menit. */
    try { localStorage.removeItem(CACHE_PUBLIK_KEY); localStorage.removeItem(CACHE_SNAPSHOT_KEY); } catch (e) {}
    state.publikSig = "";
    setTimeout(() => { if (!$("#landing").hidden) loadPublik({ senyap: true }); }, 300);
  }
  return json.data;
}
/* Tipe berkas: pemilih berkas Android (galeri/dokumen di APK maupun
   browser) kadang memberi File tanpa type, jadi simpulkan dari ekstensi
   agar gambar tidak terkirim sebagai octet-stream dan gagal tampil. */
function tipeBerkas(file) {
  if (file && file.type) return file.type;
  const ext = String((file && file.name) || "").toLowerCase().match(/\.([a-z0-9]+)$/);
  const peta = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
    webp: "image/webp", gif: "image/gif", bmp: "image/bmp",
    heic: "image/heic", heif: "image/heif", pdf: "application/pdf",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
  return (ext && peta[ext[1]]) || "application/octet-stream";
}
const berkasGambar = file => /^image\//.test(tipeBerkas(file));
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] || "");
    r.onerror = () => reject(new Error("Gagal membaca berkas dari perangkat. Coba pilih berkasnya lagi."));
    r.onabort = () => reject(new Error("Pembacaan berkas dibatalkan. Coba pilih berkasnya lagi."));
    r.readAsDataURL(file);
  });
}
async function uploadFile(file, kategori, onProgress) {
  if (!file || !file.size) throw new Error("Berkas kosong atau belum dipilih.");
  /* SEMUA gambar dikompres dulu (hero, informasi, foto distribusi,
     lampiran gambar): foto kamera ponsel 5-10 MB yang dikirim mentah
     sebagai base64 hampir selalu putus/timeout di Apps Script,
     terutama dari APK di jaringan seluler. PDF dikirim apa adanya
     dengan batas jelas sebelum mulai agar tidak menunggu sia-sia. */
  let berkasKirim = file;
  if (berkasGambar(file)) {
    const batas = kategori === "foto_hero" ? { sisi: 1280, byte: 300 * 1024 }
      : { sisi: 1600, byte: 600 * 1024 };
    const kompres = await kompresGambar(file, batas.sisi, batas.byte);
    if (kompres.gagalDekode && kategori === "foto_hero")
      throw new Error("Format gambar ini tidak dapat dibaca perangkat (mis. HEIC). " +
        "Simpan/ekspor dulu sebagai JPG atau PNG, lalu unggah lagi.");
    berkasKirim = kompres.file;
  }
  if (berkasKirim.size > 10 * 1024 * 1024)
    throw new Error("Berkas terlalu besar (" + formatUkuranSingkat(berkasKirim.size) +
      ", maksimal sekitar 10 MB). Kecilkan/kompres berkasnya lalu coba lagi.");
  const base64 = await fileToBase64(berkasKirim);
  const payload = { nama: berkasKirim.name || file.name || "berkas",
    mime: tipeBerkas(berkasKirim), base64: base64, kategori: kategori };
  if (DEMO) return api("uploadFile", payload);
  /* Apps Script kadang memutus koneksi di tengah redirect (terbukti di
     uji langsung: payload 500 KB terputus, percobaan berikutnya OK),
     jadi upload dicoba ulang otomatis sampai 3 kali, termasuk bila
     server terlalu lama merespons. Kemajuan ditampilkan sebagai
     perkiraan yang bergerak selama menunggu server. */
  let terakhir = null;
  for (let percobaan = 1; percobaan <= 3; percobaan++) {
    let timer = null, persen = 0;
    try {
      if (onProgress) {
        onProgress(percobaan === 1 ? 2 : 5);
        timer = setInterval(() => {
          persen = Math.min(92, persen + Math.max(1, Math.round((92 - persen) / 6)));
          onProgress(persen);
        }, 700);
      }
      const hasil = await api("uploadFile", payload);
      if (!hasil || !hasil.url) throw new Error("Server tidak mengembalikan tautan berkas. Coba lagi.");
      if (hasil.peringatanBerbagi) toast(hasil.peringatanBerbagi);
      if (timer) clearInterval(timer);
      if (onProgress) onProgress(100);
      return hasil;
    } catch (e) {
      if (timer) clearInterval(timer);
      terakhir = e;
      const jaringan = /Tidak dapat menghubungi|Respons server tidak valid|terlalu lama merespons|Failed to fetch|NetworkError/i.test(e.message || "");
      if (!jaringan || percobaan === 3) throw e;
      if (onProgress) onProgress(5);
      await new Promise(r => setTimeout(r, percobaan * 1500));
    }
  }
  throw terakhir || new Error("Upload gagal.");
}
/* Kompres gambar di perangkat sebelum kirim: sisi terpanjang dan
   ukuran diturunkan bertahap sampai target agar upload ke Apps Script
   cepat dan jarang putus. Foto kecil tidak diperbesar dan yang sudah
   kecil dikirim apa adanya. Orientasi EXIF foto kamera diterapkan
   (createImageBitmap imageOrientation) agar foto tidak miring. */
async function kompresGambar(file, maksSisi, maksByte) {
  const hasil = { file: file, nama: file.name, ukuranAwal: file.size,
    ukuranAkhir: file.size, gagalDekode: false };
  try {
    let bmp = null;
    if (window.createImageBitmap) {
      try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
      catch (e) { try { bmp = await createImageBitmap(file); } catch (e2) { bmp = null; } }
    }
    let lebar, tinggi, sumber = bmp;
    if (bmp) { lebar = bmp.width; tinggi = bmp.height; }
    else {
      const url = URL.createObjectURL(file);
      try {
        sumber = await new Promise((res, rej) => {
          const img = new Image();
          img.onload = () => res(img); img.onerror = rej; img.src = url;
        });
        lebar = sumber.naturalWidth; tinggi = sumber.naturalHeight;
      } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
    }
    if (!lebar || !tinggi) { hasil.gagalDekode = true; return hasil; }
    const skala = Math.min(1, maksSisi / Math.max(lebar, tinggi));
    if (skala === 1 && file.size <= maksByte) return hasil;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(lebar * skala));
    canvas.height = Math.max(1, Math.round(tinggi * skala));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(sumber, 0, 0, canvas.width, canvas.height);
    if (bmp && bmp.close) bmp.close();
    let blob = null;
    for (const kualitas of [0.8, 0.7, 0.6, 0.5, 0.42]) {
      blob = await new Promise(res => canvas.toBlob(res, "image/jpeg", kualitas));
      if (blob && blob.size <= maksByte) break;
    }
    if (!blob || blob.size >= file.size) return hasil;
    hasil.file = new File([blob],
      String(file.name || "foto").replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
    hasil.ukuranAkhir = blob.size;
    hasil.lebar = canvas.width; hasil.tinggi = canvas.height;
    return hasil;
  } catch (e) { hasil.gagalDekode = true; return hasil; }
}
const kompresFotoHero = file => kompresGambar(file, 1280, 300 * 1024);
const formatUkuranSingkat = n => n < 1024 * 1024
  ? Math.max(1, Math.round(n / 1024)) + " KB"
  : (n / (1024 * 1024)).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " MB";

/* ---------- Landing ---------- */
const ICONS = {
  masuk: '<svg viewBox="0 0 24 24"><path d="M12 3v10m0 0 4-4m-4 4-4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
  keluar: '<svg viewBox="0 0 24 24"><path d="M12 13V3m0 0 4 4m-4-4L8 7"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
  sk: '<svg viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4M10 12h5M10 16h5"/></svg>',
  pengumuman: '<svg viewBox="0 0 24 24"><path d="M3 11v3l4 1 2 5h2l-2-5 9 3V6L7 10H3z"/><path d="M18 9a4 4 0 0 1 0 6"/></svg>',
  agenda: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  galeri: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.6"/><path d="m5 19 5-5 3 3 3-3 3 3"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  login: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 5-5.5 8-5.5s6.5 1.5 8 5.5"/></svg>',
  distribusi: '<svg viewBox="0 0 24 24"><path d="M2 6h12v10H2zM14 10h4l3 3v3h-7z"/><circle cx="6.5" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/></svg>',
  ringkasan: '<svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/></svg>',
  penerima: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.5 3.8-5 6.5-5s5.5 1.5 6.5 5M16 5a3.5 3.5 0 0 1 0 6.6M18.5 15.3c1.6.7 2.7 2.2 3.2 4.7"/></svg>',
  pengaturan: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9 17 7M7 17l-2.1 2.1"/></svg>'
};

/* ---------- Foto hero landing (dikelola Super Admin) ---------- */
/* Tidak ada foto bawaan: yang tampil hanya unggahan Super Admin.
   Daftar terakhir di-cache di perangkat agar tampil seketika saat
   aplikasi dibuka, tanpa kilasan gambar default. */
const CACHE_FOTO_LANDING_KEY = "tatasurat_foto_landing_v1";
function bacaCacheFotoLanding() {
  try { return JSON.parse(localStorage.getItem(CACHE_FOTO_LANDING_KEY) || "null") || {}; }
  catch (e) { return {}; }
}
function simpanCacheFotoLanding(bagian, nilai) {
  try {
    const c = bacaCacheFotoLanding();
    c[bagian] = nilai;
    localStorage.setItem(CACHE_FOTO_LANDING_KEY, JSON.stringify(c));
  } catch (e) { /* kuota penuh: abaikan */ }
}
function parseFotoHero(v) {
  let list = v;
  if (typeof v === "string") { try { list = JSON.parse(v || "[]"); } catch (e) { list = []; } }
  if (!Array.isArray(list)) return [];
  return list.map(x => typeof x === "string" ? { url: x, keterangan: "" }
      : { url: String((x && x.url) || ""), keterangan: String((x && x.keterangan) || "") })
    .filter(x => /^https:\/\//.test(x.url)).slice(0, 8);
}
/* Backend lama belum mengenal pengaturan.fotoHero dan publicData-nya
   tidak mengirimkannya, tetapi ia mengirim pengumuman aktif. Daftar
   foto hero karena itu juga disimpan sebagai satu record pengumuman
   khusus berpenanda ini (aktif agar ikut terkirim ke landing), dan
   record itu disembunyikan dari semua daftar pengumuman. Backend baru
   tetap menerima pengaturan.fotoHero seperti sebelumnya. */
const PENANDA_FOTO_HERO = "[FOTO_HERO_TATASURAT]";
const adalahRecordFotoHero = p => !!p && String(p.judul || "").trim() === PENANDA_FOTO_HERO;
const pengumumanTampil = rows => (rows || []).filter(p => !adalahRecordFotoHero(p) && !adalahRecordFotoInformasi(p));
function fotoHeroDariPengumuman(rows) {
  const rec = (rows || []).find(adalahRecordFotoHero);
  return rec ? parseFotoHero(rec.isi) : [];
}
/* Foto informasi (foto besar di bawah hero, di atas footer): satu foto
   utama yang juga dikelola khusus Super Admin di menu Foto Hero,
   bagian "Foto Informasi". Penyimpanannya meniru foto hero agar
   bekerja dengan backend lama: record pengumuman khusus berpenanda
   ini (disembunyikan dari semua daftar pengumuman) sekaligus
   pengaturan.fotoInformasi untuk backend baru. Bila belum ada
   unggahan, tidak ada foto yang tampil (tanpa foto bawaan). */
const PENANDA_FOTO_INFORMASI = "[FOTO_INFORMASI_TATASURAT]";
const adalahRecordFotoInformasi = p => !!p && String(p.judul || "").trim() === PENANDA_FOTO_INFORMASI;
function parseFotoInformasi(v) {
  let x = v;
  if (typeof v === "string") {
    const t = v.trim();
    if (!t) return null;
    try { x = JSON.parse(t); } catch (e) { x = t; }
  }
  if (Array.isArray(x)) x = x[0];
  if (typeof x === "string") x = { url: x, keterangan: "" };
  const url = String((x && x.url) || "").trim();
  if (!/^(https:\/\/|data:image\/)/.test(url)) return null;
  return { url: url, keterangan: String((x && x.keterangan) || "") };
}
function fotoInformasiDariPengumuman(rows) {
  const rec = (rows || []).find(adalahRecordFotoInformasi);
  return rec ? parseFotoInformasi(rec.isi) : null;
}
function renderInfoFoto(foto) {
  const fig = $("#infoFoto"), img = $("#infoFotoImg"), cap = $("#infoFotoCaption");
  if (!fig || !img) return;
  const f = parseFotoInformasi(foto);
  const sig = JSON.stringify(f || null);
  simpanCacheFotoLanding("info", f || null);
  if (!f) {
    state.infoFotoSig = sig;
    fig.hidden = true;
    img.removeAttribute("src");
    if (cap) { cap.textContent = ""; cap.hidden = true; }
    return;
  }
  fig.hidden = false;
  if (sig === state.infoFotoSig) return; // polling: jangan muat ulang
  state.infoFotoSig = sig;
  const src = urlFotoHero(f.url);
  if (img.getAttribute("src") !== src) img.src = src; // cache inline: jangan kedip
  img.alt = f.keterangan || ("Foto " + NAMA_INSTANSI);
  if (cap) { cap.textContent = f.keterangan || ""; cap.hidden = !f.keterangan; }
}
function urlFotoHero(url) {
  const u = String(url || "").trim();
  const drive = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?[^#]*id=|thumbnail\?[^#]*id=)([\w-]+)/);
  if (drive) return "https://drive.google.com/thumbnail?id=" + drive[1] + "&sz=w1024";
  return u;
}
/* Slideshow foto hero gaya animasi push: trek foto bergeser mendorong
   foto sebelumnya keluar. Otomatis tiap 5 detik, titik indikator dapat
   diketuk, dapat digeser manual (swipe) di ponsel, berhenti saat
   disentuh/diarahkan kursor/tab tersembunyi, dan tidak bergerak otomatis
   bila pengguna memilih prefers-reduced-motion. */
function renderHeroFoto(fotoHero) {
  const track = $("#heroSlideTrack"), dots = $("#heroDots"), cap = $("#heroCaption");
  if (!track) return;
  const daftar = parseFotoHero(fotoHero);
  const sig = JSON.stringify(daftar);
  simpanCacheFotoLanding("hero", daftar);
  const figAwal = $("#heroSlide"), seksiHero = $("#heroSection");
  if (!daftar.length) {
    state.heroFotoSig = sig;
    state.heroSlideIdx = 0;
    clearInterval(state.heroSlideTimer); state.heroSlideTimer = null;
    track.innerHTML = "";
    if (dots) dots.innerHTML = "";
    if (cap) { cap.textContent = ""; cap.hidden = true; }
    if (figAwal) figAwal.hidden = true;
    if (seksiHero) seksiHero.classList.add("hero-tanpa-foto");
    return;
  }
  if (figAwal) figAwal.hidden = false;
  if (seksiHero) seksiHero.classList.remove("hero-tanpa-foto");
  if (sig === state.heroFotoSig) return; // polling: jangan reset slide
  state.heroFotoSig = sig;
  state.heroSlideIdx = 0;
  /* Bila skrip inline sudah menampilkan foto cache yang sama, pakai
     elemen img yang ada agar tidak berkedip memuat ulang. */
  const srcKini = $$("img", track).map(img => img.getAttribute("src"));
  const srcBaru = daftar.map(f => urlFotoHero(f.url));
  if (JSON.stringify(srcKini) !== JSON.stringify(srcBaru)) track.innerHTML = daftar.map((f, i) =>
    '<div class="hero-slide-item"><img ' + (i === 0 ? 'fetchpriority="high"' : 'loading="lazy"') +
    ' decoding="async" src="' + esc(urlFotoHero(f.url)) + '" alt="' +
    esc(f.keterangan || "Foto " + NAMA_INSTANSI) + '"></div>').join("");
  if (dots) {
    dots.innerHTML = daftar.length > 1 ? daftar.map((f, i) =>
      '<button type="button" class="hero-dot' + (i === 0 ? " active" : "") +
      '" data-hero-dot="' + i + '" aria-label="Lihat foto ' + (i + 1) + '"></button>').join("") : "";
    $$("[data-hero-dot]", dots).forEach(b => b.addEventListener("click", () =>
      tampilSlideHero(Number(b.dataset.heroDot), daftar)));
  }
  tampilSlideHero(0, daftar);
  clearInterval(state.heroSlideTimer);
  state.heroSlideTimer = null;
  if (daftar.length > 1 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    state.heroSlideTimer = setInterval(() => {
      const fig = $("#heroSlide");
      if (document.hidden || !fig || fig.matches(":hover") || fig.contains(document.activeElement)) return;
      tampilSlideHero(state.heroSlideIdx + 1, daftar);
    }, 5000);
  }
  const fig = $("#heroSlide");
  if (fig && !fig.dataset.swipeTerpasang) {
    fig.dataset.swipeTerpasang = "1";
    let x0 = null;
    fig.addEventListener("pointerdown", e => { x0 = e.clientX; });
    fig.addEventListener("pointerup", e => {
      if (x0 == null) return;
      const dx = e.clientX - x0; x0 = null;
      const kini = parseFotoHero(state.publik && state.publik.pengaturan
        ? state.publik.pengaturan.fotoHero : []);
      if (kini.length && Math.abs(dx) > 40) tampilSlideHero(state.heroSlideIdx + (dx < 0 ? 1 : -1), kini);
    });
  }
}
function tampilSlideHero(idx, daftar) {
  const track = $("#heroSlideTrack"), cap = $("#heroCaption");
  if (!track || !daftar.length) return;
  state.heroSlideIdx = ((idx % daftar.length) + daftar.length) % daftar.length;
  track.style.transform = "translateX(-" + state.heroSlideIdx * 100 + "%)";
  if (cap) {
    const ket = daftar[state.heroSlideIdx].keterangan;
    cap.textContent = ket || "";
    cap.hidden = !ket;
  }
  $$("#heroDots [data-hero-dot]").forEach((b, i) =>
    b.classList.toggle("active", i === state.heroSlideIdx));
}

function renderQuick() {
  const items = [
    ["masuk", "Masuk", "", "#riwayat", "masuk"],
    ["keluar", "Keluar", "", "#riwayat", "keluar"],
    ["galeri", "Galeri", "", "#galeri", ""],
    ["distribusi", "Distribusi", "", "#distribusi-publik", ""],
    ["sk", "SK", "", "#arsip-sk", ""],
    ["pengumuman", "Info", "", "#pengumuman", ""],
    ["agenda", "Agenda", "", "#agenda", ""],
    ["login", "Login", "", "", "login"]
  ];
  $("#quickGrid").innerHTML = items.map(i =>
    '<button type="button" class="quick" data-quick="' + esc(i[4] || i[3]) + '" data-target="' + esc(i[3]) + '">' + ICONS[i[0]] + "<span>" + esc(i[1]) + "</span></button>"
  ).join("");
  $$("#quickGrid .quick").forEach(b => b.addEventListener("click", () => {
    const q = b.dataset.quick;
    if (q === "login") return showLogin();
    if (q === "masuk" || q === "keluar") setRiwayatTab(q);
    tampilkanTampilanUntukTarget(b.dataset.target);
  }));
}
function statCards(s) {
  s = s || {};
  const defs = [["suratMasuk", "Surat Masuk"], ["suratKeluar", "Surat Keluar"], ["distribusi", "Distribusi"], ["arsipSk", "Arsip SK"]];
  return defs.map(d => '<div class="stat"><b>' + esc(s[d[0]] == null ? "—" : Number(s[d[0]]).toLocaleString("id-ID")) + "</b><span>" + d[1] + "</span></div>").join("");
}
function badgeStatus(v) {
  const s = String(v || "-");
  const cls = /selesai|diterima|terkirim/i.test(s) ? "" : /menunggu|draf/i.test(s) ? "amber" : "grey";
  return '<span class="badge ' + cls + '">' + esc(s) + "</span>";
}
function batasiBaris(rows, kunci, cari) {
  const totalHalaman = Math.max(1, Math.ceil(rows.length / BARIS_PER_HALAMAN));
  if (state.halaman[kunci] > totalHalaman) state.halaman[kunci] = totalHalaman;
  const hal = state.halaman[kunci] || 1;
  const awal = (hal - 1) * BARIS_PER_HALAMAN;
  return { tampil: rows.slice(awal, awal + BARIS_PER_HALAMAN), hal: hal, totalHalaman: totalHalaman, awal: awal };
}
function tombolTampilSemua(kunci, batas, total) {
  if (total <= BARIS_PER_HALAMAN) return "";
  const dari = batas.awal + 1, sampai = Math.min(total, batas.awal + BARIS_PER_HALAMAN);
  return '<div class="tampil-semua paginasi"><span class="muted small">' + dari.toLocaleString("id-ID") + "–" + sampai.toLocaleString("id-ID") +
    " dari " + total.toLocaleString("id-ID") + " · terbaru lebih dulu</span>" +
    '<span class="paginasi-btn"><button type="button" class="btn btn-outline btn-sm" data-halaman="' + kunci + ':-1"' + (batas.hal <= 1 ? " disabled" : "") + ">‹ Prev</button>" +
    '<span class="muted small">Halaman ' + batas.hal + " / " + batas.totalHalaman + "</span>" +
    '<button type="button" class="btn btn-outline btn-sm" data-halaman="' + kunci + ':1"' + (batas.hal >= batas.totalHalaman ? " disabled" : "") + ">Next ›</button></span></div>";
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-halaman]"); if (!b || b.disabled) return;
  const [kunci, arah] = b.dataset.halaman.split(":");
  if (kunci === "sk") state.skTerbuka = "";
  state.halaman[kunci] = Math.max(1, (state.halaman[kunci] || 1) + Number(arah));
  ({ riwayat: renderRiwayat, distribusi: renderDistribusiPublik, sk: renderSkPublik })[kunci]();
  const seksi = { riwayat: "#riwayat", distribusi: "#distribusi-publik", sk: "#arsip-sk" }[kunci];
  const el = $(seksi); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
});
function isRahasia(r) { return String(r.sifat || "").toLowerCase() === "rahasia"; }
function renderChipKategoriRiwayat(rowsTab, masuk) {
  const wadah = $("#riwayatKategoriChips");
  if (!wadah) return;
  const hitung = hitungKategoriRows(rowsTab);
  const ada = KATEGORI_SURAT.filter(k => hitung[k[0]]);
  wadah.innerHTML = '<button type="button" class="kategori-chip' +
    (!state.riwayatKategori ? " aktif" : "") + '" data-kategori-chip="">Semua · ' +
    rowsTab.length.toLocaleString("id-ID") + "</button>" +
    ada.map(k => '<button type="button" class="kategori-chip' +
      (state.riwayatKategori === k[0] ? " aktif" : "") +
      '" data-kategori-chip="' + k[0] + '">' + esc(k[1]) + " · " +
      hitung[k[0]].toLocaleString("id-ID") + "</button>").join("");
  $$("#riwayatKategoriChips [data-kategori-chip]").forEach(b =>
    b.addEventListener("click", () => setKategoriRiwayat(b.dataset.kategoriChip)));
  const sel = $("#riwayatKategori");
  if (sel) {
    if (!sel.options.length || sel.options.length < 2)
      sel.innerHTML = opsiKategoriHtml(state.riwayatKategori);
    sel.value = state.riwayatKategori;
  }
}
function setKategoriRiwayat(kat) {
  state.riwayatKategori = kat || "";
  state.halaman.riwayat = 1;
  renderRiwayat();
}
function renderRiwayat() {
  const data = state.publik; if (!data) return;
  const cari = ($("#riwayatCari").value || "").toLowerCase();
  const masuk = state.riwayatTab === "masuk";
  const semuaTab = ((masuk ? data.suratMasuk : data.suratKeluar) || []).slice()
    .sort((a, b) => String((masuk ? (b.tanggalTerima || b.tanggalSurat) : b.tanggalSurat) || "")
      .localeCompare(String((masuk ? (a.tanggalTerima || a.tanggalSurat) : a.tanggalSurat) || "")));
  renderChipKategoriRiwayat(semuaTab, masuk);
  let rows = semuaTab;
  if (state.riwayatKategori)
    rows = rows.filter(r => kategoriSurat(r, true) === state.riwayatKategori);
  if (cari) rows = rows.filter(r => !isRahasia(r) && Object.values(r).join(" ").toLowerCase().includes(cari));
  const infoKat = $("#riwayatKategoriInfo");
  if (infoKat) infoKat.textContent = state.riwayatKategori
    ? "Filter kategori: " + LABEL_KATEGORI[state.riwayatKategori] + " — " +
      rows.length.toLocaleString("id-ID") + " surat " + (masuk ? "masuk" : "keluar") +
      " pada " + namaBulanYm(($("#riwayatBulan") || {}).value || "") +
      ". Ganti bulan untuk melihat kategori ini di bulan lain."
    : "";
  if (!rows.length) { $("#riwayatList").innerHTML = '<div class="empty">Tidak ada surat' +
    (state.riwayatKategori ? " kategori " + esc(LABEL_KATEGORI[state.riwayatKategori]) : "") +
    ' pada ' + esc(namaBulanYm(($("#riwayatBulan") || {}).value || "")) + '.</div>'; return; }
  const head = "<tr><th>Tgl</th><th>Perihal</th><th>" + (masuk ? "Pengirim" : "Tujuan") + "</th><th>Status</th></tr>";
  const batas = batasiBaris(rows, "riwayat", cari);
  const body = batas.tampil.map(r => {
    const tgl = masuk ? (r.tanggalTerima || r.tanggalSurat) : r.tanggalSurat;
    const tglHtml = tglSingkat(tgl).replace(/ \d{4}$/, "");
    if (isRahasia(r)) return '<tr><td class="sel-tgl" data-label="Tanggal">' + tglHtml + '</td><td class="sel-utama" data-label="Perihal"><strong>Surat rahasia</strong></td><td class="sel-pihak" data-label="' + (masuk ? "Pengirim" : "Tujuan") + '">—</td><td class="sel-status" data-label="Status">' + badgeStatus(r.status) + "</td></tr>";
    const lamp = r.lampiranUrl ? ' · <a href="' + esc(r.lampiranUrl) + '" target="_blank" rel="noopener">Lampiran</a>' : "";
    const pihak = masuk ? r.pengirim : r.tujuan;
    const untuk = masuk && r.ditujukan ? "<span class='meta-baris muted small'>untuk: " + esc(r.ditujukan) + "</span>" : "";
    const kat = kategoriSurat(r, true);
    return '<tr><td class="sel-tgl" data-label="Tanggal">' + tglHtml + '</td><td class="sel-utama" data-label="Perihal"><strong>' + esc(r.perihal) + "</strong><span class='meta-baris muted small mono'>" + esc(r.nomorSurat) + "</span>" +
      (kat ? "<span class='meta-baris'><span class='badge kategori-badge'>" + esc(LABEL_KATEGORI[kat]) + "</span></span>" : "") + lamp +
      '</td><td class="sel-pihak" data-label="' + (masuk ? "Pengirim" : "Tujuan") + '">' + esc(pihak) + untuk + '</td><td class="sel-status" data-label="Status">' + badgeStatus(r.status) +
      (r.sifat && r.sifat !== "Biasa" ? "<br><span class='badge amber'>" + esc(r.sifat) + "</span>" : "") + "</td></tr>";
  }).join("");
  $("#riwayatList").innerHTML = "<table class=\"publik-table\"><thead>" + head + "</thead><tbody>" + body + "</tbody></table>" + tombolTampilSemua("riwayat", batas, rows.length);
}
/* Tabel statistik surat per kategori tahun terpilih di beranda.
   Angka per bulan dikumpulkan dari muatan publicData yang sudah
   berjalan (bulan terpilih + pelengkapan ringkasan di latar) lalu
   di-cache di perangkat; tabel terisi progresif tanpa panggilan
   tambahan. Baris kategori diketuk untuk memfilter Riwayat. */
function renderStatistikKategori() {
  const el = $("#statistikKategoriIsi");
  if (!el) return;
  const th = state.tahunTerpilih;
  const bulanTahun = bulanDalamTahun(th);
  const bulanAda = bulanTahun.filter(ym => state.kategoriBulan[ym]);
  const totalKat = {};
  bulanAda.forEach(ym => {
    const b = state.kategoriBulan[ym] || {};
    KATEGORI_SURAT.forEach(k => {
      if (!totalKat[k[0]]) totalKat[k[0]] = { masuk: 0, keluar: 0 };
      totalKat[k[0]].masuk += (b.masuk || {})[k[0]] || 0;
      totalKat[k[0]].keluar += (b.keluar || {})[k[0]] || 0;
    });
  });
  const baris = KATEGORI_SURAT.map(k => ({ id: k[0], label: k[1],
    masuk: totalKat[k[0]].masuk, keluar: totalKat[k[0]].keluar,
    total: totalKat[k[0]].masuk + totalKat[k[0]].keluar }))
    .filter(r => r.total > 0)
    .sort((a, b) => b.total - a.total);
  const totMasuk = baris.reduce((a, r) => a + r.masuk, 0);
  const totKeluar = baris.reduce((a, r) => a + r.keluar, 0);
  const totSemua = totMasuk + totKeluar;
  const ringkasan = $("#statistikKategoriRingkasan");
  const lengkapAwal = bulanAda.length >= bulanTahun.length;
  const gagalMuat = !!state.ringkasanGagalTahun[String(th)];
  const pasangCobaLagi = () => {
    const b = $("#statistikKategoriCobaLagi");
    if (b) b.addEventListener("click", () => {
      state.ringkasanGagalTahun[String(th)] = false;
      renderStatistikKategori();
      lengkapiRingkasanBulan();
    });
  };
  if (!baris.length) {
    const totalTahunKat = hitungRekapTahun(th).total;
    if (lengkapAwal || (totalTahunKat.masuk === 0 && totalTahunKat.keluar === 0)) {
      /* Tahun kosong yang sudah tuntas dimuat bukan lagi "sedang dimuat". */
      if (ringkasan) ringkasan.textContent =
        "Tidak ada surat terkategori pada tahun " + th + ".";
      el.innerHTML = '<p class="muted">Tidak ada surat masuk/keluar terkategori pada tahun ' +
        th + ". Pilih tahun lain untuk melihat statistik kategorinya.</p>";
      return;
    }
    if (ringkasan) ringkasan.textContent = "Statistik kategori tahun " + th +
      " dimuat bertahap — " + bulanAda.length + " dari " + bulanTahun.length + " bulan selesai.";
    el.innerHTML = '<p class="muted">Memuat data tahun ' + th + " bertahap: " +
      bulanAda.length + " dari " + bulanTahun.length + " bulan selesai. Angka tampil begitu bulan pertama tiba, tanpa menunggu semuanya.</p>" +
      '<div class="muat-progres" role="progressbar" aria-valuemin="0" aria-valuemax="' +
      bulanTahun.length + '" aria-valuenow="' + bulanAda.length + '"><span style="width:' +
      Math.round(bulanAda.length / Math.max(1, bulanTahun.length) * 100) + '%"></span></div>' +
      (gagalMuat ? '<p class="muted small">Sebagian bulan gagal dimuat dari server.</p>' +
        '<button type="button" class="btn btn-primary btn-sm" id="statistikKategoriCobaLagi">Coba lagi</button>' : "");
    pasangCobaLagi();
    return;
  }
  if (ringkasan) ringkasan.textContent = baris.length + " kategori · " +
    totSemua.toLocaleString("id-ID") + " surat terkategori tahun " + th +
    " (" + totMasuk.toLocaleString("id-ID") + " masuk, " +
    totKeluar.toLocaleString("id-ID") + " keluar).";
  const persen = n => totSemua ? (n / totSemua * 100).toLocaleString("id-ID",
    { maximumFractionDigits: 1 }) + "%" : "—";
  const lengkap = bulanAda.length >= bulanTahun.length;
  el.innerHTML =
    '<div class="table-wrap kategori-wrap"><table class="kategori-table">' +
    "<thead><tr><th>Kategori</th><th>Masuk</th><th>Keluar</th><th>Total</th><th>%</th></tr></thead><tbody>" +
    baris.map(r => '<tr class="kategori-baris' +
      (state.riwayatKategori === r.id ? " aktif" : "") +
      '" data-kategori-statistik="' + r.id + '" tabindex="0" role="button" ' +
      'aria-label="Filter riwayat kategori ' + esc(r.label) + '">' +
      '<td class="sel-kategori" data-label="Kategori"><strong>' + esc(r.label) + "</strong></td>" +
      '<td data-label="Masuk">' + r.masuk.toLocaleString("id-ID") + "</td>" +
      '<td data-label="Keluar">' + r.keluar.toLocaleString("id-ID") + "</td>" +
      '<td data-label="Total"><strong>' + r.total.toLocaleString("id-ID") + "</strong></td>" +
      '<td data-label="%">' + persen(r.total) + "</td></tr>").join("") +
    '<tr class="kategori-total"><td class="sel-kategori" data-label="Kategori"><strong>Total terkategori</strong></td>' +
    '<td data-label="Masuk"><strong>' + totMasuk.toLocaleString("id-ID") + "</strong></td>" +
    '<td data-label="Keluar"><strong>' + totKeluar.toLocaleString("id-ID") + "</strong></td>" +
    '<td data-label="Total"><strong>' + totSemua.toLocaleString("id-ID") + "</strong></td>" +
    '<td data-label="%"><strong>100%</strong></td></tr>' +
    "</tbody></table></div>" +
    '<p class="muted small">' + (lengkap
      ? "Berdasarkan seluruh surat masuk dan keluar tahun " + th + "."
      : "Berdasarkan " + bulanAda.length + " dari " + bulanTahun.length +
        " bulan tahun " + th + "; bulan lain dilengkapi otomatis di latar.") +
    " Ketuk baris kategori untuk memfilter Riwayat Surat.</p>" +
    (!lengkap && gagalMuat
      ? '<button type="button" class="btn btn-primary btn-sm" id="statistikKategoriCobaLagi">Coba lagi memuat bulan sisanya</button>' : "");
  pasangCobaLagi();
  $$("#statistikKategoriIsi [data-kategori-statistik]").forEach(tr => {
    const terapkan = () => {
      const kat = tr.dataset.kategoriStatistik;
      const r = baris.find(x => x.id === kat);
      /* Pindah tab bila kategori ini kosong di tab aktif tetapi ada di tab lain. */
      if (r && ((state.riwayatTab === "masuk" && !r.masuk && r.keluar) ||
                (state.riwayatTab === "keluar" && !r.keluar && r.masuk)))
        setRiwayatTab(state.riwayatTab === "masuk" ? "keluar" : "masuk");
      setKategoriRiwayat(kat);
      renderStatistikKategori();
      tampilkanTampilan("riwayat", "riwayat");
    };
    tr.addEventListener("click", terapkan);
    tr.addEventListener("keydown", e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); terapkan(); }
    });
  });
}
/* Statistik kategori auto hidden: awalnya tertutup (judul, ringkasan
   singkat, tombol Buka), tabel lengkap terbuka dengan animasi halus.
   Pilihan terbuka/tertutup diingat di perangkat. */
const KUNCI_STATISTIK_KATEGORI = "tatasurat_statistik_kategori_terbuka_v1";
function setStatistikKategoriTerbuka(terbuka, simpan) {
  const seksi = $("#statistik-kategori");
  const panel = $("#statistikKategoriPanel");
  const tombol = $("#statistikKategoriToggle");
  if (!seksi || !panel || !tombol) return;
  tombol.setAttribute("aria-expanded", terbuka ? "true" : "false");
  const label = tombol.querySelector(".statistik-toggle-label");
  if (label) label.textContent = terbuka ? "Tutup statistik" : "Buka statistik";
  if (simpan) {
    try { localStorage.setItem(KUNCI_STATISTIK_KATEGORI, terbuka ? "1" : "0"); }
    catch (e) { /* penyimpanan penuh/diblokir: abaikan */ }
  }
  if (terbuka) {
    panel.hidden = false;
    /* Paksa reflow agar transisi grid berjalan dari keadaan tertutup. */
    void panel.offsetHeight;
    seksi.classList.add("terbuka");
  } else {
    seksi.classList.remove("terbuka");
    const sembunyikan = () => {
      if (!seksi.classList.contains("terbuka")) panel.hidden = true;
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) sembunyikan();
    else setTimeout(sembunyikan, 470);
  }
}
function pasangStatistikKategoriToggle() {
  const tombol = $("#statistikKategoriToggle");
  if (!tombol) return;
  let terbuka = false;
  try { terbuka = localStorage.getItem(KUNCI_STATISTIK_KATEGORI) === "1"; }
  catch (e) { terbuka = false; }
  /* Tautan langsung ke seksi ini membuka tabelnya sekalian. */
  if (location.hash === "#statistik-kategori") terbuka = true;
  setStatistikKategoriTerbuka(terbuka, false);
  tombol.addEventListener("click", () => {
    const buka = tombol.getAttribute("aria-expanded") !== "true";
    setStatistikKategoriTerbuka(buka, true);
    if (buka && !DEMO) lengkapiRingkasanBulan();
  });
}
function setRiwayatTab(tab) {
  state.riwayatTab = tab; state.halaman.riwayat = 1;
  $$("[data-riwayat-tab]").forEach(b => b.classList.toggle("active", b.dataset.riwayatTab === tab));
  renderRiwayat();
}
function renderDistribusiPublik() {
  const data = state.publik; if (!data) return;
  const cari = ($("#distribusiCari").value || "").toLowerCase();
  let rows = (data.distribusi || []).slice()
    .sort((a, b) => String(b.tanggal || "").localeCompare(String(a.tanggal || "")));
  if (cari) rows = rows.filter(r => Object.values(r).join(" ").toLowerCase().includes(cari));
  if (!rows.length) { $("#distribusiPublikList").innerHTML = '<div class="empty">Tidak ada distribusi pada ' + esc(namaBulanYm(($("#distribusiBulan") || {}).value || "")) + '.</div>'; return; }
  const batasD = batasiBaris(rows, "distribusi", cari);
  $("#distribusiPublikList").innerHTML = "<table class=\"publik-table\"><thead><tr><th>Tgl</th><th>Surat</th><th>Penerima</th><th>Status</th></tr></thead><tbody>" +
    batasD.tampil.map(r => '<tr><td class="sel-tgl" data-label="Tanggal">' + tglSingkat(r.tanggal).replace(/ \d{4}$/, "") + '</td><td class="sel-utama" data-label="Surat"><strong>' + esc(r.judulSurat || r.nomorSurat) + "</strong><span class='meta-baris muted small mono'>" + esc(r.nomorSurat) + '</span></td><td class="sel-pihak" data-label="Penerima">' + esc(r.namaPenerima) + ((r.jabatan || r.instansiPenerima) ? "<span class='meta-baris muted small'>" + esc([r.jabatan, r.instansiPenerima].filter(Boolean).join(" · ")) + "</span>" : "") + '</td><td class="sel-status" data-label="Status">' + badgeStatus(r.status) + (r.lampiranUrl ? "<span class='meta-baris'><a href='" + esc(r.lampiranUrl) + "' target='_blank' rel='noopener'>Lampiran</a></span>" : "") + "</td></tr>").join("") +
    "</tbody></table>" + tombolTampilSemua("distribusi", batasD, rows.length);
}
function tautanUnduhPdf(url) {
  const m = String(url || "").match(/drive\.google\.com\/file\/d\/([^/]+)/);
  return m ? "https://drive.google.com/uc?export=download&id=" + m[1] : url;
}
/* Arsip SK model kartu buka-tutup (accordion) saja, semua ukuran layar:
   kartu tertutup ringkas (tanggal, kategori, judul, nomor), diketuk
   membuka rincian lengkap + tombol PDF di kartu yang sama, diketuk lagi
   menutup. Hanya satu kartu terbuka dalam satu daftar agar rapi. */
let skKartuSeq = 0;
function kartuSkHtml(r, opsi) {
  opsi = opsi || {};
  const idRincian = "sk-rincian-" + (++skKartuSeq);
  const terbuka = !!opsi.terbuka;
  const ukuran = formatUkuranBerkas(r.ukuranBerkas || r.ukuran || r.fileSize || r.size);
  const ket = r.keterangan || r.catatan || "";
  const baris = (label, nilai) => nilai
    ? '<div class="sk-rincian-baris"><dt>' + label + '</dt><dd>' + nilai + "</dd></div>" : "";
  return '<article class="sk-kartu' + (terbuka ? " terbuka" : "") + '" data-sk-kartu="' + esc(r.id || "") + '">' +
    '<h3 class="sk-kartu-judul-wrap"><button type="button" class="sk-kartu-kepala" data-sk-toggle aria-expanded="' +
      (terbuka ? "true" : "false") + '" aria-controls="' + idRincian + '">' +
      '<span class="sk-kartu-meta"><span class="sk-kartu-tgl">' + tglSingkat(r.tanggalSk) + "</span>" +
      (r.kategori ? '<span class="badge">' + esc(r.kategori) + "</span>" : "") + "</span>" +
      '<span class="sk-kartu-judul">' + esc(r.judul || "(tanpa judul)") + "</span>" +
      '<span class="sk-kartu-nomor mono">Nomor: ' + esc(r.nomorSk || "—") + "</span>" +
      '<span class="sk-kartu-aksi"><span class="sk-kartu-label">' + (terbuka ? "Tutup rincian" : "Lihat rincian") +
      '</span><span class="sk-kartu-chevron" aria-hidden="true"></span></span>' +
    "</button></h3>" +
    '<div class="sk-kartu-isi" id="' + idRincian + '"><div class="sk-kartu-isi-dalam">' +
      '<dl class="sk-rincian">' +
        baris("Judul SK", esc(r.judul || "—")) +
        baris("Nomor SK", '<span class="mono">' + esc(r.nomorSk || "—") + "</span>") +
        baris("Tanggal SK", esc(tglIndo(r.tanggalSk))) +
        baris("Kategori", esc(r.kategori || "—")) +
        baris("Penandatangan", esc(r.penandatangan || "—")) +
        baris("Keterangan", ket ? esc(ket) : "") +
        baris("Ukuran berkas", ukuran ? esc(ukuran) : "") +
      "</dl>" +
      (r.pdfUrl
        ? '<span class="sk-pdf-btn"><a class="btn btn-primary btn-sm" href="' + esc(r.pdfUrl) + '" target="_blank" rel="noopener">Lihat PDF</a>' +
          '<a class="btn btn-outline btn-sm" href="' + esc(tautanUnduhPdf(r.pdfUrl)) + '" target="_blank" rel="noopener">Unduh</a></span>'
        : '<p class="muted small">Berkas PDF belum tersedia.</p>') +
      (opsi.aksiHtml || "") +
    "</div></div></article>";
}
document.addEventListener("click", e => {
  const btn = e.target.closest("[data-sk-toggle]"); if (!btn) return;
  const kartu = btn.closest(".sk-kartu"); if (!kartu) return;
  const daftar = kartu.closest(".sk-kartu-list") || document;
  const akanTerbuka = !kartu.classList.contains("terbuka");
  $$(".sk-kartu.terbuka", daftar).forEach(k => {
    k.classList.remove("terbuka");
    const b = $("[data-sk-toggle]", k);
    if (b) { b.setAttribute("aria-expanded", "false"); const l = $(".sk-kartu-label", b); if (l) l.textContent = "Lihat rincian"; }
  });
  if (akanTerbuka) {
    kartu.classList.add("terbuka");
    btn.setAttribute("aria-expanded", "true");
    const l = $(".sk-kartu-label", btn); if (l) l.textContent = "Tutup rincian";
  }
  /* Ingat kartu landing yang terbuka agar polling tidak menutupnya;
     ganti halaman/filter mengosongkan ingatan ini. */
  if (kartu.closest("#skList")) state.skTerbuka = akanTerbuka ? (kartu.dataset.skKartu || "") : "";
});
function renderSkPublik() {
  const data = state.publik; if (!data) return;
  const semua = (data.arsipSk || []).slice().sort((a, b) => String(b.tanggalSk || "").localeCompare(String(a.tanggalSk || "")));
  const cari = ($("#skCari").value || "").toLowerCase();
  const bulan = $("#skBulan").value, tahun = $("#skTahun").value, kat = $("#skKategori").value;
  // Kotak bulanan hanya ringkasan/filter; daftar lengkap selalu tampil di bawahnya.
  const perBulan = {};
  semua.forEach(r => { const ym = String(r.tanggalSk || "").slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym) && (!tahun || ym.slice(0, 4) === String(tahun))) perBulan[ym] = (perBulan[ym] || 0) + 1; });
  const bulanUrut = Object.keys(perBulan).sort().reverse();
  const totalLingkup = tahun ? semua.filter(r => String(r.tanggalSk || "").slice(0, 4) === String(tahun)).length : semua.length;
  const ringkas = $("#skBulanRingkas");
  if (ringkas) {
    ringkas.innerHTML = '<button type="button" class="sk-chip' + (!bulan ? " active" : "") + '" data-sk-bulan="">Semua' +
      (tahun ? " " + esc(tahun) : " tahun") + ' <strong>' + totalLingkup.toLocaleString("id-ID") + " SK</strong></button>" +
      bulanUrut.map(ym => '<button type="button" class="sk-chip' + (bulan === ym ? " active" : "") + '" data-sk-bulan="' + ym + '">' +
        NAMA_BULAN[Number(ym.slice(5, 7)) - 1] + " " + ym.slice(0, 4) + " <strong>" + perBulan[ym].toLocaleString("id-ID") + " SK</strong></button>").join("");
    $$("#skBulanRingkas [data-sk-bulan]").forEach(b => b.addEventListener("click", () => {
      $("#skBulan").value = b.dataset.skBulan; state.halaman.sk = 1; state.skTerbuka = ""; renderSkPublik();
    }));
  }
  let rows = semua;
  if (cari) rows = rows.filter(r => [r.nomorSk, r.judul, r.kategori, r.penandatangan].join(" ").toLowerCase().includes(cari));
  if (bulan) rows = rows.filter(r => String(r.tanggalSk || "").slice(0, 7) === bulan);
  if (tahun) rows = rows.filter(r => String(r.tanggalSk || "").slice(0, 4) === String(tahun));
  if (kat) rows = rows.filter(r => r.kategori === kat);
  const ring = $("#skRingkasan");
  if (!rows.length) {
    if (ring) ring.textContent = "Tidak ada SK yang cocok dari " + semua.length.toLocaleString("id-ID") + " SK terarsip.";
    $("#skList").innerHTML = '<div class="empty">Tidak ada arsip SK yang cocok.</div>'; return;
  }
  const batasS = batasiBaris(rows, "sk", cari || bulan || tahun || kat);
  if (ring) ring.textContent = "Menampilkan " + (batasS.awal + 1).toLocaleString("id-ID") + "–" +
    Math.min(rows.length, batasS.awal + BARIS_PER_HALAMAN).toLocaleString("id-ID") + " dari " + rows.length.toLocaleString("id-ID") +
    " SK" + (rows.length !== semua.length ? " (hasil saringan dari " + semua.length.toLocaleString("id-ID") + " SK terarsip)" : " terarsip") +
    " · halaman " + batasS.hal + " dari " + batasS.totalHalaman + " · terbaru lebih dulu";
  $("#skList").innerHTML = '<div class="sk-kartu-list">' +
    batasS.tampil.map(r => kartuSkHtml(r, { terbuka: !!state.skTerbuka && String(r.id || "") === state.skTerbuka })).join("") +
    "</div>" + tombolTampilSemua("sk", batasS, rows.length);
}
function formatUkuranBerkas(v) {
  if (v == null || v === "") return "";
  if (typeof v === "string" && /[a-zA-Z]/.test(v)) return v.trim();
  const n = Number(v);
  if (!isFinite(n) || n <= 0) return "";
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toLocaleString("id-ID", { maximumFractionDigits: 0 }) + " KB";
  return (n / (1024 * 1024)).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " MB";
}
/* ---------- Informasi Terbaru (pengumuman + berkas unduhan publik) ----------
   Memakai record pengumuman yang sudah ada agar kompatibel backend lama:
   keterangan berkas (tautan Drive, nama, ukuran, kategori) disimpan
   sebagai penanda JSON di akhir isi, dan juga sebagai field tersendiri
   untuk backend baru. Penanda disembunyikan dari semua tampilan. Berkas
   diunggah kategori "informasi" ke subfolder Informasi Terbaru di Drive
   folder pusat Tata surat 2027 sebagai arsip, untuk diunduh publik. */
const PENANDA_BERKAS_INFO = "[BERKAS_TATASURAT]";
const KATEGORI_INFO = ["Pengumuman", "Surat Edaran", "Undangan", "Informasi Lainnya"];
function parseInfoTerbaru(p) {
  let isi = String((p && p.isi) || ""), berkas = null, kategori = (p && p.kategoriInfo) || "";
  const i = isi.indexOf(PENANDA_BERKAS_INFO);
  if (i >= 0) {
    try { berkas = JSON.parse(isi.slice(i + PENANDA_BERKAS_INFO.length).trim()); } catch (e) { berkas = null; }
    isi = isi.slice(0, i).replace(/\s+$/, "");
  }
  if (!berkas && p && p.berkasUrl)
    berkas = { url: p.berkasUrl, nama: p.namaBerkas || "Berkas", ukuran: p.ukuranBerkas || "" };
  if (berkas && berkas.kategori && !kategori) kategori = berkas.kategori;
  if (berkas && !/^(https:\/\/|data:)/.test(String(berkas.url || ""))) berkas = null;
  return { isi: isi, berkas: berkas, kategori: kategori || "Pengumuman" };
}
function isiDenganBerkasInfo(isi, berkas, kategori) {
  const bersih = String(isi || "").split(PENANDA_BERKAS_INFO)[0].replace(/\s+$/, "");
  if (!berkas && (!kategori || kategori === "Pengumuman")) return bersih;
  const meta = Object.assign({}, berkas || {}, { kategori: kategori || "Pengumuman" });
  return bersih + "\n" + PENANDA_BERKAS_INFO + JSON.stringify(meta);
}
function tautanUnduhDrive(url) {
  const m = String(url || "").match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?[^#]*id=)([\w-]+)/);
  return m ? "https://drive.google.com/uc?export=download&id=" + m[1] : url;
}
const berkasInfoGambar = nama => /\.(jpe?g|png|webp|gif|bmp)$/i.test(String(nama || ""));
function berkasInfoHtml(p) {
  const info = parseInfoTerbaru(p), b = info.berkas;
  if (!b || !b.url) return "";
  const ukuran = b.ukuran ? " · " + formatUkuranBerkas(b.ukuran) : "";
  return (berkasInfoGambar(b.nama)
      ? '<img class="info-berkas-gambar" loading="lazy" src="' + esc(urlFotoHero(b.url)) + '" alt="">' : "") +
    '<div class="info-berkas"><span class="info-berkas-nama">' + esc(b.nama || "Berkas terlampir") + esc(ukuran) + "</span>" +
    '<span class="info-berkas-aksi"><a class="btn btn-green btn-sm" href="' + esc(tautanUnduhDrive(b.url)) +
    '" target="_blank" rel="noopener" download>Unduh Berkas</a>' +
    '<a class="btn btn-outline btn-sm" href="' + esc(b.url) + '" target="_blank" rel="noopener">Lihat</a></span></div>';
}
function kartuInfoHtml(p, aksiHtml) {
  const info = parseInfoTerbaru(p);
  return '<article class="announce"><h3>' + esc(p.judul) +
    ' <span class="badge beige">' + esc(info.kategori) + "</span>" +
    (p.aktif === false || p.aktif === "false" ? ' <span class="badge grey">Nonaktif</span>' : "") +
    '</h3><p class="muted small">' + tglIndo(p.tanggal) + "</p><p>" + esc(info.isi) + "</p>" +
    berkasInfoHtml(p) + (aksiHtml || "") + "</article>";
}
function renderPengumumanPublik() {
  const rows = pengumumanTampil(state.publik && state.publik.pengumuman);
  $("#pengumumanList").innerHTML = rows.length
    ? rows.map(p => kartuInfoHtml(p)).join("")
    : '<div class="empty announce-empty"><strong>Belum ada informasi terbaru</strong><p class="muted">Pengumuman, surat edaran, undangan, dan berkas resmi dari petugas tata persuratan akan tampil di sini untuk diunduh publik.</p></div>';
}

const NAMA_BULAN = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];
function namaBulanYm(ym) {
  return /^\d{4}-\d{2}$/.test(ym || "") ? NAMA_BULAN[Number(ym.slice(5, 7)) - 1] + " " + ym.slice(0, 4) : ym;
}
function catatRingkasan(ym, masuk, keluar, distribusi, sk) {
  if (!/^\d{4}-\d{2}$/.test(ym || "")) return;
  const r = state.ringkasanBulan[ym] || (state.ringkasanBulan[ym] = {});
  if (masuk != null) r.masuk = Number(masuk);
  if (keluar != null) r.keluar = Number(keluar);
  if (distribusi != null) r.distribusi = Number(distribusi);
  if (sk != null) r.sk = Number(sk);
  catatTahunTersedia(ym.slice(0, 4));
}
function serapRingkasanBackend(ringkasan) {
  if (!ringkasan) return false;
  let ada = false;
  const catat = (ym, r) => {
    if (!/^\d{4}-\d{2}$/.test(ym || "") || !r) return;
    catatRingkasan(ym, r.masuk, r.keluar, r.distribusi, r.sk);
    state.ringkasanCakupanTahun[ym.slice(0, 4)] = true;
    ada = true;
  };
  if (Array.isArray(ringkasan)) ringkasan.forEach(r => { if (r && r.bulan) catat(r.bulan, r); });
  else if (typeof ringkasan === "object") Object.keys(ringkasan).forEach(ym => catat(ym, ringkasan[ym] || {}));
  if (ada) state.ringkasanDariBackend = true;
  return ada;
}
/* SK unik di frontend: backend lama mengembalikan baris spreadsheet apa
   adanya, sehingga SK yang sama bisa tampil dua kali (baris PDF Drive
   pusat + duplikat hasil sinkronisasi ber-PDF sumber) dan statistik SK
   ikut dobel. Dedupe di sini memakai kunci stabil yang sama dengan
   Code.gs baru — nomor + judul + tanggal SK, TANPA URL PDF — dan
   mempertahankan baris terbaik (PDF Drive pusat, kategori lengkap),
   field kosong dilengkapi dari duplikatnya. Dengan begitu landing page,
   chat, statistik, dan Rekap selalu menampilkan SK unik, berapa pun
   baris duplikat di spreadsheet dan tanpa menunggu backend diganti.
   Daftar SK di dashboard admin TIDAK didedupe (memakai action list),
   agar baris duplikat tetap bisa diedit/dihapus manual. Backend baru
   sudah mendedupe saat membaca; di sini hasilnya sama (tanpa perubahan). */
function normalisasiTeksSk(v) {
  return String(v || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}
function normalisasiNomorSk(v) {
  // "SK NO.378", "No. 378" dan "378" dianggap nomor yang sama.
  return String(v || "").toLowerCase().replace(/[^a-z0-9]/g, "")
    .replace(/^sknomor(?=\d)/, "").replace(/^skno(?=\d)/, "")
    .replace(/^nomor(?=\d)/, "").replace(/^no(?=\d)/, "");
}
function kunciSkPublik(r) {
  const nomor = normalisasiNomorSk(r && r.nomorSk);
  const judul = normalisasiTeksSk(r && r.judul);
  const tanggal = String((r && r.tanggalSk) || "").slice(0, 10);
  if (!nomor && !judul) return "";
  return judul ? nomor + "|" + judul + "|" + tanggal : nomor + "|" + tanggal;
}
function skorSkPublik(r) {
  let skor = 0;
  if (/^https?:\/\/drive\.google\.com\//i.test(String((r && r.pdfUrl) || "").trim())) skor += 8;
  else if (String((r && r.pdfUrl) || "").trim()) skor += 4;
  if (String((r && r.kategori) || "").trim()) skor += 2;
  if (String((r && r.penandatangan) || "").trim()) skor += 1;
  if (String((r && r.ukuranBerkas) || "").trim()) skor += 1;
  return skor;
}
function gabungSkPublik(records) {
  const urut = records.slice().sort((a, b) =>
    (skorSkPublik(b) - skorSkPublik(a)) ||
    String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
  const hasil = Object.assign({}, urut[0]);
  urut.slice(1).forEach(r => {
    Object.keys(r).forEach(f => {
      if (f === "id" || f === "createdAt" || f === "updatedAt") return;
      if (!String(hasil[f] || "").trim() && String(r[f] || "").trim()) hasil[f] = r[f];
    });
    if (!/^https?:\/\/drive\.google\.com\//i.test(String(hasil.pdfUrl || ""))
        && /^https?:\/\/drive\.google\.com\//i.test(String(r.pdfUrl || ""))) {
      hasil.pdfUrl = r.pdfUrl;
    }
  });
  return hasil;
}
function dedupeSkPublik(rows) {
  const grup = new Map();
  (rows || []).forEach((r, i) => {
    const kunci = kunciSkPublik(r) || ("__tanpa_kunci_" + i);
    if (!grup.has(kunci)) grup.set(kunci, []);
    grup.get(kunci).push(r);
  });
  return Array.from(grup.values()).map(g => g.length === 1 ? g[0] : gabungSkPublik(g));
}
/* Dedupe arsipSk respons publicData (semua tahun) dan selaraskan angka
   SK turunannya (statistik, statistikTotal/Semua, ringkasanBulan,
   rekapTahunan, statistikTahun) ke jumlah uniknya. Tanpa duplikat,
   respons tidak diubah sama sekali. */
function normalisasiSkPublik(data) {
  if (!data || !Array.isArray(data.arsipSk)) return data;
  const unik = dedupeSkPublik(data.arsipSk);
  if (unik.length === data.arsipSk.length) return data;
  data.arsipSk = unik;
  const perBulan = {}, perTahun = {};
  unik.forEach(r => {
    const ym = String(r.tanggalSk || "").slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym)) {
      perBulan[ym] = (perBulan[ym] || 0) + 1;
      perTahun[ym.slice(0, 4)] = (perTahun[ym.slice(0, 4)] || 0) + 1;
    }
  });
  if (data.statistikTotal) data.statistikTotal.sk = unik.length;
  if (data.statistikSemua) data.statistikSemua.sk = unik.length;
  const backendBaru = !!(data.daftarTahun || data.rekapTahunan || data.statistikTotal);
  if (data.statistik) {
    // Backend lama: statistik = total semua tahun. Backend baru:
    // statistik = tahun terpilih (data.tahun).
    data.statistik.sk = backendBaru && data.tahun
      ? (perTahun[String(data.tahun)] || 0) : unik.length;
  }
  if (data.statistikTahun && typeof data.statistikTahun === "object") {
    Object.keys(data.statistikTahun).forEach(th => {
      if (data.statistikTahun[th]) data.statistikTahun[th].sk = perTahun[th] || 0;
    });
  }
  const selaraskanPerBulan = pb => {
    if (Array.isArray(pb)) pb.forEach(r => { if (r && r.bulan) r.sk = perBulan[r.bulan] || 0; });
    else if (pb && typeof pb === "object") Object.keys(pb).forEach(ym => {
      if (pb[ym]) pb[ym].sk = perBulan[ym] || 0;
    });
  };
  selaraskanPerBulan(data.ringkasanBulan);
  (Array.isArray(data.rekapTahunan) ? data.rekapTahunan
    : data.rekapTahunan ? [data.rekapTahunan] : []).forEach(rk => {
    if (!rk) return;
    const th = String(rk.tahun || data.tahun || "");
    if (th) {
      if (rk.totalSk != null) rk.totalSk = perTahun[th] || 0;
      if (rk.sk != null) rk.sk = perTahun[th] || 0;
      if (rk.total && rk.total.sk != null) rk.total.sk = perTahun[th] || 0;
    }
    selaraskanPerBulan(rk.perBulan);
  });
  return data;
}
/* Serap field pengarsipan per tahun dari respons publicData backend baru.
   Backend lama yang belum mengirimnya tetap jalan: jumlah bulan dilengkapi
   di latar lewat lengkapiRingkasanBulan(). */
function serapDataTahun(data) {
  if (!data) return;
  normalisasiSkPublik(data);
  catatTahunTersedia(data.daftarTahun || data.tahunTersedia || []);
  if (data.statistikTotal) state.statistikTotal = data.statistikTotal;
  const thData = tahunDariNilai(data.tahun);
  if (thData) catatTahunTersedia(thData);
  const rekapList = (Array.isArray(data.rekapTahunan) ? data.rekapTahunan
    : data.rekapTahunan ? [data.rekapTahunan] : [])
    .concat(Array.isArray(data.rekapSemuaTahun) ? data.rekapSemuaTahun : []);
  rekapList.forEach(rk => {
    if (!rk) return;
    const th = tahunDariNilai(rk.tahun) || thData;
    if (!th) return;
    const perBulan = Array.isArray(rk.perBulan) ? rk.perBulan
      : rk.perBulan && typeof rk.perBulan === "object"
        ? Object.keys(rk.perBulan).map(ym => Object.assign({ bulan: ym }, rk.perBulan[ym])) : [];
    perBulan.forEach(r => { if (r && r.bulan) catatRingkasan(r.bulan, r.masuk, r.keluar, r.distribusi, r.sk); });
    if (perBulan.length) { state.ringkasanCakupanTahun[String(th)] = true;
      state.ringkasanGagalTahun[String(th)] = false; }
    const total = rk.total || {};
    state.rekapBackend[th] = {
      tahun: th,
      masuk: rk.totalMasuk != null ? Number(rk.totalMasuk) : rk.masuk != null ? Number(rk.masuk)
        : total.masuk != null ? Number(total.masuk) : total.suratMasuk != null ? Number(total.suratMasuk) : null,
      keluar: rk.totalKeluar != null ? Number(rk.totalKeluar) : rk.keluar != null ? Number(rk.keluar)
        : total.keluar != null ? Number(total.keluar) : total.suratKeluar != null ? Number(total.suratKeluar) : null,
      distribusi: rk.totalDistribusi != null ? Number(rk.totalDistribusi)
        : rk.distribusi != null ? Number(rk.distribusi) : total.distribusi != null ? Number(total.distribusi) : null,
      sk: rk.totalSk != null ? Number(rk.totalSk) : rk.sk != null ? Number(rk.sk)
        : total.sk != null ? Number(total.sk) : null
    };
    catatTahunTersedia(th);
  });
  if (data.statistikTahun && typeof data.statistikTahun === "object") {
    Object.keys(data.statistikTahun).forEach(th => {
      if (tahunDariNilai(th)) state.statistikTahunBackend[th] = data.statistikTahun[th];
    });
  }
  /* statistik dianggap scoped tahun terpilih hanya bila backend baru
     menandai tahunnya (mengirim tahun/daftarTahun/rekapTahunan).
     Backend lama tidak mengirim penanda apa pun dan statistiknya adalah
     total SEMUA tahun: simpan sebagai statistikTotal agar total tahun
     terpilih dapat diturunkan seketika (lihat hitungRekapTahun), bukan
     menunggu seluruh bulan selesai dilengkapi di latar. */
  if (thData && data.statistik && (data.daftarTahun || data.rekapTahunan || data.statistikTotal)) {
    state.statistikTahunBackend[thData] = data.statistik;
  } else if (data.statistik && !data.daftarTahun && !data.rekapTahunan && !data.statistikTotal) {
    state.statistikTotal = data.statistik;
  }
}
/* Rekap satu tahun dari ringkasan per bulan + SK. Bulan yang belum
   diketahui (backend lama, masih dilengkapi) bernilai null -> tampil "—",
   bukan angka parsial yang menyesatkan. Bulan mendatang = 0. */
function hitungRekapTahun(th) {
  th = Number(th);
  const skPerBulan = {};
  let skDiketahui = false;
  if (state.publik && Array.isArray(state.publik.arsipSk)) {
    skDiketahui = true;
    state.publik.arsipSk.forEach(r => {
      const ym = String(r.tanggalSk || "").slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) skPerBulan[ym] = (skPerBulan[ym] || 0) + 1;
    });
  }
  const perBulan = [];
  for (let m = 1; m <= 12; m++) {
    const ym = th + "-" + String(m).padStart(2, "0");
    const mendatang = th > tahunBerjalan() || (th === tahunBerjalan() && m > new Date().getMonth() + 1);
    const r = state.ringkasanBulan[ym] || {};
    const cakupan = !!state.ringkasanCakupanTahun[String(th)];
    const ambil = k => mendatang ? 0 : r[k] != null ? Number(r[k]) : cakupan ? 0 : null;
    const masuk = ambil("masuk"), keluar = ambil("keluar"), distribusi = ambil("distribusi");
    const sk = mendatang ? 0 : r.sk != null ? Number(r.sk) : skDiketahui ? (skPerBulan[ym] || 0) : cakupan ? 0 : null;
    const bagian = [masuk, keluar, distribusi, sk];
    perBulan.push({ ym: ym, nama: NAMA_BULAN[m - 1], masuk: masuk, keluar: keluar, distribusi: distribusi, sk: sk,
      total: bagian.every(v => v != null) ? bagian.reduce((a, v) => a + v, 0) : null });
  }
  const totalKategori = k => perBulan.every(r => r[k] != null)
    ? perBulan.reduce((a, r) => a + r[k], 0) : null;
  const total = { masuk: totalKategori("masuk"), keluar: totalKategori("keluar"),
    distribusi: totalKategori("distribusi"), sk: totalKategori("sk") };
  const rk = state.rekapBackend[th] || {};
  const st = state.statistikTahunBackend[th] || {};
  if (rk.masuk != null) total.masuk = rk.masuk;
  if (rk.keluar != null) total.keluar = rk.keluar;
  if (rk.distribusi != null) total.distribusi = rk.distribusi;
  if (rk.sk != null) total.sk = rk.sk;
  if (st.suratMasuk != null) total.masuk = Number(st.suratMasuk);
  if (st.suratKeluar != null) total.keluar = Number(st.suratKeluar);
  if (st.distribusi != null) total.distribusi = Number(st.distribusi);
  if (st.sk != null) total.sk = Number(st.sk);
  /* Backend lama: bulan-bulan tahun ini masih dilengkapi di latar, tetapi
     total semua tahun sudah diketahui. Total tahun ini = total semua
     tahun dikurangi tahun-tahun lain yang ringkasannya sudah lengkap;
     bila belum ada data tahun lain yang diketahui, total semua tahun
     adalah total tahun ini. Bila ada data tahun lain yang belum lengkap,
     jangan menebak (tetap null/"—" sampai lengkap). */
  const grand = state.statistikTotal || {};
  const kunciGrand = { masuk: "suratMasuk", keluar: "suratKeluar", distribusi: "distribusi", sk: "sk" };
  Object.keys(kunciGrand).forEach(k => {
    if (total[k] != null || grand[kunciGrand[k]] == null) return;
    let kurang = 0, bisa = true;
    const tahunLain = new Set(Object.keys(state.ringkasanBulan)
      .map(ym => Number(ym.slice(0, 4))).filter(x => x !== th));
    tahunLain.forEach(x => {
      let jumlah = 0;
      for (let m = 1; m <= 12; m++) {
        const ym = x + "-" + String(m).padStart(2, "0");
        const mendatang = x > tahunBerjalan() || (x === tahunBerjalan() && m > new Date().getMonth() + 1);
        const v = (state.ringkasanBulan[ym] || {})[k];
        if (mendatang) continue;
        if (v == null) { bisa = false; return; }
        jumlah += Number(v);
      }
      kurang += jumlah;
    });
    if (bisa) total[k] = Number(grand[kunciGrand[k]]) - kurang;
  });
  total.total = [total.masuk, total.keluar, total.distribusi, total.sk].every(v => v != null)
    ? total.masuk + total.keluar + total.distribusi + total.sk : null;
  return { tahun: th, perBulan: perBulan, total: total,
    lengkap: perBulan.every(r => r.total != null),
    gagal: !!state.ringkasanGagalTahun[String(th)] };
}
const angkaAtauStrip = v => v == null ? "—" : Number(v).toLocaleString("id-ID");
function htmlPerbandinganTahun(th, denganJudul) {
  /* Perbandingan antar tahun (arsip tahun lalu vs tahun berjalan).
     Di landing tampil di seksi tersendiri di bekas posisi Informasi
     Layanan; di dashboard tetap di dalam Rekap Tahunan. */
  const rk = hitungRekapTahun(th);
  const tahunLain = daftarTahunPilihan().filter(x => x !== Number(th));
  const semuaTahun = [Number(th)].concat(tahunLain).sort((a, b) => b - a);
  if (semuaTahun.length <= 1)
    return '<p class="muted small">Baru ada arsip tahun ' + th + '; perbandingan muncul bila arsip tahun lain tersedia.</p>';
  return (denganJudul ? '<h3 class="rekap-subjudul">Perbandingan Antar Tahun</h3>' : "") +
    '<div class="table-wrap rekap-wrap"><table class="rekap-table rekap-banding"><thead><tr><th>Tahun</th><th>Masuk</th><th>Keluar</th><th>Distribusi</th><th>SK</th><th>Total</th><th></th></tr></thead><tbody>' +
    semuaTahun.map(x => {
      const r = x === Number(th) ? rk : hitungRekapTahun(x), tt = r.total;
      return "<tr" + (x === Number(th) ? ' class="rekap-aktif"' : "") + '><td class="sel-bulan" data-label="Tahun"><strong>' + x + "</strong> " +
        '<span class="badge beige">' + esc(statusTahun(x)) + '</span></td><td data-label="Masuk">' + angkaAtauStrip(tt.masuk) +
        '</td><td data-label="Keluar">' + angkaAtauStrip(tt.keluar) + '</td><td data-label="Distribusi">' + angkaAtauStrip(tt.distribusi) + '</td><td data-label="SK">' +
        angkaAtauStrip(tt.sk) + '</td><td data-label="Total"><strong>' + angkaAtauStrip(tt.total) + '</strong></td><td class="sel-aksi" data-label="">' +
        (x === Number(th) ? "" : '<button type="button" class="btn btn-outline btn-sm" data-rekap-tahun="' + x + '">Lihat</button>') +
        "</td></tr>";
    }).join("") + "</tbody></table></div>";
}
function htmlRekapTahun(th, denganPerbandingan) {
  /* Ringkasan tahunan ringkas saja: kartu total tahun terpilih.
     Perbandingan antar tahun hanya ikut di dashboard; di landing
     publik tampil di seksi Perbandingan Antar Tahun tersendiri.
     Rincian per bulan tidak ditampilkan di halaman (permintaan
     pengguna); cetakan/CSV tetap memuatnya. */
  const rk = hitungRekapTahun(th), t = rk.total;
  const kartu = [["Surat Masuk", t.masuk], ["Surat Keluar", t.keluar],
    ["Distribusi", t.distribusi], ["Arsip SK", t.sk]]
    .map(k => '<div class="stat"><b>' + angkaAtauStrip(k[1]) + "</b><span>" + k[0] + " " + th + "</span></div>").join("");
  let html = '<div class="stats rekap-stats">' + kartu + "</div>" +
    '<p class="rekap-total-baris">Total keseluruhan ' + th + ': <strong>' + angkaAtauStrip(t.total) +
    '</strong> arsip <span class="badge beige">' + esc(statusTahun(th)) + "</span></p>" +
    (rk.lengkap ? "" : rk.gagal
      ? '<p class="muted small">Sebagian jumlah belum dapat dimuat dari server; akan dicoba lagi otomatis pada pembaruan berikutnya.</p>'
      : '<p class="muted small">Jumlah tahun masih dilengkapi dari server; angka bertanda “—” akan terisi otomatis.</p>');
  if (denganPerbandingan) html += htmlPerbandinganTahun(th, true);
  return html;
}
function pasangTombolRekap(root) {
  $$("[data-rekap-tahun]", root || document).forEach(b => b.addEventListener("click", () => {
    const th = Number(b.dataset.rekapTahun);
    if (!$("#dashboard").hidden) { gantiTahun(th, { tanpaMuat: true }); renderDashView("rekap-tahunan"); }
    else { gantiTahun(th); tampilkanTampilan("beranda", "perbandingan-tahun"); }
  }));
}
function renderRekapPublik() {
  const el = $("#rekapTahunanIsi");
  if (el) el.innerHTML = htmlRekapTahun(state.tahunTerpilih);
  const banding = $("#perbandinganTahunIsi");
  if (banding) {
    banding.innerHTML = htmlPerbandinganTahun(state.tahunTerpilih);
    pasangTombolRekap(banding);
  }
}
function renderStatistikTahun() {
  const info = $("#statistikTahunInfo"), hero = $("#heroStats");
  if (!hero) return;
  const rk = hitungRekapTahun(state.tahunTerpilih);
  hero.innerHTML = statCards({ suratMasuk: rk.total.masuk, suratKeluar: rk.total.keluar, distribusi: rk.total.distribusi, arsipSk: rk.total.sk });
  if (info) info.textContent = state.tahunTerpilih === tahunBerjalan()
    ? "Statistik tahun berjalan " + state.tahunTerpilih + ":"
    : "Statistik arsip tahun " + state.tahunTerpilih + ":";
}
function cetakRekapTahun(th) {
  const rk = hitungRekapTahun(th), t = rk.total;
  const rows = rk.perBulan.map(r => [r.nama + " " + th,
    r.masuk == null ? "-" : r.masuk, r.keluar == null ? "-" : r.keluar,
    r.distribusi == null ? "-" : r.distribusi, r.sk == null ? "-" : r.sk,
    r.total == null ? "-" : r.total]);
  rows.push(["TOTAL " + th, t.masuk == null ? "-" : t.masuk, t.keluar == null ? "-" : t.keluar,
    t.distribusi == null ? "-" : t.distribusi, t.sk == null ? "-" : t.sk, t.total == null ? "-" : t.total]);
  printLaporan("Rekap Tahunan Arsip Persuratan Tahun " + th + " (" + statusTahun(th) + ")",
    ["Bulan", "Surat Masuk", "Surat Keluar", "Distribusi", "Arsip SK", "Total"], rows);
}
function unduhRekapCsv(th) {
  const rk = hitungRekapTahun(th), t = rk.total;
  const sel = v => v == null ? "" : v;
  const baris = [["Rekap Tahunan TataSurat " + NAMA_INSTANSI], ["Tahun", th, statusTahun(th)], [],
    ["Bulan", "Surat Masuk", "Surat Keluar", "Distribusi", "Arsip SK", "Total"]]
    .concat(rk.perBulan.map(r => [r.nama + " " + th, sel(r.masuk), sel(r.keluar), sel(r.distribusi), sel(r.sk), sel(r.total)]))
    .concat([["TOTAL " + th, sel(t.masuk), sel(t.keluar), sel(t.distribusi), sel(t.sk), sel(t.total)]]);
  const csv = "\uFEFF" + baris.map(r => r.map(c => '"' + String(c == null ? "" : c).replace(/"/g, '""') + '"').join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = "rekap-tahunan-tatasurat-" + th + ".csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
/* Dropdown bulan berjumlah seperti TataSurat asli, kini hanya bulan-bulan
   dalam tahun terpilih. Pilihan bulan pengguna dipertahankan saat polling
   memperbarui label jumlahnya. */
function isiDropdownBulan() {
  const selR = $("#riwayatBulan"), selD = $("#distribusiBulan");
  if (!selR || !selD) return;
  const daftar = bulanDalamTahun(state.tahunTerpilih);
  const bawaan = bulanBawaanTahun(state.tahunTerpilih);
  const nilaiR = daftar.includes(selR.value) ? selR.value : bawaan;
  const nilaiD = daftar.includes(selD.value) ? selD.value : bawaan;
  const labelR = ym => { const r = state.ringkasanBulan[ym] || {};
    return namaBulanYm(ym) + (r.masuk != null && r.keluar != null
      ? " — " + Number(r.masuk).toLocaleString("id-ID") + " masuk · " + Number(r.keluar).toLocaleString("id-ID") + " keluar" : ""); };
  const labelD = ym => { const r = state.ringkasanBulan[ym] || {};
    return namaBulanYm(ym) + (r.distribusi != null
      ? " — " + Number(r.distribusi).toLocaleString("id-ID") + " distribusi" : ""); };
  selR.innerHTML = daftar.map(ym => '<option value="' + ym + '">' + esc(labelR(ym)) + "</option>").join("");
  selD.innerHTML = daftar.map(ym => '<option value="' + ym + '">' + esc(labelD(ym)) + "</option>").join("");
  selR.value = nilaiR; selD.value = nilaiD;
}
const CACHE_RINGKASAN_KEY = "tatasurat_ringkasan_bulan_v2";
const RINGKASAN_SEGAR_MS = 12 * 60 * 60 * 1000;
/* Cache ringkasan bulan: tampilkan dulu angka terakhir yang diketahui
   (stale-while-revalidate, maks. 7 hari), lalu segarkan di latar.
   hanyaKosong=true agar angka segar yang sudah dimuat tidak tertimpa. */
function muatCacheRingkasan(hanyaKosong) {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_RINGKASAN_KEY) ||
      localStorage.getItem("tatasurat_ringkasan_bulan_v1") || "null");
    if (!c || !c.data || Date.now() - c.waktu > 7 * 24 * 60 * 60 * 1000) return null;
    Object.keys(c.data).forEach(ym => {
      const r = c.data[ym] || {}, ada = state.ringkasanBulan[ym] || {};
      catatRingkasan(ym,
        hanyaKosong && ada.masuk != null ? null : r.masuk,
        hanyaKosong && ada.keluar != null ? null : r.keluar,
        hanyaKosong && ada.distribusi != null ? null : r.distribusi,
        hanyaKosong && ada.sk != null ? null : r.sk);
    });
    return c.waktu;
  } catch (e) { return null; }
}
function simpanCacheRingkasan() {
  try { localStorage.setItem(CACHE_RINGKASAN_KEY,
    JSON.stringify({ waktu: Date.now(), data: state.ringkasanBulan })); } catch (e) { /* abaikan */ }
}
/* Rekap cepat satu panggilan (backend baru): respons kecil (±5 KB)
   berisi galeri 12 bulan + total tahun, diminta SEJAJAR dengan data
   utama agar angka Galeri/Rekap terisi tanpa menunggu publicData
   besar. Backend lama menolak action ini -> abaikan, pelengkapan
   bulan-per-bulan tetap jadi cadangan. Di-throttle 5 menit per tahun
   agar polling tidak menggandakan panggilan; tombol Coba lagi
   memaksanya. */
async function muatRekapCepat(th, paksa) {
  if (DEMO || !th) return false;
  const kunci = String(th);
  if (state.rekapCepatBerjalan[kunci]) return false;
  if (!paksa && state.rekapCepatTerakhir[kunci] &&
      Date.now() - state.rekapCepatTerakhir[kunci] < 5 * 60 * 1000) return false;
  state.rekapCepatBerjalan[kunci] = true;
  try {
    const data = await api("rekapTahun", { tahun: th });
    if (!data || (!data.galeriBulan && !data.rekapTahunan)) throw new Error("rekap kosong");
    serapDataTahun(data);
    serapRingkasanBackend(data.galeriBulan);
    state.rekapCepatTerakhir[kunci] = Date.now();
    state.ringkasanGagalTahun[kunci] = false;
    simpanCacheRingkasan();
    isiDropdownBulan(); renderGaleri(); renderStatistikTahun();
    renderRekapPublik(); renderStatistikKategori();
    return true;
  } catch (e) {
    /* Hanya tandai gagal bila belum ada angka sama sekali untuk tahun
       ini; data utama/pelengkapan bulan masih bisa mengisinya. */
    const adaAngka = bulanDalamTahun(th).some(ym => {
      const r = state.ringkasanBulan[ym] || {}; return r.masuk != null; });
    if (!adaAngka && !state.publik) {
      state.ringkasanGagalTahun[kunci] = true;
      renderGaleri();
    }
    return false;
  } finally { state.rekapCepatBerjalan[kunci] = false; }
}
/* Backend lama belum mengirim ringkasanBulan/rekapTahunan: lengkapi jumlah
   bulan-bulan tahun terpilih di latar. Semua bulan diminta PARALEL
   (satu publicData backend lama ±8-14 detik; berurutan per 3 bulan
   membuat bulan-bulan awal tahun tampil "—" hampir semenit), hasilnya
   ditampilkan begitu tiap bulan tiba dan langsung ter-cache. Bulan yang
   gagal dicoba sekali lagi; kegagalan akhir ditandai agar catatan di
   rekap jujur dan polling 60 detik mencobanya kembali. Pilihan
   tahun/bulan pengguna tidak digeser. */
async function lengkapiRingkasanBulan() {
  if (DEMO) return;
  const th = state.tahunTerpilih;
  if (state.ringkasanCakupanTahun[String(th)] &&
      bulanDalamTahun(th).every(ym => state.kategoriBulan[ym])) return;
  /* Ringkasan tahun sudah lengkap dari rekap satu panggilan: jangan
     lagi meminta publicData bulan-per-bulan hanya untuk statistik
     kategori selama panelnya tertutup. Membuka panel memanggil
     fungsi ini lagi untuk melengkapi kategori. */
  const panelKat = $("#statistikKategoriPanel");
  if (state.ringkasanCakupanTahun[String(th)] && panelKat && panelKat.hidden) return;
  if (state.melengkapiRingkasan) { state.lengkapiBerikut = th; return; }
  state.melengkapiRingkasan = true;
  state.tahunMelengkapi = th;
  renderStatistikKategori();
  const segarkan = () => { isiDropdownBulan(); renderGaleri(); renderStatistikTahun(); renderRekapPublik(); renderArsipTercatat(); renderStatistikKategori(); };
  /* Render per gelombang digabung (maks. ~2x/detik) agar PC/ponsel
     tidak tersendat menggambar ulang 6 seksi tiap bulan tiba. */
  let segarTimer = null;
  const segarkanTunda = () => { if (segarTimer) return;
    segarTimer = setTimeout(() => { segarTimer = null; segarkan(); }, 450); };
  try {
    const waktuCache = muatCacheRingkasan(true);
    segarkan();
    const belumLengkap = ym => {
      const r = state.ringkasanBulan[ym] || {};
      /* Bulan juga dilengkapi bila statistik kategorinya belum ada,
         agar tabel kategori tahunan terisi penuh dari muatan yang sama. */
      return r.masuk == null || r.keluar == null || r.distribusi == null ||
        !state.kategoriBulan[ym];
    };
    let target = bulanDalamTahun(th).filter(belumLengkap).sort().reverse(); /* bulan terbaru dulu: galeri 3 bulan terakhir terisi pertama */
    if (!target.length && waktuCache && Date.now() - waktuCache > RINGKASAN_SEGAR_MS) {
      /* Cache lengkap tetapi basi: segarkan semua bulan tahun ini di
         latar (angka cache tetap tampil selama penyegaran). */
      target = bulanDalamTahun(th).filter(ym => ym !== state.publikBulan);
    }
    if (!target.length && state.statistikTotal) {
      /* Jumlah bulan tahun ini tidak sama dengan total server (mis.
         sinkronisasi menambah data bulan lampau): segarkan di latar
         agar total tahun selalu sama dengan jumlah bulannya. */
      const rk = hitungRekapTahun(th), g = state.statistikTotal;
      const adaTahunLain = Object.keys(state.ringkasanBulan)
        .some(ym => Number(ym.slice(0, 4)) !== th);
      if (!adaTahunLain && rk.lengkap &&
          (rk.total.masuk !== Number(g.suratMasuk) ||
           rk.total.keluar !== Number(g.suratKeluar) ||
           rk.total.distribusi !== Number(g.distribusi))) {
        target = bulanDalamTahun(th).filter(ym => ym !== state.publikBulan);
      }
    }
    for (let percobaan = 0; percobaan < 2 && target.length; percobaan++) {
      if (percobaan) await new Promise(res => setTimeout(res, 1500));
      /* Tiga bulan sekali jalan, dimulai berjenjang 120 ms: terukur
         ±9 detik per gelombang di backend lama (2 paralel ±11 detik),
         tanpa membanjiri ponsel/APK seperti 11 paralel. Hasil tiap
         gelombang langsung ditampilkan. */
      for (let i = 0; i < target.length; i += 3) {
        if (document.hidden) break;
        /* Pengguna mengganti tahun: hentikan tahun lama, prioritaskan
           tahun yang sedang dilihat. */
        if (state.tahunTerpilih !== th) break;
        await Promise.all(target.slice(i, i + 3).map(async (ym, idx) => {
          if (idx) await new Promise(res => setTimeout(res, idx * 120));
          try {
            const data = await api("publicData", { tahun: th, bulan: ym, bulanDistribusi: ym }, { percobaan: 1 });
            catatKategoriBulan(ym, data.suratMasuk || [], data.suratKeluar || []);
            serapDataTahun(data);
            if (!serapRingkasanBackend(data.ringkasanBulan)) {
              catatRingkasan(ym, (data.suratMasuk || []).length, (data.suratKeluar || []).length,
                (data.distribusi || []).length, null);
            }
          } catch (e) { /* dicoba lagi pada percobaan/polling berikutnya */ }
        }));
        simpanCacheRingkasan();
        segarkanTunda();
        await new Promise(res => setTimeout(res, 120));
      }
      target = bulanDalamTahun(th).filter(belumLengkap).sort().reverse();
    }
    state.ringkasanGagalTahun[String(th)] =
      bulanDalamTahun(th).some(belumLengkap) && !state.ringkasanCakupanTahun[String(th)];
    simpanCacheRingkasan();
    segarkan();
  } finally {
    state.melengkapiRingkasan = false;
    state.tahunMelengkapi = null;
    const berikut = state.lengkapiBerikut;
    state.lengkapiBerikut = null;
    if (berikut && berikut !== th) lengkapiRingkasanBulan();
    else if (state.tahunTerpilih !== th &&
             !state.ringkasanCakupanTahun[String(state.tahunTerpilih)]) lengkapiRingkasanBulan();
  }
}
function isiDropdownSk(rows) {
  rows = rows || [];
  const perBulan = {}, perTahun = {};
  rows.forEach(r => {
    const ym = String(r.tanggalSk || "").slice(0, 7), th = String(r.tanggalSk || "").slice(0, 4);
    if (/^\d{4}-\d{2}$/.test(ym)) perBulan[ym] = (perBulan[ym] || 0) + 1;
    if (/^\d{4}$/.test(th)) { perTahun[th] = (perTahun[th] || 0) + 1; catatTahunTersedia(th); }
  });
  const selB = $("#skBulan"), selT = $("#skTahun"), selK = $("#skKategori");
  if (selT) {
    /* Bawaan mengikuti tahun terpilih (tahun berjalan); "Semua tahun"
       tetap tersedia sebagai saringan lokal Arsip SK. */
    const cur = state.skTahunDiinisialisasi ? selT.value : String(state.tahunTerpilih);
    const tahunOpsi = Array.from(new Set(daftarTahunPilihan().concat(Object.keys(perTahun).map(Number))))
      .sort((a, b) => b - a);
    selT.innerHTML = '<option value="">Semua tahun</option>' + tahunOpsi
      .map(th => '<option value="' + th + '">' + esc(labelTahun(th)) +
        (perTahun[th] != null ? " — " + perTahun[th].toLocaleString("id-ID") + " SK" : "") + "</option>").join("");
    selT.value = tahunOpsi.map(String).includes(cur) || cur === "" ? cur : String(state.tahunTerpilih);
    state.skTahunDiinisialisasi = true;
  }
  if (selB) { const cur = selB.value;
    const tahunSk = selT ? selT.value : "";
    const bulanOpsi = Object.keys(perBulan).filter(ym => !tahunSk || ym.slice(0, 4) === tahunSk).sort().reverse();
    selB.innerHTML = '<option value="">Semua bulan' + (tahunSk ? " " + tahunSk : "") + "</option>" + bulanOpsi
      .map(ym => '<option value="' + ym + '">' + namaBulanYm(ym) + " — " + perBulan[ym].toLocaleString("id-ID") + " SK</option>").join("");
    selB.value = bulanOpsi.includes(cur) ? cur : ""; }
  if (selK) { const cur = selK.value;
    const kats = Array.from(new Set(rows.map(r => r.kategori).filter(Boolean).concat(KATEGORI_SK)));
    selK.innerHTML = '<option value="">Semua kategori</option>' + kats.map(k => '<option value="' + esc(k) + '">' + esc(k) + "</option>").join("");
    selK.value = cur; }
}
/* Galeri auto hidden: awalnya hanya 3 bulan terakhir tahun terpilih
   (tahun berjalan: bulan ini dan dua sebelumnya; tahun arsip: tiga
   bulan terakhir yang ada datanya), selebihnya muncul lengkap hanya
   ketika tombol "Lihat semua bulan" diklik. Pilihan diingat di
   perangkat. */
const KUNCI_GALERI_SEMUA = "tatasurat_galeri_semua_bulan_v1";
function galeriSemuaAwal() {
  if (state.galeriSemua != null) return state.galeriSemua;
  try { state.galeriSemua = localStorage.getItem(KUNCI_GALERI_SEMUA) === "1"; }
  catch (e) { state.galeriSemua = false; }
  return state.galeriSemua;
}
function renderGaleri() {
  const el = $("#galeriGrid"); if (!el) return;
  const seksi = $("#galeri");
  const bulanAktif = ($("#riwayatBulan") && $("#riwayatBulan").value) || bulanBawaanTahun(state.tahunTerpilih);
  /* Galeri = bulan-bulan dalam tahun terpilih (arsip tahun lalu utuh). */
  const daftar = bulanDalamTahun(state.tahunTerpilih).map(ym => ({ ym: ym, nama: namaBulanYm(ym) }));
  const semua = galeriSemuaAwal();
  const adaData = ym => { const r = state.ringkasanBulan[ym] || {};
    return (r.masuk || 0) + (r.keluar || 0) + (r.distribusi || 0) + (r.sk || 0) > 0; };
  let utama;
  if (Number(state.tahunTerpilih) === tahunBerjalan()) {
    utama = daftar.slice(0, 3).map(b => b.ym);
  } else {
    const berdata = daftar.filter(b => adaData(b.ym)).slice(0, 3).map(b => b.ym);
    utama = berdata.length ? berdata : daftar.slice(0, 3).map(b => b.ym);
  }
  const tampil = daftar;
  if (seksi) seksi.classList.toggle("galeri-terbuka", semua);
  $$(".galeri-toggle").forEach(tombol => {
    tombol.hidden = daftar.length <= 3;
    tombol.setAttribute("aria-expanded", semua ? "true" : "false");
    const label = tombol.querySelector(".galeri-toggle-label");
    if (label) label.textContent = semua ? "Sembunyikan" : "Lihat semua bulan";
    tombol.onclick = () => {
      state.galeriSemua = !galeriSemuaAwal();
      try { localStorage.setItem(KUNCI_GALERI_SEMUA, state.galeriSemua ? "1" : "0"); }
      catch (e) { /* penyimpanan penuh/diblokir: abaikan */ }
      if (seksi && state.galeriSemua) {
        seksi.classList.add("galeri-animasi");
        setTimeout(() => seksi.classList.remove("galeri-animasi"), 700);
      }
      renderGaleri();
    };
  });
  const galeriGagal = !!state.ringkasanGagalTahun[String(state.tahunTerpilih)] &&
    !daftar.some(b => (state.ringkasanBulan[b.ym] || {}).masuk != null);
  const totalOf = ym => { const r = state.ringkasanBulan[ym] || {};
    return (r.masuk != null && r.keluar != null && r.distribusi != null) ? r.masuk + r.keluar + r.distribusi : null; };
  const maks = Math.max(1, ...tampil.map(b => totalOf(b.ym) || 0));
  let urutanEkstra = 0;
  el.innerHTML = (galeriGagal
    ? '<div class="empty galeri-gagal"><strong>Angka galeri gagal dimuat dari server.</strong>' +
      '<p class="muted">Periksa koneksi lalu coba lagi.</p>' +
      '<button type="button" class="btn btn-primary btn-sm" id="galeriCobaLagi">Coba lagi</button></div>'
    : "") + tampil.map(b => {
    const ekstra = !utama.includes(b.ym);
    const gayaEkstra = ekstra ? ' style="animation-delay:' + Math.min(urutanEkstra++ * 45, 360) + 'ms"' : "";
    const r = state.ringkasanBulan[b.ym] || {};
    const total = totalOf(b.ym);
    const baris = (label, v) => '<div class="galeri-row"><span>' + label + "</span><strong>" + (v == null ? "—" : Number(v).toLocaleString("id-ID")) + "</strong></div>";
    return '<div class="galeri-card' + (b.ym === bulanAktif ? " active" : "") + (ekstra ? " galeri-ekstra" : "") + '"' + gayaEkstra + ' role="button" tabindex="0" data-galeri-card="' + b.ym + '" aria-label="Buka riwayat surat ' + esc(b.nama) + '">' +
      '<div class="galeri-head"><strong>' + b.nama + "</strong>" +
      (total == null ? "" : '<span class="badge beige">' + total.toLocaleString("id-ID") + " surat</span>") + "</div>" +
      (total ? '<div class="galeri-bar"><span style="width:' + Math.min(100, Math.max(4, total / maks * 100)) + '%"></span></div>' : "") +
      baris("Masuk", r.masuk) + baris("Keluar", r.keluar) + baris("Distribusi", r.distribusi) +
      '<button type="button" class="btn btn-outline btn-sm galeri-btn" data-galeri="' + b.ym + '">Riwayat</button></div>';
  }).join("");
  const tombolCoba = $("#galeriCobaLagi");
  if (tombolCoba) tombolCoba.addEventListener("click", () => {
    state.ringkasanGagalTahun[String(state.tahunTerpilih)] = false;
    renderGaleri();
    muatRekapCepat(state.tahunTerpilih, true);
    loadPublik({ senyap: true });
  });
  const buka = ym => {
    $("#riwayatBulan").value = ym;
    $("#distribusiBulan").value = ym;
    state.halaman.riwayat = 1; state.halaman.distribusi = 1;
    loadPublik();
    tampilkanTampilan("riwayat", "riwayat");
  };
  $$("#galeriGrid [data-galeri-card]").forEach(c => {
    c.addEventListener("click", () => buka(c.dataset.galeriCard));
    c.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); buka(c.dataset.galeriCard); } });
  });
}

/* ---------- Kalender Agenda live (agendaumum07) ---------- */
const AGENDA_API_URL = (CFG.AGENDA_API_URL || "https://script.google.com/a/macros/ar-raniry.ac.id/s/AKfycby8l8YBUZ4PJPWj3KmI4y6cjCPqYyttEVE2WBiyyvgrMVzFNnhBZ-UB0T2M2V7vsUBK/exec").trim();
const CACHE_AGENDA_KEY = "tatasurat_agenda_v1";
function tglIsoDari(v) {
  const t = String(v || "");
  const m = t.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const d = new Date(t);
  if (isNaN(d)) return "";
  const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  return wib.getUTCFullYear() + "-" + String(wib.getUTCMonth() + 1).padStart(2, "0") + "-" + String(wib.getUTCDate()).padStart(2, "0");
}
function jamAgenda(v) {
  const t = String(v || "").trim();
  if (!t) return "";
  if (/^\d{4}-\d{2}-\d{2}T/.test(t)) {
    const d = new Date(t);
    if (!isNaN(d)) {
      const menit = (d.getUTCHours() * 60 + d.getUTCMinutes() + 7 * 60) % (24 * 60);
      return String(Math.floor(menit / 60)).padStart(2, "0") + ":" + String(menit % 60).padStart(2, "0");
    }
  }
  const m = t.match(/(\d{1,2}):(\d{2})/);
  return m ? m[1].padStart(2, "0") + ":" + m[2] : "";
}
function normalisasiAgenda(data) {
  const kegiatan = (Array.isArray(data.agenda) ? data.agenda : []).map(a => ({
    nama: a.nama || a.namaKegiatan || "Kegiatan",
    penyelenggara: a.penyelenggara || a.fakultas || "",
    ruangan: a.ruangan || "",
    mulai: tglIsoDari(a.tglMulai), selesai: tglIsoDari(a.tglSelesai || a.tglMulai),
    jamMulai: jamAgenda(a.jamMulai || a.waktuMulai), jamSelesai: jamAgenda(a.jamSelesai || a.waktuSelesai),
    status: a.status || ""
  })).filter(a => a.mulai);
  const terlihat = new Set();
  const pinjaman = (Array.isArray(data.pinjamanKendaraan) ? data.pinjamanKendaraan : []).map(k => ({
    kendaraan: k.kendaraan || k.vehicleId || "Kendaraan",
    pemohon: k.pemohon || k.unit || "", tujuan: k.tujuan || "",
    mulai: tglIsoDari(k.tglMulai), selesai: tglIsoDari(k.tglSelesai || k.tglMulai),
    jamMulai: jamAgenda(k.jamMulai), jamSelesai: jamAgenda(k.jamSelesai),
    supir: k.supir || "", status: k.status || ""
  })).filter(k => {
    if (!k.mulai) return false;
    const kunci = [k.kendaraan, k.pemohon, k.tujuan, k.mulai, k.selesai].join("|").toLowerCase();
    if (terlihat.has(kunci)) return false;
    terlihat.add(kunci); return true;
  });
  return {
    kegiatan: kegiatan, pinjaman: pinjaman,
    ruangan: Array.isArray(data.ruangan) ? data.ruangan : [],
    kendaraan: Array.isArray(data.kendaraan) ? data.kendaraan : []
  };
}
function muatCacheAgenda() {
  if (state.agenda) return;
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_AGENDA_KEY) || "null");
    if (c && c.data) { state.agenda = c.data; state.agendaDiperbarui = c.waktu; }
  } catch (e) { /* abaikan */ }
}
async function loadAgenda(paksa) {
  if (state.memuatAgenda) return;
  muatCacheAgenda();
  if (!paksa && state.agendaDiperbarui && Date.now() - state.agendaDiperbarui < 5 * 60 * 1000) return;
  state.memuatAgenda = true;
  const upd = $("#agendaUpdated");
  if (upd && !state.agenda) upd.textContent = "Memuat data agenda…";
  try {
    const url = AGENDA_API_URL + (AGENDA_API_URL.includes("?") ? "&" : "?") + "action=getInitialData&_=" + Date.now();
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const data = await res.json();
    if (!data || !Array.isArray(data.agenda)) throw new Error("Format data agenda tidak sesuai.");
    state.agenda = normalisasiAgenda(data);
    state.agendaDiperbarui = Date.now();
    state.agendaGagal = false;
    try { localStorage.setItem(CACHE_AGENDA_KEY, JSON.stringify({ waktu: state.agendaDiperbarui, data: state.agenda })); } catch (e) { /* abaikan */ }
  } catch (e) {
    state.agendaGagal = true;
  } finally {
    state.memuatAgenda = false;
    renderAgendaSemua();
  }
}
function kegiatanPada(iso) {
  return ((state.agenda && state.agenda.kegiatan) || []).filter(a => a.mulai <= iso && iso <= (a.selesai || a.mulai))
    .sort((a, b) => (a.jamMulai || "").localeCompare(b.jamMulai || ""));
}
function pinjamanPada(iso) {
  return ((state.agenda && state.agenda.pinjaman) || []).filter(k => k.mulai <= iso && iso <= (k.selesai || k.mulai));
}
function isoTambahHari(iso, n) {
  const d = new Date(iso + "T00:00:00");
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
}
/* Agenda Terdekat & Pinjam Kendaraan Terdekat di landing page tampil
   sebagai tombol/kartu tombol gaya timbul yang jelas bisa diketuk;
   ketukan membuka rincian agenda/kendaraan tersebut. */
let agendaTombolData = [];
function tombolAgenda(jenis, item, judul, meta, ekstra) {
  const idx = agendaTombolData.push({ jenis: jenis, item: item }) - 1;
  const ikon = jenis === "kendaraan"
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 16 6.5 9.5A2 2 0 0 1 8.5 8h7a2 2 0 0 1 2 1.5L19 16"/><path d="M4 16h16v3h-2.5M4 19h2.5M9.5 19h5"/><circle cx="7.5" cy="17.5" r="1.6"/><circle cx="16.5" cy="17.5" r="1.6"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8.5 3v4M15.5 3v4"/></svg>';
  return '<button type="button" class="agenda-btn agenda-btn-' + jenis + '" data-agenda-tombol="' + idx +
    '" aria-label="Lihat rincian ' + esc(judul) + '">' +
    '<span class="agenda-btn-ikon">' + ikon + "</span>" +
    '<span class="agenda-btn-isi"><strong>' + esc(judul) + "</strong>" +
    (meta ? '<span class="agenda-btn-meta">' + esc(meta) + "</span>" : "") + (ekstra || "") + "</span>" +
    '<span class="agenda-btn-panah" aria-hidden="true">›</span></button>';
}
function bukaRincianAgendaTombol(idx) {
  const d = agendaTombolData[idx]; if (!d) return;
  const baris = (label, nilai) => nilai ? "<p><strong>" + label + ":</strong> " + esc(nilai) + "</p>" : "";
  const rentang = x => tglSingkat(x.mulai) + (x.selesai && x.selesai !== x.mulai ? " – " + tglSingkat(x.selesai) : "");
  const jam = x => [x.jamMulai, x.jamSelesai].filter(Boolean).join("–") ? [x.jamMulai, x.jamSelesai].filter(Boolean).join("–") + " WIB" : "";
  let judul, isi;
  if (d.jenis === "kendaraan") {
    const k = d.item; judul = k.kendaraan || "Pinjam Kendaraan";
    isi = baris("Tanggal", rentang(k)) + baris("Waktu", jam(k)) + baris("Pemohon/Peminjam", k.pemohon) +
      baris("Tujuan", k.tujuan) + (k.status ? "<p><strong>Status:</strong> " + badgeStatus(k.status) + "</p>" : "");
  } else {
    const a = d.item; judul = a.nama || "Agenda Kegiatan";
    isi = baris("Tanggal", rentang(a)) + baris("Waktu", jam(a)) + baris("Tempat/Ruangan", a.ruangan) +
      baris("Penyelenggara", a.penyelenggara);
  }
  openModal(judul, isi || '<p class="muted">Rincian belum tersedia.</p>',
    '<a class="btn btn-primary" href="#agenda" data-close-modal>Kalender Agenda</a>' +
    '<a class="btn btn-outline" href="' + esc(CFG.LINK_AGENDA || "#") + '" target="_blank" rel="noopener">Buka di Tab Baru</a>' +
    '<button type="button" class="btn btn-outline" data-close-modal>Tutup</button>');
}
function itemKegiatan(a, tampilTanggal, tombol) {
  const jam = [a.jamMulai, a.jamSelesai].filter(Boolean).join("–");
  const meta = [tampilTanggal ? tglSingkat(a.mulai) + (a.selesai && a.selesai !== a.mulai ? " – " + tglSingkat(a.selesai) : "") : "",
    jam ? jam + " WIB" : "", a.ruangan, a.penyelenggara].filter(Boolean).join(" · ");
  if (tombol) return tombolAgenda("kegiatan", a, a.nama, meta || tglSingkat(a.mulai));
  return '<div class="agenda-item"><strong>' + esc(a.nama) + "</strong>" + (meta ? "<span>" + esc(meta) + "</span>" : "") + "</div>";
}
function itemPinjaman(k, tombol) {
  const jam = [k.jamMulai, k.jamSelesai].filter(Boolean).join("–");
  const meta = [tglSingkat(k.mulai) + (k.selesai && k.selesai !== k.mulai ? " – " + tglSingkat(k.selesai) : ""),
    jam ? jam + " WIB" : "", k.pemohon, k.tujuan].filter(Boolean).join(" · ");
  if (tombol) return tombolAgenda("kendaraan", k, k.kendaraan, meta,
    k.status ? '<span class="agenda-btn-status">' + badgeStatus(k.status) + "</span>" : "");
  return '<div class="agenda-item"><strong>' + esc(k.kendaraan) + "</strong><span>" + esc(meta) + "</span>" +
    (k.status ? '<span>' + badgeStatus(k.status) + "</span>" : "") + "</div>";
}
function renderAgendaCols() {
  const elHari = $("#kegiatanHariIni"); if (!elHari) return;
  const hari = hariIni();
  const hariIniList = kegiatanPada(hari);
  let tigaList = [];
  for (let i = 1; i <= 3; i++) tigaList = tigaList.concat(kegiatanPada(isoTambahHari(hari, i)).map(a => Object.assign({ _iso: isoTambahHari(hari, i) }, a)));
  const pinjamanTerdekat = ((state.agenda && state.agenda.pinjaman) || [])
    .filter(k => (k.selesai || k.mulai) >= hari)
    .sort((a, b) => a.mulai.localeCompare(b.mulai));
  const setBadge = (id, n) => { const b = $(id); if (b) b.textContent = state.agenda ? n.toLocaleString("id-ID") : ""; };
  setBadge("#badgeHariIni", hariIniList.length);
  setBadge("#badgeTigaHari", tigaList.length);
  setBadge("#badgeKendaraan", pinjamanTerdekat.length);
  agendaTombolData = [];
  const kosong = teks => '<div class="agenda-item"><span class="muted">' + teks + "</span></div>";
  elHari.innerHTML = !state.agenda ? kosong(state.agendaGagal ? "Data agenda belum dapat dimuat." : "Memuat…")
    : hariIniList.length ? hariIniList.map(a => itemKegiatan(a, false, true)).join("") : kosong("Tidak ada kegiatan hari ini.");
  $("#kegiatanTigaHari").innerHTML = !state.agenda ? kosong(state.agendaGagal ? "Data agenda belum dapat dimuat." : "Memuat…")
    : tigaList.length ? tigaList.slice(0, 8).map(a => itemKegiatan(a, true, true)).join("") : kosong("Tidak ada kegiatan tiga hari ke depan.");
  $("#pinjamKendaraan").innerHTML = !state.agenda ? kosong(state.agendaGagal ? "Data kendaraan belum dapat dimuat." : "Memuat…")
    : pinjamanTerdekat.length ? pinjamanTerdekat.slice(0, 5).map(k => itemPinjaman(k, true)).join("") : kosong("Tidak ada pinjaman kendaraan terdekat.");
}
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("[data-agenda-tombol]");
  if (b) bukaRincianAgendaTombol(Number(b.dataset.agendaTombol));
});
function renderAgendaSemua() {
  const sum = $("#agendaSummary"), upd = $("#agendaUpdated");
  if (upd) upd.textContent = state.agendaDiperbarui
    ? "Diperbarui " + waktuIndo(new Date(state.agendaDiperbarui).toISOString()) + (state.agendaGagal ? " (pembaruan terakhir gagal)" : "")
    : state.agendaGagal ? "Gagal memuat data agenda — gunakan tombol Buka di Tab Baru." : "Memuat data agenda…";
  if (sum) {
    if (state.agenda) {
      const hari = hariIni();
      const mendatang = state.agenda.kegiatan.filter(a => (a.selesai || a.mulai) >= hari).length;
      const pinjamMendatang = state.agenda.pinjaman.filter(k => (k.selesai || k.mulai) >= hari).length;
      const chips = [mendatang.toLocaleString("id-ID") + " kegiatan mendatang",
        state.agenda.ruangan.length ? state.agenda.ruangan.length.toLocaleString("id-ID") + " aula/ruangan" : "",
        state.agenda.kendaraan.length ? state.agenda.kendaraan.length.toLocaleString("id-ID") + " kendaraan" : "",
        pinjamMendatang.toLocaleString("id-ID") + " pinjaman kendaraan mendatang"].filter(Boolean);
      sum.innerHTML = chips.map(c => '<span class="agenda-chip">' + esc(c) + "</span>").join("");
    } else {
      sum.innerHTML = state.agendaGagal
        ? '<span class="agenda-chip">Data live belum dapat dimuat dari sumber agenda.</span>' : "";
    }
  }
  renderAgendaCols();
  renderCalendar();
}
/* Cache data publik di peramban: tampil seketika dari cache terakhir,
   lalu perbarui diam-diam dari server (stale-while-revalidate).
   Cache dibedakan per tahun/bulan agar arsip tahun lalu tidak tertukar. */
/* Cache publik multi-slot per tahun/bulan (maks. 4 slot): pergantian
   bulan/tahun tidak lagi membuang snapshot kunjungan sebelumnya,
   sehingga pembukaan pertama di bulan/tahun baru tetap langsung
   berisi data. Snapshot ringan terpisah menyimpan angka semua tahun
   + Informasi Terbaru + Arsip SK untuk first paint. Hanya data
   publik yang disimpan persisten di perangkat. */
function bacaSlotCachePublik() {
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_PUBLIK_KEY) || "null");
    if (c && c.slot && typeof c.slot === "object") return c.slot;
    const lama = JSON.parse(localStorage.getItem(CACHE_PUBLIK_LAMA_KEY) || "null");
    if (lama && lama.data) {
      const slot = {};
      slot[lama.tahun + "|" + lama.bulan + "|" + lama.bulanDist] = lama;
      return slot;
    }
  } catch (e) { /* abaikan */ }
  return {};
}
function bacaCachePublik(tahun, bulan, bulanDist) {
  const entri = bacaSlotCachePublik()[tahun + "|" + bulan + "|" + bulanDist];
  return entri && entri.data ? entri.data : null;
}
function simpanCachePublik(tahun, bulan, bulanDist, data) {
  const tulis = () => {
    try {
      const slot = bacaSlotCachePublik();
      slot[tahun + "|" + bulan + "|" + bulanDist] =
        { tahun: tahun, bulan: bulan, bulanDist: bulanDist, waktu: Date.now(), data: data };
      Object.keys(slot).sort((a, b) => (slot[b].waktu || 0) - (slot[a].waktu || 0))
        .slice(4).forEach(k => delete slot[k]);
      localStorage.setItem(CACHE_PUBLIK_KEY, JSON.stringify({ slot: slot }));
    } catch (e) { /* kuota penuh: abaikan */ }
    try {
      localStorage.setItem(CACHE_SNAPSHOT_KEY, JSON.stringify({ waktu: Date.now(), data: {
        tahun: data.tahun, daftarTahun: data.daftarTahun,
        statistik: data.statistik, statistikTahun: data.statistikTahun,
        statistikTotal: data.statistikTotal, statistikSemua: data.statistikSemua,
        ringkasanBulan: data.ringkasanBulan, galeriBulan: data.galeriBulan,
        rekapTahunan: data.rekapTahunan, rekapSemuaTahun: data.rekapSemuaTahun,
        pengumuman: data.pengumuman, arsipSk: data.arsipSk,
        pengaturan: data.pengaturan, sinkronisasi: data.sinkronisasi
      } }));
    } catch (e) { /* abaikan */ }
  };
  if (window.requestIdleCallback) requestIdleCallback(tulis, { timeout: 3000 });
  else setTimeout(tulis, 800);
}
/* Terapkan snapshot publik terakhir SEBELUM render pertama: angka
   semua tahun, Informasi Terbaru, dan Arsip SK langsung tampil,
   lalu data segar menggantikannya di latar. Angka tahun berjalan
   berasal dari snapshot tahun itu sendiri (rekapSemuaTahun), bukan
   angka tahun lama yang disamarkan. */
function terapkanSnapshotAwal() {
  if (DEMO) return;
  try {
    const c = JSON.parse(localStorage.getItem(CACHE_SNAPSHOT_KEY) || "null");
    let data = c && c.data ? c.data : null;
    if (!data) {
      const slot = bacaSlotCachePublik();
      const terbaru = Object.values(slot).sort((a, b) => (b.waktu || 0) - (a.waktu || 0))[0];
      data = terbaru && terbaru.data ? terbaru.data : null;
    }
    if (!data) return;
    serapDataTahun(data);
    serapRingkasanBackend(data.ringkasanBulan);
    serapRingkasanBackend(data.galeriBulan);
    if (!state.publik) state.publik = {
      pengumuman: data.pengumuman || [], arsipSk: data.arsipSk || [],
      pengaturan: data.pengaturan || {}, sinkronisasi: data.sinkronisasi || {},
      suratMasuk: [], suratKeluar: [], distribusi: []
    };
  } catch (e) { /* abaikan */ }
}
function skeletonPublik() {
  const skel = '<div class="skeleton" aria-hidden="true"><span></span><span></span><span></span><span></span></div><p class="muted small">Memuat data terbaru…</p>';
  ["riwayatList", "distribusiPublikList", "skList"].forEach(id => { const el = document.getElementById(id); if (el) el.innerHTML = skel; });
  $("#pengumumanList").innerHTML = skel;
  const heroSkel = $("#heroStats"); if (heroSkel) heroSkel.innerHTML = ["Surat Masuk", "Surat Keluar", "Distribusi", "Arsip SK"].map(l => '<div class="stat"><b class="skeleton-angka">…</b><span>' + l + "</span></div>").join("");
  const rk = $("#rekapTahunanIsi"); if (rk) rk.innerHTML = skel;
  const bd = $("#perbandinganTahunIsi"); if (bd) bd.innerHTML = skel;
}
/* Baris "Arsip tercatat tahun …" memakai sumber yang sama dengan kartu
   statistik/rekap (hitungRekapTahun) dan diperbarui lagi setelah jumlah
   bulan selesai dilengkapi, agar tidak tertinggal tampil strip. */
function renderArsipTercatat() {
  const el = $("#arsipTercatat");
  if (!el || !state.publik) return;
  const tahun = state.tahunTerpilih;
  const rk = hitungRekapTahun(tahun), tot = state.statistikTotal;
  el.innerHTML = "<strong>Arsip tercatat tahun " + tahun + "</strong> (" + statusTahun(tahun) + ")<br>" +
    [rk.total.masuk, rk.total.keluar, rk.total.distribusi, rk.total.sk]
      .map((v, i) => angkaAtauStrip(v) + " " + ["surat masuk", "surat keluar", "distribusi", "arsip SK"][i]).join(" · ") +
    (tot ? "<br>Total semua tahun: " +
      [tot.suratMasuk, tot.suratKeluar, tot.distribusi, tot.sk]
        .map((v, i) => angkaAtauStrip(v == null ? null : Number(v)) + " " + ["surat masuk", "surat keluar", "distribusi", "arsip SK"][i]).join(" · ")
      : "") +
    " · " + pengumumanTampil(state.publik.pengumuman).length.toLocaleString("id-ID") + " informasi terbaru";
}
function terapkanPublik(data, bulan, bulanDist, tahun) {
  bulanDist = bulanDist || bulan;
  tahun = tahunDariNilai(tahun) || state.tahunTerpilih;
  state.publik = data; state.publikBulan = bulan;
  serapDataTahun(data);
  serapRingkasanBackend(data.ringkasanBulan);
  (data.arsipSk || []).forEach(r => catatTahunTersedia(String(r.tanggalSk || "").slice(0, 4)));
  catatRingkasan(bulan, (data.suratMasuk || []).length, (data.suratKeluar || []).length, bulanDist === bulan ? (data.distribusi || []).length : null);
  catatKategoriBulan(bulan, data.suratMasuk || [], data.suratKeluar || []);
  if (bulanDist !== bulan) catatRingkasan(bulanDist, null, null, (data.distribusi || []).length);
  isiPemilihTahun();
  isiDropdownBulan();
  const peng = data.pengaturan || {};
  const fotoDariPeng = parseFotoHero(peng.fotoHero);
  const fotoHeroAktif = fotoDariPeng.length ? fotoDariPeng : fotoHeroDariPengumuman(data.pengumuman);
  const fotoInfoAktif = parseFotoInformasi(peng.fotoInformasi) || fotoInformasiDariPengumuman(data.pengumuman);
  data.pengaturan = Object.assign({}, peng, { fotoHero: fotoHeroAktif, fotoInformasi: fotoInfoAktif });
  renderHeroFoto(fotoHeroAktif);
  renderInfoFoto(fotoInfoAktif);
  const judulTampil = (peng.judul && peng.judul !== "TataSurat") ? peng.judul : (CFG.JUDUL || "Manajemen Tata Persuratan dan Agenda Kegiatan");
  $("#heroJudul").textContent = judulTampil;
  $("#brandInstansi").textContent = NAMA_INSTANSI;
  $("#brandJudul").textContent = "Sub Bagian Umum dan Rumah Tangga";
  document.title = "TataSurat — " + judulTampil + " " + NAMA_INSTANSI;
  const subBackend = String(peng.subjudul || "").trim();
  $("#heroSubjudul").textContent = (subBackend && subBackend !== "Manajemen Tata Persuratan UIN Ar-Raniry Banda Aceh")
    ? subBackend : (CFG.SUBJUDUL || subBackend);
  /* Statistik hero = tahun terpilih (bukan total semua tahun). */
  renderStatistikTahun();
  isiDropdownSk(data.arsipSk || []);
  const s = data.sinkronisasi || {};
  const bagian = [["Surat", s.surat], ["Distribusi", s.distribusi], ["Arsip SK", s.sk]]
    .filter(x => x[1] && (x[1].waktu || x[1]));
  $("#syncInfo").textContent = DEMO
    ? "Mode Demo: data contoh lokal, belum ada sinkronisasi server."
    : "Sinkronisasi terakhir: " + (bagian.length
      ? bagian.map(x => x[0] + " " + waktuIndo(x[1])).join(" · ") : "—");
  const skSync = $("#skSyncInfo");
  if (skSync) skSync.textContent = (!DEMO && s.sk && (s.sk.waktu || s.sk))
    ? " (sinkronisasi terakhir " + waktuIndo(s.sk) + ")" : "";
  const namaBulan = namaBulanYm(bulan);
  const nMasuk = (data.suratMasuk || []).length, nKeluar = (data.suratKeluar || []).length, nDist = (data.distribusi || []).length;
  $("#tabMasukN").textContent = "(" + nMasuk.toLocaleString("id-ID") + ")";
  $("#tabKeluarN").textContent = "(" + nKeluar.toLocaleString("id-ID") + ")";
  $("#bulanIniInfo").textContent = (bulan === bulanIni() ? "Bulan ini (" + namaBulan + "): "
    : tahun === tahunBerjalan() ? namaBulan + ": "
    : "Arsip " + namaBulan + ": ") +
    nMasuk.toLocaleString("id-ID") + " masuk · " + nKeluar.toLocaleString("id-ID") + " keluar · " +
    nDist.toLocaleString("id-ID") + " distribusi.";
  renderArsipTercatat();
  renderPengumumanPublik(); renderRiwayat(); renderDistribusiPublik(); renderSkPublik(); renderGaleri(); renderRekapPublik(); renderStatistikKategori();
}
async function loadPublik(opsi) {
  const senyap = !!(opsi && opsi.senyap);
  if (state.memuatPublik) { state.muatPublikBerikut = true; return; }
  const tahun = state.tahunTerpilih;
  const bulanValid = v => v && v.slice(0, 4) === String(tahun) ? v : bulanBawaanTahun(tahun);
  const bulan = bulanValid($("#riwayatBulan").value);
  const bulanDist = bulanValid($("#distribusiBulan").value || bulan);
  if (!state.publik || state.publikBulan !== bulan) {
    const cache = bacaCachePublik(tahun, bulan, bulanDist);
    if (cache) terapkanPublik(cache, bulan, bulanDist, tahun);
    else if (!senyap && !state.publik) skeletonPublik();
  }
  /* Pelengkapan bulan lain TIDAK dimulai di sini: 3 panggilan berat
     paralel terbukti memperlambat data utama (terukur 17 dtk vs 11 dtk
     sendirian). Ia dimulai setelah data utama tampil, di akhir fungsi. */
  /* publicData sudah memuat galeriBulan + rekap semua tahun, jadi
     rekapTahun TIDAK diminta sejajar: dua panggilan ke backend yang
     sama terbukti saling memperlambat (rekap dingin 13+ detik).
     Rekap cepat hanya cadangan bila data utama gagal. */
  state.memuatPublik = true;
  const syncEl = $("#syncInfo"), syncAwal = syncEl.textContent;
  if (state.publik && !DEMO) syncEl.textContent = syncAwal.replace(/ · memperbarui…$/, "") + " · memperbarui…";
  try {
    /* Kontrak: publicData {tahun, bulan, bulanDistribusi}. Backend lama
       mengabaikan tahun/bulanDistribusi dan tetap mengembalikan bulan
       terpilih; distribusi bulan berbeda diminta terpisah bila perlu. */
    const janji = [api("publicData", { tahun: tahun, bulan: bulan, bulanDistribusi: bulanDist })];
    if (bulanDist !== bulan) janji.push(api("publicData", { tahun: tahun, bulan: bulanDist, bulanDistribusi: bulanDist }));
    const hasil = await Promise.all(janji);
    const data = hasil[0];
    if (hasil[1]) data.distribusi = hasil[1].distribusi || [];
    deteksiNotifikasiDistribusi(data.distribusi || [], bulanDist);
    const hashPerihal = rows => { let h = 0; (rows || []).forEach(r => {
      const t = String(r.perihal || "") + "|" + String(r.sifat || "");
      for (let i = 0; i < t.length; i++) h = ((h << 5) - h + t.charCodeAt(i)) | 0;
    }); return h; };
    const sig = JSON.stringify([tahun, bulan, bulanDist, data.statistik, data.statistikTotal, data.daftarTahun,
      hashPerihal(data.suratMasuk), hashPerihal(data.suratKeluar),
      data.rekapTahunan, data.ringkasanBulan,
      (data.suratMasuk || []).length, (data.suratKeluar || []).length,
      (data.distribusi || []).length, (data.arsipSk || []).length, data.sinkronisasi,
      (data.suratMasuk || [])[0], (data.distribusi || [])[0], (data.arsipSk || [])[0], data.pengumuman,
      (data.distribusi || []).map(r => String(r.id || "") + ":" + String(r.status || "")).join(",")]);
    simpanCachePublik(tahun, bulan, bulanDist, data);
    if (tahun !== state.tahunTerpilih) {
      /* Pengguna mengganti tahun saat permintaan berjalan: jangan timpa
         pilihan barunya; muatan berikutnya akan mengambil tahun baru. */
      state.muatPublikBerikut = true;
    } else if (sig !== state.publikSig || state.publikBulan !== bulan || !state.publik) {
      state.publikSig = sig;
      terapkanPublik(data, bulan, bulanDist, tahun);
    } else {
      syncEl.textContent = syncAwal.replace(/ · memperbarui…$/, "");
    }
  } catch (e) {
    muatRekapCepat(tahun, true);
    if (state.publik) { syncEl.textContent = syncAwal.replace(/ · memperbarui…$/, ""); if (!senyap) toast("Gagal memperbarui data, menampilkan data terakhir.", true); }
    else {
      toast("Data belum dapat dimuat. Silakan tekan Coba lagi.", true);
      $("#pengumumanList").innerHTML = '<p class="muted">Data belum dapat dimuat. ' +
        'Koneksi atau server sedang lambat.</p>' +
        '<button type="button" class="btn btn-primary btn-sm" id="publikCobaLagi">Coba lagi</button>';
      const btn = $("#publikCobaLagi");
      if (btn) btn.addEventListener("click", () => loadPublik());
    }
  } finally { state.memuatPublik = false; }
  if (state.muatPublikBerikut) {
    state.muatPublikBerikut = false;
    if (!$("#landing").hidden) { loadPublik({ senyap: true }); return; }
  }
  /* Pelengkapan bulan sudah dimulai paralel di awal loadPublik;
     panggilan ini hanya memastikan tahun terpilih terbaru ikut antre. */
  if (state.publik) lengkapiRingkasanBulan();
}
/* Real-time: perbarui diam-diam tiap 45 detik saat tab terlihat dan
   setiap kali pengguna kembali ke tab, tanpa memuat ulang halaman.
   Polling ini juga yang mendeteksi setiap pembaruan distribusi
   (baru tercatat/terkirim dan perubahan status) untuk banner
   notifikasi di atas landing page (dan di APK). */
setInterval(() => {
  if (!document.hidden && !$("#landing").hidden && !DEMO && !state.melengkapiRingkasan && !state.memuatPublik) { loadPublik({ senyap: true }); cekDistribusiTerkini(); }
  /* Agenda digeser 20 detik agar tidak berebut jaringan/CPU dengan
     publicData; datanya sendiri cukup segar 5 menit. */
  setTimeout(() => { if (!document.hidden && !$("#landing").hidden) loadAgenda(false); }, 20000);
}, 45000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && !$("#landing").hidden && !DEMO && !state.melengkapiRingkasan && !state.memuatPublik) { loadPublik({ senyap: true }); cekDistribusiTerkini(); }
});
/* Kalender agenda */
function renderDaftarLibur() {
  const el = $("#daftarLibur"); if (!el) return;
  const cur = state.calCursor, y = cur.getFullYear(), m = cur.getMonth();
  const daftar = Object.keys(HARI_LIBUR)
    .filter(iso => { const d = new Date(iso + "T00:00:00"); return d.getFullYear() === y && d.getMonth() === m; })
    .sort();
  el.innerHTML = daftar.length
    ? '<strong class="daftar-libur-judul">Hari libur ' + esc(cur.toLocaleDateString("id-ID", { month: "long", year: "numeric" })) + ":</strong> " +
      daftar.map(iso => '<span class="badge red">' + esc(tglSingkat(iso)) + "</span> " + esc(HARI_LIBUR[iso])).join(" · ")
    : '<span class="muted small">Tidak ada hari libur nasional/cuti bersama pada ' +
      esc(cur.toLocaleDateString("id-ID", { month: "long", year: "numeric" })) + ".</span>";
}
function renderCalendar() {
  const cal = $("#calendar"); if (!cal) return;
  const cur = state.calCursor, y = cur.getFullYear(), m = cur.getMonth();
  $("#calTitle").textContent = cur.toLocaleDateString("id-ID", { month: "long", year: "numeric" });
  const first = new Date(y, m, 1), start = new Date(y, m, 1 - first.getDay());
  const today = hariIni();
  let html = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"].map(d => '<div class="cal-dow">' + d + "</div>").join("");
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    const hol = HARI_LIBUR[iso];
    const nKegiatan = kegiatanPada(iso).length, nKendaraan = pinjamanPada(iso).length;
    const cls = ["cal-day", d.getMonth() !== m ? "other" : "", d.getDay() === 0 ? "sunday" : "", hol ? "holiday" : "", iso === today ? "today" : ""].join(" ");
    const labelTanggal = d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) +
      (hol ? ", " + hol : "") + (nKegiatan ? ", " + nKegiatan + " kegiatan" : "") +
      (nKendaraan ? ", " + nKendaraan + " pinjaman kendaraan" : "");
    html += '<button type="button" class="' + cls + '" data-cal-date="' + iso + '" aria-label="' + esc(labelTanggal) + '"><span class="num">' + d.getDate() + "</span>" +
      ((nKegiatan || nKendaraan)
        ? '<span class="cal-dots" aria-hidden="true">' +
          (nKegiatan ? '<span class="cal-count" title="' + nKegiatan + ' kegiatan">' + nKegiatan + "</span>" : "") +
          (nKendaraan ? '<span class="cal-count kendaraan" title="' + nKendaraan + ' pinjaman kendaraan">' + nKendaraan + "</span>" : "") +
          "</span>"
        : "") +
      (hol ? '<span class="hol">' + esc(hol) + "</span>" : "") + "</button>";
  }
  cal.innerHTML = html;
  renderDaftarLibur();
  $$("#calendar [data-cal-date]").forEach(b => b.addEventListener("click", () => {
    const iso = b.dataset.calDate, hol = HARI_LIBUR[iso];
    const d = new Date(iso + "T00:00:00");
    const namaHari = d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const keg = kegiatanPada(iso), ken = pinjamanPada(iso);
    let isi = "";
    if (hol) isi += '<p><span class="badge red">Hari libur</span> <strong>' + esc(hol) + "</strong></p>";
    else if (d.getDay() === 0) isi += '<p><span class="badge red">Minggu</span> Hari libur mingguan.</p>';
    isi += "<h4>Agenda &amp; Booking Aula (" + keg.length + ")</h4>" +
      (keg.length ? '<div class="agenda-list">' + keg.map(a => itemKegiatan(a, true)).join("") + "</div>"
        : '<p class="muted">' + (state.agenda ? "Tidak ada kegiatan/booking aula pada tanggal ini." : "Data agenda belum termuat.") + "</p>");
    isi += "<h4>Pinjam Kendaraan (" + ken.length + ")</h4>" +
      (ken.length ? '<div class="agenda-list">' + ken.map(itemPinjaman).join("") + "</div>"
        : '<p class="muted">' + (state.agenda ? "Tidak ada pinjaman kendaraan pada tanggal ini." : "Data kendaraan belum termuat.") + "</p>");
    openModal(namaHari, isi,
      '<a class="btn btn-primary" href="' + esc(CFG.LINK_AGENDA || "#") + '" target="_blank" rel="noopener">Buka di Tab Baru</a><button type="button" class="btn btn-outline" data-close-modal>Tutup</button>');
  }));
}
/* Login */
const ROLE_DESC = { super_admin: "Mengelola semuanya", admin_masuk: "Mengelola surat masuk", admin_keluar: "Mengelola surat keluar", admin_distribusi: "Mengelola distribusi surat", admin_sk: "Mengelola arsip SK" };
/* Percepatan login: backend Apps Script lama lambat (publicData terukur
   belasan detik), jadi (1) server dihangatkan dengan ping begitu form
   login tampil, (2) data publik dashboard di-prefetch paralel selagi
   admin mengetik/memverifikasi kata sandi, dan (3) Ringkasan dirender
   seketika dari data landing/cache lalu disegarkan di latar. Data admin
   tidak pernah ditampilkan sebelum login sah. */
let janjiPublikSegar = null;
function mintaPublikSegar(tahun, bulan) {
  const kunci = tahun + "|" + bulan;
  if (janjiPublikSegar && janjiPublikSegar.kunci === kunci && Date.now() - janjiPublikSegar.waktu < 60000)
    return janjiPublikSegar.janji;
  const janji = api("publicData", { tahun: tahun, bulan: bulan, bulanDistribusi: bulan });
  janjiPublikSegar = { kunci: kunci, janji: janji, waktu: Date.now() };
  janji.catch(() => { if (janjiPublikSegar && janjiPublikSegar.janji === janji) janjiPublikSegar = null; });
  return janji;
}
function hangatkanDanPrefetchLogin() {
  if (DEMO) return;
  api("ping", {}).catch(() => {});
  if (!state.publik && !state.memuatPublik) {
    const tahun = state.tahunTerpilih, bulan = bulanBawaanTahun(tahun);
    mintaPublikSegar(tahun, bulan).then(data => {
      if (!state.publik && data) {
        state.publik = data;
        serapDataTahun(data); serapRingkasanBackend(data.ringkasanBulan);
        catatRingkasan(bulan, (data.suratMasuk || []).length, (data.suratKeluar || []).length, (data.distribusi || []).length);
      }
    }).catch(() => {});
  }
}
function showLogin() {
  if (state.token && state.role) return showDashboard();
  hangatkanDanPrefetchLogin();
  const opts = Object.keys(ROLES).map((r, i) =>
    '<label class="role-card"><input type="radio" name="role" value="' + r + '"' + (i === 0 ? " checked" : "") + '><span><strong>' + esc(ROLES[r]) + "</strong><small>" + esc(ROLE_DESC[r] || "") + "</small></span></label>").join("");
  openModal("Login Admin",
    (DEMO ? '<div class="notice warn">Mode Demo — gunakan kata sandi <strong>demo</strong> untuk peran apa pun.</div>' : "") +
    '<form id="loginForm" class="stack">' +
    '<fieldset class="role-fieldset"><legend>Peran</legend><div class="role-grid">' + opts + "</div></fieldset>" +
    '<label>Kata sandi<input name="password" type="password" autocomplete="current-password" required></label>' +
    '<button class="btn btn-primary" type="submit">Masuk</button></form>');
  $("#loginForm").addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(e.target), btn = e.target.querySelector("button");
    btn.disabled = true; btn.textContent = "Memeriksa…";
    hangatkanDanPrefetchLogin();
    try {
      const data = await api("login", { role: fd.get("role"), password: fd.get("password") });
      state.token = data.token; state.role = data.role; state.namaRole = data.namaRole || ROLES[data.role] || data.role;
      simpanSesiTersimpan();
      closeModal(); toast("Selamat datang, " + state.namaRole + ".");
      showDashboard();
    } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = "Masuk"; }
  });
}

/* ---------- Dashboard ---------- */
const EDIT_MAP = {
  super_admin: ["surat_masuk", "surat_keluar", "distribusi", "surat_distribusi", "arsip_sk", "pengumuman", "penerima", "pengaturan"],
  admin_masuk: ["surat_masuk", "pengumuman", "pengaturan"],
  admin_keluar: ["surat_keluar", "pengumuman", "pengaturan"],
  admin_distribusi: ["distribusi", "surat_distribusi", "penerima", "pengumuman", "pengaturan"],
  admin_sk: ["arsip_sk", "pengumuman", "pengaturan"]
};
const canEdit = col => (EDIT_MAP[state.role] || []).includes(col);
const VIEWS = [
  ["ringkasan", "Ringkasan", "ringkasan", null],
  ["masuk", "Masuk", "masuk", "surat_masuk"],
  ["keluar", "Keluar", "keluar", "surat_keluar"],
  ["distribusi", "Buat Distribusi", "distribusi", "distribusi"],
  ["arsip-distribusi", "Arsip Distribusi", "agenda", "distribusi"],
  ["sk", "SK", "sk", "arsip_sk"],
  ["rekap-tahunan", "Rekap Tahunan", "ringkasan", null],
  ["agenda-kendaraan", "Agenda & Kendaraan", "agenda", null],
  ["pengumuman", "Informasi Terbaru", "pengumuman", "pengumuman"],
  ["penerima", "Data Penerima", "penerima", "penerima"],
  ["foto-hero", "Foto Hero & Informasi", "galeri", null],
  ["pengaturan", "Pengaturan", "pengaturan", "pengaturan"]
];
function showDashboard() {
  $("#landing").hidden = true; $("#dashboard").hidden = false;
  $("#dashRoleLabel").textContent = state.namaRole || ROLES[state.role] || "Admin";
  renderDashNav(); renderDashView(state.dashView || "ringkasan");
  prefetchAdminDiLatar();
  window.scrollTo(0, 0);
}
function showLanding() {
  $("#dashboard").hidden = true; $("#landing").hidden = false;
  loadPublik(); window.scrollTo(0, 0);
}
function renderDashNav() {
  const grup = [["Utama", ["ringkasan"]], ["Input & Distribusi", ["masuk", "keluar", "distribusi"]], ["Arsip", ["arsip-distribusi", "sk", "rekap-tahunan", "agenda-kendaraan"]], ["Kelola", ["pengumuman", "penerima", "foto-hero", "pengaturan"]]];
  const byId = {}; VIEWS.forEach(v => byId[v[0]] = v);
  const tombol = v => '<button type="button" data-view="' + v[0] + '" class="' + (state.dashView === v[0] ? "active" : "") + '">' + ICONS[v[2]] +
    "<span>" + esc(v[1]) + "</span>" + (v[3] && !canEdit(v[3]) ? '<span class="ro">lihat saja</span>' : "") + "</button>";
  $("#dashNav").innerHTML = grup.map(g =>
    '<div class="nav-group">' + g[0] + "</div>" + g[1].filter(id => byId[id] && (id !== "foto-hero" || state.role === "super_admin")).map(id => tombol(byId[id])).join("")
  ).join("");
  $$("#dashNav [data-view]").forEach(b => b.addEventListener("click", () => renderDashView(b.dataset.view)));
  /* Ponsel: nav bawah 5 item + sheet Lainnya bergrup Arsip/Kelola/Akun. */
  const bawah = [["ringkasan", "Ringkasan"], ["masuk", "Masuk"], ["keluar", "Keluar"], ["distribusi", "Distribusi"]];
  const diLainnya = ["arsip-distribusi", "sk", "rekap-tahunan", "agenda-kendaraan", "pengumuman", "penerima", "foto-hero", "pengaturan"].includes(state.dashView);
  const bottom = $("#dashBottomNav");
  if (bottom) {
    bottom.innerHTML = bawah.map(([id, label]) => { const v = byId[id]; return (
      '<button type="button" data-view="' + id + '" class="' + (state.dashView === id ? "active" : "") + '">' + ICONS[v[2]] + "<span>" + label + "</span></button>"); }).join("") +
      '<button type="button" id="btnDashLainnya" class="' + (diLainnya ? "active" : "") + '">' + ICONS.pengaturan + "<span>Lainnya</span></button>";
    $$("#dashBottomNav [data-view]").forEach(b => b.addEventListener("click", () => renderDashView(b.dataset.view)));
    const btnLain = $("#btnDashLainnya");
    if (btnLain) btnLain.addEventListener("click", bukaSheetLainnya);
  }
  const sheetGrup = [["Arsip", ["arsip-distribusi", "sk", "rekap-tahunan", "agenda-kendaraan"]], ["Kelola", ["pengumuman", "penerima", "foto-hero", "pengaturan"]]];
  const sheetBody = $("#dashSheetBody");
  if (sheetBody) {
    sheetBody.innerHTML = sheetGrup.map(g =>
      '<div class="nav-group">' + g[0] + "</div>" + g[1].filter(id => byId[id] && (id !== "foto-hero" || state.role === "super_admin")).map(id => tombol(byId[id])).join("")
    ).join("") +
      '<div class="nav-group">Akun</div>' +
      '<p class="muted small sheet-akun">Masuk sebagai <strong>' + esc(state.namaRole || ROLES[state.role] || "Admin") + "</strong></p>" +
      '<button type="button" id="sheetKeLanding">' + ICONS.info + "<span>Lihat Situs</span></button>" +
      '<button type="button" id="sheetLogout">' + ICONS.login + "<span>Logout</span></button>";
    $$("#dashSheetBody [data-view]").forEach(b => b.addEventListener("click", () => { tutupSheetLainnya(); renderDashView(b.dataset.view); }));
    const keLanding = $("#sheetKeLanding"); if (keLanding) keLanding.addEventListener("click", () => { tutupSheetLainnya(); showLanding(); });
    const lo = $("#sheetLogout"); if (lo) lo.addEventListener("click", () => { tutupSheetLainnya(); logout(true); });
  }
}
function bukaSheetLainnya() { const b = $("#dashSheetBackdrop"); if (b) b.hidden = false; }
function tutupSheetLainnya() { const b = $("#dashSheetBackdrop"); if (b) b.hidden = true; }
/* Tabel arsip dashboard di ponsel tampil sebagai kartu: beri data-label
   dari kepala kolom agar CSS bisa menampilkannya per baris. */
function labeliTabelDashboard(root) {
  $$("table", root || document).forEach(t => {
    const heads = $$("thead th", t).map(th => th.textContent.trim());
    if (!heads.length) return;
    $$("tbody tr", t).forEach(tr => {
      Array.from(tr.children).forEach((td, i) => { if (heads[i]) td.setAttribute("data-label", heads[i]); });
    });
  });
}
/* Kontrak: list {collection, cari, bulan, tahun, limit}; tahun kosong =
   semua tahun. Backend lama mengabaikan tahun, karena itu arsip dashboard
   juga menyaring tahun di sisi frontend menurut tanggal data. */
/* Cache daftar admin (stale-while-revalidate): kunjungan ulang ke menu
   yang sama tampil seketika dari cache, data segar diambil di latar.
   Cache hanya di memori sesi ini (tidak disimpan ke localStorage karena
   berisi data admin), dikosongkan setiap simpan/hapus/upload, dan
   permintaan yang sama tidak diduplikasi selagi berjalan. */
const cacheListAdmin = new Map(); // kunci -> {rows, waktu, janji}
const CACHE_LIST_TTL_MS = 5 * 60 * 1000;
const COLLECTION_TAHUN = ["surat_masuk", "surat_keluar", "distribusi", "surat_distribusi", "arsip_sk"];
function kunciList(collection, cari, bulan, tahun) {
  return [collection, cari || "", bulan || "", tahun || ""].join("|");
}
function simpanCacheList(collection, cari, bulan, tahun, rows) {
  cacheListAdmin.set(kunciList(collection, cari, bulan, tahun),
    { rows: rows, waktu: Date.now(), janji: null });
  state.cache[collection] = rows;
}
/* Satu panggilan adminData mengisi cache SEMUA menu admin sekaligus
   (dulu: 8 panggilan list berurutan saat senggang, tiap menu pertama
   menunggu gilirannya membaca sheet ribuan baris). Menu yang dibuka
   selagi panggilan ini berjalan ikut menunggu janji yang sama, bukan
   membuat panggilan list sendiri yang berebut backend. Backend lama
   tanpa adminData: jatuh ke prefetch list sejajar terbatas. */
let janjiAdminData = null, adminDataTahun = null, adminDataTidakAda = false;
function muatAdminSekaligus(tahun) {
  if (janjiAdminData && adminDataTahun === tahun) return janjiAdminData;
  adminDataTahun = tahun;
  janjiAdminData = api("adminData", { tahun: tahun }).then(data => {
    const cols = (data && data.collections) || {};
    COLLECTION_TAHUN.forEach(col => {
      if (!Array.isArray(cols[col])) return;
      if (col === "surat_keluar") {
        simpanCacheList(col, "", "", "", cols[col]);
        simpanCacheList(col, "", "", tahun,
          cols[col].filter(r => tahunBaris(r, col) === String(tahun)));
      } else simpanCacheList(col, "", "", tahun, cols[col]);
    });
    ["pengumuman", "penerima", "pengaturan"].forEach(col => {
      if (Array.isArray(cols[col])) simpanCacheList(col, "", "", "", cols[col]);
    });
    return cols;
  }).catch(e => {
    if (/tidak dikenal/i.test(String(e && e.message || ""))) adminDataTidakAda = true;
    throw e;
  }).finally(() => { janjiAdminData = null; });
  return janjiAdminData;
}
function fetchList(collection, cari, bulan, tahun, limit, segar) {
  const kunci = kunciList(collection, cari, bulan, tahun);
  if (segar) cacheListAdmin.delete(kunci);
  const entri = cacheListAdmin.get(kunci);
  const ambil = () => {
    const kini = cacheListAdmin.get(kunci);
    if (kini && kini.janji) return kini.janji;
    const janji = api("list", { collection: collection, cari: cari || "", bulan: bulan || "",
      tahun: tahun ? Number(tahun) : "", limit: limit || 5000 })
      .then(data => {
        const rows = Array.isArray(data) ? data : (data.rows || []);
        simpanCacheList(collection, cari, bulan, tahun, rows);
        return rows;
      })
      .catch(e => {
        const e2 = cacheListAdmin.get(kunci);
        if (e2 && e2.janji === janji)
          cacheListAdmin.set(kunci, { rows: e2.rows, waktu: e2.waktu, janji: null });
        throw e;
      });
    cacheListAdmin.set(kunci,
      { rows: kini ? kini.rows : null, waktu: kini ? kini.waktu : 0, janji: janji });
    return janji;
  };
  if (entri && entri.rows) {
    state.cache[collection] = entri.rows;
    if (Date.now() - entri.waktu >= CACHE_LIST_TTL_MS && !entri.janji)
      ambil().catch(() => {});
    return Promise.resolve(entri.rows);
  }
  /* Belum ada cache: bila muatan gabungan sedang berjalan (atau menu
     ini termasuk yang diisinya), tunggu itu dulu — satu panggilan
     untuk semua menu lebih cepat daripada list sendiri-sendiri yang
     berebut backend Apps Script yang sama. */
  const ikutGabungan = !segar && !cari && !bulan && state.token && !adminDataTidakAda &&
    ((COLLECTION_TAHUN.includes(collection) && String(tahun || "") === String(state.tahunTerpilih)) ||
     (collection === "surat_keluar" && !tahun) ||
     ["pengumuman", "penerima", "pengaturan"].includes(collection));
  if (ikutGabungan) {
    return muatAdminSekaligus(state.tahunTerpilih).then(() => {
      const sesudah = cacheListAdmin.get(kunci);
      return sesudah && sesudah.rows ? sesudah.rows : ambil();
    }).catch(() => ambil());
  }
  return ambil();
}
/* Prefetch sesudah dashboard tampil: satu panggilan gabungan segera
   (bukan antrean senggang 8 list), agar menu pertama yang diklik
   hampir selalu sudah terisi cache. Berhenti bermakna bila logout
   (cache dikosongkan logout); kegagalan diabaikan. */
function prefetchAdminDiLatar() {
  if (state.prefetchAdminJalan || !state.token) return;
  state.prefetchAdminJalan = true;
  const selesai = () => { state.prefetchAdminJalan = false; };
  if (adminDataTidakAda) { prefetchListLama(); selesai(); return; }
  muatAdminSekaligus(state.tahunTerpilih)
    .catch(() => { if (adminDataTidakAda) prefetchListLama(); })
    .then(selesai, selesai);
}
function prefetchListLama() {
  const tahun = state.tahunTerpilih;
  const antrean = [["surat_masuk", tahun], ["surat_keluar", ""], ["distribusi", tahun],
    ["surat_distribusi", tahun], ["arsip_sk", tahun], ["pengumuman", ""],
    ["penerima", ""], ["pengaturan", ""]];
  let i = 0;
  const pekerja = () => {
    if (!state.token || i >= antrean.length) return Promise.resolve();
    const [col, th] = antrean[i++];
    return fetchList(col, "", "", th, 5000).catch(() => {}).then(pekerja);
  };
  pekerja(); pekerja(); pekerja();
}
function tahunBaris(r, col) {
  const df = DATE_FIELD[col];
  return String((df && r[df]) || r.tanggalSurat || r.tanggal || "").slice(0, 4);
}
/* Pemilih tahun arsip dashboard: mengubahnya menyinkronkan tahun global
   (landing ikut tahun itu) tanpa memuat ulang landing dari dashboard. */
function kontrolTahunArsipHtml(id, denganSemua) {
  return '<label>Tahun<select id="' + id + '" aria-label="Pilih tahun arsip">' +
    opsiTahunHtml(state.tahunTerpilih, !!denganSemua) + "</select></label>";
}
function terapkanTahunDariDashboard(th) {
  th = tahunDariNilai(th);
  if (!th) return;
  state.tahunTerpilih = th;
  state.halaman = { riwayat: 1, distribusi: 1, sk: 1 };
  isiPemilihTahun();
  sinkronBulanLanding();
  if (state.publik) isiDropdownSk(state.publik.arsipSk || []);
}
function options(list, selected, placeholder) {
  return (placeholder ? '<option value="">' + esc(placeholder) + "</option>" : "") +
    list.map(v => '<option value="' + esc(v) + '"' + (v === selected ? " selected" : "") + ">" + esc(v) + "</option>").join("");
}
function unitOptions(selected) {
  const grp = (label, list) => '<optgroup label="' + label + '">' + list.map(v => '<option value="' + esc(v) + '"' + (v === selected ? " selected" : "") + ">" + esc(v) + "</option>").join("") + "</optgroup>";
  return grp("Fakultas", FAKULTAS) + grp("Unit / Lembaga", UNIT);
}
function readOnlyNotice(col) {
  return canEdit(col) ? "" : '<div class="notice warn">Peran Anda (' + esc(state.namaRole || ROLES[state.role] || "") + ") hanya dapat melihat bagian ini.</div>";
}
/* Pesan teknis mentah (ReferenceError, "x is not defined", dsb.)
   tidak ditampilkan ke pengguna; pesan server yang bermakna tetap
   diteruskan apa adanya. */
function pesanErrorRamah(e) {
  const pesan = String((e && e.message) || e || "");
  if (!pesan || /is not defined|is not a function|Cannot read|Cannot set|undefined|null|\[object|SyntaxError|TypeError|ReferenceError/i.test(pesan))
    return "Data belum dapat dimuat. Silakan tekan Coba lagi; bila tetap gagal, muat ulang halaman.";
  return pesan;
}
async function renderDashView(view) {
  state.dashView = view; renderDashNav();
  const main = $("#dashMain");
  main.innerHTML = '<section class="card"><p class="muted">Memuat…</p></section>';
  try {
    if (view === "ringkasan") await viewRingkasan(main);
    else if (view === "masuk") await viewSurat(main, "surat_masuk");
    else if (view === "keluar") await viewSurat(main, "surat_keluar");
    else if (view === "distribusi") await viewDistribusi(main);
    else if (view === "arsip-distribusi") await viewArsipDistribusi(main);
    else if (view === "sk") await viewSk(main);
    else if (view === "rekap-tahunan") await viewRekapTahunan(main);
    else if (view === "agenda-kendaraan") await viewAgendaKendaraan(main);
    else if (view === "pengumuman") await viewPengumuman(main);
    else if (view === "penerima") await viewPenerima(main);
    else if (view === "foto-hero") await viewFotoHero(main);
    else if (view === "pengaturan") await viewPengaturan(main);
  } catch (e) {
    main.innerHTML = '<section class="card"><h2 class="section-title">Gagal memuat</h2><p>' + esc(pesanErrorRamah(e)) + '</p><button class="btn btn-outline" id="dashRetry">Coba lagi</button></section>';
    $("#dashRetry").addEventListener("click", () => renderDashView(view));
    if (/token|sesi|login|unauthor/i.test(e.message)) { logout(false); toast("Sesi berakhir, silakan login kembali.", true); }
  }
}
/* Serap data publik ke state tahun/ringkasan (tanpa merender landing). */
function serapPublikUntukDashboard(data, bulan) {
  if (!data) return;
  serapDataTahun(data);
  serapRingkasanBackend(data.ringkasanBulan);
  (data.arsipSk || []).forEach(r => catatTahunTersedia(String(r.tanggalSk || "").slice(0, 4)));
  catatRingkasan(bulan, (data.suratMasuk || []).length, (data.suratKeluar || []).length, (data.distribusi || []).length);
}
function renderRingkasan(main, tahun, data, memperbarui) {
  const rk = hitungRekapTahun(tahun);
  main.innerHTML =
    '<section class="card"><div class="section-head"><h2 class="section-title">Ringkasan — ' + tahun +
    ' <span class="badge beige">' + esc(statusTahun(tahun)) + "</span></h2>" +
    '<div class="controls"><label>Tahun arsip<select data-tahun-select aria-label="Pilih tahun arsip"></select></label></div></div>' +
    '<p class="muted">Masuk sebagai <strong>' + esc(state.namaRole || ROLES[state.role] || "") + "</strong>" + (DEMO ? " (Mode Demo)" : "") +
    ". Statistik di bawah adalah tahun terpilih; ganti tahun untuk membuka arsip tahun sebelumnya." +
    (memperbarui ? ' <span class="muted small">Memperbarui data di latar…</span>' : "") + "</p>" +
    '<div class="stats rekap-stats">' +
    [["Surat Masuk", rk.total.masuk], ["Surat Keluar", rk.total.keluar], ["Distribusi", rk.total.distribusi], ["Arsip SK", rk.total.sk]]
      .map(k => '<div class="stat"><b>' + angkaAtauStrip(k[1]) + "</b><span>" + k[0] + " " + tahun + "</span></div>").join("") +
    "</div>" +
    '<div class="form-actions">' +
    '<button class="btn btn-green" data-go="masuk">Input Surat Masuk</button>' +
    '<button class="btn btn-green" data-go="keluar">Input Surat Keluar</button>' +
    '<button class="btn btn-green" data-go="distribusi">Buat Distribusi</button>' +
    '<button class="btn btn-outline" data-go="rekap-tahunan">Rekap Tahunan ' + tahun + "</button>" +
    '<button class="btn btn-outline" data-go="sk">Upload SK</button></div></section>' +
    '<section class="card"><div class="section-head"><h2 class="section-title">Informasi Terbaru</h2><div class="controls"><button class="btn btn-green btn-sm" data-go="pengumuman">Tambah / Edit / Hapus Informasi</button></div></div><p class="muted small">Informasi terbaru dan berkas unduhannya dapat ditambah, diedit, dan dihapus oleh semua admin.</p><div class="stack">' +
    (data && pengumumanTampil(data.pengumuman).length
      ? pengumumanTampil(data.pengumuman).map(p => kartuInfoHtml(p)).join("")
      : '<p class="muted">' + (data ? "Belum ada pengumuman." : "Memuat pengumuman di latar…") + "</p>") + "</div></section>";
  isiPemilihTahun();
  $$("[data-go]", main).forEach(b => b.addEventListener("click", () => renderDashView(b.dataset.go)));
}
/* Ringkasan tampil seketika: render dari data landing/cache terakhir
   (atau kerangka berstatistik strip bila belum ada), lalu data segar
   dimuat di latar dan layar diperbarui tanpa dikosongkan. Inilah yang
   menghilangkan layar "Memuat…" belasan detik setelah login. */
async function viewRingkasan(main) {
  const tahun = state.tahunTerpilih;
  const bulan = bulanBawaanTahun(tahun);
  const seq = ++state.ringkasanSeq;
  const dataAwal = state.publik || bacaCachePublik(tahun, bulan, bulan);
  if (dataAwal) { state.publik = state.publik || dataAwal; serapPublikUntukDashboard(dataAwal, bulan); }
  renderRingkasan(main, tahun, dataAwal, !DEMO);
  if (DEMO) {
    const data = await api("publicData", { tahun: tahun, bulan: bulan, bulanDistribusi: bulan });
    if (seq !== state.ringkasanSeq || state.dashView !== "ringkasan") return;
    state.publik = data; serapPublikUntukDashboard(data, bulan);
    renderRingkasan(main, tahun, data, false);
    return;
  }
  try {
    const data = await mintaPublikSegar(tahun, bulan);
    if (seq !== state.ringkasanSeq || state.dashView !== "ringkasan" || tahun !== state.tahunTerpilih) return;
    state.publik = data; serapPublikUntukDashboard(data, bulan);
    simpanCachePublik(tahun, bulan, bulan, data);
    renderRingkasan(main, tahun, data, !state.ringkasanCakupanTahun[String(tahun)]);
    if (!state.ringkasanCakupanTahun[String(tahun)]) {
      await lengkapiRingkasanBulan();
      if (seq === state.ringkasanSeq && state.dashView === "ringkasan" && tahun === state.tahunTerpilih)
        renderRingkasan(main, tahun, state.publik, false);
    }
  } catch (e) {
    if (seq === state.ringkasanSeq && state.dashView === "ringkasan") {
      renderRingkasan(main, tahun, dataAwal, false);
      toast("Gagal memperbarui data, menampilkan data terakhir.", true);
    }
  }
}
/* Rekap Tahunan admin: sama seperti landing, untuk tahun terpilih,
   dengan cetak laporan dan unduh CSV. Tampil seketika dari data
   yang sudah ada, disegarkan di latar seperti Ringkasan. */
function renderRekapDashboard(main, tahun) {
  main.innerHTML =
    '<section class="card"><div class="section-head"><h2 class="section-title">Rekap Tahunan — ' + tahun +
    ' <span class="badge beige">' + esc(statusTahun(tahun)) + "</span></h2>" +
    '<div class="controls"><label>Tahun rekap<select data-tahun-select aria-label="Pilih tahun rekap"></select></label>' +
    '<button class="btn btn-outline btn-sm" type="button" id="dashCetakRekap">Cetak Rekap</button>' +
    '<button class="btn btn-primary btn-sm" type="button" id="dashUnduhRekap">Unduh CSV</button></div></div>' +
    '<p class="muted small">Ringkasan arsip satu tahun penuh beserta rincian 12 bulannya. Arsip tahun sebelumnya tetap dapat dibuka, dicetak, dan diunduh; data tidak dihapus atau dipindah.</p>' +
    '<div id="dashRekapIsi">' + htmlRekapTahun(tahun, true) + "</div></section>";
  isiPemilihTahun();
  pasangTombolRekap(main);
  $("#dashCetakRekap").addEventListener("click", () => cetakRekapTahun(state.tahunTerpilih));
  $("#dashUnduhRekap").addEventListener("click", () => unduhRekapCsv(state.tahunTerpilih));
}
async function viewRekapTahunan(main) {
  const tahun = state.tahunTerpilih;
  const bulan = bulanBawaanTahun(tahun);
  const seq = ++state.ringkasanSeq;
  const dataAwal = state.publik || bacaCachePublik(tahun, bulan, bulan);
  if (dataAwal) { state.publik = state.publik || dataAwal; serapPublikUntukDashboard(dataAwal, bulan); }
  renderRekapDashboard(main, tahun);
  try {
    const data = DEMO
      ? await api("publicData", { tahun: tahun, bulan: bulan, bulanDistribusi: bulan })
      : await mintaPublikSegar(tahun, bulan);
    if (seq !== state.ringkasanSeq || state.dashView !== "rekap-tahunan" || tahun !== state.tahunTerpilih) return;
    if (!state.publik || !Array.isArray(state.publik.arsipSk) || !DEMO) state.publik = data;
    serapPublikUntukDashboard(data, bulan);
    if (!DEMO) simpanCachePublik(tahun, bulan, bulan, data);
    renderRekapDashboard(main, tahun);
    if (!state.ringkasanCakupanTahun[String(tahun)]) {
      await lengkapiRingkasanBulan();
      if (seq === state.ringkasanSeq && state.dashView === "rekap-tahunan" && tahun === state.tahunTerpilih)
        renderRekapDashboard(main, tahun);
    }
  } catch (e) {
    if (seq === state.ringkasanSeq && state.dashView === "rekap-tahunan")
      toast("Gagal memperbarui rekap, menampilkan data terakhir.", true);
  }
}
/* Cetak: bukti tanda terima & laporan */
function buktiHtml(jenis, r, labelRangkap, kelas) {
  const masuk = jenis === "surat_masuk";
  const baris = masuk
    ? [["Nomor Surat", r.nomorSurat], ["Tanggal Surat", tglIndo(r.tanggalSurat)], ["Tanggal Terima", tglIndo(r.tanggalTerima)], ["Pengirim", r.pengirim], ["Perihal", r.perihal], ["Ditujukan", r.ditujukan], ["Sifat", r.sifat], ["Status", r.status]]
    : [["Nomor Surat", r.nomorSurat], ["Tanggal Surat", tglIndo(r.tanggalSurat)], ["Tanggal Kirim", tglIndo(r.tanggalKirim)], ["Tujuan", r.tujuan], ["Perihal", r.perihal], ["Sifat", r.sifat], ["Status", r.status]];
  return '<div class="bukti' + (kelas ? " " + kelas : "") + '">' +
    '<div class="bukti-kop"><img src="' + LOGO + '" alt="Logo UIN Ar-Raniry"><div>' +
    "<h2>" + esc(NAMA_INSTANSI.toUpperCase()) + "</h2><p>Manajemen Tata Persuratan — Bagian Tata Usaha</p>" +
    '<p class="small">' + esc(labelRangkap) + "</p></div></div>" +
    "<h3>BUKTI TANDA TERIMA " + (masuk ? "SURAT MASUK" : "SURAT KELUAR") + "</h3>" +
    "<table>" + baris.map(b => "<tr><th>" + esc(b[0]) + "</th><td>: " + esc(b[1] || "-") + "</td></tr>").join("") + "</table>" +
    '<div class="ttd"><div><p>Banda Aceh, ' + tglIndo(hariIni()) + "</p><p>" + (masuk ? "Pengirim" : "Penerima") + '</p><div class="space"></div><p>( .................................... )</p></div>' +
    '<div><p>&nbsp;</p><p>Petugas Tata Persuratan</p><div class="space"></div><p>( .................................... )</p></div></div></div>';
}
function printHtml(html, kelas) {
  const area = $("#printArea");
  area.className = kelas || "";
  area.innerHTML = html;
  setTimeout(() => window.print(), 60);
}
/* Bukti terima A5 dobel: dua rangkap A5 melintang (210 x 148 mm)
   ditumpuk dalam satu lembar A4 tegak, tinggal dipotong di tengah.
   Rangkap 1 untuk pengirim/penerima, rangkap 2 untuk admin/arsip. */
function buktiA5DobelHtml(jenis, record) {
  return '<div class="bukti-a5-dobel">' +
    buktiHtml(jenis, record, "Rangkap 1 — untuk pengirim/penerima", "bukti-a5") +
    '<div class="cut-line cut-line-a5"><span>✂ garis potong</span></div>' +
    buktiHtml(jenis, record, "Rangkap 2 — untuk admin / arsip", "bukti-a5") +
    "</div>";
}
function showBukti(jenis, record) {
  const a5 = buktiA5DobelHtml(jenis, record);
  const a4 = buktiHtml(jenis, record, "Rangkap 1 — untuk pengirim/penerima") +
    '<div class="cut-line"><span>✂ garis potong</span></div>' +
    buktiHtml(jenis, record, "Rangkap 2 — untuk admin / arsip");
  openModal("Bukti Tanda Terima",
    '<p class="muted small">Surat tersimpan. Cetak bukti tanda terima dobel ukuran A5 ' +
    "(2 rangkap A5 melintang dalam 1 lembar A4 tegak, potong di garis tengah), " +
    "atau tutup bila tidak perlu mencetak.</p>" + a5,
    '<button type="button" class="btn btn-primary" id="btnCetakBuktiA5">Cetak Bukti Terima A5 Dobel</button>' +
    '<button type="button" class="btn btn-outline" id="btnCetakBuktiA4">Cetak A4 (2 rangkap)</button>' +
    '<button type="button" class="btn btn-outline" data-close-modal>Tidak mencetak</button>', true);
  $("#btnCetakBuktiA5").addEventListener("click", () => printHtml(a5, "cetak-a5-dobel"));
  $("#btnCetakBuktiA4").addEventListener("click", () => printHtml(a4));
}
function printLaporan(judul, headers, rows) {
  printHtml('<div class="bukti-kop"><img src="' + LOGO + '" alt=""><div><h2>' + esc(NAMA_INSTANSI.toUpperCase()) + "</h2><p>Manajemen Tata Persuratan</p></div></div>" +
    "<h3>" + esc(judul) + '</h3><p class="small">Dicetak ' + waktuIndo(new Date().toISOString()) + '</p>' +
    '<table class="laporan"><thead><tr>' + headers.map(h => "<th>" + esc(h) + "</th>").join("") + "</tr></thead><tbody>" +
    rows.map(r => "<tr>" + r.map(c => "<td>" + esc(c == null ? "-" : c) + "</td>").join("") + "</tr>").join("") +
    "</tbody></table>");
}

/* Cetak arsip distribusi: per surat (lengkap semua penerima) dan
   per bulan (semua surat yang didistribusikan bulan itu, berkelompok).
   Hanya dipakai di dashboard admin; foto/lampiran privat tidak tampil
   di landing page publik. */
function kunciGrupDistribusi(r) {
  if (r.suratDistribusiId) return "id:" + r.suratDistribusiId;
  return "nomor:" + String(r.nomorSurat || "").trim().toLowerCase() + "|" +
    String(r.judulSurat || r.perihal || "").trim().toLowerCase();
}
function kelompokkanDistribusi(rows, masters) {
  const masterById = {}, masterByNomor = {};
  (masters || []).forEach(m => {
    if (m.id) masterById[m.id] = m;
    const n = String(m.nomorSurat || "").trim().toLowerCase();
    if (n && !masterByNomor[n]) masterByNomor[n] = m;
  });
  const grup = new Map();
  (rows || []).forEach(r => {
    const kunci = kunciGrupDistribusi(r);
    if (!grup.has(kunci)) {
      const master = masterById[r.suratDistribusiId] ||
        masterByNomor[String(r.nomorSurat || "").trim().toLowerCase()] || {};
      grup.set(kunci, {
        kunci: kunci,
        nomorSurat: master.nomorSurat || r.nomorSurat || "-",
        perihal: master.perihal || r.judulSurat || "-",
        tanggalSurat: master.tanggalSurat || "",
        petugasPengirim: master.petugasPengirim || r.petugasPengirim || "-",
        catatan: master.catatan || "",
        fotoUrl: master.fotoUrl || r.lampiranUrl || "",
        penerima: []
      });
    }
    const g = grup.get(kunci);
    if (!g.fotoUrl && r.lampiranUrl) g.fotoUrl = r.lampiranUrl;
    g.penerima.push(r);
  });
  const hasil = Array.from(grup.values());
  hasil.forEach(g => g.penerima.sort((a, b) =>
    String(a.tanggal || "").localeCompare(String(b.tanggal || "")) ||
    String(a.namaPenerima || "").localeCompare(String(b.namaPenerima || ""))));
  hasil.sort((a, b) => {
    const ta = (a.penerima[0] || {}).tanggal || a.tanggalSurat || "";
    const tb = (b.penerima[0] || {}).tanggal || b.tanggalSurat || "";
    return String(tb).localeCompare(String(ta));
  });
  return hasil;
}
function urlFotoCetak(url) {
  const u = String(url || "").trim();
  if (!u) return "";
  const drive = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?[^#]*id=)([\w-]+)/);
  if (drive) return "https://drive.google.com/thumbnail?id=" + drive[1] + "&sz=w1000";
  if (/\.(png|jpe?g|webp|gif)(\?|#|$)/i.test(u)) return u;
  return "";
}
function kopCetakHtml(judul, subjudul) {
  return '<div class="cetak-arsip"><div class="bukti-kop"><img src="' + LOGO + '" alt="Logo UIN Ar-Raniry"><div>' +
    "<h2>" + esc(NAMA_INSTANSI.toUpperCase()) + "</h2>" +
    "<p>Sub Bagian Umum dan Rumah Tangga — Manajemen Tata Persuratan</p></div></div>" +
    "<h3>" + esc(judul) + "</h3>" +
    (subjudul ? '<p class="cetak-sub">' + esc(subjudul) + "</p>" : "") +
    '<p class="small">Dicetak ' + waktuIndo(new Date().toISOString()) + "</p>";
}
function tabelPenerimaHtml(penerima) {
  return '<table class="laporan penerima"><thead><tr><th>No</th><th>Nama Penerima</th><th>Jabatan</th>' +
    "<th>Instansi / Fakultas / Unit Kerja</th><th>Tanggal Distribusi</th><th>Status</th><th>Petugas Pengirim</th><th>Tanda Tangan Penerima</th></tr></thead><tbody>" +
    penerima.map((r, i) => {
      const ttd = urlFotoCetak(r.tandaTanganUrl);
      return "<tr><td>" + (i + 1) + "</td><td>" + esc(r.namaPenerima || "-") + "</td><td>" +
        esc(r.jabatan || "-") + "</td><td>" + esc(r.instansiPenerima || "-") + "</td><td>" +
        esc(tglIndo(r.tanggal)) + "</td><td>" + esc(r.status || "-") + "</td><td>" +
        esc(r.petugasPengirim || "-") + '</td><td class="sel-ttd-cetak">' +
        (ttd ? '<img class="ttd-cetak" src="' + esc(ttd) + '" alt="Tanda tangan ' +
          esc(r.namaPenerima || "penerima") + '" onerror="this.replaceWith(document.createTextNode(\'-\'))">'
          : "-") + "</td></tr>";
    }).join("") +
    "</tbody></table>";
}
function grupDistribusiHtml(g, nomorUrut, denganFoto) {
  const foto = denganFoto ? urlFotoCetak(g.fotoUrl) : "";
  return '<section class="grup-distribusi">' +
    "<h4>" + (nomorUrut ? nomorUrut + ". " : "") + esc(g.perihal) + "</h4>" +
    '<table class="detail-surat"><tbody>' +
    "<tr><th>Nomor Surat</th><td>: " + esc(g.nomorSurat) + "</td></tr>" +
    (g.tanggalSurat ? "<tr><th>Tanggal Surat</th><td>: " + esc(tglIndo(g.tanggalSurat)) + "</td></tr>" : "") +
    "<tr><th>Petugas Pengirim</th><td>: " + esc(g.petugasPengirim || "-") + "</td></tr>" +
    "<tr><th>Jumlah Penerima</th><td>: " + g.penerima.length.toLocaleString("id-ID") + " penerima</td></tr>" +
    (g.catatan ? "<tr><th>Catatan</th><td>: " + esc(g.catatan) + "</td></tr>" : "") +
    (!foto && g.fotoUrl ? '<tr><th>Foto / Lampiran</th><td>: <span class="tautan-cetak">' + esc(g.fotoUrl) + "</span></td></tr>" : "") +
    "</tbody></table>" +
    (foto ? '<figure class="foto-surat-cetak"><img src="' + esc(foto) + '" alt="Foto surat" onerror="this.parentNode.remove()">' +
      "<figcaption>Foto surat yang didistribusikan</figcaption></figure>" : "") +
    tabelPenerimaHtml(g.penerima) + "</section>";
}
function ttdCetakHtml(petugas) {
  return '<div class="ttd"><div><p>&nbsp;</p><p>Mengetahui,</p><div class="space"></div><p>( .................................... )</p></div>' +
    "<div><p>Banda Aceh, " + tglIndo(hariIni()) + "</p><p>Petugas Pengirim</p><div class=\"space\"></div><p>( " +
    esc(petugas && petugas !== "-" ? petugas : "....................................") + " )</p></div></div></div>";
}
function pratinjauCetak(judulModal, html) {
  openModal(judulModal, html,
    '<button type="button" class="btn btn-primary" id="btnCetakArsipDistribusi">Cetak / Unduh PDF (A4)</button>' +
    '<button type="button" class="btn btn-outline" data-close-modal>Tutup</button>', true);
  $("#btnCetakArsipDistribusi").addEventListener("click", () => printHtml(html));
}
function cetakDistribusiPerSurat(g) {
  const html = kopCetakHtml("ARSIP DISTRIBUSI SURAT",
    "Satu surat beserta seluruh penerimanya") +
    grupDistribusiHtml(g, 0, true) + ttdCetakHtml(g.petugasPengirim);
  pratinjauCetak("Cetak Arsip Distribusi per Surat", html);
}
function cetakDistribusiPerBulan(ym, grup) {
  const totalPenerima = grup.reduce((n, g) => n + g.penerima.length, 0);
  const html = kopCetakHtml("ARSIP DISTRIBUSI SURAT — " + namaBulanYm(ym).toUpperCase(),
    "Semua surat yang didistribusikan pada " + namaBulanYm(ym) + ": " +
    grup.length.toLocaleString("id-ID") + " surat · " + totalPenerima.toLocaleString("id-ID") + " penerima") +
    (grup.length
      ? grup.map((g, i) => grupDistribusiHtml(g, i + 1, false)).join("")
      : '<p class="empty">Tidak ada distribusi pada bulan ini.</p>') +
    ttdCetakHtml("");
  pratinjauCetak("Cetak Arsip Distribusi " + namaBulanYm(ym), html);
}

/* Status distribusi per surat (masuk/keluar): cocokkan data distribusi
   lewat master surat_distribusi (suratKeluarId/suratMasukId) atau
   nomor surat + perihal yang sama. Nomor kosong/"-" tidak dipakai
   sebagai kunci agar surat berbeda tidak tertukar. */
const normKunciSurat = v => String(v || "").trim().toLowerCase().replace(/\s+/g, " ");
function masterDistribusiUntukSurat(r, masters) {
  const nomor = normKunciSurat(r.nomorSurat), perihal = normKunciSurat(r.perihal);
  return (masters || []).filter(m =>
    (r.id && (m.suratKeluarId === r.id || m.suratMasukId === r.id)) ||
    (nomor && nomor !== "-" && normKunciSurat(m.nomorSurat) === nomor &&
      (!perihal || !normKunciSurat(m.perihal) || normKunciSurat(m.perihal) === perihal)));
}
/* Indeks distribusi sekali bangun per render: tanpa ini tiap baris
   arsip (3.000+ surat) memindai seluruh distribusi (2.500+) dan
   master, sehingga menu Masuk/Keluar/Buat Distribusi membeku di HP. */
function buatIndeksDistribusi(rows, masters) {
  const perMaster = new Map(), perNomor = new Map(), masterPerKunci = new Map();
  const tambah = (map, kunci, v) => {
    if (!kunci) return;
    if (!map.has(kunci)) map.set(kunci, []);
    map.get(kunci).push(v);
  };
  (masters || []).forEach(m => {
    tambah(masterPerKunci, "id:" + (m.suratKeluarId || ""), m);
    tambah(masterPerKunci, "id:" + (m.suratMasukId || ""), m);
    const nomor = normKunciSurat(m.nomorSurat);
    if (nomor && nomor !== "-") tambah(masterPerKunci, "nomor:" + nomor, m);
  });
  (rows || []).forEach(d => {
    tambah(perMaster, d.suratDistribusiId, d);
    const nomor = normKunciSurat(d.nomorSurat);
    if (nomor && nomor !== "-") tambah(perNomor, nomor, d);
  });
  const masterUntuk = r => {
    const nomor = normKunciSurat(r.nomorSurat), perihal = normKunciSurat(r.perihal);
    const calon = [].concat(
      r.id ? (masterPerKunci.get("id:" + r.id) || []) : [],
      nomor && nomor !== "-" ? (masterPerKunci.get("nomor:" + nomor) || []) : []);
    return [...new Set(calon)].filter(m =>
      (r.id && (m.suratKeluarId === r.id || m.suratMasukId === r.id)) ||
      (nomor && nomor !== "-" && normKunciSurat(m.nomorSurat) === nomor &&
        (!perihal || !normKunciSurat(m.perihal) || normKunciSurat(m.perihal) === perihal)));
  };
  const untukSurat = r => {
    const nomor = normKunciSurat(r.nomorSurat), perihal = normKunciSurat(r.perihal);
    const hasil = new Set();
    masterUntuk(r).forEach(m => (perMaster.get(m.id) || []).forEach(d => hasil.add(d)));
    if (nomor && nomor !== "-")
      (perNomor.get(nomor) || []).forEach(d => {
        if (!perihal || !normKunciSurat(d.judulSurat) ||
            normKunciSurat(d.judulSurat) === perihal) hasil.add(d);
      });
    return [...hasil].sort((a, b) =>
      String(b.tanggal || "").localeCompare(String(a.tanggal || "")));
  };
  const untukMaster = m => {
    const nomor = normKunciSurat(m.nomorSurat), perihal = normKunciSurat(m.perihal);
    const hasil = new Set(perMaster.get(m.id) || []);
    if (nomor && nomor !== "-")
      (perNomor.get(nomor) || []).forEach(d => {
        if (!perihal || !normKunciSurat(d.judulSurat) ||
            normKunciSurat(d.judulSurat) === perihal) hasil.add(d);
      });
    return [...hasil];
  };
  return { masterUntuk: masterUntuk, untukSurat: untukSurat, untukMaster: untukMaster };
}
function distribusiUntukSurat(r, rows, masters) {
  const masterIds = new Set(masterDistribusiUntukSurat(r, masters).map(m => m.id));
  const nomor = normKunciSurat(r.nomorSurat), perihal = normKunciSurat(r.perihal);
  return (rows || []).filter(d =>
    (d.suratDistribusiId && masterIds.has(d.suratDistribusiId)) ||
    (nomor && nomor !== "-" && normKunciSurat(d.nomorSurat) === nomor &&
      (!perihal || !normKunciSurat(d.judulSurat) || normKunciSurat(d.judulSurat) === perihal)))
    .slice().sort((a, b) => String(b.tanggal || "").localeCompare(String(a.tanggal || "")));
}
/* Penerima dihitung "diterima" bila statusnya Diterima atau Selesai
   (semantik STATUS_DISTRIBUSI; Menunggu/Terkirim belum diterima). */
function distribusiDiterima(d) {
  const st = String((d && d.status) || "").trim().toLowerCase();
  return st === "diterima" || st === "selesai";
}
function badgeDistribusiSurat(list) {
  if (!list.length) return '<span class="badge grey">Belum terdistribusi</span>';
  const unit = [...new Set(list.map(d => d.instansiPenerima || d.namaPenerima).filter(Boolean))];
  const diterima = list.filter(d => distribusiDiterima(d)).length;
  return '<span class="badge">Sudah terdistribusi</span><br><span class="muted small">' +
    esc(unit.slice(0, 2).join(", ") + (unit.length > 2 ? " +" + (unit.length - 2) + " unit lain" : "")) +
    " · " + diterima + "/" + list.length + " diterima</span>";
}
function tandaTanganSelHtml(r) {
  if (!r || !r.tandaTanganUrl) return "-";
  const src = urlFotoCetak(r.tandaTanganUrl);
  return (src ? '<img class="ttd-mini" src="' + esc(src) + '" alt="Tanda tangan ' +
      esc(r.namaPenerima || "penerima") + '" loading="lazy" onerror="this.remove()">' : "") +
    '<a href="' + esc(r.tandaTanganUrl) + '" target="_blank" rel="noopener">Tanda tangan</a>';
}
function daftarDistribusiHtml(list) {
  if (!list.length) return '<p class="muted small">Belum ada catatan distribusi untuk surat ini.</p>';
  return '<div class="table-wrap"><table><thead><tr><th>Tanggal</th><th>Penerima</th><th>Unit / Instansi</th><th>Petugas</th><th>Status</th><th>Tanda Tangan</th></tr></thead><tbody>' +
    list.map(d => "<tr><td>" + tglSingkat(d.tanggal) + "</td><td>" + esc(d.namaPenerima || "-") +
      (d.jabatan ? "<br><span class='muted small'>" + esc(d.jabatan) + "</span>" : "") + "</td><td>" +
      esc(d.instansiPenerima || "-") + "</td><td>" + esc(d.petugasPengirim || "-") + "</td><td>" +
      badgeStatus(d.status) + "</td><td>" + tandaTanganSelHtml(d) + "</td></tr>").join("") + "</tbody></table></div>";
}

function confirmDelete(label, onYes) {
  openModal("Hapus data?", "<p>Yakin menghapus <strong>" + esc(label) + "</strong>? Tindakan ini tidak dapat dibatalkan.</p>",
    '<button type="button" class="btn btn-danger" id="btnYesDelete">Ya, hapus</button><button type="button" class="btn btn-outline" data-close-modal>Batal</button>');
  $("#btnYesDelete").addEventListener("click", async () => { closeModal(); await onYes(); });
}


function lihatSurat(col, r) {
  if (!r) return;
  const masuk = col === "surat_masuk";
  const list = distribusiUntukSurat(r, state.cache.distribusi || [], state.cache.surat_distribusi || []);
  const baris = (k, v) => "<tr><th>" + esc(k) + "</th><td>: " + esc(v || "-") + "</td></tr>";
  openModal("Rincian " + (masuk ? "Surat Masuk" : "Surat Keluar"),
    '<table class="detail-surat"><tbody>' +
    baris("Nomor Surat", r.nomorSurat) + baris("Tanggal Surat", tglIndo(r.tanggalSurat)) +
    (masuk ? baris("Tanggal Terima", tglIndo(r.tanggalTerima)) + baris("Pengirim", r.pengirim) + baris("Ditujukan", r.ditujukan)
           : baris("Tanggal Kirim", tglIndo(r.tanggalKirim)) + baris("Tujuan", r.tujuan)) +
    baris("Perihal", r.perihal) + baris("Sifat", r.sifat || "Biasa") + baris("Status", r.status) +
    "</tbody></table>" +
    (r.lampiranUrl ? '<p><a href="' + esc(r.lampiranUrl) + '" target="_blank" rel="noopener">Buka lampiran surat</a></p>' : "") +
    "<h3>Status Distribusi</h3>" + badgeDistribusiSurat(list) + daftarDistribusiHtml(list),
    '<button type="button" class="btn btn-primary" id="btnLihatBukti">Cetak Tanda Terima</button>' +
    '<button type="button" class="btn btn-outline" data-close-modal>Tutup</button>', true);
  $("#btnLihatBukti").addEventListener("click", () => showBukti(col, r));
}
/* Tandai/perbarui distribusi langsung dari arsip surat masuk/keluar:
   tercatat sebagai surat_distribusi + distribusi (sama seperti menu
   Buat Distribusi), tanpa dobel untuk unit+penerima+tanggal yang sama.
   Hak: Super Admin, Admin Distribusi, dan admin surat terkait. */
function updateDistribusiSurat(col, r) {
  if (!r) return;
  const masuk = col === "surat_masuk";
  const list = distribusiUntukSurat(r, state.cache.distribusi || [], state.cache.surat_distribusi || []);
  const penerima = state.cache.penerima || [];
  openModal("Update Distribusi Surat",
    '<p class="muted small"><strong>' + esc(r.nomorSurat || "-") + "</strong> — " + esc(r.perihal || "") + "</p>" +
    "<h3>Sudah terdistribusi ke</h3>" + daftarDistribusiHtml(list) +
    '<form id="updDistForm" class="stack"><h3>Tandai terdistribusi ke unit lain</h3><div class="form-grid">' +
    '<label>Penerima Tersimpan<select name="penerimaPilihan"><option value="">— Ketik manual —</option>' +
    penerima.map(p => '<option value="' + esc(p.id) + '">' + esc(p.nama + (p.instansi ? " · " + p.instansi : "")) + "</option>").join("") + "</select></label>" +
    '<label>Unit / Instansi Penerima<select name="unitPilihan" required><option value="">— Pilih unit —</option>' + unitOptions("") +
    '<option value="__manual">Lainnya (ketik manual)…</option></select></label>' +
    '<label id="unitManualWrap" hidden>Unit (manual)<input name="unitManual" placeholder="Nama unit/instansi"></label>' +
    '<label>Nama Penerima<input name="namaPenerima" required placeholder="Nama pejabat/petugas penerima"></label>' +
    '<label>Jabatan<input name="jabatan"></label>' +
    '<label>Tanggal Distribusi<input name="tanggal" type="date" required value="' + hariIni() + '"></label>' +
    '<label>Status<select name="status">' + options(STATUS_DISTRIBUSI, "Diterima") + "</select></label>" +
    '<label>Petugas Pengirim<input name="petugasPengirim" value="Irfani"></label>' +
    "</div>" + tandaTanganHtml() + "</form>",
    '<button type="button" class="btn btn-primary" id="btnSimpanUpdDist">Simpan Update Distribusi</button>' +
    '<button type="button" class="btn btn-outline" data-close-modal>Batal</button>', true);
  const form = $("#updDistForm");
  const ttdUpd = pasangTandaTangan(form.querySelector(".ttd-digital"), "");
  form.penerimaPilihan.addEventListener("change", () => {
    const p = penerima.find(x => x.id === form.penerimaPilihan.value); if (!p) return;
    form.namaPenerima.value = p.nama || ""; form.jabatan.value = p.jabatan || "";
    if (FAKULTAS.concat(UNIT).includes(p.instansi)) { form.unitPilihan.value = p.instansi; $("#unitManualWrap").hidden = true; }
    else if (p.instansi) { form.unitPilihan.value = "__manual"; form.unitManual.value = p.instansi; $("#unitManualWrap").hidden = false; }
  });
  form.unitPilihan.addEventListener("change", () => { $("#unitManualWrap").hidden = form.unitPilihan.value !== "__manual"; });
  $("#btnSimpanUpdDist").addEventListener("click", async e => {
    const unit = form.unitPilihan.value === "__manual" ? form.unitManual.value.trim() : form.unitPilihan.value;
    const nama = form.namaPenerima.value.trim(), tanggal = form.tanggal.value || hariIni();
    if (!unit || !nama) { toast("Unit dan nama penerima wajib diisi.", true); return; }
    const dobel = list.some(d => normKunciSurat(d.instansiPenerima) === normKunciSurat(unit) &&
      normKunciSurat(d.namaPenerima) === normKunciSurat(nama) && String(d.tanggal || "").slice(0, 10) === tanggal);
    if (dobel) { toast("Distribusi ke penerima dan unit itu pada tanggal tersebut sudah tercatat.", true); return; }
    const btn = e.target; btn.disabled = true; btn.textContent = "Menyimpan…";
    try {
      let master = masterDistribusiUntukSurat(r, state.cache.surat_distribusi || [])[0];
      if (!master) {
        master = (await api("save", { collection: "surat_distribusi", record: {
          id: "", nomorSurat: r.nomorSurat || "", tanggalSurat: String(r.tanggalSurat || hariIni()).slice(0, 10),
          perihal: r.perihal || "", suratKeluarId: masuk ? "" : (r.id || ""), suratMasukId: masuk ? (r.id || "") : "",
          fotoUrl: r.lampiranUrl || "", petugasPengirim: form.petugasPengirim.value || "Irfani", catatan: ""
        }})).record;
      }
      let tandaTanganUrl = "";
      if (ttdUpd.adaBaru()) {
        btn.textContent = "Mengunggah tanda tangan…";
        tandaTanganUrl = await ttdUpd.unggah(nama);
        btn.textContent = "Menyimpan…";
      }
      const tersimpanUpd = (await api("save", { collection: "distribusi", record: {
        id: "", suratDistribusiId: master.id || "", nomorSurat: r.nomorSurat || "", judulSurat: r.perihal || "",
        tanggal: tanggal, namaPenerima: nama, jabatan: form.jabatan.value || "",
        instansiPenerima: unit, petugasPengirim: form.petugasPengirim.value || "Irfani",
        status: form.status.value, lampiranUrl: r.lampiranUrl || "",
        tandaTanganUrl: tandaTanganUrl
      }})).record;
      closeModal();
      toast(periksaTandaTanganTersimpan(tersimpanUpd, tandaTanganUrl)
        ? "Surat ditandai terdistribusi ke " + unit + "."
        : PESAN_TTD_BACKEND_LAMA, !periksaTandaTanganTersimpan(tersimpanUpd, tandaTanganUrl));
      await Promise.all([fetchList("distribusi", "", "", state.tahunTerpilih, 5000).catch(() => []),
        fetchList("surat_distribusi", "", "", state.tahunTerpilih, 5000).catch(() => [])]);
      renderDashView(masuk ? "masuk" : "keluar");
    } catch (err) {
      btn.disabled = false; btn.textContent = "Simpan Update Distribusi";
      toast(/izin|peran|akses|permission/i.test(err.message || "")
        ? "Backend live belum mengizinkan peran ini mencatat distribusi. Tempel Code.gs terbaru lalu deploy versi baru, atau minta Admin Distribusi/Super Admin mencatatnya."
        : err.message, true);
    }
  });
}

/* Surat masuk / keluar */
async function viewSurat(main, col) {
  const masuk = col === "surat_masuk";
  const judul = masuk ? "Surat Masuk" : "Surat Keluar";
  const [rows] = await Promise.all([
    fetchList(col, "", "", state.tahunTerpilih, 5000),
    fetchList("distribusi", "", "", state.tahunTerpilih, 5000).catch(() => []),
    fetchList("surat_distribusi", "", "", state.tahunTerpilih, 5000).catch(() => []),
    fetchList("penerima", "", "", "", 500).catch(() => [])
  ]);
  const edit = rows.find(r => r.id === state.editId[col]) || {};
  const bolehUpdateDistribusi = ["super_admin", "admin_distribusi", masuk ? "admin_masuk" : "admin_keluar"].includes(state.role);
  const editable = canEdit(col);
  const pengirimManual = edit.pengirim && !FAKULTAS.concat(UNIT).includes(edit.pengirim);
  const ditujukanDefault = "Rektor " + NAMA_INSTANSI;
  const ditujukanManual = edit.ditujukan && edit.ditujukan !== ditujukanDefault;
  const form = !editable ? "" :
    '<section class="card"><h2 class="section-title">' + (edit.id ? "Edit" : "Input") + " " + judul + '</h2>' +
    '<form id="suratForm"><div class="form-grid">' +
    '<label>Nomor Surat<input name="nomorSurat" required value="' + esc(edit.nomorSurat || "") + '" placeholder="B-.../Un.08/..."></label>' +
    '<label>Tanggal Surat<input name="tanggalSurat" type="date" required value="' + esc((edit.tanggalSurat || hariIni()).slice(0, 10)) + '"></label>' +
    (masuk
      ? '<label>Tanggal Terima<input name="tanggalTerima" type="date" required value="' + esc((edit.tanggalTerima || hariIni()).slice(0, 10)) + '"></label>' +
        '<label>Pengirim<select name="pengirimPilihan" required><option value="">— Pilih pengirim —</option>' + unitOptions(pengirimManual ? "__manual" : edit.pengirim) +
        '<option value="__manual"' + (pengirimManual ? " selected" : "") + ">Lainnya (ketik manual)…</option></select></label>" +
        '<label id="pengirimManualWrap" ' + (pengirimManual ? "" : "hidden") + '>Pengirim (manual)<input name="pengirimManual" value="' + esc(pengirimManual ? edit.pengirim : "") + '" placeholder="Nama instansi/pengirim"></label>' +
        '<label>Ditujukan<select name="ditujukanPilihan"><option value="' + esc(ditujukanDefault) + '"' + (!ditujukanManual ? " selected" : "") + ">" + esc(ditujukanDefault) + '</option><option value="__manual"' + (ditujukanManual ? " selected" : "") + ">Lainnya (ketik manual)…</option></select></label>" +
        '<label id="ditujukanManualWrap" ' + (ditujukanManual ? "" : "hidden") + '>Ditujukan (manual)<input name="ditujukanManual" value="' + esc(ditujukanManual ? edit.ditujukan : "") + '"></label>'
      : '<label>Tanggal Kirim<input name="tanggalKirim" type="date" value="' + esc((edit.tanggalKirim || "").slice(0, 10)) + '"></label>' +
        '<label>Tujuan<input name="tujuan" required value="' + esc(edit.tujuan || "") + '" list="unitList" placeholder="Fakultas/unit atau pihak luar"></label>') +
    '<label>Sifat<select name="sifat">' + options(SIFAT, edit.sifat || "Biasa") + "</select></label>" +
    '<label>Status<select name="status">' + options(masuk ? STATUS_SURAT : STATUS_KELUAR, edit.status || (masuk ? "Diterima" : "Terkirim")) + "</select></label>" +
    '<label class="grow">Perihal<input name="perihal" required value="' + esc(edit.perihal || "") + '"></label>' +
    '<label>Lampiran (tautan)<input name="lampiranUrl" type="url" value="' + esc(edit.lampiranUrl || "") + '" placeholder="https://…"></label>' +
    '<label>atau Unggah Lampiran<input name="lampiranFile" type="file" accept="application/pdf,.pdf,image/*"></label>' +
    "</div>" +
    '<datalist id="unitList">' + FAKULTAS.concat(UNIT).map(u => '<option value="' + esc(u) + '">').join("") + "</datalist>" +
    '<div class="form-actions"><button class="btn btn-primary" type="submit">' + (edit.id ? "Simpan Perubahan" : "Simpan " + judul) + "</button>" +
    (edit.id ? '<button class="btn btn-outline" type="button" id="batalEdit">Batal edit</button>' : "") + "</div></form></section>";
  main.innerHTML = readOnlyNotice(col) + form +
    '<section class="card"><div class="section-head"><h2 class="section-title">Arsip ' + judul +
    ' <span class="badge beige" id="arsipTahunBadge">' + state.tahunTerpilih + " · " + esc(statusTahun(state.tahunTerpilih)) + "</span></h2>" +
    '<div class="controls">' + kontrolTahunArsipHtml("arsipTahun") +
    '<label>Bulan<select id="arsipBulan" aria-label="Pilih bulan arsip"><option value="">Semua Bulan</option></select></label>' +
    '<label>Kategori<select id="arsipKategori" aria-label="Kategori topik surat">' + opsiKategoriHtml("") + '</select></label>' +
    '<label class="grow">Cari<input type="search" id="arsipCari" placeholder="Nomor, perihal, pengirim, ditujukan, tanggal…"></label>' +
    '<button class="btn btn-outline btn-sm" id="btnLaporan" type="button">Cetak Laporan</button></div></div>' +
    '<div class="arsip-bulan-chips" id="arsipBulanChips" role="group" aria-label="Arsip per bulan"></div>' +
    '<p class="muted small" id="arsipInfo"></p>' +
    '<div id="arsipList" class="table-wrap"></div></section>';

  /* Arsip per bulan admin: dataset lokal tahun terpilih (bukan
     state.cache yang bisa tertimpa prefetch/menu lain), chip 12 bulan
     + Semua Bulan dengan jumlah, klik bulan memuat bulan itu dari
     backend bila belum ada, pencarian dalam bulan / lintas bulan. */
  let semuaRows = rows.slice();
  const ymBaris = r => String((masuk ? r.tanggalTerima : r.tanggalSurat) || r.tanggalSurat || "").slice(0, 7);
  const renderChipBulan = () => {
    const tahun = $("#arsipTahun").value || String(state.tahunTerpilih);
    const terpilih = $("#arsipBulan").value;
    const perBulan = {};
    semuaRows.forEach(r => { if (tahunBaris(r, col) === tahun) { const ym = ymBaris(r); if (ym) perBulan[ym] = (perBulan[ym] || 0) + 1; } });
    const totalTahun = Object.values(perBulan).reduce((a, b) => a + b, 0);
    const sel = $("#arsipBulan");
    sel.innerHTML = '<option value="">Semua Bulan (' + totalTahun.toLocaleString("id-ID") + ')</option>' +
      NAMA_BULAN.map((nm, i) => { const ym = tahun + "-" + String(i + 1).padStart(2, "0");
        return '<option value="' + ym + '">' + nm + " " + tahun + " (" + (perBulan[ym] || 0).toLocaleString("id-ID") + ")</option>"; }).join("");
    sel.value = terpilih && terpilih.slice(0, 4) === tahun ? terpilih : "";
    $("#arsipBulanChips").innerHTML =
      '<button type="button" class="chip-bulan' + (!sel.value ? " aktif" : "") + '" data-bulan-chip="">Semua Bulan · ' + totalTahun.toLocaleString("id-ID") + "</button>" +
      NAMA_BULAN.map((nm, i) => { const ym = tahun + "-" + String(i + 1).padStart(2, "0");
        return '<button type="button" class="chip-bulan' + (sel.value === ym ? " aktif" : "") + '" data-bulan-chip="' + ym + '">' +
          nm.slice(0, 3) + " · " + (perBulan[ym] || 0).toLocaleString("id-ID") + "</button>"; }).join("");
    $$("#arsipBulanChips [data-bulan-chip]").forEach(b => b.addEventListener("click", () => pilihBulanArsip(b.dataset.bulanChip)));
  };
  const pilihBulanArsip = async ym => {
    $("#arsipBulan").value = ym;
    renderChipBulan(); renderList();
    if (!ym) return;
    const tahun = ym.slice(0, 4);
    const sudahAda = semuaRows.some(r => ymBaris(r) === ym);
    if (sudahAda) return;
    $("#arsipInfo").textContent = "Memuat arsip " + namaBulanYm(ym) + "…";
    try {
      const dataBulan = await fetchList(col, "", ym, tahun, 5000);
      const ids = new Set(semuaRows.map(r => r.id));
      dataBulan.forEach(r => { if (!ids.has(r.id)) semuaRows.push(r); });
    } catch (e) { toast(e.message, true); }
    renderChipBulan(); renderList();
  };
  let batasTampilArsip = 100;
  const renderList = () => {
    const tahun = $("#arsipTahun").value || String(state.tahunTerpilih);
    const bulan = $("#arsipBulan").value, cari = ($("#arsipCari").value || "").toLowerCase();
    const kategori = ($("#arsipKategori") || {}).value || "";
    let list = semuaRows.filter(r =>
      tahunBaris(r, col) === tahun &&
      (!kategori || kategoriSurat(r, false) === kategori) &&
      (!bulan || String((masuk ? r.tanggalTerima : r.tanggalSurat) || "").slice(0, 7) === bulan) &&
      (!cari || (Object.values(r).join(" ") + " " + tglIndo(r.tanggalSurat) + " " +
        tglIndo(r.tanggalTerima) + " " + tglIndo(r.tanggalKirim)).toLowerCase().includes(cari)))
      .slice().sort((a, b) => String((masuk ? b.tanggalTerima : b.tanggalSurat) || "")
        .localeCompare(String((masuk ? a.tanggalTerima : a.tanggalSurat) || "")));
    const info = $("#arsipInfo");
    const indeksDist = buatIndeksDistribusi(state.cache.distribusi || [], state.cache.surat_distribusi || []);
    const distPerSurat = new Map(list.map(r => [r.id, indeksDist.untukSurat(r)]));
    const sudahDist = list.filter(r => (distPerSurat.get(r.id) || []).length).length;
    if (info) info.textContent = "Menampilkan " + list.length.toLocaleString("id-ID") + " " + judul.toLowerCase() +
      (kategori ? " kategori " + LABEL_KATEGORI[kategori] : "") +
      (bulan ? " · " + namaBulanYm(bulan) : " tahun " + tahun + " (semua bulan)") +
      " · sudah terdistribusi " + sudahDist.toLocaleString("id-ID") +
      " · belum " + (list.length - sudahDist).toLocaleString("id-ID") + " · terbaru lebih dulu.";
    if (!list.length) { $("#arsipList").innerHTML = '<div class="empty">Tidak ada data tahun ' + esc(tahun) + '.</div>'; $("#btnLaporan").onclick = null; return; }
    /* Render bertahap 100 baris: ribuan baris tabel sekaligus membuat
       HP membeku; pencarian/filter/cetak tetap atas seluruh data. */
    const tampilList = list.slice(0, batasTampilArsip);
    $("#arsipList").innerHTML = "<table><thead><tr><th>Tanggal</th><th>Nomor</th><th>" + (masuk ? "Pengirim" : "Tujuan") + "</th><th>Perihal</th><th>Sifat</th><th>Status</th><th>Distribusi</th><th>Aksi</th></tr></thead><tbody>" +
      tampilList.map(r => "<tr><td>" + tglSingkat(masuk ? r.tanggalTerima : r.tanggalSurat) + "</td><td>" + esc(r.nomorSurat) + "</td><td>" + esc(masuk ? r.pengirim : r.tujuan) + "</td><td>" + esc(r.perihal) +
        (r.lampiranUrl ? ' <a href="' + esc(r.lampiranUrl) + '" target="_blank" rel="noopener">Lampiran</a>' : "") + "</td><td>" +
        (isRahasia(r) ? '<span class="badge red">Rahasia</span>' : esc(r.sifat || "Biasa")) + "</td><td>" + badgeStatus(r.status) + "</td><td>" +
        badgeDistribusiSurat(distPerSurat.get(r.id) || []) +
        '</td><td><div class="row-actions">' +
        '<button class="btn btn-outline btn-sm" data-lihat="' + esc(r.id) + '">Lihat</button>' +
        '<button class="btn btn-outline btn-sm" data-bukti="' + esc(r.id) + '">Bukti</button>' +
        (bolehUpdateDistribusi ? '<button class="btn btn-green btn-sm" data-distribusi="' + esc(r.id) + '">Update Distribusi</button>' : "") +
        (editable ? '<button class="btn btn-outline btn-sm" data-edit="' + esc(r.id) + '">Edit</button><button class="btn btn-danger btn-sm" data-del="' + esc(r.id) + '">Hapus</button>' : "") +
        "</div></td></tr>").join("") + "</tbody></table>" +
      (list.length > tampilList.length
        ? '<div class="form-actions"><button class="btn btn-outline btn-sm" type="button" id="arsipLainnya">Tampilkan lebih banyak (' +
          tampilList.length.toLocaleString("id-ID") + " dari " + list.length.toLocaleString("id-ID") + ")</button></div>"
        : "");
    const btnLainnya = $("#arsipLainnya");
    if (btnLainnya) btnLainnya.addEventListener("click", () => { batasTampilArsip += 200; renderList(); });
    labeliTabelDashboard($("#arsipList"));
    $$("#arsipList [data-bukti]").forEach(b => b.addEventListener("click", () => showBukti(col, list.find(r => r.id === b.dataset.bukti))));
    $$("#arsipList [data-lihat]").forEach(b => b.addEventListener("click", () => lihatSurat(col, list.find(r => r.id === b.dataset.lihat))));
    $$("#arsipList [data-distribusi]").forEach(b => b.addEventListener("click", () => updateDistribusiSurat(col, list.find(r => r.id === b.dataset.distribusi))));
    $$("#arsipList [data-edit]").forEach(b => b.addEventListener("click", () => { state.editId[col] = b.dataset.edit; renderDashView(masuk ? "masuk" : "keluar"); }));
    $$("#arsipList [data-del]").forEach(b => b.addEventListener("click", () => {
      const r = list.find(x => x.id === b.dataset.del);
      confirmDelete(judul + " " + (r.nomorSurat || ""), async () => {
        try { await api("delete", { collection: col, id: r.id }); toast("Data dihapus."); renderDashView(masuk ? "masuk" : "keluar"); }
        catch (e) { toast(e.message, true); }
      });
    }));
    $("#btnLaporan").onclick = () => printLaporan("Laporan Arsip " + judul + " Tahun " + tahun + (bulan ? " — " + namaBulanYm(bulan) : ""),
      ["Tanggal", "Nomor Surat", masuk ? "Pengirim" : "Tujuan", "Perihal", "Sifat", "Status"],
      list.map(r => [tglSingkat(masuk ? r.tanggalTerima : r.tanggalSurat), r.nomorSurat, masuk ? r.pengirim : r.tujuan, r.perihal, r.sifat, r.status]));
  };
  $("#arsipTahun").addEventListener("change", async e => {
    terapkanTahunDariDashboard(e.target.value);
    const th = state.tahunTerpilih;
    const badge = $("#arsipTahunBadge");
    if (badge) badge.textContent = th + " · " + statusTahun(th);
    $("#arsipBulan").value = "";
    $("#arsipList").innerHTML = '<div class="empty">Memuat arsip ' + th + '…</div>';
    try { semuaRows = await fetchList(col, "", "", th, 5000); await Promise.all([fetchList(col, "", "", th, 5000),
      fetchList("distribusi", "", "", th, 5000).catch(() => []),
      fetchList("surat_distribusi", "", "", th, 5000).catch(() => [])]); } catch (err) { toast(err.message, true); }
    renderChipBulan(); renderList();
  });
  $("#arsipBulan").addEventListener("change", e => pilihBulanArsip(e.target.value));
  let timerCariArsip = null;
  $("#arsipCari").addEventListener("input", () => {
    batasTampilArsip = 100;
    clearTimeout(timerCariArsip);
    timerCariArsip = setTimeout(renderList, 180);
  });
  const selArsipKategori = $("#arsipKategori");
  if (selArsipKategori) selArsipKategori.addEventListener("change", renderList);
  renderChipBulan(); renderList();

  if (!editable) return;
  const toggleManual = (selName, wrapId) => {
    const sel = $('[name="' + selName + '"]'); if (!sel) return;
    sel.addEventListener("change", () => { $("#" + wrapId).hidden = sel.value !== "__manual"; });
  };
  toggleManual("pengirimPilihan", "pengirimManualWrap");
  toggleManual("ditujukanPilihan", "ditujukanManualWrap");
  const batal = $("#batalEdit");
  if (batal) batal.addEventListener("click", () => { state.editId[col] = ""; renderDashView(masuk ? "masuk" : "keluar"); });
  $("#suratForm").addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(e.target), btn = e.target.querySelector('[type="submit"]');
    btn.disabled = true; btn.textContent = "Menyimpan…";
    try {
      let lampiranUrl = String(fd.get("lampiranUrl") || "").trim();
      const file = fd.get("lampiranFile");
      if (file && file.size) { btn.textContent = "Mengunggah lampiran…"; lampiranUrl = (await uploadFile(file, "lampiran")).url; btn.textContent = "Menyimpan…"; }
      const record = masuk
        ? { id: edit.id || "", nomorSurat: fd.get("nomorSurat"), tanggalSurat: fd.get("tanggalSurat"), tanggalTerima: fd.get("tanggalTerima"),
            pengirim: fd.get("pengirimPilihan") === "__manual" ? fd.get("pengirimManual") : fd.get("pengirimPilihan"),
            perihal: fd.get("perihal"),
            ditujukan: fd.get("ditujukanPilihan") === "__manual" ? fd.get("ditujukanManual") : fd.get("ditujukanPilihan"),
            status: fd.get("status"), sifat: fd.get("sifat"), lampiranUrl: lampiranUrl }
        : { id: edit.id || "", nomorSurat: fd.get("nomorSurat"), tanggalSurat: fd.get("tanggalSurat"), tanggalKirim: fd.get("tanggalKirim"),
            tujuan: fd.get("tujuan"), perihal: fd.get("perihal"), status: fd.get("status"), sifat: fd.get("sifat"), lampiranUrl: lampiranUrl };
      if (masuk && !String(record.pengirim || "").trim()) throw new Error("Pengirim wajib diisi.");
      const saved = (await api("save", { collection: col, record: record })).record || record;
      state.editId[col] = "";
      toast(judul + " tersimpan.");
      await renderDashView(masuk ? "masuk" : "keluar");
      showBukti(col, saved);
    } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = "Simpan " + judul; }
  });
}


/* ---------- Tanda tangan digital penerima distribusi ----------
   Kotak gambar canvas bawaan (tanpa pustaka): penerima menggambar
   dengan jari di ponsel/APK atau mouse di PC. touch-action:none agar
   halaman tidak ikut menggulir saat menggambar. Hasil PNG kecil
   diunggah privat ke Drive (kategori tanda_tangan_distribusi) dan
   tautannya disimpan di field tandaTanganUrl record distribusi
   penerima itu sendiri. Tidak pernah tampil di landing publik. */
function tandaTanganHtml() {
  return '<div class="ttd-digital"><span class="ttd-label">Tanda Tangan Penerima <span class="muted small">(opsional — gambar dengan jari/mouse)</span></span>' +
    '<div class="ttd-ada" hidden><img class="ttd-pratinjau" alt="Tanda tangan penerima tersimpan">' +
    '<div class="form-actions"><button type="button" class="btn btn-outline btn-sm ttd-ganti">Ganti tanda tangan</button>' +
    '<button type="button" class="btn btn-danger btn-sm ttd-hapus-ada">Hapus tanda tangan</button></div></div>' +
    '<div class="ttd-gambar"><canvas class="ttd-canvas" width="640" height="240" aria-label="Kotak tanda tangan penerima"></canvas>' +
    '<div class="form-actions"><button type="button" class="btn btn-outline btn-sm ttd-ulangi">Hapus / Ulangi</button>' +
    '<span class="muted small ttd-status">Belum ada tanda tangan.</span></div></div></div>';
}
function pasangTandaTangan(wadah, urlAwal) {
  const kotakAda = wadah.querySelector(".ttd-ada"), kotakGambar = wadah.querySelector(".ttd-gambar");
  const canvas = wadah.querySelector(".ttd-canvas"), status = wadah.querySelector(".ttd-status");
  const ctx = canvas.getContext("2d");
  ctx.lineWidth = 3; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.strokeStyle = "#17201b";
  let menggambar = false, adaCoretan = false, titikTerakhir = null;
  const ctrl = { urlAwal: urlAwal || "", dihapus: false,
    adaBaru: () => adaCoretan,
    async unggah(namaPenerima) {
      if (!adaCoretan) return ctrl.dihapus ? "" : ctrl.urlAwal;
      const blob = await new Promise(res => canvas.toBlob(res, "image/png"));
      if (!blob) throw new Error("Gagal membuat gambar tanda tangan. Coba ulangi.");
      const nama = "tanda-tangan-" + String(namaPenerima || "penerima").trim().toLowerCase()
        .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) + "-" + Date.now() + ".png";
      const hasil = await uploadFile(new File([blob], nama, { type: "image/png" }),
        "tanda_tangan_distribusi");
      return hasil.url;
    } };
  const posisi = e => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * canvas.width / r.width,
             y: (e.clientY - r.top) * canvas.height / r.height };
  };
  canvas.addEventListener("pointerdown", e => {
    e.preventDefault(); canvas.setPointerCapture(e.pointerId);
    menggambar = true; titikTerakhir = posisi(e);
    ctx.beginPath(); ctx.moveTo(titikTerakhir.x, titikTerakhir.y);
    ctx.lineTo(titikTerakhir.x + 0.1, titikTerakhir.y + 0.1); ctx.stroke();
    adaCoretan = true; status.textContent = "Tanda tangan terisi — tersimpan saat distribusi disimpan.";
  });
  canvas.addEventListener("pointermove", e => {
    if (!menggambar) return;
    e.preventDefault();
    const t = posisi(e);
    ctx.beginPath(); ctx.moveTo(titikTerakhir.x, titikTerakhir.y);
    ctx.lineTo(t.x, t.y); ctx.stroke();
    titikTerakhir = t;
  });
  const berhenti = () => { menggambar = false; };
  canvas.addEventListener("pointerup", berhenti);
  canvas.addEventListener("pointercancel", berhenti);
  wadah.querySelector(".ttd-ulangi").addEventListener("click", () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    adaCoretan = false; status.textContent = "Belum ada tanda tangan.";
  });
  if (urlAwal) {
    kotakAda.hidden = false; kotakGambar.hidden = true;
    wadah.querySelector(".ttd-pratinjau").src = urlFotoCetak(urlAwal) || urlAwal;
    wadah.querySelector(".ttd-ganti").addEventListener("click", () => {
      kotakAda.hidden = true; kotakGambar.hidden = false;
      status.textContent = "Gambar tanda tangan baru, atau kosongkan untuk membatalkan ganti.";
    });
    wadah.querySelector(".ttd-hapus-ada").addEventListener("click", () => {
      ctrl.dihapus = true; kotakAda.hidden = true; kotakGambar.hidden = false;
      status.textContent = "Tanda tangan lama akan dihapus saat disimpan. Gambar baru bila ingin mengganti.";
    });
  }
  return ctrl;
}
/* Backend lama membuang field tandaTanganUrl diam-diam; deteksi dari
   record balikan agar petugas tidak mengira tanda tangan tersimpan. */
function periksaTandaTanganTersimpan(recordBalikan, urlTandaTangan) {
  return !urlTandaTangan || (recordBalikan && recordBalikan.tandaTanganUrl === urlTandaTangan);
}
const PESAN_TTD_BACKEND_LAMA = "Distribusi tersimpan, tetapi tanda tangan belum ikut tersimpan karena backend Code.gs terbaru belum terdeploy. Setelah Code.gs terbaru ditempel dan di-deploy versi baru, tambahkan tanda tangan lewat Arsip Distribusi.";

/* Distribusi dua tahap */
async function viewDistribusi(main) {
  const editable = canEdit("distribusi");
  const [keluar, penerima, masters, distribusiRows] = await Promise.all([
    fetchList("surat_keluar"), fetchList("penerima"),
    fetchList("surat_distribusi", "", "", state.tahunTerpilih, 5000).catch(() => []),
    fetchList("distribusi", "", "", state.tahunTerpilih, 5000).catch(() => [])
  ]);
  const keluarUrut = keluar.slice().sort((a, b) => String(b.tanggalSurat || "").localeCompare(String(a.tanggalSurat || "")));
  const aktif = state.suratDistribusiAktif;
  /* Surat Siap Didistribusikan: gabungan master surat_distribusi
     tercatat + surat keluar terbaru yang belum tercatat, tanpa dobel.
     Jumlah penerima dari catatan distribusi tahun terpilih. */
  const indeksDist = buatIndeksDistribusi(distribusiRows || [], masters || []);
  const hitungPenerimaMaster = m => indeksDist.untukMaster(m).length;
  const daftarSiap = [];
  const masterTerpakai = new Set();
  keluarUrut.forEach(r => {
    const m = indeksDist.masterUntuk(r)[0];
    if (m) {
      if (masterTerpakai.has(m.id)) return;
      masterTerpakai.add(m.id);
      daftarSiap.push({ jenis: "master", master: m, keluar: r,
        nomorSurat: m.nomorSurat || r.nomorSurat || "-", perihal: m.perihal || r.perihal || "-",
        tanggalSurat: m.tanggalSurat || r.tanggalSurat || "",
        jumlahPenerima: hitungPenerimaMaster(m) });
    } else {
      daftarSiap.push({ jenis: "keluar", master: null, keluar: r,
        nomorSurat: r.nomorSurat || "-", perihal: r.perihal || "-",
        tanggalSurat: r.tanggalSurat || "",
        jumlahPenerima: indeksDist.untukSurat(r).length });
    }
  });
  (masters || []).forEach(m => {
    if (m.id && masterTerpakai.has(m.id)) return;
    daftarSiap.push({ jenis: "master", master: m, keluar: null,
      nomorSurat: m.nomorSurat || "-", perihal: m.perihal || "-",
      tanggalSurat: m.tanggalSurat || "", jumlahPenerima: hitungPenerimaMaster(m) });
  });
  daftarSiap.sort((a, b) => String(b.tanggalSurat || "").localeCompare(String(a.tanggalSurat || "")));
  main.innerHTML = readOnlyNotice("distribusi") +
    '<section class="card"><span class="step-badge">Tahap 1 — Catat Surat</span>' +
    "<h2 class='section-title'>Surat yang Didistribusikan</h2>" +
    (editable
      ? '<form id="tahap1Form"><div class="form-grid">' +
        '<label class="grow">Pilih dari Arsip Surat Keluar (terbaru di atas)<select name="suratKeluarId" id="pilihKeluar">' +
        '<option value="">— Ketik manual di bawah —</option>' +
        keluarUrut.map(r => '<option value="' + esc(r.id) + '">' + esc(tglSingkat(r.tanggalSurat) + " · " + (r.nomorSurat || "") + " · " + (r.perihal || "")) + "</option>").join("") +
        "</select></label>" +
        '<label>Nomor Surat<input name="nomorSurat" id="dNomor" required></label>' +
        '<label>Tanggal Surat<input name="tanggalSurat" id="dTanggal" type="date" required value="' + hariIni() + '"></label>' +
        '<label class="grow">Perihal / Judul Surat<input name="perihal" id="dPerihal" required></label>' +
        '<label>Petugas Pengirim<input name="petugasPengirim" value="Irfani"></label>' +
        '<label>Foto Surat (kamera / galeri / berkas)<input name="foto" type="file" accept="image/*"></label>' +
        '<label class="grow">Catatan<input name="catatan" placeholder="Opsional"></label>' +
        '</div><div class="form-actions"><button class="btn btn-primary" type="submit">Simpan Tahap 1, Lanjut ke Penerima</button></div></form>'
      : '<p class="muted">Bagian ini hanya untuk Admin Distribusi Surat.</p>') +
    "</section>" +
    (editable
      ? '<section class="card" id="siapDistribusiCard"><span class="step-badge">Surat Siap Didistribusikan</span>' +
        "<h2 class='section-title'>Klik Surat, Langsung Isi Penerima</h2>" +
        '<p class="muted small">Surat tercatat dan surat keluar terbaru. Klik satu surat untuk membuka form penerima lengkap dengan tanda tangan digital penerima — tanpa mengisi ulang Tahap 1.</p>' +
        '<div class="controls"><label class="grow">Cari surat<input type="search" id="siapCari" placeholder="Nomor atau perihal surat…"></label></div>' +
        '<div id="siapList"></div>' +
        '<div class="form-actions"><button class="btn btn-outline btn-sm" type="button" id="siapLainnya" hidden>Lihat lainnya</button></div></section>'
      : "") +
    '<section class="card" id="tahap2Card" ' + (aktif && editable ? "" : "hidden") + '>' +
    '<span class="step-badge">Tahap 2 — Distribusikan ke Penerima</span>' +
    "<h2 class='section-title'>Penerima Surat</h2>" +
    '<p class="muted" id="tahap2Info">' + (aktif ? esc((aktif.nomorSurat || "") + " — " + (aktif.perihal || "") +
      (aktif.tanggalSurat ? " · " + tglIndo(aktif.tanggalSurat) : "") +
      " · Petugas: " + (aktif.petugasPengirim || "Irfani")) : "") + "</p>" +
    '<form id="tahap2Form"><div id="recipientRows"></div><datalist id="unitListDist">' + FAKULTAS.concat(UNIT).map(u => '<option value="' + esc(u) + '">').join("") + "</datalist>" +
    '<div class="form-actions"><button class="btn btn-outline" type="button" id="btnTambahPenerima">+ Tambah Penerima</button>' +
    '<button class="btn btn-green" type="submit">Simpan Distribusi ke Semua Penerima</button></div></form></section>';

  if (!editable) return;
  $("#pilihKeluar").addEventListener("change", e => {
    const r = keluarUrut.find(x => x.id === e.target.value);
    if (!r) return;
    $("#dNomor").value = r.nomorSurat || "";
    $("#dPerihal").value = r.perihal || "";
    if (r.tanggalSurat) $("#dTanggal").value = String(r.tanggalSurat).slice(0, 10);
  });
  $("#tahap1Form").addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(e.target), btn = e.target.querySelector('[type="submit"]');
    btn.disabled = true; btn.textContent = "Menyimpan…";
    try {
      let fotoUrl = "";
      const foto = fd.get("foto");
      if (foto && foto.size) { btn.textContent = "Mengunggah foto…"; fotoUrl = (await uploadFile(foto, "foto_distribusi")).url; btn.textContent = "Menyimpan…"; }
      const record = { id: "", nomorSurat: fd.get("nomorSurat"), tanggalSurat: fd.get("tanggalSurat"), perihal: fd.get("perihal"),
        suratKeluarId: fd.get("suratKeluarId") || "", fotoUrl: fotoUrl, petugasPengirim: fd.get("petugasPengirim") || "Irfani", catatan: fd.get("catatan") || "" };
      state.suratDistribusiAktif = (await api("save", { collection: "surat_distribusi", record: record })).record || record;
      toast("Tahap 1 tersimpan. Lanjut isi penerima.");
      await renderDashView("distribusi");
      const c = $("#tahap2Card"); if (c) c.scrollIntoView({ behavior: "smooth" });
    } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = "Simpan Tahap 1, Lanjut ke Penerima"; }
  });

  /* Daftar Surat Siap Didistribusikan + klik untuk membuka Tahap 2. */
  let siapTampil = 10;
  const renderSiap = () => {
    const wadah = $("#siapList"); if (!wadah) return;
    const cari = normKunciSurat(($("#siapCari") || {}).value || "");
    const hasil = daftarSiap.filter(x => !cari ||
      normKunciSurat(x.nomorSurat + " " + x.perihal).includes(cari));
    if (!hasil.length) {
      wadah.innerHTML = '<p class="empty">' + (cari
        ? "Tidak ada surat yang cocok dengan pencarian. Coba kata kunci lain."
        : "Belum ada surat siap didistribusikan. Catat surat lewat Tahap 1 di atas, atau input Surat Keluar terlebih dahulu.") + "</p>";
    } else {
      wadah.innerHTML = hasil.slice(0, siapTampil).map(x => {
        const idx = daftarSiap.indexOf(x);
        const status = x.jumlahPenerima
          ? '<span class="badge">Sudah ke ' + x.jumlahPenerima + ' penerima</span>'
          : '<span class="badge grey">Belum terdistribusi</span>';
        return '<button type="button" class="siap-item" data-siap="' + idx + '">' +
          '<span class="siap-utama"><strong>' + esc(x.perihal) + "</strong>" +
          '<span class="muted small">' + esc(x.nomorSurat) +
          (x.tanggalSurat ? " · " + esc(tglIndo(x.tanggalSurat)) : "") + "</span></span>" +
          '<span class="siap-samping">' + status +
          '<span class="siap-aksi">Isi Penerima + Tanda Tangan ›</span></span></button>';
      }).join("");
      $$("#siapList [data-siap]").forEach(b => b.addEventListener("click", () => bukaPenerimaSiap(daftarSiap[Number(b.dataset.siap)], b)));
    }
    const lain = $("#siapLainnya");
    if (lain) lain.hidden = hasil.length <= siapTampil;
  };
  const bukaPenerimaSiap = async (x, btn) => {
    if (!x) return;
    try {
      let master = x.master;
      if (!master) {
        /* Surat keluar belum tercatat: catat otomatis sekali di latar. */
        master = masterDistribusiUntukSurat(x.keluar, masters || [])[0];
        if (!master) {
          if (btn) { btn.disabled = true; btn.classList.add("siap-memuat"); }
          master = (await api("save", { collection: "surat_distribusi", record: {
            id: "", nomorSurat: x.keluar.nomorSurat || "",
            tanggalSurat: String(x.keluar.tanggalSurat || hariIni()).slice(0, 10),
            perihal: x.keluar.perihal || "", suratKeluarId: x.keluar.id || "",
            fotoUrl: x.keluar.lampiranUrl || "", petugasPengirim: "Irfani", catatan: ""
          }})).record;
          if (!master || !master.id) throw new Error("Surat belum dapat dicatat otomatis.");
        }
      }
      state.suratDistribusiAktif = master;
      await renderDashView("distribusi");
      const c = $("#tahap2Card"); if (c) c.scrollIntoView({ behavior: "smooth" });
      const nama = $("#recipientRows .r-nama"); if (nama) nama.focus({ preventScroll: true });
    } catch (err) {
      if (btn) { btn.disabled = false; btn.classList.remove("siap-memuat"); }
      toast("Surat belum dapat dibuka otomatis. Silakan pakai form Tahap 1 di atas, atau coba lagi.", true);
    }
  };
  if ($("#siapCari")) { let tSiap = null; $("#siapCari").addEventListener("input", () => { clearTimeout(tSiap); tSiap = setTimeout(() => { siapTampil = 10; renderSiap(); }, 180); }); }
  if ($("#siapLainnya")) $("#siapLainnya").addEventListener("click", () => { siapTampil += 10; renderSiap(); });
  renderSiap();

  const recipientRow = () => {
    const div = document.createElement("div");
    div.className = "recipient-row";
    div.innerHTML = '<div class="form-grid">' +
      '<label>Penerima Tersimpan<select class="r-pilihan"><option value="">— Ketik manual —</option>' +
      penerima.map(p => '<option value="' + esc(p.id) + '">' + esc(p.nama + (p.instansi ? " · " + p.instansi : "")) + "</option>").join("") + "</select></label>" +
      '<label>Nama Penerima<input class="r-nama" required></label>' +
      '<label>Jabatan<input class="r-jabatan"></label>' +
      '<label>Instansi Penerima<input class="r-instansi" list="unitListDist" placeholder="Pilih fakultas/unit atau ketik manual"></label>' +
      '<label>Tanggal Distribusi<input class="r-tanggal" type="date" value="' + hariIni() + '"></label>' +
      '<label>Status<select class="r-status">' + options(STATUS_DISTRIBUSI, "Terkirim") + "</select></label>" +
      '<label>Petugas Pengirim<input class="r-petugas" value="' + esc((state.suratDistribusiAktif && state.suratDistribusiAktif.petugasPengirim) || "Irfani") + '"></label>' +
      "</div>" + tandaTanganHtml() +
      '<div class="form-actions"><button type="button" class="btn btn-danger btn-sm r-hapus">Hapus baris</button></div>';
    div._ttd = pasangTandaTangan(div.querySelector(".ttd-digital"), "");
    div.querySelector(".r-pilihan").addEventListener("change", e => {
      const p = penerima.find(x => x.id === e.target.value); if (!p) return;
      div.querySelector(".r-nama").value = p.nama || "";
      div.querySelector(".r-jabatan").value = p.jabatan || "";
      div.querySelector(".r-instansi").value = p.instansi || "";
    });
    div.querySelector(".r-hapus").addEventListener("click", () => {
      if ($$("#recipientRows .recipient-row").length > 1) div.remove(); else toast("Minimal satu penerima.", true);
    });
    return div;
  };
  if (aktif) $("#recipientRows").appendChild(recipientRow());
  $("#btnTambahPenerima").addEventListener("click", () => $("#recipientRows").appendChild(recipientRow()));
  $("#tahap2Form").addEventListener("submit", async e => {
    e.preventDefault();
    const sd = state.suratDistribusiAktif;
    if (!sd) return toast("Simpan Tahap 1 terlebih dahulu.", true);
    const rows = $$("#recipientRows .recipient-row");
    const btn = e.target.querySelector('[type="submit"]');
    btn.disabled = true; btn.textContent = "Menyimpan…";
    try {
      let ttdBelumTersimpan = false;
      for (const row of rows) {
        const namaPenerima = row.querySelector(".r-nama").value;
        let tandaTanganUrl = "";
        if (row._ttd && row._ttd.adaBaru()) {
          btn.textContent = "Mengunggah tanda tangan " + namaPenerima + "…";
          tandaTanganUrl = await row._ttd.unggah(namaPenerima);
          btn.textContent = "Menyimpan…";
        }
        const tersimpan = (await api("save", { collection: "distribusi", record: {
          id: "", suratDistribusiId: sd.id, nomorSurat: sd.nomorSurat, judulSurat: sd.perihal,
          tanggal: row.querySelector(".r-tanggal").value || hariIni(),
          namaPenerima: namaPenerima,
          jabatan: row.querySelector(".r-jabatan").value,
          instansiPenerima: row.querySelector(".r-instansi").value,
          petugasPengirim: row.querySelector(".r-petugas").value || sd.petugasPengirim || "Irfani",
          status: row.querySelector(".r-status").value,
          lampiranUrl: sd.fotoUrl || "",
          tandaTanganUrl: tandaTanganUrl
        }})).record;
        if (!periksaTandaTanganTersimpan(tersimpan, tandaTanganUrl)) ttdBelumTersimpan = true;
      }
      state.suratDistribusiAktif = null;
      toast(ttdBelumTersimpan ? PESAN_TTD_BACKEND_LAMA
        : "Distribusi tersimpan untuk " + rows.length + " penerima.", ttdBelumTersimpan);
      await renderDashView("distribusi");
      const siap = $("#siapDistribusiCard"); if (siap) siap.scrollIntoView({ behavior: "smooth" });
    } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = "Simpan Distribusi ke Semua Penerima"; }
  });
}

/* Tambah/ganti/hapus tanda tangan penerima dari Arsip Distribusi —
   untuk penerima lama atau yang saat distribusi belum sempat tanda
   tangan. Hanya peran pengelola distribusi (tombol hanya tampil
   untuk mereka; server menegakkan hak tulis collection distribusi). */
function editTandaTanganDistribusi(r) {
  openModal("Tanda Tangan Penerima",
    '<p class="muted small"><strong>' + esc(r.namaPenerima || "-") + "</strong>" +
    (r.jabatan ? " · " + esc(r.jabatan) : "") +
    (r.instansiPenerima ? " · " + esc(r.instansiPenerima) : "") +
    "<br>" + esc(r.judulSurat || r.nomorSurat || "") + " · " + esc(tglIndo(r.tanggal)) + "</p>" +
    tandaTanganHtml(),
    '<button type="button" class="btn btn-primary" id="btnSimpanTtd">Simpan Tanda Tangan</button>' +
    '<button type="button" class="btn btn-outline" data-close-modal>Batal</button>', true);
  const ctrl = pasangTandaTangan($(".modal .ttd-digital"), r.tandaTanganUrl || "");
  $("#btnSimpanTtd").addEventListener("click", async e => {
    const btn = e.target; btn.disabled = true; btn.textContent = "Menyimpan…";
    try {
      const url = await ctrl.unggah(r.namaPenerima);
      const tersimpan = (await api("save", { collection: "distribusi",
        record: Object.assign({}, r, { tandaTanganUrl: url }) })).record;
      closeModal();
      if (!periksaTandaTanganTersimpan(tersimpan, url)) {
        toast(PESAN_TTD_BACKEND_LAMA, true);
      } else {
        toast(url ? "Tanda tangan " + (r.namaPenerima || "penerima") + " tersimpan."
                  : "Tanda tangan dihapus.");
      }
      renderDashView("arsip-distribusi");
    } catch (err) {
      btn.disabled = false; btn.textContent = "Simpan Tanda Tangan";
      toast(err.message, true);
    }
  });
}

async function viewArsipDistribusi(main) {
  const editable = canEdit("distribusi");
  await Promise.all([
    fetchList("distribusi", "", "", state.tahunTerpilih, 5000),
    fetchList("surat_distribusi", "", "", state.tahunTerpilih, 5000).catch(() => [])
  ]);
  main.innerHTML = readOnlyNotice("distribusi") +
    '<section class="card"><div class="section-head"><h2 class="section-title">Arsip Distribusi ' +
    '<span class="badge beige" id="adTahunBadge">' + state.tahunTerpilih + " · " + esc(statusTahun(state.tahunTerpilih)) + "</span></h2>" +
    '<div class="controls">' + kontrolTahunArsipHtml("adTahun") +
    '<label>Bulan<input type="month" id="adBulan" min="' + state.tahunTerpilih + '-01" max="' + state.tahunTerpilih + '-12"></label>' +
    '<label class="grow">Cari<input type="search" id="adCari" placeholder="Surat, penerima, instansi…"></label>' +
    '<button class="btn btn-primary btn-sm" id="adCetakBulan" type="button">Cetak per Bulan</button>' +
    (editable ? '<button class="btn btn-green btn-sm" id="adBaru" type="button">Buat Distribusi</button>' : "") +
    '</div></div><p class="muted small" id="adInfo"></p>' +
    '<p class="muted small">Setiap surat dapat dicetak lengkap dengan seluruh penerimanya lewat tombol <strong>Cetak per Surat</strong>. ' +
    'Untuk mencetak semua distribusi satu bulan, pilih bulannya lalu tekan <strong>Cetak per Bulan</strong> (termasuk bulan arsip tahun lalu).</p>' +
    '<div id="adList"></div></section>';
  const ambilGrup = (bulan, cari) => {
    const tahun = $("#adTahun").value || String(state.tahunTerpilih);
    const rows = (state.cache.distribusi || []).filter(r =>
      tahunBaris(r, "distribusi") === tahun &&
      (!bulan || String(r.tanggal || "").slice(0, 7) === bulan) &&
      (!cari || Object.values(r).join(" ").toLowerCase().includes(cari)));
    return { tahun: tahun, rows: rows, grup: kelompokkanDistribusi(rows, state.cache.surat_distribusi || []) };
  };
  let batasGrupAd = 30;
  const render = () => {
    const bulan = $("#adBulan").value, cari = ($("#adCari").value || "").toLowerCase();
    const hasil = ambilGrup(bulan, cari);
    const info = $("#adInfo");
    if (info) info.textContent = "Menampilkan " + hasil.grup.length.toLocaleString("id-ID") + " surat · " +
      hasil.rows.length.toLocaleString("id-ID") + " penerima/distribusi tahun " + hasil.tahun +
      (bulan ? " · " + namaBulanYm(bulan) : " (seluruh tahun)") + " · surat terbaru lebih dulu.";
    const grupTampil = hasil.grup.slice(0, batasGrupAd);
    $("#adList").innerHTML = hasil.grup.length
      ? grupTampil.map((g, gi) =>
          '<article class="grup-arsip-distribusi"><div class="section-head"><div>' +
          "<h3>" + esc(g.perihal) + "</h3>" +
          '<p class="muted small">' + esc(g.nomorSurat) +
          (g.tanggalSurat ? " · " + esc(tglSingkat(g.tanggalSurat)) : "") +
          " · Petugas: " + esc(g.petugasPengirim || "-") +
          " · " + g.penerima.length.toLocaleString("id-ID") + " penerima</p></div>" +
          '<button class="btn btn-outline btn-sm" type="button" data-cetak-surat="' + gi + '">Cetak per Surat</button></div>' +
          '<div class="table-wrap"><table><thead><tr><th>Tgl</th><th>Penerima</th><th>Instansi</th><th>Petugas</th><th>Status</th><th>Tanda Tangan</th>' +
          (editable ? "<th>Aksi</th>" : "") + "</tr></thead><tbody>" +
          g.penerima.map(r => "<tr><td>" + tglSingkat(r.tanggal) + "</td><td>" + esc(r.namaPenerima) +
            (r.jabatan ? "<br><span class='muted small'>" + esc(r.jabatan) + "</span>" : "") +
            (r.lampiranUrl ? '<br><a href="' + esc(r.lampiranUrl) + '" target="_blank" rel="noopener">Foto/Lampiran</a>' : "") +
            "</td><td>" + esc(r.instansiPenerima || "-") + "</td><td>" + esc(r.petugasPengirim || "-") + "</td><td>" +
            (editable
              ? '<select data-status="' + esc(r.id) + '" aria-label="Status distribusi">' + options(STATUS_DISTRIBUSI, r.status || "Menunggu") + "</select>"
              : badgeStatus(r.status)) + "</td><td>" + tandaTanganSelHtml(r) + "</td>" +
            (editable ? '<td><div class="row-actions"><button class="btn btn-outline btn-sm" data-ttd="' + esc(r.id) + '">' +
              (r.tandaTanganUrl ? "Ganti Tanda Tangan" : "Tanda Tangan") +
              '</button><button class="btn btn-danger btn-sm" data-del="' + esc(r.id) + '">Hapus</button></div></td>' : "") +
            "</tr>").join("") + "</tbody></table></div></article>").join("") +
        (hasil.grup.length > grupTampil.length
          ? '<div class="form-actions"><button class="btn btn-outline btn-sm" type="button" id="adLainnya">Tampilkan lebih banyak (' +
            grupTampil.length.toLocaleString("id-ID") + " dari " + hasil.grup.length.toLocaleString("id-ID") + " surat)</button></div>"
          : "")
      : '<div class="empty">Tidak ada data distribusi tahun ' + esc(hasil.tahun) + (bulan ? " pada " + esc(namaBulanYm(bulan)) : "") + '.</div>';
    const btnAdLainnya = $("#adLainnya");
    if (btnAdLainnya) btnAdLainnya.addEventListener("click", () => { batasGrupAd += 60; render(); });
    labeliTabelDashboard($("#adList"));
    $$("#adList [data-cetak-surat]").forEach(b => b.addEventListener("click", () =>
      cetakDistribusiPerSurat(hasil.grup[Number(b.dataset.cetakSurat)])));
    $$("#adList [data-status]").forEach(sel => sel.addEventListener("change", async () => {
      const r = hasil.rows.find(x => x.id === sel.dataset.status);
      try { await api("save", { collection: "distribusi", record: Object.assign({}, r, { status: sel.value }) }); r.status = sel.value; toast("Status diperbarui."); }
      catch (e) { toast(e.message, true); }
    }));
    $$("#adList [data-ttd]").forEach(b => b.addEventListener("click", () => {
      const r = hasil.rows.find(x => x.id === b.dataset.ttd);
      if (r) editTandaTanganDistribusi(r);
    }));
    $$("#adList [data-del]").forEach(b => b.addEventListener("click", () =>
      confirmDelete("distribusi ke " + (hasil.rows.find(x => x.id === b.dataset.del) || {}).namaPenerima, async () => {
        try { await api("delete", { collection: "distribusi", id: b.dataset.del }); toast("Data dihapus."); renderDashView("arsip-distribusi"); }
        catch (e) { toast(e.message, true); }
      })));
  };
  $("#adCetakBulan").addEventListener("click", () => {
    const bulan = $("#adBulan").value;
    if (!bulan) { toast("Pilih bulan terlebih dahulu, lalu tekan Cetak per Bulan.", true); $("#adBulan").focus(); return; }
    const hasil = ambilGrup(bulan, "");
    if (!hasil.grup.length) { toast("Tidak ada distribusi pada " + namaBulanYm(bulan) + ".", true); return; }
    cetakDistribusiPerBulan(bulan, hasil.grup);
  });
  $("#adTahun").addEventListener("change", async e => {
    terapkanTahunDariDashboard(e.target.value);
    const th = state.tahunTerpilih;
    const badge = $("#adTahunBadge");
    if (badge) badge.textContent = th + " · " + statusTahun(th);
    const inpBulan = $("#adBulan");
    inpBulan.value = ""; inpBulan.min = th + "-01"; inpBulan.max = th + "-12";
    $("#adList").innerHTML = '<div class="empty">Memuat arsip ' + th + '…</div>';
    try {
      await Promise.all([
        fetchList("distribusi", "", "", th, 5000),
        fetchList("surat_distribusi", "", "", th, 5000).catch(() => [])
      ]);
    } catch (err) { toast(err.message, true); }
    render();
  });
  $("#adBulan").addEventListener("change", () => { batasGrupAd = 30; render(); });
  let timerCariAd = null;
  $("#adCari").addEventListener("input", () => {
    batasGrupAd = 30;
    clearTimeout(timerCariAd);
    timerCariAd = setTimeout(render, 180);
  });
  const baru = $("#adBaru"); if (baru) baru.addEventListener("click", () => renderDashView("distribusi"));
  render();
}

/* Arsip SK */
async function viewSk(main) {
  const col = "arsip_sk", editable = canEdit(col);
  const rows = await fetchList(col, "", "", state.tahunTerpilih, 5000);
  const edit = rows.find(r => r.id === state.editId[col]) || {};
  main.innerHTML = readOnlyNotice(col) +
    (editable
      ? '<section class="card"><h2 class="section-title">' + (edit.id ? "Edit" : "Upload") + ' Arsip SK</h2>' +
        '<form id="skForm"><div class="form-grid">' +
        '<label>Nomor SK<input name="nomorSk" required value="' + esc(edit.nomorSk || "") + '"></label>' +
        '<label>Tanggal SK<input name="tanggalSk" type="date" required value="' + esc((edit.tanggalSk || hariIni()).slice(0, 10)) + '"></label>' +
        '<label>Kategori<select name="kategori">' + options(KATEGORI_SK, edit.kategori || "Penetapan") + "</select></label>" +
        '<label class="grow">Judul SK<input name="judul" required value="' + esc(edit.judul || "") + '"></label>' +
        '<label>Penandatangan<input name="penandatangan" value="' + esc(edit.penandatangan || "") + '" placeholder="Rektor UIN Ar-Raniry"></label>' +
        '<label>Berkas PDF<input name="pdfFile" type="file" accept="application/pdf,.pdf"></label>' +
        '<label>atau Tautan PDF<input name="pdfUrl" type="url" value="' + esc(edit.pdfUrl || "") + '" placeholder="https://drive.google.com/…"></label>' +
        '</div><div class="form-actions"><button class="btn btn-primary" type="submit">Simpan SK</button>' +
        (edit.id ? '<button class="btn btn-outline" type="button" id="skBatal">Batal edit</button>' : "") +
        (CFG.LINK_DRIVE_SK ? '<a class="btn btn-outline" href="' + esc(CFG.LINK_DRIVE_SK) + '" target="_blank" rel="noopener">Folder Drive SK</a>' : "") +
        "</div></form></section>"
      : "") +
    '<section class="card"><div class="section-head"><h2 class="section-title">Arsip SK ' +
    '<span class="badge beige" id="dskTahunBadge">' + state.tahunTerpilih + " · " + esc(statusTahun(state.tahunTerpilih)) + "</span></h2>" +
    '<div class="controls">' + kontrolTahunArsipHtml("dskTahun", true) +
    '<label class="grow">Cari<input type="search" id="dskCari" placeholder="Nomor atau judul…"></label>' +
    '<label>Kategori<select id="dskKat"><option value="">Semua</option>' + KATEGORI_SK.map(k => '<option value="' + esc(k) + '">' + esc(k) + "</option>").join("") + "</select></label>" +
    '<button class="btn btn-outline btn-sm" id="dskLaporan" type="button">Cetak Laporan</button></div></div>' +
    '<p class="muted small" id="dskInfo"></p><div id="dskList" class="table-wrap"></div></section>';
  const render = () => {
    const tahun = $("#dskTahun").value;
    const cari = ($("#dskCari").value || "").toLowerCase(), kat = $("#dskKat").value;
    const list = (state.cache[col] || []).filter(r =>
      (!tahun || tahunBaris(r, col) === tahun) &&
      (!kat || r.kategori === kat) && (!cari || (r.nomorSk + " " + r.judul).toLowerCase().includes(cari)));
    const info = $("#dskInfo");
    if (info) info.textContent = "Menampilkan " + list.length.toLocaleString("id-ID") + " SK " +
      (tahun ? "tahun " + tahun : "semua tahun") + " · terbaru lebih dulu.";
    const urut = list.slice().sort((a, b) => String(b.tanggalSk || "").localeCompare(String(a.tanggalSk || "")));
    $("#dskList").innerHTML = urut.length
      ? '<div class="sk-kartu-list">' + urut.map(r => kartuSkHtml(r, { aksiHtml: editable
          ? '<div class="row-actions sk-kartu-kelola"><button class="btn btn-outline btn-sm" data-edit="' + esc(r.id) + '">Edit</button><button class="btn btn-danger btn-sm" data-del="' + esc(r.id) + '">Hapus</button></div>'
          : "" })).join("") + "</div>"
      : '<div class="empty">Tidak ada arsip SK' + (tahun ? " tahun " + esc(tahun) : "") + '.</div>';
    $$("#dskList [data-edit]").forEach(b => b.addEventListener("click", () => { state.editId[col] = b.dataset.edit; renderDashView("sk"); }));
    $$("#dskList [data-del]").forEach(b => b.addEventListener("click", () =>
      confirmDelete("SK " + ((list.find(x => x.id === b.dataset.del) || {}).nomorSk || ""), async () => {
        try { await api("delete", { collection: col, id: b.dataset.del }); toast("SK dihapus."); renderDashView("sk"); }
        catch (e) { toast(e.message, true); }
      })));
    $("#dskLaporan").onclick = () => printLaporan("Laporan Arsip Surat Keputusan" + (tahun ? " Tahun " + tahun : " Semua Tahun"),
      ["Tanggal SK", "Nomor SK", "Judul", "Kategori"],
      list.map(r => [tglSingkat(r.tanggalSk), r.nomorSk, r.judul, r.kategori]));
  };
  $("#dskTahun").addEventListener("change", async e => {
    const th = e.target.value;
    if (th) terapkanTahunDariDashboard(th);
    const badge = $("#dskTahunBadge");
    if (badge) badge.textContent = th ? th + " · " + statusTahun(th) : "semua tahun";
    $("#dskList").innerHTML = '<div class="empty">Memuat arsip SK…</div>';
    try { await fetchList(col, "", "", th, 5000); } catch (err) { toast(err.message, true); }
    render();
  });
  $("#dskCari").addEventListener("input", render);
  $("#dskKat").addEventListener("change", render);
  render();
  if (!editable) return;
  const batal = $("#skBatal"); if (batal) batal.addEventListener("click", () => { state.editId[col] = ""; renderDashView("sk"); });
  $("#skForm").addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(e.target), btn = e.target.querySelector('[type="submit"]');
    btn.disabled = true; btn.textContent = "Menyimpan…";
    try {
      let pdfUrl = String(fd.get("pdfUrl") || "").trim();
      let ukuranBerkas = edit.ukuranBerkas || "";
      const file = fd.get("pdfFile");
      if (file && file.size) { btn.textContent = "Mengunggah PDF SK…"; const up = await uploadFile(file, "sk"); btn.textContent = "Menyimpan…"; pdfUrl = up.url; ukuranBerkas = up.ukuranBerkas || file.size; }
      await api("save", { collection: col, record: { id: edit.id || "", nomorSk: fd.get("nomorSk"), tanggalSk: fd.get("tanggalSk"), judul: fd.get("judul"), kategori: fd.get("kategori"), penandatangan: fd.get("penandatangan"), pdfUrl: pdfUrl, ukuranBerkas: ukuranBerkas } });
      state.editId[col] = ""; toast("Arsip SK tersimpan."); renderDashView("sk");
    } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = "Simpan SK"; }
  });
}
/* Pengumuman */

/* Agenda & Kendaraan (kontrol admin, baca dari sumber Agenda) */
async function viewAgendaKendaraan(main) {
  /* Tampil seketika dari data agenda terakhir; penyegaran berjalan di
     latar (dulu menu ini menunggu fetch agenda setiap dibuka). */
  if (state.agenda) loadAgenda(true);
  else await loadAgenda(true);
  const hari = hariIni();
  const namaAset = (x, keys) => { for (const k of keys) if (x && x[k]) return String(x[k]); return ""; };
  main.innerHTML =
    '<section class="card"><div class="section-head"><h2 class="section-title">Agenda &amp; Kendaraan</h2>' +
    '<div class="controls"><button class="btn btn-green btn-sm" id="akSinkron" type="button">Sinkronkan Sekarang</button>' +
    '<a class="btn btn-outline btn-sm" href="' + esc(CFG.LINK_AGENDA || "https://agendaumum07.vercel.app/") + '" target="_blank" rel="noopener">Buka Situs Agenda</a></div></div>' +
    '<p class="muted small">Data agenda kegiatan/aula dan peminjaman kendaraan tersinkron dari sumber Agenda, Aula &amp; Pinjam Kendaraan UIN Ar-Raniry dan tampil sama di landing page. Di TataSurat data ini untuk kontrol/pemantauan semua admin; menambah atau mengubah agenda dan peminjaman dilakukan di situs Agenda.</p>' +
    '<p class="muted small" id="akInfo"></p><div class="stats rekap-stats" id="akStats"></div>' +
    '<div class="controls"><label>Tanggal<input type="date" id="akTanggal"></label>' +
    '<label class="grow">Cari<input type="search" id="akCari" placeholder="Kegiatan, ruangan, kendaraan, pemohon, tujuan…"></label>' +
    '<label>Tampil<select id="akTampil"><option value="mendatang">Hari ini &amp; mendatang</option><option value="semua">Semua data</option><option value="hari-ini">Hari ini saja</option></select></label></div></section>' +
    '<section class="card"><h2 class="section-title">Agenda Kegiatan &amp; Aula</h2><div class="stack" id="akAgenda"></div></section>' +
    '<section class="card"><h2 class="section-title">Peminjaman Kendaraan</h2><div class="stack" id="akPinjam"></div></section>' +
    '<section class="card"><h2 class="section-title">Aula/Ruangan &amp; Armada</h2><div id="akAset"></div></section>';
  const render = () => {
    const ag = state.agenda;
    const info = $("#akInfo"), stats = $("#akStats");
    if (!ag) {
      info.textContent = state.agendaGagal ? "Data agenda belum dapat dimuat dari sumbernya. Tekan Sinkronkan Sekarang untuk mencoba lagi." : "Memuat data agenda…";
      stats.innerHTML = ""; $("#akAgenda").innerHTML = '<p class="muted">Belum ada data.</p>';
      $("#akPinjam").innerHTML = '<p class="muted">Belum ada data.</p>'; $("#akAset").innerHTML = "";
      return;
    }
    const tgl = $("#akTanggal").value, cari = ($("#akCari").value || "").toLowerCase(), tampil = $("#akTampil").value;
    const cocokWaktu = x => tgl ? (x.mulai <= tgl && tgl <= (x.selesai || x.mulai))
      : tampil === "hari-ini" ? (x.mulai <= hari && hari <= (x.selesai || x.mulai))
      : tampil === "mendatang" ? ((x.selesai || x.mulai) >= hari) : true;
    const keg = ag.kegiatan.filter(a => cocokWaktu(a) && (!cari || Object.values(a).join(" ").toLowerCase().includes(cari)))
      .sort((a, b) => (a.mulai + (a.jamMulai || "")).localeCompare(b.mulai + (b.jamMulai || "")));
    const pin = ag.pinjaman.filter(k => cocokWaktu(k) && (!cari || Object.values(k).join(" ").toLowerCase().includes(cari)))
      .sort((a, b) => a.mulai.localeCompare(b.mulai));
    const kegMendatang = ag.kegiatan.filter(a => (a.selesai || a.mulai) >= hari).length;
    const pinMendatang = ag.pinjaman.filter(k => (k.selesai || k.mulai) >= hari).length;
    info.textContent = "Terakhir tersinkron " + (state.agendaDiperbarui ? waktuIndo(new Date(state.agendaDiperbarui).toISOString()) : "-") +
      " · menampilkan " + keg.length.toLocaleString("id-ID") + " agenda dan " + pin.length.toLocaleString("id-ID") + " peminjaman kendaraan sesuai filter.";
    stats.innerHTML = [["Agenda tercatat", ag.kegiatan.length], ["Agenda mendatang", kegMendatang],
      ["Pinjaman kendaraan", ag.pinjaman.length], ["Pinjaman mendatang", pinMendatang],
      ["Aula/ruangan", ag.ruangan.length], ["Kendaraan", ag.kendaraan.length]]
      .map(k => '<div class="stat"><b>' + k[1].toLocaleString("id-ID") + "</b><span>" + k[0] + "</span></div>").join("");
    $("#akAgenda").innerHTML = keg.length ? keg.slice(0, 200).map(a => itemKegiatan(a, true)).join("") +
      (keg.length > 200 ? '<p class="muted small">Menampilkan 200 pertama; persempit dengan tanggal/pencarian.</p>' : "")
      : '<p class="muted">Tidak ada agenda pada filter ini.</p>';
    $("#akPinjam").innerHTML = pin.length ? pin.map(k => itemPinjaman(k)).join("") : '<p class="muted">Tidak ada peminjaman kendaraan pada filter ini.</p>';
    const ruangan = ag.ruangan.map(r => namaAset(r, ["nama", "namaRuangan", "ruangan", "aula"])).filter(Boolean);
    const armada = ag.kendaraan.map(k => namaAset(k, ["nomorPolisi", "nama", "namaKendaraan", "kendaraan"])).filter(Boolean);
    $("#akAset").innerHTML = '<p><strong>Aula/ruangan:</strong> ' + esc(ruangan.join(", ") || "-") + '</p><p><strong>Kendaraan:</strong> ' + esc(armada.join(", ") || "-") + "</p>";
  };
  ["akTanggal", "akTampil"].forEach(id => $("#" + id).addEventListener("change", render));
  $("#akCari").addEventListener("input", render);
  $("#akSinkron").addEventListener("click", async e => {
    e.target.disabled = true; e.target.textContent = "Menyinkronkan…";
    state.agendaDiperbarui = 0; await loadAgenda(true); render();
    e.target.disabled = false; e.target.textContent = "Sinkronkan Sekarang";
    toast(state.agendaGagal ? "Sinkronisasi agenda gagal, coba lagi." : "Data agenda & kendaraan tersinkron.", !!state.agendaGagal);
  });
  render();
}

async function viewPengumuman(main) {
  const col = "pengumuman", editable = canEdit(col);
  const rows = pengumumanTampil(await fetchList(col));
  const edit = rows.find(r => r.id === state.editId[col]) || {};
  const infoEdit = parseInfoTerbaru(edit);
  main.innerHTML = readOnlyNotice(col) +
    (editable
      ? '<section class="card"><h2 class="section-title">' + (edit.id ? "Edit" : "Tambah") + ' Informasi Terbaru</h2><p class="muted small">Semua admin (Super Admin, Admin Surat Masuk, Admin Surat Keluar, Admin Distribusi, dan Admin SK) dapat menambah, mengedit, dan menghapus informasi terbaru. Berstatus Aktif tampil di landing page dan berkasnya (PDF, Word, Excel, atau gambar) dapat diunduh publik. Setiap berkas terpilih terarsip di Google Drive folder pusat Tata surat 2027, subfolder Informasi Terbaru.</p>' +
        '<form id="pengForm"><div class="form-grid">' +
        '<label class="grow">Judul<input name="judul" required value="' + esc(edit.judul || "") + '" placeholder="Mis. Surat Edaran Libur / Undangan Rapat"></label>' +
        '<label>Kategori<select name="kategoriInfo">' + options(KATEGORI_INFO, infoEdit.kategori) + "</select></label>" +
        '<label>Tanggal<input name="tanggal" type="date" required value="' + esc((edit.tanggal || hariIni()).slice(0, 10)) + '"></label>' +
        '<label>Status<select name="aktif"><option value="true"' + (edit.aktif !== false && edit.aktif !== "false" ? " selected" : "") + '>Aktif (tampil di situs)</option><option value="false"' + (edit.aktif === false || edit.aktif === "false" ? " selected" : "") + ">Nonaktif</option></select></label>" +
        '<label class="grow">Isi / Keterangan<textarea name="isi" required>' + esc(infoEdit.isi || "") + "</textarea></label>" +
        '<label class="grow">' + (infoEdit.berkas ? "Ganti Berkas (kosongkan bila tetap)" : "Upload Berkas (PDF / Word / Excel / Gambar)") +
        '<input name="berkasInfo" type="file" accept="application/pdf,.pdf,.doc,.docx,.xls,.xlsx,image/*"></label>' +
        (infoEdit.berkas
          ? '<label class="grow">Berkas sekarang: ' + esc(infoEdit.berkas.nama || "Berkas") +
            ' <a href="' + esc(infoEdit.berkas.url) + '" target="_blank" rel="noopener">Lihat di Drive</a>' +
            '<span class="checkline"><input type="checkbox" name="hapusBerkas" value="1"> Hapus berkas dari informasi ini</span></label>'
          : "") +
        '</div><div class="form-actions"><button class="btn btn-primary" type="submit">Simpan Informasi</button>' +
        (edit.id ? '<button class="btn btn-outline" type="button" id="pengBatal">Batal edit</button>' : "") + "</div></form></section>"
      : "") +
    '<section class="card"><h2 class="section-title">Semua Informasi Terbaru</h2><div class="stack">' +
    (rows.length ? rows.map(p => kartuInfoHtml(p, editable
        ? '<div class="row-actions"><button class="btn btn-outline btn-sm" data-edit="' + esc(p.id) + '">Edit</button><button class="btn btn-danger btn-sm" data-del="' + esc(p.id) + '">Hapus</button></div>' : "")).join("")
      : '<p class="muted">Belum ada informasi terbaru.</p>') + "</div></section>";
  $$("[data-edit]", main).forEach(b => b.addEventListener("click", () => { state.editId[col] = b.dataset.edit; renderDashView("pengumuman"); }));
  $$("[data-del]", main).forEach(b => b.addEventListener("click", () => {
    confirmDelete("informasi ini", async () => {
      try { await api("delete", { collection: col, id: b.dataset.del }); toast("Informasi dihapus."); renderDashView("pengumuman"); }
      catch (e) { toast(e.message, true); }
    });
  }));
  if (!editable) return;
  const batal = $("#pengBatal"); if (batal) batal.addEventListener("click", () => { state.editId[col] = ""; renderDashView("pengumuman"); });
  /* Berkas yang sudah terunggah pada percobaan simpan sebelumnya dipakai
     ulang bila Simpan ditekan lagi (mis. simpan catatan gagal sesudah
     upload berhasil), agar tidak lahir salinan dobel di Drive. */
  let berkasSiap = null, idSiap = edit.id || "";
  $("#pengForm").addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(e.target), btn = e.target.querySelector('[type="submit"]');
    btn.disabled = true; btn.textContent = "Menyimpan…";
    try {
      let berkas = fd.get("hapusBerkas") ? null : infoEdit.berkas;
      const file = fd.get("berkasInfo");
      if (file && file.size && berkasSiap && berkasSiap.nama === file.name &&
          Number(berkasSiap.ukuran) === file.size) {
        berkas = berkasSiap;
      } else if (file && file.size) {
        if (!/\.(pdf|docx?|xlsx?|jpe?g|png|webp|gif|bmp)$/i.test(file.name || ""))
          throw new Error("Berkas harus PDF, Word, Excel, atau gambar.");
        btn.textContent = "Mengunggah berkas ke Drive…";
        const up = await uploadFile(file, "informasi");
        berkas = { url: up.url, nama: file.name, ukuran: up.ukuranBerkas || file.size };
        berkasSiap = berkas;
        btn.textContent = "Menyimpan…";
      }
      const kategori = fd.get("kategoriInfo") || "Pengumuman";
      /* id dibuat di klien sebelum simpan pertama: pengulangan simpan
         (jaringan putus/timeout sesudah upload) menimpa baris yang sama,
         bukan membuat catatan dobel. */
      if (!idSiap) idSiap = (window.crypto && crypto.randomUUID)
        ? crypto.randomUUID() : "info-" + Date.now() + "-" + Math.random().toString(36).slice(2, 10);
      const record = { id: idSiap, judul: fd.get("judul"),
        isi: isiDenganBerkasInfo(fd.get("isi"), berkas, kategori),
        tanggal: fd.get("tanggal"), aktif: fd.get("aktif") === "true",
        kategoriInfo: kategori,
        berkasUrl: berkas ? berkas.url : "", namaBerkas: berkas ? berkas.nama : "",
        ukuranBerkas: berkas ? berkas.ukuran : "" };
      /* Simpan catatan dicoba ulang bila koneksi putus/timeout: berkas
         sudah di Drive, jadi catatan tidak boleh hilang hanya karena
         satu panggilan simpan gagal di tengah jalan. id yang sama
         membuat pengulangan aman (upsert). Penolakan server tidak
         diulang. */
      let saved = null, galatSimpan = null;
      for (let percobaan = 1; percobaan <= 3 && !saved; percobaan++) {
        try { saved = (await api("save", { collection: col, record: record })).record || record; }
        catch (e) {
          galatSimpan = e;
          if (e && e.dariServer) break;
          if (percobaan < 3) await new Promise(r => setTimeout(r, percobaan * 2000));
        }
      }
      if (!saved) throw galatSimpan || new Error("Informasi belum tersimpan. Tekan Simpan Informasi lagi.");
      if (berkas) {
        /* Baca balik segar (tanpa cache daftar admin): pastikan tautan
           berkas benar-benar tercatat agar tombol Unduh tampil untuk
           publik, bukan hanya terunggah. */
        let infoCek = null;
        for (let percobaan = 1; percobaan <= 2 && !infoCek; percobaan++) {
          const cek = pengumumanTampil(await fetchList(col, "", "", "", 500, true))
            .find(r => r.id === (saved.id || idSiap));
          const hasil = cek ? parseInfoTerbaru(cek) : null;
          if (hasil && hasil.berkas && hasil.berkas.url === berkas.url) infoCek = hasil;
          else if (percobaan < 2) await new Promise(r => setTimeout(r, 2000));
        }
        if (!infoCek)
          throw new Error("Berkas sudah terarsip di Drive, tetapi tautannya belum tercatat. Tekan Simpan Informasi lagi.");
      }
      state.editId[col] = ""; toast("Informasi terbaru tersimpan" + (berkas ? " dan berkasnya terarsip di Drive." : "."));
      renderDashView("pengumuman");
    } catch (err) { toast(err.message, true); btn.disabled = false; btn.textContent = "Simpan Informasi"; }
  });
}
/* Data penerima */
async function viewPenerima(main) {
  const col = "penerima", editable = canEdit(col);
  const rows = await fetchList(col);
  const edit = rows.find(r => r.id === state.editId[col]) || {};
  main.innerHTML = readOnlyNotice(col) +
    (editable
      ? '<section class="card"><h2 class="section-title">' + (edit.id ? "Edit" : "Tambah") + ' Penerima</h2>' +
        '<p class="muted small">Data ini dipakai untuk mengisi otomatis nama, jabatan, dan instansi saat distribusi surat.</p>' +
        '<form id="penForm"><div class="form-grid">' +
        '<label>Nama<input name="nama" required value="' + esc(edit.nama || "") + '"></label>' +
        '<label>Jabatan<input name="jabatan" value="' + esc(edit.jabatan || "") + '"></label>' +
        '<label>Instansi<input name="instansi" list="unitListPen" value="' + esc(edit.instansi || "") + '" placeholder="Pilih fakultas/unit atau ketik manual"></label>' +
        '<label>Keterangan<input name="keterangan" value="' + esc(edit.keterangan || "") + '"></label>' +
        '</div><datalist id="unitListPen">' + FAKULTAS.concat(UNIT).map(u => '<option value="' + esc(u) + '">').join("") + "</datalist>" +
        '<div class="form-actions"><button class="btn btn-primary" type="submit">Simpan Penerima</button>' +
        (edit.id ? '<button class="btn btn-outline" type="button" id="penBatal">Batal edit</button>' : "") + "</div></form></section>"
      : "") +
    '<section class="card"><div class="section-head"><h2 class="section-title">Setingan Data Penerima</h2>' +
    '<div class="controls"><label class="grow">Cari<input type="search" id="penCari" placeholder="Nama, jabatan, instansi…"></label></div></div>' +
    '<div id="penList" class="table-wrap"></div></section>';
  const render = () => {
    const cari = ($("#penCari").value || "").toLowerCase();
    const list = (state.cache[col] || []).filter(r => !cari || Object.values(r).join(" ").toLowerCase().includes(cari));
    $("#penList").innerHTML = list.length
      ? "<table><thead><tr><th>Nama</th><th>Jabatan</th><th>Instansi</th><th>Keterangan</th>" + (editable ? "<th>Aksi</th>" : "") + "</tr></thead><tbody>" +
        list.map(r => "<tr><td>" + esc(r.nama) + "</td><td>" + esc(r.jabatan || "-") + "</td><td>" + esc(r.instansi || "-") + "</td><td>" + esc(r.keterangan || "-") + "</td>" +
          (editable ? '<td><div class="row-actions"><button class="btn btn-outline btn-sm" data-edit="' + esc(r.id) + '">Edit</button><button class="btn btn-danger btn-sm" data-del="' + esc(r.id) + '">Hapus</button></div></td>' : "") + "</tr>").join("") + "</tbody></table>"
      : '<div class="empty">Belum ada data penerima.</div>';
    $$("#penList [data-edit]").forEach(b => b.addEventListener("click", () => { state.editId[col] = b.dataset.edit; renderDashView("penerima"); }));
    $$("#penList [data-del]").forEach(b => b.addEventListener("click", () =>
      confirmDelete("penerima " + ((list.find(x => x.id === b.dataset.del) || {}).nama || ""), async () => {
        try { await api("delete", { collection: col, id: b.dataset.del }); toast("Penerima dihapus."); renderDashView("penerima"); }
        catch (e) { toast(e.message, true); }
      })));
  };
  $("#penCari").addEventListener("input", render);
  render();
  if (!editable) return;
  const batal = $("#penBatal"); if (batal) batal.addEventListener("click", () => { state.editId[col] = ""; renderDashView("penerima"); });
  $("#penForm").addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      await api("save", { collection: col, record: { id: edit.id || "", nama: fd.get("nama"), jabatan: fd.get("jabatan"), instansi: fd.get("instansi"), keterangan: fd.get("keterangan") } });
      state.editId[col] = ""; toast("Data penerima tersimpan."); renderDashView("penerima");
    } catch (err) { toast(err.message, true); }
  });
}

/* Foto hero landing: KHUSUS Super Admin (menu disembunyikan untuk peran
   lain). Foto diunggah ke folder Drive pusat (kategori foto_hero,
   folder bersama anyone-with-link sehingga tampil publik), daftarnya
   disimpan sebagai JSON di pengaturan.fotoHero sekaligus record
   pengumuman khusus agar backend lama pun menampilkannya di landing.
   Setelah simpan dibaca balik; kegagalan dilaporkan jujur. */
async function viewFotoHero(main) {
  if (state.role !== "super_admin") {
    main.innerHTML = '<section class="card"><h2 class="section-title">Foto Hero</h2>' +
      '<div class="notice warn">Menu ini khusus Super Admin. Peran Anda (' +
      esc(state.namaRole || ROLES[state.role] || "") + ") tidak dapat mengubah foto hero landing page.</div></section>";
    return;
  }
  let peng = { judul: CFG.JUDUL || "", subjudul: CFG.SUBJUDUL || "", fotoHero: "[]", fotoInformasi: "" };
  try { const rows = await fetchList("pengaturan"); if (rows[0]) peng = rows[0]; } catch (e) { /* pakai config */ }
  let daftar = parseFotoHero(peng.fotoHero);
  let fotoInfo = parseFotoInformasi(peng.fotoInformasi);
  if (!daftar.length || !fotoInfo) {
    try {
      const rowsPeng = await fetchList("pengumuman");
      if (!daftar.length) daftar = fotoHeroDariPengumuman(rowsPeng);
      if (!fotoInfo) fotoInfo = fotoInformasiDariPengumuman(rowsPeng);
    } catch (e) { /* abaikan */ }
  }
  const gambar = pesan => {
    main.innerHTML =
      '<section class="card"><h2 class="section-title">Foto Hero Landing Page</h2>' +
      '<p class="muted">Khusus <strong>Super Admin</strong>. Unggah beberapa foto (maks. 8, tiap foto maks. sekitar 10 MB); ' +
      "foto tampil bergantian di halaman depan dengan animasi push (geser). Yang tampil hanya foto unggahan admin; bila daftar kosong, tidak ada foto hero yang tampil. " +
      "Foto tersimpan di folder Drive pusat.</p>" +
      (pesan ? '<div class="notice warn">' + esc(pesan) + "</div>" : "") +
      '<div class="stack"><label>Upload foto baru (boleh pilih beberapa sekaligus; foto besar otomatis dikompres agar cepat)' +
      '<input type="file" id="fotoHeroFile" accept="image/*" multiple></label>' +
      '<div class="form-actions"><button class="btn btn-green" type="button" id="btnUploadFotoHero">Upload &amp; Simpan</button></div>' +
      '<div id="fotoHeroProgres" aria-live="polite"></div></div>' +
      (daftar.length
        ? '<div class="foto-hero-grid">' + daftar.map((f, i) =>
            '<figure class="foto-hero-item"><img loading="lazy" src="' + esc(urlFotoHero(f.url)) + '" alt="">' +
            '<label>Keterangan<input data-foto-ket="' + i + '" value="' + esc(f.keterangan) + '" placeholder="Keterangan foto"></label>' +
            '<div class="form-actions">' +
            '<button class="btn btn-outline btn-sm" type="button" data-foto-naik="' + i + '"' + (i === 0 ? " disabled" : "") + ">↑</button>" +
            '<button class="btn btn-outline btn-sm" type="button" data-foto-turun="' + i + '"' + (i === daftar.length - 1 ? " disabled" : "") + ">↓</button>" +
            '<button class="btn btn-outline btn-sm" type="button" data-foto-hapus="' + i + '">Hapus</button>' +
            "</div></figure>").join("") + "</div>" +
          '<div class="form-actions"><button class="btn btn-primary" type="button" id="btnSimpanFotoHero">Simpan Urutan &amp; Keterangan</button></div>'
        : '<p class="empty">Belum ada foto unggahan; halaman depan tidak menampilkan foto hero.</p>') +
      "</section>" +
      '<section class="card"><h2 class="section-title">Foto Informasi Landing Page</h2>' +
      '<p class="muted">Khusus <strong>Super Admin</strong>. Ini foto besar di bawah hero, di atas footer ' +
      "(seksi Perbandingan Antar Tahun) — berbeda dari Foto Hero di atas. Satu foto utama; unggah foto baru untuk menggantinya, " +
      "keterangannya dapat diubah, dan Hapus menghilangkan foto dari halaman depan (tanpa foto bawaan). Foto besar otomatis dikompres agar cepat.</p>" +
      (fotoInfo
        ? '<figure class="foto-hero-item"><img loading="lazy" src="' +
          esc(urlFotoHero(fotoInfo.url)) + '" alt="">' +
          '<figcaption class="muted small">Foto unggahan yang tampil sekarang.</figcaption></figure>'
        : '<p class="empty">Belum ada foto informasi unggahan; halaman depan tidak menampilkan foto informasi.</p>') +
      '<div class="stack"><label>Keterangan foto<input id="fotoInfoKet" value="' +
      esc(fotoInfo ? fotoInfo.keterangan : "") + '" placeholder="Keterangan foto informasi"></label>' +
      '<label>Ganti foto (pilih satu foto)<input type="file" id="fotoInfoFile" accept="image/*"></label>' +
      '<div class="form-actions"><button class="btn btn-green" type="button" id="btnUploadFotoInfo">Upload &amp; Ganti</button>' +
      '<button class="btn btn-primary" type="button" id="btnSimpanFotoInfo">Simpan Keterangan</button>' +
      (fotoInfo ? '<button class="btn btn-outline" type="button" id="btnHapusFotoInfo">Hapus Foto</button>' : "") +
      '</div><div id="fotoInfoProgres" aria-live="polite"></div></div></section>';
    const bacaKeterangan = () => $$("[data-foto-ket]", main).forEach(inp => {
      const i = Number(inp.dataset.fotoKet); if (daftar[i]) daftar[i].keterangan = inp.value.trim();
    });
    const simpan = async () => {
      bacaKeterangan();
      /* Simpan ke dua tempat: pengaturan.fotoHero (backend baru) dan
         record pengumuman khusus (backend lama, yang publicData-nya
         mengirim pengumuman aktif ke landing). Cukup satu yang
         terbukti tersimpan agar foto tampil. */
      const hasilSimpan = await Promise.allSettled([
        api("save", { collection: "pengaturan", record: { id: "utama",
          judul: peng.judul || CFG.JUDUL || "", subjudul: peng.subjudul || CFG.SUBJUDUL || "",
          fotoHero: JSON.stringify(daftar),
          fotoInformasi: fotoInfo ? JSON.stringify(fotoInfo) : "" } }),
        api("save", { collection: "pengumuman", record: { id: "foto-hero-landing",
          judul: PENANDA_FOTO_HERO, isi: JSON.stringify(daftar),
          tanggal: hariIni(), aktif: true } })
      ]);
      let tersimpan = [];
      try { tersimpan = fotoHeroDariPengumuman(await fetchList("pengumuman")); } catch (e) { /* cek pengaturan */ }
      if (JSON.stringify(tersimpan) !== JSON.stringify(daftar)) {
        try {
          const rows = await fetchList("pengaturan");
          tersimpan = parseFotoHero(rows[0] && rows[0].fotoHero);
        } catch (e) { /* tetap gagal di bawah */ }
      }
      if (JSON.stringify(tersimpan) !== JSON.stringify(daftar)) {
        const sebab = hasilSimpan.filter(h => h.status === "rejected")
          .map(h => h.reason && h.reason.message).filter(Boolean).join("; ");
        throw new Error("Daftar foto belum tersimpan di server" + (sebab ? " (" + sebab + ")" : "") +
          ". Foto yang terunggah sudah ada di Drive; tekan Simpan lagi atau coba lagi sebentar.");
      }
      peng.fotoHero = JSON.stringify(daftar);
      if (state.publik && state.publik.pengaturan) state.publik.pengaturan.fotoHero = daftar;
      renderHeroFoto(daftar);
    };
    const berkasGagal = {}; // nama -> File, untuk tombol coba lagi
    const unggahSatu = async (file, baris) => {
      const status = baris.querySelector(".upload-status");
      const bar = baris.querySelector(".upload-bar span");
      const setStatus = (teks, persen) => {
        status.textContent = teks;
        if (bar && persen != null) bar.style.width = persen + "%";
      };
      if (!berkasGambar(file)) throw new Error("bukan berkas gambar");
      if (file.size > 25 * 1024 * 1024) throw new Error("lebih dari 25 MB");
      setStatus("Mengompres " + formatUkuranSingkat(file.size) + "…", 5);
      const kompres = await kompresFotoHero(file);
      setStatus("Mengunggah " + formatUkuranSingkat(kompres.ukuranAkhir) +
        (kompres.ukuranAkhir < kompres.ukuranAwal
          ? " (dari " + formatUkuranSingkat(kompres.ukuranAwal) + ")" : "") + "… 0%", 10);
      const up = await uploadFile(kompres.file, "foto_hero", persen =>
        setStatus("Mengunggah… " + persen + "%", 10 + Math.round(persen * 0.85)));
      daftar.push({ url: up.url, keterangan: file.name.replace(/\.[^.]+$/, "") });
      setStatus("Terunggah ✓ — menyimpan daftar…", 97);
      return up;
    };
    const jalankanUpload = async files => {
      const wadah = $("#fotoHeroProgres");
      wadah.innerHTML = files.map((f, i) =>
        '<div class="upload-baris" data-upload="' + i + '"><span class="upload-nama">' + esc(f.name) +
        '</span><span class="upload-bar"><span></span></span>' +
        '<span class="upload-status muted small">Menunggu…</span></div>').join("");
      const baris = $$("[data-upload]", wadah);
      const gagal = [];
      let berikut = 0;
      /* Berurutan satu per satu: Apps Script mudah memutus koneksi
         bila beberapa upload besar berjalan bersamaan. */
      const pekerja = async () => {
        while (berikut < files.length) {
          const i = berikut++;
          try { await unggahSatu(files[i], baris[i]); }
          catch (err) {
            gagal.push(files[i]);
            berkasGagal[files[i].name] = files[i];
            baris[i].querySelector(".upload-status").innerHTML =
              '<span class="upload-gagal">Gagal: ' + esc(err.message) + "</span> " +
              '<button type="button" class="btn btn-outline btn-sm" data-coba-lagi="' +
              esc(files[i].name) + '">Coba lagi</button>';
            const b = baris[i].querySelector("[data-coba-lagi]");
            if (b) b.addEventListener("click", async () => {
              b.disabled = true;
              await jalankanUpload([berkasGagal[files[i].name]]);
            });
          }
        }
      };
      await pekerja();
      if (daftar.length && files.length > gagal.length) {
        try {
          await simpan();
          $$(".upload-status", wadah).forEach(el => {
            if (/Terunggah/.test(el.textContent)) el.textContent = "Tersimpan & tampil di landing page ✓";
          });
          toast("Foto hero tersimpan dan tampil di landing page.");
          setTimeout(() => gambar(""), 1200);
          return;
        } catch (err) { gambar(err.message); return; }
      }
      if (gagal.length) toast(gagal.length + " foto gagal diunggah; tekan Coba lagi pada foto tersebut.", true);
    };
    $("#btnUploadFotoHero").addEventListener("click", async e => {
      const files = Array.from($("#fotoHeroFile").files || []);
      if (!files.length) { toast("Pilih foto terlebih dahulu.", true); return; }
      if (daftar.length + files.length > 8) { toast("Maksimal 8 foto hero.", true); return; }
      const btn = e.target; btn.disabled = true; btn.textContent = "Mengunggah…";
      try { await jalankanUpload(files); }
      finally { btn.disabled = false; btn.textContent = "Upload & Simpan"; }
    });
    const btnSimpan = $("#btnSimpanFotoHero");
    if (btnSimpan) btnSimpan.addEventListener("click", async e => {
      e.target.disabled = true;
      try { await simpan(); toast("Urutan dan keterangan foto hero tersimpan."); gambar(""); }
      catch (err) { gambar(err.message); }
    });
    $$("[data-foto-hapus]", main).forEach(b => b.addEventListener("click", async () => {
      bacaKeterangan(); daftar.splice(Number(b.dataset.fotoHapus), 1);
      try { await simpan(); toast("Foto dihapus dari landing page."); gambar(""); }
      catch (err) { gambar(err.message); }
    }));
    const geser = (i, d) => { bacaKeterangan();
      const t = daftar[i]; daftar[i] = daftar[i + d]; daftar[i + d] = t; gambar(""); };
    $$("[data-foto-naik]", main).forEach(b => b.addEventListener("click", () => geser(Number(b.dataset.fotoNaik), -1)));
    $$("[data-foto-turun]", main).forEach(b => b.addEventListener("click", () => geser(Number(b.dataset.fotoTurun), 1)));
    /* --- Foto Informasi: satu foto, simpan dua jalur seperti hero --- */
    const simpanInfo = async () => {
      const hasilSimpan = await Promise.allSettled([
        api("save", { collection: "pengaturan", record: { id: "utama",
          judul: peng.judul || CFG.JUDUL || "", subjudul: peng.subjudul || CFG.SUBJUDUL || "",
          fotoHero: JSON.stringify(daftar),
          fotoInformasi: fotoInfo ? JSON.stringify(fotoInfo) : "" } }),
        api("save", { collection: "pengumuman", record: { id: "foto-informasi-landing",
          judul: PENANDA_FOTO_INFORMASI, isi: fotoInfo ? JSON.stringify(fotoInfo) : "",
          tanggal: hariIni(), aktif: true } })
      ]);
      let tersimpan = null;
      try { tersimpan = fotoInformasiDariPengumuman(await fetchList("pengumuman")); } catch (e) { /* cek pengaturan */ }
      if (JSON.stringify(tersimpan || null) !== JSON.stringify(fotoInfo || null)) {
        try {
          const rows = await fetchList("pengaturan");
          tersimpan = parseFotoInformasi(rows[0] && rows[0].fotoInformasi);
        } catch (e) { /* tetap gagal di bawah */ }
      }
      if (JSON.stringify(tersimpan || null) !== JSON.stringify(fotoInfo || null)) {
        const sebab = hasilSimpan.filter(h => h.status === "rejected")
          .map(h => h.reason && h.reason.message).filter(Boolean).join("; ");
        throw new Error("Foto informasi belum tersimpan di server" + (sebab ? " (" + sebab + ")" : "") +
          ". Foto yang terunggah sudah ada di Drive; tekan Upload & Ganti lagi atau coba lagi sebentar.");
      }
      peng.fotoInformasi = fotoInfo ? JSON.stringify(fotoInfo) : "";
      if (state.publik && state.publik.pengaturan) state.publik.pengaturan.fotoInformasi = fotoInfo;
      renderInfoFoto(fotoInfo);
    };
    let berkasInfoGagal = null;
    const unggahInfo = async file => {
      const wadah = $("#fotoInfoProgres");
      wadah.innerHTML = '<div class="upload-baris"><span class="upload-nama">' + esc(file.name) +
        '</span><span class="upload-bar"><span></span></span>' +
        '<span class="upload-status muted small">Menunggu…</span></div>';
      const status = wadah.querySelector(".upload-status");
      const bar = wadah.querySelector(".upload-bar span");
      const setStatus = (teks, persen) => { status.textContent = teks; if (bar && persen != null) bar.style.width = persen + "%"; };
      try {
        if (!berkasGambar(file)) throw new Error("bukan berkas gambar");
        if (file.size > 25 * 1024 * 1024) throw new Error("lebih dari 25 MB");
        setStatus("Mengompres " + formatUkuranSingkat(file.size) + "…", 5);
        const kompres = await kompresFotoHero(file);
        setStatus("Mengunggah " + formatUkuranSingkat(kompres.ukuranAkhir) +
          (kompres.ukuranAkhir < kompres.ukuranAwal
            ? " (dari " + formatUkuranSingkat(kompres.ukuranAwal) + ")" : "") + "… 0%", 10);
        const up = await uploadFile(kompres.file, "foto_hero", persen =>
          setStatus("Mengunggah… " + persen + "%", 10 + Math.round(persen * 0.85)));
        const ket = $("#fotoInfoKet").value.trim();
        fotoInfo = { url: up.url, keterangan: ket };
        setStatus("Terunggah ✓ — menyimpan…", 97);
        await simpanInfo();
        setStatus("Tersimpan & tampil di landing page ✓", 100);
        toast("Foto informasi tersimpan dan tampil di landing page.");
        setTimeout(() => gambar(""), 1200);
      } catch (err) {
        berkasInfoGagal = file;
        status.innerHTML = '<span class="upload-gagal">Gagal: ' + esc(err.message) + "</span> " +
          '<button type="button" class="btn btn-outline btn-sm" id="btnCobaLagiFotoInfo">Coba lagi</button>';
        const b = $("#btnCobaLagiFotoInfo");
        if (b) b.addEventListener("click", () => unggahInfo(berkasInfoGagal));
      }
    };
    $("#btnUploadFotoInfo").addEventListener("click", async e => {
      const file = ($("#fotoInfoFile").files || [])[0];
      if (!file) { toast("Pilih foto terlebih dahulu.", true); return; }
      const btn = e.target; btn.disabled = true; btn.textContent = "Mengunggah…";
      try { await unggahInfo(file); }
      finally { btn.disabled = false; btn.textContent = "Upload & Ganti"; }
    });
    $("#btnSimpanFotoInfo").addEventListener("click", async e => {
      if (!fotoInfo) { toast("Upload foto informasi terlebih dahulu.", true); return; }
      const ket = $("#fotoInfoKet").value.trim();
      fotoInfo = { url: fotoInfo.url, keterangan: ket };
      e.target.disabled = true;
      try { await simpanInfo(); toast("Keterangan foto informasi tersimpan."); gambar(""); }
      catch (err) { gambar(err.message); }
    });
    const btnHapusInfo = $("#btnHapusFotoInfo");
    if (btnHapusInfo) btnHapusInfo.addEventListener("click", async () => {
      fotoInfo = null;
      try { await simpanInfo(); toast("Foto informasi dihapus; tidak ada foto informasi yang tampil."); gambar(""); }
      catch (err) { gambar(err.message); }
    });
  };
  gambar("");
}

/* Pengaturan instansi */
async function viewPengaturan(main) {
  const editable = canEdit("pengaturan");
  let peng = { judul: CFG.JUDUL || "", subjudul: CFG.SUBJUDUL || "" };
  try {
    const rows = await fetchList("pengaturan");
    if (rows[0]) peng = rows[0];
  } catch (e) { /* pakai config */ }
  main.innerHTML = readOnlyNotice("pengaturan") +
    '<section class="card"><h2 class="section-title">Pengaturan Instansi</h2>' +
    '<p class="muted">Judul dan subjudul tampil di halaman depan TataSurat ' + esc(NAMA_INSTANSI) + ".</p>" +
    '<form id="setForm"><div class="stack">' +
    '<label>Judul<input name="judul" required value="' + esc(peng.judul || "") + '" ' + (editable ? "" : "disabled") + "></label>" +
    '<label>Subjudul<textarea name="subjudul" ' + (editable ? "" : "disabled") + ">" + esc(peng.subjudul || "") + "</textarea></label>" +
    "</div>" + (editable ? '<div class="form-actions"><button class="btn btn-primary" type="submit">Simpan Pengaturan</button></div>' : "") + "</form>" +
    '<hr><h3>Koneksi Backend</h3><p class="muted">' +
    (DEMO ? "Mode Demo — API_URL di config.js masih kosong. Isi dengan URL Web App Apps Script untuk menghubungkan data asli."
          : "Terhubung ke Apps Script: <code>" + esc(API_URL) + "</code>") + "</p>" +
    '<button class="btn btn-outline" id="btnPing" type="button">Uji Koneksi (ping)</button> <span id="pingHasil" class="muted"></span></section>';
  $("#btnPing").addEventListener("click", async () => {
    $("#pingHasil").textContent = "Menghubungi…";
    try { const d = await api("ping", {}); $("#pingHasil").textContent = "OK — " + (d.nama || "server") + ", " + waktuIndo(d.waktu); }
    catch (e) { $("#pingHasil").textContent = "Gagal: " + e.message; }
  });
  const form = $("#setForm");
  if (form && editable) form.addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const record = { id: "utama", judul: fd.get("judul"), subjudul: fd.get("subjudul") };
      /* Super Admin ikut mengirim fotoHero agar tidak terhapus; peran
         lain tidak mengirimnya (backend mempertahankan nilai lama dan
         menolak perubahan fotoHero dari peran selain Super Admin). */
      if (state.role === "super_admin") {
        record.fotoHero = JSON.stringify(parseFotoHero(peng.fotoHero));
        const fi = parseFotoInformasi(peng.fotoInformasi);
        record.fotoInformasi = fi ? JSON.stringify(fi) : "";
      }
      await api("save", { collection: "pengaturan", record: record });
      toast("Pengaturan tersimpan.");
    } catch (err) { toast(err.message, true); }
  });
}
function logout(showMsg) {
  state.token = ""; state.role = ""; state.namaRole = ""; state.suratDistribusiAktif = null;
  state.cache = {}; cacheListAdmin.clear();
  hapusSesiTersimpan();
  if (showMsg !== false) toast("Anda telah logout.");
  showLanding();
}


/* ---------- App Workspace: beranda + modul/tab terpisah ---------- */
const PETA_TARGET_VIEW = { top: "beranda", heroSection: "beranda", galeri: "beranda",
  "rekap-tahunan": "beranda", pengumuman: "beranda", "agenda-terdekat": "beranda",
  "perbandingan-tahun": "beranda", informasi: "beranda", "statistik-kategori": "beranda", riwayat: "riwayat", "distribusi-publik": "distribusi",
  "arsip-sk": "arsip-sk", agenda: "agenda" };
const JUDUL_VIEW = { beranda: "Beranda", riwayat: "Riwayat Surat",
  distribusi: "Distribusi Surat", "arsip-sk": "Arsip SK", agenda: "Kalender Agenda" };
let viewAktif = "beranda";
function tampilkanTampilan(view, targetId, tanpaHash) {
  if (!JUDUL_VIEW[view]) view = "beranda";
  viewAktif = view;
  $$("#landing .view[data-view]").forEach(v => { v.hidden = v.dataset.view !== view; });
  document.body.classList.remove("menu-terbuka");
  const btnMenu = $("#btnMenuBawah");
  if (btnMenu) btnMenu.setAttribute("aria-expanded", "false");
  const judul = $("#judulHalamanAktif");
  if (judul) judul.textContent = JUDUL_VIEW[view];
  const hashAktif = "#" + (targetId || (view === "beranda" ? "top" :
    view === "distribusi" ? "distribusi-publik" : view));
  $$("#topNav a").forEach(a => {
    const aktif = a.getAttribute("href") === hashAktif ||
      (!targetId && a.dataset.targetView === view && a.getAttribute("href") ===
        (view === "beranda" ? "#top" : hashAktif));
    a.classList.toggle("active", aktif);
    if (aktif) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  const petaBawah = { beranda: "top", riwayat: "riwayat", distribusi: "riwayat",
    "arsip-sk": "riwayat", agenda: "agenda" };
  $$("#landingBottomNav [data-bottom-nav]").forEach(a => {
    const aktif = targetId === "galeri" ? a.dataset.bottomNav === "galeri"
      : a.dataset.bottomNav === petaBawah[view];
    a.classList.toggle("active", aktif);
    if (aktif) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  if (!tanpaHash && location.hash !== hashAktif) {
    try { history.pushState(null, "", hashAktif); } catch (e) { location.hash = hashAktif; }
  }
  requestAnimationFrame(() => {
    const el = targetId && targetId !== "top" ? document.getElementById(targetId) : null;
    if (el && view === "beranda") el.scrollIntoView({ behavior: "smooth", block: "start" });
    else window.scrollTo({ top: 0, behavior: "smooth" });
  });
}
function tampilkanTampilanUntukTarget(target) {
  const id = String(target || "").replace(/^#/, "") || "top";
  tampilkanTampilan(PETA_TARGET_VIEW[id] || "beranda", id === "top" ? "" : id);
}
function pasangWorkspace() {
  document.addEventListener("click", e => {
    const a = e.target.closest ? e.target.closest('#landing a[href^="#"]') : null;
    if (!a) return;
    const id = (a.getAttribute("href") || "").slice(1);
    if (!(id in PETA_TARGET_VIEW)) return;
    e.preventDefault();
    tampilkanTampilan(PETA_TARGET_VIEW[id], id === "top" ? "" : id);
  });
  window.addEventListener("hashchange", () => {
    if (!$("#landing") || $("#landing").hidden) return;
    const id = location.hash.slice(1);
    if (id in PETA_TARGET_VIEW) tampilkanTampilan(PETA_TARGET_VIEW[id], id === "top" ? "" : id, true);
  });
  const btnMenu = $("#btnMenuBawah");
  if (btnMenu) btnMenu.addEventListener("click", () => {
    const terbuka = document.body.classList.toggle("menu-terbuka");
    btnMenu.setAttribute("aria-expanded", terbuka ? "true" : "false");
  });
  /* Filter ponsel: tombol Filter membuka bottom sheet; desktop sebaris. */
  $$("[data-filter-bar]").forEach(bar => {
    const buka = bar.querySelector("[data-buka-filter]");
    if (buka) buka.addEventListener("click", () => {
      const terbuka = bar.classList.toggle("filter-terbuka");
      buka.setAttribute("aria-expanded", terbuka ? "true" : "false");
    });
    bar.querySelectorAll("[data-tutup-filter]").forEach(b =>
      b.addEventListener("click", () => {
        bar.classList.remove("filter-terbuka");
        if (buka) buka.setAttribute("aria-expanded", "false");
      }));
  });
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    document.body.classList.remove("menu-terbuka");
    $$("[data-filter-bar].filter-terbuka").forEach(b => b.classList.remove("filter-terbuka"));
  });
  const formCari = $("#pencarianGlobal");
  if (formCari) formCari.addEventListener("submit", e => {
    e.preventDefault();
    const kata = ($("#cariGlobal").value || "").trim();
    const keSk = /\bsk\b|keputusan/i.test(kata);
    if (keSk) {
      $("#skCari").value = kata.replace(/\bsk\b/i, "").trim();
      state.halaman.sk = 1; state.skTerbuka = ""; renderSkPublik();
      tampilkanTampilan("arsip-sk", "arsip-sk");
    } else {
      $("#riwayatCari").value = kata;
      state.halaman.riwayat = 1; renderRiwayat();
      tampilkanTampilan("riwayat", "riwayat");
    }
  });
  const awal = location.hash.slice(1);
  if (awal in PETA_TARGET_VIEW) tampilkanTampilan(PETA_TARGET_VIEW[awal], awal === "top" ? "" : awal, true);
  else tampilkanTampilan("beranda", "", true);
}

/* ---------- Inisialisasi ---------- */
function init() {
  $("#demoBanner").hidden = !DEMO;
  /* Nama instansi header persis TataSurat asli. */
  $("#brandInstansi").textContent = NAMA_INSTANSI;
  $("#brandJudul").textContent = "Sub Bagian Umum dan Rumah Tangga";
  $("#heroJudul").textContent = CFG.JUDUL || "Manajemen Tata Persuratan dan Agenda Kegiatan";
  $("#heroSubjudul").textContent = CFG.SUBJUDUL || "";
  const linkAgenda = $("#linkAgenda"); if (linkAgenda) linkAgenda.href = CFG.LINK_AGENDA || "https://agendaumum07.vercel.app/";
  /* Bawaan: tahun berjalan menurut tanggal hari ini (otomatis berganti
     1 Januari), bulan berjalan di dalamnya. */
  /* Angka bulan terakhir yang diketahui tampil seketika dari cache,
     sebelum data segar tiba dari server. */
  if (!DEMO) { muatCacheRingkasan(false); muatCacheKategori(); terapkanSnapshotAwal(); muatCacheAgenda(); }
  isiPemilihTahun();
  isiDropdownBulan();
  $("#riwayatBulan").value = bulanBawaanTahun(state.tahunTerpilih);
  $("#distribusiBulan").value = bulanBawaanTahun(state.tahunTerpilih);
  renderQuick(); renderCalendar(); renderGaleri(); renderAgendaSemua(); renderStatistikTahun(); renderRekapPublik(); renderStatistikKategori(); renderPengumumanPublik();
  const selKategoriRiwayat = $("#riwayatKategori");
  if (selKategoriRiwayat) selKategoriRiwayat.innerHTML = opsiKategoriHtml(state.riwayatKategori);
  pasangNotifikasi();
  pasangStatistikKategoriToggle();
  /* Foto unggahan terakhir dari cache perangkat tampil seketika;
     tanpa cache tidak ada foto bawaan yang muncul sekilas. */
  const cacheFoto = bacaCacheFotoLanding();
  renderHeroFoto(cacheFoto.hero || []);
  renderInfoFoto(cacheFoto.info || null);
  /* Pemilih tahun global (hero, Rekap Tahunan, dashboard Ringkasan/Rekap):
     satu pilihan berlaku untuk statistik, galeri, riwayat, distribusi,
     SK, dan rekap. Di dashboard, tampilan aktif dimuat ulang. */
  document.addEventListener("change", e => {
    const sel = e.target.closest ? e.target.closest("[data-tahun-select]") : null;
    if (!sel) return;
    if (!$("#dashboard").hidden) {
      gantiTahun(sel.value, { tanpaMuat: true });
      renderDashView(state.dashView || "ringkasan");
    } else {
      gantiTahun(sel.value);
    }
  });
  /* Rekap Tahunan landing publik hanya untuk dilihat: tanpa Cetak/Unduh.
     Cetak Rekap & Unduh CSV hanya di dashboard admin (renderRekapDashboard). */
  /* Navigasi responsif: menu atas sejajar ke samping satu baris
     melebar ke kanan (bisa digeser menyamping) di ponsel & tablet,
     tetap di atas di bawah header; tombol Menu nav bawah menggulir
     ke atas. Penanda aktif menu atas + nav bawah mengikuti seksi. */
  const topNav = $("#topNav"), btnMenuBawah = $("#btnMenuBawah");
  const tautanAtas = $$("#topNav a");
  const tandaiAtas = (hash) => tautanAtas.forEach(a => {
    const aktif = a.getAttribute("href") === hash;
    a.classList.toggle("active", aktif);
    if (aktif) {
      a.setAttribute("aria-current", "page");
      /* tanpa gulir paksa: sidebar/sheet tetap stabil */
    } else a.removeAttribute("aria-current");
  });
  tautanAtas.forEach(a => a.addEventListener("click", () => tandaiAtas(a.getAttribute("href"))));
  /* Tombol Menu nav bawah membuka sheet menu (pasangWorkspace). */
  const navBawah = $$("#landingBottomNav [data-bottom-nav]");
  if (navBawah.length && window.IntersectionObserver) {
    const tandaiAktif = (id) => navBawah.forEach(a => {
      const aktif = a.dataset.bottomNav === id;
      a.classList.toggle("active", aktif);
      if (aktif) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    navBawah.forEach(a => a.addEventListener("click", () => tandaiAktif(a.dataset.bottomNav)));
    const petaSeksi = { heroSection: "top", galeri: "galeri", riwayat: "riwayat",
      "distribusi-publik": "riwayat", agenda: "agenda" };
    const petaAtas = { heroSection: "#top", galeri: "#galeri", riwayat: "#riwayat",
      "distribusi-publik": "#distribusi-publik", agenda: "#agenda",
      "rekap-tahunan": "#rekap-tahunan", "arsip-sk": "#arsip-sk",
      pengumuman: "#pengumuman", "perbandingan-tahun": "#perbandingan-tahun" };
    const pengamatNav = new IntersectionObserver(entri => {
      entri.forEach(e => {
        if (!e.isIntersecting) return;
        if (petaSeksi[e.target.id]) tandaiAktif(petaSeksi[e.target.id]);
        if (petaAtas[e.target.id]) tandaiAtas(petaAtas[e.target.id]);
      });
    }, { rootMargin: "-30% 0px -55% 0px" });
    ["rekap-tahunan", "arsip-sk", "pengumuman", "perbandingan-tahun"].forEach(id => {
      const el = document.getElementById(id); if (el) pengamatNav.observe(el);
    });
    Object.keys(petaSeksi).forEach(id => { const el = document.getElementById(id); if (el) pengamatNav.observe(el); });
  }
  $("#btnLoginTop").addEventListener("click", showLogin);
  $$("[data-login-info]").forEach(b => b.addEventListener("click", showLogin));
  /* Hangatkan server + prefetch data dashboard sejak tombol login
     disentuh/difokus, sebelum form bahkan terbuka. */
  [$("#btnLoginTop")].concat($$("[data-login-info]")).forEach(b => {
    if (!b) return;
    b.addEventListener("pointerenter", hangatkanDanPrefetchLogin);
    b.addEventListener("focus", hangatkanDanPrefetchLogin);
    b.addEventListener("touchstart", hangatkanDanPrefetchLogin, { passive: true });
  });
  $$("[data-riwayat-tab]").forEach(b => b.addEventListener("click", () => setRiwayatTab(b.dataset.riwayatTab)));
  $("#riwayatBulan").addEventListener("change", () => { state.halaman.riwayat = 1; renderGaleri(); loadPublik(); });
  $("#distribusiBulan").addEventListener("change", () => { state.halaman.distribusi = 1; loadPublik(); });
  const tundaCari = (fn) => { let t = null; return () => { clearTimeout(t); t = setTimeout(fn, 180); }; };
  $("#riwayatCari").addEventListener("input", tundaCari(() => { state.halaman.riwayat = 1; renderRiwayat(); }));
  if (selKategoriRiwayat) selKategoriRiwayat.addEventListener("change", () => setKategoriRiwayat(selKategoriRiwayat.value));
  $("#distribusiCari").addEventListener("input", tundaCari(() => { state.halaman.distribusi = 1; renderDistribusiPublik(); }));
  ["skCari", "skBulan", "skKategori"].forEach(id => $("#" + id).addEventListener("input", tundaCari(() => { state.halaman.sk = 1; state.skTerbuka = ""; renderSkPublik(); })));
  /* Tahun SK adalah saringan lokal Arsip SK (bawaan mengikuti pemilih
     tahun global; "Semua tahun" hanya melonggarkan seksi ini). */
  $("#skTahun").addEventListener("change", () => {
    state.halaman.sk = 1; state.skTerbuka = "";
    if (state.publik) isiDropdownSk(state.publik.arsipSk || []);
    $("#skBulan").value = "";
    renderSkPublik();
  });
  $("#calPrev").addEventListener("click", () => { state.calCursor = new Date(state.calCursor.getFullYear(), state.calCursor.getMonth() - 1, 1); renderCalendar(); });
  $("#calNext").addEventListener("click", () => { state.calCursor = new Date(state.calCursor.getFullYear(), state.calCursor.getMonth() + 1, 1); renderCalendar(); });
  $("#calToday").addEventListener("click", () => { const n = new Date(); state.calCursor = new Date(n.getFullYear(), n.getMonth(), 1); renderCalendar(); });
  const btnRefresh = $("#btnAgendaRefresh");
  if (btnRefresh) btnRefresh.addEventListener("click", async () => {
    btnRefresh.disabled = true; btnRefresh.textContent = "Memperbarui…";
    await loadAgenda(true);
    btnRefresh.disabled = false; btnRefresh.textContent = "Perbarui";
    toast(state.agendaGagal ? "Gagal memperbarui data agenda." : "Data agenda diperbarui.", state.agendaGagal);
  });
  const sheetBackdrop = $("#dashSheetBackdrop"), sheetClose = $("#dashSheetClose");
  if (sheetClose) sheetClose.addEventListener("click", tutupSheetLainnya);
  if (sheetBackdrop) sheetBackdrop.addEventListener("click", e => { if (e.target === sheetBackdrop) tutupSheetLainnya(); });
  const dashMain = $("#dashMain");
  if (dashMain && window.MutationObserver) {
    let melabeli = false;
    new MutationObserver(() => {
      if (melabeli) return;
      melabeli = true;
      labeliTabelDashboard(dashMain);
      setTimeout(() => { melabeli = false; }, 0);
    }).observe(dashMain, { childList: true, subtree: true });
  }
  $("#btnLogout").addEventListener("click", () => logout(true));
  $("#btnKeLanding").addEventListener("click", showLanding);
  /* Gerakan halus ringan: seksi muncul lembut saat digulir (ponsel terasa dinamis). */
  if (window.IntersectionObserver && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const pengamat = new IntersectionObserver(entri => {
      entri.forEach(e => { if (e.isIntersecting) { e.target.classList.add("reveal-visible"); pengamat.unobserve(e.target); } });
    }, { threshold: 0.06 });
    $$("#landing .view > .band").forEach(el => { el.classList.add("reveal-init"); pengamat.observe(el); });
  }
  pasangWorkspace();
  loadPublik();
  loadAgenda(false); /* API agenda terpisah: sejajar, cache tampil dulu */
  if (state.token && state.role) showDashboard();
}
document.addEventListener("DOMContentLoaded", init);

/* ============================================================
   Chat box popup landing page (asisten data TataSurat).
   Menjawab dari data publik yang sudah dimuat frontend/API:
   pencarian surat/distribusi/SK, agenda & aula kosong,
   penggunaan kendaraan, statistik/rekap, pengumuman, layanan.
   Bukan AI eksternal; tidak mengarang di luar data. Surat
   Rahasia tidak dicari/ditampilkan, foto distribusi privat dan
   data admin tidak disentuh, kata sandi tidak pernah diminta.
   ============================================================ */
const chatState = { terbuka: false, menyapa: false, sibuk: false, cacheBulan: {} };
const CHAT_CHIPS = [
  "Agenda kosong besok?",
  "Kendaraan tersedia hari ini?",
  "Statistik tahun ini",
  "Surat masuk terbaru",
  "SK terbaru",
  "Pengumuman terbaru",
  "Cari surat undangan",
  "Cara login admin"
];
function chatEl(id) { return document.getElementById(id); }
function chatGulirBawah() {
  const log = chatEl("chatLog");
  if (log) log.scrollTop = log.scrollHeight;
}
function chatTambah(peran, html) {
  const log = chatEl("chatLog");
  if (!log) return null;
  const div = document.createElement("div");
  div.className = "chat-msg chat-" + peran;
  div.innerHTML = html;
  log.appendChild(div);
  chatGulirBawah();
  return div;
}
function chatTeks(t) { return "<p>" + esc(t) + "</p>"; }
function chatDaftar(items) {
  return '<ul class="chat-list">' + items.map(i => "<li>" + i + "</li>").join("") + "</ul>";
}
function chatTombolKe(label, ke, bulan, kata) {
  return '<button type="button" class="chat-jump" data-chat-ke="' + esc(ke) + '"' +
    (bulan ? ' data-chat-bulan="' + esc(bulan) + '"' : "") +
    (kata ? ' data-chat-kata="' + esc(kata) + '"' : "") + ">" + esc(label) + " ›</button>";
}
function chatBuka(tutup) {
  const panel = chatEl("chatPanel"), fab = chatEl("chatFab");
  if (!panel || !fab) return;
  chatState.terbuka = tutup ? false : !chatState.terbuka;
  panel.hidden = !chatState.terbuka;
  fab.setAttribute("aria-expanded", chatState.terbuka ? "true" : "false");
  fab.classList.toggle("chat-fab-terbuka", chatState.terbuka);
  if (chatState.terbuka) {
    if (!chatState.menyapa) {
      chatState.menyapa = true;
      chatTambah("bot",
        chatTeks("Halo! Saya asisten data TataSurat UIN Ar-Raniry. Tanyakan pencarian surat/SK, agenda atau aula yang kosong, kendaraan yang tersedia, statistik, dan pengumuman — saya jawab dari data yang tampil di situs ini.") +
        '<p class="chat-note">Contoh: “agenda kosong 28 Desember 2026?”, “kendaraan tersedia besok?”, “cari SK pengangkatan”.</p>');
    }
    const inp = chatEl("chatInput");
    if (inp) setTimeout(() => inp.focus(), 60);
    chatGulirBawah();
  } else {
    fab.focus();
  }
}
/* ---------- Pemahaman bahasa santai ---------- */
const CHAT_BULAN = { januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6, juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, jun: 6, jul: 7, agu: 8, ags: 8, sep: 9, okt: 10, nov: 11, des: 12 };
function chatIso(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function chatTanggalPanjang(iso) {
  const d = new Date(iso + "T00:00:00");
  return isNaN(d) ? iso : d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
/* Kenali tanggal dari pertanyaan; hasil {iso} untuk satu hari atau
   {ym} untuk satu bulan, atau null bila tidak disebut. */
function chatParseTanggal(q) {
  const hari = hariIni();
  if (/\bbesok\b/.test(q)) return { iso: isoTambahHari(hari, 1) };
  if (/\blusa\b/.test(q)) return { iso: isoTambahHari(hari, 2) };
  if (/\bkemarin\b/.test(q)) return { iso: isoTambahHari(hari, -1) };
  if (/\bhari ini\b/.test(q)) return { iso: hari };
  let m = q.match(/\b(\d{1,2})[\/\-.](\d{1,2})(?:[\/\-.](\d{2,4}))?\b/);
  if (m) {
    let th = m[3] ? Number(m[3]) : tahunBerjalan();
    if (th < 100) th += 2000;
    const bl = Number(m[2]), tg = Number(m[1]);
    if (bl >= 1 && bl <= 12 && tg >= 1 && tg <= 31)
      return { iso: th + "-" + String(bl).padStart(2, "0") + "-" + String(tg).padStart(2, "0") };
  }
  m = q.match(/\b(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|jan|feb|mar|apr|jun|jul|agu|ags|sep|okt|nov|des)\b(?:\s+(\d{4}))?/);
  if (m) {
    const th = m[3] ? Number(m[3]) : tahunBerjalan();
    return { iso: th + "-" + String(CHAT_BULAN[m[2]]).padStart(2, "0") + "-" + String(Number(m[1])).padStart(2, "0") };
  }
  if (/\bbulan depan\b/.test(q)) {
    const d = new Date(); d.setMonth(d.getMonth() + 1);
    return { ym: d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") };
  }
  if (/\bbulan lalu\b/.test(q)) {
    const d = new Date(); d.setMonth(d.getMonth() - 1);
    return { ym: d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") };
  }
  if (/\bbulan ini\b/.test(q)) return { ym: bulanIni() };
  m = q.match(/\b(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember)\b(?:\s+(\d{4}))?/);
  if (m) {
    const th = m[2] ? Number(m[2]) : state.tahunTerpilih;
    return { ym: th + "-" + String(CHAT_BULAN[m[1]]).padStart(2, "0") };
  }
  return null;
}
function chatNamaAset(item, kunci) {
  if (item == null) return "";
  if (typeof item === "string") return item.trim();
  for (const k of kunci) if (item[k]) return String(item[k]).trim();
  const nilai = Object.keys(item)
    .filter(k => !/id|status|kapasitas|keterangan|catatan/i.test(k) && typeof item[k] === "string" && item[k].trim())
    .map(k => item[k].trim());
  return nilai.slice(0, 2).join(" ");
}
/* ---------- Agenda & aula kosong ---------- */
function chatJawabAgenda(q) {
  if (!state.agenda) return chatTeks(state.agendaGagal
    ? "Data agenda belum dapat dimuat dari sumbernya, jadi saya belum bisa memastikan jadwal kosong. Coba tombol Perbarui di seksi Kalender Agenda."
    : "Data agenda sedang dimuat, tunggu sebentar lalu tanya lagi ya.");
  const tgl = chatParseTanggal(q);
  const ruanganSemua = (state.agenda.ruangan || []).map(r => chatNamaAset(r, ["nama", "namaRuangan", "ruangan", "aula"])).filter(Boolean);
  if (tgl && tgl.ym) {
    const [th, bl] = tgl.ym.split("-").map(Number);
    const jmlHari = new Date(th, bl, 0).getDate();
    const kosong = [], terisi = [];
    for (let t = 1; t <= jmlHari; t++) {
      const iso = tgl.ym + "-" + String(t).padStart(2, "0");
      if (iso < hariIni()) continue;
      (kegiatanPada(iso).length ? terisi : kosong).push(t);
    }
    return chatTeks("Bulan " + namaBulanYm(tgl.ym) + " (mulai hari ini): " + terisi.length + " hari ada kegiatan/booking aula, " +
      kosong.length + " hari kosong tanpa kegiatan tercatat.") +
      (kosong.length ? chatTeks("Tanggal kosong: " + kosong.join(", ") + " " + NAMA_BULAN[bl - 1] + " " + th + ".") : "") +
      '<p class="chat-note">Pemesanan aula dilakukan lewat situs Agenda, Aula &amp; Pinjam Kendaraan.</p>' +
      chatTombolKe("Lihat Kalender Agenda", "agenda");
  }
  const iso = (tgl && tgl.iso) || hariIni();
  const keg = kegiatanPada(iso);
  const libur = HARI_LIBUR[iso];
  let html = chatTeks(chatTanggalPanjang(iso) + (libur ? " adalah hari libur (" + libur + ")." : "."));
  if (!keg.length) {
    html += chatTeks("Agenda kosong — tidak ada kegiatan atau booking aula tercatat pada tanggal ini, jadi aula/ruangan bebas menurut data agenda.");
  } else {
    html += chatTeks("Ada " + keg.length + " kegiatan/booking aula tercatat:");
    html += chatDaftar(keg.slice(0, 8).map(a => {
      const jam = [a.jamMulai, a.jamSelesai].filter(Boolean).join("–");
      return "<strong>" + esc(a.nama) + "</strong>" +
        esc([jam ? jam + " WIB" : "", a.ruangan, a.penyelenggara].filter(Boolean).join(" · ") ? " — " + [jam ? jam + " WIB" : "", a.ruangan, a.penyelenggara].filter(Boolean).join(" · ") : "");
    }));
    if (keg.length > 8) html += '<p class="chat-note">…dan ' + (keg.length - 8) + " kegiatan lain di kalender.</p>";
    if (ruanganSemua.length) {
      const terpakai = new Set(keg.map(a => String(a.ruangan || "").toLowerCase()).filter(Boolean));
      const bebas = ruanganSemua.filter(r => !terpakai.has(r.toLowerCase()));
      html += chatTeks(bebas.length
        ? "Ruangan yang tidak tercatat terpakai hari itu: " + bebas.slice(0, 10).join(", ") + (bebas.length > 10 ? ", dan " + (bebas.length - 10) + " lainnya" : "") + "."
        : "Semua ruangan tercatat terpakai pada tanggal ini.");
    } else {
      html += '<p class="chat-note">Di luar jam kegiatan di atas, tidak ada booking lain tercatat pada tanggal ini.</p>';
    }
  }
  return html + chatTombolKe("Lihat Kalender Agenda", "agenda");
}
/* ---------- Kendaraan ---------- */
function chatJawabKendaraan(q) {
  if (!state.agenda) return chatTeks(state.agendaGagal
    ? "Data kendaraan belum dapat dimuat dari sumber agenda, jadi saya belum bisa memastikan ketersediaannya."
    : "Data kendaraan sedang dimuat, tunggu sebentar lalu tanya lagi ya.");
  const armada = (state.agenda.kendaraan || [])
    .map(k => chatNamaAset(k, ["nama", "namaKendaraan", "kendaraan", "merek", "platNomor", "nopol"])).filter(Boolean);
  const tgl = chatParseTanggal(q);
  if (tgl && tgl.ym) {
    const pinjam = (state.agenda.pinjaman || []).filter(k => String(k.mulai || "").slice(0, 7) === tgl.ym ||
      (k.mulai < tgl.ym + "-01" && (k.selesai || k.mulai) >= tgl.ym + "-01"));
    let html = chatTeks("Bulan " + namaBulanYm(tgl.ym) + " ada " + pinjam.length + " pinjaman kendaraan tercatat" +
      (armada.length ? " dari " + armada.length + " kendaraan" : "") + ".");
    if (pinjam.length) html += chatDaftar(pinjam.slice(0, 8).map(k =>
      "<strong>" + esc(k.kendaraan) + "</strong> — " + esc(tglSingkat(k.mulai) +
        (k.selesai && k.selesai !== k.mulai ? " – " + tglSingkat(k.selesai) : "") +
        ([k.pemohon, k.tujuan].filter(Boolean).length ? " · " + [k.pemohon, k.tujuan].filter(Boolean).join(" · ") : ""))));
    return html + chatTombolKe("Lihat Kalender Agenda", "agenda");
  }
  const iso = (tgl && tgl.iso) || hariIni();
  const pinjam = pinjamanPada(iso);
  let html = chatTeks(chatTanggalPanjang(iso) + ": " + (pinjam.length
    ? pinjam.length + " kendaraan tercatat dipakai/dipinjam."
    : "tidak ada pinjaman kendaraan tercatat."));
  if (pinjam.length) html += chatDaftar(pinjam.map(k => {
    const jam = [k.jamMulai, k.jamSelesai].filter(Boolean).join("–");
    return "<strong>" + esc(k.kendaraan) + "</strong>" + esc(" — " +
      [jam ? jam + " WIB" : "", k.pemohon, k.tujuan, k.status].filter(Boolean).join(" · "));
  }));
  if (armada.length) {
    const dipakai = new Set(pinjam.map(k => String(k.kendaraan || "").toLowerCase()));
    const bebas = armada.filter(n => !dipakai.has(n.toLowerCase()));
    html += chatTeks(bebas.length
      ? "Kendaraan yang tersedia (tidak tercatat dipinjam): " + bebas.join(", ") + "."
      : "Semua kendaraan tercatat dipakai pada tanggal ini.");
  } else if (!pinjam.length) {
    html += '<p class="chat-note">Daftar armada tidak dikirim sumber agenda, jadi ketersediaan per kendaraan belum bisa dirinci; yang pasti tidak ada pinjaman tercatat hari itu.</p>';
  }
  const terdekat = (state.agenda.pinjaman || []).filter(k => (k.selesai || k.mulai) >= hariIni())
    .sort((a, b) => a.mulai.localeCompare(b.mulai)).slice(0, 3);
  if (terdekat.length && iso === hariIni()) {
    html += chatTeks("Pinjaman terdekat:");
    html += chatDaftar(terdekat.map(k => "<strong>" + esc(k.kendaraan) + "</strong> — " +
      esc(tglSingkat(k.mulai) + ([k.pemohon, k.tujuan].filter(Boolean).length ? " · " + [k.pemohon, k.tujuan].filter(Boolean).join(" · ") : ""))));
  }
  return html + '<p class="chat-note">Peminjaman kendaraan dilakukan lewat situs Agenda, Aula &amp; Pinjam Kendaraan.</p>' +
    chatTombolKe("Lihat Kalender Agenda", "agenda");
}
/* ---------- Statistik, terbaru, pengumuman, layanan ---------- */
function chatJawabStatistik(q) {
  if (!state.publik) return chatTeks("Data surat sedang dimuat, tunggu sebentar lalu tanya lagi ya.");
  const tgl = chatParseTanggal(q);
  const thMatch = q.match(/\b(20\d{2})\b/);
  if (tgl && tgl.ym) {
    const r = state.ringkasanBulan[tgl.ym] || {};
    const skBulan = (state.publik.arsipSk || []).filter(x => String(x.tanggalSk || "").slice(0, 7) === tgl.ym).length;
    return chatTeks("Rekap " + namaBulanYm(tgl.ym) + ": " +
      angkaAtauStrip(r.masuk) + " surat masuk · " + angkaAtauStrip(r.keluar) + " surat keluar · " +
      angkaAtauStrip(r.distribusi) + " distribusi · " + skBulan.toLocaleString("id-ID") + " SK." +
      (r.masuk == null ? " Sebagian angka bulan ini masih dilengkapi dari server." : "")) +
      chatTombolKe("Lihat Rekap Tahunan", "rekap-tahunan");
  }
  const th = thMatch ? Number(thMatch[1]) : state.tahunTerpilih;
  const rk = hitungRekapTahun(th);
  return chatTeks("Statistik tahun " + th + " (" + statusTahun(th) + "): " +
    angkaAtauStrip(rk.total.masuk) + " surat masuk · " + angkaAtauStrip(rk.total.keluar) + " surat keluar · " +
    angkaAtauStrip(rk.total.distribusi) + " distribusi · " + angkaAtauStrip(rk.total.sk) + " arsip SK." +
    (rk.lengkap ? "" : " Rincian per bulan masih dilengkapi dari server.")) +
    chatTombolKe("Lihat Rekap Tahunan", "rekap-tahunan");
}
function chatBarisSurat(r, masuk) {
  if (isRahasia(r)) return "<strong>Surat rahasia</strong> — " + esc(tglSingkat(masuk ? (r.tanggalTerima || r.tanggalSurat) : r.tanggalSurat));
  const pihak = masuk ? r.pengirim : r.tujuan;
  return "<strong>" + esc(r.perihal || "(tanpa perihal)") + "</strong> — " +
    esc([r.nomorSurat, tglSingkat(masuk ? (r.tanggalTerima || r.tanggalSurat) : r.tanggalSurat),
      pihak ? (masuk ? "dari " : "ke ") + pihak : "", r.status].filter(Boolean).join(" · "));
}
function chatJawabTerbaru(q) {
  if (!state.publik) return chatTeks("Data surat sedang dimuat, tunggu sebentar lalu tanya lagi ya.");
  const data = state.publik;
  const bulanLabel = namaBulanYm(state.publikBulan || "");
  if (/\bsk\b|surat keputusan/.test(q)) {
    const rows = (data.arsipSk || []).slice().sort((a, b) => String(b.tanggalSk || "").localeCompare(String(a.tanggalSk || ""))).slice(0, 3);
    if (!rows.length) return chatTeks("Belum ada arsip SK yang termuat.");
    return chatTeks("SK terbaru:") + chatDaftar(rows.map(r =>
      "<strong>" + esc(r.judul || "(tanpa judul)") + "</strong> — " +
      esc(["Nomor " + (r.nomorSk || "—"), tglSingkat(r.tanggalSk), r.kategori].filter(Boolean).join(" · ")))) +
      chatTombolKe("Buka Arsip SK", "arsip-sk");
  }
  if (/distribusi/.test(q)) {
    const rows = (data.distribusi || []).slice().sort((a, b) => String(b.tanggal || "").localeCompare(String(a.tanggal || ""))).slice(0, 3);
    if (!rows.length) return chatTeks("Belum ada distribusi tercatat pada " + bulanLabel + ".");
    return chatTeks("Distribusi terbaru (" + bulanLabel + "):") + chatDaftar(rows.map(r =>
      "<strong>" + esc(r.judulSurat || r.nomorSurat || "(tanpa judul)") + "</strong> — " +
      esc([tglSingkat(r.tanggal), r.namaPenerima ? "ke " + r.namaPenerima : "", r.status].filter(Boolean).join(" · ")))) +
      chatTombolKe("Buka Riwayat Distribusi", "distribusi-publik");
  }
  const keluar = /keluar/.test(q) && !/masuk/.test(q);
  const rows = ((keluar ? data.suratKeluar : data.suratMasuk) || []).slice()
    .sort((a, b) => String((keluar ? b.tanggalSurat : (b.tanggalTerima || b.tanggalSurat)) || "")
      .localeCompare(String((keluar ? a.tanggalSurat : (a.tanggalTerima || a.tanggalSurat)) || ""))).slice(0, 3);
  if (!rows.length) return chatTeks("Belum ada surat " + (keluar ? "keluar" : "masuk") + " tercatat pada " + bulanLabel + ".");
  return chatTeks("Surat " + (keluar ? "keluar" : "masuk") + " terbaru (" + bulanLabel + "):") +
    chatDaftar(rows.map(r => chatBarisSurat(r, !keluar))) +
    chatTombolKe("Buka Riwayat Surat", keluar ? "riwayat-keluar" : "riwayat-masuk");
}
function chatJawabPengumuman() {
  const rows = pengumumanTampil(state.publik && state.publik.pengumuman);
  if (!state.publik) return chatTeks("Data pengumuman sedang dimuat, tunggu sebentar lalu tanya lagi ya.");
  if (!rows.length) return chatTeks("Belum ada pengumuman aktif saat ini.") + chatTombolKe("Buka Pengumuman", "pengumuman");
  return chatTeks("Pengumuman aktif (" + rows.length + "):") + chatDaftar(rows.slice(0, 3).map(p =>
    "<strong>" + esc(p.judul) + "</strong> — " + esc(tglSingkat(p.tanggal)) +
    (parseInfoTerbaru(p).isi ? "<br>" + esc(parseInfoTerbaru(p).isi.slice(0, 180)) + (parseInfoTerbaru(p).isi.length > 180 ? "…" : "") : ""))) +
    chatTombolKe("Buka Pengumuman", "pengumuman");
}
/* ---------- Pencarian ---------- */
function chatKataKunci(q) {
  return q.replace(/\b(cari|carikan|pencarian|temukan|tolong|dong|ya|surat|masuk|keluar|distribusi|sk|surat keputusan|arsip|nomor|perihal|tentang|dengan|kata|kunci|semua|bulan|tahun|yang|ada|apa|apakah|di|ke|dari|untuk|ini|itu)\b/g, " ")
    .replace(/[?!."]/g, " ").replace(/\s+/g, " ").trim();
}
function chatCocok(r, kata, bidang) {
  return bidang.map(b => r[b] || "").join(" ").toLowerCase().includes(kata);
}
function chatHasilDari(data, kata, jenis) {
  const hasil = [];
  const mau = j => !jenis || jenis === j;
  if (mau("masuk")) (data.suratMasuk || []).forEach(r => {
    if (!isRahasia(r) && chatCocok(r, kata, ["nomorSurat", "perihal", "pengirim", "ditujukan", "status"]))
      hasil.push({ jenis: "masuk", bulan: String(r.tanggalTerima || r.tanggalSurat || "").slice(0, 7), html: chatBarisSurat(r, true) });
  });
  if (mau("keluar")) (data.suratKeluar || []).forEach(r => {
    if (!isRahasia(r) && chatCocok(r, kata, ["nomorSurat", "perihal", "tujuan", "status"]))
      hasil.push({ jenis: "keluar", bulan: String(r.tanggalSurat || "").slice(0, 7), html: chatBarisSurat(r, false) });
  });
  if (mau("distribusi")) (data.distribusi || []).forEach(r => {
    if (chatCocok(r, kata, ["nomorSurat", "judulSurat", "namaPenerima", "jabatan", "instansiPenerima", "status"]))
      hasil.push({ jenis: "distribusi", bulan: String(r.tanggal || "").slice(0, 7),
        html: "<strong>" + esc(r.judulSurat || r.nomorSurat || "(tanpa judul)") + "</strong> — " +
          esc(["Distribusi", tglSingkat(r.tanggal), r.namaPenerima ? "ke " + r.namaPenerima : "",
            [r.jabatan, r.instansiPenerima].filter(Boolean).join(" · "), r.status].filter(Boolean).join(" · ")) });
  });
  if (mau("sk")) (data.arsipSk || []).forEach(r => {
    if (chatCocok(r, kata, ["nomorSk", "judul", "kategori", "penandatangan"]))
      hasil.push({ jenis: "sk", bulan: String(r.tanggalSk || "").slice(0, 7),
        html: "<strong>" + esc(r.judul || "(tanpa judul)") + "</strong> — " +
          esc(["SK Nomor " + (r.nomorSk || "—"), tglSingkat(r.tanggalSk), r.kategori, r.penandatangan].filter(Boolean).join(" · ")) });
  });
  return hasil;
}
function chatHtmlHasil(hasil, kata, keterangan) {
  const label = { masuk: "Riwayat Surat Masuk", keluar: "Riwayat Surat Keluar", distribusi: "Riwayat Distribusi", sk: "Arsip SK" };
  const ke = { masuk: "riwayat-masuk", keluar: "riwayat-keluar", distribusi: "distribusi-publik", sk: "arsip-sk" };
  const tampil = hasil.slice(0, 8);
  let html = chatTeks("Ditemukan " + hasil.length + " hasil untuk “" + kata + "”" + keterangan + ":") +
    chatDaftar(tampil.map(h => h.html));
  if (hasil.length > tampil.length) html += '<p class="chat-note">Menampilkan ' + tampil.length + " teratas; buka seksinya untuk melihat semuanya.</p>";
  const jenisAda = Array.from(new Set(tampil.map(h => h.jenis)));
  html += '<div class="chat-jumps">' + jenisAda.map(j => {
    const contoh = tampil.find(h => h.jenis === j);
    return chatTombolKe(label[j], ke[j], contoh && contoh.bulan, kata);
  }).join("") + "</div>";
  return html;
}
async function chatJawabCari(q, gelembung) {
  if (!state.publik) return chatTeks("Data surat sedang dimuat, tunggu sebentar lalu tanya lagi ya.");
  const kata = chatKataKunci(q);
  if (kata.length < 3) return chatTeks("Sebutkan kata kuncinya ya, misalnya “cari surat undangan”, “cari SK pengangkatan”, atau nomor suratnya.");
  const jenis = /\bsk\b|surat keputusan/.test(q) ? "sk"
    : /distribusi/.test(q) ? "distribusi"
    : /surat masuk|\bmasuk\b/.test(q) ? "masuk"
    : /surat keluar|\bkeluar\b/.test(q) ? "keluar" : "";
  const semuaBulan = /semua bulan|semua tahun|seluruh/.test(q);
  let hasil = chatHasilDari(state.publik, kata, jenis);
  if (hasil.length && !semuaBulan) {
    return chatHtmlHasil(hasil, kata, " di data yang termuat (" + namaBulanYm(state.publikBulan || "") + " dan seluruh Arsip SK)") +
      '<p class="chat-note">Belum ketemu yang dicari? Ketik “cari semua bulan ' + esc(kata) + "” untuk menelusuri bulan lain tahun " + state.tahunTerpilih + ".</p>";
  }
  if (DEMO) return chatTeks("Tidak ditemukan hasil untuk “" + kata + "” pada data contoh yang termuat.");
  /* Telusuri bulan lain tahun terpilih (paralel terbatas, hasil di-cache). */
  const tahun = state.tahunTerpilih;
  const bulanTermuat = new Set([state.publikBulan, ($("#distribusiBulan") || {}).value]);
  const daftarBulan = [];
  for (let m = 1; m <= 12; m++) {
    const ym = tahun + "-" + String(m).padStart(2, "0");
    if (!bulanTermuat.has(ym) && ym <= bulanIni()) daftarBulan.push(ym);
  }
  let selesai = 0;
  const perbarui = () => { if (gelembung) { gelembung.innerHTML = chatTeks("Mencari “" + kata + "” di bulan lain tahun " + tahun + "… (" + selesai + "/" + daftarBulan.length + " bulan)"); chatGulirBawah(); } };
  perbarui();
  for (let i = 0; i < daftarBulan.length; i += 4) {
    const kelompok = daftarBulan.slice(i, i + 4);
    const datas = await Promise.all(kelompok.map(async ym => {
      if (!chatState.cacheBulan[ym]) {
        try { chatState.cacheBulan[ym] = await api("publicData", { tahun: tahun, bulan: ym, bulanDistribusi: ym }); }
        catch (e) { chatState.cacheBulan[ym] = null; }
      }
      selesai++; perbarui();
      return chatState.cacheBulan[ym];
    }));
    datas.forEach(d => { if (d) hasil = hasil.concat(chatHasilDari(
      { suratMasuk: d.suratMasuk, suratKeluar: d.suratKeluar, distribusi: d.distribusi, arsipSk: [] }, kata, jenis)); });
  }
  if (!hasil.length) return chatTeks("Tidak ditemukan hasil untuk “" + kata + "” pada data tahun " + tahun +
    " yang dapat ditelusuri. Coba kata kunci lain, atau ganti Tahun arsip di halaman untuk tahun lain.");
  return chatHtmlHasil(hasil, kata, " pada penelusuran tahun " + tahun);
}
/* ---------- Penjawab utama ---------- */
async function chatJawab(pertanyaan, gelembung) {
  const q = " " + pertanyaan.toLowerCase().replace(/\s+/g, " ").trim() + " ";
  if (/kata sandi|password|pin admin/.test(q))
    return chatTeks("Demi keamanan saya tidak bisa menampilkan atau meminta kata sandi. Admin masuk lewat tombol Login Admin dengan kata sandi masing-masing peran.");
  if (/^(halo|hai|hei|assalamu|selamat|pagi|siang|sore|malam)\b/.test(q.trim()))
    return chatTeks("Halo! Silakan tanya, misalnya agenda kosong besok, kendaraan tersedia hari ini, statistik tahun ini, atau cari surat/SK dengan kata kunci.");
  if (/login|masuk sebagai admin|admin/.test(q) && !/cari/.test(q))
    return chatTeks("Login admin: tekan tombol “Login Admin” di kanan atas (atau menu Akses Cepat), pilih peran — Super Admin, Admin Surat Masuk, Admin Surat Keluar, Admin Distribusi, atau Admin SK — lalu masukkan kata sandi peran tersebut.") +
      chatTombolKe("Ke tombol Login Admin", "top");
  if (/layanan|prosedur|tata cara|cara (mengirim|kirim|mengajukan|urus)/.test(q))
    return chatTeks("Layanan persuratan: surat masuk dicatat di buku agenda, diberi nomor agenda, didisposisikan, lalu diarsipkan; surat keluar diberi nomor resmi, ditandatangani pejabat berwenang, didistribusikan, dan salinannya diarsipkan. ") +
      chatTombolKe("Lihat Riwayat Surat", "riwayat");
  if (/pengumuman|kabar/.test(q)) return chatJawabPengumuman();
  if (/kendaraan|mobil|pinjam|armada/.test(q)) return chatJawabKendaraan(q);
  if (/agenda|aula|ruangan|jadwal|kegiatan|kosong|booking/.test(q)) return chatJawabAgenda(q);
  if (/statistik|rekap|jumlah|berapa|total/.test(q)) return chatJawabStatistik(q);
  if (/terbaru|terakhir|paling baru/.test(q)) return chatJawabTerbaru(q);
  if (/bantuan|bisa apa|menu|fitur|tolong/.test(q) && chatKataKunci(q).length < 3)
    return chatTeks("Saya bisa membantu: (1) pencarian surat masuk/keluar, distribusi, dan SK; (2) cek agenda/aula kosong per tanggal atau bulan; (3) kendaraan yang dipakai/tersedia; (4) statistik & rekap; (5) surat/SK/distribusi terbaru; (6) pengumuman dan cara login admin. Ketik pertanyaanmu atau ketuk saran cepat di bawah.");
  return chatJawabCari(q, gelembung);
}
async function chatKirim(teks) {
  teks = String(teks || "").trim();
  if (!teks || chatState.sibuk) return;
  chatTambah("user", chatTeks(teks));
  const inp = chatEl("chatInput");
  if (inp) inp.value = "";
  chatState.sibuk = true;
  const gelembung = chatTambah("bot", '<p class="chat-typing" aria-label="Sedang mencari jawaban"><span></span><span></span><span></span></p>');
  try {
    const html = await chatJawab(teks, gelembung);
    if (gelembung) gelembung.innerHTML = html;
  } catch (e) {
    if (gelembung) gelembung.innerHTML = chatTeks("Maaf, jawaban gagal dimuat. Coba tanya lagi sebentar lagi.");
  } finally {
    chatState.sibuk = false;
    chatGulirBawah();
  }
}
/* Lompat ke seksi terkait dari tombol hasil chat. */
function chatLompat(btn) {
  const ke = btn.dataset.chatKe, bulan = btn.dataset.chatBulan || "", kata = btn.dataset.chatKata || "";
  chatBuka(true);
  const gulir = id => { setTimeout(() => tampilkanTampilanUntukTarget("#" + id), 80); };
  if (ke === "riwayat-masuk" || ke === "riwayat-keluar") {
    const sel = $("#riwayatBulan");
    if (bulan && sel && Array.from(sel.options).some(o => o.value === bulan)) sel.value = bulan;
    $("#riwayatCari").value = kata;
    state.halaman.riwayat = 1;
    setRiwayatTab(ke === "riwayat-keluar" ? "keluar" : "masuk");
    if (bulan && bulan !== state.publikBulan) loadPublik();
    gulir("riwayat");
  } else if (ke === "distribusi-publik") {
    const sel = $("#distribusiBulan");
    if (bulan && sel && Array.from(sel.options).some(o => o.value === bulan)) sel.value = bulan;
    $("#distribusiCari").value = kata;
    state.halaman.distribusi = 1;
    renderDistribusiPublik();
    if (bulan && bulan !== (($("#distribusiBulan") || {}).value)) loadPublik();
    else if (bulan && state.publik && !(state.publik.distribusi || []).some(r => String(r.tanggal || "").slice(0, 7) === bulan)) loadPublik();
    gulir("distribusi-publik");
  } else if (ke === "arsip-sk") {
    $("#skCari").value = kata;
    state.halaman.sk = 1; state.skTerbuka = "";
    renderSkPublik();
    gulir("arsip-sk");
  } else {
    gulir(ke === "top" ? "landing" : ke);
    if (ke === "top") window.scrollTo({ top: 0, behavior: "smooth" });
  }
}
function pasangChatBox() {
  const fab = chatEl("chatFab"), panel = chatEl("chatPanel");
  if (!fab || !panel) return;
  fab.addEventListener("click", () => chatBuka(false));
  const tutup = chatEl("chatTutup");
  if (tutup) tutup.addEventListener("click", () => chatBuka(true));
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && chatState.terbuka) chatBuka(true);
  });
  const chips = chatEl("chatChips");
  if (chips) {
    chips.innerHTML = CHAT_CHIPS.map(c => '<button type="button" class="chat-chip">' + esc(c) + "</button>").join("");
    chips.addEventListener("click", e => {
      const b = e.target.closest(".chat-chip");
      if (b) chatKirim(b.textContent);
    });
  }
  const form = chatEl("chatForm");
  if (form) form.addEventListener("submit", e => {
    e.preventDefault();
    chatKirim(chatEl("chatInput").value);
  });
  const log = chatEl("chatLog");
  if (log) log.addEventListener("click", e => {
    const b = e.target.closest("[data-chat-ke]");
    if (b) chatLompat(b);
  });
}
pasangChatBox();

/* Umpan balik berkas terpilih untuk SEMUA input file (hero, informasi,
   foto distribusi, lampiran, SK): admin langsung melihat nama dan
   ukuran berkas yang masuk dari pemilih APK/browser, sehingga jelas
   apakah pilihan kamera/galeri/dokumen benar-benar terbaca. */
document.addEventListener("change", e => {
  const inp = e.target;
  if (!inp || inp.tagName !== "INPUT" || inp.type !== "file") return;
  const label = inp.closest("label") || inp.parentElement;
  if (!label) return;
  let info = label.querySelector(".berkas-terpilih");
  if (!info) {
    info = document.createElement("span");
    info.className = "berkas-terpilih muted small";
    label.appendChild(info);
  }
  const files = Array.from(inp.files || []);
  info.textContent = files.length
    ? "Terpilih: " + files.map(f => f.name + " (" + formatUkuranSingkat(f.size) + ")").join(", ")
    : "";
});
