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
HTML as the text it is: an Agent writes HTML as part of what it says, not as markup to show. It keeps
the lines a message breaks, which a preview joins as VS Code's does: a file may be wrapped to a width,
while an Agent breaks a line to say something, and its own terminal shows it broken. A message's image
loads nothing and shows as a link to what it names, so reading a conversation tells no server about
it.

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

A preview's link carries no `href`, whatever it names: the page would follow one by ways that no
handler sees, such as a drag onto the window. A message's link to the web carries its address, which
the system's menu for links needs, and cannot be dragged. Choosing a link asks the owner: a preview's
opens web and mail addresses outside and files in tabs, and a conversation's shows
[what can be done with it](workbench.md#links).

Image files show from `data:` URLs, not from `blob:` ones as in an [image's own
preview](code-editor.md#image-video-and-pdf-previews): what is copied of a preview then carries its
images along. Images on the web load as VS Code's preview loads them by default: over https, which
tells their server who reads the document and when, and never over http. Desktop's page sends such a
server no cookie, keeps none of its, and gives it no client certificate; in a browser, the browser
decides. A page has one policy, which cannot tell the preview's images from others, so its `img-src`
admits https images to the whole page. Nothing else in the page shows an image from an address that
a file holds, and nothing else may start to: any other view of text from a repository would tell
servers about it as well. An [HTML preview](html-preview.md) loads from the web too, in a frame with
a policy of its own.

## Diagrams

A code block in `mermaid` shows as the diagram Mermaid draws from it, in a preview and in a message
alike. It shows as code until its closing fence is written: an Agent writes a diagram a line at a
time, and Mermaid would read each part as another diagram or as none. A block Mermaid cannot read
stays code, with a note under it in place of Mermaid's own picture of the error.

Mermaid 13 draws without a DOM, so it runs in a same-origin worker that the build emits as chunks of
its own, loaded with the first diagram that shows; a window that shows none never loads them. Drawn
in the page, Mermaid would add its elements to the page to measure them, and its SVG would need a
sanitizer of its own on the way in. The page shows the SVG instead as an image from a `data:` URL,
which runs no script, follows no link, takes no style from the page and loads nothing, not even the
image over https that Mermaid's `strict` level still lets a diagram name. The content security
policy needs nothing new: the worker is a script from the page's origin, and `img-src` admits
`data:` images.

The worker draws in Mermaid's base theme, with values read from the page's tokens, and every diagram
draws again when the appearance changes. Shapes are tinted with the first of the data colors, and a
chart tells its series apart by all five, so a diagram follows the color scheme. A bar chart and a
flow of amounts are drawn 560 px wide, near the width of a message, rather than at Mermaid's 700 or
600: an image narrower than it was drawn shrinks its labels too. Each bar says its value above it. Mermaid derives colors only from values it can compute,
such as hex, `rgb()` and `hsl()` ones; from an `oklch()` or `color-mix()` token it would derive from
its own theme's colors, so a canvas turns each token into sRGB first. An image's SVG sets text only
in fonts installed on the system, never in a font the page loads: diagrams take the product's type
because it is a stack of system fonts, and would not follow a font the product came to load. Copy as
Image writes a PNG, the one image type Chromium's clipboard writes, and Save as Image saves the same
PNG.

Mermaid 13.0.0 reads a Sankey diagram's rows in ASCII alone, in quotes too, so the worker writes every
other character of a name, as in `推荐` or `Élan`, as a character reference. Mermaid's labels read
those, so it still measures and escapes the name as written. A unit after a value, as in `3200 元`, is
written the same way, and Mermaid leaves it out as it does in ASCII. A value that goes on after the
number Mermaid would read, as in `1.2万`, stays as it is, so the diagram shows its source rather than a
wrong amount. The rows grow several times over on the way, so the worker holds a diagram to Mermaid's
50,000 characters as it was written, and lifts Mermaid's own limit.

## Diagram size

Measured from the production web build with `mermaid` 13.0.0; growth is against the same build
without diagrams. A change that grows them reports the new sizes.

| Output                                                         | Raw         | Gzip        |
| -------------------------------------------------------------- | ----------- | ----------- |
| Worker entry                                                   | 7,481 B     | 4,161 B     |
| Mermaid's core, loaded as the worker starts                    | 281,500 B   | 103,575 B   |
| 126 chunks, each loaded with the diagram types that need it    | 2,672,701 B | 1,032,552 B |
| Largest of those chunks                                        | 159,196 B   | 53,342 B    |
| Diagram views, in the Markdown chunks                          | 11,426 B    | 3,348 B     |
| Main bundle: messages, the downloads context, the worker's URL | 2,444 B     | 474 B       |
| Production web build growth                                    | 2,975,550 B | 1,144,112 B |

## Upgrading Mermaid

1. Pin the exact version in `apps/web/package.json`.
2. Confirm that `createMermaid()` still draws without a DOM, and that each theme variable
   `mermaid-worker.ts` sets is still one the base theme reads. Where its Sankey reader takes
   characters beyond ASCII, remove `sankey-ascii.ts`.
3. Search the worker's chunks in a production build for `fetch(`, `XMLHttpRequest`, `WebSocket`,
   `sendBeacon`, `eval(` and `new Function`. The development server's policy admits `eval`, so only
   this search shows that the worker needs none. In 13.0.0 the one `fetch(` is a method of the state
   diagram's parser.
4. On the development server's `/agent-conversations`, open "Diagrams in answers" in both
   appearances and both languages: every diagram draws, the invalid one shows its note, and
   the console reports no content security violation. Then update the sizes above.
