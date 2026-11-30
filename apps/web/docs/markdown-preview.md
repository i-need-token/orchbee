# Markdown preview

`src/markdown-preview/` shows a Markdown text as VS Code's Markdown preview does. It reads, opens and
navigates to nothing by itself: the file overlay, its one owner, gives it the text, holds the images
the text names and opens what its links name. It loads as a chunk of its own, the first time a
preview shows.

## From text to elements

markdown-it renders the text to HTML, DOMPurify keeps the elements and attributes
`markdown-markup.ts` lists, in a document apart from the page, and React builds its own elements from
what is left. A Markdown file comes from anywhere, so the order matters: no HTML string reaches the
page, and a hole in the sanitizer could at most add an element or attribute from that same list. To
admit another, add it there, as long as it cannot run, style, load or name anything in the page;
the names a document gives its places become data, since a name in the page shadows the page's own.

VS Code renders its preview with markdown-it, so a document reads here as it does there, down to the
source line each block names, by which the preview and the editor scroll together. remark and rehype
would have to be matched to it rule by rule. Monaco's DOMPurify is bundled in its own modules with
no entry to it, so the preview brings a second copy.

## Links and images

A link carries no `href`, whatever it names. The page would follow one by ways that no handler sees,
such as a drag onto the window, so choosing a link asks the owner, which opens web and mail addresses
outside and files in tabs.

Images show from `data:` URLs, as the [image preview's](code-editor.md#image-preview) do. An image on
the web shows its description instead: the production policy loads none, and loading one would tell
its server who reads the document and when.
