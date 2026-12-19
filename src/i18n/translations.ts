import type { RepairCurrency } from "../data/plainEnglishGuides";

export type AppLanguage = "en" | "ur" | "ar" | "es" | "fr" | "de" | "tr" | "hi";
export type DateFormatOption = "DD/MM/YYYY" | "MM/DD/YYYY" | "YYYY-MM-DD";
export type TempUnit = "C" | "F";
export type DetailLevel = "simple" | "expert";
export type TextSizeOption = "normal" | "large" | "xlarge";
export type ThemeMode = "dark" | "light" | "high-contrast";

export interface AppPreferences {
  language: AppLanguage;
  region: string;
  dateFormat: DateFormatOption;
  tempUnit: TempUnit;
  currency: RepairCurrency;
  detailLevel: DetailLevel;
  textSize: TextSizeOption;
  spokenProgress: boolean;
}

export interface LanguageOption {
  code: AppLanguage;
  label: string;
  nativeLabel: string;
  rtl: boolean;
}

export const LANGUAGES: LanguageOption[] = [
  { code: "en", label: "English", nativeLabel: "English", rtl: false },
  { code: "ur", label: "Urdu", nativeLabel: "اردو", rtl: true },
  { code: "ar", label: "Arabic", nativeLabel: "العربية", rtl: true },
  { code: "es", label: "Spanish", nativeLabel: "Español", rtl: false },
  { code: "fr", label: "French", nativeLabel: "Français", rtl: false },
  { code: "de", label: "German", nativeLabel: "Deutsch", rtl: false },
  { code: "tr", label: "Turkish", nativeLabel: "Türkçe", rtl: false },
  { code: "hi", label: "Hindi", nativeLabel: "हिन्दी", rtl: false },
];

export const REGIONS = [
  "International",
  "United States",
  "United Kingdom",
  "European Union",
  "Pakistan",
  "UAE",
  "India",
  "Canada",
  "Germany",
  "Turkey",
];

const PREFS_KEY = "probiq_prefs_v1";

export const DEFAULT_PREFS: AppPreferences = {
  language: "en",
  region: "International",
  dateFormat: "DD/MM/YYYY",
  tempUnit: "C",
  currency: "USD",
  detailLevel: "simple",
  textSize: "normal",
  spokenProgress: false,
};

