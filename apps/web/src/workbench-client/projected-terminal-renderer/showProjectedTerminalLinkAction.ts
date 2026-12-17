import { type createOrchbeeIntl, projectedTerminalMessages } from '@orchbee/i18n';
import type { ProjectedTerminalLinkAction } from '@orchbee/terminal';

import type { ProjectedTerminalWebLinks } from '../projected-terminal-actions';
import styles from './ProjectedTerminalLinkAction.module.css';

/** What the bar of a web address offers besides opening it the main way. */
interface ProjectedTerminalWebLinkBar {
	/** Copies the address, and says so where it could not. */
	readonly copy: (url: string) => void;
	/** Opens the address the other way, as its second item does. */
	readonly openOtherWay: () => void;
	readonly webLinks: ProjectedTerminalWebLinks;
}

/**
 * The bar a click on a terminal link shows above it, as Warp's does: its main item opens the target
 * as `Ctrl`/`Cmd`+click does. A web address, where the window opens them itself, also offers the
 * other way to open it, as the person's setting makes the first one, and Copy link; the other way is
 * unavailable, and names the machine, where only the terminal's machine reaches the address.
 */
export function showProjectedTerminalLinkAction(
	{ anchor, dismiss, macOS, open, root, signal, target }: ProjectedTerminalLinkAction,
	intl: ReturnType<typeof createOrchbeeIntl>,
	web?: ProjectedTerminalWebLinkBar,
): void {
	const document = root.ownerDocument;
	const view = document.defaultView;
	if (view === null || !root.isConnected) {
		dismiss();
		return;
	}
	const bar = document.createElement('div');
	bar.popover = 'manual';
	bar.className = styles['bar'] ?? '';
	const item = (text: string, run: (() => void) | null, detail: string | null): void => {
		const button = document.createElement('button');
		button.type = 'button';
		// Keys stay with the terminal, which closes the action on a key; a press must not take focus.
		button.tabIndex = -1;
		button.addEventListener('mousedown', (event) => event.preventDefault());
		button.className = styles['action'] ?? '';
		button.append(text);
		if (detail !== null) {
			const note = document.createElement('span');
			note.className = styles['detail'] ?? '';
			note.textContent = detail;
			button.append(note);
		}
		if (run === null) {
			button.setAttribute('aria-disabled', 'true');
		} else {
			button.addEventListener('click', (event) => {
				event.stopPropagation();
				run();
			});
		}
		bar.append(button);
	};
	let label = projectedTerminalMessages.linkOpenUrl;
	if (target.kind === 'file') label = projectedTerminalMessages.linkOpenFile;
	else if (/^mailto:/iu.test(target.url)) label = projectedTerminalMessages.linkOpenEmail;
	const shortcut = intl.formatMessage(projectedTerminalMessages.linkShortcut, {
		modifier: macOS ? '⌘' : 'Ctrl',
	});
	item(intl.formatMessage(label), open, shortcut);
	if (web !== undefined && target.kind === 'url' && /^https?:/iu.test(target.url)) {
		const { url } = target;
		const other = web.webLinks.otherWay(url);
		item(
			intl.formatMessage(
				other.kind === 'orchbee'
					? projectedTerminalMessages.linkOpenInOrchbee
					: projectedTerminalMessages.linkOpenInSystemBrowser,
			),
			other.onlyOn === null ? web.openOtherWay : null,
			other.onlyOn === null
				? null
				: intl.formatMessage(projectedTerminalMessages.linkOnlyOn, { machine: other.onlyOn }),
		);
		item(
			intl.formatMessage(projectedTerminalMessages.linkCopy),
			() => {
				dismiss();
				web.copy(url);
			},
			null,
		);
	}
	document.addEventListener(
		'pointerdown',
		(event) => {
			if (!event.composedPath().includes(bar)) dismiss();
		},
		{ capture: true, signal },
	);
	view.addEventListener('scroll', dismiss, { capture: true, signal });
	view.addEventListener('resize', dismiss, { signal });
	signal.addEventListener('abort', () => bar.remove(), { once: true });

	// Stay inside the terminal focus boundary while escaping clipping by the pane and its splits.
	root.appendChild(bar);
	bar.showPopover();
	const { width, height } = bar.getBoundingClientRect();
	const left = Math.min(anchor.left, view.innerWidth - width);
	const above = anchor.top - height;
	const top = above >= 0 ? above : Math.min(anchor.bottom, view.innerHeight - height);
	bar.style.left = `${Math.max(0, left)}px`;
	bar.style.top = `${Math.max(0, top)}px`;
}
