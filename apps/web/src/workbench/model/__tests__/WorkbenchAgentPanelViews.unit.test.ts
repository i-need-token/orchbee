import { describe, expect, it } from 'vitest';

import {
	forgetWorkbenchAgentPanels,
	type WorkbenchLayoutStorage,
} from '../../../workbench-layout-storage';
import type { WorkbenchConversationAgent } from '../../types/workbench-agent-conversations';
import { WorkbenchAgentPanelViews, type OutlivingConversations } from '../WorkbenchAgentPanelViews';

const CHAT = '00000000000000000000000000000001';
const SHELL = '00000000000000000000000000000002';
const READ_ONLY = '00000000000000000000000000000003';
const NONE: ReadonlyMap<string, WorkbenchConversationAgent> = new Map();

function runs(provider: WorkbenchConversationAgent['provider']): WorkbenchConversationAgent {
	return { provider, state: 'idle' };
}

/** Only the first Agent's conversations outlive it here, as Orchbee opens it in them again. */
const CONVERSATIONS: OutlivingConversations = {
	exitAsked: () => false,
	outlives: (provider) => provider === 'antigravity',
	over: () => undefined,
};

/** A device whose windows open one after another, the first with three Panels that show Agents. */
function device() {
	const kept = new Map<string, string>();
	const storage: WorkbenchLayoutStorage = {
		getItem: (key) => kept.get(key) ?? null,
		setItem: (key, value) => {
			kept.set(key, value);
		},
	};
	const open = (session = 'work') => new WorkbenchAgentPanelViews(storage, session, () => false);
	const first = open();
	first.retain(
		new Map([
			[CHAT, runs('antigravity')],
			[SHELL, runs('antigravity')],
			[READ_ONLY, runs('codex')],
		]),
		true,
		CONVERSATIONS,
		() => true,
	);
	first.set(CHAT, 'conversation');
	first.set(READ_ONLY, 'conversation');
	first.set(SHELL, 'terminal');
	return { open, storage };
}

describe('what a Panel that shows an Agent shows in a window that opens anew', () => {
	it('is what it showed, from the first frame until every terminal was looked at', () => {
		const { open } = device();
		const views = open();
		const shown = () =>
			[CHAT, SHELL, READ_ONLY].map((panel) => [views.leftOf(panel)?.provider, views.of(panel)]);
		const before = [
			['antigravity', 'conversation'],
			['antigravity', 'terminal'],
			['codex', 'conversation'],
		];
		expect(shown()).toEqual(before);
		views.retain(NONE, false, CONVERSATIONS, () => true);
		expect(shown()).toEqual(before);
	});

	it('stays a conversation that outlives its Agent, and is any other again once its Agent runs', () => {
		const { open } = device();
		const views = open();
		views.retain(NONE, true, CONVERSATIONS, () => true);
		expect(views.leftOf(CHAT)).toEqual({ provider: 'antigravity', state: 'ended' });
		expect(views.leftOf(READ_ONLY)).toBeUndefined();

		views.retain(new Map([[READ_ONLY, runs('codex')]]), true, CONVERSATIONS, () => true);
		expect(views.of(READ_ONLY)).toBe('conversation');
	});

	it('is the device’s last choice in another Session, for a closed Panel and in one deleted since', () => {
		const { open, storage } = device();
		expect(open('home').leftOf(CHAT)).toBeUndefined();
		expect(open('home').of(CHAT)).toBe('terminal');

		open().retain(NONE, true, CONVERSATIONS, (panel) => panel !== CHAT);
		expect(open().leftOf(CHAT)).toBeUndefined();
		expect(open().leftOf(READ_ONLY)?.provider).toBe('codex');

		forgetWorkbenchAgentPanels(storage, 'work');
		expect(open().leftOf(READ_ONLY)).toBeUndefined();
	});

	it('is the terminal of an Agent on another machine, whose conversation nothing reads', () => {
		const views = new WorkbenchAgentPanelViews(undefined, null, (panel) => panel === SHELL);
		expect([views.of(CHAT), views.of(SHELL)]).toEqual(['conversation', 'terminal']);
	});
});

describe('a Panel that shows a conversation, once its Agent exited', () => {
	it('shows the terminal where the person had it exit, and a next Agent as this device does', () => {
		const views = device().open();
		const running = new Map([[CHAT, runs('antigravity')]]);
		views.retain(running, true, CONVERSATIONS, () => true);
		const over: string[] = [];
		const asked = { ...CONVERSATIONS, exitAsked: () => true, over: (id: string) => over.push(id) };
		views.retain(NONE, true, asked, () => true);
		expect(views.leftOf(CHAT)).toBeUndefined();
		expect(over).toEqual([CHAT]);
		expect(views.of(CHAT)).toBe('terminal');
	});
});

describe('a Panel that shows the conversation of an Agent that exited by itself', () => {
	it('goes on showing it though nothing ever reported that the Agent ran', () => {
		const views = device().open('home');
		views.starts(CHAT, 'antigravity', null);
		views.exitedAtStart(CHAT);
		views.retain(NONE, true, CONVERSATIONS, () => true);
		expect(views.leftOf(CHAT)).toEqual({ provider: 'antigravity', state: 'ended' });
		expect(views.starting(NONE).size).toBe(0);
	});

	it('shows the terminal once the person goes on to it, in the next window too', () => {
		const { open } = device();
		const views = open();
		views.retain(NONE, true, CONVERSATIONS, () => true);
		expect(views.leftOf(CHAT)).toBeDefined();
		views.leaveConversation(CHAT);
		expect(views.leftOf(CHAT)).toBeUndefined();
		expect(open().leftOf(CHAT)).toBeUndefined();
	});
});

describe('the title of the conversation a Panel shows', () => {
	it('stays the one the Session sent once the Agent exited, and never names another conversation', () => {
		const views = device().open();
		const running = new Map([[CHAT, runs('antigravity')]]);
		const shows = (conversationId: string, firstMessage: string) => {
			views.records.keepConversation(CHAT, 'antigravity', conversationId);
			views.setTitle(CHAT, firstMessage);
		};
		views.retain(running, true, CONVERSATIONS, () => true);
		shows('one', 'please fix the login');
		expect(views.titleOf(CHAT)).toBe('please fix the login');
		views.setSentTitle(CHAT, 'Login fix');
		views.retain(NONE, true, CONVERSATIONS, () => true);
		expect(views.titleOf(CHAT)).toBe('Login fix');

		views.retain(running, true, CONVERSATIONS, () => true);
		shows('two', 'now the logout');
		views.setSentTitle(CHAT, 'Login fix');
		expect(views.titleOf(CHAT)).toBe('now the logout');
		views.setSentTitle(CHAT, 'Logout fix');
		expect(views.titleOf(CHAT)).toBe('Logout fix');
	});
});
