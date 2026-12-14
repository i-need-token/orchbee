import { type createOrchbeeIntl, projectedTerminalMessages } from '@orchbee/i18n';
import type { ProjectedTerminalLinkHint } from '@orchbee/terminal';

import styles from './ProjectedTerminalLinkHint.module.css';

/** Shows how to open the link the pointer rests on, above it where it fits, until the signal aborts. */
export function showProjectedTerminalLinkHint(
	{ anchor, macOS, root, signal, target }: ProjectedTerminalLinkHint,
	intl: ReturnType<typeof createOrchbeeIntl>,
): void {
	const document = root.ownerDocument;
	const view = document.defaultView;
	if (signal.aborted || view === null || !root.isConnected) return;
	const hint = document.createElement('div');
	hint.popover = 'manual';
	hint.className = styles['hint'] ?? '';
	let label = projectedTerminalMessages.linkOpenUrl;
	if (target.kind === 'file') label = projectedTerminalMessages.linkOpenFile;
	else if (/^mailto:/iu.test(target.url)) label = projectedTerminalMessages.linkOpenEmail;
	const shortcut = document.createElement('kbd');
	shortcut.textContent = intl.formatMessage(projectedTerminalMessages.linkShortcut, {
		modifier: macOS ? '⌘' : 'Ctrl',
	});
	hint.append(intl.formatMessage(label), shortcut);
	signal.addEventListener('abort', () => hint.remove(), { once: true });

	// Stay inside the terminal focus boundary while escaping clipping by the pane and its splits.
	root.appendChild(hint);
	hint.showPopover();
	const { width, height } = hint.getBoundingClientRect();
	const left = Math.min(anchor.left, view.innerWidth - width);
	const above = anchor.top - height;
	const top = above >= 0 ? above : Math.min(anchor.bottom, view.innerHeight - height);
	hint.style.left = `${Math.max(0, left)}px`;
	hint.style.top = `${Math.max(0, top)}px`;
}
