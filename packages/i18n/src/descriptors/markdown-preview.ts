import { defineMessages } from 'react-intl';

import { enUSMarkdownPreviewMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSMarkdownPreviewMessages);

/** The preview of a Markdown file in the file overlay. */
export const markdownPreviewMessages = defineMessages({
	category: message(
		'markdownPreview.actions.category',
		'Group in Action search that lists the Markdown preview’s commands.',
	),
	copied: message(
		'markdownPreview.content.copied',
		'What a screen reader hears, in a conversation, once a code block was copied.',
	),
	copy: message(
		'markdownPreview.menu.copy',
		'Item of the preview’s context menu that copies the selected text.',
	),
	copyCodeBlock: message(
		'markdownPreview.content.copyCodeBlock',
		'Accessible name of the button in the corner of a code block that copies the block’s code.',
	),
	copyFailed: message(
		'markdownPreview.content.copyFailed',
		'Beside a message’s code block copy button, when the code could not be written to the clipboard.',
	),
	copyImage: message(
		'markdownPreview.menu.copyImage',
		'Item of an image’s context menu in the preview that copies the image.',
	),
	diagramClose: message(
		'markdownPreview.diagram.close',
		'Accessible name of the button that closes a diagram shown large.',
	),
	diagramCopied: message(
		'markdownPreview.diagram.copied',
		'Beside the buttons of a diagram drawn from a Mermaid code block, and what a screen reader hears, once its code or its picture was copied.',
	),
	diagramCopyCode: message(
		'markdownPreview.diagram.copyCode',
		'Tooltip and accessible name of the button on a diagram drawn from a Mermaid code block that copies the block’s code.',
	),
	diagramCopyFailed: message(
		'markdownPreview.diagram.copyFailed',
		'Beside the buttons of a diagram drawn from a Mermaid code block, when its code or its picture could not be written to the clipboard.',
	),
	diagramCopyImage: message(
		'markdownPreview.diagram.copyImage',
		'Item of a diagram’s More Actions menu that copies the diagram as a PNG picture.',
	),
	diagramEnlarge: message(
		'markdownPreview.diagram.enlarge',
		'Tooltip and accessible name of the button on a diagram drawn from a Mermaid code block that shows the diagram large, over the window.',
	),
	diagramFailed: message(
		'markdownPreview.diagram.failed',
		'Note under a Mermaid code block whose code does not draw as a diagram, so the block shows as code.',
	),
	diagramFileName: message(
		'markdownPreview.diagram.fileName',
		'Name, without its extension, that a diagram’s picture is saved under at first.',
	),
	diagramLabel: message(
		'markdownPreview.diagram.label',
		'Accessible name of a diagram drawn from a Mermaid code block, and title of the diagram shown large.',
	),
	diagramMoreActions: message(
		'markdownPreview.diagram.moreActions',
		'Tooltip and accessible name of the button on a diagram that opens its menu of more actions.',
	),
	diagramSave: message(
		'markdownPreview.diagram.save',
		'Button of the system’s save dialog that saves a diagram’s picture.',
	),
	diagramSaveFailed: message(
		'markdownPreview.diagram.saveFailed',
		'Beside the buttons of a diagram drawn from a Mermaid code block, when its picture could not be saved.',
	),
	diagramSaveImage: message(
		'markdownPreview.diagram.saveImage',
		'Item of a diagram’s More Actions menu that saves the diagram as a PNG picture, and title of the system’s save dialog it opens.',
	),
	disabled: message(
		'markdownPreview.content.disabled',
		'Note at the top of a preview whose document has images that the preview does not load, because they are not reached over https.',
	),
	find: message(
		'markdownPreview.find.label',
		'Accessible name and placeholder of the box that finds text in the preview.',
	),
	findClose: message(
		'markdownPreview.find.close',
		'Button of the preview’s find box that closes it.',
	),
	findNext: message(
		'markdownPreview.find.next',
		'Button of the preview’s find box that goes to the next match.',
	),
	findPrevious: message(
		'markdownPreview.find.previous',
		'Button of the preview’s find box that goes to the match before.',
	),
	frontMatter: message(
		'markdownPreview.content.frontMatter',
		'Tooltip of the table that shows the YAML metadata at the start of a Markdown file.',
	),
	label: message(
		'markdownPreview.content.label',
		'Accessible name of a Markdown preview; {name} is the file’s name.',
	),
	lockedTitle: message(
		'markdownPreview.tab.lockedTitle',
		'Tab of a preview locked to its file, which no longer follows the active Markdown editor; {name} is the file’s name.',
	),
	notFound: message(
		'markdownPreview.content.notFound',
		'Shown in place of a preview whose file does not exist; {name} is the file’s name.',
	),
	openAsPreview: message(
		'markdownPreview.actions.openAsPreview',
		'Title button of a Markdown file’s editor that shows the file’s preview in its place.',
	),
	openImage: message(
		'markdownPreview.menu.openImage',
		'Item of an image’s context menu in the preview that opens the image file in a tab.',
	),
	openPreview: message(
		'markdownPreview.actions.openPreview',
		'Action, and item of the Explorer’s and a file tab’s context menus, that opens the Markdown file’s preview in a tab of its own.',
	),
	openPreviewToSide: message(
		'markdownPreview.actions.openPreviewToSide',
		'Action, and title button of a Markdown file’s editor, that opens the file’s preview in a tab of its own.',
	),
	openSourceFile: message(
		'markdownPreview.actions.openSourceFile',
		'Action, and title button of a Markdown preview, that opens the previewed file in the text editor.',
	),
	refreshPreview: message(
		'markdownPreview.actions.refreshPreview',
		'Action that renders the Markdown preview and its images again.',
	),
	reopenAsSource: message(
		'markdownPreview.actions.reopenAsSource',
		'Title button of a Markdown file’s tab that shows its preview; it shows the text editor in its place.',
	),
	showAllLines: message(
		'markdownPreview.content.showAllLines',
		'Link under a long code block in an Agent’s message, folded to its first lines, that shows all of it; {count} is how many lines it has.',
	),
	showAllRows: message(
		'markdownPreview.content.showAllRows',
		'Link under a long table in an Agent’s message, folded to its first rows, that shows all of it; {count} is how many rows it has.',
	),
	showLess: message(
		'markdownPreview.content.showLess',
		'Link under a code block or table of an Agent’s message shown in full, which folds it again.',
	),
	title: message(
		'markdownPreview.tab.title',
		'Tab of a Markdown preview; {name} is the previewed file’s name.',
	),
	togglePreview: message(
		'markdownPreview.actions.togglePreview',
		'Action that switches a Markdown file’s tab between its text editor and its preview.',
	),
	togglePreviewLocking: message(
		'markdownPreview.actions.togglePreviewLocking',
		'Action that locks the preview to its file, or lets it follow the active Markdown editor again.',
	),
});
