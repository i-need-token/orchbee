import { type createOrchbeeIntl, projectedTerminalMessages } from '@orchbee/i18n';
import type { ProjectedTerminalLinkAction } from '@orchbee/terminal';

import styles from './ProjectedTerminalLinkAction.module.css';

export function showProjectedTerminalLinkAction(
	{ anchor, dismiss, macOS, open, root, signal, target }: ProjectedTerminalLinkAction,
	intl: ReturnType<typeof createOrchbeeIntl>,
): void {
	const document = root.ownerDocument;
	const view = document.defaultView;
	if (view === null || !root.isConnected) {
		dismiss();
		return;
	}
	const previous = document.activeElement;
	const button = document.createElement('button');
	button.type = 'button';
	button.popover = 'manual';
	button.className = styles['action'] ?? '';
	let label = projectedTerminalMessages.linkOpenUrl;
	if (target.kind === 'file') label = projectedTerminalMessages.linkOpenFile;
	else if (/^mailto:/iu.test(target.url)) label = projectedTerminalMessages.linkOpenEmail;
	const shortcut = document.createElement('kbd');
	shortcut.textContent = intl.formatMessage(projectedTerminalMessages.linkShortcut, {
		modifier: macOS ? '⌘' : 'Ctrl',
	});
	button.append(intl.formatMessage(label), shortcut);
	button.addEventListener('click', (event) => {
		event.stopPropagation();
		open();
	});
	button.addEventListener('keydown', (event) => {
		if (event.key !== 'Escape') return;
		event.preventDefault();
		event.stopPropagation();
		dismiss();
	});
	button.addEventListener('blur', dismiss);
	document.addEventListener(
		'pointerdown',
		(event) => {
			if (!event.composedPath().includes(button)) dismiss();
		},
		{ capture: true, signal },
	);
	view.addEventListener('scroll', dismiss, { capture: true, signal });
	view.addEventListener('resize', dismiss, { signal });
	signal.addEventListener(
		'abort',
		() => {
			const restore = document.activeElement === button;
			button.remove();
			if (restore && previous instanceof view.HTMLElement) previous.focus({ preventScroll: true });
		},
		{ once: true },
	);

	// Stay inside the terminal focus boundary while escaping clipping by the pane and its splits.
	root.appendChild(button);
	button.showPopover();
	const { width, height } = button.getBoundingClientRect();
	const left = Math.min(anchor.left, view.innerWidth - width);
	const above = anchor.top - height;
	const top = above >= 0 ? above : Math.min(anchor.bottom, view.innerHeight - height);
	button.style.left = `${Math.max(0, left)}px`;
	button.style.top = `${Math.max(0, top)}px`;
	button.focus({ preventScroll: true });
}
