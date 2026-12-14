import React, { Component, ErrorInfo, ReactNode, useEffect, useMemo, useState } from "react";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import {
  LayoutDashboard,
  ArrowLeftRight,
  Users,
  Sprout,
  FileSpreadsheet,
  Home as HomeIcon,
  Settings,
  Lock,
  Download,
  Upload,
  Plus,
  Pencil,
  Trash2,
  Printer,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import {
  AttendanceCode,
  Crop,
  CropType,
  Employee,
  ErpDatabase,
  PaymentMode,
  PayType,
  Settlement,
} from "./types";
import {
  activeEmployeesForDate,
  attendanceCodeToMultiplier,
  cancelUnpaidSettlement,
  canDeleteCrop,
  canDeleteEmployee,
  canDeleteMasterItem,
  computeBalanceSheet,
  computeDashboard,
  createDailySettlement,
  createInitialDatabase,
  createMonthlySettlement,
  daysUntilDate,
  exportCsvRows,
  formatINR,
  formatIndianNumber,
  getFinancialYearLabel,
  markFertilizerDone,
  markSettlementsPaid,
  migrateDatabase,
  todayIso,
  uid,
  undoSettlementPayment,
} from "./engine";
import {
  decryptPayload,
  encryptPayload,
  EncryptedEnvelope,
  hasEncryptedVault,
  loadEncryptedVault,
  saveEncryptedVault,
  wipeEncryptedVault,
} from "./secureStore";

type TabKey = "dashboard" | "transactions" | "payroll" | "crops" | "reports" | "home" | "masters";

const PIE_COLORS = ["#1B4332", "#D4A373", "#2D6A4F", "#B91C1C", "#52796F", "#9A6B38"];
const AUTO_LOCK_MS = 2 * 60 * 1000;

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || "Unexpected application error." };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("NSN ERP ErrorBoundary:", error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="lock-screen">
          <div className="lock-card">
            <h2 style={{ marginTop: 0, color: "#B91C1C" }}>Application Recovery</h2>
            <p style={{ color: "#475569" }}>{this.state.message}</p>
            <button
              className="btn-primary"
              onClick={() => this.setState({ hasError: false, message: "" })}
            >
              Reload View
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <ErpShell />
    </AppErrorBoundary>
  );
}

