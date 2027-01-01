import { deDEWebsiteShellMessages } from './website-shell';
import { deDEWebsiteHomeMessages } from './website-home';
import { deDEWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
import { deDEAgentConversationMessages } from './agent-conversation';
import { deDEAgentConversationComposerMessages } from './agent-conversation-composer';
import { deDEAgentConversationNavigationMessages } from './agent-conversation-navigation';
import { deDEAgentConversationPageMessages } from './agent-conversation-page';
import { deDEAgentConversationRequestsMessages } from './agent-conversation-requests';
import { deDENavigationIconMessages } from './navigation-icon';
import { deDEReleaseNotesMessages } from './release-notes';
import { deDEUsagePageMessages } from './usage-page';
import { deDEAgentObservationMessages } from './agent-observation';
import { deDEAgentStartMessages } from './agent-start';
import { deDEApplicationRoutingMessages } from './application-routing';
import { deDECodeEditorMessages } from './code-editor';

import { deDEDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { deDEDesktopMenuMessages } from './desktop-menu';
import { deDEDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { deDEDesktopTrayMessages } from './desktop-tray';

import { deDEDesktopWindowMessages } from './desktop-window';
import { deDEFileBarMessages } from './file-bar';
import { deDEFileExplorerMessages } from './file-explorer';
import { deDEFileOverlayMessages } from './file-overlay';
import { deDEFileSearchMessages } from './file-search';
import { deDEFileTimelineMessages } from './file-timeline';
import { deDEGitGraphMessages } from './git-graph';
import { deDEGitGraphOperationsMessages } from './git-graph-operations';
import { deDEKeyboardShortcutMessages } from './keyboard-shortcuts';
import { deDEMarkdownPreviewMessages } from './markdown-preview';
import { deDEProcessesPageMessages } from './processes-page';
import { deDEProjectedTerminalMessages } from './projected-terminal';
import { deDESessionConnectionMessages } from './session-connection';
import { deDESessionSwitcherMessages } from './session-switcher';
import { deDESourceControlMessages } from './source-control';

import { deDETerminalSettingsMessages } from './terminal-settings';
import { deDEWebPagesMessages } from './web-pages';
import { deDEWorkbenchMessages } from './workbench';

export const deDEMessages = {
	...deDEUsagePageMessages,
	...deDEReleaseNotesMessages,
	...deDENavigationIconMessages,
	...deDEAgentConversationRequestsMessages,
	...deDEAgentConversationPageMessages,
	...deDEAgentConversationNavigationMessages,
	...deDEAgentConversationComposerMessages,
	...deDEAgentConversationMessages,
	...deDEWebsiteShellMessages,
	...deDEWebsiteHomeMessages,
	...deDEWebsiteDemoMessages,
	...deDEAgentObservationMessages,
	...deDEAgentStartMessages,
	...deDEApplicationRoutingMessages,
	...deDECodeEditorMessages,

	...deDEDesktopDiagnosticsMessages,
	...deDEDesktopMenuMessages,
	...deDEDesktopSecureKeyboardEntryMessages,
	...deDEDesktopTrayMessages,

	...deDEDesktopWindowMessages,
	...deDEFileBarMessages,
	...deDEFileExplorerMessages,
	...deDEFileOverlayMessages,
	...deDEFileSearchMessages,
	...deDEFileTimelineMessages,
	...deDEGitGraphMessages,
	...deDEGitGraphOperationsMessages,
	...deDEKeyboardShortcutMessages,
	...deDEMarkdownPreviewMessages,
	...deDEProcessesPageMessages,
	...deDEProjectedTerminalMessages,
	...deDESessionConnectionMessages,
	...deDESessionSwitcherMessages,
	...deDESourceControlMessages,

	...deDETerminalSettingsMessages,
	...deDEWebPagesMessages,
	...deDEWorkbenchMessages,
} as const satisfies Readonly<Partial<Record<OrchbeeMessageId, string>>>;
