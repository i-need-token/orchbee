export {
	DESKTOP_SERVER_CONNECTION_IPC_CHANNEL,
	DESKTOP_SERVER_CONNECTION_PORT_ROLES,
	DESKTOP_SERVER_CONNECTION_REQUEST_IPC_CHANNEL,
	DESKTOP_SERVER_CONNECTION_WINDOW_MESSAGE,
	DESKTOP_SERVER_CONNECTION_WINDOW_REQUEST,
	DESKTOP_SESSION_REJOIN_MILLISECONDS,
	DesktopBlockingProcessSchema,
	DesktopPathRefusalCauseSchema,
	DesktopServerConnectionDocumentSchema,
	DesktopServerConnectionReadSchema,
	DesktopServerConnectionReplySchema,
	DesktopServerConnectionWindowMessageSchema,
	DesktopServerConnectionWindowRequestSchema,
	DesktopSystemErrorKindSchema,
	type DesktopInstalledShell,
	type DesktopServerConnectionBootstrap,
	type DesktopServerConnectionPortRole,
	type DesktopServerConnectionRead,
	type DesktopServerConnectionReply,
	type DesktopSessionRefusal,
} from './desktop-server-connection-contract';

export {
	DesktopBackgroundStatusMainMessageSchema,
	DesktopBackgroundStatusRendererMessageSchema,
} from './desktop-background-status-contract';
export type {
	DesktopBackgroundAgentTarget,
	DesktopBackgroundStatusMainMessage,
	DesktopBackgroundStatusRendererMessage,
	DesktopBackgroundStatusSummary,
	DesktopSessionStopAnswer,
} from './desktop-background-status-contract';

export {
	DESKTOP_FILE_DROP_WINDOW_MESSAGE,
	DesktopFileDropWindowMessageSchema,
} from './desktop-file-drop-contract';

export {
	DESKTOP_HELD_EDITS_MAXIMUM_LENGTH,
	DESKTOP_OPENED_FILES_MAXIMUM,
	DesktopFileHostMainMessageSchema,
	DesktopFileHostRendererMessageSchema,
	type DesktopDownloadFailure,
	type DesktopDownloadStep,
	type DesktopFileHostMainMessage,
	type DesktopFileHostRendererMessage,
	type DesktopFrameKey,
	type DesktopOpenedFile,
} from './desktop-file-host-contract';

export {
	DesktopNotificationClaimMainMessageSchema,
	DesktopNotificationClaimRendererMessageSchema,
} from './desktop-notification-claim-contract';
export type {
	DesktopNotificationClaimMainMessage,
	DesktopNotificationClaimRendererMessage,
} from './desktop-notification-claim-contract';

export {
	DesktopStarHintMainMessageSchema,
	DesktopStarHintRendererMessageSchema,
	type DesktopStarHintMainMessage,
	type DesktopStarHintRendererMessage,
} from './desktop-star-hint-contract';

export {
	DESKTOP_WEB_PAGE_DIALOG_TEXT_LENGTH,
	DesktopWebPageFileUrlSchema,
	DesktopWebPagesMainMessageSchema,
	DesktopWebPagesRendererMessageSchema,
	opensDesktopWebPageFileOutside,
	type DesktopWebPagesMainMessage,
	type DesktopWebPagesRendererMessage,
} from './desktop-web-pages-contract';

export {
	DESKTOP_WINDOW_CAPTION_IPC_CHANNEL,
	DESKTOP_WINDOW_CAPTION_WINDOW_MESSAGE,
	DesktopWindowCaptionColorSchema,
	DesktopWindowCaptionWindowMessageSchema,
} from './desktop-window-caption-contract';

export {
	DESKTOP_WINDOW_LANGUAGE_IPC_CHANNEL,
	DESKTOP_WINDOW_LANGUAGE_WINDOW_MESSAGE,
	DesktopWindowLanguageSchema,
	DesktopWindowLanguageWindowMessageSchema,
} from './desktop-window-language-contract';

export {
	DESKTOP_WINDOW_FAULT_IPC_CHANNEL,
	DESKTOP_WINDOW_FAULT_WINDOW_MESSAGE,
	DesktopWindowFaultErrorClassSchema,
	DesktopWindowFaultSiteSchema,
	DesktopWindowFaultWindowMessageSchema,
	type DesktopWindowFaultErrorClass,
	type DesktopWindowFaultSite,
} from './desktop-window-fault-contract';

export {
	DESKTOP_WINDOW_RESIZE_LOOP_IPC_CHANNEL,
	DESKTOP_WINDOW_RESIZE_LOOP_WINDOW_MESSAGE,
	DesktopWindowPartSchema,
	DesktopWindowResizeLoopSchema,
	DesktopWindowResizeLoopWindowMessageSchema,
	type DesktopWindowPart,
	type DesktopWindowResizeLoop,
} from './desktop-window-resize-loop-contract';

export {
	DESKTOP_RELEASE_NOTES_MAXIMUM_BYTES,
	DesktopRelaunchPlaceSchema,
	DesktopWindowUpdateMainMessageSchema,
	DesktopWindowUpdateRendererMessageSchema,
} from './desktop-window-update-contract';
export type {
	DesktopOlderSessionStop,
	DesktopRelaunchPlace,
	DesktopSessionUpdateState,
	DesktopUpdateDownloadResult,
	DesktopUpdateProgress,
	DesktopUpdateWait,
	DesktopWindowUpdateMainMessage,
	DesktopWindowUpdateOffer,
	DesktopWindowUpdateRendererMessage,
} from './desktop-window-update-contract';

export {
	DesktopNewProjectFolderNameSchema,
	DesktopProjectFolderAcquisitionMainEventSchema,
	DesktopProjectFolderAcquisitionRendererCommandSchema,
	DesktopProjectFolderAcquisitionRequestIdSchema,
	DesktopProjectFolderPathSchema,
} from './desktop-project-folder-acquisition-contract';
export type {
	DesktopProjectFolderAcquisitionFailureCode,
	DesktopProjectFolderAcquisitionRendererCommand,
	DesktopProjectFolderAcquisitionRequestId,
	DesktopProjectFolderAcquisitionResult,
} from './desktop-project-folder-acquisition-contract';

export {
	DesktopSessionNameSchema,
	DesktopSessionRowSchema,
	DesktopSessionsMainMessageSchema,
	DesktopSessionsRendererMessageSchema,
} from './desktop-session-switcher-contract';
export type {
	DesktopSessionRow,
	DesktopSessionsMainMessage,
	DesktopSessionsRendererMessage,
} from './desktop-session-switcher-contract';
