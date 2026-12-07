import type { ActivationContext } from '../../../../activation';

// The messages the story and the demo it frames exchange.
const MESSAGE_TYPE = 'orchbee-demo';
// The demo starts loading once the page has, and the story is within half a screen of the view.
const NEAR = '50% 0px';
// A dot's scroll stops in the middle of its step's stretch, so a small scroll after it keeps the step.
const STEP_MIDDLE = 0.5;
// The longest a dot's scroll may run before the steps the scroll passes count again.
const STEERING_MILLISECONDS = 2_000;

type DemoCommand =
	| { readonly command: 'shown'; readonly width: number }
	| { readonly command: 'step'; readonly step: number }
	| { readonly command: 'theme'; readonly theme: 'dark' | 'light' };

/** The demo's report of where its story stands, or null for any other message. */
function demoReport(data: unknown): { readonly loading: boolean; readonly step: number } | null {
	if (typeof data !== 'object' || data === null) return null;
	if (!('type' in data) || data.type !== MESSAGE_TYPE) return null;
	if (!('state' in data) || typeof data.state !== 'string') return null;
	if (!('step' in data) || typeof data.step !== 'number') return null;
	if (!Number.isInteger(data.step) || data.step < 0) return null;
	return { loading: data.state === 'loading', step: data.step };
}

