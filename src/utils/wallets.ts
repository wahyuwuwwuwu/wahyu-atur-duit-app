import type { Transaction, ValidationResult, Wallet } from '../types';

export const WALLET_GROUP_SUGGESTIONS = [
  'Tunai Harian',
  'Brankas Target',
  'Operasional & Transit',
  'E-Wallet Lain',
  'Rekening Bank',
  'Tabungan / Investasi',
] as const;

export interface AddWalletInput {
  id?: string;
  name: string;
  group: string;
  balance: number;
  note?: string;
}

export interface UpdateWalletPatch {
  name?: string;
  group?: string;
  balance?: number;
  note?: string;
}

export interface DeleteWalletOptions {
  reassignToWalletId?: string;
  transferBalance?: boolean;
  updatedAt?: string;
}

export interface DeleteWalletResult {
  wallets: Wallet[];
  transactions: Transaction[];
  movedCount: number;
  droppedSelfTransfers: number;
  transferredBalance: number;
}

function fail(error: string): ValidationResult<never> {
  return { ok: false, error };
}

function slugifyWalletName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function generateWalletId(name: string, existingIds: Set<string>, requestedId?: string): string {
  if (requestedId && requestedId.trim() && !existingIds.has(requestedId.trim())) {
    return requestedId.trim();
  }
  const slug = slugifyWalletName(name);
  if (slug && !existingIds.has(slug)) {
    return slug;
  }
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `wallet-${crypto.randomUUID()}`;
  }
  return `wallet-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function countWalletTransactions(
  transactions: readonly Transaction[],
  walletId: string,
): number {
  let count = 0;
  for (const tx of transactions) {
    if (tx.walletId === walletId || tx.toWalletId === walletId) {
      count += 1;
    }
  }
  return count;
}

export function addWallet(
  wallets: readonly Wallet[],
  input: AddWalletInput,
  updatedAt: string,
): ValidationResult<{ wallets: Wallet[]; created: Wallet }> {
  const cleanName = input.name.trim();
  const cleanGroup = input.group.trim();
  const cleanNote = (input.note ?? '').trim();

  if (!cleanName) {
    return fail('Nama dompet tidak boleh kosong.');
  }
  if (!cleanGroup) {
    return fail('Kelompok dompet tidak boleh kosong.');
  }
  if (!Number.isSafeInteger(input.balance) || input.balance < 0) {
    return fail('Saldo dompet harus bilangan bulat >= 0.');
  }

  const normName = cleanName.toLowerCase();
  if (wallets.some((w) => w.name.trim().toLowerCase() === normName)) {
    return fail(`Dompet dengan nama "${cleanName}" sudah ada.`);
  }

  const existingIds = new Set(wallets.map((w) => w.id));
  if (input.id && existingIds.has(input.id.trim())) {
    return fail(`ID dompet "${input.id.trim()}" sudah digunakan.`);
  }

  const created: Wallet = {
    id: generateWalletId(cleanName, existingIds, input.id),
    name: cleanName,
    group: cleanGroup,
    balance: input.balance,
    note: cleanNote,
    updatedAt,
  };

  return {
    ok: true,
    data: {
      wallets: [...wallets.map((w) => ({ ...w })), created],
      created,
    },
  };
}

export function updateWallet(
  wallets: readonly Wallet[],
  walletId: string,
  patch: UpdateWalletPatch,
  updatedAt: string,
): ValidationResult<Wallet[]> {
  const target = wallets.find((w) => w.id === walletId);
  if (!target) {
    return fail('Dompet tidak ditemukan.');
  }

  const nextName = patch.name !== undefined ? patch.name.trim() : target.name;
  const nextGroup = patch.group !== undefined ? patch.group.trim() : target.group;
  const nextBalance = patch.balance !== undefined ? patch.balance : target.balance;
  const nextNote = patch.note !== undefined ? patch.note : target.note;

  if (!nextName) {
    return fail('Nama dompet tidak boleh kosong.');
  }
  if (!nextGroup) {
    return fail('Kelompok dompet tidak boleh kosong.');
  }
  if (!Number.isSafeInteger(nextBalance) || nextBalance < 0) {
    return fail('Saldo dompet harus bilangan bulat >= 0.');
  }

  const normName = nextName.toLowerCase();
  if (
    wallets.some(
      (w) => w.id !== walletId && w.name.trim().toLowerCase() === normName,
    )
  ) {
    return fail(`Dompet dengan nama "${nextName}" sudah ada.`);
  }

  return {
    ok: true,
    data: wallets.map((w) =>
      w.id === walletId
        ? {
            ...w,
            name: nextName,
            group: nextGroup,
            balance: nextBalance,
            note: nextNote,
            updatedAt,
          }
        : { ...w },
    ),
  };
}

export function deleteWallet(
  state: { wallets: readonly Wallet[]; transactions: readonly Transaction[] },
  walletId: string,
  options: DeleteWalletOptions = {},
): ValidationResult<DeleteWalletResult> {
  if (state.wallets.length <= 1) {
    return fail('Tidak dapat menghapus dompet terakhir. Minimal harus tersisa 1 dompet.');
  }

  const target = state.wallets.find((w) => w.id === walletId);
  if (!target) {
    return fail('Dompet tidak ditemukan.');
  }

  const usedCount = countWalletTransactions(state.transactions, walletId);
  const reassignTo = options.reassignToWalletId?.trim();
  const shouldTransferBalance = Boolean(options.transferBalance) && target.balance > 0;

  if (usedCount > 0 && !reassignTo) {
    return fail(
      `Dompet "${target.name}" masih dipakai di ${usedCount} transaksi. Pilih dompet tujuan untuk memindahkan riwayat transaksi sebelum menghapus.`,
    );
  }

  if (shouldTransferBalance && !reassignTo) {
    return fail('Pilih dompet tujuan untuk memindahkan sisa saldo.');
  }

  if ((usedCount > 0 || shouldTransferBalance) && reassignTo) {
    if (reassignTo === walletId || !state.wallets.some((w) => w.id === reassignTo)) {
      return fail('Dompet pengganti tidak valid.');
    }
  }

  let movedCount = 0;
  let droppedSelfTransfers = 0;
  const nextTransactions: Transaction[] = [];

  for (const tx of state.transactions) {
    const usesSource = tx.walletId === walletId;
    const usesDest = tx.toWalletId === walletId;

    if (!usesSource && !usesDest) {
      nextTransactions.push({ ...tx });
      continue;
    }

    const replacement = reassignTo as string;
    const nextFrom = usesSource ? replacement : tx.walletId;
    const nextTo = tx.toWalletId
      ? usesDest
        ? replacement
        : tx.toWalletId
      : undefined;

    // Drop internal transfer that collapsed into same wallet on both ends
    if (tx.type === 'transfer' && nextTo === nextFrom) {
      droppedSelfTransfers += 1;
      continue;
    }

    movedCount += 1;
    const updatedTx: Transaction = {
      ...tx,
      walletId: nextFrom,
    };
    if (nextTo !== undefined) {
      updatedTx.toWalletId = nextTo;
    }
    nextTransactions.push(updatedTx);
  }

  const transferredBalance = shouldTransferBalance ? target.balance : 0;
  const nextWallets = state.wallets
    .filter((w) => w.id !== walletId)
    .map((w) =>
      shouldTransferBalance && w.id === reassignTo
        ? {
            ...w,
            balance: w.balance + transferredBalance,
            updatedAt: options.updatedAt ?? w.updatedAt,
          }
        : { ...w },
    );

  return {
    ok: true,
    data: {
      wallets: nextWallets,
      transactions: nextTransactions,
      movedCount,
      droppedSelfTransfers,
      transferredBalance,
    },
  };
}
