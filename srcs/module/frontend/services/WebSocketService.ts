// srcs/module/frontend/services/WebSocketService.ts

type Callback<T = unknown> = (data: T) => void;
type ListenerBucket = Record<string, Callback<unknown>[]>;
type ListenerMap = Record<string, ListenerBucket>;

interface WebSocketServiceOptions {
	baseURL?: string;
	path?: string;
	tokenProvider?: () => string | Promise<string>;
	maxReconnectAttempts?: number;
}

declare const process: { env?: Record<string, string | undefined> } | undefined;

const BROWSER_ENV = typeof window !== "undefined";
const CLOSE_CODE_AUTH_ERROR = 4001;
const CLOSE_CODE_SESSION_CONFLICT = 4403;

const defaultTokenProvider = (): string => {
	if (BROWSER_ENV && typeof window.sessionStorage !== "undefined") {
		return window.sessionStorage.getItem("authToken") ?? "";
	}
	if (typeof process !== "undefined" && typeof process.env === "object") {
		return process.env.AUTH_TOKEN ?? "";
	}
	return "";
};

export class WebSocketService {
	private ws: WebSocket | null = null;
	private isConnected = false;
	private listeners: ListenerMap = {};
	private reconnectAttempts = 0;
	private reconnectAllowed = true;
	private readonly maxReconnectAttempts: number;
	private readonly path: string;
	private readonly baseURL: string;
	private readonly tokenProvider: () => string | Promise<string>;
	private readonly socketMessageListener = (event: MessageEvent) => {
		this.handleSocketMessage(event);
	};
	private readonly socketCloseListener = (event: CloseEvent) => {
		this.handleSocketClose(event);
	};

	constructor(opts: WebSocketServiceOptions = {}) {
		this.path = opts.path ?? "/ws";
		this.tokenProvider = opts.tokenProvider ?? defaultTokenProvider;
		this.maxReconnectAttempts = opts.maxReconnectAttempts ?? 5;
		this.baseURL = this.resolveBaseURL(opts.baseURL);
	}

	async connect(): Promise<void> {
		if (typeof globalThis.WebSocket === "undefined") {
			throw new Error("WebSocket API is not available in this environment.");
		}

		this.reconnectAllowed = true;

		const token = await Promise.resolve(this.tokenProvider());
		if (!token) {
			throw new Error("No authentication token found!");
		}

		if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
			await this.waitForOpen(this.ws);
			return;
		}

		if (this.ws && this.ws.readyState === WebSocket.OPEN) {
			this.isConnected = true;
			return;
		}

		const wsURL = this.buildWebSocketURL(token);
		const socket = new WebSocket(wsURL);
		this.ws = socket;

		try {
			await this.waitForOpen(socket);
		} catch (err) {
			this.isConnected = false;
			this.ws = null;
			this.reconnectAllowed = false;
			throw err;
		}

