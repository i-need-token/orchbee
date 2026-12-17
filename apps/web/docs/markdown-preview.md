# Markdown preview

`src/markdown-preview/` shows a Markdown text as VS Code's Markdown preview does, and a message an
Agent wrote in the same type. It reads, opens and navigates to nothing by itself: the file overlay
gives a preview its text, holds the image files the text names and opens what its links name, and
the conversation view does as much for a message. It loads as a chunk of its own, the first time a
preview or message shows.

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

## Messages

A message renders with the preview's elements and type, from a markdown-it of its own that shows raw
HTML as the text it is: an Agent writes HTML as part of what it says, not as markup to show. A
message's image loads nothing and shows as a link to what it names, so reading a conversation tells
no server about it.

## Long documents

A preview shows its document from the start: as much as shows in an instant at once, and the rest a
step after each frame the window draws, so typing, scrolling and the terminal go on while a long
document fills. It shows by runs: the top-level blocks, gathered while small, and the children of a
large list, table, section or quote in runs of their own, each sanitized as it shows. Chromium runs
idle callbacks late on a page that draws nothing else, mostly at their deadline, which had a 900 KB
document fill in 10 s rather than 4 s; as tasks of background priority, the steps held the window
for up to 240 ms at a time.

Until all of a document shows, what needs a place in it waits for that place and never goes to
another: the place the preview opens at or is sent to waits until it and a view's height after it
show, find waits for the whole document, and Select All takes in what shows later. Each step takes
the page longer as more of the document shows, so a document of very many elements fills slowly:
one of 900 KB and 50,000 elements takes more than 45 s, in tasks of about 60 ms.

## Links and images

A link carries no `href`, whatever it names. The page would follow one by ways that no handler sees,
such as a drag onto the window, so choosing a link asks the owner, which opens web and mail addresses
outside and files in tabs.

Image files show from `data:` URLs, as the [image preview's](code-editor.md#image-video-and-pdf-previews) do. Images
on the web load as VS Code's preview loads them by default: over https, which tells their server who
reads the document and when, and never over http. Desktop's page sends such a server no cookie, keeps
none of its, and gives it no client certificate; in a browser, the browser decides. A page has one
policy, which cannot tell the preview's images from others, so its `img-src` admits https images to
the whole page. Nothing else in the page shows an image from an address that a file holds, and nothing
else may start to: any other view of text from a repository would tell servers about it as well. An
[HTML preview](html-preview.md) loads from the web too, in a frame with a policy of its own.
