// srcs/module/frontend/services/i18n.ts

import { translations, type Locale, type TranslationMap } from "./translations.js";

const FALLBACK_LOCALE: Locale = "fr";
const DEFAULT_LOCALE: Locale = "en";
const STORAGE_KEY = "transcendence:locale";

const AVAILABLE_LOCALES = Object.keys(translations) as Locale[];

const localeListeners = new Set<(locale: Locale) => void>();
let currentLocale: Locale = detectInitialLocale();

applyLocaleSideEffects();

function detectInitialLocale(): Locale {
	if (typeof window === "undefined")
		return DEFAULT_LOCALE;

	const stored = safeReadStorage(STORAGE_KEY);
	if (isLocale(stored))
		return stored;

	const navigatorLanguage = window.navigator?.language?.toLowerCase() ?? "";
	const match = AVAILABLE_LOCALES.find(locale => navigatorLanguage.startsWith(locale));
	return match ?? DEFAULT_LOCALE;
}

function isLocale(value: unknown): value is Locale {
	return typeof value === "string" && AVAILABLE_LOCALES.includes(value as Locale);
}

function safeReadStorage(key: string): string | null {
	try {
		return window.sessionStorage.getItem(key);
	} catch {
		return null;
	}
}

function safeWriteStorage(key: string, value: string): void {
	try {
		window.sessionStorage.setItem(key, value);
	} catch {
		/* ignore */
	}
}

function getDictionary(locale: Locale): TranslationMap {
	return translations[locale] ?? translations[FALLBACK_LOCALE];
}

function applyLocaleSideEffects(): void {
	if (typeof document !== "undefined") {
		document.documentElement.lang = currentLocale;
		document.title = t("meta.title");
	}
}

function notifyLocaleChange(): void {
	for (const listener of localeListeners) {
		try {
			listener(currentLocale);
		} catch (err) {
			console.error("i18n listener error:", err);
		}
	}
}

export function t(key: string): string {
	const activeDictionary = getDictionary(currentLocale);
	if (key in activeDictionary && activeDictionary[key])
		return activeDictionary[key];

	const fallbackDictionary = getDictionary(FALLBACK_LOCALE);
	return fallbackDictionary[key] ?? key;
}

export function translate(key: string, locale: Locale): string {
	const dictionary = getDictionary(locale);
	return dictionary[key] ?? translations[FALLBACK_LOCALE][key] ?? key;
}

export function getLocale(): Locale {
	return currentLocale;
}

export function getCurrentLanguage(): Locale {
    return currentLocale;
}

export function getAvailableLocales(): Locale[] {
	return [...AVAILABLE_LOCALES];
}

export function setLocale(locale: Locale): void {
	if (!isLocale(locale) || locale === currentLocale)
		return;

	currentLocale = locale;
	safeWriteStorage(STORAGE_KEY, locale);
	applyLocaleSideEffects();
	notifyLocaleChange();
}

export function onLocaleChange(listener: (locale: Locale) => void): () => void {
	localeListeners.add(listener);
	return () => {
		localeListeners.delete(listener);
	};
}

export function applyTranslations(root: ParentNode | Document = document): void {
	if (!root)
		return;

	const scope = "querySelectorAll" in root ? root : document;
	const nodes = scope.querySelectorAll<HTMLElement>("[data-i18n]");
	nodes.forEach(node => {
		const key = node.dataset.i18n;
		if (!key)
			return;
		node.innerHTML = t(key);
	});

	const attrNodes = scope.querySelectorAll<HTMLElement>("[data-i18n-placeholder], [data-i18n-title]");
	attrNodes.forEach(node => {
		if (node.dataset.i18nPlaceholder)
			node.setAttribute("placeholder", t(node.dataset.i18nPlaceholder));
		if (node.dataset.i18nTitle)
			node.setAttribute("title", t(node.dataset.i18nTitle));
	});
}

export type { Locale };
