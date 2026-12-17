# PROTOKOL KEAMANAN & SOP WAJIB SEMUA PROYEK (WAHYU SECURITY SOP v1.0)

Dokumen ini adalah **aturan keras wajib** yang berlaku di seluruh proyek (web, PWA, Android/Capacitor, CLI, dan AI agent workflow). Agen AI dan developer **DILARANG MELANGGAR** klausul mana pun di bawah ini.

---

## 1. ATURAN KERAS: LARANGAN INSTALL SKILL, PLUGIN, & DEPENDENCY SEMBARANGAN (ZERO BLIND INSTALL)

Sebelum menginstal **skill, plugin, MCP server, ekstensi, paket npm/PyPI, atau binary** apa pun, WAJIB lolos 5 gerbang pemeriksaan berikut. Jika 1 saja gagal atau meragukan → **TOLAK & LAPORKAN KE PENGGUNA**:

1. **Verifikasi Kebutuhan Nyata**: Jangan tambah dependency/plugin/skill jika bisa diselesaikan rapi dengan standar library, kode internal, atau fitur yang sudah terpasang.
2. **Audit Sumber & Reputasi**: Hanya pertimbangkan paket/plugin resmi atau sumber terbuka yang jelas pemiliknya, aktif terawat, dan bukan typosquatting.
3. **Audit Isi Sebelum Aktif (Zero Blind Trust)**:
   - Untuk **Skill / Plugin AI**: wajib baca penuh `plugin.json`, `SKILL.md`, `rules/`, `hooks.json`, `mcp_config.json`, dan seluruh script sebelum dipasang/diaktifkan. **Tolak keras** plugin/skill yang memiliki shell hook tersembunyi, eksekusi command otomatis tanpa izin, instruksi override sistem keamanan, atau pengiriman data ke server pihak ketiga.
   - Untuk **Paket npm/kode**: periksa `scripts` (`postinstall`, `preinstall`), ukuran/jumlah sub-dependency, dan riwayat kerentanan.
4. **Prinsip Hak Akses Minimal (Least Privilege)**: Jangan berikan akses tulis file sistem, credential, jaringan eksternal, atau shell penuh kepada plugin/tool yang hanya butuh read-only.
5. **Persetujuan Eksplisit Pengguna**: Jangan pernah menginstal skill/plugin baru secara diam-diam di luar permintaan pengguna.

---

## 2. PROSEDUR KEAMANAN PRA-EKSEKUSI & IMPLEMENTASI

Setiap perubahan kode wajib mematuhi batas keamanan berikut:

1. **Zero Hardcoded Secrets**: Dilarang keras menaruh API key, token, password produksi, private key, atau keystore rahasia di source code atau riwayat git. Gunakan environment variable / GitHub Secrets.
2. **Validasi Ketat di Trust Boundary**:
   - Semua input eksternal (Import JSON, upload gambar, file CSV, parameter URL, localStorage) wajib divalidasi tipe, batas ukuran, dan formatnya sebelum diproses atau disimpan.
   - Tolak format berbahaya: URL gambar eksternal tidak terpercaya, `data:image/svg+xml` (risiko embedded script), `javascript:`, atau formula CSV (`=`, `+`, `-`, `@`) tanpa netralisasi.
3. **Anti-XSS & Anti-Injection**:
   - Dilarang memakai `dangerouslySetInnerHTML`, `innerHTML`, `eval()`, `new Function()`, atau string-interpolation ke shell command tanpa sanitasi ketat.
4. **Privasi & Offline-First**:
   - Data keuangan pribadi tetap 100% lokal di perangkat (tanpa telemetri, tracker, atau pengiriman diam-diam ke server eksternal).
   - Notifikasi layar kunci wajib memakai teks netral tanpa membocorkan nominal saldo atau tagihan.
5. **Integritas Data & Keuangan**:
   - Semua nominal uang wajib bilangan bulat (`SafeInteger`, tanpa floating-point sen).
   - Jangan pernah mengubah `schemaVersion` atau memutus kompatibilitas backup lama tanpa persetujuan eksplisit.
   - Jangan pernah menghapus fitur yang sudah berjalan saat menambah fitur baru.

---

## 3. SCREENING KEAMANAN WAJIB DI AKHIR SETIAP TUGAS (FINAL SECURITY GATE)

Sebelum menyatakan tugas **SELESAI**, wajib jalankan dan laporkan hasil screening berikut:

1. **Audit Diff Penuh (`git status` & `git diff`)**: pastikan tidak ada file tak terduga, script asing, URL mencurigakan, atau secret yang ikut tertulis.
2. **Screening Pola Berbahaya**: scan seluruh kode yang diubah terhadap:
   - `eval(`, `new Function`, `dangerouslySetInnerHTML`, `innerHTML`, `document.write`
   - `fetch(` / `XMLHttpRequest` / `http://` / `https://` yang tidak diminta (anti data exfiltration)
   - Credential/secret/token yang tidak sengaja ter-commit
3. **Audit Supply-Chain & Dependency**:
   - Pastikan tidak ada perubahan tak terduga di `package.json` / `package-lock.json`.
   - Jalankan `npm audit --omit=dev` (atau `npm audit`) dan laporkan jika ada kerentanan produksi.
4. **Verifikasi Otomatis Penuh**:
   - Jalankan seluruh unit test (`npm test`) — wajib **100% lulus hijau**.
   - Jalankan type-check & production build (`npm run build`) — wajib **0 error**.
5. **Laporan Jujur di Penutup**:
   - Sebutkan ringkas hasil screening keamanan, apa yang belum diuji (mis. perangkat fisik), serta risiko tersisa yang wajib diketahui pengguna.
