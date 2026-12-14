import {
  AttendanceCode,
  Crop,
  Employee,
  ErpDatabase,
  FertPlanItem,
  HomeExpense,
  MasterItem,
  PaymentMode,
  Settlement,
} from "./types";

export const SCHEMA_VERSION = 1;

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function formatIndianNumber(value: number, decimals = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatINR(value: number, decimals = 0): string {
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? "-" : "";
  return `${sign}₹${formatIndianNumber(Math.abs(safe), decimals)}`;
}

export function getFinancialYearLabel(dateStr = todayIso()): string {
  const [yStr, mStr] = dateStr.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const startYear = month >= 4 ? year : year - 1;
  return `FY ${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

export function daysUntilDate(targetDateStr?: string): number | null {
  if (!targetDateStr) return null;
  const target = new Date(`${targetDateStr}T00:00:00`).getTime();
  const now = new Date(`${todayIso()}T00:00:00`).getTime();
  if (Number.isNaN(target)) return null;
  return Math.ceil((target - now) / (1000 * 60 * 60 * 24));
}

export function attendanceCodeToMultiplier(code: AttendanceCode): number {
  switch (code) {
    case "A":
      return 0;
    case "H":
      return 0.5;
    case "P":
      return 1;
    case "OT":
      return 1.5;
    case "DB":
      return 2;
  }
}

export function createInitialDatabase(businessName = "NSN Farms"): ErpDatabase {
  const generalOverheadId = "crop_overhead_general";
  return {
    crops: [
      {
        id: generalOverheadId,
        name: "General Farm Overhead",
        type: "overhead",
        block: "Farm-wide",
        areaAcres: 0,
        startDate: todayIso(),
        status: "active",
        isProtected: true,
      },
    ],
    fertPlan: [],
    expCats: [
      { id: "cat_fert", name: "Fertilizer", active: true },
      { id: "cat_seed", name: "Seeds & Saplings", active: true },
      { id: "cat_prot", name: "Crop Protection", active: true },
      { id: "cat_fuel", name: "Fuel & Machinery", active: true },
      { id: "cat_irr", name: "Irrigation & Power", active: true },
      { id: "cat_misc", name: "Misc Farm Expense", active: true },
    ],
    buyers: [
      { id: "buyer_local", name: "Local Mandi / Direct Buyer", active: true },
    ],
    expenses: [],
    revenues: [],
    employees: [],
    attendance: [],
    advances: [],
    advAlloc: [],
    settlements: [],
    bsOpening: {
      fixedAssets: 0,
      otherLiabilities: 0,
      loans: 0,
      ownerCapital: 0,
    },
    homeCats: [
      { id: "hcat_groc", name: "Grocery", active: true },
      { id: "hcat_petrol", name: "Petrol & Diesel", active: true },
      { id: "hcat_util", name: "Utilities & Home", active: true },
      { id: "hcat_travel", name: "Travel & Dining", active: true },
    ],
    homeExpenses: [],
    settings: {
      businessName,
      schemaVersion: SCHEMA_VERSION,
    },
  };
}

export function migrateDatabase(raw: Partial<ErpDatabase>): ErpDatabase {
  const base = createInitialDatabase(raw.settings?.businessName || "NSN Farms");
  const merged: ErpDatabase = {
    ...base,
    ...raw,
    crops: raw.crops && raw.crops.length > 0 ? raw.crops : base.crops,
    fertPlan: raw.fertPlan ?? [],
    expCats: raw.expCats && raw.expCats.length > 0 ? raw.expCats : base.expCats,
    buyers: raw.buyers && raw.buyers.length > 0 ? raw.buyers : base.buyers,
    expenses: raw.expenses ?? [],
    revenues: raw.revenues ?? [],
    employees: raw.employees ?? [],
    attendance: raw.attendance ?? [],
    advances: raw.advances ?? [],
    advAlloc: raw.advAlloc ?? [],
    settlements: raw.settlements ?? [],
    bsOpening: { ...base.bsOpening, ...(raw.bsOpening ?? {}) },
    homeCats: raw.homeCats && raw.homeCats.length > 0 ? raw.homeCats : base.homeCats,
    homeExpenses: raw.homeExpenses ?? [],
    settings: {
      ...base.settings,
      ...(raw.settings ?? {}),
      schemaVersion: SCHEMA_VERSION,
    },
  };
  if (!merged.crops.some((c) => c.isProtected)) {
    merged.crops.unshift(base.crops[0]);
  }
  return merged;
}

export function canDeleteEmployee(db: ErpDatabase, employeeId: string): {
  allowed: boolean;
  reason?: string;
} {
  const hasAtt = db.attendance.some((a) => a.employeeId === employeeId);
  const hasAdv = db.advances.some((a) => a.employeeId === employeeId);
  const hasSet = db.settlements.some((s) => s.employeeId === employeeId);
  if (hasAtt || hasAdv || hasSet) {
    return {
      allowed: false,
      reason:
        "Employee has attendance, advance, or settlement history. Delimit (set last working day & mark inactive) instead.",
    };
  }
  return { allowed: true };
}

export function canDeleteCrop(db: ErpDatabase, cropId: string): {
  allowed: boolean;
  reason?: string;
} {
  const crop = db.crops.find((c) => c.id === cropId);
  if (!crop) return { allowed: false, reason: "Crop not found." };
  if (crop.isProtected) {
    return { allowed: false, reason: "Protected General Farm Overhead cannot be deleted." };
  }
  const used =
    db.expenses.some((e) => e.cropId === cropId) ||
    db.revenues.some((r) => r.cropId === cropId) ||
    db.attendance.some((a) => a.cropId === cropId) ||
    db.fertPlan.some((f) => f.cropId === cropId);
  if (used) {
    return {
      allowed: false,
      reason: "Crop is referenced by ledger, attendance, or fertilizer plan entries. Mark Closed/Harvested instead.",
    };
  }
  return { allowed: true };
}

export function canDeleteMasterItem(
  list: MasterItem[],
  id: string,
  referencedIds: Set<string>,
  label: string
): { allowed: boolean; reason?: string } {
  if (!list.some((item) => item.id === id)) {
    return { allowed: false, reason: `${label} not found.` };
  }
  if (referencedIds.has(id)) {
    return {
      allowed: false,
      reason: `${label} is used in existing records. Mark Inactive instead of deleting.`,
    };
  }
  return { allowed: true };
}

export interface CropPnlRow {
  crop: Crop;
  revenue: number;
  directExpenses: number;
  directLabour: number;
  allocatedOverhead: number;
  totalCost: number;
  profit: number;
  roiPct: number | null;
}

export interface DashboardSummary {
  totalRevenue: number;
  revenueReceived: number;
  receivables: number;
  directExpenses: number;
  overheadExpenses: number;
  totalExpenses: number;
  labourCost: number;
  netProfit: number;
  cropRows: CropPnlRow[];
  monthlySeries: { month: string; revenue: number; outflow: number; net: number }[];
  expenseByCategory: { name: string; value: number }[];
}

export function computeDashboard(db: ErpDatabase): DashboardSummary {
  const cropMap = new Map<string, Crop>();
  db.crops.forEach((c) => cropMap.set(c.id, c));

  let totalRevenue = 0;
  let revenueReceived = 0;
  const revByCrop = new Map<string, number>();

  for (const r of db.revenues) {
    totalRevenue += r.amount;
    revenueReceived += r.amountReceived;
    revByCrop.set(r.cropId, (revByCrop.get(r.cropId) ?? 0) + r.amount);
  }

  let directExpenses = 0;
  let overheadExpenses = 0;
  const directExpByCrop = new Map<string, number>();
  const expByCatMap = new Map<string, number>();

  for (const e of db.expenses) {
    expByCatMap.set(e.categoryNameSnapshot, (expByCatMap.get(e.categoryNameSnapshot) ?? 0) + e.amount);
    const crop = cropMap.get(e.cropId);
    if (crop?.type === "overhead" || crop?.isProtected) {
      overheadExpenses += e.amount;
    } else {
      directExpenses += e.amount;
      directExpByCrop.set(e.cropId, (directExpByCrop.get(e.cropId) ?? 0) + e.amount);
    }
  }

  let directLabour = 0;
  let overheadAttendanceLabour = 0;
  const directLabourByCrop = new Map<string, number>();

  for (const a of db.attendance) {
    const crop = cropMap.get(a.cropId);
    if (crop?.type === "overhead" || crop?.isProtected) {
      overheadAttendanceLabour += a.lockedWage;
    } else {
      directLabour += a.lockedWage;
      directLabourByCrop.set(a.cropId, (directLabourByCrop.get(a.cropId) ?? 0) + a.lockedWage);
    }
  }

  const monthlySalaryPool = db.settlements
    .filter((s) => s.kind === "monthly" && s.status !== "cancelled")
    .reduce((acc, s) => acc + s.grossAmount, 0);

  const overheadPool = overheadExpenses + overheadAttendanceLabour + monthlySalaryPool;
  const allocatableCrops = db.crops.filter((c) => c.type !== "overhead" && !c.isProtected);

  const totalAllocCropRev = allocatableCrops.reduce(
    (sum, c) => sum + (revByCrop.get(c.id) ?? 0),
    0
  );

  const cropRows: CropPnlRow[] = allocatableCrops.map((crop) => {
    const rev = revByCrop.get(crop.id) ?? 0;
    const dExp = directExpByCrop.get(crop.id) ?? 0;
    const dLab = directLabourByCrop.get(crop.id) ?? 0;
    const share =
      allocatableCrops.length === 0
        ? 0
        : totalAllocCropRev > 0
        ? rev / totalAllocCropRev
        : 1 / allocatableCrops.length;
    const allocatedOverhead = overheadPool * share;
    const totalCost = dExp + dLab + allocatedOverhead;
    const profit = rev - totalCost;
    const roiPct = totalCost > 0 ? (profit / totalCost) * 100 : null;
    return {
      crop,
      revenue: rev,
      directExpenses: dExp,
      directLabour: dLab,
      allocatedOverhead,
      totalCost,
      profit,
      roiPct,
    };
  });

  const labourCost = directLabour + overheadAttendanceLabour + monthlySalaryPool;
  const totalExpenses = directExpenses + overheadExpenses;
  const netProfit = totalRevenue - totalExpenses - labourCost;
  const receivables = Math.max(0, totalRevenue - revenueReceived);

  const now = new Date();
  const months: { key: string; label: string }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const label = d.toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
    months.push({ key, label });
  }

  const paidWagesByMonth = new Map<string, number>();
  for (const s of db.settlements) {
    if (s.status === "paid" && s.paidDate) {
      const mKey = s.paidDate.slice(0, 7);
      paidWagesByMonth.set(mKey, (paidWagesByMonth.get(mKey) ?? 0) + s.netAmount);
    }
  }

  const advancesByMonth = new Map<string, number>();
  for (const adv of db.advances) {
    const mKey = adv.date.slice(0, 7);
    advancesByMonth.set(mKey, (advancesByMonth.get(mKey) ?? 0) + adv.amount);
  }

  const monthlySeries = months.map(({ key, label }) => {
    const rev = db.revenues
      .filter((r) => r.date.startsWith(key))
      .reduce((acc, r) => acc + r.amountReceived, 0);
    const exp = db.expenses
      .filter((e) => e.date.startsWith(key))
      .reduce((acc, e) => acc + e.amount, 0);
    const outflow = exp + (paidWagesByMonth.get(key) ?? 0) + (advancesByMonth.get(key) ?? 0);
    return { month: label, revenue: rev, outflow, net: rev - outflow };
  });

  const expenseByCategory = Array.from(expByCatMap.entries())
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

  return {
    totalRevenue,
    revenueReceived,
    receivables,
    directExpenses,
    overheadExpenses,
    totalExpenses,
    labourCost,
    netProfit,
    cropRows,
    monthlySeries,
    expenseByCategory,
  };
}

export interface BalanceSheetSummary {
  fixedAssets: number;
  cashAndBank: number;
  receivables: number;
  advancesReceivable: number;
  totalAssets: number;
  loans: number;
  otherLiabilities: number;
  wagesPayableUnsettled: number;
  wagesAccruedUnattended: number;
  totalLiabilities: number;
  ownerCapital: number;
  retainedEarnings: number;
  totalEquity: number;
  liabilitiesPlusEquity: number;
  diff: number;
  isBalanced: boolean;
}

export function computeBalanceSheet(db: ErpDatabase): BalanceSheetSummary {
  const fixedAssets = db.bsOpening.fixedAssets;
  const loans = db.bsOpening.loans;
  const otherLiabilities = db.bsOpening.otherLiabilities;
  const ownerCapital = db.bsOpening.ownerCapital;

  const revReceived = db.revenues.reduce((s, r) => s + r.amountReceived, 0);
  const totalRev = db.revenues.reduce((s, r) => s + r.amount, 0);
  const receivables = Math.max(0, totalRev - revReceived);

  const expensesTotal = db.expenses.reduce((s, e) => s + e.amount, 0);
  const wagesPaid = db.settlements
    .filter((s) => s.status === "paid")
    .reduce((s, x) => s + x.netAmount, 0);
  const advancesGiven = db.advances.reduce((s, a) => s + a.amount, 0);
  const advancesReceivable = db.advances.reduce((s, a) => s + a.remainingBalance, 0);

  const cashAndBank =
    ownerCapital +
    loans +
    otherLiabilities -
    fixedAssets +
    revReceived -
    expensesTotal -
    wagesPaid -
    advancesGiven;

  const wagesPayableUnsettled = db.settlements
    .filter((s) => s.status === "due")
    .reduce((s, x) => s + x.netAmount, 0);

  const wagesAccruedUnattended = db.attendance
    .filter((a) => !a.settlementId)
    .reduce((s, a) => s + a.lockedWage, 0);

  const totalAssets = fixedAssets + cashAndBank + receivables + advancesReceivable;
  const totalLiabilities =
    loans + otherLiabilities + wagesPayableUnsettled + wagesAccruedUnattended;

  const retainedEarnings =
    totalRev - expensesTotal - wagesPaid - wagesPayableUnsettled - wagesAccruedUnattended;
  const totalEquity = ownerCapital + retainedEarnings;
  const liabilitiesPlusEquity = totalLiabilities + totalEquity;
  const diff = totalAssets - liabilitiesPlusEquity;

  return {
    fixedAssets,
    cashAndBank,
    receivables,
    advancesReceivable,
    totalAssets,
    loans,
    otherLiabilities,
    wagesPayableUnsettled,
    wagesAccruedUnattended,
    totalLiabilities,
    ownerCapital,
    retainedEarnings,
    totalEquity,
    liabilitiesPlusEquity,
    diff,
    isBalanced: Math.abs(diff) < 0.01,
  };
}

export function createDailySettlement(
  db: ErpDatabase,
  employeeId: string,
  fromDate: string,
  toDate: string,
  requestedAdvanceRecovery: number
): { nextDb: ErpDatabase; error?: string } {
  const emp = db.employees.find((e) => e.id === employeeId);
  if (!emp) return { nextDb: db, error: "Employee not found." };

  const eligibleAtt = db.attendance.filter(
    (a) =>
      a.employeeId === employeeId &&
      !a.settlementId &&
      a.date >= fromDate &&
      a.date <= toDate
  );

  if (eligibleAtt.length === 0) {
    return {
      nextDb: db,
      error: "No unsettled attendance entries found in the selected date range.",
    };
  }

  const gross = eligibleAtt.reduce((sum, a) => sum + a.lockedWage, 0);
  const activeAdvances = db.advances
    .filter((adv) => adv.employeeId === employeeId && adv.remainingBalance > 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  const maxRecoverable = activeAdvances.reduce((s, a) => s + a.remainingBalance, 0);
  const targetRecovery = Math.max(0, Math.min(requestedAdvanceRecovery, gross, maxRecoverable));

  let remainingToRecover = targetRecovery;
  const newAllocations: { id: string; settlementId: string; advanceId: string; amountRecovered: number }[] = [];
  const nextAdvances = db.advances.map((adv) => {
    if (adv.employeeId !== employeeId || adv.remainingBalance <= 0 || remainingToRecover <= 0) {
      return adv;
    }
    const take = Math.min(adv.remainingBalance, remainingToRecover);
    remainingToRecover -= take;
    newAllocations.push({
      id: uid("alloc"),
      settlementId: "PENDING_ID",
      advanceId: adv.id,
      amountRecovered: take,
    });
    return {
      ...adv,
      remainingBalance: adv.remainingBalance - take,
    };
  });

  const settlementId = uid("set");
  const finalizedAllocations = newAllocations.map((al) => ({
    ...al,
    settlementId,
  }));

  const settlement: Settlement = {
    id: settlementId,
    employeeId: emp.id,
    employeeNameSnapshot: emp.name,
    kind: "daily",
    periodLabel: `${fromDate} to ${toDate}`,
    fromDate,
    toDate,
    grossAmount: gross,
    advanceDeducted: targetRecovery,
    netAmount: Math.max(0, gross - targetRecovery),
    status: "due",
  };

  const eligibleIds = new Set(eligibleAtt.map((a) => a.id));
  const nextAttendance = db.attendance.map((a) =>
    eligibleIds.has(a.id) ? { ...a, settlementId } : a
  );

  return {
    nextDb: {
      ...db,
      advances: nextAdvances,
      advAlloc: [...db.advAlloc, ...finalizedAllocations],
      attendance: nextAttendance,
      settlements: [settlement, ...db.settlements],
    },
  };
}

export function createMonthlySettlement(
  db: ErpDatabase,
  employeeId: string,
  monthKey: string,
  grossAmount: number,
  advanceRecovery: number
): { nextDb: ErpDatabase; error?: string } {
  const emp = db.employees.find((e) => e.id === employeeId);
  if (!emp) return { nextDb: db, error: "Employee not found." };
  if (emp.payType !== "monthly") {
    return { nextDb: db, error: "Selected employee is not a monthly salary worker." };
  }
  const duplicate = db.settlements.some(
    (s) => s.employeeId === employeeId && s.kind === "monthly" && s.periodLabel === monthKey && s.status !== "cancelled"
  );
  if (duplicate) {
    return { nextDb: db, error: `Monthly settlement for ${monthKey} already exists.` };
  }

  const activeAdvances = db.advances
    .filter((adv) => adv.employeeId === employeeId && adv.remainingBalance > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const maxRecoverable = activeAdvances.reduce((s, a) => s + a.remainingBalance, 0);
  const recovery = Math.max(0, Math.min(advanceRecovery, grossAmount, maxRecoverable));

  let rem = recovery;
  const settlementId = uid("set");
  const allocs: { id: string; settlementId: string; advanceId: string; amountRecovered: number }[] = [];
  const nextAdvances = db.advances.map((adv) => {
    if (adv.employeeId !== employeeId || adv.remainingBalance <= 0 || rem <= 0) return adv;
    const take = Math.min(adv.remainingBalance, rem);
    rem -= take;
    allocs.push({
      id: uid("alloc"),
      settlementId,
      advanceId: adv.id,
      amountRecovered: take,
    });
    return { ...adv, remainingBalance: adv.remainingBalance - take };
  });

  const settlement: Settlement = {
    id: settlementId,
    employeeId: emp.id,
    employeeNameSnapshot: emp.name,
    kind: "monthly",
    periodLabel: monthKey,
    fromDate: `${monthKey}-01`,
    toDate: `${monthKey}-28`,
    grossAmount,
    advanceDeducted: recovery,
    netAmount: Math.max(0, grossAmount - recovery),
    status: "due",
  };

  return {
    nextDb: {
      ...db,
      advances: nextAdvances,
      advAlloc: [...db.advAlloc, ...allocs],
      settlements: [settlement, ...db.settlements],
    },
  };
}

export function markSettlementsPaid(
  db: ErpDatabase,
  settlementIds: string[],
  paidDate: string,
  paidMode: PaymentMode
): ErpDatabase {
  const idSet = new Set(settlementIds);
  return {
    ...db,
    settlements: db.settlements.map((s) =>
      idSet.has(s.id) && s.status === "due"
        ? { ...s, status: "paid", paidDate, paidMode }
        : s
    ),
  };
}

export function undoSettlementPayment(db: ErpDatabase, settlementId: string): ErpDatabase {
  return {
    ...db,
    settlements: db.settlements.map((s) =>
      s.id === settlementId && s.status === "paid"
        ? { ...s, status: "due", paidDate: undefined, paidMode: undefined }
        : s
    ),
  };
}

export function cancelUnpaidSettlement(db: ErpDatabase, settlementId: string): ErpDatabase {
  const target = db.settlements.find((s) => s.id === settlementId);
  if (!target || target.status !== "due") return db;

  const allocsForSettlement = db.advAlloc.filter((a) => a.settlementId === settlementId);
  const restoredByAdv = new Map<string, number>();
  for (const al of allocsForSettlement) {
    restoredByAdv.set(al.advanceId, (restoredByAdv.get(al.advanceId) ?? 0) + al.amountRecovered);
  }

  return {
    ...db,
    advances: db.advances.map((adv) =>
      restoredByAdv.has(adv.id)
        ? { ...adv, remainingBalance: adv.remainingBalance + (restoredByAdv.get(adv.id) ?? 0) }
        : adv
    ),
    advAlloc: db.advAlloc.filter((a) => a.settlementId !== settlementId),
    attendance: db.attendance.map((att) =>
      att.settlementId === settlementId ? { ...att, settlementId: undefined } : att
    ),
    settlements: db.settlements.map((s) =>
      s.id === settlementId ? { ...s, status: "cancelled" } : s
    ),
  };
}

export function markFertilizerDone(
  db: ErpDatabase,
  itemId: string,
  actualCost: number,
  doneDate: string,
  postExpense: boolean,
  paymentMode: PaymentMode = "Cash"
): ErpDatabase {
  const fertCategory =
    db.expCats.find((c) => c.name.toLowerCase().includes("fert")) ?? db.expCats[0];
  let createdExpenseId: string | undefined;
  let nextExpenses = db.expenses;

  const updatedPlan: FertPlanItem[] = db.fertPlan.map((item) => {
    if (item.id !== itemId) return item;
    if (postExpense && fertCategory && actualCost > 0) {
      createdExpenseId = uid("exp");
      nextExpenses = [
        {
          id: createdExpenseId,
          date: doneDate,
          cropId: item.cropId,
          cropNameSnapshot: item.cropNameSnapshot,
          categoryId: fertCategory.id,
          categoryNameSnapshot: fertCategory.name,
          amount: actualCost,
          paymentMode,
          notes: `Fertilizer plan: ${item.product} (${item.quantity} ${item.unit})`,
        },
        ...nextExpenses,
      ];
    }
    return {
      ...item,
      status: "Done",
      doneDate,
      actualCost,
      linkedExpenseId: createdExpenseId,
    };
  });

  return {
    ...db,
    fertPlan: updatedPlan,
    expenses: nextExpenses,
  };
}

export function exportCsvRows(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escape = (val: string | number) => {
    const str = String(val ?? "");
    const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const csv = [headers.map(escape).join(","), ...rows.map((r) => r.map(escape).join(","))].join(
    "\r\n"
  );
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function activeEmployeesForDate(employees: Employee[], dateStr: string): Employee[] {
  return employees.filter((e) => {
    if (!e.active) return false;
    if (e.joiningDate && dateStr < e.joiningDate) return false;
    if (e.lastWorkingDay && dateStr > e.lastWorkingDay) return false;
    return true;
  });
}

export function getHomeExpenseTotal(homeExpenses: HomeExpense[]): number {
  return homeExpenses.reduce((s, h) => s + h.amount, 0);
}
