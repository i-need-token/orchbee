import {
	createTypedActionRuntime,
	type ActionExecution,
	type ActionInputFor,
	type ActionInvocationSource,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type PreparedActionInvocation,
} from '@orchbee/actions';

import type { TerminalFindController } from '../terminal-find-surface';
import type { ProjectedTerminalPlatformEffects } from '../projected-terminal-platform-effects';
import {
	PROJECTED_TERMINAL_ACTION_IDS,
	type ProjectedTerminalActionCatalog,
} from './projected-terminal-action-ids';
import { createProjectedTerminalClipboardActionCoordinator } from './createProjectedTerminalClipboardActionCoordinator';
import type { ProjectedTerminalActionConditions } from './projected-terminal-action-conditions';
import {
	registerProjectedTerminalActions,
	type ProjectedTerminalActionTarget,
	type ProjectedTerminalBracketedPaste,
	type ProjectedTerminalFileOpener,
	type ProjectedTerminalLinkCopier,
	type ProjectedTerminalWebLinks,
} from './registerProjectedTerminalActions';
import {
	registerProjectedTerminalControlAction,
	type ProjectedTerminalControlTarget,
} from './registerProjectedTerminalControlAction';

/**
 * How a shortcut invocation differs from its Action's ordinary run: the platform paste chord keeps a
 * native fallback, and Windows Ctrl+C clears the selection it copied, as Windows terminals do.
 */
export type ProjectedTerminalShortcutInvokeOptions =
	| { readonly nativePasteFallback: true }
	| { readonly clearSelectionAfterCopy: true };

export interface ProjectedTerminalActionComposition {
	readonly findScope: ActionScope;
	readonly terminalScope: ActionScope;
	dispose(): void;
	execute<Id extends keyof ProjectedTerminalActionCatalog & string>(
		actionId: Id,
		input: ActionInputFor<ProjectedTerminalActionCatalog, Id>,
		scope: ActionScope,
		source: ActionInvocationSource,
	): ActionExecution;
	invokeShortcut<Id extends keyof ProjectedTerminalActionCatalog & string>(
		actionId: Id,
		input: ActionInputFor<ProjectedTerminalActionCatalog, Id>,
		scope: ActionScope,
		options?: ProjectedTerminalShortcutInvokeOptions,
	): boolean;
	executePrepared(invocation: PreparedActionInvocation): ActionExecution;
}

export interface ProjectedTerminalActionResultEvent {
	readonly actionId: string;
	readonly result: ActionResult;
}

interface ProjectedTerminalActionCompositionOptions {
	/** What the owning surface knows, so a disabled action can say why. */
	readonly conditions?: ProjectedTerminalActionConditions | undefined;
	/** Present only where another Client can hold the terminal's input and size. */
	readonly control?: ProjectedTerminalControlTarget | undefined;
	/** Copies what a link names; without it nothing offers to. */
	readonly copyLink?: ProjectedTerminalLinkCopier | undefined;
	/** Opens a link's file target; without it the target goes to the attachment's broker. */
	readonly openFile?: ProjectedTerminalFileOpener | undefined;
	/** Pastes a text only as one bracketed paste; without it such a text is not typed. */
	readonly pasteBracketed?: ProjectedTerminalBracketedPaste | undefined;
	readonly platformEffects?: ProjectedTerminalPlatformEffects | undefined;
	readonly reportResult?: ((event: ProjectedTerminalActionResultEvent) => void) | undefined;
	readonly runtime: ActionRuntime;
	readonly terminalScope: ActionScope;
	/** Opens a link's or hint's web address in the window, where it shows pages. */
	readonly webLinks?: ProjectedTerminalWebLinks | undefined;
}

/** Create the action scopes and registrations owned by one projected terminal mount. */
export function createProjectedTerminalActionComposition(
	terminal: ProjectedTerminalActionTarget,
	findController: TerminalFindController,
	options: ProjectedTerminalActionCompositionOptions,
): ProjectedTerminalActionComposition {
	const {
		conditions,
		control,
		copyLink,
		openFile,
		pasteBracketed,
		platformEffects = {},
		reportResult,
		runtime,
		terminalScope,
		webLinks,
	} = options;
	const findScope = runtime.createScope('workbench.terminal.find', terminalScope);
	const typedRuntime = createTypedActionRuntime<ProjectedTerminalActionCatalog>(runtime);
	const activeExecutions = new Set<ActionExecution>();
	const clipboardActionCoordinator = createProjectedTerminalClipboardActionCoordinator();
	let disposed = false;
	const registrations = [
		...registerProjectedTerminalActions({
			clipboardActionCoordinator,
			...(conditions === undefined ? {} : { conditions }),
			...(copyLink === undefined ? {} : { copyLink }),
			findController,
			...(openFile === undefined ? {} : { openFile }),
			...(pasteBracketed === undefined ? {} : { pasteBracketed }),
			platformEffects,
			scope: terminalScope,
			terminal,
			typedRuntime,
			...(webLinks === undefined ? {} : { webLinks }),
		}),
		...(control === undefined
			? []
			: [registerProjectedTerminalControlAction(typedRuntime, terminalScope, control)]),
	];

	return {
		dispose: () => {
			if (disposed) return;
			disposed = true;
			for (const execution of activeExecutions) execution.cancel();
			for (const registration of registrations) registration.dispose();
		},
		execute: (actionId, input, scope, source) => {
			const execution = typedRuntime.execute(actionId, input, { scope, source });
			observeResult(actionId, execution);
			return execution;
		},
		executePrepared: (invocation) => {
			const execution = runtime.executePrepared(invocation);
			observeResult(invocation.actionId, execution);
			return execution;
		},
		findScope,
		invokeShortcut: (actionId, input, scope, shortcutOptions) => {
			if (
				actionId === PROJECTED_TERMINAL_ACTION_IDS.paste &&
				!clipboardActionCoordinator.shouldInvokePasteShortcut(
					shortcutOptions !== undefined && 'nativePasteFallback' in shortcutOptions,
				)
			) {
				return false;
			}
			const invocation = { scope, source: 'keyboard' as const };
			if (
				typedRuntime.resolveAction(actionId, input, invocation)?.availability.kind !== 'enabled'
			) {
				return false;
			}
			const execution = typedRuntime.execute(actionId, input, invocation);
			observeResult(actionId, execution);
			if (
				actionId === PROJECTED_TERMINAL_ACTION_IDS.copySelection &&
				shortcutOptions !== undefined &&
				'clearSelectionAfterCopy' in shortcutOptions
			) {
				// Only a completed copy clears; a failed one keeps the selection for another try.
				void execution.completion.then((result) => {
					if (!disposed && result.kind === 'completed') terminal.clearSelection();
				});
			}
			return true;
		},
		terminalScope,
	};

	function observeResult(actionId: string, execution: ActionExecution): void {
		activeExecutions.add(execution);
		void execution.completion.then((result) => {
			activeExecutions.delete(execution);
			if (!disposed) reportResult?.({ actionId, result });
		});
	}
}
