import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	projectedTerminalMessages,
	resolveOrchbeeLocale,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';
import * as React from 'react';

import type {
	LiveConversationPorts,
	LiveRecentCommands,
} from '../../../../../../../../agent-conversation-live';
import { loadCodeEditor } from '../../../../../../../../code-editor';
import { pathToCopy } from '../../../../../../../../link-bar';
import { markdownLinkRange, markdownLinkTarget } from '../../../../../../../../markdown-preview';
import { registerConversationInputActions } from '../../../../../../../actions/registerConversationInputActions';
import { terminalActionScopeId } from '../../../../../../../actions/terminal-action-contracts';
import type { WorkbenchPanelAgentConversations } from '../../../../../../../types/workbench-panel-agent-conversations';
import type {
	WorkbenchTerminalFileOpenResult,
	WorkbenchTerminalFileTarget,
	WorkbenchTerminalLinkWay,
} from '../../../../../../../types/workbench-terminal-surface';
import {
	agentScreenIssueUrl,
	agentScreenReport,
} from '../../../../../../../utils/agent-screen-report';
import type { WorkbenchPanelWorkspaceView } from '../../../../../types/panel-workspace-view';

/** What a link that would not open says, by the code for why, as a terminal's link does. */
const OPEN_FAILURES: ReadonlyMap<string, MessageDescriptor> = new Map([
	['link-policy-blocked', projectedTerminalMessages.linkBlocked],
	['not-found', projectedTerminalMessages.linkFileMissing],
	['outside-scope', projectedTerminalMessages.linkFileOutside],
]);
/** An address of the web, which the person's setting for links sends where it opens. */
const WEB_ADDRESS = /^https?:/iu;

/**
 * What a Panel's conversation does with the files, links and code its messages name, as the terminal
 * its Agent runs in does with its own links: a file opens from the terminal's folder on its machine,
 * at the lines named with it or where a change left its text, a name of one is looked up, its path
 * copied whole and its content looked into from there, and a web address opens where the person's
 * setting for links has it, on the terminal's machine; a failure says why where the terminal's link
 * would. The commands the person ran lately are those of every conversation of the same Agent, and
 * what names the conversation goes to the Panel's header through `showHeading`. Files on the computer
 * the Agent runs on already, which it reads where they are, are picked there from `folder` on, the
 * Agent's. What the person drops on `root`, the Panel's place for the conversation, from the File Bar
 * goes into its input box, as what the terminal takes from elsewhere in the window does. A screen of
 * the Agent's that only its terminal shows is dealt with there, which the next Panels do not follow.
 */
