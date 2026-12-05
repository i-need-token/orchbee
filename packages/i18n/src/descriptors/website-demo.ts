import { defineMessages } from 'react-intl';

import { enUSWebsiteDemoMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSWebsiteDemoMessages);

export const websiteDemoMessages = defineMessages({
	failureTitle: message(
		'website.demo.failure.title',
		'Heading shown in place of the website demo when it fails to render.',
	),
	failureDescription: message(
		'website.demo.failure.description',
		'Text under the heading shown in place of the website demo when it fails to render.',
	),
	failureReload: message(
		'website.demo.failure.reload',
		'Button that reloads the website demo after it failed to render.',
	),
	shellHint: message(
		'website.demo.shell.hint',
		'First line of a demo shell on the website, telling the visitor it is a demo and how to see its commands.',
	),
	shellHelpTitle: message(
		'website.demo.shell.help.title',
		'Heading of the list the demo shell prints for help.',
	),
	shellHelpAgents: message(
		'website.demo.shell.help.agents',
		'Help row for typing an Agent name in the demo shell.',
	),
	shellHelpList: message(
		'website.demo.shell.help.list',
		'Help row for the command that lists the Agents.',
	),
	shellHelpStart: message(
		'website.demo.shell.help.start',
		'Help row for the command that starts an Agent in a new Panel on the right.',
	),
	shellHelpChild: message(
		'website.demo.shell.help.child',
		'Help row for the command that starts an Agent in a child terminal.',
	),
	shellHelpFiles: message(
		'website.demo.shell.help.files',
		'Help row for the file and Git commands.',
	),
	cliUsage: message('website.demo.cli.usage', 'First line of the demo orchbee command help.'),
	cliCommands: message(
		'website.demo.cli.commands',
		'Heading over the commands the demo orchbee command runs.',
	),
	cliCommandAgentList: message(
		'website.demo.cli.command.agentList',
		'Demo orchbee help row for agent list.',
	),
	cliCommandAgentStart: message(
		'website.demo.cli.command.agentStart',
		'Demo orchbee help row for agent start.',
	),
	cliCommandAgentPrompt: message(
		'website.demo.cli.command.agentPrompt',
		'Demo orchbee help row for agent prompt.',
	),
	cliTui: message(
		'website.demo.cli.tui',
		'What the demo prints for orchbee without arguments, which opens the terminal interface in the product.',
	),
	cliHeaderHandle: message(
		'website.demo.cli.header.handle',
		'Column header in the demo agent list: the handle a command names the Panel by.',
	),
	cliHeaderAgent: message(
		'website.demo.cli.header.agent',
		'Column header in the demo agent list: the Agent program.',
	),
	cliHeaderName: message(
		'website.demo.cli.header.name',
		'Column header in the demo agent list: the Agent title.',
	),
	cliHeaderState: message(
		'website.demo.cli.header.state',
		'Column header in the demo agent list: the Agent state.',
	),
	cliHeaderDirectory: message(
		'website.demo.cli.header.directory',
		'Column header in the demo agent list: the working directory.',
	),
	cliStateIdle: message('website.demo.cli.state.idle', 'Agent state in the demo agent list.'),
	cliStateWorking: message('website.demo.cli.state.working', 'Agent state in the demo agent list.'),
	cliStateBlocked: message(
		'website.demo.cli.state.blocked',
		'Agent state in the demo agent list: it waits for the person.',
	),
	cliStateDone: message('website.demo.cli.state.done', 'Agent state in the demo agent list.'),
	cliNoAgents: message('website.demo.cli.noAgents', 'Demo agent list output when no Agent runs.'),
	cliStartedNewTab: message(
		'website.demo.cli.started.newTab',
		'Demo agent start output; {panel} is a Panel handle and {session} the Session name.',
	),
	cliStartedSplitRight: message(
		'website.demo.cli.started.splitRight',
		'Demo agent start output; {panel} is a Panel handle and {session} the Session name.',
	),
	cliStartedSplitDown: message(
		'website.demo.cli.started.splitDown',
		'Demo agent start output; {panel} is a Panel handle and {session} the Session name.',
	),
	cliStartedChild: message(
		'website.demo.cli.started.child',
		'Demo agent start output; {panel} and {terminal} are handles and {session} the Session name.',
	),
	cliNext: message(
		'website.demo.cli.next',
		'Second line of the demo agent start output; {target} is the option naming the new Agent.',
	),
	cliSent: message('website.demo.cli.sent', 'Demo agent prompt output; {panel} is a Panel handle.'),
	cliNoRoom: message(
		'website.demo.cli.noRoom',
		'Demo agent start failure when the Tab already shows four Panels.',
	),
	cliNoAgentThere: message(
		'website.demo.cli.noAgentThere',
		'Demo agent prompt failure; {target} is the handle the visitor typed.',
	),
	cliUnknownAgent: message(
		'website.demo.cli.unknownAgent',
		'Demo agent start failure; {agent} is what the visitor typed.',
	),
	cliUnknownCommand: message(
		'website.demo.cli.unknownCommand',
		'Demo orchbee failure for a command it does not run; {command} is what the visitor typed.',
	),
	agentReply: message(
		'website.demo.agent.reply',
		'What a demo Agent answers a prompt the visitor typed; {product} is the Agent program name.',
	),
	storyValidateTask: message(
		'website.demo.story.validate.task',
		'Task title of a scripted demo Agent, shown as its terminal title.',
	),
	storyValidatePrompt: message(
		'website.demo.story.validate.prompt',
		'The prompt a scripted demo Agent works on.',
	),
	storyValidatePlan: message(
		'website.demo.story.validate.plan',
		'What a scripted demo Agent says before it changes the code.',
	),
	storyValidateDone: message(
		'website.demo.story.validate.done',
		'What a scripted demo Agent says when it finishes.',
	),
	storyDocsTask: message(
		'website.demo.story.docs.task',
		'Task title of a scripted demo Agent, shown as its terminal title.',
	),
	storyDocsPrompt: message(
		'website.demo.story.docs.prompt',
		'The prompt a scripted demo Agent works on.',
	),
	storyDocsPlan: message(
		'website.demo.story.docs.plan',
		'What a scripted demo Agent says before it changes the code.',
	),
	storyDocsDone: message(
		'website.demo.story.docs.done',
		'What a scripted demo Agent says when it finishes.',
	),
	storyCartTask: message(
		'website.demo.story.cart.task',
		'Task title of a scripted demo Agent, shown as its terminal title.',
	),
	storyCartPrompt: message(
		'website.demo.story.cart.prompt',
		'The prompt a scripted demo Agent works on.',
	),
	storyCartPlan: message(
		'website.demo.story.cart.plan',
		'What a scripted demo Agent says before it changes the code.',
	),
	storyCartDone: message(
		'website.demo.story.cart.done',
		'What a scripted demo Agent says when it finishes.',
	),
	storyGuideTask: message(
		'website.demo.story.guide.task',
		'Task title of a scripted demo Agent, shown as its terminal title.',
	),
	storyGuidePrompt: message(
		'website.demo.story.guide.prompt',
		'The prompt a scripted demo Agent works on.',
	),
	storyGuidePlan: message(
		'website.demo.story.guide.plan',
		'What a scripted demo Agent says before it changes the code.',
	),
	storyGuideDone: message(
		'website.demo.story.guide.done',
		'What a scripted demo Agent says when it finishes.',
	),
});
