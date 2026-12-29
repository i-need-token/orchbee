export type { IntlShape, MessageDescriptor } from 'react-intl';

export {
	agentConversationMessages,
	agentConversationComposerMessages,
	agentConversationNavigationMessages,
	agentConversationPageMessages,
	agentConversationPreviewMessages,
	agentConversationRequestsMessages,
	agentObservationMessages,
	agentStartMessages,
	applicationRoutingMessages,
	codeEditorMessages,
	desktopDiagnosticsMessages,
	desktopMenuMessages,
	desktopSecureKeyboardEntryMessages,
	desktopTrayMessages,
	desktopWindowMessages,
	fileBarMessages,
	fileExplorerMessages,
	fileOverlayMessages,
	fileSearchMessages,
	fileTimelineMessages,
	gitGraphMessages,
	gitGraphOperationsMessages,
	keyboardShortcutMessages,
	markdownPreviewMessages,
	navigationIconMessages,
	navigationIconSymbolMessages,
	processesPageMessages,
	projectedTerminalMessages,
	releaseNotesMessages,
	sessionConnectionMessages,
	sessionSwitcherMessages,
	sourceControlMessages,
	sessionPathRefusalMessages,
	terminalSettingsMessages,
	usagePageMessages,
	webPageMessages,
	workbenchMessages,
	workbenchTabMessages,
} from './descriptors';

export { getOrchbeeTextDirection, ORCHBEE_LOCALES, resolveOrchbeeLocale } from './locale';
export type { OrchbeeLocale } from './locale';
export { zhCNMonacoMessageOverrides } from './locales';
export { OrchbeeI18nProvider } from './orchbee-i18n-provider';

export {
	createOrchbeeIntl,
	hasOrchbeeCatalog,
	registerOrchbeeCatalogs,
	useOrchbeeIntl,
} from './runtime';
export type { OrchbeeCatalog } from './runtime';
export { websiteShellMessages, websiteHomeMessages, websiteDemoMessages } from './descriptors';
