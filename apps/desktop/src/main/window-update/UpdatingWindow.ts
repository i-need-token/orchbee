import { app, BrowserWindow } from 'electron';

const WIDTH = 360;
const HEIGHT = 76;

/** What the small window shows, in the language of the system, as everything Main says itself. */
export interface UpdatingWindowOptions {
	/** The Linux window icon; null elsewhere, where the program carries it. */
	readonly icon: string | null;
	readonly language: string;
	readonly text: string;
}

/**
 * The small window that says Orchbee updates while an opening installs a version, for the time no
 * other window stands. It asks nothing and takes no focus, and nobody closes it but the opening.
 */
export class UpdatingWindow {
	#closed = false;
	readonly #due: ReturnType<typeof setTimeout>;
	#window: BrowserWindow | undefined;

	/** Shows it after `delay` milliseconds, unless the opening goes on sooner. */
	constructor(options: UpdatingWindowOptions, delay: number) {
		this.#due = setTimeout(() => {
			// A window that cannot show changes nothing about the opening.
			void this.#open(options).catch(() => undefined);
		}, delay);
	}

	/** Takes it away at once: a window that cannot be closed would hold a quit. */
	close(): void {
		this.#closed = true;
		clearTimeout(this.#due);
		this.#window?.destroy();
		this.#window = undefined;
	}

	async #open({ icon, language, text }: UpdatingWindowOptions): Promise<void> {
		await app.whenReady();
		if (this.#closed) return;
		const window = new BrowserWindow({
			closable: false,
			frame: false,
			fullscreenable: false,
			height: HEIGHT,
			...(icon === null ? {} : { icon }),
			maximizable: false,
			minimizable: false,
			resizable: false,
			show: false,
			webPreferences: {
				contextIsolation: true,
				javascript: false,
				nodeIntegration: false,
				sandbox: true,
				spellcheck: false,
			},
			width: WIDTH,
		});
		this.#window = window;
		window.once('ready-to-show', () => window.showInactive());
		await window.loadURL(
			`data:text/html;charset=utf-8,${encodeURIComponent(updatingPage(language, text))}`,
		);
	}
}

/**
 * The window's one page, without the application's stylesheets, which only its own window loads: the
 * ground and ink of `packages/design-tokens/src/tokens.css` in the system's appearance.
 */
function updatingPage(language: string, text: string): string {
	const words = text.replace(/[&<>]/gu, (sign) => `&#${sign.charCodeAt(0)};`);
	return `<!doctype html>
<html lang="${language}">
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${words}</title>
<style>
:root {
	color-scheme: light dark;
	--ground: light-dark(#f3f1ed, oklch(20.5% 0 none));
	--ink: light-dark(rgb(20 20 20 / 92%), oklch(98.5% 0 none));
}
body {
	align-items: center;
	background: var(--ground);
	color: var(--ink);
	cursor: default;
	display: flex;
	font: 13px / 20px -apple-system, 'Segoe UI', system-ui, 'PingFang SC', 'Microsoft YaHei', sans-serif;
	height: 100vh;
	justify-content: center;
	margin: 0;
	overflow: hidden;
	user-select: none;
	-webkit-app-region: drag;
}
body::after {
	animation: pass 1.6s ease-in-out infinite;
	background: var(--ink);
	bottom: 0;
	content: '';
	height: 2px;
	left: 0;
	opacity: 0.35;
	position: fixed;
	width: 30%;
}
@keyframes pass {
	from { transform: translateX(-100%); }
	to { transform: translateX(334%); }
}
@media (prefers-reduced-motion: reduce) {
	body::after { animation: none; width: 100%; }
}
</style>
<p>${words}</p>
`;
}
