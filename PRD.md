# PRD: Wahyu Atur Duit — Personal Finance PWA (Mobile-First)

## 1. Ringkasan Produk
Aplikasi web progresif (PWA) pribadi berbasis HP untuk driver ShopeeFood & pekerja fleksibel.
Tujuan utama: mencatat pemasukan & pengeluaran harian dalam < 2 menit, memantau seberapa boros pengeluaran, mengalokasikan saldo otomatis ke daftar target finansial (waterfall), dan mengecek total kekayaan riil (net worth) tanpa sistem akuntansi per-dompet yang rumit.

## 2. Arsitektur & Batasan Teknis
- **Stack:** React + Vite + TypeScript + Tailwind CSS + `vite-plugin-pwa` (offline-first).
- **Penyimpanan:** 100% lokal di browser HP (`localStorage`) — TANPA backend, TANPA login, TANPA server eksternal.
- **Portabilitas Data:** Export & Import 1 file `.json` utuh (AI-readable & human-readable) + Export `.csv` untuk jurnal harian.
- **Prinsip Pengkodean (Ponytail-aligned):** Minimalis, hindari library berat yang tidak perlu, gunakan input native browser (`type="date"`, `inputMode="numeric"`), wajib ada unit test (Vitest) untuk semua kalkulasi keuangan dan validasi import JSON.

## 3. Panduan Desain & UI/UX
- **Layout:** Mobile-first (maksimal lebar kontainer `480px`, terpusat di layar desktop), navigasi 4 tab tetap di bawah (*Bottom Navigation Bar*).
- **Gaya Visual:** Clean Fintech (terinspirasi Bank Jago / modern minimalist). Mendukung toggle **Light Mode** (default bersih: latar `#F8FAFC`, kartu `#FFFFFF`, aksen biru `#2563EB` & hijau emerald `#10B981`) dan **Dark Mode** (`#0F172A` / `#1E293B`).
- **Tipografi Angka:** Wajib menggunakan `font-variant-numeric: tabular-nums` agar nominal Rupiah selalu sejajar rapi.
- **Status Warna Konsisten:**
  - Hijau: Tercapai / Siap Bayar / Selesai / Klop 100%
  - Biru: Proses / Info / Saldo Tersedia
  - Kuning/Amber: Peringatan / Bonus Libur / Lebih Saldo
  - Merah: Kurang Target / Pengeluaran Mendadak / Uang Bocor (Kurang Saldo)

## 4. Fitur Utama (4 Tab + Pengaturan)

### Tab 1: Beranda (Dashboard)
- **Hero Card — Saldo Tersedia Siap Pakai:**
  - Rumus: `Total Bersih Terkumpul - Total Target Sudah Dieksekusi`
  - Menampilkan progress bar keseluruhan menuju Total Target Finansial.
- **Kartu Ringkas (Grid 2x2):**
  1. Total Bersih Terkumpul (Total Bersih Harian − Total Pengeluaran Mendadak)
  2. Sudah Dieksekusi (Total target berstatus `Sudah`)
  3. Hari Kerja Terlaksana (`Narik` + `Bonus Narik Minggu` dengan bersih > 0)
  4. Radar Keborosan & Uang Bocor: Menampilkan total pengeluaran (Rutin + Mendadak) dan status selisih dari Dompet Riil (`KLOP` / `LEBIH` / `BOCOR Rp...`).
- **Visualisasi Grafik Ringan:**
  - Grafik tren 7–14 hari terakhir: Pemasukan vs Pengeluaran Harian (untuk memantau tingkat keborosan).
  - Ringkasan 3 target terdekat yang sedang `SIAP BAYAR` atau `PROSES`.

### Tab 2: Jurnal Harian (Input Cepat)
- **Tombol Tambah Cepat (Default Tanggal Hari Ini):**
  - Tanggal (`<input type="date">`) & nama hari otomatis (Senin–Minggu).
  - Status Hari: `Narik` | `Libur Minggu` | `Libur Cadangan` | `Bonus Narik Minggu` | `Spare / Cadangan`.
  - **Pemasukan:**
    - `Narik Shopee (Kotor)`
    - `Pendapatan Tambahan` (komisi, bonus, dll — tetap aktif saat hari Minggu)
  - **Pengeluaran (Dikelompokkan untuk Radar Keborosan — tidak terikat saldo dompet otomatis):**
    - `Operasional / Bensin`
    - `Makan & Jajan`
    - `Mendadak / Lainnya` (bisa input 0 atau lebih; mendukung pencatatan lebih dari 1 item mendadak di hari yang sama dengan kategori: `Servis / Ban Bocor`, `Kebutuhan Pribadi`, `Makan / Jajan Ekstra`, `Keluarga / Darurat`, `Tagihan / Admin`, `Lainnya`, plus keterangan singkat).
  - **Catatan Harian:** Teks bebas (sumber tambahan / kendala).
