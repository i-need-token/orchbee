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
import {
	familyEfforts,
	familyModel,
	startEffort,
	startModelFamilies,
	type StartModel,
} from './start-models';

type StartCategory = 'mode' | 'model';

const MODES = ['accept-edits', 'auto', 'plan'] as const;
const NO_CHOICES: WorkbenchAgentChoices = { conversationId: null, mode: null, model: null };

function option(id: string, original: string): ConversationControlOption {
	return {
		danger: false,
		description: null,
		fromNextMessage: false,
		id,
		original,
		unavailable: null,
	};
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
	category: ConversationControl['category'],
	current: string,
	options: readonly ConversationControlOption[],
	locked: boolean,
): ConversationControl {
	return {
		category,
		current: options.some(({ id }) => id === current)
			? { kind: 'option', optionId: current }
			: { kind: 'other', name: current },
		groupLabel: null,
		id: category,
		list: null,
		lockedReason: null,
		options,
		state: locked ? 'locked' : 'ready',
	};
}

/** The model a start takes: the one chosen, or where none is, the one the Agent is set to. */
function modelNow(models: readonly StartModel[], chosen: string | null): StartModel | undefined {
	return models.find((model) => (chosen === null ? model.default : model.id === chosen));
}

/**
 * The model and, where that can think more than one way, its effort. The Agent's own setting is a
 * choice of its own only where the Agent does not say which model that is.
 */
function modelControls(
	own: string,
	models: readonly StartModel[],
	chosen: string | null,
	locked: boolean,
): readonly ConversationControl[] {
	const families = startModelFamilies(models);
	const now = modelNow(models, chosen);
	const family = families.find((one) => now !== undefined && one.models.includes(now));
	const listed = families.map(({ id, name }) => option(id, name));
	const options = models.some((model) => model.default) ? listed : [option(own, own), ...listed];
	const controls = [control('model', family?.id ?? chosen ?? own, options, locked)];
	const efforts = family === undefined ? [] : familyEfforts(family);
	if (efforts.length > 0) {
		const levels = efforts.map((effort) => option(effort, effort));
		controls.push(control('effort', now === undefined ? '' : startEffort(now), levels, locked));
	}
	return controls;
}

/**
 * The model, its effort and the mode a new conversation's Agent starts in, as the Agent lists them
 * for its folder, `own` being the Agent's own setting, which stands until the person chooses; only
 * that one where the list is not read. None changes while the Agent starts, which `locked` says.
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
		const modes = (options?.modes ?? []).map((mode) => option(mode, mode));
		controls.push(control('mode', chosen.mode ?? own, [option(own, own), ...modes], locked));
	}
	if (options === null ? takes(provider, 'model', own) : options.takes.includes('model')) {
		controls.push(...modelControls(own, options?.models ?? [], chosen.model, locked));
	}
	return controls;
}

/** The id of the model the person chose by its name or its effort; null for the Agent's own setting. */
function chosenModel(
	read: StartOptionsRead,
	chosen: string | null,
	choice: { readonly effort: string } | { readonly family: string },
): string | null | undefined {
	const models = (read.kind === 'read' ? read.options.models : null) ?? [];
	const now = modelNow(models, chosen);
	const families = startModelFamilies(models);
	const family = families.find((one) =>
		'family' in choice ? one.id === choice.family : now !== undefined && one.models.includes(now),
	);
	if (family === undefined) return undefined;
	const kept = now === undefined ? null : startEffort(now);
	const effort = 'effort' in choice ? choice.effort : kept;
	const model = familyModel(family, effort);
	return model.default ? null : model.id;
}

/**
 * What a draft starts with once the person chooses `optionId` for the control `controlId` of those
 * `read` gives, `own` leaving it to the Agent's own setting, and null for nothing chosen at all; null
 * in place of the whole where the draft takes no such choice.
 */
export function chosenStart(
	own: string,
	read: StartOptionsRead,
	choices: WorkbenchAgentChoices | null,
	controlId: string,
	optionId: string,
): { readonly choices: WorkbenchAgentChoices | null } | null {
	const base = choices ?? NO_CHOICES;
	const value = optionId === own ? null : optionId;
	let next: unknown = null;
	if (controlId === 'mode') next = { ...base, mode: value };
	else if (controlId === 'effort' || controlId === 'model') {
		let model: string | null | undefined = value;
		if (controlId === 'effort') model = chosenModel(read, base.model, { effort: optionId });
		else if (value !== null) model = chosenModel(read, base.model, { family: value });
		if (model !== undefined) next = { ...base, model };
	}
	const parsed = WorkbenchAgentChoicesSchema.safeParse(next);
	if (!parsed.success) return null;
	const { conversationId, mode, model } = parsed.data;
	return {
		choices: conversationId === null && mode === null && model === null ? null : parsed.data,
	};
}
