import type { AgentPage } from '../../agent-conversation-model';
import type {
	LiveInterfaceMain,
	LiveInterfaceOutcome,
	LiveInterfaceReading,
	LiveInterfaceReply,
} from '../live-interface-contract';

/** The Agent's screen showed it done, and printed nothing to it. */
export const CONFIRMED: LiveInterfaceOutcome = { answer: null, kind: 'confirmed' };

/** The Agent's input box, empty and with nothing under way but for what `about` says. */
export function inputBox(about: Partial<LiveInterfaceMain> = {}): LiveInterfaceReading {
	return {
		kind: 'read',
		surface: {
			atWork: null,
			busy: false,
			compactsAt: null,
			draft: null,
			ended: null,
			kind: 'main',
			mode: null,
			model: null,
			models: null,
			queued: [],
			reply: null,
			retry: null,
			reviews: 0,
			shells: [],
			sideQuestion: null,
			subagent: null,
			...about,
		},
	};
}

/** A confirmation of `command`, offering to run it once or not, as Antigravity CLI draws one. */
export function confirmation(command: string): LiveInterfaceReading {
	return {
		kind: 'read',
		surface: {
			detail: [],
			dialog: 'command',
			kind: 'dialog',
			options: [
				{
					checked: null,
					label: 'Yes, run command',
					meaning: 'allow',
					number: 1,
					writesSettings: false,
				},
				{
					checked: null,
					label: 'No, cancel',
					meaning: 'deny',
					number: 2,
					writesSettings: false,
				},
			],
			question: 'Do you want to run this command?',
			reason: null,
			subject: [command],
			title: 'Command',
		},
	};
}

/**
 * A page of the Agent's own in its input box's place, with nothing on it but its title and what
 * `about` says.
 */
export function pageTitled(title: string, about: Partial<AgentPage> = {}): LiveInterfaceReading {
	const page: AgentPage = {
		actions: [],
		ask: null,
		closable: true,
		field: null,
		form: [],
		note: null,
		rows: [],
		tabs: [],
		title,
		window: null,
		...about,
	};
	return { kind: 'read', surface: { kind: 'page', page } };
}

/** What came of an intent, with the texts it took out of the Agent's input box and queue. */
export function reply(
	outcome: LiveInterfaceOutcome,
	displaced: readonly string[] = [],
): LiveInterfaceReply {
	return { displaced, outcome };
}
