import { defineMessages } from 'react-intl';

import { enUSAgentConversationComposerMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSAgentConversationComposerMessages);

/**
 * An Agent conversation's input box and what goes with it: sending and stopping, the queue, the
 * Agent's model, effort and modes, its context and usage, its background tasks, and the messages and
 * lines of the conversation those leave.
 */
export const agentConversationComposerMessages = defineMessages({
	answerFirst: message(
		'agentConversationComposer.answerFirst',
		'Why the message cannot be sent: the Agent waits for an answer to the question above the input box.',
	),
	attachmentBlocks: message(
		'agentConversationComposer.attachment.blocks',
		'Why the message cannot be sent: a file could not be read and is still in it.',
	),
	attachmentFailed: message(
		'agentConversationComposer.attachment.failed',
		'On a file for the next message that could not be read.',
	),
	attachmentNoFiles: message(
		'agentConversationComposer.attachment.noFiles',
		'Why a file the person pasted or dropped was not added: the Agent takes no files.',
	),
	attachmentNoImages: message(
		'agentConversationComposer.attachment.noImages',
		'Why an image the person pasted or dropped was not added: the Agent takes no images.',
	),
	attachmentReading: message(
		'agentConversationComposer.attachment.reading',
		'Accessible text of a file being read for the next message; share is how much of it is read.',
	),
	attachmentRefused: message(
		'agentConversationComposer.attachment.refused',
		'Why a file the person pasted or dropped was not added: the Agent did not take it, without saying why.',
	),
	attachmentRefusedReason: message(
		'agentConversationComposer.attachment.refusedReason',
		"Why a file the person pasted or dropped was not added, in the Agent's own words.",
	),
	attachmentRemove: message(
		'agentConversationComposer.attachment.remove',
		'Accessible name of the button that takes a file out of the next message.',
	),
	attachmentRemoveShort: message(
		'agentConversationComposer.attachment.removeShort',
		'Tooltip of the button that takes a file out of the next message.',
	),
	attachmentTooLarge: message(
		'agentConversationComposer.attachment.tooLarge',
		'Why a file the person pasted or dropped was not added: it is larger than the Agent takes.',
	),
	attachmentWaiting: message(
		'agentConversationComposer.attachment.waiting',
		'Shown when the person sent while files are still being read: the message goes once they are.',
	),
	attachmentsLabel: message(
		'agentConversationComposer.attachment.list',
		'Accessible name of the files added to the next message.',
	),
	autoAllowFailed: message(
		'agentConversationComposer.autoAllow.failed',
		"Shown when Orchbee could not change whether it allows the Agent's routine confirmations.",
	),
	autoAllowGroup: message(
		'agentConversationComposer.autoAllow.group',
		"Heading in the mode menu over Orchbee's own setting, apart from the Agent's modes.",
	),
	autoAllowOn: message(
		'agentConversationComposer.autoAllow.on',
		"Button beside the mode that shows Orchbee allows the Agent's routine confirmations, and opens the choice.",
	),
	backgroundCommand: message(
		'agentConversationComposer.background.command',
		'Accessible name of the icon of a background task that is a command.',
	),
	backgroundLabel: message(
		'agentConversationComposer.background.label',
		"Accessible name of the list of the Agent's background tasks.",
	),
	backgroundMonitor: message(
		'agentConversationComposer.background.monitor',
		'Accessible name of the icon of a background task that watches something.',
	),
	backgroundNextFire: message(
		'agentConversationComposer.background.nextFire',
		'When a scheduled background task fires next.',
	),
	backgroundOpen: message(
		'agentConversationComposer.background.open',
		"Button that opens a background subagent's own conversation.",
	),
	backgroundReveal: message(
		'agentConversationComposer.background.reveal',
		'Button that brings into sight the step that started a background task.',
	),
	backgroundSchedule: message(
		'agentConversationComposer.background.schedule',
		'Accessible name of the icon of a background task that fires on a schedule.',
	),
	backgroundStopFailed: message(
		'agentConversationComposer.background.stopFailed',
		"Shown when the Agent did not stop a background task; title is the task's name.",
	),
	backgroundSubagent: message(
		'agentConversationComposer.background.subagent',
		'Accessible name of the icon of a background task that is a subagent.',
	),
	backgroundSummary: message(
		'agentConversationComposer.background.summary',
		'Button that shows or hides the tasks the Agent runs in the background.',
	),
	backgroundUnknown: message(
		'agentConversationComposer.background.unknown',
		'State of a background task the Agent no longer reports on.',
	),
	backgroundWaiting: message(
		'agentConversationComposer.background.waiting',
		'State of a background task that waits for something.',
	),
	collaborationDefaultDescription: message(
		'agentConversationComposer.collaboration.defaultDescription',
		'What Codex does in its default collaboration mode.',
	),
	collaborationPlanDescription: message(
		'agentConversationComposer.collaboration.planDescription',
		'What Codex does in its plan collaboration mode.',
	),
	commandInTerminal: message(
		'agentConversationComposer.commandInTerminal',
		"Why a message cannot be sent from here: it starts with one of the Agent's commands, which it takes only in its terminal; command is the command, such as /compact.",
	),
	compactFailed: message(
		'agentConversationComposer.compact.failed',
		'Shown when the Agent did not compact the earlier messages after the person asked it to; a reason may follow.',
	),
	compactNothing: message(
		'agentConversationComposer.compact.nothing',
		'Why the Agent did not compact, as the reason after a colon: it took the command and did nothing, as it does when there is little to compact.',
	),
	compactWhenIdle: message(
		'agentConversationComposer.compact.whenIdle',
		'Why the typed command to compact cannot run now: the Agent works, and compacts only between turns.',
	),
	contextChip: message(
		'agentConversationComposer.usage.contextChip',
		"Button shown once the Agent's context is 70% full; share is how full.",
	),
	contextNearlyFull: message(
		'agentConversationComposer.usage.nearlyFull',
		'In the usage details once the context is 90% full.',
	),
	controlCustom: message(
		'agentConversationComposer.control.custom',
		"A setting's value when the Agent reports one outside its list without a name Orchbee knows, such as permissions set up by hand.",
	),
	controlFailed: message(
		'agentConversationComposer.control.failed',
		'Shown when the Agent did not change a setting; value is the value the person chose.',
	),
	controlInTerminal: message(
		'agentConversationComposer.control.inTerminal',
		"The one item of a setting's menu when the Agent gives no list of values: it opens the Agent's own picker in its terminal.",
	),
	controlLabel: message(
		'agentConversationComposer.control.label',
		"Accessible name of the button that shows one of the Agent's settings and opens its choices.",
	),
	controlLocked: message(
		'agentConversationComposer.control.locked',
		"In a setting's menu while the Agent works and the setting cannot change.",
	),
	controlMore: message(
		'agentConversationComposer.control.more',
		'Button that holds the settings there is no room to show beside the input box.',
	),
	controlMoreInTerminal: message(
		'agentConversationComposer.control.moreInTerminal',
		"The last item of a setting's list where the Agent's terminal shows only some of its values: it opens the Agent's own picker in its terminal for the rest.",
	),
	controlOriginal: message(
		'agentConversationComposer.control.original',
		"After a value's translated name, the name the Agent gives it.",
	),
	controlStopped: message(
		'agentConversationComposer.control.stopped',
		'Shown when changing a setting stopped partway: value is the value the person chose, stopped the one the Agent is at now.',
	),
	controlStoppedFreer: message(
		'agentConversationComposer.control.stoppedFreer',
		'As control.stopped, where the Agent asks the person less in the mode it stopped at than before.',
	),
	controlSwitching: message(
		'agentConversationComposer.control.switching',
		"On a setting's button once the person chose a value, until the Agent reports it.",
	),
	dealWithAbove: message(
		'agentConversationComposer.dealWithAbove',
		'Why the message cannot be sent, or a setting cannot change: the Agent waits on a step that shows above the input box.',
	),
	deliveryAfterTurn: message(
		'agentConversationComposer.queue.afterTurn',
		'How a queued message reaches the Agent: once its turn ends.',
	),
	deliveryIntoTurn: message(
		'agentConversationComposer.queue.intoTurn',
		'How a queued message reaches the Agent: during its turn, at its next step.',
	),
	disabledDisconnected: message(
		'agentConversationComposer.disabled.disconnected',
		'Why nothing can be sent: Orchbee lost its connection to the Agent.',
	),
	disabledEnded: message(
		'agentConversationComposer.disabled.ended',
		"Why nothing can be sent: the Agent's program has exited.",
	),
	disabledReplay: message(
		'agentConversationComposer.disabled.replay',
		'Why nothing can be sent: the conversation shows a record or a replay of one, not a running Agent.',
	),
	disabledSubagent: message(
		'agentConversationComposer.disabled.subagent',
		"Why nothing can be sent in a subagent's conversation: the subagent takes messages only from the main Agent that started it.",
	),
	dismiss: message(
		'agentConversationComposer.dismiss',
		'Accessible name of the button that closes a note above the input box.',
	),
	dividerEffort: message(
		'agentConversationComposer.divider.effort',
		"Line between turns where the Agent's reasoning effort changed; value is the new effort.",
	),
	dividerJoin: message(
		'agentConversationComposer.divider.join',
		'Joins two settings that changed at once on one line between turns.',
	),
	dividerMode: message(
		'agentConversationComposer.divider.mode',
		"Line between turns where one of the Agent's modes changed; value is the new mode.",
	),
	dividerModel: message(
		'agentConversationComposer.divider.model',
		"Line between turns where the Agent's model changed; value is the new model's name.",
	),
	effortHigh: message('agentConversationComposer.effort.high', 'Reasoning effort value high.'),
	effortLow: message('agentConversationComposer.effort.low', 'Reasoning effort value low.'),
	effortMax: message(
		'agentConversationComposer.effort.max',
		'Reasoning effort value max, the highest.',
	),
	effortMedium: message(
		'agentConversationComposer.effort.medium',
		'Reasoning effort value medium.',
	),
	effortXhigh: message(
		'agentConversationComposer.effort.xhigh',
		'Reasoning effort value xhigh, above high.',
	),
	groupCollaboration: message(
		'agentConversationComposer.control.collaboration',
		"Name of the Agent's group of modes that decide whether it plans first.",
	),
	groupEffort: message(
		'agentConversationComposer.control.effort',
		"Name of the Agent's reasoning effort setting.",
	),
	groupMode: message(
		'agentConversationComposer.control.mode',
		"Name of one of the Agent's modes where it gives the group no name.",
	),
	groupModel: message(
		'agentConversationComposer.control.model',
		"Name of the Agent's model setting.",
	),
	groupPermissions: message(
		'agentConversationComposer.control.permissions',
		"Name of the Agent's group of modes that decide what it asks before doing.",
	),
	inputLabel: message(
		'agentConversationComposer.input.label',
		"Accessible name of the conversation's input box; agent is the Agent's name, such as Claude Code.",
	),
	modeAcceptEdits: message(
		'agentConversationComposer.mode.acceptEdits',
		"The Agent's mode that edits files without asking.",
	),
	modeAcceptEditsDescription: message(
		'agentConversationComposer.mode.acceptEditsDescription',
		'What the Agent does in the mode that edits files without asking.',
	),
	modeAcceptEditsRestDescription: message(
		'agentConversationComposer.mode.acceptEditsRestDescription',
		"What Antigravity does in the mode that edits files without asking; agent is the Agent's name.",
	),
	modeAsksNothing: message(
		'agentConversationComposer.mode.asksNothing',
		'What the Agent does in a mode that asks nothing before acting.',
	),
	modeAuto: message(
		'agentConversationComposer.mode.auto',
		"The Agent's mode that decides for itself what to ask.",
	),
	modeAutoDescription: message(
		'agentConversationComposer.mode.autoDescription',
		'What Claude Code does in its auto mode.',
	),
	modeBypassPermissions: message(
		'agentConversationComposer.mode.bypassPermissions',
		"Claude Code's mode that asks nothing.",
	),
	modeDefault: message(
		'agentConversationComposer.mode.default',
		"The Agent's default permission or collaboration mode.",
	),
	modeDefaultDescription: message(
		'agentConversationComposer.mode.defaultDescription',
		'What the Agent does in its default permission mode.',
	),
	modeDefaultOwnDescription: message(
		'agentConversationComposer.mode.defaultOwnDescription',
		"What Antigravity does in its default mode, where its own permission setting decides what it asks; agent is the Agent's name.",
	),
	modeFullAccess: message(
		'agentConversationComposer.mode.fullAccess',
		"Codex's permission mode that asks nothing and has no sandbox.",
	),
	modeFullAccessDescription: message(
		'agentConversationComposer.mode.fullAccessDescription',
		'What Codex does in its full-access permission mode.',
	),
	modeNotOffered: message(
		'agentConversationComposer.mode.notOffered',
		"Why a mode cannot be chosen: the Agent leaves it out on this computer; agent is the Agent's name. Follows the note that a mode did not change, or stands under the mode in the menu.",
	),
	modePlan: message(
		'agentConversationComposer.mode.plan',
		"The Agent's mode that only investigates and plans.",
	),
	modePlanDescription: message(
		'agentConversationComposer.mode.planDescription',
		'What the Agent does in its plan mode.',
	),
	modeReadOnly: message(
		'agentConversationComposer.mode.readOnly',
		"Codex's permission mode that can only look.",
	),
	modeReadOnlyDescription: message(
		'agentConversationComposer.mode.readOnlyDescription',
		'What Codex does in its read-only permission mode.',
	),
	modeSandboxAutoDescription: message(
		'agentConversationComposer.mode.sandboxAutoDescription',
		'What Antigravity does in its auto mode.',
	),
	modeWorkspaceAutoDescription: message(
		'agentConversationComposer.mode.workspaceAutoDescription',
		'What Codex does in its Auto permission mode.',
	),
	modelListClose: message(
		'agentConversationComposer.modelList.close',
		"Button beside modelList.openElsewhere that closes the Agent's list of models in its terminal.",
	),
	modelListCloseFailed: message(
		'agentConversationComposer.modelList.closeFailed',
		"Shown when the Agent's list of models stayed open in its terminal; a reason may follow.",
	),
	modelListOpenElsewhere: message(
		'agentConversationComposer.modelList.openElsewhere',
		"Above the input box while the Agent's own list of models is open in its terminal though it was not opened from this conversation; agent is the Agent's name.",
	),
	modelListOpenFailed: message(
		'agentConversationComposer.modelList.openFailed',
		"In the model menu when the Agent's list of models did not open; a reason may follow.",
	),
	modelListOpening: message(
		'agentConversationComposer.modelList.opening',
		"In the model menu while the Agent's list of models opens.",
	),
	notSent: message(
		'agentConversationComposer.notSent',
		'Shown when the Agent said a message did not arrive, whose text and files are back in the input box.',
	),
	optionAfterTurn: message(
		'agentConversationComposer.option.afterTurn',
		"Under a value in a setting's menu that can be chosen only once the Agent's turn ends.",
	),
	optionFromNextMessage: message(
		'agentConversationComposer.option.fromNextMessage',
		"Under a value in a setting's menu while the Agent works: chosen now, it counts only from the person's next message.",
	),
	otherWays: message(
		'agentConversationComposer.send.otherWays',
		'Accessible name of the arrow beside the send button that lists the other ways to send while the Agent works.',
	),
	placeholderAfterTurn: message(
		'agentConversationComposer.placeholder.afterTurn',
		'What the empty input box shows while the Agent works, when Enter queues the message until the turn ends.',
	),
	placeholderIdle: message(
		'agentConversationComposer.placeholder.idle',
		"What the empty input box shows while the Agent is idle, which says what Enter does; agent is the Agent's name.",
	),
	placeholderIntoTurn: message(
		'agentConversationComposer.placeholder.intoTurn',
		'What the empty input box shows while the Agent works, when Enter shows the message to it during the turn.',
	),
	placeholderStopAndSend: message(
		'agentConversationComposer.placeholder.stopAndSend',
		'What the empty input box shows while the Agent works, when Enter stops it and then sends the message.',
	),
	putBack: message(
		'agentConversationComposer.putBack',
		'Button under a message not confirmed as sent that takes it out of the conversation and back into the input box.',
	),
	queueEdit: message(
		'agentConversationComposer.queue.edit',
		'Button that takes a queued message back into the input box to edit it.',
	),
	queueEditBlocked: message(
		'agentConversationComposer.queue.editBlocked',
		'Why a queued message cannot be edited: the input box holds text already.',
	),
	queueEditFailed: message(
		'agentConversationComposer.queue.editFailed',
		'Shown when the Agent did not give a queued message back to edit.',
	),
	queueLabel: message(
		'agentConversationComposer.queue.label',
		'Accessible name of the list of messages waiting for the Agent to take them.',
	),
	queueRemove: message(
		'agentConversationComposer.queue.remove',
		'Button that removes a queued message.',
	),
	queueRemoveFailed: message(
		'agentConversationComposer.queue.removeFailed',
		'Shown when the Agent did not remove a queued message.',
	),
	queueRemoving: message(
		'agentConversationComposer.queue.removing',
		'On a queued message once the person pressed Remove, until the Agent confirms.',
	),
	queueSendNow: message(
		'agentConversationComposer.queue.sendNow',
		'Button that sends a queued message without waiting.',
	),
	queueSendNowFailed: message(
		'agentConversationComposer.queue.sendNowFailed',
		'Shown when the Agent did not send a queued message at once.',
	),
	queueSummary: message(
		'agentConversationComposer.queue.summary',
		'Button that shows or hides the messages waiting for the Agent to take them.',
	),
	queueTaking: message(
		'agentConversationComposer.queue.taking',
		'On a queued message once the person pressed Edit, until the Agent gives it back.',
	),
	queuedInstead: message(
		'agentConversationComposer.queuedInstead',
		'Shown when a message the person sent into the turn under way could not go now, and waits in the queue until the turn ends.',
	),
	quotaChip: message(
		'agentConversationComposer.usage.quotaChip',
		"Button shown when the Agent reports the person's usage limit nearly reached; time is when it resets.",
	),
	quotaChipNoReset: message(
		'agentConversationComposer.usage.quotaChipNoReset',
		"Button shown when the Agent reports the person's usage limit nearly reached, without saying when it resets.",
	),
	refusedAgentGone: message(
		'agentConversationComposer.refused.agentGone',
		"Why Orchbee did not do what the person asked in the Agent's terminal: the Agent's program exited.",
	),
	refusedBusy: message(
		'agentConversationComposer.refused.busy',
		"Why Orchbee did not do what the person asked in the Agent's terminal: it was still doing an earlier request there.",
	),
	refusedDraftPresent: message(
		'agentConversationComposer.refused.draftPresent',
		"Why Orchbee did not do what the person asked in the Agent's terminal: the Agent's own input box holds unsent text, which Orchbee never types over.",
	),
	refusedNoEffect: message(
		'agentConversationComposer.refused.noEffect',
		"Why Orchbee did not finish what the person asked in the Agent's terminal: a key it typed showed no effect.",
	),
	refusedNotDelivered: message(
		'agentConversationComposer.refused.notDelivered',
		"Why Orchbee did not do what the person asked in the Agent's terminal: its keys did not reach the terminal.",
	),
	refusedPersonTyped: message(
		'agentConversationComposer.refused.personTyped',
		"Why Orchbee did not finish what the person asked in the Agent's terminal: someone typed there meanwhile.",
	),
	refusedStateChanged: message(
		'agentConversationComposer.refused.stateChanged',
		"Why Orchbee did not do what the person asked in the Agent's terminal: the screen no longer showed what the person decided on.",
	),
	refusedStopQueued: message(
		'agentConversationComposer.refused.stopQueued',
		'Why Orchbee did not stop the Agent: with a message in its queue, the Agent offers no key to stop its turn.',
	),
	refusedTerminalChanged: message(
		'agentConversationComposer.refused.terminalChanged',
		"Why Orchbee did not do what the person asked in the Agent's terminal: the Panel now holds another terminal, or none.",
	),
	refusedTooLong: message(
		'agentConversationComposer.refused.tooLong',
		"Why a message was not sent through the Agent's terminal: it is longer than Orchbee types there.",
	),
	refusedTurnRunning: message(
		'agentConversationComposer.refused.turnRunning',
		"Why Orchbee did not do what the person asked in the Agent's terminal: the Agent, or a subagent it started, is still working.",
	),
	refusedUnknownScreen: message(
		'agentConversationComposer.refused.unknownScreen',
		"Why Orchbee did not do what the person asked in the Agent's terminal: it cannot read what the terminal shows, which then shows in the conversation.",
	),
	refusedUnreachable: message(
		'agentConversationComposer.refused.unreachable',
		"Why Orchbee did not do what the person asked in the Agent's terminal: the request did not reach the Session.",
	),
	refusedUnsendable: message(
		'agentConversationComposer.refused.unsendable',
		"Why a message was not sent through the Agent's terminal: it holds control characters Orchbee does not type.",
	),
	refusedUnsupported: message(
		'agentConversationComposer.refused.unsupported',
		"Why Orchbee did not do what the person asked in the Agent's terminal: the Agent takes it only from the person typing there.",
	),
	send: message(
		'agentConversationComposer.send',
		'Button that sends the message to an idle Agent.',
	),
	sendAfterTurn: message(
		'agentConversationComposer.send.afterTurn',
		"Button or menu item that queues the message until the Agent's turn ends.",
	),
	sendIntoTurn: message(
		'agentConversationComposer.send.intoTurn',
		'Button or menu item that shows the message to the Agent during its turn.',
	),
	sendStopAndSend: message(
		'agentConversationComposer.send.stopAndSend',
		"Button or menu item that stops the Agent's turn and then sends the message.",
	),
	sending: message(
		'agentConversationComposer.sending',
		'Under a message the person sent, until the Agent confirms taking it.',
	),
	shortcutFocusRequest: message(
		'agentConversationComposer.shortcut.focusRequest',
		'Name of the keyboard shortcut that moves focus to what the Agent asks of the person.',
	),
	shortcutStop: message(
		'agentConversationComposer.shortcut.stop',
		"Name of the keyboard shortcut that stops the Agent's turn.",
	),
	stop: message('agentConversationComposer.stop', "Button that stops the Agent's turn."),
	stopFailed: message(
		'agentConversationComposer.stop.failed',
		'Shown when the Agent said it could not stop.',
	),
	stopNoResponse: message(
		'agentConversationComposer.stop.noResponse',
		'Shown when the Agent did not confirm stopping within 10 seconds of the person pressing Stop.',
	),
	stoppedQueue: message(
		'agentConversationComposer.stop.queueKept',
		"Shown once the Agent stopped at the person's word while messages still wait in its queue, which are not sent by themselves.",
	),
	stopping: message(
		'agentConversationComposer.stopping',
		'What a stop button shows once pressed, until the Agent confirms it stopped.',
	),
	suggestionCommands: message(
		'agentConversationComposer.suggestion.commands',
		"Accessible name of the list of the Agent's commands after the person typed /.",
	),
	suggestionFiles: message(
		'agentConversationComposer.suggestion.files',
		'Accessible name of the list of files to mention after the person typed @.',
	),
	suggestionLooking: message(
		'agentConversationComposer.suggestion.looking',
		'In the list of files or commands while none has arrived yet.',
	),
	suggestionMore: message(
		'agentConversationComposer.suggestion.more',
		'At the end of the list of files or commands while more may still arrive.',
	),
	suggestionNoCommands: message(
		'agentConversationComposer.suggestion.noCommands',
		'In the list of commands when none matches what was typed after /.',
	),
	suggestionNoFiles: message(
		'agentConversationComposer.suggestion.noFiles',
		'In the list of files to mention when none matches what was typed after @.',
	),
	switchToTerminal: message(
		'agentConversationComposer.switchToTerminal',
		"Button that brings the Agent's terminal to the front, for what only it can do.",
	),
	terminalFailed: message(
		'agentConversationComposer.terminalFailed',
		"Shown when the Agent's terminal could not be brought to the front.",
	),
	tryAgain: message(
		'agentConversationComposer.tryAgain',
		'Button that does again what did not work, such as stopping the Agent or reading a file.',
	),
	typeHere: message(
		'agentConversationComposer.typeHere',
		"Button that opens the Agent's terminal inside the conversation, to type in.",
	),
	unsure: message(
		'agentConversationComposer.unsure',
		'Under a message the person sent when the Agent has not confirmed taking it within 10 seconds, so it may or may not have arrived.',
	),
	usageContext: message(
		'agentConversationComposer.usage.context',
		"In the usage details: how much of the Agent's context is in use.",
	),
	usageCost: message(
		'agentConversationComposer.usage.cost',
		'In the usage details: what the conversation cost.',
	),
	usageDuration: message(
		'agentConversationComposer.usage.duration',
		'In the usage details: how long the conversation has run.',
	),
	usageLabel: message(
		'agentConversationComposer.usage.label',
		"Accessible name of the details of the Agent's context and usage.",
	),
	waitForTurn: message(
		'agentConversationComposer.waitForTurn',
		'Why the message cannot be sent: the Agent takes no message until its turn ends.',
	),
	waitingInTerminal: message(
		'agentConversationComposer.waitingInTerminal',
		'Why the message cannot be sent: the Agent waits on something only its terminal shows.',
	),
	withReason: message(
		'agentConversationComposer.withReason',
		'A note followed by the reason the Agent gave, in its own words.',
	),
});
