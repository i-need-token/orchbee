import type { AgentConversationLiveModule } from './agent-conversation-live-contract';
import { answerResult } from './answerResult';
import { LiveDriver } from './LiveDriver';
import { LivePageWatch } from './LivePageWatch';
import { LiveRequests } from './LiveRequests';
import { pageIntent } from './pageIntent';

/**
 * Cards for what the Agent's screen asks and shows while no conversation of it shows yet: nothing is
 * typed into its input box from them, so no text comes back out of it, and there is no conversation
 * to leave a line in about what the screen moved on from.
 */
export const openRequestCards: AgentConversationLiveModule['openRequestCards'] = (
	act,
	changed,
	{ trust },
) => {
	const driver = new LiveDriver(act, {
		changed: () => undefined,
		handBack: () => undefined,
		settled: () => pages.look(),
	});
	const pages = new LivePageWatch(driver, changed);
	const requests = new LiveRequests(driver, pages, changed, () => undefined, trust);
	return {
		actOnPage: async (step) =>
			step.kind === 'go-back'
				? { kind: 'refused', reason: 'state-changed' }
				: answerResult(await driver.act(pageIntent(step))),
		answer: (answer) => requests.answer(answer),
		dismiss: (requestId) => requests.dismiss(requestId),
		dispose: () => {
			requests.dispose();
			pages.dispose();
			driver.dispose();
		},
		page: () => pages.page(),
		pending: () => requests.pending(),
		read: (reading) => {
			pages.read(reading);
			requests.read(reading);
		},
		unread: () => pages.unread() !== null,
	};
};
