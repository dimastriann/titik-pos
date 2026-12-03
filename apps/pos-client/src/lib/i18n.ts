export type Locale = "en" | "id";

const LOCALE_KEY = "titikpos.locale";

export function getLocale(): Locale {
  try {
    return localStorage.getItem(LOCALE_KEY) === "id" ? "id" : "en";
  } catch {
    return "en";
  }
}

export function setLocale(locale: Locale): void {
  try {
    localStorage.setItem(LOCALE_KEY, locale);
  } catch {
    return;
  }
  window.location.reload();
}

export function otherLocale(): Locale {
  return getLocale() === "en" ? "id" : "en";
}
