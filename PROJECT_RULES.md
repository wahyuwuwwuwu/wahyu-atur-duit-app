Tambahkan aturan singkat ini di instruksi proyek Antigravity (berdampingan dengan Ponytail) supaya AI tidak pernah "liar" saat kamu modifikasi fitur di masa depan:

1. Jangan pernah ubah `schemaVersion` atau nama field JSON tanpa persetujuan eksplisit.
2. Jangan hapus fitur yang sudah jalan saat menambah fitur baru.
3. Semua angka uang adalah integer (Rupiah penuh) — tidak ada desimal sen, hindari error floating point.
4. Setiap perubahan pada file kalkulasi keuangan (`finance.ts`), target (`targets.ts`), atau backup (`storage.ts`) wajib lolos unit test Vitest.
5. **SOP Keamanan Wajib ([SECURITY_PROTOCOL.md](SECURITY_PROTOCOL.md)):**
   - **Dilarang keras** menginstal skill, plugin, MCP server, atau dependency sembarangan tanpa prosedur audit keamanan & persetujuan pengguna.
   - Terapkan validasi trust boundary, anti-XSS, zero hardcoded secrets, dan privasi offline-first.
   - **Wajib jalankan Final Security Screening** (audit diff, scan pola berbahaya/secret/URL asing, `npm audit`, `npm test`, `npm run build`) di akhir setiap tugas hingga keamanan benar-benar beres sebelum melapor selesai.
