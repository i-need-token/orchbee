import { agentConversationPreviewMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { RecordLanding } from '../../../../../../agent-conversation-coverage';
import {
	CONVERSATION_FORMS,
	type ConversationForm,
} from '../../../../../../agent-conversation-policy';

const messages = agentConversationPreviewMessages;

/** Where each type of record lands, by the view's component, as the coverage document names them. */
export const LANDING_LABELS = {
	background: messages.landingBackground,
	controls: messages.landingControls,
	details: messages.landingDetails,
	divider: messages.landingDivider,
	duplicate: messages.landingDuplicate,
	error: messages.landingError,
	fold: messages.landingFold,
	header: messages.landingHeader,
	internal: messages.landingInternal,
	later: messages.landingLater,
	message: messages.landingMessage,
	'model-context': messages.landingModelContext,
	notice: messages.landingNotice,
	plan: messages.landingPlan,
	question: messages.landingQuestion,
	step: messages.landingStep,
	subagent: messages.landingSubagent,
	text: messages.landingText,
	thinking: messages.landingThinking,
	trigger: messages.landingTrigger,
	unrecognized: messages.landingUnrecognized,
} as const satisfies Record<RecordLanding, MessageDescriptor>;

export const FORM_LABELS = {
	'changes-many': messages.formChangesMany,
	'details-images': messages.formDetailsImages,
	'details-no-output': messages.formDetailsNoOutput,
	'details-output-cut': messages.formDetailsOutputCut,
	'details-output-file': messages.formDetailsOutputFile,
	'details-sources': messages.formDetailsSources,
	'details-stdin': messages.formDetailsStdin,
	'divider-compaction': messages.formDividerCompaction,
	'divider-rewind': messages.formDividerRewind,
	'divider-settings': messages.formDividerSettings,
	'error-account': messages.formErrorAccount,
	'error-cut-off': messages.formErrorCutOff,
	'error-other': messages.formErrorOther,
	'error-refused': messages.formErrorRefused,
	'error-server': messages.formErrorServer,
	'error-sign-in': messages.formErrorSignIn,
	'error-too-long': messages.formErrorTooLong,
	'error-usage-limit': messages.formErrorUsageLimit,
	'fold-failed': messages.formFoldFailed,
	'fold-interrupted': messages.formFoldInterrupted,
	'fold-longer': messages.formFoldLonger,
	'fold-no-answer': messages.formFoldNoAnswer,
	'fold-truncated': messages.formFoldTruncated,
	'message-command': messages.formMessageCommand,
	'message-files': messages.formMessageFiles,
	'message-images': messages.formMessageImages,
	'message-long': messages.formMessageLong,
	'message-mid-turn': messages.formMessageMidTurn,
	'message-pasted': messages.formMessagePasted,
	'message-shell': messages.formMessageShell,
	'message-task': messages.formMessageTask,
	'notice-auto-allow-stopped': messages.formNoticeAutoAllowStopped,
	'notice-command': messages.formNoticeCommand,
	'notice-goal': messages.formNoticeGoal,
	'notice-hook': messages.formNoticeHook,
	'notice-message': messages.formNoticeMessage,
	'notice-recap': messages.formNoticeRecap,
	'notice-schedule': messages.formNoticeSchedule,
	'notice-subagents-stopped': messages.formNoticeSubagentsStopped,
	'notice-system': messages.formNoticeSystem,
	'notice-task': messages.formNoticeTask,
	'status-background': messages.formStatusBackground,
	'status-blocked': messages.formStatusBlocked,
	'status-declined': messages.formStatusDeclined,
	'status-exit-code': messages.formStatusExitCode,
	'status-exit-explained': messages.formStatusExitExplained,
	'status-failed': messages.formStatusFailed,
	'status-failed-reason': messages.formStatusFailedReason,
	'status-interrupted': messages.formStatusInterrupted,
	'status-page-failed': messages.formStatusPageFailed,
	'status-timed-out': messages.formStatusTimedOut,
	'status-unknown': messages.formStatusUnknown,
	'step-background': messages.formStepBackground,
	'step-change': messages.formStepChange,
	'step-created': messages.formStepCreated,
	'step-deleted': messages.formStepDeleted,
	'step-find': messages.formStepFind,
	'step-follow-up': messages.formStepFollowUp,
	'step-generate': messages.formStepGenerate,
	'step-group': messages.formStepGroup,
	'step-image': messages.formStepImage,
	'step-list': messages.formStepList,
	'step-many-files': messages.formStepManyFiles,
	'step-mcp': messages.formStepMcp,
	'step-message': messages.formStepMessage,
	'step-monitor': messages.formStepMonitor,
	'step-moved': messages.formStepMoved,
	'step-multiline-command': messages.formStepMultilineCommand,
	'step-plan': messages.formStepPlan,
	'step-read': messages.formStepRead,
	'step-read-cut': messages.formStepReadCut,
	'step-read-part': messages.formStepReadPart,
	'step-run': messages.formStepRun,
	'step-schedule': messages.formStepSchedule,
	'step-search': messages.formStepSearch,
	'step-search-scope': messages.formStepSearchScope,
	'step-skill': messages.formStepSkill,
	'step-stop': messages.formStepStop,
	'step-tool': messages.formStepTool,
	'step-wait': messages.formStepWait,
	'step-web-open': messages.formStepWebOpen,
	'step-web-search': messages.formStepWebSearch,
	'subagent-background': messages.formSubagentBackground,
	'subagent-conversation': messages.formSubagentConversation,
	'subagent-failed': messages.formSubagentFailed,
	'subagent-finished': messages.formSubagentFinished,
	'subagent-group': messages.formSubagentGroup,
	'subagent-idle': messages.formSubagentIdle,
	'subagent-model': messages.formSubagentModel,
	'subagent-running': messages.formSubagentRunning,
	'subagent-starting': messages.formSubagentStarting,
	'subagent-stopped': messages.formSubagentStopped,
	'subagent-type': messages.formSubagentType,
	'subagent-unknown': messages.formSubagentUnknown,
	'subagent-waiting': messages.formSubagentWaiting,
	'text-long-answer': messages.formTextLongAnswer,
	'text-note': messages.formTextNote,
	'thinking-heading': messages.formThinkingHeading,
	'thinking-only': messages.formThinkingOnly,
	'thinking-words': messages.formThinkingWords,
	'trigger-background': messages.formTriggerBackground,
	'trigger-message': messages.formTriggerMessage,
	'trigger-other': messages.formTriggerOther,
	'trigger-schedule': messages.formTriggerSchedule,
	'trigger-subagent': messages.formTriggerSubagent,
	unrecognized: messages.formUnrecognized,
} as const satisfies Record<ConversationForm, MessageDescriptor>;

/** The component each form belongs to, by the first word of its name. */
const PREFIX_LANDINGS: Readonly<Record<string, RecordLanding>> = {
	changes: 'fold',
	details: 'details',
	divider: 'divider',
	error: 'error',
	fold: 'fold',
	message: 'message',
	notice: 'notice',
	status: 'step',
	step: 'step',
	subagent: 'subagent',
	text: 'text',
	thinking: 'thinking',
	trigger: 'trigger',
	unrecognized: 'unrecognized',
};

const ORDER = new Map<ConversationForm, number>(
	CONVERSATION_FORMS.map((form, index) => [form, index]),
);

function landingOf(form: ConversationForm): RecordLanding {
	return PREFIX_LANDINGS[form.split('-')[0] ?? form] ?? 'unrecognized';
}

/** Forms gathered under the component each belongs to, both in the order the view's forms are listed. */
export function formGroups<Form extends { readonly form: ConversationForm }>(
	forms: readonly Form[],
): { readonly landing: RecordLanding; readonly forms: readonly Form[] }[] {
	const groups = new Map<RecordLanding, Form[]>();
	const sorted = [...forms].sort(
		(one, other) => (ORDER.get(one.form) ?? 0) - (ORDER.get(other.form) ?? 0),
	);
	for (const form of sorted) {
		const landing = landingOf(form.form);
		const group = groups.get(landing);
		if (group === undefined) groups.set(landing, [form]);
		else group.push(form);
	}
	return [...groups].map(([landing, members]) => ({ forms: members, landing }));
}
