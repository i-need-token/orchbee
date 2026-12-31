# Code editor

`src/code-editor/` owns Monaco. It is the only module that imports `monaco-editor`, and the rest of
the application reaches the editor only through its lazy entry, so the editor loads as chunks of
its own and never in the main bundle. Once a window shows the [File Bar](file-bar.md),
those chunks load at idle, so the first file a person opens does not wait for them.

## Worker and content security

Monaco computes diffs and links in its editor worker. Left to itself, it starts that worker from a
`blob:` URL, which the production policy's `script-src 'self'` refuses. `MonacoEnvironment.getWorker`
starts it instead as a same-origin module worker that the build emits as its own chunk. No
language worker is bundled. The worker's fallback URL inside Monaco still makes the build emit a
158-byte `editorWebWorkerMain` asset that nothing loads.

## Language

Monaco's messages, services and worker environment are page-wide, and its modules read their
messages while they evaluate. The language of the first load therefore stays until the page
reloads. A load in a locale that the pinned package translates (zh-CN, zh-TW, ja-JP, ko-KR,
de-DE, es-ES, fr-FR and pt-BR) first installs that package table; zh-CN then writes
`zhCNMonacoMessageOverrides` from `@orchbee/i18n` over it. The package has no European Portuguese
table, so pt-PT keeps Monaco's English.

## Theme

Monaco's theme is page-wide, so one theme serves every editor and follows the document's: it is
defined when the editor loads and again whenever `data-theme` or `data-color-theme` changes on the
root element, without a reload. Monaco parses only hex colors, so the system tokens are read through
a 1×1 canvas, which resolves `oklch()` and `color-mix()` into sRGB bytes. Monaco takes token colors
as opaque, so text colors are painted over the canvas color first; fills keep their alpha and layer
as the page's do. The syntax roles color the tokens of every language, in the code of a
[Markdown preview](markdown-preview.md) as in an editor, and the theme inherits no rules from
Monaco's own, whose colors would show through every named theme.

The theme names a system role for every color of the parts `monaco-entry.ts` loads, so that no
default of VS Code's shows: a color Monaco derives from one the theme names follows it, and a part
loaded later brings its colors into `codeEditorThemeData.ts` with it. Monaco's widgets stay Monaco's,
in the boxes its own code measures. They take their colors from the theme, and their type, corners
and shadows from `CodeEditorWidgets.module.css`, since Monaco reads those from sizes that only VS
Code's workbench defines. A surface role is opaque in the dark theme, so what must show something
through it in both themes, such as a mark over text or the block on a diff's overview, takes a part
of a color's own alpha instead.

In the light and the dark theme a syntax role stays readable, 4.5:1, on every tint the editor lays
under code: the current line, a selection, a diff's lines and the changed text within them. A tint
too strong for that gives its text one ink in place of the syntax roles, as a find's matches do. A
diff has tints of its own, the diff roles, since a status's fill is too pale to part a line that came
from one that went at a glance: in these two themes they go up to that limit, and in a named theme
they stay at the strength of its status fills.

## Text

Every editor sets its text as the product sets code, on every system: the family the terminal sets
its text in, with its symbols (`ORCHBEE_TERMINAL_FONT_FAMILY` of `terminal-presentation`), at 13 px,
the terminal's default, on 19 px lines. Monaco's own choice, a font and a size for the system it
finds the page on, is VS Code's look and is not taken. `code-editor-text-style.ts` owns the style and
an editor takes it as it shows, the sides of a diff, the items of a multi-file diff, the change peek
and the output view included; what Monaco derives from it, such as a hover over code or a code lens,
follows. The page that shows a Mac's windows to everyone sets a Mac's text instead (`setMac`).

Monaco measures a font once, as the first editor shows, and places the caret and every selection by
those widths. The page registers the faces without fetching them, and a page that has shown no
terminal has fetched none, so `loadCodeEditor` fetches the upright and the italic face beside the
editor's chunk and waits for them, at most a second. Whenever the page has finished fetching faces,
`followCodeEditorFonts` has Monaco measure again (`remeasureFonts`), which brings an editor that
showed before its face arrived onto the face's own widths.

The code of a Markdown preview does not follow: it takes the `code` type roles, as inline code does
everywhere, and those name the system's monospace fonts.

## File languages

