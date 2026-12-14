Tambahkan aturan singkat ini di instruksi proyek Antigravity (berdampingan dengan Ponytail) supaya AI tidak pernah "liar" saat kamu modifikasi fitur di masa depan:

Jangan pernah ubah schemaVersion atau nama field JSON tanpa persetujuan eksplisit.

Jangan hapus fitur yang sudah jalan saat menambah fitur baru.

Semua angka uang adalah integer (Rupiah penuh) — tidak ada desimal sen, hindari error floating point.

Setiap perubahan pada file kalkulasi keuangan (finance.ts) atau backup (storage.ts) wajib lolos unit test Vitest.