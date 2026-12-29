export { SourceControl } from './SourceControl';
export { scmActionInput } from './actions/scmActionInput';
export { ScmBlame } from './components/scm-blame/ScmBlame';
export { SCM_INCOMING_MARKS } from './constants/scm-incoming-marks';
export { SCM_STATUS_MESSAGES } from './constants/scm-status-messages';
export { scmBranchName, scmRefName } from './model/scm-git-names';
export { scmRepositoryKind, scmRepositoryParents } from './model/scm-repository-parents';
export type { ScmPlacedRepository, ScmRepositoryKind } from './model/scm-repository-parents';
export { scmChangedFiles } from './model/scmChangedFiles';
export { scmPathDecorationsOf } from './model/scm-session-decorations';
export type { ScmStatusColor } from './model/scm-resource';
export type { ScmFileDecoration } from './model/scmFileDecorations';
export { scmOverlayChanges } from './model/scmOverlayChanges';
export type { ScmPathDecoration, ScmPathDecorations } from './model/ScmPathDecorations';
export type { SourceControlPlace } from './model/SourceControlPlace';
export { SourceControlPlaces } from './model/SourceControlPlaces';
export { useGitClientFocus } from './hooks/useGitClientFocus';
export { useScmPathDecorations } from './hooks/useScmPathDecorations';
export { useScmTimeline } from './hooks/useScmTimeline';
export { useSourceControlCount } from './hooks/useSourceControlCount';
export { useSourceControlAutofetch } from './hooks/useSourceControlAutofetch';
export { useSourceControlNotices } from './hooks/useSourceControlNotices';
export { useSourceControlPrompts } from './hooks/useSourceControlPrompts';
export { gitRequestId } from './utils/gitRequestId';
export { holdsConflictMarkers } from './utils/holdsConflictMarkers';
export { runWithSessionKept } from './utils/runWithSessionKept';
export { tellGitFailure } from './utils/tellGitFailure';
export type { SourceControlFocus } from './types/source-control-focus';
export type {
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlQuestions,
	SourceControlQuickInput,
	SourceControlTextFiles,
	SourceControlUnsavedFiles,
	SourceControlWorktrees,
} from './types/source-control-ports';