export function useConversationMessagePorts(
	conversations: WorkbenchPanelAgentConversations,
	panelId: string,
	presentationId: TerminalPresentationId,
	view: WorkbenchPanelWorkspaceView,
	folder: string | null,
	recentCommands: LiveRecentCommands,
	showHeading: NonNullable<LiveConversationPorts['showHeading']>,
	root: React.RefObject<HTMLElement | null>,
): LiveConversationPorts {
	const intl = useOrchbeeIntl();
	const locale = resolveOrchbeeLocale([intl.locale]);
	const { clientBuild, filePicker, keepClear, openExternal, shortcutPlatform, statusLineLook } =
		conversations;
	const { actionRuntime, actionScope, terminalPathDrops } = view;
	const fileLinks = view.terminalFileLinks;
	const notifications = view.terminalNotifications;
	const webLinks = view.terminalWebLinks;
	// The terminal takes the keys as a press on the Panel header's switch gives them.
	const showTerminal = useMemoizedFn(() => {
		conversations.views.show(presentationId, 'terminal');
		view.requestTerminalFocus();
	});
	return React.useMemo((): LiveConversationPorts => {
		const terminal = { panelId, presentationId };
		const warn = (failed: MessageDescriptor): void => {
			const message = intl.formatMessage(failed);
			notifications?.notify({ message, severity: 'warning' }).catch(() => undefined);
		};
		const opening = (opened: Promise<WorkbenchTerminalFileOpenResult>): void => {
			opened.then(
				(result) => {
					if (result.kind !== 'failed') return;
					warn(OPEN_FAILURES.get(result.code) ?? projectedTerminalMessages.linkFailed);
				},
				() => warn(projectedTerminalMessages.linkFailed),
			);
		};
		const open = (target: WorkbenchTerminalFileTarget): void => {
			if (fileLinks === undefined) warn(projectedTerminalMessages.linkFailed);
			else opening(fileLinks.open(terminal, target, new AbortController().signal));
		};
		const openAddress = (address: string, way: WorkbenchTerminalLinkWay): void => {
			if (webLinks === undefined || !WEB_ADDRESS.test(address)) openExternal?.(address);
			else opening(webLinks.open(terminal, address, way, new AbortController().signal));
		};
		const copy = async (text: string, failed: MessageDescriptor): Promise<boolean> => {
			try {
				await navigator.clipboard.writeText(text);
				return true;
			} catch {
				warn(failed);
				return false;
			}
		};
		return {
			...(filePicker?.picksFor(presentationId) === true
				? {
						pickFiles: () => filePicker.pick(presentationId, folder),
						placesOf: filePicker.arriving,
					}
				: {}),
			copyAddress: (address) =>
				copy(
					address,
					WEB_ADDRESS.test(address)
						? projectedTerminalMessages.linkCopyFailed
						: projectedTerminalMessages.clipboardWriteFailed,
				),
			copyPath: (path) => {
				const read = pathToCopy(
					path,
					fileLinks?.wholePath(terminal, { path }) ?? Promise.resolve(null),
				);
				return async () => copy(await read(), projectedTerminalMessages.clipboardWriteFailed);
			},
			highlight: (code, language) =>
				loadCodeEditor(locale).then((runtime) => runtime.tokenizeCode(code, language, runtime)),
			hoverFile: fileLinks === undefined ? undefined : (link) => fileLinks.hover(terminal, link),
			keepClear,
			offerInput: (input) => {
				const scope = actionRuntime.createScope(terminalActionScopeId(presentationId), actionScope);
				const endActions = registerConversationInputActions(actionRuntime, scope, input);
				const element = root.current;
				const endDrops =
					element === null
						? undefined
						: terminalPathDrops?.registerConversation(
								presentationId,
								scope,
								element,
								input.showDrop,
							);
				return () => {
					endDrops?.();
					endActions();
				};
			},
			openFile: (path, passages) => open({ passages, path }),
			openInBrowser: (url) => openExternal?.(url),
			openLink: (href) => {
				const target = markdownLinkTarget(href);
				if (target.kind === 'address') openAddress(target.address, 'main');
				if (target.kind !== 'path') return;
				const range = markdownLinkRange(target.fragment);
				open({ column: range?.startColumn, line: range?.startLineNumber, path: target.path });
			},
			otherLinkWay:
				webLinks === undefined
					? undefined
					: (url) => ({
							...webLinks.otherWay(terminal, url),
							open: () => openAddress(url, 'other'),
						}),
			probeFile:
				fileLinks === undefined
					? undefined
					: (path, signal) => fileLinks.probe(terminal, { path }, signal),
			readImage:
				fileLinks === undefined
					? undefined
					: async (path, namedBy) => {
							const picture = await fileLinks.readImage(terminal, path, namedBy);
							return picture === null ? { kind: 'unreadable' } : { kind: 'picture', picture };
						},
			recentCommands,
			reportScreen:
				openExternal === undefined
					? undefined
					: async (agent, screen) => {
							try {
								await navigator.clipboard.writeText(agentScreenReport(agent, screen, clientBuild));
							} catch {
								return false;
							}
							openExternal(agentScreenIssueUrl(agent));
							return true;
						},
			shortcutPlatform,
			showHeading,
			showTerminal,
			statusLineLook,
		};
	}, [
		actionRuntime,
		actionScope,
		clientBuild,
		fileLinks,
		filePicker,
		folder,
		intl,
		keepClear,
		locale,
		notifications,
		openExternal,
		panelId,
		presentationId,
		recentCommands,
		root,
		shortcutPlatform,
		showHeading,
		showTerminal,
		statusLineLook,
		terminalPathDrops,
		webLinks,
	]);
}
