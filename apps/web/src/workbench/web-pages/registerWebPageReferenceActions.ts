import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionInvocation,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type PreparedActionInvocation,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { webPageMessages } from '@orchbee/i18n';

import { executePreparedDescendantAction } from '../actions/executePreparedDescendantAction';
import { TERMINAL_ACTION_IDS, terminalActionScopeId } from '../actions/terminal-action-contracts';
import {
	WORKBENCH_ACTION_IDS,
	workbenchWebPageReferenceCopyInput,
	workbenchWebPageReferenceSendInput,
	type WorkbenchActionCatalog,
} from '../actions/workbench-action-ids';
import type { WorkbenchWebPagePicked, WorkbenchWebPages } from '../types/workbench-web-pages';

interface RegisterWebPageReferenceActionsOptions {
	readonly clipboard: Pick<Clipboard, 'writeText'>;
	/**
	 * The reference to an element picked in a page the window holds, which names the element's number
	 * for an Agent where it has one; null once the window no longer holds the page.
	 */
	readonly format: (
		contentId: string,
		picked: WorkbenchWebPagePicked,
		element: number | null,
	) => string | null;
	/** Whether the window holds the page, in a Panel or its Peek. */
	readonly holds: (contentId: string) => boolean;
	/** Whether the page is the one the window's Peek shows. */
	readonly inPeek: (contentId: string) => boolean;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
	/** Shows the Agent's terminal and gives it the keyboard; false where the shown Workspace lacks it. */
	readonly show: (presentationId: string) => boolean;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** Whether the shown Workspace holds the Agent of the terminal, and the Agent waits at its input. */
	readonly waiting: (presentationId: string) => boolean;
	readonly webPages: Pick<WorkbenchWebPages, 'reference'> | undefined;
}