		this.bindSocketLifecycle(socket);
		this.isConnected = true;
		this.reconnectAttempts = 0;
	}

	on<T = unknown>(channel: string, type: string, callback: Callback<T>): void {
		const channelListeners = (this.listeners[channel] ??= {});
		const eventListeners = (channelListeners[type] ??= []);
		eventListeners.push(callback as Callback<unknown>);
	}

	off<T = unknown>(channel: string, type: string, callback?: Callback<T>): void {
		const channelListeners = this.listeners[channel];
		if (!channelListeners?.[type]) {
			return;
		}
		if (callback) {
			const typedCallback = callback as Callback<unknown>;
			channelListeners[type] = channelListeners[type].filter(cb => cb !== typedCallback);
		} else {
			delete channelListeners[type];
		}
	}

	send(channel: string, type: string, data: Record<string, unknown> = {}): void {
		if (this.ws?.readyState === WebSocket.OPEN) {
			this.ws.send(JSON.stringify({ channel, type, ...data }));
		} else {
			console.warn("WebSocket not connected");
		}
	}

	isWsConnected(): boolean {
		return this.isConnected && this.ws?.readyState === WebSocket.OPEN;
	}

	async waitForConnection(timeout: number = 5000): Promise<boolean> {
		if (this.isWsConnected())
			return true;

		return new Promise((resolve) => {
			const startTime = Date.now();
			const checkInterval = setInterval(() => {
				if (this.isWsConnected()) {
					clearInterval(checkInterval);
					resolve(true);
				} else if (Date.now() - startTime > timeout) {
					clearInterval(checkInterval);
					resolve(false);
				}
			}, 100);
		});
	}

	disconnect(): void {
		this.reconnectAllowed = false;
		if (this.ws) {
			this.ws.removeEventListener("message", this.socketMessageListener);
			this.ws.removeEventListener("close", this.socketCloseListener);
			this.ws.close();
		}

		import('./ChatService.js').then(({ chatService }) => {
			chatService.reset();
		}).catch(err => {
			console.error('[WebSocketService] Failed to reset chatService:', err);
		});

		this.ws = null;
		this.isConnected = false;
		this.listeners = {};
	}

	private routeMessage(data: Record<string, unknown>) {
		const { channel, type, ...payload } = data as {
			channel?: string;
			type?: string;
			[k: string]: unknown;
		};

		const eventName = type ?? "message";
		if (!channel) {
			this.notifyListeners("system", eventName, payload);
			return;
		}
		this.notifyListeners(channel, eventName, payload);
	}

	private notifyListeners(channel: string, event: string, data: unknown) {
		const channelListeners = this.listeners[channel];
		const eventListeners = channelListeners?.[event];
		eventListeners?.forEach(callback => callback(data));
	}

	private attemptReconnect(): void {
		if (!this.reconnectAllowed) {
			return;
		}
		if (this.reconnectAttempts >= this.maxReconnectAttempts) {
			console.error("Max reconnection attempts reached");
			return;
		}

		this.reconnectAttempts += 1;
		const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 10_000);
		console.log(`Reconnecting in ${delay}ms... (attempt ${this.reconnectAttempts})`);
		setTimeout(() => {
			this.connect().catch(() => {
				// Intentionally swallow errors so we can retry again.
			});
		}, delay);
	}

	private async waitForOpen(socket: WebSocket): Promise<void> {
		if (socket.readyState === WebSocket.OPEN) {
			return;
		}

		await new Promise<void>((resolve, reject) => {
			const handleOpen = () => {
				cleanup();
				resolve();
			};

			const handleError = (event: Event) => {
				cleanup();
				reject(new Error(`WebSocket connection error: ${event.type}`));
			};

			const handleClose = (event: CloseEvent) => {
				cleanup();
				const code = event.code ?? 1006;
				reject(new Error(`WebSocket closed before open: ${code}`));
			};

			const cleanup = () => {
				socket.removeEventListener("open", handleOpen);
				socket.removeEventListener("error", handleError);
				socket.removeEventListener("close", handleClose);
			};

			socket.addEventListener("open", handleOpen, { once: true });
			socket.addEventListener("error", handleError, { once: true });
			socket.addEventListener("close", handleClose, { once: true });
		});
	}

	private bindSocketLifecycle(socket: WebSocket): void {
		socket.addEventListener("message", this.socketMessageListener);
		socket.addEventListener("close", this.socketCloseListener);
	}

	private handleSocketMessage(event: MessageEvent): void {
		try {
			const data = JSON.parse(String(event.data)) as Record<string, unknown>;
			const { channel, type, ...payload } = data as {
				channel?: string;
				type?: string;
				message?: unknown;
				[k: string]: unknown;
			};

			if (!channel && type === "error") {
				const message = typeof payload.message === "string" ? payload.message : "";
				if (/token/i.test(message)) {
					this.reconnectAllowed = false;
					this.notifyListeners("system", "error", payload);
					this.notifyListeners("system", "authError", payload);
					this.ws?.close(CLOSE_CODE_AUTH_ERROR, "authError");
					return;
				}
			}

			this.routeMessage(data);
		} catch (err) {
			console.error("Error: message parse failed", err);
		}
	}

	private handleSocketClose(event: CloseEvent): void {
		console.log("WebSocket closed", {
			code: event.code,
			reason: event.reason,
			wasClean: event.wasClean
		});
		this.isConnected = false;
		const socket = this.ws;
		if (socket) {
			socket.removeEventListener("message", this.socketMessageListener);
			socket.removeEventListener("close", this.socketCloseListener);
		}
		this.ws = null;
		if (event.code === CLOSE_CODE_SESSION_CONFLICT) {
			this.reconnectAllowed = false;
			this.notifyListeners("system", "sessionConflict", {
				code: event.code,
				reason: event.reason || "session_conflict"
			});
		}
		this.notifyListeners("system", "disconnected", {
			code: event.code,
			reason: event.reason
		});
		if (this.reconnectAllowed && event.code !== CLOSE_CODE_AUTH_ERROR && event.code !== CLOSE_CODE_SESSION_CONFLICT) {
			this.attemptReconnect();
		}
	}

	private buildWebSocketURL(token: string): string {
		const url = new URL(this.path, this.baseURL);
		url.searchParams.set("token", token);
		return url.toString();
	}

	get getIsConnected(): boolean {
		return this.isConnected;
	}

	private resolveBaseURL(override?: string): string {
		const cleanedOverride = override?.replace(/\/$/, "");
		if (cleanedOverride) {
			return cleanedOverride;
		}

		if (typeof process !== "undefined" && typeof process.env === "object" && process.env.WS_BASE_URL) {
			return process.env.WS_BASE_URL.replace(/\/$/, "");
		}

		if (BROWSER_ENV) {
			const win = window as typeof window & { __WS_BASE_URL__?: string };
			const forced = win.__WS_BASE_URL__?.replace(/\/$/, "");
			if (forced) {
				return forced;
			}

			const { protocol, hostname, port } = window.location;
			const secure = protocol === "https:";
			const wsProtocol = secure ? "wss" : "ws";
			const resolvedPort = port ?? (secure ? "443" : "80");
			const useDefaultPort = (secure && resolvedPort === "443") ?? (!secure && resolvedPort === "80");
			const hostPart = useDefaultPort ? hostname : `${hostname}:${resolvedPort}`;

			return `${wsProtocol}://${hostPart}`;
		}

		throw new Error("Unable to resolve WebSocket base URL.");
	}
}

const webSocketServiceInstance = new WebSocketService();

if (typeof globalThis !== "undefined") {
	const globalScope = globalThis as typeof globalThis & { webSocketService?: WebSocketService };
	if (!globalScope.webSocketService) {
		globalScope.webSocketService = webSocketServiceInstance;
	}
}

export const webSocketService = webSocketServiceInstance;
export default webSocketServiceInstance;
