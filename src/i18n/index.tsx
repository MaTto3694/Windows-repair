import React, { createContext, useContext, useEffect, useState } from "react";

export type Language = "ar" | "en";

interface I18nContextValue {
  lang: Language;
  isRtl: boolean;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (ar: string, en: string) => string;
}

const I18nContext = createContext<I18nContextValue>({
  lang: "ar",
  isRtl: true,
  setLang: () => {},
  toggleLang: () => {},
  t: (ar) => ar,
});

export const LanguageProvider: React.FC<{ initialLang?: Language; children: React.ReactNode }> = ({
  initialLang,
  children,
}) => {
  const [lang, setLangState] = useState<Language>(() => {
    if (initialLang) return initialLang;
    try {
      const stored = window.localStorage.getItem("trustkey_lang");
      if (stored === "en" || stored === "ar") return stored;
    } catch {
      // ignore
    }
    return "ar";
  });

  useEffect(() => {
    const isRtl = lang === "ar";
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl ? "rtl" : "ltr";
    try {
      window.localStorage.setItem("trustkey_lang", lang);
    } catch {
      // ignore
    }
  }, [lang]);

  const setLang = (next: Language) => setLangState(next);
  const toggleLang = () => setLangState((prev) => (prev === "ar" ? "en" : "ar"));
  const t = (ar: string, en: string) => (lang === "ar" ? ar : en);

  return (
    <I18nContext.Provider value={{ lang, isRtl: lang === "ar", setLang, toggleLang, t }}>
      {children}
    </I18nContext.Provider>
  );
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export const SPACE_EXPLANATIONS: Record<string, { titleAr: string; titleEn: string; descAr: string; descEn: string }> = {
  hiberfil: {
    titleAr: "ملف السبات (hiberfil.sys)",
    titleEn: "Hibernation File (hiberfil.sys)",
    descAr: "يحجزه ويندوز لحفظ محتوى الرامات عند السبات والـ Fast Startup (قد يأخذ 4 إلى 16 جيجا). يمكن إيقافه بأمان من زر إيقاف السبات بالأسفل لو لا تستخدم Hibernate.",
    descEn: "Reserved by Windows for Hibernation & Fast Startup (often 4–16 GB). Can be safely freed by disabling hibernation below if you don't use it.",
  },
  pagefile: {
    titleAr: "الذاكرة الافتراضية (pagefile.sys)",
    titleEn: "Virtual Memory (pagefile.sys)",
    descAr: "ملف نظام أساسي يستخدمه ويندوز كذاكرة إضافية عند امتلاء الرامات. لا تحذفه يدويًا أبدًا.",
    descEn: "Critical Windows virtual memory swap file used when RAM fills up. Never delete manually.",
  },
  winsxs: {
    titleAr: "مخزن مكونات ويندوز (WinSxS)",
    titleEn: "Windows Component Store (WinSxS)",
    descAr: "يحتوي على ملفات النظام والتحديثات اللازمة لإصلاح ويندوز. لا تحذفه يدويًا؛ استخدم تنظيف DISM الرسمي فقط.",
    descEn: "Stores Windows system components and updates required for OS repairs. Never delete manually; only clean via official DISM cleanup.",
  },
  windows_update: {
    titleAr: "كاش تحديثات ويندوز (SoftwareDistribution)",
    titleEn: "Windows Update Download Cache",
    descAr: "ملفات التحديثات القديمة التي تم تنزيلها سابقًا. آمن تمامًا تنظيفها عبر أداة التنظيف الآمن.",
    descEn: "Previously downloaded Windows Update installer files. Completely safe to clean via Safe Cleanup.",
  },
  temp: {
    titleAr: "الملفات المؤقتة (Temp)",
    titleEn: "Temporary Files (Temp)",
    descAr: "ملفات مؤقتة تتركها البرامج ومثبتات ويندوز بعد الانتهاء. آمن تمامًا تنظيفها.",
    descEn: "Leftover temporary files from apps and installers. Safe to clean.",
  },
  crash_dumps: {
    titleAr: "ملفات تقارير الأعطال (Crash Dumps)",
    titleEn: "Crash Dump Files (Minidump / MEMORY.DMP)",
    descAr: "نسخ ذاكرة يحفظها ويندوز عند حدوث شاشة زرقاء (BSOD) قد تصل لعدة جيجابايتات. آمن مسحها بعد التشخيص.",
    descEn: "Memory dumps saved after Blue Screen crashes (can reach multiple GBs). Safe to clean once diagnosed.",
  },
  wer_reports: {
    titleAr: "تقارير أخطاء ويندوز (WER)",
    titleEn: "Windows Error Reporting Archive",
    descAr: "سجلات أخطاء قديمة للتطبيقات والنظام. آمن تنظيفها لتوفير مساحة.",
    descEn: "Archived crash/error logs for apps and OS. Safe to clean.",
  },
  prefetch: {
    titleAr: "ملفات التسريع المؤقتة (Prefetch)",
    titleEn: "Windows Prefetch Cache",
    descAr: "بيانات مؤقتة لتسريع تشغيل البرامج يعيد ويندوز بناءها تلقائيًا.",
    descEn: "App launch cache automatically rebuilt by Windows.",
  },
  windows_old: {
    titleAr: "نسخة ويندوز السابقة (Windows.old)",
    titleEn: "Previous Windows Installation (Windows.old)",
    descAr: "نسخة احتياطية قديمة بعد ترقية ويندوز (قد تتجاوز 15–25 جيجا). راجعها قبل إزالتها عبر Disk Cleanup.",
    descEn: "Backup of a previous Windows upgrade (often 15–25 GB). Review before removing via Disk Cleanup.",
  },
  windows_installer: {
    titleAr: "مثبتات البرامج (Windows\\Installer)",
    titleEn: "Windows Installer Cache",
    descAr: "ملفات MSI اللازمة لتحديث أو إزالة البرامج المثبتة. لا تحذفها يدويًا لتجنب تلف البرامج.",
    descEn: "MSI files needed to update or uninstall apps. Do not delete manually.",
  },
  recycle_bin: {
    titleAr: "سلة المحذوفات ($Recycle.Bin)",
    titleEn: "Recycle Bin ($Recycle.Bin)",
    descAr: "ملفات محذوفة ما زالت تشغل مساحة على الهارد. إفراغها يحرر المساحة فورًا.",
    descEn: "Deleted files still occupying disk space until emptied.",
  },
  downloads: {
    titleAr: "مجلد التنزيلات (Downloads)",
    titleEn: "User Downloads Folder",
    descAr: "ملفات قمت بتنزيلها (برامج تثبيت، ملفات مضغوطة، فيديوهات). راجعها واحذف ما لا تحتاجه.",
    descEn: "Downloaded installers, archives, and media. Review and remove what you no longer need.",
  },
  appdata: {
    titleAr: "بيانات وكاش التطبيقات (AppData)",
    titleEn: "Application Data & Cache (AppData)",
    descAr: "يحتوي على كاش المتصفحات وبرامج المحادثة (Telegram/WhatsApp/Chrome). راجع المجلدات الكبيرة بداخله.",
    descEn: "Contains browser caches and app data (Chrome, Telegram, etc.). Review large subfolders carefully.",
  },
  programdata: {
    titleAr: "بيانات البرامج المشتركة (ProgramData)",
    titleEn: "Shared Application Data (ProgramData)",
    descAr: "كاش وإعدادات مشتركة للبرامج المثبتة على الجهاز.",
    descEn: "Shared configuration and cache files for installed applications.",
  },
  windows_core: {
    titleAr: "ملفات نواة ويندوز (System32)",
    titleEn: "Core Windows System Files",
    descAr: "ملفات أساسية لتشغيل النظام. ممنوع حذفها أو تعديلها يدويًا.",
    descEn: "Essential Windows OS files. Never delete or modify manually.",
  },
  large_media_archive: {
    titleAr: "ملف وسائط أو أرشيف ضخم (ISO/Video/ZIP)",
    titleEn: "Large Archive / Disk Image / Media File",
    descAr: "ملف كبير الحجم (نسخة ISO، فيديو، قرص وهمي أو ملف مضغوط). راجعه وانقله لقرص آخر أو احذفه إن لم تعد تحتاجه.",
    descEn: "Large archive, ISO image, VM disk, or video file. Review and move to another drive or remove if unneeded.",
  },
  general_file: {
    titleAr: "ملف كبير على القرص",
    titleEn: "Large File on Drive",
    descAr: "ملف يشغل مساحة ملحوظة. تحقق من مساره قبل نقله أو حذفه.",
    descEn: "Consumes notable disk space. Inspect its path before moving or deleting.",
  },
};

export const DEVICE_ERROR_CODES: Record<number, { ar: string; en: string }> = {
  1: { ar: "الجهاز غير مهيأ بشكل صحيح (يحتاج إعادة تثبيت التعريف)", en: "Device is not configured correctly (reinstall driver)" },
  10: { ar: "تعذر بدء تشغيل الجهاز (Code 10)", en: "Device cannot start (Code 10)" },
  12: { ar: "تعارض في موارد الجهاز (Code 12)", en: "Not enough free resources (Code 12)" },
  14: { ar: "يحتاج إعادة تشغيل الويندوز لإكمال التعريف", en: "Restart required to finish setup (Code 14)" },
  18: { ar: "أعد تثبيت تعريفات هذا الجهاز (Code 18)", en: "Reinstall drivers for this device (Code 18)" },
  22: { ar: "الجهاز معطّل (Disabled)", en: "Device is disabled (Code 22)" },
  28: { ar: "التعريف غير مثبّت (Code 28)", en: "Drivers are not installed (Code 28)" },
  31: { ar: "ويندوز لم يستطع تحميل التعريف المطلوب (Code 31)", en: "Windows cannot load required drivers (Code 31)" },
  37: { ar: "فشل تهيئة تعريف الجهاز (Code 37)", en: "Cannot initialize device driver (Code 37)" },
  43: { ar: "توقف الجهاز بسبب الإبلاغ عن مشكلة (Code 43 — شائع في كروت الشاشة/USB)", en: "Device stopped after reporting problems (Code 43)" },
  45: { ar: "الجهاز غير متصل حاليًا (Code 45)", en: "Hardware device is not currently connected (Code 45)" },
  52: { ar: "ويندوز لم يتمكن من التحقق من التوقيع الرقمي للتعريف (Code 52)", en: "Cannot verify digital signature for drivers (Code 52)" },
};

export const NETWORK_DIAGNOSES: Record<string, { ar: string; en: string; severity: "ok" | "warn" | "err" }> = {
  ok: {
    ar: "الاتصال بالإنترنت والـ DNS يعملان بشكل سليم.",
    en: "Internet connectivity and DNS resolution are working normally.",
    severity: "ok",
  },
  no_ip: {
    ar: "لا يوجد عنوان IPv4 نشط. تحقق من كابل الشبكة/الواي فاي أو شغّل إصلاح الشبكة.",
    en: "No active IPv4 address detected. Check Wi-Fi/cable or run Network Repair.",
    severity: "err",
  },
  apipa_no_dhcp: {
    ar: "الجهاز لم يحصل على IP من الراوتر (عنوان 169.254.x.x). جرّب Release/Renew وإعادة تشغيل الراوتر.",
    en: "No DHCP lease from router (APIPA 169.254.x.x). Run IP Release/Renew or restart your router.",
    severity: "err",
  },
  no_gateway: {
    ar: "لا توجد بوابة افتراضية (Default Gateway) للوصول إلى الراوتر.",
    en: "Missing Default Gateway — PC cannot reach the router.",
    severity: "err",
  },
  dns_failed: {
    ar: "الاتصال بالإنترنت موجود لكن الـ DNS لا يترجم أسماء المواقع. شغّل مسح كاش الـ DNS أو غيّر DNS.",
    en: "Network reachable, but DNS name resolution failed. Run DNS flush or reset network stack.",
    severity: "warn",
  },
  proxy_or_offline: {
    ar: "لا يوجد اتصال بالإنترنت — ويوجد Proxy مفعّل في ويندوز قد يكون سبب المشكلة.",
    en: "Offline — a Windows Proxy is enabled and may be blocking internet access.",
    severity: "err",
  },
  limited: {
    ar: "اتصال محدود بالإنترنت. جرّب إصلاح الشبكة السريع.",
    en: "Limited internet connectivity. Try Quick Network Repair.",
    severity: "warn",
  },
  offline: {
    ar: "لا يوجد اتصال بالإنترنت حاليًا. جرّب الإصلاح السريع أو إعادة ضبط Winsock و TCP/IP.",
    en: "No internet connectivity detected. Try Quick Repair or Full Stack Reset.",
    severity: "err",
  },
};
