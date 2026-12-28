import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AgentConversation } from '../../agent-conversation-model';
import type { LiveTerminalActions } from '../agent-conversation-live-contract';
import type {
	LiveInterfaceIntent,
	LiveInterfaceModels,
	LiveInterfaceReading,
} from '../live-interface-contract';
import { LiveRecordFeed } from '../LiveRecordFeed';
import { CONFIRMED, inputBox, reply } from './live-screen-harness';
import { NOTHING_REMEMBERED } from '../nothing-remembered';

const CONVERSATION: AgentConversation = {
	background: [],
	context: null,
	entries: [],
	id: 'conversation',
	lastStep: null,
	nextMessage: null,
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
	return inputBox({ model: 'Small · low', models });
}

/**
 * The conversation of an Agent that does what it is asked a moment later, its list of models open from
 * one key to the next, or `late` after it was asked for; the person types just before the intent of
 * the kind `refused`.
 */
function opened(refused: LiveInterfaceIntent['kind'] | null = null, late: number | null = null) {
	const asked: LiveInterfaceIntent['kind'][] = [];
	let shows = false;
	const show = (models: LiveInterfaceModels | null): void => {
		shows = models !== null;
		feed.setInterface(screen(models));
	};
	const feed: LiveRecordFeed = new LiveRecordFeed(CONVERSATION, 0, 'idle', {
		...NOTHING_REMEMBERED,
		act: async ({ kind }) => {
			asked.push(kind);
			await new Promise((resolve) => setTimeout(resolve, 50));
			if (kind === refused) return reply({ kind: 'refused', reason: 'person-typed' });
			if (late !== null && kind === 'open-models') {
				setTimeout(() => show(MODELS), late);
				return reply({ kind: 'unknown' });
			}
			if (late !== null && !shows) return reply({ kind: 'refused', reason: 'state-changed' });
			show(kind === 'open-models' ? MODELS : null);
			return reply(CONFIRMED);
		},
		takes: { commands: false, controlC: false, trust: false },
	});
	feed.setInterface(screen(null));
	const { terminal } = feed;
	if (terminal === null) throw new Error('The feed acts on the Agent’s screen.');
	return {
		asked,
		feed,
		/** Where the model's menu stands: its list closed, or open with the menu. */
		list: () => {
			const list = feed.current().controls.find(({ id }) => id === 'model')?.list;
			return typeof list === 'object' && list?.open === true ? 'open' : 'closed';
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

	it('closes as soon as it opens where a slow Agent opens it after its menu went', async () => {
		const { asked, list, once } = opened(null, 6000);

		await once(async (actions) => {
			const opening = actions.openControl('model');
			await vi.advanceTimersByTimeAsync(10);
			return Promise.all([opening, actions.closeControl('model')]);
		});

		expect(asked).toEqual(['open-models', 'close-models', 'close-models']);
		expect(list()).toBe('closed');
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

	it('takes a choice made while it is closed to the Agent’s own, once that is open', async () => {
		const { asked, once } = opened();
		await once((actions) => actions.openControl('model'));
		await once((actions) => actions.closeControl('model'));

		await once((actions) => actions.setControl('model', 'effort:high'));

		expect(asked.slice(2)).toEqual(['open-models', 'choose-model']);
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
