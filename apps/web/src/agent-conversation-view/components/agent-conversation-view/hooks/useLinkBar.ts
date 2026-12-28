import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useRef, type RefObject } from 'react';

import {
	linkedAddress,
	showLinkBar,
	type LinkBarKind,
	type LinkBarOtherWay,
	type LinkChoice,
} from '../../../../link-bar';
import { markdownLinkTarget } from '../../../../markdown-preview';
import type { AgentConversationViewPorts } from '../../../agent-conversation-view-ports';
import type { HeldRow } from '../../../HeldRow';
import { linkPieceAt, type WindowPoint } from '../utils/linkPieceAt';

interface LinkBarOptions {
	readonly focusList: () => void;
	/** The view's root, which the bar stands in. */
	readonly frame: RefObject<HTMLElement | null>;
	readonly heldRow: HeldRow;
	readonly ports: AgentConversationViewPorts;
	/** Whether the view shows as on a touch screen, whose keys open no link at once. */
	readonly touch: boolean;
}

/** How a view follows the links the person chooses in it. */
interface LinkFollowing {
	readonly followFile: (path: string, choice: LinkChoice) => void;
	readonly followLink: (href: string, choice: LinkChoice) => void;
}

/** What a link names, and what can be done with it. */
interface NamedLink {
	readonly kind: LinkBarKind;
	/** Starts what copying it needs as the copy is offered, and returns what copies it. */
	readonly offerCopy: () => () => Promise<boolean>;
	/** Opens it the main way; null for what nothing opens. */
	readonly open: (() => void) | null;
	readonly otherWay: LinkBarOtherWay | null;
}

/** What a path ends in that names a folder. */
const FOLDER = /[\\/]$/u;

/**
 * Whether the click on a link ended a drag that selected some of its words, and is not meant for it.
 * Words selected before, the link's among them, stay selected through a click on it.
 */
function endsSelection(link: HTMLElement): boolean {
	const selection = document.getSelection();
	if (selection === null || selection.isCollapsed) return false;
	return link.contains(selection.anchorNode) && link.contains(selection.focusNode);
}

/**
 * Follows the links and the names of files in a conversation as a terminal does its links: a click, a
 * tap or Enter shows the bar of what can be done with one, and with `Ctrl`/`Cmd` held, or by the
 * middle button, it opens at once. While a bar stands, a list that follows its end keeps the link's
 * row in place, so that what the Agent goes on to write moves nothing from under it.
 */
export function useLinkBar({
	focusList,
	frame,
	heldRow,
	ports,
	touch,
}: LinkBarOptions): LinkFollowing {
	const intl = useOrchbeeIntl();
	const modifier = ports.shortcutPlatform === 'apple' ? '⌘' : 'Ctrl';
	/** The bar that stands, and the link it is of; null for none. */
	const bar = useRef<{
		readonly end: (press: PointerEvent | null) => void;
		readonly link: HTMLElement;
	} | null>(null);
	useEffect(() => () => bar.current?.end(null), []);
	const show = (
		link: HTMLElement,
		named: NamedLink,
		press: WindowPoint | null,
		keyless: boolean,
	): void => {
		const root = frame.current;
		const anchor = linkPieceAt(link, press);
		if (root === null || anchor === null) return;
		const controller = new AbortController();
		const { signal } = controller;
		const letGo = heldRow.keepAt(link);
		const end = (pressed: PointerEvent | null): void => {
			if (signal.aborted) return;
			bar.current = null;
			controller.abort();
			letGo(pressed);
		};
		bar.current = { end, link };
		const closing = (open: () => void) => (): void => {
			end(null);
			open();
		};
		const { kind, open, otherWay } = named;
		showLinkBar({
			anchor,
			copy: named.offerCopy(),
			dismiss: end,
			giveKeysBack:
				press === null
					? () => {
							if (link.isConnected) link.focus({ preventScroll: true });
							else focusList();
						}
					: null,
			intl,
			kind,
			link,
			modifier: keyless ? null : modifier,
			open: open === null ? null : closing(open),
			otherWay: otherWay === null ? null : { ...otherWay, open: closing(otherWay.open) },
			root,
			signal,
		});
	};
	const follow = (choice: LinkChoice, named: NamedLink): void => {
		const { currentTarget: link, nativeEvent } = choice;
		// A key that presses a button, or a screen reader that does, counts no clicks.
		const press =
			'button' in choice && choice.detail > 0 ? { x: choice.clientX, y: choice.clientY } : null;
		const shown = press !== null && bar.current?.link === link;
		bar.current?.end(null);
		const atOnce = modifier === '⌘' ? choice.metaKey : choice.ctrlKey;
		if (named.open !== null && (atOnce || choice.type === 'auxclick')) {
			named.open();
			return;
		}
		if (shown || (press !== null && endsSelection(link))) return;
		const finger = nativeEvent instanceof PointerEvent && nativeEvent.pointerType === 'touch';
		// The click also puts away a card that shows in the list, which may move the link first.
		queueMicrotask(() => show(link, named, press, touch || finger));
	};
	const fileAt = (path: string, open: () => void): NamedLink => ({
		kind: 'file',
		offerCopy: () => ports.copyPath(path),
		open: FOLDER.test(path) ? null : open,
		otherWay: null,
	});
	const followFile = useMemoizedFn((path: string, choice: LinkChoice) => {
		follow(
			choice,
			fileAt(path, () => ports.openFile(path)),
		);
	});
	const followLink = useMemoizedFn((href: string, choice: LinkChoice) => {
		const open = (): void => ports.openLink(href);
		const target = markdownLinkTarget(href);
		if (target.kind === 'path') follow(choice, fileAt(target.path, open));
		if (target.kind !== 'address') return;
		const { address } = target;
		const { kind, text } = linkedAddress(address);
		follow(choice, {
			kind,
			offerCopy: () => () => ports.copyAddress(text),
			open,
			otherWay: kind === 'web' ? (ports.otherLinkWay?.(address) ?? null) : null,
		});
	});
	return { followFile, followLink };
}
