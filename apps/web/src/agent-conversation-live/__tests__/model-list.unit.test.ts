import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AgentConversation } from '../../agent-conversation-model';
import type {
	LiveInterfaceIntent,
	LiveInterfaceModels,
	LiveInterfaceReading,
	LiveTerminalActions,
} from '../agent-conversation-live-contract';
import { LiveRecordFeed } from '../LiveRecordFeed';

const CONVERSATION: AgentConversation = {
	background: [],
	entries: [],
	id: 'conversation',
	parent: null,
	pullRequest: null,
	source: 'antigravity',
	title: null,
	truncatedStart: false,
	workspace: null,
};
const MODELS: LiveInterfaceModels = {
	choices: [
		{ current: true, description: null, label: 'Small', marked: true },
		{ current: false, description: null, label: 'Large', marked: false },
	],
	effort: 'low',
	efforts: ['low', 'high'],
	more: false,
	writesSettings: true,
};

function screen(models: LiveInterfaceModels | null): LiveInterfaceReading {
	return {
		kind: 'read',
		surface: {
			busy: false,
			draft: false,
			kind: 'main',
			mode: null,
			model: 'Small · low',
			models,
			subagent: null,
		},
	};
}

/**
 * The conversation of an Agent that does what it is asked a moment later, its list of models open from
 * one key to the next; the person types just before the intent of the kind `refused`.
 */
function opened(refused: LiveInterfaceIntent['kind'] | null = null) {
	const asked: LiveInterfaceIntent['kind'][] = [];
	const feed: LiveRecordFeed = new LiveRecordFeed(
		CONVERSATION,
		0,
		'idle',
		async ({ kind }) => {
			asked.push(kind);
			await new Promise((resolve) => setTimeout(resolve, 50));
			if (kind === refused) return { kind: 'refused', reason: 'person-typed' };
			feed.setInterface(screen(kind === 'open-models' ? MODELS : null));
			return { kind: 'confirmed' };
		},
		{ clearInput: false, closePage: false, commands: false, sideQuestions: false, trust: false },
	);
	feed.setInterface(screen(null));
	const { terminal } = feed;
	if (terminal === null) throw new Error('The feed acts on the Agent’s screen.');
	return {
		asked,
		feed,
		/** Where the model's menu stands: its list closed, open with the menu, or opened elsewhere. */
		list: () => {
			const list = feed.current().controls.find(({ id }) => id === 'model')?.list;
			if (list === 'closed' || list === null || list === undefined) return list;
			return list.openedElsewhere ? 'elsewhere' : 'open';
		},
		/** What the person does, all that it sets off over. */
		once: async <Result>(
			act: (actions: LiveTerminalActions) => Promise<Result>,
		): Promise<Result> => {
			const acting = act(terminal);
			await vi.runAllTimersAsync();
			return acting;
		},
		terminal,
	};
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe('the Agent’s list of models in its conversation', () => {
	it('is closed before anything else the person does on the Agent’s screen', async () => {
		const { asked, once } = opened();
		await once((actions) => actions.openControl('model'));

		await once((actions) => actions.stop());

		expect(asked).toEqual(['open-models', 'close-models', 'stop']);
	});

	it('lets nothing else through while it stays open, and shows as open in the terminal', async () => {
		const { asked, list, once } = opened('close-models');
		await once((actions) => actions.openControl('model'));
		expect(list()).toBe('open');

		await expect(once((actions) => actions.compact())).resolves.toEqual({
			kind: 'refused',
			reason: 'person-typed',
		});

		expect(asked).not.toContain('compact');
		expect(list()).toBe('elsewhere');
	});

	it.each([
		['its menu', 0],
		['its menu', 10],
		['the view', 0],
		['the view', 10],
	])('is not left open where %s goes %i ms after it was asked for', async (gone, milliseconds) => {
		const { asked, feed, once } = opened();

		await once(async (actions) => {
			const opening = actions.openControl('model');
			if (milliseconds > 0) await vi.advanceTimersByTimeAsync(milliseconds);
			if (gone === 'the view') feed.dispose();
			else await Promise.all([opening, actions.closeControl('model')]);
		});

		const times = (kind: LiveInterfaceIntent['kind']): number =>
			asked.filter((one) => one === kind).length;
		expect(times('close-models')).toBe(times('open-models'));
	});

	it('shows to a menu opened again while it closes only once it is open anew', async () => {
		const { asked, feed, list, once } = opened();
		await once((actions) => actions.openControl('model'));
		const seen: unknown[] = [];

		await once((actions) => {
			const closing = actions.closeControl('model');
			feed.subscribe(() => {
				if (list() !== seen.at(-1)) seen.push(list());
			});
			return Promise.all([closing, actions.openControl('model')]);
		});

		expect(asked).toEqual(['open-models', 'close-models', 'open-models']);
		expect([...new Set(seen)]).toEqual(['closed', 'open']);
		expect(seen).toHaveLength(2);
	});

	it('closes after a choice that did not come about, as its menu has gone', async () => {
		const { asked, once } = opened('choose-model');
		await once((actions) => actions.openControl('model'));

		await expect(once((actions) => actions.setControl('model', 'model:Large'))).resolves.toEqual({
			kind: 'refused',
			reason: 'person-typed',
		});

		expect(asked).toEqual(['open-models', 'choose-model', 'close-models']);
	});
});
