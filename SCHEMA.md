{
  "schemaVersion": 2,
  "exportedAt": "2026-12-14T19:30:00+07:00",
  "settings": {
    "dailyTarget": 120000,
    "targetActiveDays": 42,
    "theme": "light",
    "targetLayout": "1-col",
    "merintisStartDate": "2026-12-20",
    "merintisTotalDays": 42,
    "dailyTargetPhases": [
      { "id": "phase-1", "label": "Fase 1 (Ngebut)", "startDate": "2026-12-20", "endDate": "2026-12-25", "dailyTarget": 200000 },
      { "id": "phase-2", "label": "Fase 2 (Transisi)", "startDate": "2026-12-26", "endDate": "2026-12-31", "dailyTarget": 150000 },
      { "id": "phase-3", "label": "Fase 3 (Standar)", "startDate": "2027-01-01", "endDate": "2027-02-06", "dailyTarget": 120000 }
    ],
    "weeklyOffDays": [5],
    "hiatusRanges": [
      { "id": "hiatus-growclie", "label": "Hiatus Narik (Fokus GrowClie)", "startDate": "2027-02-07", "endDate": "2027-03-14" }
    ],
    "notifications": {
      "dailyReminderEnabled": false,
      "dailyReminderTime": "20:00",
      "dailyReminderDays": [1, 2, 4, 5, 6, 7],
      "skipTuesday": true,
      "dailyReminderTitle": "Wahyu Finansial",
      "dailyReminderBody": "Waktunya catat pemasukan & pengeluaran hari ini.",
      "weeklyBackupEnabled": false,
      "weeklyBackupDay": 1,
      "weeklyBackupTime": "20:30",
      "weeklyBackupTitle": "Backup Wahyu Finansial",
      "weeklyBackupBody": "Saatnya Export JSON agar data keuangan tetap aman.",
      "soundMode": "default"
    }
  },
  "wallets": [
    { "id": "cash", "name": "Cash", "group": "Tunai Harian", "balance": 0, "note": "", "updatedAt": "" },
    { "id": "jago", "name": "Bank Jago", "group": "Brankas Target", "balance": 0, "note": "", "updatedAt": "" },
    { "id": "seabank", "name": "SeaBank", "group": "Operasional & Transit", "balance": 0, "note": "", "updatedAt": "" },
    { "id": "shopeepay", "name": "ShopeePay", "group": "Operasional & Transit", "balance": 0, "note": "", "updatedAt": "" },
    { "id": "gopay", "name": "GoPay", "group": "E-Wallet Lain", "balance": 0, "note": "", "updatedAt": "" },
    { "id": "dana", "name": "DANA", "group": "E-Wallet Lain", "balance": 0, "note": "", "updatedAt": "" }
  ],
  "targets": [
    {
      "id": "t-1",
      "order": 1,
      "name": "Iuran Motor Desember",
      "deadline": "Max 15 Des",
      "amount": 800000,
      "executed": false,
      "executedAt": null,
      "note": "",
      "paidFromVault": false,
      "onHold": false
    }
  ],
  "categories": [
    { "id": "cat-shopee", "name": "Narik Shopee", "type": "income", "icon": "bike", "color": "orange" },
    { "id": "cat-extra", "name": "Pendapatan Tambahan", "type": "income", "icon": "coins", "color": "emerald" },
    { "id": "cat-operational", "name": "Bensin / Operasional", "type": "expense", "icon": "fuel", "color": "amber" },
    { "id": "cat-food", "name": "Makan & Jajan", "type": "expense", "icon": "utensils", "color": "orange" },
    { "id": "cat-service", "name": "Servis / Ban Bocor", "type": "expense", "icon": "wrench", "color": "rose" },
    { "id": "cat-personal", "name": "Kebutuhan Pribadi", "type": "expense", "icon": "shopping-bag", "color": "violet" },
    { "id": "cat-family", "name": "Keluarga / Darurat", "type": "expense", "icon": "heart", "color": "teal" },
    { "id": "cat-bills", "name": "Tagihan / Admin", "type": "expense", "icon": "receipt", "color": "sky" },
    { "id": "cat-other", "name": "Lainnya", "type": "expense", "icon": "tag", "color": "stone" }
  ],
  "transactions": [
    {
      "id": "tx-1",
      "type": "income",
      "amount": 150000,
      "date": "2026-12-14",
      "time": "18:00",
      "categoryId": "cat-shopee",
      "walletId": "shopeepay",
      "note": "Narik harian lancar",
      "dayStatus": "Narik"
    },
    {
      "id": "tx-2",
      "type": "expense",
      "amount": 20000,
      "date": "2026-12-14",
      "time": "12:15",
      "categoryId": "cat-operational",
      "walletId": "cash",
      "note": "Isi bensin",
      "affectsWallet": false
    },
    {
      "id": "tx-3",
      "type": "transfer",
      "amount": 100000,
      "date": "2026-12-14",
      "time": "19:00",
      "categoryId": "",
      "walletId": "shopeepay",
      "toWalletId": "jago",
      "note": "Sisihkan ke brankas target"
    }
  ],
  "dailyLogs": [],
  "unexpectedExpenses": []
}
