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
import { markdownLinkRange, markdownLinkTarget } from '../../../../../../../../markdown-preview';
import { registerConversationInputActions } from '../../../../../../../actions/registerConversationInputActions';
import { terminalActionScopeId } from '../../../../../../../actions/terminal-action-contracts';
import type { WorkbenchPanelAgentConversations } from '../../../../../../../types/workbench-panel-agent-conversations';
import type { WorkbenchTerminalFileTarget } from '../../../../../../../types/workbench-terminal-surface';
import type { WorkbenchPanelWorkspaceView } from '../../../../../types/panel-workspace-view';

/** What a file that would not open says, by the File Bar's code for why, as a terminal link does. */
const OPEN_FAILURES: ReadonlyMap<string, MessageDescriptor> = new Map([
	['link-policy-blocked', projectedTerminalMessages.linkBlocked],
	['not-found', projectedTerminalMessages.linkFileMissing],
	['outside-scope', projectedTerminalMessages.linkFileOutside],
]);

/**
 * What a Panel's conversation does with the files, links and code its messages name: a file opens as
 * the terminal's own file links open it, from the terminal's folder on its machine, at the lines
 * named with it or where a change left its text, where a name of one is looked up as the terminal
 * looks up its links' files, a web address in the person's browser, and a failure says why where the terminal's link would. The commands the
 * person ran lately are those of every conversation of the same Agent, and what names the
 * conversation goes to the Panel's header through `showHeading`. Files on the computer the Agent runs
 * on already, which it reads where they are, are picked there from `folder` on, the Agent's. What the
 * person drops on `root`, the Panel's place for the conversation, from the File Bar goes into its
 * input box, as what the terminal takes from elsewhere in the window does.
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
	const { filePicker, keepClear, openExternal, shortcutPlatform, statusLineLook } = conversations;
	const { actionRuntime, actionScope, terminalPathDrops } = view;
	const fileLinks = view.terminalFileLinks;
	const notifications = view.terminalNotifications;
	return React.useMemo((): LiveConversationPorts => {
		const warn = (message: string): void => {
			notifications?.notify({ message, severity: 'warning' }).catch(() => undefined);
		};
		const open = (target: WorkbenchTerminalFileTarget): void => {
			if (fileLinks === undefined) {
				warn(intl.formatMessage(projectedTerminalMessages.linkFailed));
				return;
			}
			fileLinks.open({ panelId, presentationId }, target, new AbortController().signal).then(
				(result) => {
					if (result.kind !== 'failed') return;
					warn(
						intl.formatMessage(
							OPEN_FAILURES.get(result.code) ?? projectedTerminalMessages.linkFailed,
						),
					);
				},
				() => warn(intl.formatMessage(projectedTerminalMessages.linkFailed)),
			);
		};
		return {
			...(filePicker?.picksFor(presentationId) === true
				? {
						pickFiles: () => filePicker.pick(presentationId, folder),
						placesOf: filePicker.arriving,
					}
				: {}),
			copyPath: (path) => {
				navigator.clipboard
					.writeText(path)
					.catch(() => warn(intl.formatMessage(projectedTerminalMessages.clipboardWriteFailed)));
			},
			highlight: (code, language) =>
				loadCodeEditor(locale).then((runtime) => runtime.tokenizeCode(code, language, runtime)),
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
			openLink: (href) => {
				const target = markdownLinkTarget(href);
				if (target.kind === 'address') openExternal?.(target.address);
				if (target.kind !== 'path') return;
				const range = markdownLinkRange(target.fragment);
				open({ column: range?.startColumn, line: range?.startLineNumber, path: target.path });
			},
			probeFile:
				fileLinks === undefined
					? undefined
					: (path, signal) => fileLinks.probe({ panelId, presentationId }, { path }, signal),
			readImage:
				fileLinks === undefined
					? undefined
					: async (path, namedBy) => {
							const text = await fileLinks.readImage({ panelId, presentationId }, path, namedBy);
							return text === null ? { kind: 'unreadable' } : { kind: 'read', text };
						},
			recentCommands,
			shortcutPlatform,
			showHeading,
			statusLineLook,
		};
	}, [
		actionRuntime,
		actionScope,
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
		statusLineLook,
		terminalPathDrops,
	]);
}