- **Kalkulasi Otomatis Per Hari:**
  - `Target Bersih`: Jika Status = `Narik`, ambil dari `settings.dailyTarget` (default `120000`), selain itu `0`.
  - `Total Pengeluaran Rutin`: `Operasional + Makan & Jajan`.
  - `Bersih Harian`: `(Narik Shopee + Pendapatan Tambahan) - Total Pengeluaran Rutin`.
  - `Status Target`: `TERCAPAI` (Bersih >= Target), `KURANG TARGET` (Bersih < Target), `BONUS LIBUR` (Target = 0 dan Bersih > 0), `LIBUR` (Target = 0 dan Bersih <= 0).
  - `Selisih Target`: `Bersih Harian - Target Bersih`.
- **Riwayat & Filter:** Daftar jurnal harian urut terbaru di atas, bisa difilter per bulan dan dicari berdasarkan catatan.

### Tab 3: Target Finansial (Waterfall Tracker)
- **Alokasi Waterfall Otomatis:**
  - `Saldo Tersedia` mengalir otomatis mengisi target dari urutan prioritas terkecil (`order: 1, 2, 3...`) khusus untuk target berstatus `Belum`.
  - Rumus alokasi target ke-$i$:
    - Jika `executed === true`: `allocated = amount`
    - Jika `executed === false`: `allocated = max(0, min(amount, availableBalance - sum(amount of previous unexecuted targets)))`
  - **Status Otomatis:** `SELESAI ✓`, `NONAKTIF` (nominal 0), `SIAP BAYAR` (`allocated >= amount`), `PROSES` (`0 < allocated < amount`), `ANTRI` (`allocated === 0`).
- **Aksi Pengguna:**
  - Toggle cepat `Belum` ↔ `Sudah` (meminta konfirmasi 1 klik agar tidak kepencet). Saat diubah ke `Sudah`, nominal langsung memotong Saldo Tersedia dan sisanya mengalir ke target berikutnya.
  - **CRUD Penuh:** Bisa tambah target baru, edit nama/nominal/deadline/urutan prioritas, dan hapus target.
- **Data Awal (Pre-loaded Seed dari Spreadsheet):**
  Memuat 16 target awal (Total Rp8.631.000): Iuran Motor Des–Mar (4× Rp800rb), SPinjam 19 Des (Rp96rb), SPinjam 28 Des (Rp193rb), Cadangan Motor Pt.1 (Rp500rb), Baju/Celana/Gorden/Jebakan Tikus (Rp200rb), SPaylater (Rp92rb), Lunas Tagihan Online (Rp450rb), Cadangan Motor Pt.2 1/3–3/3 (3× Rp800rb), Dana Cadangan Keluarga Jan–Mar (3× Rp500rb).

### Tab 4: Dompet & Net Worth
- **4 Kelompok Dompet Fungsional (Input Manual Saldo Riil):**
  1. **Bank Jago** — Brankas Target Finansial
  2. **Operasional & Transit (SeaBank + ShopeePay)** — Bisa diisi sebagai 2 sub-saldo (SeaBank & ShopeePay) yang otomatis ditotal jadi satu grup agar tetap praktis.
  3. **Cash** — Uang Tunai di Dompet
  4. **Lainnya (DANA / GoPay)** — Jarang dipakai, tetap masuk hitungan Net Worth
- **Output Otomatis:**
  - **Total Net Worth (Uang Riil)** + persentase porsi tiap dompet + catatan update terakhir (`updatedAt`).
  - **Cek Kecocokan Saldo (`Total Uang Riil - Saldo Tersedia`):**
    - `=== 0`: `"KLOP 100% (Rp0)"`
    - `> 0`: `"LEBIH RpX — Sisa uang sebelumnya / tambahan belum dicatat"`
    - `< 0`: `"BOCOR / KURANG RpX — Ada pengeluaran yang belum dicatat"`

### Menu Pengaturan & Backup (Ikon Gear di Header)
- Edit parameter dinamis: `Target Harian` (default Rp120.000), `Target Hari Aktif` (default 72), `Mode Tampilan` (Light/Dark).
- **Export Backup `.json`:** Unduh file bernama `wahyu-atur-duit-YYYY-MM-DD.json`.
- **Import Restore `.json`:** Validasi skema ketat sebelum menimpa `localStorage` (jika format rusak/salah, tolak dengan pesan error jelas dan jangan hapus data lama).
- **Export `.csv`:** Unduh riwayat Jurnal Harian & Pengeluaran Mendadak agar bisa dibuka di Excel.