import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { projectedTerminalMessages } from '@orchbee/i18n';
import { formatDroppedPaths } from '@orchbee/terminal/dropped-paths';
import {
	normalizePermittedExternalTerminalUrl,
	type ProjectedPasteResult,
	type TerminalHintChoiceResult,
	type ProjectedTerminalLinkOpenRequest,
	type ProjectedTerminalSideEffectResult,
	type TerminalOpenTarget,
} from '@orchbee/terminal';
import type { SelectionChanged } from '@orchbee/terminal-protocol';

import { workbenchTerminalPathsInput, workbenchTerminalTextInput } from '../../workbench';
import type { TerminalFindController } from '../terminal-find-surface';
import type { ProjectedTerminalPlatformEffects } from '../projected-terminal-platform-effects';
import {
	createProjectedTerminalClipboardActionCoordinator,
	type ProjectedTerminalClipboardActionCoordinator,
} from './createProjectedTerminalClipboardActionCoordinator';
import { createProjectedTerminalPromptNavigationCoordinator } from './createProjectedTerminalPromptNavigationCoordinator';
import {
	terminalActionDisabled,
	terminalScreenBlocked,
	UNKNOWN_PROJECTED_TERMINAL_ACTION_CONDITIONS,
	type ProjectedTerminalActionConditions,
} from './projected-terminal-action-conditions';
import {
	PROJECTED_TERMINAL_ACTION_IDS,
	type ProjectedTerminalActionCatalog,
	projectedTerminalFindActionInput,
	type ProjectedTerminalLinkActionInput,
	projectedTerminalLinkActionInput,
} from './projected-terminal-action-ids';

export interface ProjectedTerminalActionTarget {
	/** Input needs terminal control. */
	readonly canControlTerminal: boolean;
	/** Clear and Reset are screen operations any viewer may run without terminal control. */
	readonly canControlScreen: boolean;
	readonly canShowHints: boolean;
	readonly canNavigatePrompts: boolean;
	readonly canScrollHistory: boolean;
	readonly selection: SelectionChanged;
	clear(): boolean;
	clearSelection(): void;
	copySelectionAsync(): Promise<ProjectedTerminalSideEffectResult>;
	findNext(): boolean;
	findPrevious(): boolean;
	/** Gives the terminal the keys, as a drop on it does. */
	focus(): void;
	chooseVisibleHint(signal: AbortSignal): Promise<TerminalHintChoiceResult>;
	linkOpenRequestIsCurrent(request: ProjectedTerminalLinkOpenRequest): boolean;
	openLinkAsync(target: string): Promise<ProjectedTerminalSideEffectResult>;
	openTargetAsync(
		target: Extract<TerminalOpenTarget, { readonly kind: 'file' | 'url' }>,
	): Promise<ProjectedTerminalSideEffectResult>;
	paste(text: string, source: 'api' | 'clipboard' | 'drop'): Promise<ProjectedPasteResult>;
	reset(): void;
	scrollLines(amount: number): boolean;
	scrollPages(amount: number): boolean;
	scrollToNextPrompt(signal: AbortSignal): Promise<boolean>;
	scrollToBottom(): boolean;
	scrollToPreviousPrompt(signal: AbortSignal): Promise<boolean>;
	scrollToTop(): boolean;
	selectAll(): void;
}

/**
 * Opens a local file a followed link names, as the application opens files, and settles cancelled
 * once the signal aborts.
 */
export type ProjectedTerminalFileOpener = (
	target: Extract<TerminalOpenTarget, { readonly kind: 'file' }>,
	signal: AbortSignal,
) => Promise<ProjectedTerminalSideEffectResult>;

/**
 * Copies what a link names, as the link's bar does, and tells the person itself where it could not;
 * settles whether it did.
 */
export type ProjectedTerminalLinkCopier = (
	target: Extract<ProjectedTerminalLinkActionInput['target'], { readonly kind: 'file' | 'url' }>,
) => Promise<boolean>;

/**
 * Pastes a text only while the terminal's program has bracketed paste on, as its Host decides when
 * the text arrives; settles false when nothing was typed.
 */