// Plays the demo as the visitor scrolls. The stage stays in the middle of the screen while the
// steps' stretches pass under it: the whole stage coming into view asks for step 1, each stretch
// after that for the next step, and scrolling back up for the earlier ones; a scroll across several
// steps asks only for the last, which the demo reaches at once. Nothing takes over the wheel, the
// keys or touch; a mouse may type into the demo's terminal window, whose wheel still scrolls the
// page. The caption and the dots follow the step the demo reports; a dot scrolls to its step's
// stretch, and the dark-window button switches the window's theme. Under reduced motion the demo
// shows each step's end, the caption changes without a fade, and a dot jumps.
export function activateStory({ document, reducedMotion }: ActivationContext): void {
	const view = document.defaultView;
	const section = document.querySelector<HTMLElement>('[data-story]');
	if (view === null || section === null) return;
	const pin = section.querySelector<HTMLElement>('[data-story-pin]');
	const stage = section.querySelector<HTMLElement>('[data-story-stage]');
	const caption = section.querySelector<HTMLElement>('[data-story-caption]');
	const windows = section.querySelector<HTMLElement>('[data-story-windows]');
	const now = section.querySelector<HTMLElement>('[data-story-now]');
	const was = section.querySelector<HTMLElement>('[data-story-was]');
	const controls = section.querySelector<HTMLElement>('[data-story-controls]');
	const dark = section.querySelector<HTMLButtonElement>('[data-story-dark]');
	const stretches = [...section.querySelectorAll<HTMLElement>('[data-story-steps] > li')];
	const dots = [...section.querySelectorAll<HTMLButtonElement>('[data-story-dot]')];
	const source = stage?.dataset['storySource'];
	if (
		pin === null ||
		stage === null ||
		windows === null ||
		caption === null ||
		now === null ||
		was === null ||
		controls === null ||
		dark === null ||
		source === undefined
	)
		return;
	// Each caption as its stretch words it, the bold lead included.
	const captions = stretches.map((stretch) => [...stretch.childNodes]);
	caption.hidden = false;
	controls.hidden = false;
	// The quiet panels share out only the width the stage shows, as the demo's do.
	const shareWidth = (): void => {
		windows.style.setProperty('--ob-comp-demo-pair-shown-inline-size', `${stage.clientWidth}px`);
	};
	shareWidth();
	view.addEventListener('resize', shareWidth, { passive: true });

	let frame: HTMLIFrameElement | null = null;
	/** Whether the demo has answered: before that, it may not hear what the page sends. */
	let heard = false;
	/** The step the scroll asks for, the one last sent, and the one the caption shows. */
	let wanted = 0;
	let sent = -1;
	let shown = -1;
	let darkWindow = false;
	/** The width of the frame the stage shows, as last told to the demo. */
	let toldWidth = 0;
	/** While a dot's scroll runs, its step; the steps the scroll passes on the way do not count. */
	let steering: number | null = null;
	let steeringTimer = 0;

	const send = (command: DemoCommand): void => {
		frame?.contentWindow?.postMessage({ type: MESSAGE_TYPE, ...command }, view.location.origin);
	};

	// However narrow the stage, the frame lays out at least a tablet's width, and the stage shows its
	// left side; the demo shares out only what shows between its windows, and keeps its cursor there.
	const tellWidth = (): void => {
		const width = stage.clientWidth;
		if (!heard || width === toldWidth || width <= 0) return;
		toldWidth = width;
		send({ command: 'shown', width });
	};

	const show = (step: number): void => {
		if (step === shown) return;
		shown = step;
		was.replaceChildren(...now.childNodes);
		now.replaceChildren(...(captions[step - 1] ?? []).map((node) => node.cloneNode(true)));
		caption.dataset['turn'] = caption.dataset['turn'] === 'a' ? 'b' : 'a';
		for (const [index, dot] of dots.entries()) {
			if (index + 1 === step) dot.setAttribute('aria-current', 'step');
			else dot.removeAttribute('aria-current');
			dot.toggleAttribute('data-past', index + 1 < step);
		}
	};

	const ask = (step: number): void => {
		wanted = step;
		if (!heard) {
			// Until the demo answers, the caption follows the scroll.
			show(step);
			return;
		}
		if (step === sent) return;
		sent = step;
		send({ command: 'step', step });
	};

	/** Where the story stands: the section's top on screen, the stage's resting top, and a stretch. */
	const measure = (): { top: number; rest: number; stretch: number } => ({
		top: section.getBoundingClientRect().top,
		rest: Number.parseFloat(view.getComputedStyle(pin).top) || 0,
		stretch: stretches[0]?.getBoundingClientRect().height ?? 0,
	});

	const stepAtScroll = (): number => {
		const { top, rest, stretch } = measure();
		const past = rest - top;
		const windowShown = top + stage.offsetHeight <= document.documentElement.clientHeight + 1;
		if (past < 0 && !windowShown) return 0;
		if (stretch <= 0) return 1;
		return Math.min(stretches.length, Math.max(1, Math.floor(past / stretch) + 1));
	};

	let scheduled = false;
	const follow = (): void => {
		if (scheduled) return;
		scheduled = true;
		view.requestAnimationFrame(() => {
			scheduled = false;
			const step = stepAtScroll();
			if (steering !== null) {
				if (step !== steering) return;
				steering = null;
			}
			ask(step);
		});
	};
	const stopSteering = (): void => {
		if (steering === null) return;
		steering = null;
		follow();
	};
	view.addEventListener('scroll', follow, { passive: true });
	view.addEventListener('resize', follow, { passive: true });
	view.addEventListener('resize', tellWidth, { passive: true });
	view.addEventListener('scrollend', stopSteering);
	// The visitor's own scroll takes over from a dot's.
	view.addEventListener('wheel', stopSteering, { passive: true });
	view.addEventListener('touchstart', stopSteering, { passive: true });

	for (const dot of dots)
		dot.addEventListener('click', () => {
			const step = Number(dot.dataset['storyDot']);
			const { top, rest, stretch } = measure();
			steering = step;
			ask(step);
			view.clearTimeout(steeringTimer);
			steeringTimer = view.setTimeout(stopSteering, STEERING_MILLISECONDS);
			view.scrollTo({
				top: view.scrollY + top - rest + (step - STEP_MIDDLE) * stretch,
				behavior: reducedMotion ? 'instant' : 'smooth',
			});
		});

	dark.addEventListener('click', () => {
		darkWindow = !darkWindow;
		dark.setAttribute('aria-pressed', String(darkWindow));
		if (heard) send({ command: 'theme', theme: darkWindow ? 'dark' : 'light' });
	});

	view.addEventListener('message', (event) => {
		if (frame === null || event.source !== frame.contentWindow) return;
		if (event.origin !== view.location.origin) return;
		const report = demoReport(event.data);
		if (report === null) return;
		if (!heard) {
			heard = true;
			tellWidth();
			send({ command: 'theme', theme: darkWindow ? 'dark' : 'light' });
			sent = wanted;
			send({ command: 'step', step: wanted });
		}
		if (!report.loading) stage.toggleAttribute('data-ready', true);
		show(report.step);
	});

	// The frame opens at the step the scroll already stands at, in the window's theme; the page's
	// language passes with the address.
	const open = (): void => {
		if (frame !== null) return;
		const address = new URL(source, view.location.href);
		address.searchParams.set('theme', darkWindow ? 'dark' : 'light');
		if (wanted > 0) address.searchParams.set('step', String(wanted));
		frame = document.createElement('iframe');
		frame.src = `${address.pathname}${address.search}`;
		frame.title = stage.dataset['storyTitle'] ?? '';
		frame.tabIndex = -1;
		windows.append(frame);
	};
	const watch = (): void => {
		const observer = new IntersectionObserver(
			(entries) => {
				if (!entries.some((entry) => entry.isIntersecting)) return;
				observer.disconnect();
				open();
			},
			{ rootMargin: NEAR },
		);
		observer.observe(section);
	};
	if (document.readyState === 'complete') watch();
	else view.addEventListener('load', watch, { once: true });
	follow();
}
