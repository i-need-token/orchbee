import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationNavigationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	ProductIcon,
} from '@orchbee/ui/components';
import { useMemo, useRef, useState, type ReactNode } from 'react';

import type { AgentConversationViewPorts } from '../../../../agent-conversation-view-ports';
import type { FileMenuRequest } from '../../hooks/useFileMenu';

interface FileMenuProps {
	/** The menu asked for last; null while none is. */
	readonly request: FileMenuRequest | null;
	readonly ports: Pick<AgentConversationViewPorts, 'copyPath' | 'openFile' | 'revealFile'>;
	readonly onClose: () => void;
}

/**
 * The menu a conversation's list opens on a file's name, with the product's file actions: open the
 * file, show it in the File Bar where one can, copy its path. It keeps the file asked for while it
 * closes. As the product's tree menus do, it gives the keys back to what had them before a chosen
 * action runs, so an action that moves them, as opening the file does, keeps them where it moved
 * them.
 */
export function FileMenu({ onClose, ports, request }: FileMenuProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [shown, setShown] = useState(request);
	if (request !== null && request !== shown) setShown(request);
	const chosen = useRef<(() => void) | null>(null);
	const anchor = useMemo(
		() =>
			shown === null ? null : { getBoundingClientRect: () => new DOMRect(shown.x, shown.y, 0, 0) },
		[shown],
	);
	const finalFocus = useMemoizedFn((): HTMLElement | false => {
		const run = chosen.current;
		chosen.current = null;
		const focus = shown?.focus ?? null;
		const taking = focus !== null && focus.isConnected ? focus : null;
		if (run === null) {
			if (taking === null) return false;
			const { activeElement, body } = taking.ownerDocument;
			// A press outside has placed the keys already; the menu would take them back.
			const placed =
				activeElement !== null &&
				activeElement !== body &&
				activeElement.closest('[role="menu"]') === null;
			return placed ? false : taking;
		}
		taking?.focus({ preventScroll: true });
		run();
		return false;
	});
	if (shown === null || anchor === null) return null;
	const { path } = shown;
	const { revealFile } = ports;
	const messages = agentConversationNavigationMessages;
	return (
		<DropdownMenu
			open={request !== null}
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<DropdownMenuContent anchor={anchor} finalFocus={finalFocus}>
				<DropdownMenuItem
					onClick={() => {
						chosen.current = () => ports.openFile(path);
					}}
				>
					<ProductIcon name='go-to-file' size='menu-leading' />
					{intl.formatMessage(messages.fileOpen)}
				</DropdownMenuItem>
				{revealFile === undefined ? null : (
					<DropdownMenuItem
						onClick={() => {
							chosen.current = () => revealFile(path);
						}}
					>
						<ProductIcon name='files' size='menu-leading' />
						{intl.formatMessage(messages.fileReveal)}
					</DropdownMenuItem>
				)}
				<DropdownMenuSeparator />
				<DropdownMenuItem
					onClick={() => {
						chosen.current = () => ports.copyPath(path);
					}}
				>
					<ProductIcon name='copy' size='menu-leading' />
					{intl.formatMessage(messages.fileCopyPath)}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
