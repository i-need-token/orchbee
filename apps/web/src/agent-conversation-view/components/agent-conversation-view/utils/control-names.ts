import {
	agentConversationComposerMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';

import type {
	AgentConversationSource,
	ConversationControl,
	ConversationSettingChange,
} from '../../../../agent-conversation-model';
import { agentName } from './agentName';

/** How the view writes one of the Agent's setting values. */
export interface ControlValueName {
	/** Orchbee's name where it knows the value, the Agent's otherwise. */
	readonly name: string;
	/** Orchbee's plain words for what the value does; null where Orchbee does not know the value. */
	readonly description: string | null;
}

interface KnownValue {
	readonly name: MessageDescriptor;
	/** What the value does, which may name the Agent. */
	readonly description: MessageDescriptor | null;
}

type ModeGroup = 'collaboration' | 'permissions';

/**
 * The value of a model or a mode an Agent that has not started is given where the person chose
 * none, which leaves it to start with what it is set to itself; no Agent has a value by this name.
 */
export const AGENT_OWN_SETTING = 'orchbee/agent-own-setting';

const AGENT_OWN_MODEL: KnownValue = {
	description: agentConversationComposerMessages.controlAgentDefaultModel,
	name: agentConversationComposerMessages.controlAgentDefaultModelName,
};
const AGENT_OWN_MODE: KnownValue = {
	description: agentConversationComposerMessages.controlAgentDefaultMode,
	name: agentConversationComposerMessages.controlAgentDefaultModeName,
};

const messages = agentConversationComposerMessages;

const EFFORTS: Readonly<Record<string, KnownValue>> = {
	default: { description: messages.effortDefaultDescription, name: messages.effortDefault },
	high: { description: messages.effortHighDescription, name: messages.effortHigh },
	low: { description: messages.effortLowDescription, name: messages.effortLow },
	max: { description: messages.effortMaxDescription, name: messages.effortMax },
	medium: { description: messages.effortMediumDescription, name: messages.effortMedium },
	minimal: { description: messages.effortMinimalDescription, name: messages.effortMinimal },
	none: { description: messages.effortNoneDescription, name: messages.effortNone },
	xhigh: { description: messages.effortXhighDescription, name: messages.effortXhigh },
};

const ASKS_FIRST: KnownValue = {
	description: messages.modeDefaultDescription,
	name: messages.modeAsksFirst,
};
const ACCEPT_EDITS: KnownValue = {
	description: messages.modeAcceptEditsDescription,
	name: messages.modeAcceptEdits,
};
const PLAN: KnownValue = { description: messages.modePlanDescription, name: messages.modePlan };

/**
 * The modes Orchbee knows of each Agent, by group, keyed by their names as the Agents give them; the
 * Agents' own names win where they change them.
 */
const MODES: Readonly<
	Record<AgentConversationSource, Readonly<Record<ModeGroup, Readonly<Record<string, KnownValue>>>>>
> = {
	antigravity: {
		collaboration: {},
		// Its own permission setting decides what it asks, so its default mode promises nothing.
		permissions: {
			acceptedits: {
				description: messages.modeAcceptEditsRestDescription,
				name: messages.modeAcceptEdits,
			},
			auto: { description: messages.modeSandboxAutoDescription, name: messages.modeAuto },
			default: {
				description: messages.modeDefaultOwnDescription,
				name: messages.controlAgentDefaultModeName,
			},
			plan: PLAN,
		},
	},
	'claude-code': {
		collaboration: {},
		permissions: {
			acceptedits: ACCEPT_EDITS,
			auto: { description: messages.modeAutoDescription, name: messages.modeAuto },
			bypasspermissions: {
				description: messages.modeAsksNothing,
				name: messages.modeBypassPermissions,
			},
			default: ASKS_FIRST,
			plan: PLAN,
		},
	},
	codex: {
		collaboration: {
			default: {
				description: messages.collaborationDefaultDescription,
				name: messages.modeDefault,
			},
			plan: { description: messages.collaborationPlanDescription, name: messages.modePlan },
		},
		permissions: {
			auto: { description: messages.modeWorkspaceAutoDescription, name: messages.modeAuto },
			fullaccess: {
				description: messages.modeFullAccessDescription,
				name: messages.modeFullAccess,
			},
			readonly: { description: messages.modeReadOnlyDescription, name: messages.modeReadOnly },
		},
	},
};

/** A name as a key: without case, spaces, hyphens or underscores, so `acceptEdits` is `accept-edits`. */
function nameKey(name: string): string {
	return name.toLowerCase().replaceAll(/[\s_-]+/gu, '');
}

/** The group of modes a control's label names, which is permissions where it names none. */
function modeGroup(label: string | null): ModeGroup {
	return label !== null && nameKey(label).includes('collab') ? 'collaboration' : 'permissions';
}

function knownValue(
	source: AgentConversationSource,
	category: ConversationControl['category'],
	group: ModeGroup | null,
	original: string,
): KnownValue | null {
	if (original === AGENT_OWN_SETTING) {
		if (category === 'model') return AGENT_OWN_MODEL;
		if (category === 'mode') return AGENT_OWN_MODE;
	}
	const key = nameKey(original);
	switch (category) {
		case 'effort':
			return EFFORTS[key] ?? null;
		case 'mode': {
			const groups = MODES[source];
			if (group !== null) return groups[group][key] ?? null;
			return groups.permissions[key] ?? groups.collaboration[key] ?? null;
		}
		case 'model':
			return null;
	}
}

/**
 * A model's name with the effort it thinks with after it, as Antigravity CLI's screen names the two, or
 * as a custom model names its own, `grok-4.5:high`.
 */
const WITH_EFFORT = /^(.+?)(?: · |:)([a-z]+)$/u;

/** The model and the effort that `original` names together; null where it ends with no effort Orchbee knows. */
function modelAndEffort(
	original: string,
): { readonly effort: KnownValue; readonly model: string } | null {
	const [, model, level] = WITH_EFFORT.exec(original) ?? [];
	const effort = level === undefined ? undefined : EFFORTS[level];
	return model === undefined || effort === undefined ? null : { effort, model };
}

/** The model that `original` names, without the effort after it. */
export function modelAlone(original: string): string {
	return modelAndEffort(original)?.model ?? original;
}

/** What a custom model's name says before the model itself, as `magpie/grok` in `magpie/grok/grok-4.5`. */
const ORIGIN = /^(\S+)\/[^\s/]+$/u;

/** Where a model that goes by `name`, without an effort after it, comes from; null where that tells none. */
export function modelOrigin(name: string): string | null {
	return ORIGIN.exec(name)?.[1] ?? null;
}

/** How the view writes `original`, one of the values of the Agent's control. */
export function controlValueName(
	intl: IntlShape,
	source: AgentConversationSource,
	control: Pick<ConversationControl, 'category' | 'groupLabel'>,
	original: string,
): ControlValueName {
	const group =
		control.category === 'mode' && control.groupLabel !== null
			? modeGroup(control.groupLabel)
			: null;
	const known = knownValue(source, control.category, group, original);
	if (known === null) {
		const named = control.category === 'model' ? modelAndEffort(original) : null;
		if (named === null) return { description: null, name: original };
		const name = intl.formatMessage(messages.controlModelEffort, {
			effort: intl.formatMessage(named.effort.name),
			model: named.model,
		});
		return { description: null, name };
	}
	return {
		description:
			known.description === null
				? null
				: intl.formatMessage(known.description, { agent: agentName(intl, source) }),
		name: intl.formatMessage(known.name),
	};
}

/** What the view calls the Agent's control: its model, its effort, or a group of its modes. */
export function controlGroupName(
	intl: IntlShape,
	control: Pick<ConversationControl, 'category' | 'groupLabel'>,
): string {
	switch (control.category) {
		case 'effort':
			return intl.formatMessage(messages.groupEffort);
		case 'model':
			return intl.formatMessage(messages.groupModel);
		case 'mode':
			if (control.groupLabel === null) return intl.formatMessage(messages.groupMode);
			return modeGroup(control.groupLabel) === 'collaboration'
				? intl.formatMessage(messages.groupCollaboration)
				: intl.formatMessage(messages.groupPermissions);
	}
}

/** Whether `original` is the effort a model has by itself, where nobody chose one. */
export function isOwnEffort(category: ConversationControl['category'], original: string): boolean {
	return category === 'effort' && nameKey(original) === 'default';
}

/** Whether `original` is the mode in which the Agent only plans. */
export function isPlanMode(category: ConversationControl['category'], original: string): boolean {
	return category === 'mode' && nameKey(original) === 'plan';
}

/** What a line between turns says of settings that changed at once. */
export function settingChangesLabel(
	intl: IntlShape,
	source: AgentConversationSource,
	changes: readonly ConversationSettingChange[],
): string {
	const parts = changes.map(({ category, value }) => {
		const { name } = controlValueName(intl, source, { category, groupLabel: null }, value);
		switch (category) {
			case 'effort':
				return intl.formatMessage(messages.dividerEffort, { value: name });
			case 'mode':
				return intl.formatMessage(messages.dividerMode, { value: name });
			case 'model':
				return intl.formatMessage(messages.dividerModel, { value: name });
		}
	});
	let label = parts[0] ?? '';
	for (const after of parts.slice(1)) {
		label = intl.formatMessage(messages.dividerJoin, { after, before: label });
	}
	return label;
}
