// srcs/module/frontend/components/LanguageSwitcher.ts

import { getAvailableLocales, getLocale, onLocaleChange, setLocale, t, type Locale } from "../services/i18n.js";

const SELECT_ID = "language-select";

export function initLanguageSwitcher(): void {
	const container = document.getElementById("languageSwitcher");
	if (!container)
		return;

	let select = container.querySelector<HTMLSelectElement>(`#${SELECT_ID}`);
	if (!select) {
		select = document.createElement("select");
		select.id = SELECT_ID;
		container.appendChild(select);
	}

	const locales = getAvailableLocales();

	function renderOptions(): void {
		select!.innerHTML = "";
		for (const locale of locales) {
			const option = document.createElement("option");
			option.value = locale;
			option.textContent = t(`common.language.${locale}`);
			select!.appendChild(option);
		}
	}

	renderOptions();
	select.value = getLocale();

	select.addEventListener("change", event => {
		const target = event.target as HTMLSelectElement | null;
		const nextLocale = target?.value as Locale | undefined;
		if (!nextLocale || !locales.includes(nextLocale))
			return;
		setLocale(nextLocale);
	});

	onLocaleChange(locale => {
		renderOptions();
		if (select && select.value !== locale)
			select.value = locale;
	});
}
