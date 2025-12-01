// srcs/module/frontend/services/errorMessages.ts

import { t } from "./i18n.js";

interface ErrorLike {
	key?: string;
	message?: string;
	details?: string;
}

function extractFromObject(value: ErrorLike, fallbackKey?: string): string | null {
	if (value && typeof value === "object") {
		if (typeof value.key === "string" && value.key.length > 0) {
			const translated = t(value.key);
			if (typeof value.details === "string" && value.details.length > 0)
				return `${translated} ${value.details}`;
			return translated;
		}

		if (typeof value.message === "string" && value.message.length > 0)
			return t(value.message);
	}

	return fallbackKey ? t(fallbackKey) : null;
}

export function resolveErrorMessage(raw: unknown, fallbackKey?: string): string {
	if (typeof raw === "string" && raw.length > 0)
		return t(raw);

	if (raw && typeof raw === "object") {
		const resolved = extractFromObject(raw as ErrorLike, fallbackKey);
		if (resolved)
			return resolved;
	}

	return fallbackKey ? t(fallbackKey) : "";
}