export type ProjectedTerminalBracketedPaste = (text: string) => Promise<boolean>;

/**
 * How a window that shows pages opens the web addresses a terminal shows: the main way, as a
 * `Ctrl`/`Cmd`+click does, or the other way, as the second item of the link's bar does.
 */
export interface ProjectedTerminalWebLinks {
	/** Opens a followed web address, and settles cancelled once the signal aborts. */
	readonly open: (
		url: string,
		way: 'main' | 'other',
		signal: AbortSignal,
	) => Promise<ProjectedTerminalSideEffectResult>;
	/**
	 * Where the link's bar opens the address second, and the name of the terminal's machine where only
	 * it reaches the address, which that way then cannot open.
	 */
	readonly otherWay: (url: string) => {
		readonly kind: 'orchbee' | 'system-browser';
		readonly onlyOn: string | null;
	};
}

export interface RegisterProjectedTerminalActionsOptions {
	readonly clipboardActionCoordinator?: ProjectedTerminalClipboardActionCoordinator;
	/** Lets a disabled action name the surface state that stops it. */
	readonly conditions?: ProjectedTerminalActionConditions;
	/** Copies what a link names; without it nothing offers to. */
	readonly copyLink?: ProjectedTerminalLinkCopier;
	readonly findController: TerminalFindController;
	/** Opens a link's file target; without it the target goes to the attachment's broker. */
	readonly openFile?: ProjectedTerminalFileOpener;
	/** Pastes a text only as one bracketed paste; without it such a text is not typed. */
	readonly pasteBracketed?: ProjectedTerminalBracketedPaste;
	readonly platformEffects?: ProjectedTerminalPlatformEffects;
	readonly scope: ActionScope;
	readonly terminal: ProjectedTerminalActionTarget;
	readonly typedRuntime: TypedActionRuntime<ProjectedTerminalActionCatalog>;
	/**
	 * Opens a link's or hint's web address in the window; without it, the address goes out as an
	 * email address does.
	 */
	readonly webLinks?: ProjectedTerminalWebLinks;
}

/** Whether an address is the web's, which a window that shows pages opens itself. */
function isWebAddress(url: string): boolean {
	return /^https?:/iu.test(url);
}

