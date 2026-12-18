import {
	WorkbenchAgentChoicesSchema,
	workbenchAgentTakesChoices,
	type WorkbenchAgentChoices,
	type WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';

import type {
	ConversationControl,
	ConversationControlOption,
} from '../../../../../../../../../../agent-conversation-model';
import type { StartOptionsRead } from '../hooks/useStartOptions';

type StartCategory = 'mode' | 'model';

const MODES = ['accept-edits', 'auto', 'plan'] as const;
const NO_CHOICES: WorkbenchAgentChoices = { conversationId: null, mode: null, model: null };

function option(id: string, original: string, danger: boolean): ConversationControlOption {
	return { danger, description: null, fromNextMessage: false, id, original, unavailable: null };
}

/** Whether a start of `provider` takes a choice of `category` at all, as where its Agent lists none. */
function takes(
	provider: WorkbenchAgentStartProvider,
	category: StartCategory,
	own: string,
): boolean {
	return category === 'model'
		? workbenchAgentTakesChoices(provider, { ...NO_CHOICES, model: own })
		: MODES.some((mode) => workbenchAgentTakesChoices(provider, { ...NO_CHOICES, mode }));
}

function control(
	category: StartCategory,
	own: string,
	chosen: string | null,
	options: readonly ConversationControlOption[],
	locked: boolean,
): ConversationControl {
	let current: ConversationControl['current'] = { kind: 'option', optionId: own };
	if (chosen !== null) {
		current = options.some(({ id }) => id === chosen)
			? { kind: 'option', optionId: chosen }
			: { kind: 'other', name: chosen };
	}
	return {
		category,
		current,
		groupLabel: null,
		id: category,
		list: null,
		lockedReason: null,
		options: [option(own, own, false), ...options],
		state: locked ? 'locked' : 'ready',
	};
}

/**
 * The model and the mode a new conversation's Agent starts in, as the Agent lists them for its
 * folder, `own` first, the Agent's own setting, chosen until the person chooses another; only that
 * one where the list is not read. Neither changes while the Agent starts, which `locked` says.
 */
export function startControls(
	own: string,
	provider: WorkbenchAgentStartProvider,
	read: StartOptionsRead,
	choices: WorkbenchAgentChoices | null,
	locked: boolean,
): readonly ConversationControl[] {
	const chosen = choices ?? NO_CHOICES;
	const options = read.kind === 'read' ? read.options : null;
	const controls: ConversationControl[] = [];
	if (options === null ? takes(provider, 'mode', own) : options.takes.includes('mode')) {
		const modes = (options?.modes ?? []).map((mode) => option(mode, mode, mode === 'auto'));
		controls.push(control('mode', own, chosen.mode, modes, locked));
	}
	if (options === null ? takes(provider, 'model', own) : options.takes.includes('model')) {
		const models = (options?.models ?? []).map(({ id, label }) => option(id, label, false));
		controls.push(control('model', own, chosen.model, models, locked));
	}
	return controls;
}

/**
 * What a draft starts with once the person chooses `optionId` for the control `controlId`, `own`
 * leaving it to the Agent's own setting, and null for nothing chosen at all; null in place of the
 * whole where the draft takes no such choice.
 */
export function chosenStart(
	own: string,
	choices: WorkbenchAgentChoices | null,
	controlId: string,
	optionId: string,
): { readonly choices: WorkbenchAgentChoices | null } | null {
	const value = optionId === own ? null : optionId;
	const base = choices ?? NO_CHOICES;
	let next: unknown = null;
	if (controlId === 'model') next = { ...base, model: value };
	else if (controlId === 'mode') next = { ...base, mode: value };
	const parsed = WorkbenchAgentChoicesSchema.safeParse(next);
	if (!parsed.success) return null;
	const { conversationId, mode, model } = parsed.data;
	return {
		choices: conversationId === null && mode === null && model === null ? null : parsed.data,
	};
}
