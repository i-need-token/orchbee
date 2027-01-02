import type { ProductIconName } from '@orchbee/ui/components';

import type {
	AgentPage,
	AgentPageAction,
	AgentPageChoice,
	AgentPageRow,
} from '../../../../../../../../agent-conversation-model';
import { listsMessages } from '../../../../../../../../agent-conversation-policy';
import { PLUGINS } from '../constants/page-titles';
import type { PageChoice } from '../types/page-layout';

/** What the person can do on a page as a whole. */
export interface PageActions {
	/** What Enter in the page's box does; null for nothing. */
	readonly enter: AgentPageAction | null;
	/** Completes the path the page's box holds; null where it takes none. */
	readonly complete: AgentPageAction | null;
	/** The rest, each on a button, the one that finishes the page last. */
	readonly buttons: readonly AgentPageAction[];
	/** The one of those that finishes the page; null for none. */
	readonly main: AgentPageAction | null;
}

/** What the person can do on one choice of a page. */
export interface ChoiceActions {
	/** What pressing the choice itself does; null where that does nothing. */
	readonly press: AgentPageAction | null;
	/** What turns it on or off; null for a choice that is neither. */
	readonly toggle: AgentPageAction | null;
	/** What it takes besides, each on a button of its own. */
	readonly beside: readonly AgentPageAction[];
}

/** What Antigravity CLI takes on a plugin, by the keys it has at first. */
const EXPANDS: AgentPageAction = { key: 'enter', label: 'Expand Details', onRow: true };
const ENABLES: AgentPageAction = { key: 'space', label: 'Toggle Enable', onRow: true };
const INSTALLS: AgentPageAction = { key: 'ctrl+s', label: 'Install', onRow: true };

/** The actions that open more on a choice, or a page of its own, rather than settle anything. */
const OPENS =
	/^(?:actions|enter local path|expand details|new project|view|view diff|view output)$/iu;

const NOTHING: ChoiceActions = { beside: [], press: null, toggle: null };
const TOGGLES = /^toggle\b/iu;
/** How a row tells of a subagent that has not ended: what it is at, and for how long so far. */
const AT_WORK = / · (?:\d+h)?(?:\d+m)?\d+s$/u;

/** The icons of what a page takes on a choice, by its words in lower case. */
const ICONS: ReadonlyMap<string, ProductIconName> = new Map([
	['delete', 'trash'],
	['delete rule', 'trash'],
	['edit', 'edit'],
	['edit rule', 'edit'],
	['install', 'add'],
	['kill active subagent', 'stop'],
	['kill task', 'stop'],
	['preview', 'preview'],
	['remove task from list', 'close'],
	['restart', 'refresh'],
	['rewind', 'restore'],
	['uninstall', 'trash'],
	['view', 'preview'],
	['view diff', 'compare-changes'],
	['view output', 'output'],
]);

/**
 * What an action does, by Antigravity CLI's words in lower case: it writes them so itself from 1.6.7
 * on, and capitalized before.
 */
function does({ label }: AgentPageAction): string {
	return label.toLowerCase();
}

/** The icon an action on a choice goes by; null for one that goes by its words, as a decision does. */
export function actionIcon(action: AgentPageAction): ProductIconName | null {
	return ICONS.get(does(action)) ?? null;
}

/** Whether an action takes the choice itself away, which no one comes to a page for. */
export function takesAway(action: AgentPageAction): boolean {
	return actionIcon(action) === 'trash';
}

/** Whether an action the page names for its choices applies to this one. */
function applies(action: AgentPageAction, choice: PageChoice): boolean {
	switch (does(action)) {
		// Only what still runs stops, and only what no longer does leaves the list.
		case 'kill task':
			return choice.value === 'running';
		case 'remove task from list':
			return choice.value !== 'running';
		// The messages that started subagents, and the Agents to choose, are on the same page.
		case 'kill active subagent':
			return AT_WORK.test(choice.value ?? '');
		// One conversation goes at a time, never all of a folder.
		case 'delete':
			return !/^\[\d+ convs?\]/u.test(choice.value ?? '');
		// What comes with the Agent stays.
		case 'uninstall':
			return choice.value?.startsWith('(built-in)') !== true;
		// A file is reviewed once.
		case 'approve':
		case 'reject':
			return choice.state === null;
		default:
			return true;
	}
}

/**
 * What a page takes on one of its choices. It names that for the one its mark stands on; a plugin
 * takes the same wherever that is, with one key that installs it or takes it away again.
 */