const CATEGORY = { id: 'web-page', title: webPageMessages.category };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const DISABLED: ActionAvailability = { kind: 'disabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
/** The page or the Agent's terminal is gone, or the Peek's page did not move. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };
/** The Agent no longer waits at its input, so nothing was typed into its terminal. */
const NOT_AT_INPUT: ActionResult<void> = { code: 'agent-not-at-input', kind: 'blocked' };
/** Desktop did not answer for the element, as when the window ended. */
const UNANSWERED: ActionResult<void> = {
	failure: { code: 'reference-unanswered' },
	kind: 'failed',
};
/** The Agent's terminal did not take input in time after it showed. */
const TERMINAL_UNAVAILABLE: ActionResult<void> = {
	failure: { code: 'terminal-unavailable' },
	kind: 'failed',
};
/** How long a reference waits for the Agent's terminal to show and take input. */
const INSERT_WAIT_MILLISECONDS = 5000;
/** How often it looks again meanwhile, since a terminal that attaches registers nothing new. */
const INSERT_POLL_MILLISECONDS = 200;

/** The terminal's own insert of `text`, once it takes input; null before. */
function findInsertion(
	runtime: ActionRuntime,
	invocation: ActionInvocation,
	presentationId: string,
	text: string,
): PreparedActionInvocation | null {
	const terminalScope = terminalActionScopeId(presentationId);
	const found = runtime
		.discover(invocation, {
			includeDescendants: true,
			inputByActionId: { [TERMINAL_ACTION_IDS.insertText]: { text } },
		})
		.find(
			(result) =>
				result.kind === 'ready' &&
				result.scope.id === terminalScope &&
				result.descriptor.id === TERMINAL_ACTION_IDS.insertText &&
				result.availability.kind === 'enabled',
		);
	return found?.kind === 'ready' ? found.invocation : null;
}

/** Waits for `find` to find the insert, until the wait runs out or `signal` ends it, then null. */
async function awaitInsertion(
	find: () => PreparedActionInvocation | null,
	signal: AbortSignal,
): Promise<PreparedActionInvocation | null> {
	return await new Promise((resolve) => {
		const finish = (found: PreparedActionInvocation | null): void => {
			clearInterval(polling);
			clearTimeout(deadline);
			signal.removeEventListener('abort', stop);
			resolve(found);
		};
		const stop = (): void => finish(null);
		const look = (): void => {
			const found = find();
			if (found !== null) finish(found);
		};
		const polling = setInterval(look, INSERT_POLL_MILLISECONDS);
		const deadline = setTimeout(stop, INSERT_WAIT_MILLISECONDS);
		signal.addEventListener('abort', stop, { once: true });
		if (signal.aborted) stop();
		else look();
	});
}

/**
 * A reference to an element the person picked in a page: Send Reference types it into the input of
 * an Agent of the shown Workspace, with no Enter, only while the Agent waits there, as checked
 * before anything moves and again right before it types. The Peek's page first moves into the Panel
 * beside that Agent; then the Agent's terminal shows and takes the keyboard, and the reference goes in
 * as a paste of it with a space after, so the person goes on writing. Copy Reference copies one made
 * before, whatever became of its page.
 */
export function registerWebPageReferenceActions({
	clipboard,
	format,
	holds,
	inPeek,
	runtime,
	scope,
	show,
	typedRuntime,
	waiting,
	webPages,
}: RegisterWebPageReferenceActionsOptions): readonly ActionDisposable[] {
	return [
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'serialize',
					concurrencyKey: (input) => input.presentationId,
					mode: 'foreground',
				},
				getAvailability: (_context, input) => {
					if (webPages === undefined || !holds(input.contentId)) return HIDDEN;
					return waiting(input.presentationId) ? ENABLED : DISABLED;
				},
				handler: {
					execute: async (context, input) => {
						const { contentId, picked, presentationId } = input;
						if (webPages === undefined) return SCOPE_CHANGED;
						const answer = await webPages.reference(contentId, picked.pickId, presentationId);
						if (answer.kind === 'unanswered') return UNANSWERED;
						const reference = format(contentId, picked, answer.element);
						if (reference === null) return SCOPE_CHANGED;
						if (context.signal.aborted) return { kind: 'cancelled' };
						if (!waiting(presentationId)) return NOT_AT_INPUT;
						// The page goes beside the Agent first, so the person sees both the page and the input.
						if (inPeek(contentId)) {
							const moved = await typedRuntime.execute(
								WORKBENCH_ACTION_IDS.moveWebPeek,
								{ terminal: presentationId, to: 'beside' },
								{ scope, source: context.source },
							).completion;
							if (moved.kind === 'cancelled') return { kind: 'cancelled' };
							if (moved.kind !== 'completed') return SCOPE_CHANGED;
						}
						if (!show(presentationId)) return SCOPE_CHANGED;
						const text = `${reference} `;
						const insertion = await awaitInsertion(
							() => findInsertion(runtime, { scope, source: context.source }, presentationId, text),
							context.signal,
						);
						if (context.signal.aborted) return { kind: 'cancelled' };
						if (insertion === null) return TERMINAL_UNAVAILABLE;
						// Typing never goes into an Agent that left its input meanwhile, nor a shell after it.
						if (!waiting(presentationId)) return NOT_AT_INPUT;
						return await executePreparedDescendantAction(context, runtime, insertion);
					},
				},
				id: WORKBENCH_ACTION_IDS.sendWebPageReference,
				input: workbenchWebPageReferenceSendInput,
				title: webPageMessages.referenceSend,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => WORKBENCH_ACTION_IDS.copyWebPageReference,
					mode: 'foreground',
				},
				getAvailability: () => ENABLED,
				handler: {
					execute: async (context, input) => {
						context.markCommitted();
						try {
							await clipboard.writeText(input.reference);
						} catch {
							return { failure: { code: 'clipboard-write-failed' }, kind: 'failed' };
						}
						return COMPLETED;
					},
				},
				id: WORKBENCH_ACTION_IDS.copyWebPageReference,
				input: workbenchWebPageReferenceCopyInput,
				title: webPageMessages.referenceCopy,
			}),
		),
	];
}
