import { enUSWebsiteShellMessages } from './website-shell';
import { enUSWebsiteHomeMessages } from './website-home';
import { enUSWebsiteTerminalMessages } from './website-terminal';
import { enUSWebsiteDesktopMessages } from './website-desktop';
import { enUSWebsiteCliMessages } from './website-cli';
import { enUSWebsiteProductMessages } from './website-product';
import { enUSWebsiteDemoMessages } from './website-demo';
import { enUSApplicationRoutingMessages } from './application-routing';
import { enUSAgentObservationMessages } from './agent-observation';
import { enUSAgentStartMessages } from './agent-start';
import { enUSCodeEditorMessages } from './code-editor';

import { enUSDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { enUSDesktopMenuMessages } from './desktop-menu';
import { enUSDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { enUSDesktopTrayMessages } from './desktop-tray';

import { enUSDesktopWindowMessages } from './desktop-window';
import { enUSFileBarMessages } from './file-bar';
import { enUSFileExplorerMessages } from './file-explorer';
import { enUSFileOverlayMessages } from './file-overlay';
import { enUSFileSearchMessages } from './file-search';
import { enUSFileTimelineMessages } from './file-timeline';
import { enUSKeyboardShortcutMessages } from './keyboard-shortcuts';
import { enUSMarkdownPreviewMessages } from './markdown-preview';
import { enUSProjectedTerminalMessages } from './projected-terminal';
import { enUSSessionConnectionMessages } from './session-connection';
import { enUSSessionSwitcherMessages } from './session-switcher';
import { enUSSourceControlMessages } from './source-control';

import { enUSTerminalSettingsMessages } from './terminal-settings';
import { enUSWorkbenchMessages } from './workbench';

export const enUSMessages = {
	...enUSWebsiteShellMessages,
	...enUSWebsiteHomeMessages,
	...enUSWebsiteTerminalMessages,
	...enUSWebsiteDesktopMessages,
	...enUSWebsiteCliMessages,
	...enUSWebsiteProductMessages,
	...enUSWebsiteDemoMessages,
	...enUSApplicationRoutingMessages,
	...enUSAgentObservationMessages,
	...enUSAgentStartMessages,
	...enUSCodeEditorMessages,

	...enUSDesktopDiagnosticsMessages,
	...enUSDesktopMenuMessages,
	...enUSDesktopSecureKeyboardEntryMessages,
	...enUSDesktopTrayMessages,

	...enUSDesktopWindowMessages,
	...enUSFileBarMessages,
	...enUSFileExplorerMessages,
	...enUSFileOverlayMessages,
	...enUSFileSearchMessages,
	...enUSFileTimelineMessages,
	...enUSKeyboardShortcutMessages,
	...enUSMarkdownPreviewMessages,
	...enUSProjectedTerminalMessages,
	...enUSSessionConnectionMessages,
	...enUSSessionSwitcherMessages,
	...enUSSourceControlMessages,

	...enUSTerminalSettingsMessages,
	...enUSWorkbenchMessages,
} as const;

export type OrchbeeMessageId = keyof typeof enUSMessages;