A file opens in the language its name selects, by VS Code's association rule, or else the one its
first line does; nothing further of its content decides. The editor has the languages of VS Code's
built-in extensions, by their identities and names, and those of Monaco's that VS Code has none for.
`BUILT_IN_LANGUAGES` is what those extensions declare, which wins over what Monaco's modules do.

Where Monaco has no grammar for one of VS Code's languages, or has one under another identity or
with other colors, `LANGUAGE_GRAMMARS` holds one of Orchbee's, and `monaco-entry.ts` leaves Monaco's
module out. A language that VS Code colors as another takes the other's grammar, and one that VS Code
colors as a part of another, such as a verbose commit's patch, embeds it. What a change inserts,
deletes or changes takes the colors of additions, removals and changes rather than a syntax role. In
a search editor's results each line takes the colors of the language its file's name opens in.

`LANGUAGE_CONFIGURATIONS` brings a language's configuration to VS Code's. Monaco takes each part of a
configuration from the last one set, and sets its own once the module with the grammar has loaded, so
Orchbee's follows the grammar; a part that only Monaco's has is undone by an empty one.

Text shows and indents as VS Code's built-in defaults for its language have it. Monaco's model service
itself applies those that set the indentation of YAML, Go and makefiles, and no others: the line break
of new shell scripts comes from `createCodeEditorFileDocuments`, and an editor's options, a diff
editor's by its right side, from `codeEditorLanguageOptions`.

## Documents and views

`loadCodeEditor` resolves to the documents and views together with Monaco, so they load with the
editor rather than in the main bundle.

A document holds one file's content, and every tab that shows the file in the same editor shares it
through its Workspace's `CodeEditorFileDocuments`; the last tab to let go disposes of it.

A view keeps one editor for as long as it is mounted and moves it between documents, so switching
tabs creates no editor. Each file's scroll and selection outlive its tab, up to VS Code's 100 files.
A tab's owner may dispose of a document before the view unmounts, so a view saves the view state
when its model is about to be disposed of. The diff editor treats a side disposed of while it still
compares it as a bug, so the diff view lets go of both sides first.

A side of a diff that shows a file in its folder, or a new file, is that file's own document, so it
takes edits. The diff's tab shows, saves, reverts and asks about its right side's unsaved text as the
file's tab does. Edits to a file on its left open the file's own tab where no tab shows the file, and
saving the diff saves them too, unless its right side is a new file. Every other side is read only.
A version in Git is read again as its repository's status moves on; one whose read failed, as a
restored tab's does before Git has found its repository, is read again once Git lists the
repository.

A multi-diff holds no unsaved text of its own. The first edit to a file it shows, on its right side,
opens the file's own tab in the background where no tab shows the file, and that tab holds the text
and asks about it, so the multi-diff closes without asking. It shows which of its files are unsaved,
and Save and Revert File on it act on those files' tabs.

Stage, Unstage and Revert Selected Ranges act on the line changes Monaco computed for the texts the
diff shows, or in a file's own editor for the file and the index's version, so each waits until
those are the changes of the latest edit. Staged text goes to the index in the encoding the file's
own text has.

## Quick Diff

A file tab's editor compares the file's text with its version in the index and, while Staged Changes
lists the file, with `HEAD`'s, VS Code's primary and secondary Quick Diff. As VS Code's Git gives
them, an untracked file, one Merge Changes lists and one in the `.git` folder have no version in the
index, and a link has neither. The versions are read in the encoding the file's text has and follow
the repository's status as a diff's sides do.

Monaco's public API computes a diff only in a diff editor, so each of the two keeps one that never
shows, made when a file first has such a version and moved between files with the text editor. Their
changes are taken together once both are those of the text as it stands.

Monaco keeps its own peek widget private, so the peek is an overlay widget over a view zone, around
an inline diff editor of the whole file. It shows the text's own model, so an edit in it is an edit
of the file, and while one of its sides has the keys the editor's commands act on that side. The
view's owner fills its title bar from the state the handle gives it.

## Merge conflicts

A file tab's editor reads its text for the conflicts a merge left there, whether or not Git lists the
file, and offers VS Code's four CodeLenses above each; a diff's sides show neither.
`vscode-merge-conflicts.json` holds what the pinned VS Code's merge conflict extension makes of a set
of texts, so a text it takes for a conflict is one here too. The CodeLens provider, the conflict
Actions and the title's buttons exist only while the text holds a conflict.

