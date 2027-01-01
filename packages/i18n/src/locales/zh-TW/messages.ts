import { zhTWWebsiteShellMessages } from './website-shell';
import { zhTWWebsiteHomeMessages } from './website-home';
import { zhTWWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
import { zhTWAgentConversationMessages } from './agent-conversation';
import { zhTWAgentConversationComposerMessages } from './agent-conversation-composer';
import { zhTWAgentConversationNavigationMessages } from './agent-conversation-navigation';
import { zhTWAgentConversationPageMessages } from './agent-conversation-page';
import { zhTWAgentConversationRequestsMessages } from './agent-conversation-requests';
import { zhTWNavigationIconMessages } from './navigation-icon';
import { zhTWReleaseNotesMessages } from './release-notes';
import { zhTWUsagePageMessages } from './usage-page';
import { zhTWAgentObservationMessages } from './agent-observation';
import { zhTWAgentStartMessages } from './agent-start';
import { zhTWApplicationRoutingMessages } from './application-routing';
import { zhTWCodeEditorMessages } from './code-editor';

import { zhTWDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { zhTWDesktopMenuMessages } from './desktop-menu';
import { zhTWDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { zhTWDesktopTrayMessages } from './desktop-tray';

import { zhTWDesktopWindowMessages } from './desktop-window';
import { zhTWFileBarMessages } from './file-bar';
import { zhTWFileExplorerMessages } from './file-explorer';
import { zhTWFileOverlayMessages } from './file-overlay';
import { zhTWFileSearchMessages } from './file-search';
import { zhTWFileTimelineMessages } from './file-timeline';
import { zhTWGitGraphMessages } from './git-graph';
import { zhTWGitGraphOperationsMessages } from './git-graph-operations';
import { zhTWKeyboardShortcutMessages } from './keyboard-shortcuts';
import { zhTWMarkdownPreviewMessages } from './markdown-preview';
import { zhTWProcessesPageMessages } from './processes-page';
import { zhTWProjectedTerminalMessages } from './projected-terminal';
import { zhTWSessionConnectionMessages } from './session-connection';
import { zhTWSessionSwitcherMessages } from './session-switcher';
import { zhTWSourceControlMessages } from './source-control';

import { zhTWTerminalSettingsMessages } from './terminal-settings';
import { zhTWWebPagesMessages } from './web-pages';
import { zhTWWorkbenchMessages } from './workbench';

export const zhTWMessages = {
	...zhTWUsagePageMessages,
	...zhTWReleaseNotesMessages,
	...zhTWNavigationIconMessages,
	...zhTWAgentConversationRequestsMessages,
	...zhTWAgentConversationPageMessages,
	...zhTWAgentConversationNavigationMessages,
	...zhTWAgentConversationComposerMessages,
	...zhTWAgentConversationMessages,
	...zhTWWebsiteShellMessages,
	...zhTWWebsiteHomeMessages,
	...zhTWWebsiteDemoMessages,
	...zhTWAgentObservationMessages,
	...zhTWAgentStartMessages,
	...zhTWApplicationRoutingMessages,
	...zhTWCodeEditorMessages,

	...zhTWDesktopDiagnosticsMessages,
	...zhTWDesktopMenuMessages,
	...zhTWDesktopSecureKeyboardEntryMessages,
	...zhTWDesktopTrayMessages,

	...zhTWDesktopWindowMessages,
	...zhTWFileBarMessages,
	...zhTWFileExplorerMessages,
	...zhTWFileOverlayMessages,
	...zhTWFileSearchMessages,
	...zhTWFileTimelineMessages,
	...zhTWGitGraphMessages,
	...zhTWGitGraphOperationsMessages,
	...zhTWKeyboardShortcutMessages,
	...zhTWMarkdownPreviewMessages,
	...zhTWProcessesPageMessages,
	...zhTWProjectedTerminalMessages,
	...zhTWSessionConnectionMessages,
	...zhTWSessionSwitcherMessages,
	...zhTWSourceControlMessages,

	...zhTWTerminalSettingsMessages,
	...zhTWWebPagesMessages,
	...zhTWWorkbenchMessages,
} as const satisfies Readonly<Partial<Record<OrchbeeMessageId, string>>>;
