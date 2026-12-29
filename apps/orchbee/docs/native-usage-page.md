# Usage page

The TUI shows the Session's usage page in its Panel, in the layout and in a floating window alike.
Each machine [reads the records of its own Agents](../../orchbee-files/README.md#what-the-agents-used)
and adds them up by time; the TUI adds up those rows for what a person looks at. It reads no record
itself and asks no provider for anything.

The page has the same contents and amounts as the GUI's, and says them shorter where a terminal has
less room. It has no calendar, since the curve and the steps through time pick any days, and no
picture to share: a terminal can draw none, so the page's menu leads to Desktop, where one is made.

## What people look for comes first

The owner said on 2026-12-24 what people care about, in this order: how many tokens they used, how
much of that came from a cache, how many requests and conversations it was, and what it would cost at
API prices; then the same for a time, an Agent, a machine, a model, or one quota cycle of an account;
and how it changes. The page follows that. Five numbers stand above one large curve of the chosen
one, and everything that narrows it stands in sight and not in a menu. Each choice is named in the
rows that never scroll, where a press takes it back.

A person may have a dozen accounts on several machines, each with a week that starts at its own hour.
They are a list that any of its columns orders, the one nearest to its limit first. It is never
narrowed by what the page is narrowed to, since it is also the way from one account to the next. A
press on an allowance shows its time from one reset to the next for that account alone. It sets aside
what the page was narrowed to and gives that back when the person leaves it.

## The amounts are the GUI's

The rules of counting stand twice, here in `usage_page::count` and for the GUI in the `model` folder
of `workbench-usage-page`. One of them for both was not worth its price: a person narrows the page
row by row and has to see the result at once, so the rows are counted where they are shown, and
those are a program in Rust and a page in a browser. A change to a rule is therefore a change to
both, and the same report must show the same amounts in both, to the last digit. That includes how
an amount is written: rounded from its shortest decimal text, with half away from zero, as `Intl`
does in a browser, in thousands and millions in English and in 万 and 亿 in Chinese. Times of day are
the exception. They have 24 hours in both languages, since a terminal has no setting for that and no
room for a second form.

## Reading

- The machines are asked only while a frame of this window shows a page: this computer first, whose
  answer names the others, then each on its own, so that a slow one holds up no other. While one
  still reads its records for the first time, its amounts grow every second.
- A machine that does not answer keeps the amounts it gave last, and the page never drops to a
  smaller sum. Why it does not, how much of the records is read, and which machine the page still
  waits for are said in rows below what scrolls.
- The titles of conversations are asked for once their rows are shown. They stay in memory while the
  Session holds the page, and no log names one.
- What the rows add up to is counted beside drawing and input, once for each report and each choice.
  Until the new amounts are there the page shows the ones it has, so a key never waits for them.

## A page that does not move

What a person chose stays with this window: the time, the number, what the page is narrowed to, the
open lists, the cursor and the scroll. Two people who look at one page do not disturb each other.

Rows and columns come from the size of the Panel and from what there is to show, never from the
pointer or the keys. The numbers follow the pointer over the curve in the cells they already have,
and a name in the legend keeps its place while the amount beside it changes. The row under a number
is there also where nothing in it helps, so that the curve stands in the same place in every time.
The cursor stands on a member and not on a row, so it goes along when a list changes its order, and a
list that the page is narrowed by keeps all its rows, so that a person can go on to the next one.

A Panel that gets narrower gives up the lists beside the curve first, then lists side by side, then
what helps the least in the row of an account, and at last the bar and the share of a row. Numbers
without room beside each other stand in lines. One that gets lower gives up the row under the numbers,
then rows of the curve and of the time. The numbers, the curve and the first list stay.

## The curve

A point stands for five minutes, an hour, a day, a week or a month, the finest of them that has room
for all. One that the time cuts short, such as today, is drawn faint, since it says only how much
there is so far. A time that is not over is compared with as much of the one before, and nothing is
compared with a time of which an Agent has no records any more.

A press picks one point. Several at once are picked by the keyboard, since a drag in a terminal
selects text for the person who tries it.

The curve is divided into the five largest members of what is shown, those a person chose before any
other, and what these leave is one gray part. The five largest of all there is would leave a page
that is narrowed to one Agent with nothing but the gray.
[The colors](../../../docs/tui/visual-foundations.md#color-roles-and-themes) follow the rank of a
member in the last 30 days instead, whatever is shown, so an Agent keeps its color in every time and
beside every other one. A rate has no parts that add up to it, and neither have the conversations of
several models, so there the curve is whole.

## Adding a list

A list is one `Dimension` in `usage_page::count::table`, where `Table::of` says which member a row
belongs to. Its place among the lists, and whether it needs more than one member to be shown, stand
in `count::lists`, whether the curve can be divided by it in `Split::adds_up`, and its words in
`localization::usage_page`. The GUI has the same list in its own `model`.