function actionsOn(page: AgentPage, choice: PageChoice): readonly AgentPageAction[] {
	const named = page.actions.filter(({ onRow }) => onRow);
	if (page.title !== PLUGINS || choice.adds || choice.more !== null) return named;
	const install = named.find(({ label }) => /^(?:un)?install$/iu.test(label)) ?? INSTALLS;
	const enable = named.find(({ label }) => TOGGLES.test(label)) ?? ENABLES;
	const installed = choice.checked !== null || choice.state === 'installed';
	return [
		EXPANDS,
		...(choice.checked === null ? [] : [enable]),
		{ ...install, label: installed ? 'Uninstall' : 'Install' },
	];
}

const FINISHES =
	/^(?:confirm|continue|create|enable|install(?: plugin)?|save(?: & continue)?|select|submit(?: feedback)?|update)$/iu;

/**
 * What the person can do on a page as a whole. A form that shows one of its boxes at a time goes on
 * to the next with Enter, as the person fills one after the other; any other is finished by it.
 */
export function pageActions({ actions, field }: AgentPage): PageActions {
	// Antigravity CLI calls it a selection too where Enter saves what the person wrote in a form.
	const form = field?.search === false;
	const whole = actions
		.filter(({ onRow }) => !onRow)
		.map((action) => (form && does(action) === 'select' ? { ...action, label: 'Save' } : action));
	const complete = whole.find((action) => does(action) === 'complete path') ?? null;
	const buttons = whole.filter((action) => action !== complete);
	const main = buttons.find(({ label }) => FINISHES.test(label)) ?? null;
	return {
		buttons: [...buttons.filter((action) => action !== main), ...(main === null ? [] : [main])],
		complete,
		enter: buttons.find((action) => does(action) === 'switch field') ?? main,
		main,
	};
}

/** Whether a step on one choice is on the other. */
export function isAt(one: AgentPageChoice | null, other: AgentPageChoice): boolean {
	return one !== null && one.text === other.text && one.above === other.above;
}

/** The choice or button of a page that the row at `index` is, as a step names it. */
function rowAt(rows: readonly AgentPageRow[], index: number, text: string): AgentPageChoice {
	const same = rows
		.slice(0, index)
		.filter((row) => (row.kind === 'button' || row.kind === 'choice') && row.text === text);
	return { above: same.length, text };
}

/** The choice a page asks about, as a step names it; null where it asks about itself, or nothing. */
export function askedChoice({ ask, rows }: AgentPage): AgentPageChoice | null {
	const at = rows.findIndex(({ marked }) => marked);
	const row = rows[at];
	if (row === undefined || ask === null || ask.about === null) return null;
	return rowAt(rows, at, row.text);
}

/** The buttons a page ends in, as a step names each; the last one goes on from the page. */
export function pageButtons({ rows }: AgentPage): AgentPageChoice[] {
	return rows.flatMap(({ kind, text }, index) =>
		kind === 'button' ? [rowAt(rows, index, text)] : [],
	);
}

/** Whether pressing a choice opens more on it, as a setting's values, rather than settles anything. */
export function opensMore(page: AgentPage, { at }: PageChoice, action: AgentPageAction): boolean {
	return page.title === 'Settings' || at.text.startsWith('▸') || OPENS.test(action.label);
}

/** Whether an open choice that offers something closes by the way back rather than by a press on it. */
export function closesByBack({ title }: AgentPage, { at }: PageChoice): boolean {
	return title !== PLUGINS && !at.text.startsWith('▾');
}

/**
 * What the person can do on a choice. A page names its actions for the choice its mark stands on;
 * they hold for the others too, but for the ones that add something or show more, which are only
 * pressed.
 */
export function choiceActions(page: AgentPage, choice: PageChoice): ChoiceActions {
	const actions = actionsOn(page, choice);
	const enter = actions.find(({ key }) => key === 'enter') ?? null;
	if (choice.adds || choice.more !== null) return { ...NOTHING, press: enter };
	const others = actions.filter((action) => action !== enter && applies(action, choice));
	// Going back in the conversation takes away what came after, so that a press that only looks at a
	// message never does it.
	if (listsMessages(page)) {
		if (enter === null || choice.message?.kept !== true) return NOTHING;
		return { ...NOTHING, beside: [{ ...enter, label: 'Rewind' }] };
	}
	const press = enter ?? others.find((action) => does(action) === 'preview') ?? null;
	const toggle =
		choice.checked === null ? null : (others.find(({ label }) => TOGGLES.test(label)) ?? press);
	const beside = others.filter((action) => action !== press && action !== toggle);
	return {
		// The answer that goes on stands last, as on every card.
		beside: [
			...beside.filter((action) => does(action) !== 'approve'),
			...beside.filter((action) => does(action) === 'approve'),
		],
		press,
		toggle,
	};
}