A lens keeps its place by a decoration, so a press on one drawn before the last edit acts where its
conflict is then. Accepting takes one undo step and leaves the file unsaved, also from a row of
Merge Changes, whose file opens for it. Compare Changes opens a diff of the file with each conflict
replaced by one of its sides; both sides follow the file's unsaved text, where VS Code's keep what it
held then.

## Keys, Actions and menu

Monaco's public API neither lists its key bindings nor evaluates their conditions. The editor's
keyboard scope therefore yields the single keys that `codeEditorKeyChords.ts` holds for each
operating system, as the pinned package's default keybinding registry declares them, so no wider
scope takes a key Monaco would handle, except that a search editor's results leave out the keys VS
Code binds to the search editor's own commands. The table is the module `src/code-editor-keys/` rather than
part of this one, whose index loads with the Workbench's [File Bar host](file-bar.md#host-and-loading),
so it loads with the overlay that yields its keys. `Mod+K` never reaches Monaco, so VS Code's
`Mod+K` editor keys are Workbench sequences in the same scope, and each runs one of the editor's
commands as an Action.

Each sequence keeps its VS Code key binding's condition at the pinned commit. Most need
`editorTextFocus`, so they apply only while the editor's text has the keys, as Monaco's
`hasTextFocus()` says, and not while its find box or another of its widgets does; Move Last
Selection to Next Find Match needs only `editorFocus` and applies from the find box too. The File
Bar's own `Mod+K` keys, such as Close All, are Workbench keys without an editor condition and apply
there as well.

The editor registers those Actions in a scope of its own from `getSupportedActions()`, which lists
only the actions whose precondition holds, and reads the list again as it takes the keys and before
each key or press reaches the Workbench. A key thus runs a command only where the editor offers it
then, as a VS Code key binding's condition includes its action's precondition, and Action search
lists the same Actions while the editor has or last had the keys, as VS Code's command palette lists
the focused editor's actions. The composition leaves out Monaco's command palette and Go to Line, so
Monaco binds neither F1 nor `Ctrl+G`. Inside the File Bar and the overlay F1 opens Action search
instead, and `Ctrl+G` runs the overlay's Go to Line, which asks in the window's quick input.

Monaco keeps one font zoom for every editor on the page, so Increase, Decrease and Reset Editor Font
Size are Workbench Actions that exist once, and Monaco's own zoom actions stay out of Action search.
So are the toggles that VS Code's View and Selection menus write to its settings, such as Toggle
Minimap: what they choose is this device's, for every editor of a file's text. Toggle Word Wrap
keeps its choice with the text alone, as VS Code's does. VS Code's Find, Replace, Undo and Redo act on
the active editor without the keys in it, where Monaco's need them, so all four are the overlay's
Actions over its active tab, and Monaco's own stay out of Action search too. An editor with the keys
still takes its own keys for them, and a text field its own Undo and Redo.

Format Document is the overlay's as well, and exists for JSON files alone. Monaco has no JSON
formatter without its language service, so `registerJsonFormatting` runs `jsonc-parser`, which VS
Code's own JSON support formats with. It changes only the space between tokens, so comments stay and
a text with mistakes loses nothing.

Monaco's context menu stays off, so the editor's menu looks and behaves as the product's other
menus do. The overlay shows VS Code's editor context menu with the items the editor offers; a parity
test holds it to VS Code's menu at the pinned commit and names each item it leaves out.

## Find history

Monaco keeps what its find widgets' boxes held in one history of each box for the page, and their
options, in its storage service. It takes a page's own storage service only with the first editor,
made before anything else needs its services, so `followCodeEditorFindHistory` runs before the
runtime's other calls and makes an editor that never shows. Its `CodeEditorStorageService` holds what
Monaco stores in memory, as Monaco's own does, apart from those two histories and the four options:
they are the shown Workspace's, as VS Code's are the workspace's, with VS Code's 100 texts of each box
at most. A find widget that a change of Workspace leaves showing offers the other Workspace's texts
until a text joins its own. Its options are read as its editor takes a text of the Workspace shown
next, in the commit that shows it, so the page says which Workspace that is as Monaco asks.

The record is one of the File Bar's in [browser storage](file-bar.md#browser-storage). What the person
typed into find widgets is safe there: the commit box has none, and nothing asks for a password or
passphrase in a Monaco editor.

## Multi-diff

