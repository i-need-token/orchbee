import { ActionRuntime, createTypedActionRuntime, defineAction } from '@orchbee/actions';
import { webPageMessages } from '@orchbee/i18n';
import { expect, it, vi } from 'vitest';

import {
	TERMINAL_ACTION_IDS,
	terminalActionScopeId,
} from '../../actions/terminal-action-contracts';
import {
	WORKBENCH_ACTION_IDS,
	workbenchWebPeekMoveInput,
	type WorkbenchActionCatalog,
	type WorkbenchWebPeekMoveInput,
} from '../../actions/workbench-action-ids';
import {
	registerWebPageReferenceActions,
	type WebPageReferenceWay,
} from '../registerWebPageReferenceActions';

const AGENT = 'terminal-agent';
const PICKED = {
	address: 'http://localhost:5173/login',
	name: 'Log in',
	path: 'main > form > button',
	pickId: 3,
	role: 'button',
};

const EXECUTION = {
	concurrency: 'parallel' as const,
	concurrencyKey: () => 'key',
	mode: 'foreground' as const,
};

/** The reference Actions over an Agent's terminal and another one beside it, which both take input. */
function setUp({ moves = true }: { readonly moves?: boolean } = {}) {
	const runtime = new ActionRuntime();
	const typedRuntime = createTypedActionRuntime<WorkbenchActionCatalog>(runtime);
	const scope = runtime.createScope('workbench');
	const typed = vi.fn<(terminal: string, bracketed: boolean) => void>();
	const moved = vi.fn<(input: WorkbenchWebPeekMoveInput) => void>();
	const show = vi.fn<(presentationId: string) => boolean>(() => true);
	const agent: { bracketedPaste: boolean; way: WebPageReferenceWay | null } = {
		bracketedPaste: true,
		way: 'paste',
	};
	const page = { inPeek: false };
	for (const terminal of ['terminal-beside', AGENT]) {
		runtime.register(
			runtime.createScope(terminalActionScopeId(terminal), scope),
			defineAction({
				category: { id: 'terminal', title: webPageMessages.category },
				execution: EXECUTION,
				getAvailability: () => ({ kind: 'enabled' as const }),
				handler: {
					execute: (_context, input: { readonly bracketed: boolean }) => {
						if (input.bracketed && !agent.bracketedPaste) {
							return { code: 'paste-refused', kind: 'blocked' as const };
						}
						typed(terminal, input.bracketed);
						return { kind: 'completed' as const };
					},
				},
				id: TERMINAL_ACTION_IDS.insertText,
				input: {
					name: 'Text',
					parse: (input) =>
						typeof input === 'object' &&
						input !== null &&
						'text' in input &&
						typeof input.text === 'string'
							? {
									data: { bracketed: 'bracketed' in input && input.bracketed === true },
									success: true as const,
								}
							: { code: 'expected-text', success: false as const },
				},
				title: webPageMessages.category,
			}),
		);
	}
	// The Peek registers its move with a typed runtime of its own, as in the window.
	createTypedActionRuntime<WorkbenchActionCatalog>(runtime).register(
		scope,
		defineAction({
			category: { id: 'web-page', title: webPageMessages.category },
			execution: EXECUTION,
			getAvailability: () => ({ kind: 'enabled' as const }),
			handler: {
				execute: (_context, input) => {
					moved(input);
					return moves
						? { kind: 'completed' as const }
						: { failure: { code: 'refused' }, kind: 'failed' as const };
				},
			},
			id: WORKBENCH_ACTION_IDS.moveWebPeek,
			input: workbenchWebPeekMoveInput,
			title: webPageMessages.peekMove,
		}),
	);
	registerWebPageReferenceActions({
		clipboard: { writeText: async () => undefined },
		format: (_contentId, _picked, element) => `[page · @e${element}]`,
		holds: () => true,
		inPeek: () => page.inPeek,
		runtime,
		scope,
		show,
		typedRuntime,
		way: () => agent.way,
		webPages: { reference: async () => ({ element: 12, kind: 'answered' }) },
	});
	const send = () =>
		typedRuntime.execute(
			WORKBENCH_ACTION_IDS.sendWebPageReference,
			{ contentId: 'content-page', picked: PICKED, presentationId: AGENT },
			{ scope, source: 'menu' },
		).completion;
	return { agent, moved, page, send, show, typed };
}

// A page's own text must never reach a shell, or an Agent's question, that took the input's place.
it('types a reference only into its Agent, and only while the Agent takes one', async () => {
	const { agent, send, show, typed } = setUp();
	await expect(send()).resolves.toEqual({ kind: 'completed' });
	expect(typed.mock.calls.map(([terminal]) => terminal)).toEqual([AGENT]);

	// The Agent asks something while its terminal shows, after the check that let the send begin.
	show.mockImplementationOnce(() => {
		agent.way = null;
		return true;
	});
	await expect(send()).resolves.toMatchObject({ kind: 'blocked' });
	await expect(send()).resolves.toMatchObject({ kind: 'blocked' });
	expect(typed).toHaveBeenCalledOnce();
});

it('types a reference into an Agent at work as one bracketed paste or not at all', async () => {
	const { agent, send, typed } = setUp();
	agent.way = 'bracketed-paste';
	await expect(send()).resolves.toEqual({ kind: 'completed' });
	expect(typed).toHaveBeenCalledExactlyOnceWith(AGENT, true);

	agent.bracketedPaste = false;
	await expect(send()).resolves.toMatchObject({ kind: 'blocked' });
	expect(typed).toHaveBeenCalledOnce();
});

it("types nothing while the Peek's page did not move beside the Agent", async () => {
	const refused = setUp({ moves: false });
	refused.page.inPeek = true;
	await expect(refused.send()).resolves.toMatchObject({ kind: 'blocked' });
	expect(refused.moved).toHaveBeenCalledExactlyOnceWith({ terminal: AGENT, to: 'beside' });
	expect(refused.show).not.toHaveBeenCalled();
	expect(refused.typed).not.toHaveBeenCalled();
});
