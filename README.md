# NSN Farms ERP (v1.3.1)

Stand-alone, offline-first Agricultural ERP for farm management, payroll, and financial accounting.

## Key Features
- **Local-First Encrypted Storage**: AES-256-GCM encryption via Web Crypto API with PBKDF2 (250,000 iterations) stored in IndexedDB. Zero cloud calls.
- **Master Data with Edit & Delete Guards**: Crops (Perennial, Seasonal, General Farm Overhead), Expense Categories, Buyers, Home Categories, and Employees (Daily Wage & Monthly Salary with delimit/reactivate and history-protected delete).
- **Transactions & Receivables**: Crop-tagged or overhead expenses, harvest revenues with partial payment tracking and pending receivables.
- **Audit-Safe Payroll Engine**: Batch attendance with locked wage snapshots, cash advances with FIFO recovery, daily & monthly settlements, bulk payment recording, undo payment, and cancellation with automatic advance/attendance restoration.
- **Crop P&L & Self-Checking Balance Sheet**: Crop-wise Profit & Loss with revenue-share overhead allocation, ROI %, current-position Balance Sheet with automatic balance verification, A4 PDF reports, payslip PDFs, and CSV exports.
- **Isolated Home Expenses**: Personal/home ledger completely separated from farm P&L and Balance Sheet.
- **Backup & Restore**: Plain or AES-GCM password-protected single-file JSON backup and restore with weekly reminder.

## GitHub Pages Deployment
1. Push all files to the `main` branch of a public GitHub repository.
2. Open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Wait for the workflow in **Actions** to turn green, then open `https://<USERNAME>.github.io/<REPO>/` in Safari and choose **Share > Add to Home Screen**.