`CodeEditorMultiDiffView` lists many files' diffs in one scrolling view, laid out as VS Code's
multi-diff editor lays them out: files follow one another, each under a header that collapses it,
and none renders taller than the view. While the view scrolls through a taller file, the file stays
in sight and its diff editor scrolls instead, so no editor grows taller than the screen.

Only the files in sight, and the file that has the keys, hold a slot. Each slot keeps its diff editor
and moves it between files, so scrolling creates at most one editor beyond the most files the view
has shown at once. The view holds the documents and the computed diffs of the files it shows and of
the ten that showed last, so one that soon scrolls back is neither read nor computed again, and a
list of hundreds of files takes no more memory than a short one. Until its diff is computed, a file
counts as VS Code's estimate of 500 pixels, and a placeholder counts as 100 below its header. A file
wholly above the view that changes height moves the offset, so the files in sight stay where they
are.

As in VS Code's multi-diff, the files share one sideways offset, which the files in sight bound:
the view's scrollbar reaches as far as the widest of them overflows, and in each diff the side that
overflows further takes the offset while the diff editor scrolls the other with it. Unlike VS Code,
a diff editor that scrolls itself sideways, as to show its cursor, moves the shared offset, so every
file follows it rather than the editor jumping back when the view next scrolls. The view also follows
a cursor up and down, which VS Code leaves out of sight in the part of a file that the view cuts off.

The wheel scrolls the view up and down as the Sidebar's lists scroll and sideways as VS Code's
scrollable elements do, and moves the view and the editors in sight in the same frame; a natively
scrolled view would show a pinned file's editor a frame behind. Hovers and other widgets that
overflow an editor render in one layer over the view, outside every file's frame.

Monaco tells nobody when its own divider moves, so each file draws its divider itself and sets the
editor's default ratio, which every update of the editor's options repeats, as Monaco keeps the last
one given. Together the files share one ratio; apart, each keeps its own. Monaco computes a diff by the
options of the editor that made its view model, so every pooled editor takes the same options.

The tab's owner drives the view through a handle the view gives it: Collapse All Diffs and Expand
All Diffs, which keep the file at the top of the view at the top, going from change to change across
the files, and the file its list of the files selects and opens. Through it the editor's commands
act on the side of the active file that has or last had the keys, and Find, Go to Line and the info
row on its right side. The owner also gives the buttons of each file's header and names the key the
view state is kept under. The view state places the view by the file at its top, so a tab returns to
the same file after files are added above it, and keeps each file's collapse, selections, divider
and measured height. VS Code keeps those heights in a view model that outlives the view; here the
view state carries them, so a returning tab measures no file above the view again. A sideways offset
waits until a file in sight is wide enough to reach it, and scrolling first gives it up, as VS Code
gives up a scroll restore that the person overtakes.

## What Monaco keeps from the editor

Monaco's public API is the limit of the editor: what it keeps to itself is left out rather than reached
through undocumented modules.

- A diff's left line numbers cannot be hidden, so a multi-diff shows both sides', where VS Code hides
  the left (`hideOriginalLineNumbers`).
- The diff gutter's Stage Block and Stage Selection buttons are not offered; staging ranges is a command.
- Whether a diff's computation stopped early (`quitEarly`) cannot be read, so no notice says so.
- Which regions are folded has no public shape, so folding is not kept between runs.
- The line limit for coloring is one for every language, so VS Code's shorter ones for JavaScript and
  C# are left out.
- Monaco asks about unusual line terminators with the browser's own `confirm`, so that feature is left
  out.

## Image, video and PDF previews

Images, videos and PDF files show from `blob:` URLs, which the production policy's `img-src`,
`media-src` and `frame-src` admit, and which a preview gives back once it shows something else.
Chromium keeps the whole of a `data:` URL that an image loaded in the window's memory long after the
image shows no more: ten photos looked at took 80 MB. So every picture of a size that adds up shows
from a `blob:` URL as well, as a conversation's, a hover card's and the stills of covered web pages
do. As in VS Code, a preview reads the whole file whatever its size, and a reload that fails keeps
what it shows.

A PDF file shows in Chromium's own viewer, which knows a file by its address alone: the address ends
in the file's name, and Desktop Main gives the viewer that name for its title and for Download, and
opens its links outside. The viewer needs a press before it takes the keys.

## Monaco beside the product's styles

