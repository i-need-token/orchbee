import { websiteDemoMessages } from '@orchbee/i18n';

import type { DemoSession } from '../session';
import {
	CART_GRID,
	DOCS,
	INSTALL_GUIDE,
	ORDERS_DOCS,
	QUANTITY_TESTS,
	SHOP_API,
	SHOP_WEB,
	VALIDATE_QUANTITY,
	demoCheckout,
} from './demo-repositories';
import type { DemoScene } from './viewDemoScene';
import { demoWorkPlace, runDemoWork, type DemoPace, type DemoWork } from './demo-work';

/** Unhurried, so a visitor can follow each Agent; a question waits long enough to be answered. */
const PACE: DemoPace = { answerAfter: 20_000, beat: 420 };

const VALIDATE: DemoWork = {
	prompt: { message: websiteDemoMessages.storyValidatePrompt },
	steps: [
		{ kind: 'read', path: 'src/routes/orders.ts' },
		{ kind: 'search', pattern: 'quantity' },
		{ kind: 'say', text: { message: websiteDemoMessages.storyValidatePlan } },
		{ ask: true, edit: VALIDATE_QUANTITY, kind: 'edit' },
		{ ask: false, edit: QUANTITY_TESTS, kind: 'edit' },
		{ command: SHOP_API.test.command, kind: 'run', result: 'Tests  5 passed (5)' },
		{ kind: 'say', text: { message: websiteDemoMessages.storyValidateDone } },
	],
	task: { message: websiteDemoMessages.storyValidateTask },
};

const API_DOCS: DemoWork = {
	prompt: { message: websiteDemoMessages.storyDocsPrompt },
	steps: [
		{ kind: 'read', path: 'src/server.ts' },
		{ kind: 'read', path: 'src/routes/orders.ts' },
		{ kind: 'say', text: { message: websiteDemoMessages.storyDocsPlan } },
		{ ask: false, edit: ORDERS_DOCS, kind: 'edit' },
		{ kind: 'say', text: { message: websiteDemoMessages.storyDocsDone } },
	],
	task: { message: websiteDemoMessages.storyDocsTask },
};

const CART: DemoWork = {
	prompt: { message: websiteDemoMessages.storyCartPrompt },
	steps: [
		{ kind: 'read', path: 'src/components/Cart.tsx' },
		{ kind: 'read', path: 'src/components/Cart.module.css' },
		{ kind: 'say', text: { message: websiteDemoMessages.storyCartPlan } },
		{ ask: false, edit: CART_GRID, kind: 'edit' },
		{ command: SHOP_WEB.test.command, kind: 'run', result: SHOP_WEB.test.result },
		{ kind: 'say', text: { message: websiteDemoMessages.storyCartDone } },
	],
	task: { message: websiteDemoMessages.storyCartTask },
};

const GUIDE: DemoWork = {
	prompt: { message: websiteDemoMessages.storyGuidePrompt },
	steps: [
		{ kind: 'read', path: 'guide/install.md' },
		{ kind: 'say', text: { message: websiteDemoMessages.storyGuidePlan } },
		{ ask: false, edit: INSTALL_GUIDE, kind: 'edit' },
		{ command: DOCS.test.command, kind: 'run', result: DOCS.test.result },
		{ kind: 'say', text: { message: websiteDemoMessages.storyGuideDone } },
	],
	task: { message: websiteDemoMessages.storyGuideTask },
};

/**
 * The first scene: three Workspaces of one small shop, where Claude Code and Gemini CLI work side by
 * side in shop-api, opencode works on the cart in shop-web, and a shell in docs offers to start
 * Codex on the install guide.
 */
export function buildChapterOne(session: DemoSession, homeDirectory: string): DemoScene {
	const code = `${homeDirectory}/code`;
	const api = session.addWorkspace({
		label: 'shop-api',
		path: `${code}/shop-api`,
		project: null,
		repository: demoCheckout(SHOP_API, 'main', { ahead: 1, behind: 0 }),
	});
	const web = session.addWorkspace({
		label: 'shop-web',
		path: `${code}/shop-web`,
		project: null,
		repository: demoCheckout(SHOP_WEB, 'feature/cart', { ahead: 0, behind: 1 }),
	});
	const docs = session.addWorkspace({
		label: 'docs',
		path: `${code}/docs`,
		project: null,
		repository: demoCheckout(DOCS, 'main', { ahead: 0, behind: 0 }),
	});

	const claude = session.agentTerminal(api, 'claude');
	const gemini = session.agentTerminal(api, 'gemini');
	const claudePanel = session.panel(claude.presentation);
	const apiTab = session.addTab(
		api,
		session.split('horizontal', claudePanel, session.panel(gemini.presentation)),
	);
	const server = session.shellTerminal(api);
	session.shellIn(server.presentationId)?.run('npm run dev');
	session.addTab(api, session.panel(server));

	const opencode = session.agentTerminal(web, 'opencode');
	session.addTab(web, session.panel(opencode.presentation));

	const guidePrompt = session.context().intl.formatMessage(websiteDemoMessages.storyGuidePrompt);
	const shell = session.shellTerminal(docs, {
		greet: true,
		suggestions: [`orchbee agent start codex --split down --prompt "${guidePrompt}"`],
	});
	session.shellIn(shell.presentationId)?.run('git log --oneline -3');
	session.addTab(docs, session.panel(shell));

	// The guide's prompt in either language runs its script when a visitor sends it from the shell.
	session.handlePrompts((agent, workspace, prompt) => {
		const formatted = session.context().intl.formatMessage(websiteDemoMessages.storyGuidePrompt);
		if (workspace !== docs || (prompt !== formatted && prompt !== guidePrompt)) return false;
		void runDemoWork(agent, GUIDE, demoWorkPlace(session, docs), PACE);
		return true;
	});

	return {
		start: () => {
			const timeline = session.timeline.scope();
			timeline.after(1_200, () => {
				void runDemoWork(claude.agent, VALIDATE, demoWorkPlace(session, api), PACE);
			});
			timeline.after(2_000, () => {
				void runDemoWork(gemini.agent, API_DOCS, demoWorkPlace(session, api), PACE);
			});
			timeline.after(1_600, () => {
				void runDemoWork(opencode.agent, CART, demoWorkPlace(session, web), PACE);
			});
		},
		view: {
			activeTabs: new Map([[api.terminalContextId, apiTab.tabId]]),
			expandedProjectIds: [],
			focusedPanels: new Map([[apiTab.tabId, claudePanel.panelId]]),
			openChildren: new Map(),
			workspaceId: api.workspaceId,
		},
	};
}