export function loadAppPreferences(): AppPreferences {
  try {
    const raw = typeof localStorage !== "undefined" ? localStorage.getItem(PREFS_KEY) : null;
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    return {
      language: LANGUAGES.some((l) => l.code === parsed.language) ? (parsed.language as AppLanguage) : "en",
      region: typeof parsed.region === "string" && parsed.region ? parsed.region : "International",
      dateFormat:
        parsed.dateFormat === "DD/MM/YYYY" ||
        parsed.dateFormat === "MM/DD/YYYY" ||
        parsed.dateFormat === "YYYY-MM-DD"
          ? parsed.dateFormat
          : "DD/MM/YYYY",
      tempUnit: parsed.tempUnit === "F" ? "F" : "C",
      currency:
        parsed.currency === "USD" ||
        parsed.currency === "PKR" ||
        parsed.currency === "EUR" ||
        parsed.currency === "GBP" ||
        parsed.currency === "AED" ||
        parsed.currency === "INR"
          ? parsed.currency
          : "USD",
      detailLevel: parsed.detailLevel === "expert" ? "expert" : "simple",
      textSize:
        parsed.textSize === "large" || parsed.textSize === "xlarge"
          ? parsed.textSize
          : "normal",
      spokenProgress: Boolean(parsed.spokenProgress),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveAppPreferences(prefs: AppPreferences): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function isRtlLanguage(lang: AppLanguage): boolean {
  return lang === "ur" || lang === "ar";
}

export function formatTemp(tempC: number | null | undefined, unit: TempUnit): string {
  if (tempC == null || Number.isNaN(tempC)) return "N/A";
  if (unit === "F") {
    const f = (tempC * 9) / 5 + 32;
    return `${f.toFixed(1)}°F`;
  }
  return `${tempC.toFixed(1)}°C`;
}

export function formatAppDate(iso: string | null | undefined, dateFormat: DateFormatOption): string {
  if (!iso) return "N/A";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const yyyy = String(d.getFullYear());
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  const datePart =
    dateFormat === "MM/DD/YYYY"
      ? `${mm}/${dd}/${yyyy}`
      : dateFormat === "YYYY-MM-DD"
        ? `${yyyy}-${mm}-${dd}`
        : `${dd}/${mm}/${yyyy}`;
  return `${datePart} ${hh}:${min}`;
}

export type TranslationKey =
  | "menu.home"
  | "menu.dashboard"
  | "menu.dashboardSub"
  | "menu.allTools"
  | "menu.allToolsSub"
  | "menu.pinned"
  | "nav.skip"
  | "menu.diagnose"
  | "menu.diagnoseSub"
  | "menu.monitor"
  | "menu.monitorSub"
  | "menu.problems"
  | "menu.problemsSub"
  | "menu.reports"
  | "menu.reportsSub"
  | "menu.settings"
  | "menu.settingsSub"
  | "dash.question"
  | "dash.healthy"
  | "dash.needsAttention"
  | "dash.criticalStop"
  | "dash.noScanYet"
  | "dash.worstProblem"
  | "dash.noneFound"
  | "dash.showMe"
  | "dash.runFull"
  | "dash.checkProblem"
  | "dash.monitorLaptop"
  | "dash.lastReport"
  | "dash.noReportYet"
  | "problems.title"
  | "problems.subtitle"
  | "problems.retest"
  | "problems.fixed"
  | "reports.title"
  | "reports.subtitle"
  | "reports.buyerExtraTitle"
  | "settings.title"
  | "settings.language"
  | "settings.region"
  | "settings.tempUnit"
  | "settings.currency";

const EN: Record<TranslationKey, string> = {
  "menu.home": "Home",
  "menu.dashboard": "Home",
  "menu.dashboardSub": "19 modules & search",
  "menu.allTools": "All tools",
  "menu.allToolsSub": "Browse & run every tool",
  "menu.pinned": "Pinned modules",
  "nav.skip": "Skip to main content",
  "menu.diagnose": "Diagnose",
  "menu.diagnoseSub": "Find the problem",
  "menu.monitor": "Monitor",
  "menu.monitorSub": "Watch it over time",
  "menu.problems": "Problems",
  "menu.problemsSub": "What's wrong, in order",
  "menu.reports": "Reports",
  "menu.reportsSub": "Proof you can share",
  "menu.settings": "Settings",
  "menu.settingsSub": "Language, region, theme",
  "dash.question": "Is this Windows laptop healthy?",
  "dash.healthy": "Healthy — no critical or warning problems found",
  "dash.needsAttention": "problems need attention",
  "dash.criticalStop": "critical problem — stop using it until checked",
  "dash.noScanYet": "Run a diagnosis to check hardware health",
  "dash.worstProblem": "Worst problem right now",
  "dash.noneFound": "No active hardware problems recorded.",
  "dash.showMe": "Show me",
  "dash.runFull": "Run full diagnosis",
  "dash.checkProblem": "Check a problem",
  "dash.monitorLaptop": "Monitor this laptop",
  "dash.lastReport": "Last report",
  "dash.noReportYet": "No report yet",
  "problems.title": "Problems — What's wrong, in order",
  "problems.subtitle": "Worst problems first, with raw evidence, plain-English fixes, repair ranges, and retest verification.",
  "problems.retest": "Retest this",
  "problems.fixed": "Fixed (confirmed by retest)",
  "reports.title": "Reports — Signed, tamper-evident proof",
  "reports.subtitle": "SHA-256 sealed report with hardware fingerprint, honest evidence labels, and before/after retest delta.",
  "reports.buyerExtraTitle": "Optional extra — buyer tools (extra, not the core)",
  "settings.title": "Settings",
  "settings.language": "Language (8 languages, RTL supported)",
  "settings.region": "Region & date format",
  "settings.tempUnit": "Temperature unit",
  "settings.currency": "Repair-cost currency",
};

const TRANSLATIONS: Record<AppLanguage, Partial<Record<TranslationKey, string>>> = {
  en: EN,
  ur: {
    "menu.home": "ہوم",
    "menu.dashboard": "ہوم",
    "menu.dashboardSub": "19 ماڈیولز اور تلاش",
    "menu.allTools": "تمام ٹولز",
    "menu.allToolsSub": "ہر ٹول دیکھیں اور چلائیں",
    "menu.pinned": "پن شدہ ماڈیولز",
    "nav.skip": "مرکزی مواد پر جائیں",
    "menu.diagnose": "تشخیص",
    "menu.diagnoseSub": "مسئلہ تلاش کریں",
    "menu.monitor": "نگرانی",
    "menu.monitorSub": "وقت کے ساتھ دیکھیں",
    "menu.problems": "مسائل",
    "menu.problemsSub": "ترتیب سے خرابی",
    "menu.reports": "رپورٹس",
    "menu.reportsSub": "قابلِ اعتماد ثبوت",
    "menu.settings": "ترتیبات",
    "menu.settingsSub": "زبان، علاقہ، تھیم",
    "dash.question": "کیا یہ ونڈوز لیپ ٹاپ صحت مند ہے؟",
    "dash.healthy": "صحت مند — کوئی بڑا مسئلہ نہیں ملا",
    "dash.needsAttention": "مسائل توجہ چاہتے ہیں",
    "dash.criticalStop": "سنگین مسئلہ — جانچ تک استعمال روک دیں",
    "dash.noScanYet": "ہارڈویئر جانچنے کے لیے مکمل تشخیص چلائیں",
    "dash.worstProblem": "سب سے بڑا مسئلہ",
    "dash.noneFound": "کوئی فعال ہارڈویئر مسئلہ ریکارڈ نہیں ہوا۔",
    "dash.showMe": "مجھے دکھائیں",
    "dash.runFull": "مکمل تشخیص چلائیں",
    "dash.checkProblem": "مسئلہ چیک کریں",
    "dash.monitorLaptop": "لیپ ٹاپ مانیٹر کریں",
    "dash.lastReport": "آخری رپورٹ",
    "dash.noReportYet": "ابھی کوئی رپورٹ نہیں",
    "problems.title": "مسائل — اہمیت کے لحاظ سے ترتیب",
    "problems.subtitle": "سنگین مسائل پہلے، اصل ثبوت، سادہ اردو/انگریزی حل، مرمت کا تخمینہ اور دوبارہ ٹیسٹ۔",
    "problems.retest": "دوبارہ ٹیسٹ کریں",
    "problems.fixed": "ٹھیک ہو گیا (دوبارہ ٹیسٹ سے تصدیق)",
    "reports.title": "رپورٹس — دستخط شدہ ثبوت",
    "reports.subtitle": "SHA-256 سیل کے ساتھ ہارڈویئر فنگر پرنٹ اور پہلے/بعد کا موازنہ۔",
    "reports.buyerExtraTitle": "اختیاری اضافی — خریدار ٹولز (اصل ایپ کا حصہ نہیں)",
    "settings.title": "ترتیبات",
    "settings.language": "زبان (8 زبانیں، دائیں سے بائیں سپورٹ)",
    "settings.region": "علاقہ اور تاریخ کا فارمیٹ",
    "settings.tempUnit": "درجہ حرارت کی اکائی",
    "settings.currency": "مرمت کے اخراجات کی کرنسی",
  },
  ar: {
    "menu.home": "الرئيسية",
    "menu.dashboard": "الرئيسية",
    "menu.dashboardSub": "19 وحدة والبحث",
    "menu.allTools": "كل الأدوات",
    "menu.allToolsSub": "تصفح وشغّل كل أداة",
    "menu.pinned": "الوحدات المثبتة",
    "nav.skip": "انتقل إلى المحتوى الرئيسي",
    "menu.diagnose": "التشخيص",
    "menu.diagnoseSub": "اكتشف المشكلة",
    "menu.monitor": "المراقبة",
    "menu.monitorSub": "راقب مع الوقت",
    "menu.problems": "المشاكل",
    "menu.problemsSub": "الأهم أولاً",
    "menu.reports": "التقارير",
    "menu.reportsSub": "إثبات موثوق",
    "menu.settings": "الإعدادات",
    "menu.settingsSub": "اللغة، المنطقة، المظهر",
    "dash.question": "هل هذا اللابتوب سليم؟",
    "dash.healthy": "سليم — لا توجد مشاكل حرجة أو تحذيرات",
    "dash.needsAttention": "مشاكل تحتاج إلى انتباه",
    "dash.criticalStop": "مشكلة حرجة — أوقف الاستخدام حتى الفحص",
    "dash.noScanYet": "شغّل التشخيص الكامل لفحص صحة الجهاز",
    "dash.worstProblem": "أخطر مشكلة حالياً",
    "dash.noneFound": "لم يتم تسجيل أي مشكلة نشطة.",
    "dash.showMe": "أرني",
    "dash.runFull": "تشغيل التشخيص الكامل",
    "dash.checkProblem": "افحص مشكلة",
    "dash.monitorLaptop": "مراقبة الجهاز",
    "dash.lastReport": "آخر تقرير",
    "dash.noReportYet": "لا يوجد تقرير بعد",
    "problems.title": "المشاكل — مرتبة حسب الخطورة",
    "problems.subtitle": "الأخطر أولاً مع الأدلة والحلول وتكلفة الإصلاح وإعادة الفحص.",
    "problems.retest": "إعادة الفحص",
    "problems.fixed": "تم الإصلاح (مؤكد بإعادة الفحص)",
    "reports.title": "التقارير — إثبات مختوم بـ SHA-256",
    "reports.subtitle": "تقرير موثق ببصمة العتاد ومقارنة قبل وبعد الإصلاح.",
    "reports.buyerExtraTitle": "إضافة اختيارية — أدوات المشتري (ليست الأساس)",
    "settings.title": "الإعدادات",
    "settings.language": "اللغة (8 لغات مع دعم RTL)",
    "settings.region": "المنطقة وتنسيق التاريخ",
    "settings.tempUnit": "وحدة الحرارة",
    "settings.currency": "عملة تكلفة الإصلاح",
  },
  es: {
    "menu.home": "Inicio",
    "menu.dashboard": "Inicio",
    "menu.dashboardSub": "19 módulos y búsqueda",
    "menu.allTools": "Todas las herramientas",
    "menu.allToolsSub": "Explorar y ejecutar",
    "menu.pinned": "Módulos fijados",
    "nav.skip": "Saltar al contenido principal",
    "menu.diagnose": "Diagnosticar",
    "menu.diagnoseSub": "Buscar el problema",
    "menu.monitor": "Monitor",
    "menu.monitorSub": "Observar en el tiempo",
    "menu.problems": "Problemas",
    "menu.problemsSub": "Qué falla, en orden",
    "menu.reports": "Informes",
    "menu.reportsSub": "Prueba verificable",
    "menu.settings": "Ajustes",
    "menu.settingsSub": "Idioma, región, tema",
    "dash.question": "¿Está sano este portátil Windows?",
    "dash.runFull": "Ejecutar diagnóstico completo",
    "dash.checkProblem": "Comprobar un problema",
    "dash.monitorLaptop": "Monitorizar portátil",
    "dash.lastReport": "Último informe",
    "problems.retest": "Volver a probar",
    "reports.buyerExtraTitle": "Extra opcional — herramientas de compra (no es el núcleo)",
  },
  fr: {
    "menu.home": "Accueil",
    "menu.dashboard": "Accueil",
    "menu.dashboardSub": "19 modules et recherche",
    "menu.allTools": "Tous les outils",
    "menu.allToolsSub": "Parcourir et exécuter",
    "menu.pinned": "Modules épinglés",
    "nav.skip": "Aller au contenu principal",
    "menu.diagnose": "Diagnostiquer",
    "menu.diagnoseSub": "Trouver la panne",
    "menu.monitor": "Moniteur",
    "menu.monitorSub": "Suivre dans le temps",
    "menu.problems": "Problèmes",
    "menu.problemsSub": "Du plus grave au moindre",
    "menu.reports": "Rapports",
    "menu.reportsSub": "Preuve partageable",
    "menu.settings": "Paramètres",
    "menu.settingsSub": "Langue, région, thème",
    "dash.question": "Cet ordinateur portable est-il en bonne santé ?",
    "dash.runFull": "Lancer le diagnostic complet",
    "dash.checkProblem": "Vérifier un symptôme",
    "dash.monitorLaptop": "Surveiller cet appareil",
    "dash.lastReport": "Dernier rapport",
    "problems.retest": "Retester",
    "reports.buyerExtraTitle": "Optionnel — outils acheteur (hors cœur métier)",
  },
  de: {
    "menu.home": "Start",
    "menu.dashboard": "Start",
    "menu.dashboardSub": "19 Module & Suche",
    "menu.allTools": "Alle Werkzeuge",
    "menu.allToolsSub": "Durchsuchen & starten",
    "menu.pinned": "Angeheftete Module",
    "nav.skip": "Zum Hauptinhalt springen",
    "menu.diagnose": "Diagnose",
    "menu.diagnoseSub": "Problem finden",
    "menu.monitor": "Monitor",
    "menu.monitorSub": "Verlauf beobachten",
    "menu.problems": "Probleme",
    "menu.problemsSub": "Nach Schwere sortiert",
    "menu.reports": "Berichte",
    "menu.reportsSub": "Fälschungssicherer Nachweis",
    "menu.settings": "Einstellungen",
    "menu.settingsSub": "Sprache, Region, Design",
    "dash.question": "Ist dieser Windows-Laptop gesund?",
    "dash.runFull": "Vollständige Diagnose starten",
    "dash.checkProblem": "Problem prüfen",
    "dash.monitorLaptop": "Laptop überwachen",
    "dash.lastReport": "Letzter Bericht",
    "problems.retest": "Erneut prüfen",
    "reports.buyerExtraTitle": "Optionales Extra — Käufer-Tools (nicht der Kern)",
  },
  tr: {
    "menu.home": "Ana sayfa",
    "menu.dashboard": "Ana sayfa",
    "menu.dashboardSub": "19 modül ve arama",
    "menu.allTools": "Tüm araçlar",
    "menu.allToolsSub": "Ara ve çalıştır",
    "menu.pinned": "Sabitlenen modüller",
    "nav.skip": "Ana içeriğe atla",
    "menu.diagnose": "Tanıla",
    "menu.diagnoseSub": "Sorunu bul",
    "menu.monitor": "İzle",
    "menu.monitorSub": "Zamanla takip et",
    "menu.problems": "Sorunlar",
    "menu.problemsSub": "Önem sırasıyla",
    "menu.reports": "Raporlar",
    "menu.reportsSub": "Paylaşılabilir kanıt",
    "menu.settings": "Ayarlar",
    "menu.settingsSub": "Dil, bölge, tema",
    "dash.question": "Bu Windows dizüstü bilgisayar sağlıklı mı?",
    "dash.runFull": "Tam tanılama başlat",
    "dash.checkProblem": "Sorunu kontrol et",
    "dash.monitorLaptop": "Cihazı izle",
    "dash.lastReport": "Son rapor",
    "problems.retest": "Yeniden test et",
    "reports.buyerExtraTitle": "İsteğe bağlı ek — alıcı araçları (ana özellik değil)",
  },
  hi: {
    "menu.home": "होम",
    "menu.dashboard": "होम",
    "menu.dashboardSub": "19 मॉड्यूल और खोज",
    "menu.allTools": "सभी टूल",
    "menu.allToolsSub": "हर टूल खोजें और चलाएँ",
    "menu.pinned": "पिन किए गए मॉड्यूल",
    "nav.skip": "मुख्य सामग्री पर जाएँ",
    "menu.diagnose": "जाँच (Diagnose)",
    "menu.diagnoseSub": "समस्या खोजें",
    "menu.monitor": "मॉनिटर",
    "menu.monitorSub": "समय के साथ देखें",
    "menu.problems": "समस्याएँ",
    "menu.problemsSub": "गंभीरता के क्रम में",
    "menu.reports": "रिपोर्ट",
    "menu.reportsSub": "साझा करने योग्य प्रमाण",
    "menu.settings": "सेटिंग्स",
    "menu.settingsSub": "भाषा, क्षेत्र, थीम",
    "dash.question": "क्या यह Windows लैपटॉप स्वस्थ है?",
    "dash.runFull": "पूर्ण जाँच चलाएँ",
    "dash.checkProblem": "समस्या जाँचें",
    "dash.monitorLaptop": "लैपटॉप मॉनिटर करें",
    "dash.lastReport": "अंतिम रिपोर्ट",
    "problems.retest": "फिर से जाँचें",
    "reports.buyerExtraTitle": "वैकल्पिक अतिरिक्त — खरीदार टूल (मुख्य नहीं)",
  },
};

export function t(lang: AppLanguage, key: TranslationKey): string {
  return TRANSLATIONS[lang]?.[key] ?? EN[key];
}