The product's base styles give every element `border-box` sizes, which Monaco's stylesheets do not
expect: the find widget's buttons stand in the wrong places and a diff's collapsed regions are too
low. `CodeEditorWidgets.module.css` gives those two widgets `content-box` back under `:where()`, so
every rule of Monaco's own still wins. It names the widgets rather than everything in an editor,
where Orchbee's own elements, such as the Quick Diff peek, are sized as the page's are.

## Codicons

Only Monaco's own widgets draw Codicons. The product's icons are its own pictures, and the page
loads no Codicon font but the one Monaco ships. Monaco's stylesheet declares that font under the
family `codicon` and sizes every element named for a codicon on the page, so the web build rewrites
it: the font becomes `monaco-codicon`, and its codicon rule applies only under `.monaco-editor`,
`.monaco-diff-editor` and `.monaco-component`, the roots Monaco themes. Nothing outside those roots
takes Monaco's font or its sizes, whatever it is named. The build fails when Monaco's stylesheet no
longer matches the rewrite.

Monaco's icon rules, written at runtime, give every element named for a codicon Monaco's code point
for that name, so product markup names none. Monaco draws its own context menu in a shadow root
under the family `codicon`, which the page does not declare; every editor switches that menu off
(`contextmenu: false`) and the product's menus stand in its place.

## Size

Measured from the production build of `569267980` with `monaco-editor` 0.58.0; a change that grows
them reports the new sizes. The production web build's growth counts every file that only the editor
loads and the editor's lines that the source maps find in the other files.

| Output                                           | Raw          | Gzip         |
| ------------------------------------------------ | ------------ | ------------ |
| Editor core and features                         | 3,476,533 B  | 884,478 B    |
| Codicon registry                                 | 151,718 B    | 37,858 B     |
| Editor stylesheet                                | 158,348 B    | 22,973 B     |
| Monaco's Codicon font                            | 154,520 B    | 76,112 B     |
| Editor worker, loaded when a model needs it      | 200,596 B    | 64,701 B     |
| zh-CN message table, loaded only in zh-CN        | 96,957 B     | 26,219 B     |
| Each other locale's table, loaded only in it     | not measured | not measured |
| 94 grammar chunks, each loaded with its language | 452,142 B    | 160,870 B    |
| Largest grammar chunk                            | 18,564 B     | 4,463 B      |
| Theme, languages, documents and views            | 169,299 B    | 51,413 B     |
| Views' stylesheet                                | 13,205 B     | 2,928 B      |
| Production web build growth                      | 4,908,405 B  | 1,336,583 B  |

What the editor adds to the main bundle counts toward the
[File Bar's main bundle cost](file-bar.md#main-bundle-cost): the Settings names of its
shortcut rows, the editor's messages, and in the main stylesheet the syntax roles of both
appearances and every named theme and the multi-diff's geometry tokens. The rows, the Actions
over every editor and the store that keeps each Workspace's file documents for the overlay's tabs load with
the [File Bar host](file-bar.md#host-and-loading).

## Upgrading Monaco

1. Pin the exact version in `apps/web/package.json`.
2. Compare the features and languages in the package's `esm/metadata.js` with `monaco-entry.ts`,
   and keep language services, the package root and `editor.main` out.
3. Move each zh-CN override in `@orchbee/i18n`, with its English in the override test, to the
   index that now carries that English.
4. Confirm that each product icon's name keeps its code point in the package's
   `esm/vs/base/common/codiconsLibrary.js`.
5. Read the default key bindings again. Bundle a page that imports the features `monaco-entry.ts`
   imports and reads `KeybindingsRegistry.getDefaultKeybindings()` from the package's
   `platform/keybinding/common/keybindingsRegistry`, and load it under a macOS, a Windows and a
   Linux user agent, since Monaco takes the operating system from it. Update `codeEditorKeyChords.ts`
   by the rules its comment states, and confirm that each `code-editor` row in
   `WORKBENCH_SCOPED_SHORTCUTS` still names the command Monaco binds to its `Mod+K` key.
6. Confirm that the find widgets still keep their histories under the keys in
   `CodeEditorStorageService.ts` and call no storage method it lacks, and that a text found in a file
   is offered again after a reload.
7. Open the inline diff of a file whose language has not loaded yet, switch the theme, and confirm
   that the lines a change deleted show the colors their words have elsewhere. Once Monaco draws
   them again by itself, remove `followDiffDeletedLines.ts` and the `codeEditorTokenization` it
   follows.
8. Run a production build, load the editor in a Desktop window and confirm that the console
   reports no content security violation, then update the sizes above.
