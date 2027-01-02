import {
	defineAction,
	type ActionConfirmation,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { workbenchMessages } from '@orchbee/i18n';

import type { TerminalPresentation } from '../components/workbench-panel-workspace/model/panel-layout-types';
import {
	findPanel,
	getTerminalDisplayTitle,
	panelContentId,
	panelContentTitle,
	panelTerminal,
	panelTerminalPresentations,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchCloseQuestionOption } from '../model/createWorkbenchCloseQuestionOption';
import { terminalCloseImpact, terminalCloseWarningValues } from '../model/terminal-close-impact';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchAuthority, WorkbenchAuthorityClosure } from '../types/workbench-authority';
import {
	WORKBENCH_ACTION_IDS,
	type WorkbenchActionCatalog,
	type WorkbenchContentTargetInput,
	type WorkbenchPanelTargetInput,
	workbenchChildTerminalTargetInput,
	workbenchContentTargetInput,
	workbenchPanelTargetInput,
} from './workbench-action-ids';

interface RegisterWorkbenchPanelTargetCloseActionOptions {
	readonly authority: WorkbenchAuthority;
	readonly closeQuestionOption: WorkbenchCloseQuestionOption;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

type CloseTargetInput = WorkbenchPanelTargetInput & {
	readonly presentationId?: string | undefined;
};

function closureFor(
	input: CloseTargetInput,
	type: 'panel-close' | 'panel-close-if-idle',
): WorkbenchAuthorityClosure {
	return {
		panelId: input.panelId,
		...(input.presentationId === undefined ? {} : { presentationId: input.presentationId }),
		tabId: input.tabId,
		terminalContextId: input.terminalContextId,
		type,
	};
}

function contentClosureFor(
	input: WorkbenchContentTargetInput,
	type: 'content-close' | 'content-close-if-idle',
): WorkbenchAuthorityClosure {
	return {
		contentId: input.contentId,
		panelId: input.panelId,
		tabId: input.tabId,
		terminalContextId: input.terminalContextId,
		type,
	};
}

/**
 * Closes a Panel named by its location, in whichever Workspace shows it, so a sidebar Agent row can
 * close its Agent without moving the view. As the Panel's own Close, it ends every terminal the
 * Panel holds, and asks first when one of them runs something. The child terminal pair closes one
 * child terminal of the Panel the same way, from its bottom bar item or its sub-Agent row, and the
 * content pair one content of the Panel, from its tab or the Close key, where the authority closes
 * one content.
 */
export function registerWorkbenchPanelTargetCloseAction({
	authority,
	closeQuestionOption,
	projectWorkspaceRuntime,
	scope,
	typedRuntime,
}: RegisterWorkbenchPanelTargetCloseActionOptions): readonly ActionDisposable[] {
	const category = { id: 'panels', title: workbenchMessages.actionCategoryPanels };
	const execution = {
		concurrency: 'serialize' as const,
		// As the Panel's own Close, a close waits only for an earlier close of its own Panel.
		concurrencyKey: (input: CloseTargetInput) =>
			`${input.terminalContextId}:${input.tabId}:${input.panelId}`,
		mode: 'foreground' as const,
	};
	const resolvePanel = (input: CloseTargetInput) => {
		const context = projectWorkspaceRuntime.getTerminalContext(input.terminalContextId);
		const tab = context?.panelWorkspaceStore
			.getSnapshot()
			.tabs.find((candidate) => candidate.tabId === input.tabId);
		return tab === undefined ? null : findPanel(tab.root, input.panelId);
	};
	const closedTerminals = (input: CloseTargetInput): readonly TerminalPresentation[] => {
		const panel = resolvePanel(input);
		if (panel === null) return [];
		if (input.presentationId === undefined) return panelTerminalPresentations(panel);
		return (panelTerminal(panel)?.childPresentations ?? []).filter(
			(child) => child.presentationId === input.presentationId,
		);
	};
	const availability = <Input extends CloseTargetInput>(_context: unknown, input: Input) => {
		if (input.presentationId !== undefined && !authority.childTerminalActions)
			return { kind: 'hidden' as const };
		return closedTerminals(input).length === 0
			? { kind: 'disabled' as const }
			: { kind: 'enabled' as const };
	};
	// A close that runs nothing closes without asking, and only the authority can tell. When it
	// runs something, `confirm` asks as its own Action, because this one has already asked.
	const askAuthority = async <Input extends CloseTargetInput>(
		context: ActionExecutionContext,
		input: Input,
		confirm: (input: Input, source: ActionExecutionContext['source']) => void,
	): Promise<ActionResult<void>> => {
		const result = await authority.close(context, closureFor(input, 'panel-close-if-idle'));
		if (result.kind !== 'blocked' || result.code !== 'confirmation-required') return result;
		confirm(input, context.source);
		return { kind: 'unchanged' };
	};
	const target = (input: CloseTargetInput) => ({ id: input.panelId, type: 'panel' as const });
	const confirmation =
		(title: (input: CloseTargetInput) => ActionConfirmation['title']) =>
		<Input extends CloseTargetInput>(input: Input): ActionConfirmation => ({
			cancelLabel: workbenchMessages.panelCancel,
			confirmLabel: workbenchMessages.panelClose,
			defaultAnswer: 'confirm',
			description: {
				...workbenchMessages.terminalCloseWarning,
				values: terminalCloseWarningValues(
					terminalCloseImpact(closedTerminals(input), authority.terminalStopped),
				),
			},
			option: closeQuestionOption(),
			risk: 'destructive',
			title: title(input),
			watch: (withdraw: () => void) =>
				authority.watchClose(closureFor(input, 'panel-close'), withdraw),
		});
	const closeConfirmed = <Input extends CloseTargetInput>(
		context: ActionExecutionContext,
		input: Input,
	) => authority.close(context, closureFor(input, 'panel-close'));
	const resolveContent = (input: WorkbenchContentTargetInput) => {
		const content = resolvePanel(input)?.content;
		return content !== undefined && panelContentId(content) === input.contentId ? content : null;
	};
	// A terminal content ends with its child terminals; a file runs nothing.
	const contentTerminals = (
		input: WorkbenchContentTargetInput,
	): readonly TerminalPresentation[] => {
		const content = resolveContent(input);
		return content?.kind === 'terminal'
			? [content.primaryPresentation, ...content.childPresentations]
			: [];
	};
	const contentAvailability = (_context: unknown, input: WorkbenchContentTargetInput) => {
		if (authority.areaCommands !== true) return { kind: 'hidden' as const };
		return resolveContent(input) === null
			? { kind: 'disabled' as const }
			: { kind: 'enabled' as const };
	};
	return [
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: availability,
				handler: {
					execute: (context, input) =>
						askAuthority(context, input, (asked, source) => {
							typedRuntime.execute(WORKBENCH_ACTION_IDS.closePanelTargetConfirmed, asked, {
								scope,
								source,
								target: target(asked),
							});
						}),
				},
				id: WORKBENCH_ACTION_IDS.closePanelTarget,
				input: workbenchPanelTargetInput,
				title: workbenchMessages.panelClose,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				confirmation: confirmation(() => workbenchMessages.panelCloseTitle),
				execution,
				getAvailability: availability,
				handler: { execute: closeConfirmed },
				id: WORKBENCH_ACTION_IDS.closePanelTargetConfirmed,
				input: workbenchPanelTargetInput,
				title: workbenchMessages.panelClose,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: availability,
				handler: {
					execute: (context, input) =>
						askAuthority(context, input, (asked, source) => {
							typedRuntime.execute(WORKBENCH_ACTION_IDS.closeChildTerminalTargetConfirmed, asked, {
								scope,
								source,
								target: target(asked),
							});
						}),
				},
				id: WORKBENCH_ACTION_IDS.closeChildTerminalTarget,
				input: workbenchChildTerminalTargetInput,
				title: workbenchMessages.panelClose,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				// The question names the one child terminal it ends.
				confirmation: confirmation((input) => {
					const [child] = closedTerminals(input);
					return {
						...workbenchMessages.panelChildTerminalCloseTitle,
						values: { name: child === undefined ? '' : getTerminalDisplayTitle(child) },
					};
				}),
				execution,
				getAvailability: availability,
				handler: { execute: closeConfirmed },
				id: WORKBENCH_ACTION_IDS.closeChildTerminalTargetConfirmed,
				input: workbenchChildTerminalTargetInput,
				title: workbenchMessages.panelClose,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution,
				getAvailability: contentAvailability,
				// A content that runs nothing closes without asking, and only the authority can tell.
				handler: {
					execute: async (context, input) => {
						const result = await authority.close(
							context,
							contentClosureFor(input, 'content-close-if-idle'),
						);
						if (result.kind !== 'blocked' || result.code !== 'confirmation-required') {
							return result;
						}
						typedRuntime.execute(WORKBENCH_ACTION_IDS.closeContentTargetConfirmed, input, {
							scope,
							source: context.source,
							target: target(input),
						});
						return { kind: 'unchanged' };
					},
				},
				id: WORKBENCH_ACTION_IDS.closeContentTarget,
				input: workbenchContentTargetInput,
				title: workbenchMessages.panelClose,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				// The question names the content it ends.
				confirmation: (input) => {
					const content = resolveContent(input);
					return {
						cancelLabel: workbenchMessages.panelCancel,
						confirmLabel: workbenchMessages.panelClose,
						defaultAnswer: 'confirm',
						description: {
							...workbenchMessages.terminalCloseWarning,
							values: terminalCloseWarningValues(
								terminalCloseImpact(contentTerminals(input), authority.terminalStopped),
							),
						},
						option: closeQuestionOption(),
						risk: 'destructive',
						title: {
							...workbenchMessages.panelContentCloseTitle,
							values: { name: content === null ? '' : panelContentTitle(content) },
						},
						watch: (withdraw: () => void) =>
							authority.watchClose(contentClosureFor(input, 'content-close'), withdraw),
					};
				},
				execution,
				getAvailability: contentAvailability,
				handler: {
					execute: (context, input) =>
						authority.close(context, contentClosureFor(input, 'content-close')),
				},
				id: WORKBENCH_ACTION_IDS.closeContentTargetConfirmed,
				input: workbenchContentTargetInput,
				title: workbenchMessages.panelClose,
			}),
		),
	];
}