export function registerProjectedTerminalActions({
	clipboardActionCoordinator = createProjectedTerminalClipboardActionCoordinator(),
	conditions = UNKNOWN_PROJECTED_TERMINAL_ACTION_CONDITIONS,
	copyLink,
	findController,
	openFile,
	pasteBracketed,
	platformEffects = {},
	scope,
	terminal,
	typedRuntime,
	webLinks,
}: RegisterProjectedTerminalActionsOptions): readonly ActionDisposable[] {
	/** Opens an address a link or hint names, the main way unless the link's bar asked for the other. */
	const openUrl = async (
		url: string,
		way: 'main' | 'other',
		signal: AbortSignal,
	): Promise<ProjectedTerminalSideEffectResult> =>
		webLinks !== undefined && isWebAddress(url)
			? webLinks.open(url, way, signal)
			: (platformEffects.openExternal?.(url) ?? terminal.openLinkAsync(url));
	const category = {
		id: 'terminal',
		title: projectedTerminalMessages.actionCategory,
	};
	const searchExecution = {
		concurrency: 'replace-latest' as const,
		concurrencyKey: () => 'terminal-search-navigation',
		mode: 'foreground' as const,
	};
	const searchAvailable = (): ActionAvailability => {
		const find = findController.getSnapshot();
		return find.isOpen && find.query.length > 0 ? { kind: 'enabled' } : { kind: 'disabled' };
	};
	const promptNavigationExecution = {
		concurrency: 'replace-latest' as const,
		concurrencyKey: () => 'terminal-prompt-navigation',
		mode: 'foreground' as const,
	};
	const historyAvailability = (available: boolean): ActionAvailability =>
		available ? { kind: 'enabled' } : terminalActionDisabled(conditions);
	const inputAvailability = (): ActionAvailability =>
		terminal.canControlTerminal ? { kind: 'enabled' } : terminalActionDisabled(conditions);
	const screenAvailability = (): ActionAvailability =>
		terminal.canControlScreen && !terminalScreenBlocked(conditions)
			? { kind: 'enabled' }
			: terminalActionDisabled(conditions);
	const clipboardWriteAvailability = (): ActionAvailability =>
		clipboardWriteIsAvailable(platformEffects) ? { kind: 'enabled' } : { kind: 'disabled' };
	const promptNavigationAvailable = () => historyAvailability(terminal.canNavigatePrompts);
	const promptNavigationCoordinator = createProjectedTerminalPromptNavigationCoordinator();
	const historyScrollExecution = {
		concurrency: 'replace-latest' as const,
		concurrencyKey: () => 'terminal-history-scroll',
		mode: 'foreground' as const,
	};
	const historyScrollAvailable = () => historyAvailability(terminal.canScrollHistory);
	return [
		promptNavigationCoordinator,
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: promptNavigationExecution,
				getAvailability: promptNavigationAvailable,
				handler: {
					execute: (context) =>
						navigatePrompt(context, promptNavigationCoordinator, (signal) =>
							terminal.scrollToPreviousPrompt(signal),
						),
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.promptPrevious,
				input: noActionInput,
				title: projectedTerminalMessages.promptPreviousAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'replace-latest',
					concurrencyKey: () => 'terminal-hints',
					mode: 'foreground',
				},
				getAvailability: () => {
					return terminal.canShowHints ? { kind: 'enabled' } : terminalActionDisabled(conditions);
				},
				handler: {
					execute: async (context) =>
						completeTerminalHintChoice(
							context,
							await terminal.chooseVisibleHint(context.signal),
							terminal,
							openUrl,
						),
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.hintsOpen,
				input: noActionInput,
				title: projectedTerminalMessages.hintsOpenAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: promptNavigationExecution,
				getAvailability: promptNavigationAvailable,
				handler: {
					execute: (context) =>
						navigatePrompt(context, promptNavigationCoordinator, (signal) =>
							terminal.scrollToNextPrompt(signal),
						),
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.promptNext,
				input: noActionInput,
				title: projectedTerminalMessages.promptNextAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: historyScrollExecution,
				getAvailability: historyScrollAvailable,
				handler: {
					execute: (context) => commitBooleanResult(context, terminal.scrollLines(-1)),
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.scrollLineUp,
				input: noActionInput,
				title: projectedTerminalMessages.scrollLineUpAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: historyScrollExecution,
				getAvailability: historyScrollAvailable,
				handler: {
					execute: (context) => commitBooleanResult(context, terminal.scrollLines(1)),
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.scrollLineDown,
				input: noActionInput,
				title: projectedTerminalMessages.scrollLineDownAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: historyScrollExecution,
				getAvailability: historyScrollAvailable,
				handler: {
					execute: (context) => commitBooleanResult(context, terminal.scrollPages(-1)),
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.scrollPageUp,
				input: noActionInput,
				title: projectedTerminalMessages.scrollPageUpAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: historyScrollExecution,
				getAvailability: historyScrollAvailable,
				handler: {
					execute: (context) => commitBooleanResult(context, terminal.scrollPages(1)),
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.scrollPageDown,
				input: noActionInput,
				title: projectedTerminalMessages.scrollPageDownAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: historyScrollExecution,
				getAvailability: historyScrollAvailable,
				handler: {
					execute: (context) => commitBooleanResult(context, terminal.scrollToTop()),
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.scrollToTop,
				input: noActionInput,
				title: projectedTerminalMessages.scrollToTopAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: historyScrollExecution,
				getAvailability: historyScrollAvailable,
				handler: {
					execute: (context) => commitBooleanResult(context, terminal.scrollToBottom()),
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.scrollToBottom,
				input: noActionInput,
				title: projectedTerminalMessages.scrollToBottomAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: () => 'terminal-clipboard-paste',
					mode: 'foreground',
				},
				getAvailability: () => {
					if (!terminal.canControlTerminal) return inputAvailability();
					return platformEffects.readClipboardText === undefined
						? { kind: 'disabled' }
						: { kind: 'enabled' };
				},
				handler: {
					execute: (context) =>
						clipboardActionCoordinator.runPaste(async () => {
							if (context.signal.aborted) return { kind: 'cancelled' };
							const clipboard = await platformEffects.readClipboardText?.();
							if (clipboard === undefined) {
								return { code: 'clipboard-read-unavailable', kind: 'blocked' };
							}
							if (clipboard.kind === 'cancelled' || context.signal.aborted) {
								return { kind: 'cancelled' };
							}
							if (clipboard.kind === 'failed') {
								return { failure: { code: clipboard.code }, kind: 'failed' };
							}
							return settlePaste(context, await terminal.paste(clipboard.text, 'clipboard'));
						}),
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.paste,
				input: noActionInput,
				title: projectedTerminalMessages.pasteAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				// Each drop pastes once, in the order the drops arrived.
				execution: {
					concurrency: 'serialize',
					concurrencyKey: () => 'terminal-paths-insert',
					mode: 'foreground',
				},
				getAvailability: inputAvailability,
				handler: {
					execute: async (context, input) => {
						// As a drop of files from the system does, the terminal takes the keys first.
						terminal.focus();
						const text = formatDroppedPaths(input.paths, input.platform);
						return settlePaste(context, await terminal.paste(text, 'drop'));
					},
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.insertPaths,
				input: workbenchTerminalPathsInput,
				title: projectedTerminalMessages.insertPathsAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				// Each text is typed once, in the order it was asked for.
				execution: {
					concurrency: 'serialize',
					concurrencyKey: () => 'terminal-text-insert',
					mode: 'foreground',
				},
				getAvailability: inputAvailability,
				handler: {
					execute: async (context, input) => {
						// The keyboard goes where the text goes, as it goes with a drop.
						terminal.focus();
						if (input.bracketed !== true) {
							return settlePaste(context, await terminal.paste(input.text, 'api'));
						}
						// The input comes back into view, as it does for an ordinary paste. Where this one is
						// refused, none goes in its place: the program could read that one as keys.
						terminal.scrollToBottom();
						if (pasteBracketed === undefined || !(await pasteBracketed(input.text))) {
							return { code: 'paste-refused', kind: 'blocked' };
						}
						context.markCommitted();
						return { kind: 'completed' };
					},
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.insertText,
				input: workbenchTerminalTextInput,
				title: projectedTerminalMessages.insertTextAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'terminal-find-surface',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (context, input) => {
						let query = input?.query;
						if (query === undefined && terminal.selection.state === 'active') {
							query = terminal.selection.preview ?? undefined;
						}
						findController.open(query);
						context.markCommitted();
						return { kind: 'completed' };
					},
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.findOpen,
				input: projectedTerminalFindActionInput,
				title: projectedTerminalMessages.findOpenAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: () => 'terminal-clear',
					mode: 'foreground',
				},
				getAvailability: screenAvailability,
				handler: {
					execute: (context) => commitBooleanResult(context, terminal.clear()),
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.clear,
				input: noActionInput,
				title: projectedTerminalMessages.clearAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: () => 'terminal-reset',
					mode: 'foreground',
				},
				getAvailability: screenAvailability,
				handler: {
					execute: (context) => {
						terminal.reset();
						context.markCommitted();
						return { kind: 'completed' };
					},
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.reset,
				input: noActionInput,
				title: projectedTerminalMessages.resetAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: searchExecution,
				getAvailability: searchAvailable,
				handler: {
					execute: (context) => navigateSearch(context, terminal.findNext()),
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.findNext,
				input: noActionInput,
				title: projectedTerminalMessages.findNextAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: searchExecution,
				getAvailability: searchAvailable,
				handler: {
					execute: (context) => navigateSearch(context, terminal.findPrevious()),
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.findPrevious,
				input: noActionInput,
				title: projectedTerminalMessages.findPreviousAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: () => 'terminal-selection-copy',
					mode: 'foreground',
				},
				getAvailability: () => {
					switch (terminal.selection.state) {
						case 'none':
						case 'evicted':
							return { kind: 'disabled', reason: projectedTerminalMessages.unavailableNoSelection };
						case 'active':
							return clipboardWriteAvailability();
					}
				},
				handler: {
					execute: async (context) => {
						if (context.signal.aborted) return { kind: 'cancelled' };
						const result: ProjectedTerminalSideEffectResult =
							await clipboardActionCoordinator.trackSelectionCopy(terminal.copySelectionAsync());
						if (result.kind === 'completed') {
							context.markCommitted();
							return { kind: 'completed' };
						}
						if (result.kind === 'cancelled') return { kind: 'cancelled' };
						return { failure: { code: result.code }, kind: 'failed' };
					},
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.copySelection,
				input: noActionInput,
				title: projectedTerminalMessages.copyAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'replace-latest',
					concurrencyKey: () => 'terminal-selection',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (context) => {
						terminal.selectAll();
						context.markCommitted();
						return { kind: 'completed' };
					},
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.selectAll,
				input: noActionInput,
				title: projectedTerminalMessages.selectAllAction,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category,
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: () => 'terminal-link-open',
					mode: 'foreground',
				},
				getAvailability: (_context, input) => ({
					kind: terminalLinkToOpen(input) === null ? 'disabled' : 'enabled',
				}),
				handler: {
					execute: async (context, input) => {
						const link = terminalLinkToOpen(input);
						if (
							link === null ||
							(link.request !== null && !terminal.linkOpenRequestIsCurrent(link.request))
						) {
							return { code: 'stale-terminal-link-context', kind: 'blocked' };
						}
						const { target } = link;
						if (context.signal.aborted) return { kind: 'cancelled' };
						const result =
							target.kind === 'url'
								? await openUrl(target.url, input.way ?? 'main', context.signal)
								: await (openFile?.(target, context.signal) ?? terminal.openTargetAsync(target));
						if (result.kind === 'completed') {
							context.markCommitted();
							return { kind: 'completed' };
						}
						if (result.kind === 'cancelled') return { kind: 'cancelled' };
						if (target.kind === 'file' && result.code === 'is-directory') {
							return { kind: 'unchanged' };
						}
						return { failure: { code: result.code }, kind: 'failed' };
					},
				},
				id: PROJECTED_TERMINAL_ACTION_IDS.openLink,
				input: projectedTerminalLinkActionInput,
				title: projectedTerminalMessages.openLinkAction,
			}),
		),
		...(copyLink === undefined
			? []
			: [
					typedRuntime.register(
						scope,
						defineAction({
							category,
							execution: {
								concurrency: 'replace-latest',
								concurrencyKey: () => 'terminal-link-copy',
								mode: 'foreground',
							},
							getAvailability: (_context, { target }) =>
								target.kind === 'unknown' ? { kind: 'disabled' } : clipboardWriteAvailability(),
							handler: {
								// What the person chose is copied as it was, also once output has moved it away.
								execute: async (context, { target }) => {
									if (context.signal.aborted) return { kind: 'cancelled' };
									if (target.kind === 'unknown' || !(await copyLink(target))) {
										return { failure: { code: 'link-copy-failed' }, kind: 'failed' };
									}
									context.markCommitted();
									return { kind: 'completed' };
								},
							},
							id: PROJECTED_TERMINAL_ACTION_IDS.copyLink,
							input: projectedTerminalLinkActionInput,
							title: projectedTerminalMessages.copyLinkAction,
						}),
					),
				]),
	];
}

function navigateSearch(context: ActionExecutionContext, moved: boolean) {
	return commitBooleanResult(context, moved);
}

async function navigatePrompt(
	context: ActionExecutionContext,
	coordinator: ReturnType<typeof createProjectedTerminalPromptNavigationCoordinator>,
	navigate: (signal: AbortSignal) => Promise<boolean>,
) {
	const result = await coordinator.run(context.signal, navigate);
	if (result === 'cancelled') return { kind: 'cancelled' as const };
	return commitBooleanResult(context, result === 'moved');
}

function commitBooleanResult(context: ActionExecutionContext, committed: boolean) {
	if (!committed) return { kind: 'unchanged' as const };
	context.markCommitted();
	return { kind: 'completed' as const };
}

function settlePaste(context: ActionExecutionContext, result: ProjectedPasteResult) {
	if (result.kind === 'empty') return { kind: 'unchanged' as const };
	if (result.kind === 'blocked') return { code: 'paste-blocked', kind: 'blocked' as const };
	context.markCommitted();
	return { kind: 'completed' as const };
}

function clipboardWriteIsAvailable(platformEffects: ProjectedTerminalPlatformEffects): boolean {
	const isClipboardWriteAvailable = platformEffects.isClipboardWriteAvailable;
	if (isClipboardWriteAvailable === undefined) return true;
	try {
		return isClipboardWriteAvailable();
	} catch {
		return false;
	}
}

/** What following a link opens. */
interface TerminalLinkToOpen {
	/**
	 * The link at its place in the terminal, which must still show it; null for a file chosen by its
	 * name on the card that looks into it, which opens whatever stands in the link's place by then.
	 */
	readonly request: ProjectedTerminalLinkOpenRequest | null;
	readonly target: Extract<TerminalOpenTarget, { readonly kind: 'file' | 'url' }>;
}

function terminalLinkToOpen({
	context,
	target,
}: ProjectedTerminalLinkActionInput): TerminalLinkToOpen | null {
	switch (target.kind) {
		case 'file': {
			const { column, line, path } = target;
			const file = {
				kind: 'file' as const,
				path,
				...(line === undefined ? {} : { line }),
				...(column === undefined ? {} : { column }),
			};
			return { request: context === undefined ? null : { context, target: file }, target: file };
		}
		case 'unknown':
			return null;
		case 'url': {
			const url = normalizePermittedExternalTerminalUrl(target.url);
			if (context === undefined || url === null) return null;
			return { request: { context, target }, target: { kind: 'url', url } };
		}
	}
}

function normalizedExternalTarget(target: TerminalOpenTarget): string | null {
	return target.kind === 'url' ? normalizePermittedExternalTerminalUrl(target.url) : null;
}

async function completeTerminalHintChoice(
	context: ActionExecutionContext,
	choice: TerminalHintChoiceResult,
	terminal: ProjectedTerminalActionTarget,
	openUrl: (
		url: string,
		way: 'main',
		signal: AbortSignal,
	) => Promise<ProjectedTerminalSideEffectResult>,
) {
	switch (choice.kind) {
		case 'cancelled':
			return { kind: 'cancelled' as const };
		case 'empty':
			return { kind: 'unchanged' as const };
		case 'stale':
			return { code: 'stale-terminal-hints', kind: 'blocked' as const };
		case 'unavailable':
			return { code: 'terminal-hints-unavailable', kind: 'blocked' as const };
		case 'selected': {
			if (context.signal.aborted) return { kind: 'cancelled' as const };
			const target = normalizedExternalTarget(choice.hint.target);
			if (choice.hint.kind === 'url') {
				if (target === null) {
					return { code: 'terminal-hint-policy-blocked', kind: 'blocked' as const };
				}
				const result = await openUrl(target, 'main', context.signal);
				if (result.kind === 'cancelled') {
					return { kind: 'cancelled' as const };
				}
				if (result.kind === 'failed') {
					return { failure: { code: result.code }, kind: 'failed' as const };
				}
				context.markCommitted();
				return { kind: 'completed' as const };
			}
			const result = await terminal.paste(choice.hint.text, 'api');
			if (result.kind === 'empty') return { kind: 'unchanged' as const };
			if (result.kind === 'blocked') {
				return { code: 'terminal-hint-insert-blocked', kind: 'blocked' as const };
			}
			context.markCommitted();
			return { kind: 'completed' as const };
		}
	}
}
