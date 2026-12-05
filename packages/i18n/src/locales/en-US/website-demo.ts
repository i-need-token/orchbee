export const enUSWebsiteDemoMessages = {
	'website.demo.failure.title': 'The demo stopped',
	'website.demo.failure.description':
		'Something on this page failed. Reload it to start the demo again.',
	'website.demo.failure.reload': 'Reload',
	'website.demo.shell.hint': 'This is a demo shell. Type help to see what it runs.',
	'website.demo.shell.help.title': 'This demo shell runs a few commands:',
	'website.demo.shell.help.agents': 'Start that Agent in this terminal',
	'website.demo.shell.help.list': 'List the Agents in this Session',
	'website.demo.shell.help.start': 'Start an Agent in a new Panel on the right',
	'website.demo.shell.help.child': 'Start an Agent in a child terminal of this Panel',
	'website.demo.shell.help.files': 'Look around the project',
	'website.demo.cli.usage': 'Usage: orchbee [command]',
	'website.demo.cli.commands': 'Commands this demo runs:',
	'website.demo.cli.command.agentList': 'List the Agents in this Session',
	'website.demo.cli.command.agentStart':
		'Start an Agent in a new Tab, beside this Panel with --split right or --split down, or in a child terminal with --child',
	'website.demo.cli.command.agentPrompt': 'Send a prompt to the Agent in a Panel',
	'website.demo.cli.tui':
		'You are looking at Orchbee already. In your own terminal, orchbee opens the terminal interface.',
	'website.demo.cli.header.handle': 'HANDLE',
	'website.demo.cli.header.agent': 'AGENT',
	'website.demo.cli.header.name': 'NAME',
	'website.demo.cli.header.state': 'STATE',
	'website.demo.cli.header.directory': 'CWD',
	'website.demo.cli.state.idle': 'Idle',
	'website.demo.cli.state.working': 'Working',
	'website.demo.cli.state.blocked': 'Blocked',
	'website.demo.cli.state.done': 'Done',
	'website.demo.cli.noAgents': 'No Agent runs in this Session.',
	'website.demo.cli.started.newTab':
		'The Agent is ready in a new Tab (Panel {panel}), session {session}.',
	'website.demo.cli.started.splitRight':
		'The Agent is ready in a new Panel on the right (Panel {panel}), session {session}.',
	'website.demo.cli.started.splitDown':
		'The Agent is ready in a new Panel below (Panel {panel}), session {session}.',
	'website.demo.cli.started.child':
		'The Agent is ready in a new child terminal of Panel {panel} (terminal {terminal}), session {session}.',
	'website.demo.cli.next': 'Next: orchbee agent prompt {target} <text>',
	'website.demo.cli.sent': 'Sent the prompt to the Agent in Panel {panel}.',
	'website.demo.cli.noRoom': 'The Agent did not start: this Tab already has four Panels.',
	'website.demo.cli.noAgentThere':
		'No Agent runs in {target}. Run orchbee agent list to see the handles.',
	'website.demo.cli.unknownAgent':
		'Unknown Agent "{agent}". Choose claude, codex, gemini, or opencode.',
	'website.demo.cli.unknownCommand':
		'This demo does not run "{command}". Run orchbee --help to see what it runs.',
	'website.demo.agent.reply':
		'This is a demo, so no model runs here. In Orchbee, this Panel is a real {product} session on your own machine, and it would start on that now.',
	'website.demo.story.validate.task': 'Validate order quantity',
	'website.demo.story.validate.prompt': 'Validate order quantity before the insert',
	'website.demo.story.validate.plan':
		'The route inserts whatever quantity it receives. I will check it first and answer 400 when it is not a positive whole number.',
	'website.demo.story.validate.done':
		'Done. An order now needs a positive whole-number quantity; anything else gets a 400 with a clear message. I added two tests for it, and they pass.',
	'website.demo.story.docs.task': 'Write API docs for the orders routes',
	'website.demo.story.docs.prompt': 'Write API docs for the orders routes',
	'website.demo.story.docs.plan':
		'There are three routes: list, create and fetch one order. I will document each one with an example request and response.',
	'website.demo.story.docs.done':
		'I wrote docs/api/orders.md with all three routes, their status codes and examples.',
	'website.demo.story.cart.task': 'Update cart layout',
	'website.demo.story.cart.prompt': 'Update the cart to a two-column grid on wide screens',
	'website.demo.story.cart.plan':
		'The cart is one column at every width. I will switch it to a grid with two columns from 960 pixels up and keep one column on phones.',
	'website.demo.story.cart.done':
		'The cart now shows two columns on wide screens and one on narrow ones. The summary stays visible while the items scroll.',
	'website.demo.story.guide.task': 'Proofread the install guide',
	'website.demo.story.guide.prompt': 'Proofread guide/install.md and fix anything unclear',
	'website.demo.story.guide.plan':
		'Two steps assume you already have Node. I will add the version it needs and say where to get it.',
	'website.demo.story.guide.done':
		'Fixed three typos, added the Node version to the requirements, and split the long first step in two.',
	'website.demo.swarm.task.flakyTest': 'Fix the flaky checkout test',
	'website.demo.swarm.task.pagination': 'Add pagination to the orders API',
	'website.demo.swarm.task.sdk': 'Upgrade the payment SDK',
	'website.demo.swarm.task.releaseNotes': 'Write the release notes',
	'website.demo.swarm.task.auth': 'Refactor the auth middleware',
	'website.demo.swarm.task.darkMode': 'Add dark mode to the settings page',
	'website.demo.swarm.task.slowQuery': 'Profile the slow search query',
	'website.demo.swarm.task.retry': 'Add retries to the webhook sender',
	'website.demo.swarm.task.deploy': 'Document the deployment steps',
	'website.demo.swarm.task.cache': 'Cache the product images',
	'website.demo.swarm.task.a11y': 'Fix the contrast issues on the checkout page',
	'website.demo.swarm.task.ci': 'Speed up the CI pipeline',
	'website.demo.swarm.task.migration': 'Write the database migration for refunds',
	'website.demo.swarm.task.rateLimit': 'Rate-limit the login endpoint',
	'website.demo.swarm.task.docsSearch': 'Add search to the docs site',
	'website.demo.swarm.task.onboarding': 'Shorten the onboarding flow',
	'website.demo.swarm.task.errors': 'Make the checkout error messages clearer',
	'website.demo.swarm.subtask.search': 'Find every caller of the old API',
	'website.demo.swarm.subtask.tests': 'Run the test suite and report failures',
	'website.demo.swarm.subtask.review': 'Review the diff for mistakes',
	'website.demo.swarm.subtask.benchmark': 'Benchmark before and after',
	'website.demo.swarm.result.search':
		'Found 4 callers. None of them needs more than a one-line change.',
	'website.demo.swarm.result.tests': 'Ran the whole suite: everything passes.',
	'website.demo.swarm.result.review':
		'The diff looks right. One suggestion: give the magic number a name.',
	'website.demo.swarm.result.benchmark': 'The new version is 38% faster on the same data.',
	'website.demo.swarm.step.reading': 'Reading the code around it first.',
	'website.demo.swarm.step.change': 'I see the problem. Making the change now.',
	'website.demo.swarm.step.subagents':
		'I will hand part of this to {count, plural, one {a sub-Agent} other {# sub-Agents}}.',
	'website.demo.swarm.step.done': 'Done. The tests pass and the change is ready for review.',
} as const;

export type WebsiteDemoMessageId = keyof typeof enUSWebsiteDemoMessages;
