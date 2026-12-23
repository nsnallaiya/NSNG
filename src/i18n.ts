/** Lightweight offline English/Tamil localization for NSN Farms ERP.
 * Canonical business records remain language-neutral; only UI labels and locale formatting change.
 */
export type AppLanguage = 'en' | 'ta';
export const LANGUAGE_STORAGE_KEY = 'nsn_farms_ui_language';
const translations: Record<AppLanguage, Record<string, string>> = {
  en: {
    dashboard:'Dashboard', menu:'All Modules', transactions:'Transactions', payroll:'Payroll', loans:'Loans', crops:'Crops', ops:'Ops & AI', reports:'Reports', home:'Home', masters:'Masters', backup:'Backup & Restore',
    language:'Language', english:'English', tamil:'தமிழ்', lock:'Lock App', allModules:'Open any area of the farm ERP from this navigation hub.',
    dismiss:'Dismiss', farmManagement:'Farm Management & Financial ERP', localEncrypted:'Local Encrypted ERP',
    cropExpenses:'Crop Expenses', revenue:'Revenue', expenses:'Expenses', subsidy:'Subsidy', save:'Save', cancel:'Cancel', search:'Search', date:'Date', amount:'Amount', total:'Total', net:'Net', settings:'Settings',
  },
  ta: {
    dashboard:'முகப்பு பலகை', menu:'அனைத்து பகுதிகள்', transactions:'வரவு செலவு', payroll:'ஊதியம்', loans:'கடன்கள்', crops:'பயிர்கள்', ops:'செயல்பாடுகள் & AI', reports:'அறிக்கைகள்', home:'வீட்டு செலவுகள்', masters:'அடிப்படை விவரங்கள்', backup:'காப்புப்பிரதி & மீட்டமை',
    language:'மொழி', english:'English', tamil:'தமிழ்', lock:'செயலியை பூட்டவும்', allModules:'இந்த வழிசெலுத்தல் பகுதியில் இருந்து பண்ணை ERP-யின் எந்தப் பகுதியையும் திறக்கலாம்.',
    dismiss:'மூடுக', farmManagement:'பண்ணை மேலாண்மை மற்றும் நிதி ERP', localEncrypted:'சாதனத்தில் குறியாக்கப்பட்ட ERP',
    cropExpenses:'பயிர் செலவுகள்', revenue:'வருவாய்', expenses:'செலவுகள்', subsidy:'மானியம்', save:'சேமிக்கவும்', cancel:'ரத்து செய்', search:'தேடுக', date:'தேதி', amount:'தொகை', total:'மொத்தம்', net:'நிகரம்', settings:'அமைப்புகள்',
  }
};
export function t(key: string, language: AppLanguage): string { return translations[language][key] ?? translations.en[key] ?? key; }
export function localeFor(language: AppLanguage): string { return language === 'ta' ? 'ta-IN' : 'en-IN'; }
export function formatNumber(value: number, language: AppLanguage, maximumFractionDigits = 2): string {
  return new Intl.NumberFormat(localeFor(language), { maximumFractionDigits }).format(value);
}
export function formatCurrency(value: number, language: AppLanguage): string {
  return new Intl.NumberFormat(localeFor(language), { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value);
}
export function formatDate(value: string | Date, language: AppLanguage): string {
  const date = value instanceof Date ? value : new Date(`${value}T00:00:00`);
  return new Intl.DateTimeFormat(localeFor(language), { day: '2-digit', month: 'short', year: 'numeric' }).format(date);
}
