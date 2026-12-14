export type CropType = "perennial" | "seasonal" | "overhead";
export type CropStatus = "active" | "harvested" | "closed";
export type PayType = "daily" | "monthly";
export type AttendanceCode = "P" | "H" | "A" | "OT" | "DB";
export type SettlementKind = "daily" | "monthly";
export type SettlementStatus = "due" | "paid" | "cancelled";
export type FertStatus = "Planned" | "Done" | "Skipped";
export type PaymentMode = "Cash" | "UPI" | "Bank Transfer" | "Cheque";
export type LoanDeductionMode = "manual" | "installment";
export type LoanStatus = "active" | "closed";

export interface Crop {
  id: string;
  name: string;
  type: CropType;
  block: string;
  areaAcres: number;
  startDate: string;
  plannedHarvestDate?: string;
  status: CropStatus;
  isProtected?: boolean;
}

export interface FertPlanItem {
  id: string;
  cropId: string;
  cropNameSnapshot: string;
  plannedDate: string;
  product: string;
  quantity: number;
  unit: string;
  method: string;
  estimatedCost: number;
  status: FertStatus;
  doneDate?: string;
  actualCost?: number;
  linkedExpenseId?: string;
}

export interface MasterItem {
  id: string;
  name: string;
  active: boolean;
}

export interface Expense {
  id: string;
  date: string;
  cropId: string;
  cropNameSnapshot: string;
  categoryId: string;
  categoryNameSnapshot: string;
  amount: number;
  paymentMode: PaymentMode;
  notes: string;
}

export interface Revenue {
  id: string;
  date: string;
  cropId: string;
  cropNameSnapshot: string;
  buyerId: string;
  buyerNameSnapshot: string;
  quantity: number;
  unit: string;
  rate: number;
  amount: number;
  amountReceived: number;
}

export interface Employee {
  id: string;
  name: string;
  phone: string;
  role: string;
  payType: PayType;
  dailyWage: number;
  monthlySalary: number;
  joiningDate: string;
  lastWorkingDay?: string;
  active: boolean;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeNameSnapshot: string;
  cropId: string;
  cropNameSnapshot: string;
  date: string;
  code: AttendanceCode;
  multiplier: number;
  lockedWage: number;
  settlementId?: string;
}

export interface AdvanceRecord {
  id: string;
  employeeId: string;
  employeeNameSnapshot: string;
  date: string;
  amount: number;
  remainingBalance: number;
  notes: string;
}

export interface AdvanceAllocation {
  id: string;
  settlementId: string;
  advanceId: string;
  amountRecovered: number;
}

export interface EmployeeLoan {
  id: string;
  employeeId: string;
  employeeNameSnapshot: string;
  date: string;
  principalAmount: number;
  remainingBalance: number;
  deductionMode: LoanDeductionMode;
  installmentAmount: number;
  tenureMonths?: number;
  paymentMode: PaymentMode;
  status: LoanStatus;
  notes: string;
}

export interface LoanRepayment {
  id: string;
  loanId: string;
  employeeId: string;
  employeeNameSnapshot: string;
  date: string;
  amount: number;
  source: "payroll" | "direct";
  settlementId?: string;
  periodLabel?: string;
  paymentMode?: PaymentMode;
  balanceAfter: number;
  notes: string;
}

export interface Settlement {
  id: string;
  employeeId: string;
  employeeNameSnapshot: string;
  kind: SettlementKind;
  periodLabel: string;
  fromDate: string;
  toDate: string;
  grossAmount: number;
  advanceDeducted: number;
  loanDeducted: number;
  netAmount: number;
  status: SettlementStatus;
  paidDate?: string;
  paidMode?: PaymentMode;
}

export interface BalanceSheetOpening {
  fixedAssets: number;
  otherLiabilities: number;
  loans: number;
  ownerCapital: number;
}

export interface HomeExpense {
  id: string;
  date: string;
  categoryId: string;
  categoryNameSnapshot: string;
  amount: number;
  paymentMode: PaymentMode;
  notes: string;
}

export interface AppSettings {
  businessName: string;
  lastBackupAt?: string;
  schemaVersion: number;
}

export interface ErpDatabase {
  crops: Crop[];
  fertPlan: FertPlanItem[];
  expCats: MasterItem[];
  buyers: MasterItem[];
  expenses: Expense[];
  revenues: Revenue[];
  employees: Employee[];
  attendance: AttendanceRecord[];
  advances: AdvanceRecord[];
  advAlloc: AdvanceAllocation[];
  employeeLoans: EmployeeLoan[];
  loanRepayments: LoanRepayment[];
  settlements: Settlement[];
  bsOpening: BalanceSheetOpening;
  homeCats: MasterItem[];
  homeExpenses: HomeExpense[];
  settings: AppSettings;
}