function ErpShell() {
  const [hasVault, setHasVault] = useState<boolean | null>(null);
  const [envelope, setEnvelope] = useState<EncryptedEnvelope | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [confirmPassphrase, setConfirmPassphrase] = useState("");
  const [authError, setAuthError] = useState("");
  const [db, setDb] = useState<ErpDatabase | null>(null);
  const [activeKey, setActiveKey] = useState("");
  const [tab, setTab] = useState<TabKey>("dashboard");
  const [notice, setNotice] = useState("");

  // Transaction form state
  const [expDate, setExpDate] = useState(todayIso());
  const [expCropId, setExpCropId] = useState("");
  const [expCatId, setExpCatId] = useState("");
  const [expAmount, setExpAmount] = useState("");
  const [expMode, setExpMode] = useState<PaymentMode>("Cash");
  const [expNotes, setExpNotes] = useState("");

  const [revDate, setRevDate] = useState(todayIso());
  const [revCropId, setRevCropId] = useState("");
  const [revBuyerId, setRevBuyerId] = useState("");
  const [revQty, setRevQty] = useState("");
  const [revUnit, setRevUnit] = useState("kg");
  const [revRate, setRevRate] = useState("");
  const [revReceived, setRevReceived] = useState("");

  const [txSearch, setTxSearch] = useState("");
  const [txFrom, setTxFrom] = useState("");
  const [txTo, setTxTo] = useState("");

  // Payroll form state
  const [attDate, setAttDate] = useState(todayIso());
  const [attCropId, setAttCropId] = useState("");
  const [attCodes, setAttCodes] = useState<Record<string, AttendanceCode>>({});

  const [advEmpId, setAdvEmpId] = useState("");
  const [advDate, setAdvDate] = useState(todayIso());
  const [advAmount, setAdvAmount] = useState("");
  const [advNotes, setAdvNotes] = useState("");

  const [setEmpId, setSetEmpId] = useState("");
  const [setFrom, setSetFrom] = useState(todayIso());
  const [setTo, setSetTo] = useState(todayIso());
  const [setAdvRecovery, setSetAdvRecovery] = useState("0");
  const [monthlyEmpId, setMonthlyEmpId] = useState("");
  const [monthlyPeriod, setMonthlyPeriod] = useState(todayIso().slice(0, 7));
  const [monthlyGross, setMonthlyGross] = useState("");
  const [monthlyAdvRec, setMonthlyAdvRec] = useState("0");

  const [selectedSetIds, setSelectedSetIds] = useState<string[]>([]);
  const [payDate, setPayDate] = useState(todayIso());
  const [payMode, setPayMode] = useState<PaymentMode>("UPI");

  // Crop & Fertilizer state
  const [cropName, setCropName] = useState("");
  const [cropType, setCropType] = useState<CropType>("seasonal");
  const [cropBlock, setCropBlock] = useState("");
  const [cropArea, setCropArea] = useState("");
  const [cropStart, setCropStart] = useState(todayIso());
  const [cropHarvest, setCropHarvest] = useState("");
  const [editingCropId, setEditingCropId] = useState<string | null>(null);

  const [fertCropId, setFertCropId] = useState("");
  const [fertDate, setFertDate] = useState(todayIso());
  const [fertProduct, setFertProduct] = useState("");
  const [fertQty, setFertQty] = useState("");
  const [fertUnit, setFertUnit] = useState("kg");
  const [fertMethod, setFertMethod] = useState("Drip / Soil");
  const [fertEstCost, setFertEstCost] = useState("");

  // Home expense state
  const [homeDate, setHomeDate] = useState(todayIso());
  const [homeCatId, setHomeCatId] = useState("");
  const [homeAmount, setHomeAmount] = useState("");
  const [homeMode, setHomeMode] = useState<PaymentMode>("UPI");
  const [homeNotes, setHomeNotes] = useState("");

  // Masters: Employees & simple masters + Edit/Delete state
  const [empName, setEmpName] = useState("");
  const [empPhone, setEmpPhone] = useState("");
  const [empRole, setEmpRole] = useState("Field Worker");
  const [empPayType, setEmpPayType] = useState<PayType>("daily");
  const [empDailyWage, setEmpDailyWage] = useState("");
  const [empMonthlySal, setEmpMonthlySal] = useState("");
  const [empJoinDate, setEmpJoinDate] = useState(todayIso());
  const [editingEmpId, setEditingEmpId] = useState<string | null>(null);

  const [newExpCatName, setNewExpCatName] = useState("");
  const [editingExpCatId, setEditingExpCatId] = useState<string | null>(null);

  const [newBuyerName, setNewBuyerName] = useState("");
  const [editingBuyerId, setEditingBuyerId] = useState<string | null>(null);

  const [newHomeCatName, setNewHomeCatName] = useState("");
  const [editingHomeCatId, setEditingHomeCatId] = useState<string | null>(null);

  const [businessNameInput, setBusinessNameInput] = useState("");
  const [backupPassword, setBackupPassword] = useState("");

  useEffect(() => {
    (async () => {
      const exists = await hasEncryptedVault();
      const env = await loadEncryptedVault();
      setHasVault(exists);
      setEnvelope(env);
    })();
  }, []);

  useEffect(() => {
    if (!db) return;
    if (!expCropId && db.crops[0]) setExpCropId(db.crops[0].id);
    if (!expCatId && db.expCats[0]) setExpCatId(db.expCats[0].id);
    if (!revCropId) {
      const firstCrop = db.crops.find((c) => c.type !== "overhead") ?? db.crops[0];
      if (firstCrop) setRevCropId(firstCrop.id);
    }
    if (!revBuyerId && db.buyers[0]) setRevBuyerId(db.buyers[0].id);
    if (!attCropId) {
      const firstCrop = db.crops.find((c) => c.type !== "overhead") ?? db.crops[0];
      if (firstCrop) setAttCropId(firstCrop.id);
    }
    if (!fertCropId) {
      const firstCrop = db.crops.find((c) => c.type !== "overhead") ?? db.crops[0];
      if (firstCrop) setFertCropId(firstCrop.id);
    }
    if (!homeCatId && db.homeCats[0]) setHomeCatId(db.homeCats[0].id);
    setBusinessNameInput(db.settings.businessName);
  }, [db]);

  useEffect(() => {
    if (!db || !activeKey) return;
    let cancelled = false;
    (async () => {
      try {
        const envNext = await encryptPayload(JSON.stringify(db), activeKey);
        if (!cancelled) {
          await saveEncryptedVault(envNext);
          setEnvelope(envNext);
          setHasVault(true);
        }
      } catch (err) {
        console.error("Failed to save vault:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [db, activeKey]);

  useEffect(() => {
    if (!db) return;
    let hiddenAt: number | null = null;
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
      } else if (document.visibilityState === "visible" && hiddenAt !== null) {
        if (Date.now() - hiddenAt >= AUTO_LOCK_MS) {
          lockVault();
        }
        hiddenAt = null;
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [db]);

  function lockVault(): void {
    setDb(null);
    setActiveKey("");
    setPassphrase("");
    setConfirmPassphrase("");
    setAuthError("");
  }

  async function handleCreateVault(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setAuthError("");
    if (passphrase.length < 8) {
      setAuthError("Passphrase must be at least 8 characters.");
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setAuthError("Passphrases do not match.");
      return;
    }
    const fresh = createInitialDatabase("NSN Farms");
    const envNext = await encryptPayload(JSON.stringify(fresh), passphrase);
    await saveEncryptedVault(envNext);
    setEnvelope(envNext);
    setHasVault(true);
    setActiveKey(passphrase);
    setDb(fresh);
    setPassphrase("");
    setConfirmPassphrase("");
  }

  async function handleUnlockVault(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setAuthError("");
    if (!envelope) return;
    try {
      const jsonText = await decryptPayload(envelope, passphrase);
      const parsed = migrateDatabase(JSON.parse(jsonText) as Partial<ErpDatabase>);
      setActiveKey(passphrase);
      setDb(parsed);
      setPassphrase("");
    } catch {
      setAuthError("Incorrect passphrase. Decryption failed.");
    }
  }

  const dashboard = useMemo(() => (db ? computeDashboard(db) : null), [db]);
  const balanceSheet = useMemo(() => (db ? computeBalanceSheet(db) : null), [db]);

  if (hasVault === null) {
    return <div className="lock-screen"><div className="lock-card">Loading vault...</div></div>;
  }

  if (!db) {
    return (
      <div className="lock-screen">
        <div className="lock-card">
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#1B4332" }}>
            <Lock size={22} />
            <h2 style={{ margin: 0 }}>
              {hasVault ? "NSN Farms ERP Unlock" : "Create Encrypted Vault"}
            </h2>
          </div>
          <p style={{ fontSize: "0.86rem", color: "#64748b" }}>
            All data is encrypted locally on this device (AES-256-GCM, PBKDF2 250,000 iterations).
            No data leaves your device.
          </p>
          {!hasVault ? (
            <form onSubmit={handleCreateVault} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="field">
                <label>Create Passphrase (min. 8 characters)</label>
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label>Confirm Passphrase</label>
                <input
                  type="password"
                  value={confirmPassphrase}
                  onChange={(e) => setConfirmPassphrase(e.target.value)}
                  required
                />
              </div>
              {authError && <div className="pill pill-warn">{authError}</div>}
              <button type="submit" className="btn-primary">Create & Open ERP</button>
            </form>
          ) : (
            <form onSubmit={handleUnlockVault} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className="field">
                <label>Enter Passphrase</label>
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  required
                />
              </div>
              {authError && <div className="pill pill-warn">{authError}</div>}
              <button type="submit" className="btn-primary">Unlock</button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const daysSinceBackup = db.settings.lastBackupAt
    ? Math.floor((Date.now() - new Date(db.settings.lastBackupAt).getTime()) / (1000 * 60 * 60 * 24))
    : null;
  const needsBackupReminder = daysSinceBackup === null || daysSinceBackup >= 7;

  function addExpense(e: React.FormEvent): void {
    e.preventDefault();
    if (!db) return;
    const amt = Number(expAmount);
    if (!amt || amt <= 0) return;
    const crop = db.crops.find((c) => c.id === expCropId) ?? db.crops[0];
    const cat = db.expCats.find((c) => c.id === expCatId) ?? db.expCats[0];
    setDb({
      ...db,
      expenses: [
        {
          id: uid("exp"),
          date: expDate,
          cropId: crop.id,
          cropNameSnapshot: crop.name,
          categoryId: cat?.id ?? "cat_misc",
          categoryNameSnapshot: cat?.name ?? "Misc",
          amount: amt,
          paymentMode: expMode,
          notes: expNotes.trim(),
        },
        ...db.expenses,
      ],
    });
    setExpAmount("");
    setExpNotes("");
    setNotice("Farm expense recorded.");
  }

  function deleteExpense(id: string): void {
    if (!db) return;
    setDb({ ...db, expenses: db.expenses.filter((x) => x.id !== id) });
  }

  function addRevenue(e: React.FormEvent): void {
    e.preventDefault();
    if (!db) return;
    const qty = Number(revQty);
    const rate = Number(revRate);
    if (!qty || qty <= 0 || !rate || rate <= 0) return;
    const amount = qty * rate;
    const received = revReceived === "" ? amount : Math.max(0, Math.min(amount, Number(revReceived)));
    const crop = db.crops.find((c) => c.id === revCropId) ?? db.crops[0];
    const buyer = db.buyers.find((b) => b.id === revBuyerId) ?? db.buyers[0];
    setDb({
      ...db,
      revenues: [
        {
          id: uid("rev"),
          date: revDate,
          cropId: crop.id,
          cropNameSnapshot: crop.name,
          buyerId: buyer?.id ?? "buyer_local",
          buyerNameSnapshot: buyer?.name ?? "Buyer",
          quantity: qty,
          unit: revUnit,
          rate,
          amount,
          amountReceived: received,
        },
        ...db.revenues,
      ],
    });
    setRevQty("");
    setRevRate("");
    setRevReceived("");
    setNotice("Harvest revenue recorded.");
  }

  function deleteRevenue(id: string): void {
    if (!db) return;
    setDb({ ...db, revenues: db.revenues.filter((x) => x.id !== id) });
  }

  function saveBatchAttendance(): void {
    if (!db) return;
    const crop = db.crops.find((c) => c.id === attCropId) ?? db.crops[0];
    const activeDaily = activeEmployeesForDate(db.employees, attDate).filter(
      (e) => e.payType === "daily"
    );
    const updatedAtt = [...db.attendance];

    for (const emp of activeDaily) {
      const existingIdx = updatedAtt.findIndex(
        (a) => a.employeeId === emp.id && a.date === attDate
      );
      if (existingIdx >= 0 && updatedAtt[existingIdx].settlementId) {
        continue;
      }
      const code = attCodes[emp.id] ?? "P";
      const mult = attendanceCodeToMultiplier(code);
      const lockedWage = emp.dailyWage * mult;
      const record = {
        id: existingIdx >= 0 ? updatedAtt[existingIdx].id : uid("att"),
        employeeId: emp.id,
        employeeNameSnapshot: emp.name,
        cropId: crop.id,
        cropNameSnapshot: crop.name,
        date: attDate,
        code,
        multiplier: mult,
        lockedWage,
      };
      if (existingIdx >= 0) updatedAtt[existingIdx] = record;
      else updatedAtt.unshift(record);
    }

    setDb({ ...db, attendance: updatedAtt });
    setNotice(`Batch attendance saved for ${attDate}.`);
  }

  function addAdvance(e: React.FormEvent): void {
    e.preventDefault();
    if (!db) return;
    const amt = Number(advAmount);
    const emp = db.employees.find((x) => x.id === advEmpId);
    if (!emp || !amt || amt <= 0) return;
    setDb({
      ...db,
      advances: [
        {
          id: uid("adv"),
          employeeId: emp.id,
          employeeNameSnapshot: emp.name,
          date: advDate,
          amount: amt,
          remainingBalance: amt,
          notes: advNotes.trim(),
        },
        ...db.advances,
      ],
    });
    setAdvAmount("");
    setAdvNotes("");
    setNotice(`Advance of ${formatINR(amt)} recorded for ${emp.name}.`);
  }

  function handleCreateDailySettlement(e: React.FormEvent): void {
    e.preventDefault();
    if (!db) return;
    const res = createDailySettlement(
      db,
      setEmpId,
      setFrom,
      setTo,
      Number(setAdvRecovery) || 0
    );
    if (res.error) {
      setNotice(res.error);
      return;
    }
    setDb(res.nextDb);
    setNotice("Daily settlement generated; attendance locked and FIFO advances allocated.");
  }

  function handleCreateMonthlySettlement(e: React.FormEvent): void {
    e.preventDefault();
    if (!db) return;
    const emp = db.employees.find((x) => x.id === monthlyEmpId);
    const gross = monthlyGross ? Number(monthlyGross) : emp?.monthlySalary ?? 0;
    const res = createMonthlySettlement(
      db,
      monthlyEmpId,
      monthlyPeriod,
      gross,
      Number(monthlyAdvRec) || 0
    );
    if (res.error) {
      setNotice(res.error);
      return;
    }
    setDb(res.nextDb);
    setMonthlyGross("");
    setMonthlyAdvRec("0");
    setNotice("Monthly salary settlement created.");
  }

  function generatePayslipPdf(s: Settlement): void {
    if (!db) return;
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    doc.setFontSize(16);
    doc.text(db.settings.businessName, 14, 18);
    doc.setFontSize(11);
    doc.text("Wage Settlement / Payslip Receipt", 14, 25);
    autoTable(doc, {
      startY: 32,
      head: [["Field", "Details"]],
      body: [
        ["Settlement ID", s.id],
        ["Employee", s.employeeNameSnapshot],
        ["Pay Kind", s.kind.toUpperCase()],
        ["Period", s.periodLabel],
        ["Gross Wages", formatINR(s.grossAmount)],
        ["Advance Recovered", formatINR(s.advanceDeducted)],
        ["Net Payable", formatINR(s.netAmount)],
        ["Status", s.status.toUpperCase()],
        ["Paid Date / Mode", s.status === "paid" ? `${s.paidDate ?? ""} (${s.paidMode ?? ""})` : "Pending"],
      ],
    });
    doc.save(`payslip_${s.employeeNameSnapshot.replace(/\s+/g, "_")}_${s.periodLabel}.pdf`);
  }

  function saveCrop(e: React.FormEvent): void {
    e.preventDefault();
    if (!db || !cropName.trim()) return;
    const area = Number(cropArea) || 0;
    if (editingCropId) {
      const target = db.crops.find((c) => c.id === editingCropId);
      if (!target) return;
      const updatedName = cropName.trim();
      setDb({
        ...db,
        crops: db.crops.map((c) =>
          c.id === editingCropId
            ? {
                ...c,
                name: updatedName,
                type: c.isProtected ? "overhead" : cropType,
                block: cropBlock.trim() || c.block,
                areaAcres: area,
                startDate: cropStart,
                plannedHarvestDate: cropHarvest || undefined,
              }
            : c
        ),
        expenses: db.expenses.map((ex) =>
          ex.cropId === editingCropId ? { ...ex, cropNameSnapshot: updatedName } : ex
        ),
        revenues: db.revenues.map((rv) =>
          rv.cropId === editingCropId ? { ...rv, cropNameSnapshot: updatedName } : rv
        ),
        attendance: db.attendance.map((at) =>
          at.cropId === editingCropId ? { ...at, cropNameSnapshot: updatedName } : at
        ),
        fertPlan: db.fertPlan.map((fp) =>
          fp.cropId === editingCropId ? { ...fp, cropNameSnapshot: updatedName } : fp
        ),
      });
      setEditingCropId(null);
      setNotice("Crop updated.");
    } else {
      const created: Crop = {
        id: uid("crop"),
        name: cropName.trim(),
        type: cropType,
        block: cropBlock.trim() || "Main Block",
        areaAcres: area,
        startDate: cropStart,
        plannedHarvestDate: cropHarvest || undefined,
        status: "active",
      };
      setDb({ ...db, crops: [...db.crops, created] });
      setNotice("Crop added.");
    }
    setCropName("");
    setCropBlock("");
    setCropArea("");
    setCropHarvest("");
  }

  function startEditCrop(c: Crop): void {
    setEditingCropId(c.id);
    setCropName(c.name);
    setCropType(c.type);
    setCropBlock(c.block);
    setCropArea(String(c.areaAcres));
    setCropStart(c.startDate);
    setCropHarvest(c.plannedHarvestDate ?? "");
  }

  function handleDeleteCrop(cropId: string): void {
    if (!db) return;
    const check = canDeleteCrop(db, cropId);
    if (!check.allowed) {
      setNotice(check.reason ?? "Cannot delete crop.");
      return;
    }
    setDb({ ...db, crops: db.crops.filter((c) => c.id !== cropId) });
    setNotice("Crop deleted.");
  }

  function addFertPlanItem(e: React.FormEvent): void {
    e.preventDefault();
    if (!db || !fertProduct.trim()) return;
    const crop = db.crops.find((c) => c.id === fertCropId) ?? db.crops[0];
    setDb({
      ...db,
      fertPlan: [
        {
          id: uid("fert"),
          cropId: crop.id,
          cropNameSnapshot: crop.name,
          plannedDate: fertDate,
          product: fertProduct.trim(),
          quantity: Number(fertQty) || 0,
          unit: fertUnit,
          method: fertMethod.trim() || "Drip / Soil",
          estimatedCost: Number(fertEstCost) || 0,
          status: "Planned",
        },
        ...db.fertPlan,
      ],
    });
    setFertProduct("");
    setFertQty("");
    setFertEstCost("");
  }

  function addHomeExpense(e: React.FormEvent): void {
    e.preventDefault();
    if (!db) return;
    const amt = Number(homeAmount);
    if (!amt || amt <= 0) return;
    const cat = db.homeCats.find((c) => c.id === homeCatId) ?? db.homeCats[0];
    setDb({
      ...db,
      homeExpenses: [
        {
          id: uid("hexp"),
          date: homeDate,
          categoryId: cat?.id ?? "hcat_groc",
          categoryNameSnapshot: cat?.name ?? "Grocery",
          amount: amt,
          paymentMode: homeMode,
          notes: homeNotes.trim(),
        },
        ...db.homeExpenses,
      ],
    });
    setHomeAmount("");
    setHomeNotes("");
  }

  function deleteHomeExpense(id: string): void {
    if (!db) return;
    setDb({ ...db, homeExpenses: db.homeExpenses.filter((h) => h.id !== id) });
  }

  function saveEmployee(e: React.FormEvent): void {
    e.preventDefault();
    if (!db || !empName.trim()) return;
    const dWage = Number(empDailyWage) || 0;
    const mSal = Number(empMonthlySal) || 0;

    if (editingEmpId) {
      setDb({
        ...db,
        employees: db.employees.map((emp) =>
          emp.id === editingEmpId
            ? {
                ...emp,
                name: empName.trim(),
                phone: empPhone.trim(),
                role: empRole.trim(),
                payType: empPayType,
                dailyWage: dWage,
                monthlySalary: mSal,
                joiningDate: empJoinDate,
              }
            : emp
        ),
      });
      setEditingEmpId(null);
      setNotice("Employee updated (wage edits apply to future attendance entries).");
    } else {
      const created: Employee = {
        id: uid("emp"),
        name: empName.trim(),
        phone: empPhone.trim(),
        role: empRole.trim() || "Field Worker",
        payType: empPayType,
        dailyWage: dWage,
        monthlySalary: mSal,
        joiningDate: empJoinDate,
        active: true,
      };
      setDb({ ...db, employees: [...db.employees, created] });
      setNotice("Employee added.");
    }
    setEmpName("");
    setEmpPhone("");
    setEmpDailyWage("");
    setEmpMonthlySal("");
  }

  function startEditEmployee(emp: Employee): void {
    setEditingEmpId(emp.id);
    setEmpName(emp.name);
    setEmpPhone(emp.phone);
    setEmpRole(emp.role);
    setEmpPayType(emp.payType);
    setEmpDailyWage(String(emp.dailyWage));
    setEmpMonthlySal(String(emp.monthlySalary));
    setEmpJoinDate(emp.joiningDate);
  }

  function delimitEmployee(empId: string): void {
    if (!db) return;
    setDb({
      ...db,
      employees: db.employees.map((e) =>
        e.id === empId ? { ...e, active: false, lastWorkingDay: todayIso() } : e
      ),
    });
    setNotice("Employee delimited (marked inactive with last working day).");
  }

  function reactivateEmployee(empId: string): void {
    if (!db) return;
    setDb({
      ...db,
      employees: db.employees.map((e) =>
        e.id === empId ? { ...e, active: true, lastWorkingDay: undefined } : e
      ),
    });
    setNotice("Employee reactivated.");
  }

  function handleDeleteEmployee(empId: string): void {
    if (!db) return;
    const check = canDeleteEmployee(db, empId);
    if (!check.allowed) {
      setNotice(check.reason ?? "Cannot delete employee with history.");
      return;
    }
    setDb({ ...db, employees: db.employees.filter((e) => e.id !== empId) });
    setNotice("Employee record deleted.");
  }

  function saveSimpleMaster(
    kind: "exp" | "buyer" | "home",
    nameVal: string,
    editingId: string | null,
    clearForm: () => void
  ): void {
    if (!db || !nameVal.trim()) return;
    const trimmed = nameVal.trim();
    if (kind === "exp") {
      if (editingId) {
        setDb({
          ...db,
          expCats: db.expCats.map((c) => (c.id === editingId ? { ...c, name: trimmed } : c)),
          expenses: db.expenses.map((ex) =>
            ex.categoryId === editingId ? { ...ex, categoryNameSnapshot: trimmed } : ex
          ),
        });
      } else {
        setDb({
          ...db,
          expCats: [...db.expCats, { id: uid("ecat"), name: trimmed, active: true }],
        });
      }
    } else if (kind === "buyer") {
      if (editingId) {
        setDb({
          ...db,
          buyers: db.buyers.map((b) => (b.id === editingId ? { ...b, name: trimmed } : b)),
          revenues: db.revenues.map((rv) =>
            rv.buyerId === editingId ? { ...rv, buyerNameSnapshot: trimmed } : rv
          ),
        });
      } else {
        setDb({
          ...db,
          buyers: [...db.buyers, { id: uid("buyer"), name: trimmed, active: true }],
        });
      }
    } else if (kind === "home") {
      if (editingId) {
        setDb({
          ...db,
          homeCats: db.homeCats.map((h) => (h.id === editingId ? { ...h, name: trimmed } : h)),
          homeExpenses: db.homeExpenses.map((he) =>
            he.categoryId === editingId ? { ...he, categoryNameSnapshot: trimmed } : he
          ),
        });
      } else {
        setDb({
          ...db,
          homeCats: [...db.homeCats, { id: uid("hcat"), name: trimmed, active: true }],
        });
      }
    }
    clearForm();
    setNotice("Master record saved.");
  }

  function toggleMasterActive(kind: "exp" | "buyer" | "home", id: string): void {
    if (!db) return;
    if (kind === "exp") {
      setDb({
        ...db,
        expCats: db.expCats.map((c) => (c.id === id ? { ...c, active: !c.active } : c)),
      });
    } else if (kind === "buyer") {
      setDb({
        ...db,
        buyers: db.buyers.map((b) => (b.id === id ? { ...b, active: !b.active } : b)),
      });
    } else {
      setDb({
        ...db,
        homeCats: db.homeCats.map((h) => (h.id === id ? { ...h, active: !h.active } : h)),
      });
    }
  }

  function deleteSimpleMaster(kind: "exp" | "buyer" | "home", id: string): void {
    if (!db) return;
    if (kind === "exp") {
      const used = new Set(db.expenses.map((e) => e.categoryId));
      const check = canDeleteMasterItem(db.expCats, id, used, "Expense category");
      if (!check.allowed) return setNotice(check.reason ?? "Cannot delete.");
      setDb({ ...db, expCats: db.expCats.filter((c) => c.id !== id) });
    } else if (kind === "buyer") {
      const used = new Set(db.revenues.map((r) => r.buyerId));
      const check = canDeleteMasterItem(db.buyers, id, used, "Buyer");
      if (!check.allowed) return setNotice(check.reason ?? "Cannot delete.");
      setDb({ ...db, buyers: db.buyers.filter((b) => b.id !== id) });
    } else {
      const used = new Set(db.homeExpenses.map((h) => h.categoryId));
      const check = canDeleteMasterItem(db.homeCats, id, used, "Home category");
      if (!check.allowed) return setNotice(check.reason ?? "Cannot delete.");
      setDb({ ...db, homeCats: db.homeCats.filter((h) => h.id !== id) });
    }
    setNotice("Master record deleted.");
  }

  async function handleExportBackup(): Promise<void> {
    if (!db) return;
    const stampedDb: ErpDatabase = {
      ...db,
      settings: { ...db.settings, lastBackupAt: new Date().toISOString() },
    };
    setDb(stampedDb);

    let payloadToSave: string;
    let fileSuffix: string;
    if (backupPassword.trim().length >= 8) {
      const enc = await encryptPayload(JSON.stringify(stampedDb), backupPassword.trim());
      payloadToSave = JSON.stringify({ encryptedBackup: true, envelope: enc }, null, 2);
      fileSuffix = "encrypted";
    } else {
      payloadToSave = JSON.stringify(stampedDb, null, 2);
      fileSuffix = "plain";
    }

    const blob = new Blob([payloadToSave], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${db.settings.businessName.replace(/\s+/g, "_")}_backup_${todayIso()}_${fileSuffix}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice("Backup exported.");
  }

  async function handleRestoreBackupFile(e: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = JSON.parse(text);
    let rawDb: Partial<ErpDatabase>;

    if (parsed.encryptedBackup && parsed.envelope) {
      if (backupPassword.trim().length < 8) {
        setNotice("Enter the backup password (min. 8 chars) before restoring an encrypted backup.");
        return;
      }
      const plainJson = await decryptPayload(parsed.envelope, backupPassword.trim());
      rawDb = JSON.parse(plainJson);
    } else {
      rawDb = parsed;
    }

    const migrated = migrateDatabase(rawDb);
    setDb(migrated);
    setNotice("Backup restored cleanly.");
    e.target.value = "";
  }

  async function handleWipeVault(): Promise<void> {
    await wipeEncryptedVault();
    setHasVault(false);
    setEnvelope(null);
    lockVault();
  }

  function exportErpPdf(): void {
    if (!db || !dashboard || !balanceSheet) return;
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    doc.setFontSize(16);
    doc.text(`${db.settings.businessName} — ERP Report (${getFinancialYearLabel()})`, 14, 16);
    doc.setFontSize(10);
    doc.text(`Generated: ${todayIso()} | Balance Sheet Balanced: ${balanceSheet.isBalanced ? "YES" : "NO"}`, 14, 22);

    autoTable(doc, {
      startY: 28,
      head: [["Metric", "Amount"]],
      body: [
        ["Total Revenue", formatINR(dashboard.totalRevenue)],
        ["Receivables Pending", formatINR(dashboard.receivables)],
        ["Direct Farm Expenses", formatINR(dashboard.directExpenses)],
        ["Overhead Expenses", formatINR(dashboard.overheadExpenses)],
        ["Total Labour Cost", formatINR(dashboard.labourCost)],
        ["Net Profit / Loss", formatINR(dashboard.netProfit)],
        ["Balance Sheet Assets", formatINR(balanceSheet.totalAssets)],
        ["Liabilities + Equity", formatINR(balanceSheet.liabilitiesPlusEquity)],
      ],
    });

    autoTable(doc, {
      startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8,
      head: [["Crop", "Revenue", "Direct Exp", "Labour", "Overhead", "Profit", "ROI %"]],
      body: dashboard.cropRows.map((r) => [
        r.crop.name,
        formatINR(r.revenue),
        formatINR(r.directExpenses),
        formatINR(r.directLabour),
        formatINR(r.allocatedOverhead),
        formatINR(r.profit),
        r.roiPct === null ? "N/A" : `${formatIndianNumber(r.roiPct, 1)}%`,
      ]),
    });

    doc.save(`${db.settings.businessName.replace(/\s+/g, "_")}_ERP_Report_${todayIso()}.pdf`);
  }

  const navItems: { key: TabKey; label: string; icon: ReactNode }[] = [
    { key: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={18} /> },
    { key: "transactions", label: "Transactions", icon: <ArrowLeftRight size={18} /> },
    { key: "payroll", label: "Payroll", icon: <Users size={18} /> },
    { key: "crops", label: "Crops", icon: <Sprout size={18} /> },
    { key: "reports", label: "Reports", icon: <FileSpreadsheet size={18} /> },
    { key: "home", label: "Home", icon: <HomeIcon size={18} /> },
    { key: "masters", label: "Masters", icon: <Settings size={18} /> },
  ];

  const filteredExpenses = db.expenses.filter((x) => {
    if (txFrom && x.date < txFrom) return false;
    if (txTo && x.date > txTo) return false;
    if (txSearch.trim()) {
      const q = txSearch.toLowerCase();
      return (
        x.cropNameSnapshot.toLowerCase().includes(q) ||
        x.categoryNameSnapshot.toLowerCase().includes(q) ||
        x.notes.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const filteredRevenues = db.revenues.filter((x) => {
    if (txFrom && x.date < txFrom) return false;
    if (txTo && x.date > txTo) return false;
    if (txSearch.trim()) {
      const q = txSearch.toLowerCase();
      return (
        x.cropNameSnapshot.toLowerCase().includes(q) ||
        x.buyerNameSnapshot.toLowerCase().includes(q)
      );
    }
    return true;
  });

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-box">
          <div className="brand-title">{db.settings.businessName}</div>
          <div className="brand-sub">{getFinancialYearLabel()} • Local Encrypted ERP</div>
        </div>
        <div className="nav-list">
          {navItems.map((item) => (
            <button
              key={item.key}
              className={`nav-btn ${tab === item.key ? "active" : ""}`}
              onClick={() => setTab(item.key)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </div>
        <button className="btn-secondary" style={{ marginTop: 12 }} onClick={lockVault}>
          <Lock size={16} /> Lock App
        </button>
      </aside>

      <main className="main-area">
        <div className="top-bar">
          <h1 className="page-title">
            {navItems.find((n) => n.key === tab)?.label} — {db.settings.businessName}
          </h1>
          <div className="badge-row">
            {needsBackupReminder && (
              <span className="pill pill-warn">
                <AlertTriangle size={14} /> Weekly backup due
              </span>
            )}
            <span className="pill pill-ok">
              <CheckCircle2 size={14} /> Local AES-256 Vault
            </span>
          </div>
        </div>

        {notice && (
          <div className="card" style={{ borderLeft: "4px solid #1B4332", padding: "10px 14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <span>{notice}</span>
              <button className="btn-sm btn-secondary" onClick={() => setNotice("")}>Dismiss</button>
            </div>
          </div>
        )}

        {tab === "dashboard" && dashboard && (
          <>
            <div className="kpi-grid">
              <div className="card">
                <div className="kpi-label">Revenue</div>
                <div className="kpi-value pos">{formatINR(dashboard.totalRevenue)}</div>
              </div>
              <div className="card">
                <div className="kpi-label">Direct Farm Expenses</div>
                <div className="kpi-value neg">{formatINR(dashboard.directExpenses)}</div>
              </div>
              <div className="card">
                <div className="kpi-label">Labour Costs</div>
                <div className="kpi-value gold-text">{formatINR(dashboard.labourCost)}</div>
              </div>
              <div className="card">
                <div className="kpi-label">Net Profit / Loss</div>
                <div className={`kpi-value ${dashboard.netProfit >= 0 ? "pos" : "neg"}`}>
                  {formatINR(dashboard.netProfit)}
                </div>
              </div>
            </div>

            <div className="grid-2">
              <div className="card">
                <h3 className="card-title">6-Month Cash Flow</h3>
                <div style={{ width: "100%", height: 260 }}>
                  <ResponsiveContainer>
                    <BarChart data={dashboard.monthlySeries}>
                      <XAxis dataKey="month" />
                      <YAxis />
                      <Tooltip formatter={(v) => formatINR(Number(v))} />
                      <Legend />
                      <Bar dataKey="revenue" name="Revenue In" fill="#1B4332" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="outflow" name="Cash Outflow" fill="#B91C1C" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="card">
                <h3 className="card-title">Expenses by Category</h3>
                <div style={{ width: "100%", height: 260 }}>
                  {dashboard.expenseByCategory.length === 0 ? (
                    <p style={{ color: "#64748b" }}>No farm expenses recorded yet.</p>
                  ) : (
                    <ResponsiveContainer>
                      <PieChart>
                        <Pie
                          data={dashboard.expenseByCategory}
                          dataKey="value"
                          nameKey="name"
                          outerRadius={85}
                          label
                        >
                          {dashboard.expenseByCategory.map((_, idx) => (
                            <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v) => formatINR(Number(v))} />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {tab === "transactions" && (
          <>
            <div className="grid-2">
              <form className="card" onSubmit={addExpense}>
                <h3 className="card-title">Quick Add Farm Expense</h3>
                <div className="form-grid">
                  <div className="field">
                    <label>Date</label>
                    <input type="date" value={expDate} onChange={(e) => setExpDate(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label>Crop / Overhead</label>
                    <select value={expCropId} onChange={(e) => setExpCropId(e.target.value)}>
                      {db.crops.map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Category</label>
                    <select value={expCatId} onChange={(e) => setExpCatId(e.target.value)}>
                      {db.expCats.filter((c) => c.active).map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Amount (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Mode</label>
                    <select value={expMode} onChange={(e) => setExpMode(e.target.value as PaymentMode)}>
                      <option>Cash</option>
                      <option>UPI</option>
                      <option>Bank Transfer</option>
                      <option>Cheque</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>Notes</label>
                    <input value={expNotes} onChange={(e) => setExpNotes(e.target.value)} />
                  </div>
                </div>
                <button type="submit" className="btn-primary" style={{ marginTop: 12 }}>
                  <Plus size={16} /> Save Expense
                </button>
              </form>

              <form className="card" onSubmit={addRevenue}>
                <h3 className="card-title">Quick Add Harvest Revenue</h3>
                <div className="form-grid">
                  <div className="field">
                    <label>Date</label>
                    <input type="date" value={revDate} onChange={(e) => setRevDate(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label>Crop</label>
                    <select value={revCropId} onChange={(e) => setRevCropId(e.target.value)}>
                      {db.crops.filter((c) => c.type !== "overhead").map((c) => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Buyer</label>
                    <select value={revBuyerId} onChange={(e) => setRevBuyerId(e.target.value)}>
                      {db.buyers.filter((b) => b.active).map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Quantity</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={revQty}
                      onChange={(e) => setRevQty(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Unit</label>
                    <input value={revUnit} onChange={(e) => setRevUnit(e.target.value)} />
                  </div>
                  <div className="field">
                    <label>Rate (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={revRate}
                      onChange={(e) => setRevRate(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field">
                    <label>Amount Received (₹, blank = full)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={revReceived}
                      onChange={(e) => setRevReceived(e.target.value)}
                    />
                  </div>
                </div>
                <button type="submit" className="btn-primary" style={{ marginTop: 12 }}>
                  <Plus size={16} /> Save Revenue
                </button>
              </form>
            </div>

            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Ledger Filter</h3>
                <div className="form-grid" style={{ flex: 1, maxWidth: 620 }}>
                  <input
                    placeholder="Search crop, category, buyer, notes..."
                    value={txSearch}
                    onChange={(e) => setTxSearch(e.target.value)}
                  />
                  <input type="date" value={txFrom} onChange={(e) => setTxFrom(e.target.value)} />
                  <input type="date" value={txTo} onChange={(e) => setTxTo(e.target.value)} />
                </div>
              </div>

              <h4>Expenses</h4>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Crop</th>
                      <th>Category</th>
                      <th>Notes</th>
                      <th className="num">Amount</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredExpenses.map((ex) => (
                      <tr key={ex.id}>
                        <td>{ex.date}</td>
                        <td>{ex.cropNameSnapshot}</td>
                        <td>{ex.categoryNameSnapshot}</td>
                        <td>{ex.notes}</td>
                        <td className="num neg">{formatINR(ex.amount)}</td>
                        <td>
                          <button className="btn-sm btn-danger" onClick={() => deleteExpense(ex.id)}>
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <h4 style={{ marginTop: 20 }}>Revenues & Receivables</h4>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Crop</th>
                      <th>Buyer</th>
                      <th className="num">Total</th>
                      <th className="num">Received</th>
                      <th className="num">Pending</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRevenues.map((rv) => (
                      <tr key={rv.id}>
                        <td>{rv.date}</td>
                        <td>{rv.cropNameSnapshot}</td>
                        <td>{rv.buyerNameSnapshot}</td>
                        <td className="num">{formatINR(rv.amount)}</td>
                        <td className="num pos">{formatINR(rv.amountReceived)}</td>
                        <td className="num neg">{formatINR(Math.max(0, rv.amount - rv.amountReceived))}</td>
                        <td>
                          <button className="btn-sm btn-danger" onClick={() => deleteRevenue(rv.id)}>
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === "payroll" && (
          <>
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Batch Daily Attendance</h3>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} style={{ width: "auto" }} />
                  <select value={attCropId} onChange={(e) => setAttCropId(e.target.value)} style={{ width: "auto" }}>
                    {db.crops.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                  <button className="btn-primary" onClick={saveBatchAttendance}>Save Attendance</button>
                </div>
              </div>
              <p style={{ fontSize: "0.82rem", color: "#64748b" }}>
                Multipliers: A = 0, H = 0.5, P = 1, OT = 1.5, DB = 2. Settled entries are locked.
              </p>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Worker</th>
                      <th className="num">Daily Wage</th>
                      <th>Code</th>
                      <th>Settlement Lock</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeEmployeesForDate(db.employees, attDate)
                      .filter((e) => e.payType === "daily")
                      .map((emp) => {
                        const existing = db.attendance.find(
                          (a) => a.employeeId === emp.id && a.date === attDate
                        );
                        const currentCode: AttendanceCode =
                          attCodes[emp.id] ?? existing?.code ?? "P";
                        return (
                          <tr key={emp.id}>
                            <td>{emp.name}</td>
                            <td className="num">{formatINR(existing?.lockedWage ?? emp.dailyWage * attendanceCodeToMultiplier(currentCode))}</td>
                            <td>
                              <select
                                disabled={Boolean(existing?.settlementId)}
                                value={currentCode}
                                onChange={(e) =>
                                  setAttCodes({
                                    ...attCodes,
                                    [emp.id]: e.target.value as AttendanceCode,
                                  })
                                }
                              >
                                <option value="P">P (1.0x)</option>
                                <option value="H">H (0.5x)</option>
                                <option value="A">A (0.0x)</option>
                                <option value="OT">OT (1.5x)</option>
                                <option value="DB">DB (2.0x)</option>
                              </select>
                            </td>
                            <td>{existing?.settlementId ? "Locked (Settled)" : "Open"}</td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid-2">
              <form className="card" onSubmit={addAdvance}>
                <h3 className="card-title">Record Cash Advance (FIFO Recovery)</h3>
                <div className="form-grid">
                  <div className="field">
                    <label>Employee</label>
                    <select value={advEmpId} onChange={(e) => setAdvEmpId(e.target.value)} required>
                      <option value="">Select employee</option>
                      {db.employees.map((e) => (
                        <option key={e.id} value={e.id}>{e.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>Date</label>
                    <input type="date" value={advDate} onChange={(e) => setAdvDate(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label>Amount (₹)</label>
                    <input type="number" min="0" step="0.01" value={advAmount} onChange={(e) => setAdvAmount(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label>Notes</label>
                    <input value={advNotes} onChange={(e) => setAdvNotes(e.target.value)} />
                  </div>
                </div>
                <button type="submit" className="btn-primary" style={{ marginTop: 12 }}>Save Advance</button>
              </form>

              <form className="card" onSubmit={handleCreateDailySettlement}>
                <h3 className="card-title">Create Daily-Wage Settlement</h3>
                <div className="form-grid">
                  <div className="field">
                    <label>Employee</label>
                    <select value={setEmpId} onChange={(e) => setSetEmpId(e.target.value)} required>
                      <option value="">Select worker</option>
                      {db.employees.filter((e) => e.payType === "daily").map((e) => (
                        <option key={e.id} value={e.id}>{e.name}</option>
                      ))}
                    </select>
                  </div>
                  <div className="field">
                    <label>From Date</label>
                    <input type="date" value={setFrom} onChange={(e) => setSetFrom(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label>To Date</label>
                    <input type="date" value={setTo} onChange={(e) => setSetTo(e.target.value)} required />
                  </div>
                  <div className="field">
                    <label>Advance Recovery (₹)</label>
                    <input type="number" min="0" step="0.01" value={setAdvRecovery} onChange={(e) => setSetAdvRecovery(e.target.value)} />
                  </div>
                </div>
                <button type="submit" className="btn-gold" style={{ marginTop: 12 }}>Generate Settlement</button>
              </form>
            </div>

            <form className="card" onSubmit={handleCreateMonthlySettlement}>
              <h3 className="card-title">Monthly Salary Settlement</h3>
              <div className="form-grid">
                <div className="field">
                  <label>Monthly Employee</label>
                  <select value={monthlyEmpId} onChange={(e) => setMonthlyEmpId(e.target.value)} required>
                    <option value="">Select monthly employee</option>
                    {db.employees.filter((e) => e.payType === "monthly").map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name} ({formatINR(e.monthlySalary)}/mo)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Month (YYYY-MM)</label>
                  <input type="month" value={monthlyPeriod} onChange={(e) => setMonthlyPeriod(e.target.value)} required />
                </div>
                <div className="field">
                  <label>Editable Gross (₹)</label>
                  <input type="number" min="0" step="0.01" value={monthlyGross} onChange={(e) => setMonthlyGross(e.target.value)} placeholder="Defaults to salary" />
                </div>
                <div className="field">
                  <label>Advance Recovery (₹)</label>
                  <input type="number" min="0" step="0.01" value={monthlyAdvRec} onChange={(e) => setMonthlyAdvRec(e.target.value)} />
                </div>
              </div>
              <button type="submit" className="btn-primary" style={{ marginTop: 12 }}>Create Monthly Settlement</button>
            </form>

            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Wage Settlements & Payment</h3>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} style={{ width: "auto" }} />
                  <select value={payMode} onChange={(e) => setPayMode(e.target.value as PaymentMode)} style={{ width: "auto" }}>
                    <option>Cash</option>
                    <option>UPI</option>
                    <option>Bank Transfer</option>
                    <option>Cheque</option>
                  </select>
                  <button
                    className="btn-primary"
                    disabled={selectedSetIds.length === 0}
                    onClick={() => {
                      setDb(markSettlementsPaid(db, selectedSetIds, payDate, payMode));
                      setSelectedSetIds([]);
                    }}
                  >
                    Record Payment ({selectedSetIds.length})
                  </button>
                </div>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Select</th>
                      <th>Employee</th>
                      <th>Period</th>
                      <th className="num">Gross</th>
                      <th className="num">Adv Ded</th>
                      <th className="num">Net</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.settlements.map((s) => (
                      <tr key={s.id}>
                        <td>
                          {s.status === "due" && (
                            <input
                              type="checkbox"
                              checked={selectedSetIds.includes(s.id)}
                              onChange={(e) =>
                                setSelectedSetIds(
                                  e.target.checked
                                    ? [...selectedSetIds, s.id]
                                    : selectedSetIds.filter((id) => id !== s.id)
                                )
                              }
                            />
                          )}
                        </td>
                        <td>{s.employeeNameSnapshot}</td>
                        <td>{s.periodLabel}</td>
                        <td className="num">{formatINR(s.grossAmount)}</td>
                        <td className="num">{formatINR(s.advanceDeducted)}</td>
                        <td className="num"><strong>{formatINR(s.netAmount)}</strong></td>
                        <td>
                          <span className={`status-chip chip-${s.status}`}>{s.status.toUpperCase()}</span>
                        </td>
                        <td className="actions-cell">
                          {s.status === "due" && (
                            <button
                              className="btn-sm btn-danger"
                              onClick={() => setDb(cancelUnpaidSettlement(db, s.id))}
                            >
                              Cancel
                            </button>
                          )}
                          {s.status === "paid" && (
                            <>
                              <button
                                className="btn-sm btn-secondary"
                                onClick={() => setDb(undoSettlementPayment(db, s.id))}
                              >
                                Undo Pay
                              </button>
                              <button
                                className="btn-sm btn-primary"
                                onClick={() => generatePayslipPdf(s)}
                              >
                                <Printer size={13} /> Payslip PDF
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === "crops" && (
          <>
            <form className="card" onSubmit={saveCrop}>
              <h3 className="card-title">{editingCropId ? "Edit Crop / Block" : "Add Crop / Block"}</h3>
              <div className="form-grid">
                <div className="field">
                  <label>Name</label>
                  <input value={cropName} onChange={(e) => setCropName(e.target.value)} required />
                </div>
                <div className="field">
                  <label>Type</label>
                  <select value={cropType} onChange={(e) => setCropType(e.target.value as CropType)}>
                    <option value="seasonal">Seasonal</option>
                    <option value="perennial">Perennial</option>
                    <option value="overhead">Overhead</option>
                  </select>
                </div>
                <div className="field">
                  <label>Block</label>
                  <input value={cropBlock} onChange={(e) => setCropBlock(e.target.value)} />
                </div>
                <div className="field">
                  <label>Area (Acres)</label>
                  <input type="number" step="0.01" min="0" value={cropArea} onChange={(e) => setCropArea(e.target.value)} />
                </div>
                <div className="field">
                  <label>Start Date</label>
                  <input type="date" value={cropStart} onChange={(e) => setCropStart(e.target.value)} />
                </div>
                <div className="field">
                  <label>Planned Harvest Date</label>
                  <input type="date" value={cropHarvest} onChange={(e) => setCropHarvest(e.target.value)} />
                </div>
              </div>
              <div className="actions-cell" style={{ marginTop: 12 }}>
                <button type="submit" className="btn-primary">
                  {editingCropId ? "Update Crop" : "Add Crop"}
                </button>
                {editingCropId && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setEditingCropId(null);
                      setCropName("");
                    }}
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
            </form>

            <div className="card">
              <h3 className="card-title">Crop Master & Harvest Countdown</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Type</th>
                      <th>Block</th>
                      <th className="num">Area</th>
                      <th>Days Left</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.crops.map((c) => {
                      const days = daysUntilDate(c.plannedHarvestDate);
                      return (
                        <tr key={c.id}>
                          <td>{c.name}</td>
                          <td>{c.type}</td>
                          <td>{c.block}</td>
                          <td className="num">{formatIndianNumber(c.areaAcres, 2)} ac</td>
                          <td>{days === null ? "—" : `${days} days`}</td>
                          <td className="actions-cell">
                            <button className="btn-sm btn-secondary" onClick={() => startEditCrop(c)}>
                              <Pencil size={13} /> Edit
                            </button>
                            {!c.isProtected && (
                              <button className="btn-sm btn-danger" onClick={() => handleDeleteCrop(c.id)}>
                                <Trash2 size={13} /> Delete
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <h3 className="card-title">Fertilizer Plan</h3>
              <form className="form-grid" onSubmit={addFertPlanItem} style={{ marginBottom: 14 }}>
                <div className="field">
                  <label>Crop</label>
                  <select value={fertCropId} onChange={(e) => setFertCropId(e.target.value)}>
                    {db.crops.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Planned Date</label>
                  <input type="date" value={fertDate} onChange={(e) => setFertDate(e.target.value)} required />
                </div>
                <div className="field">
                  <label>Product</label>
                  <input value={fertProduct} onChange={(e) => setFertProduct(e.target.value)} required />
                </div>
                <div className="field">
                  <label>Qty & Unit</label>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input type="number" step="0.01" min="0" value={fertQty} onChange={(e) => setFertQty(e.target.value)} />
                    <input value={fertUnit} onChange={(e) => setFertUnit(e.target.value)} style={{ width: 72 }} />
                  </div>
                </div>
                <div className="field">
                  <label>Method</label>
                  <input
                    value={fertMethod}
                    onChange={(e) => setFertMethod(e.target.value)}
                    placeholder="Drip / Soil"
                  />
                </div>
                <div className="field">
                  <label>Est. Cost (₹)</label>
                  <input type="number" step="0.01" min="0" value={fertEstCost} onChange={(e) => setFertEstCost(e.target.value)} />
                </div>
                <button type="submit" className="btn-primary">Add Schedule</button>
              </form>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Crop</th>
                      <th>Product & Method</th>
                      <th className="num">Est. Cost</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.fertPlan.map((f) => (
                      <tr key={f.id}>
                        <td>{f.plannedDate}</td>
                        <td>{f.cropNameSnapshot}</td>
                        <td>{f.product} ({f.quantity} {f.unit} • {f.method})</td>
                        <td className="num">{formatINR(f.actualCost ?? f.estimatedCost)}</td>
                        <td>{f.status}</td>
                        <td>
                          {f.status === "Planned" && (
                            <button
                              className="btn-sm btn-primary"
                              onClick={() =>
                                setDb(
                                  markFertilizerDone(
                                    db,
                                    f.id,
                                    f.estimatedCost,
                                    todayIso(),
                                    true,
                                    "Cash"
                                  )
                                )
                              }
                            >
                              Mark Done & Post Expense
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === "reports" && dashboard && balanceSheet && (
          <>
            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Crop-wise Profit & Loss + ROI</h3>
                <div className="actions-cell">
                  <button className="btn-primary" onClick={exportErpPdf}>
                    <Download size={15} /> Export A4 PDF
                  </button>
                  <button
                    className="btn-secondary"
                    onClick={() =>
                      exportCsvRows(
                        `crop_pnl_${todayIso()}.csv`,
                        ["Crop", "Revenue", "Direct Expenses", "Direct Labour", "Allocated Overhead", "Profit", "ROI %"],
                        dashboard.cropRows.map((r) => [
                          r.crop.name,
                          r.revenue,
                          r.directExpenses,
                          r.directLabour,
                          r.allocatedOverhead,
                          r.profit,
                          r.roiPct === null ? "" : r.roiPct.toFixed(1),
                        ])
                      )
                    }
                  >
                    <Download size={15} /> Export CSV
                  </button>
                </div>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Crop</th>
                      <th className="num">Revenue</th>
                      <th className="num">Direct Exp</th>
                      <th className="num">Direct Labour</th>
                      <th className="num">Overhead</th>
                      <th className="num">Profit</th>
                      <th className="num">ROI</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dashboard.cropRows.map((r) => (
                      <tr key={r.crop.id}>
                        <td>{r.crop.name}</td>
                        <td className="num pos">{formatINR(r.revenue)}</td>
                        <td className="num">{formatINR(r.directExpenses)}</td>
                        <td className="num">{formatINR(r.directLabour)}</td>
                        <td className="num">{formatINR(r.allocatedOverhead)}</td>
                        <td className={`num ${r.profit >= 0 ? "pos" : "neg"}`}>{formatINR(r.profit)}</td>
                        <td className="num">{r.roiPct === null ? "—" : `${formatIndianNumber(r.roiPct, 1)}%`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h3 className="card-title">Farm Balance Sheet (Current Position)</h3>
                <span className={`pill ${balanceSheet.isBalanced ? "pill-ok" : "pill-warn"}`}>
                  {balanceSheet.isBalanced
                    ? "Balanced (Assets = Liabilities + Equity)"
                    : `Variance: ${formatINR(balanceSheet.diff)}`}
                </span>
              </div>
              <div className="grid-2">
                <div>
                  <h4>Assets</h4>
                  <p>Fixed Assets: <strong>{formatINR(balanceSheet.fixedAssets)}</strong></p>
                  <p>Cash & Bank (Derived): <strong>{formatINR(balanceSheet.cashAndBank)}</strong></p>
                  <p>Receivables from Buyers: <strong>{formatINR(balanceSheet.receivables)}</strong></p>
                  <p>Advances to Workers: <strong>{formatINR(balanceSheet.advancesReceivable)}</strong></p>
                  <p>Total Assets: <strong>{formatINR(balanceSheet.totalAssets)}</strong></p>
                </div>
                <div>
                  <h4>Liabilities & Equity</h4>
                  <p>Loans: <strong>{formatINR(balanceSheet.loans)}</strong></p>
                  <p>Other Liabilities: <strong>{formatINR(balanceSheet.otherLiabilities)}</strong></p>
                  <p>Wages Payable (Unsettled): <strong>{formatINR(balanceSheet.wagesPayableUnsettled)}</strong></p>
                  <p>Wages Accrued (Unattended): <strong>{formatINR(balanceSheet.wagesAccruedUnattended)}</strong></p>
                  <p>Owner Capital: <strong>{formatINR(balanceSheet.ownerCapital)}</strong></p>
                  <p>Retained Earnings: <strong>{formatINR(balanceSheet.retainedEarnings)}</strong></p>
                  <p>Total Liabilities + Equity: <strong>{formatINR(balanceSheet.liabilitiesPlusEquity)}</strong></p>
                </div>
              </div>
            </div>
          </>
        )}

        {tab === "home" && (
          <div className="card">
            <h3 className="card-title">Home Expenses (Isolated from Farm Accounts)</h3>
            <form className="form-grid" onSubmit={addHomeExpense} style={{ marginBottom: 14 }}>
              <div className="field">
                <label>Date</label>
                <input type="date" value={homeDate} onChange={(e) => setHomeDate(e.target.value)} required />
              </div>
              <div className="field">
                <label>Category</label>
                <select value={homeCatId} onChange={(e) => setHomeCatId(e.target.value)}>
                  {db.homeCats.filter((c) => c.active).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Amount (₹)</label>
                <input type="number" step="0.01" min="0" value={homeAmount} onChange={(e) => setHomeAmount(e.target.value)} required />
              </div>
              <div className="field">
                <label>Mode</label>
                <select value={homeMode} onChange={(e) => setHomeMode(e.target.value as PaymentMode)}>
                  <option>UPI</option>
                  <option>Cash</option>
                  <option>Bank Transfer</option>
                  <option>Cheque</option>
                </select>
              </div>
              <div className="field">
                <label>Notes</label>
                <input value={homeNotes} onChange={(e) => setHomeNotes(e.target.value)} />
              </div>
              <button type="submit" className="btn-primary">Add Home Expense</button>
            </form>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Notes</th>
                    <th className="num">Amount</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {db.homeExpenses.map((h) => (
                    <tr key={h.id}>
                      <td>{h.date}</td>
                      <td>{h.categoryNameSnapshot}</td>
                      <td>{h.notes}</td>
                      <td className="num">{formatINR(h.amount)}</td>
                      <td>
                        <button className="btn-sm btn-danger" onClick={() => deleteHomeExpense(h.id)}>
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "masters" && (
          <>
            <form className="card" onSubmit={saveEmployee}>
              <h3 className="card-title">{editingEmpId ? "Edit Employee Master" : "Add Employee Master"}</h3>
              <div className="form-grid">
                <div className="field">
                  <label>Name</label>
                  <input value={empName} onChange={(e) => setEmpName(e.target.value)} required />
                </div>
                <div className="field">
                  <label>Phone</label>
                  <input value={empPhone} onChange={(e) => setEmpPhone(e.target.value)} />
                </div>
                <div className="field">
                  <label>Role</label>
                  <input value={empRole} onChange={(e) => setEmpRole(e.target.value)} />
                </div>
                <div className="field">
                  <label>Pay Type</label>
                  <select value={empPayType} onChange={(e) => setEmpPayType(e.target.value as PayType)}>
                    <option value="daily">Daily Wage</option>
                    <option value="monthly">Monthly Salary</option>
                  </select>
                </div>
                <div className="field">
                  <label>Daily Wage (₹)</label>
                  <input type="number" min="0" step="0.01" value={empDailyWage} onChange={(e) => setEmpDailyWage(e.target.value)} />
                </div>
                <div className="field">
                  <label>Monthly Salary (₹)</label>
                  <input type="number" min="0" step="0.01" value={empMonthlySal} onChange={(e) => setEmpMonthlySal(e.target.value)} />
                </div>
                <div className="field">
                  <label>Joining Date</label>
                  <input type="date" value={empJoinDate} onChange={(e) => setEmpJoinDate(e.target.value)} />
                </div>
              </div>
              <div className="actions-cell" style={{ marginTop: 12 }}>
                <button type="submit" className="btn-primary">
                  {editingEmpId ? "Update Employee" : "Save Employee"}
                </button>
                {editingEmpId && (
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      setEditingEmpId(null);
                      setEmpName("");
                    }}
                  >
                    Cancel Edit
                  </button>
                )}
              </div>
            </form>

            <div className="card">
              <h3 className="card-title">Employees (Edit, Delimit, Reactivate, or Delete)</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Pay Type</th>
                      <th className="num">Rate</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {db.employees.map((emp) => (
                      <tr key={emp.id}>
                        <td>{emp.name}</td>
                        <td>{emp.payType}</td>
                        <td className="num">
                          {emp.payType === "daily"
                            ? `${formatINR(emp.dailyWage)}/day`
                            : `${formatINR(emp.monthlySalary)}/mo`}
                        </td>
                        <td>
                          {emp.active ? "Active" : `Inactive (Last day: ${emp.lastWorkingDay ?? "—"})`}
                        </td>
                        <td className="actions-cell">
                          <button className="btn-sm btn-secondary" onClick={() => startEditEmployee(emp)}>
                            <Pencil size={13} /> Edit
                          </button>
                          {emp.active ? (
                            <button className="btn-sm btn-secondary" onClick={() => delimitEmployee(emp.id)}>
                              Delimit
                            </button>
                          ) : (
                            <button className="btn-sm btn-secondary" onClick={() => reactivateEmployee(emp.id)}>
                              Reactivate
                            </button>
                          )}
                          <button className="btn-sm btn-danger" onClick={() => handleDeleteEmployee(emp.id)}>
                            <Trash2 size={13} /> Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid-2">
              <div className="card">
                <h3 className="card-title">Expense Categories Master</h3>
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  <input
                    placeholder="Category name"
                    value={newExpCatName}
                    onChange={(e) => setNewExpCatName(e.target.value)}
                  />
                  <button
                    className="btn-primary"
                    onClick={() =>
                      saveSimpleMaster("exp", newExpCatName, editingExpCatId, () => {
                        setNewExpCatName("");
                        setEditingExpCatId(null);
                      })
                    }
                  >
                    {editingExpCatId ? "Update" : "Add"}
                  </button>
                </div>
                <table>
                  <tbody>
                    {db.expCats.map((c) => (
                      <tr key={c.id}>
                        <td>{c.name}</td>
                        <td>{c.active ? "Active" : "Inactive"}</td>
                        <td className="actions-cell">
                          <button
                            className="btn-sm btn-secondary"
                            onClick={() => {
                              setEditingExpCatId(c.id);
                              setNewExpCatName(c.name);
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                          <button className="btn-sm btn-secondary" onClick={() => toggleMasterActive("exp", c.id)}>
                            {c.active ? "Disable" : "Enable"}
                          </button>
                          <button className="btn-sm btn-danger" onClick={() => deleteSimpleMaster("exp", c.id)}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="card">
                <h3 className="card-title">Buyers Master</h3>
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  <input
                    placeholder="Buyer name"
                    value={newBuyerName}
                    onChange={(e) => setNewBuyerName(e.target.value)}
                  />
                  <button
                    className="btn-primary"
                    onClick={() =>
                      saveSimpleMaster("buyer", newBuyerName, editingBuyerId, () => {
                        setNewBuyerName("");
                        setEditingBuyerId(null);
                      })
                    }
                  >
                    {editingBuyerId ? "Update" : "Add"}
                  </button>
                </div>
                <table>
                  <tbody>
                    {db.buyers.map((b) => (
                      <tr key={b.id}>
                        <td>{b.name}</td>
                        <td>{b.active ? "Active" : "Inactive"}</td>
                        <td className="actions-cell">
                          <button
                            className="btn-sm btn-secondary"
                            onClick={() => {
                              setEditingBuyerId(b.id);
                              setNewBuyerName(b.name);
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                          <button className="btn-sm btn-secondary" onClick={() => toggleMasterActive("buyer", b.id)}>
                            {b.active ? "Disable" : "Enable"}
                          </button>
                          <button className="btn-sm btn-danger" onClick={() => deleteSimpleMaster("buyer", b.id)}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid-2">
              <div className="card">
                <h3 className="card-title">Home Expense Categories</h3>
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  <input
                    placeholder="Home category name"
                    value={newHomeCatName}
                    onChange={(e) => setNewHomeCatName(e.target.value)}
                  />
                  <button
                    className="btn-primary"
                    onClick={() =>
                      saveSimpleMaster("home", newHomeCatName, editingHomeCatId, () => {
                        setNewHomeCatName("");
                        setEditingHomeCatId(null);
                      })
                    }
                  >
                    {editingHomeCatId ? "Update" : "Add"}
                  </button>
                </div>
                <table>
                  <tbody>
                    {db.homeCats.map((h) => (
                      <tr key={h.id}>
                        <td>{h.name}</td>
                        <td>{h.active ? "Active" : "Inactive"}</td>
                        <td className="actions-cell">
                          <button
                            className="btn-sm btn-secondary"
                            onClick={() => {
                              setEditingHomeCatId(h.id);
                              setNewHomeCatName(h.name);
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                          <button className="btn-sm btn-secondary" onClick={() => toggleMasterActive("home", h.id)}>
                            {h.active ? "Disable" : "Enable"}
                          </button>
                          <button className="btn-sm btn-danger" onClick={() => deleteSimpleMaster("home", h.id)}>
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="card">
                <h3 className="card-title">Opening Balances</h3>
                <div className="form-grid">
                  <div className="field">
                    <label>Fixed Assets (₹)</label>
                    <input
                      type="number"
                      value={db.bsOpening.fixedAssets}
                      onChange={(e) =>
                        setDb({
                          ...db,
                          bsOpening: { ...db.bsOpening, fixedAssets: Number(e.target.value) || 0 },
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label>Loans (₹)</label>
                    <input
                      type="number"
                      value={db.bsOpening.loans}
                      onChange={(e) =>
                        setDb({
                          ...db,
                          bsOpening: { ...db.bsOpening, loans: Number(e.target.value) || 0 },
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label>Other Liabilities (₹)</label>
                    <input
                      type="number"
                      value={db.bsOpening.otherLiabilities}
                      onChange={(e) =>
                        setDb({
                          ...db,
                          bsOpening: { ...db.bsOpening, otherLiabilities: Number(e.target.value) || 0 },
                        })
                      }
                    />
                  </div>
                  <div className="field">
                    <label>Owner Capital (₹)</label>
                    <input
                      type="number"
                      value={db.bsOpening.ownerCapital}
                      onChange={(e) =>
                        setDb({
                          ...db,
                          bsOpening: { ...db.bsOpening, ownerCapital: Number(e.target.value) || 0 },
                        })
                      }
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="card">
              <h3 className="card-title">Business Branding, Backup & Restore</h3>
              <div className="form-grid" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label>Business Name</label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      value={businessNameInput}
                      onChange={(e) => setBusinessNameInput(e.target.value)}
                    />
                    <button
                      className="btn-primary"
                      onClick={() => {
                        setDb({
                          ...db,
                          settings: { ...db.settings, businessName: businessNameInput.trim() || "NSN Farms" },
                        });
                        setNotice("Business name updated.");
                      }}
                    >
                      Save Name
                    </button>
                  </div>
                </div>
                <div className="field">
                  <label>Backup Password (optional, min. 8 chars for AES-GCM)</label>
                  <input
                    type="password"
                    value={backupPassword}
                    onChange={(e) => setBackupPassword(e.target.value)}
                    placeholder="Leave blank for plain JSON"
                  />
                </div>
              </div>

              <div className="actions-cell">
                <button className="btn-primary" onClick={handleExportBackup}>
                  <Download size={15} /> Export Backup JSON
                </button>
                <label className="btn-secondary" style={{ margin: 0 }}>
                  <Upload size={15} /> Restore Backup JSON
                  <input type="file" accept=".json" hidden onChange={handleRestoreBackupFile} />
                </label>
                <button className="btn-danger" onClick={handleWipeVault}>
                  <Trash2 size={15} /> Wipe Local Vault
                </button>
              </div>
            </div>
          </>
        )}
      </main>

      <nav className="bottom-nav">
        {navItems.map((item) => (
          <button
            key={item.key}
            className={tab === item.key ? "active" : ""}
            onClick={() => setTab(item.key)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
