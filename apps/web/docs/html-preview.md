# HTML preview

`src/html-preview/` shows the text of an HTML file as a page, in a frame where its tab shows. A file
opens in it by default, so its scripts run as soon as a person opens it, wherever it came from. What
follows keeps that safe.

## What a page reaches

- The frame's sandbox gives the page no origin, so nothing in it reaches Orchbee's page, its storage
  or another file. `localStorage` and `sessionStorage` are stand-ins, which the page's next load
  takes over and nothing keeps once its tab lets go of it.
- `html-preview.html`, which the frame loads first and which becomes the page, sets the policy for
  what it may load: what stands in the page, and the web over https, as in a browser. Plain http is
  refused, which also keeps a page from the plain servers on this computer and its network.
- A page names its stylesheets, scripts, images, fonts, sound and video by relative paths, which a
  frame without an origin cannot load. They stand in the page's text as `data:` addresses instead.
  Its scripts can read what stands there, so only files of those types come in, and only files the
  tab's session may read without a new grant: a page that names a key or an environment file as an
  image gets nothing.
- Past 64 MiB of such addresses the rest is left out, and a page waits 1.5 s at most for a file. A
  change to the text or to one of the files loads the page anew, where the person was in it.

A page may therefore send what it holds to servers on the web, as it may in a browser. It holds
nothing of the person's beyond the files it names.

## The file as a page of the browser

What the frame cannot show, such as frames of its own files, storage that lasts or another local page
behind a link, a real page can. Open in Browser, beside Preview | Code, in the tab's menu and in the
Explorer's, opens a [Web page](../../../docs/GLOSSARY.md#product-scopes) at the file's `file:///`
address where links open, or shows the one already open on that file and loads it again. It shows the
file as it is on disk, without what a tab has not saved. It is there where Desktop shows the Session's
pages, for the HTML files of this computer: a page's machine is where its file lies, and Desktop reads
no files of another one. What such a page may reach is
[Desktop's to decide](../../desktop/README.md#pages-of-files), and the preview stays as it is.

## A page that moves

The page stays loaded as its tab moves between Panels and the floating window, or rests while another
tab shows, where the browser moves a frame as it is (`moveBefore`); elsewhere it loads anew. A frame
may have no size for a moment on the way, and a page without one forgets where it was scrolled, so
`html-preview.html` puts it back once the frame has a size again.

## Links and keys

A press on a link asks the overlay, which opens web and mail addresses outside and files in tabs, so
the frame never leaves its page; Desktop Main stops every other navigation. Escape comes back to the
overlay once the page did nothing with it. The rest of the overlay's and the window's keys come back
through Desktop, as [Keys in frames](keyboard-shortcuts.md#keys-in-frames) describes. A press in the
frame tells the document only that its window lost the keys, which is when `FileTabPages` says that
the frame has them, so that the page's Panel becomes the focused one.
