# Ports and processes

The page lists what the Session's terminals run on every machine and acts on it. The Server decides
[what is a service and what a stop ends](../../orchbee-server/docs/ports-and-processes.md); this
module decides what a person sees of it.

## Where it stands

- It is a content of a Panel, as a web page is, and no view of the File Bar, which could not stand
  beside a terminal or in another Area. It opens in the floating window and is dragged from there.
- New Tab never offers it, because there is no empty one to create: a Workspace has one page, and
  the command brings that one to the front.
- The page is a tool for now and then, while the address of a server is wanted where its Workspace is.
  A Workspace's [card](project-workspace.md#row-cards) therefore names its services too. A press there
  opens one in that Workspace; a press on the page opens it in the Workspace the window shows.
- Which category it shows is shared, since the command line and another window open it on one. Its
  sorting, filter, folds and place in the list are each window's.
- It reads only while it is in sight. Out of sight the stream closes, and the last report stays for
  the first moment it shows again.

## What stays still

A list that reads itself anew every two seconds must not move a row from under the pointer.

- **Order.** A person who sorts by CPU looks for what is large, not for which of two small numbers
  is larger now. Neighbors therefore trade places only over a real difference, and nothing does
  while the pointer or the keyboard is on the list; the choice of another column applies at once.
- **Notices stand below the list**, and one about a machine keeps its size while it reconnects. Above
  the list, each lost connection pushed every row down and each return pulled it up again.
- **A machine out of reach** keeps its rows, dimmed, with its Workspace saying Disconnected as in the
  sidebar. An empty list would say that its servers had stopped.

## What a row says

- A terminal goes by the name its Tab has only where the Tab holds nothing else. Elsewhere the Tab
  goes by the focused Panel, which would name a server's terminal after the page beside it.
- A command shows only where the terminal's title does not say it. Most titles do, and the same words
  twice on every row hide the one that differs.
- A program outside the terminals shows its command line in place of a terminal, because the folder
  in it is all that says whose it is. It has no action that ends it.

## What asks first

Stop asks nothing: a stopped server is started again. It asks when its terminal would end with it.
End Process always asks, because a process may hold work that nobody saved, and its button does not
hold the focus.

Opening a service of another machine in the system browser forwards its port first, because
`localhost` in that browser is this computer. A service opens as `http`: nothing tells that one
speaks `https` without connecting to it.
