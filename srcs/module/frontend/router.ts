// srcs/module/frontend/router.ts

export type RouteParams = Record<string, string>;
export type RouteHandler = (params?: RouteParams) => void;
export type RouteChangeListener = (path: string) => void;


class Router {
	private routes: RouteEntry[] = [];
	private currentRoute = "";
	private currentParams: RouteParams = {};
	private readonly onPopState = () => this.handleRoute();
	private listeners: RouteChangeListener[] = [];
	private cleanupCallbacks: Map<string, (() => void)[]> = new Map();

	constructor() {
		window.addEventListener("popstate", this.onPopState);
	}

	addRoute(path: string, handler: RouteHandler): void {
		const { matcher, paramNames } = this.createMatcher(path);
		this.routes.push({ path, handler, matcher, paramNames });
	}

	private createMatcher(path: string): { matcher: RegExp | null; paramNames: string[] } {
		if (!path.includes(":"))
			return { matcher: null, paramNames: [] };

		const paramNames: string[] = [];
		const pattern = path.split("/").map(segment => {
			if (segment.startsWith(":")) {
				paramNames.push(segment.slice(1));
				return "([^/]+)";
			}
			return escapeRegex(segment);
		}).join("/");

		return {
			matcher: new RegExp(`^${pattern}$`),
			paramNames
		};
	}

	private matchRoute(path: string): { entry: RouteEntry; params: RouteParams } | null {
		for (const entry of this.routes) {
			if (!entry.matcher && entry.path === path)
				return { entry, params: {} };

			if (entry.matcher) {
				const match = entry.matcher.exec(path);
				if (match) {
					const params: RouteParams = {};
					entry.paramNames.forEach((name, index) => {
						params[name] = decodeURIComponent(match[index + 1] ?? "");
					});
					return { entry, params };
				}
			}
		}
		return null;
	}

	registerCleanup(path: string, callback: () => void): () => void
	{
		if (!this.cleanupCallbacks.has(path)) {
			this.cleanupCallbacks.set(path, []);
		}
		this.cleanupCallbacks.get(path)!.push(callback);

		// Retourne une fonction pour unregister
		return () => {
			const callbacks = this.cleanupCallbacks.get(path);
			if (callbacks) {
				this.cleanupCallbacks.set(
					path,
					callbacks.filter(cb => cb !== callback)
				);
			}
		};
	}

	private executeCleanups(path: string): void {
		const callbacks = this.cleanupCallbacks.get(path);
		if (callbacks) {
			callbacks.forEach(cb => {
				try {
					cb();
				} catch (err) {
					console.error(`Cleanup error for ${path}:`, err);
				}
			});
		}
	}
	private handleRoute(path = window.location.pathname): void {
		const normalized = path ?? "/";

		if (this.currentRoute && this.currentRoute !== normalized)
			this.executeCleanups(this.currentRoute);
		
		const resolved = this.matchRoute(normalized)
			?? (normalized !== "/" ? this.matchRoute("/") : null);

		if (!resolved) {
			console.warn(`[Router] No handler registered for "${normalized}"`);
			return;
		}

		this.currentRoute = normalized;
		this.currentParams = resolved.params;
		resolved.entry.handler(resolved.params);
		this.notifyListeners();
	}
/*
	private handleRoute(path = window.location.pathname): void {
		const normalized = path ?? "/";

		if (this.currentRoute && this.currentRoute !== normalized)
			this.executeCleanups(this.currentRoute);

		const resolved = this.matchRoute(normalized)
			?? (normalized !== "/" ? this.matchRoute("/") : null);

		if (!resolved) {
			console.warn(`[Router] No handler registered for "${normalized}"`);
			return;
		}

		this.currentRoute = normalized;
		this.currentParams = resolved.params;
		resolved.entry.handler(resolved.params);
		this.notifyListeners();
	}*/

	navigate(path: string): void {
		const normalized = path ?? "/";
		if (normalized !== this.currentRoute) {
			window.history.pushState({}, "", normalized);
		}
		this.handleRoute(normalized);
	}

	start(): void {
		this.handleRoute();
	}

	dispose(): void {
		window.removeEventListener("popstate", this.onPopState);
	}

	getCurrentRoute(): string {
		return this.currentRoute;
	}

	getCurrentParams(): RouteParams {
		return { ...this.currentParams };
	}

	onChange(listener: RouteChangeListener): () => void {
		this.listeners.push(listener);
		return () => {
			this.listeners = this.listeners.filter(cb => cb !== listener);
		};
	}

	private notifyListeners(): void {
		for (const listener of this.listeners) {
			try {
				listener(this.currentRoute);
			} catch (err) {
				console.error("Router listener error:", err);
			}
		}
	}
}

/* Singleton export */
export const router = new Router();

type RouteEntry = {
	path: string;
	handler: RouteHandler;
	matcher: RegExp | null;
	paramNames: string[];
};

function escapeRegex(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
