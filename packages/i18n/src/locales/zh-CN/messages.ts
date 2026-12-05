import { zhCNWebsiteShellMessages } from './website-shell';
import { zhCNWebsiteHomeMessages } from './website-home';
import { zhCNWebsiteTerminalMessages } from './website-terminal';
import { zhCNWebsiteDesktopMessages } from './website-desktop';
import { zhCNWebsiteCliMessages } from './website-cli';
import { zhCNWebsiteProductMessages } from './website-product';
import { zhCNWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
import { zhCNAgentObservationMessages } from './agent-observation';
import { zhCNAgentStartMessages } from './agent-start';
import { zhCNApplicationRoutingMessages } from './application-routing';
import { zhCNCodeEditorMessages } from './code-editor';

import { zhCNDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { zhCNDesktopMenuMessages } from './desktop-menu';
import { zhCNDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { zhCNDesktopTrayMessages } from './desktop-tray';

import { zhCNDesktopWindowMessages } from './desktop-window';
import { zhCNFileBarMessages } from './file-bar';
import { zhCNFileExplorerMessages } from './file-explorer';
import { zhCNFileOverlayMessages } from './file-overlay';
import { zhCNFileSearchMessages } from './file-search';
import { zhCNFileTimelineMessages } from './file-timeline';
import { zhCNKeyboardShortcutMessages } from './keyboard-shortcuts';
import { zhCNMarkdownPreviewMessages } from './markdown-preview';
import { zhCNProjectedTerminalMessages } from './projected-terminal';
import { zhCNSessionConnectionMessages } from './session-connection';
import { zhCNSessionSwitcherMessages } from './session-switcher';
import { zhCNSourceControlMessages } from './source-control';

import { zhCNTerminalSettingsMessages } from './terminal-settings';
import { zhCNWorkbenchMessages } from './workbench';

export const zhCNMessages = {
	...zhCNWebsiteShellMessages,
	...zhCNWebsiteHomeMessages,
	...zhCNWebsiteTerminalMessages,
	...zhCNWebsiteDesktopMessages,
	...zhCNWebsiteCliMessages,
	...zhCNWebsiteProductMessages,
	...zhCNWebsiteDemoMessages,
	...zhCNAgentObservationMessages,
	...zhCNAgentStartMessages,
	...zhCNApplicationRoutingMessages,
	...zhCNCodeEditorMessages,

	...zhCNDesktopDiagnosticsMessages,
	...zhCNDesktopMenuMessages,
	...zhCNDesktopSecureKeyboardEntryMessages,
	...zhCNDesktopTrayMessages,

	...zhCNDesktopWindowMessages,
	...zhCNFileBarMessages,
	...zhCNFileExplorerMessages,
	...zhCNFileOverlayMessages,
	...zhCNFileSearchMessages,
	...zhCNFileTimelineMessages,
	...zhCNKeyboardShortcutMessages,
	...zhCNMarkdownPreviewMessages,
	...zhCNProjectedTerminalMessages,
	...zhCNSessionConnectionMessages,
	...zhCNSessionSwitcherMessages,
	...zhCNSourceControlMessages,

	...zhCNTerminalSettingsMessages,
	...zhCNWorkbenchMessages,
} as const satisfies Readonly<Record<OrchbeeMessageId, string>>;
