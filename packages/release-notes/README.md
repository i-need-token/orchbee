# @orchbee/release-notes

What each Orchbee version added, improved and fixed, in the window's languages, and the one reader
for it, whether the notes come from the running build or from the document a release publishes.

It owns the files under `versions/` and their form. It fetches, stores and draws nothing, formats no
date, and depends on neither React nor an application, so any client can show the same notes.

## Entries

| Entry                                       | Holds                                                                 |
| ------------------------------------------- | --------------------------------------------------------------------- |
| `@orchbee/release-notes`                    | `readReleaseNotes(document, language)` and the types of what it gives |
| `@orchbee/release-notes/versions`           | The facts of every version                                            |
| `@orchbee/release-notes/locales/<language>` | The words of every version in one language, a chunk of its own        |

The build's own notes take the form a release publishes, so that one reader serves both:

```ts
readReleaseNotes(
	{
		schemaVersion: RELEASE_NOTES_SCHEMA_VERSION,
		versions: releaseNotesVersions,
		words: { 'en-US': english, 'zh-CN': chinese },
	},
	'zh-CN',
);
```

An entry without words in the language asked for shows its English ones.

## Writing a version's notes

The notes of the coming release stand in `versions/next/`, where a change that a person notices adds
its entry. `release.json` lists the entries in the order they show, `new` before `improved` before
`fixed`:

```json
{
	"entries": [
		{ "id": "release-notes", "kind": "new" },
		{ "id": "sidebar-scroll", "kind": "fixed" }
	]
}
```

`<language>.json` beside it holds the words by entry ID:

```json
{
	"release-notes": {
		"title": "What's new in every version",
		"text": "Settings shows what each version added, improved and fixed."
	},
	"sidebar-scroll": { "text": "The Sidebar keeps its place when a Workspace is renamed." }
}
```

- An entry is what a person notices, in one to three sentences. Its title takes no final period; a
  small fix needs none, in any language. The card beside Update has room for a few entries and names
  those with a title first.
- Texts may carry `` `code` ``, `**emphasis**` and `[links](https://…)`, titles only code. There is
  no other markup.
- `en-US.json` and `zh-CN.json` are written with the entry, each in its own language rather than word
  by word. The other languages are filled before the version is released.
- How to update and what each platform needs is the same for every version, so
  `scripts/release-notes.mjs` holds it, and adds it to the message of the release's tag.
- `scripts/release-cut.mjs` renames `next` to the version it cuts and gives `release.json` its
  `version` and `date`, the day the number says.

`node scripts/release-notes.mjs check` holds the files to this, and `check --release next` the coming
release in every language. A window built before the cut leaves `next` out.

0.1.0-beta.1 and 0.1.0-beta.2 were published without notes.

## Pictures and animations later

Clients already out read the documents of later releases, so the form only grows. They leave out
what they do not know: a member, a kind, or an entry without words.

- An entry that gains a picture gains a member, such as `media` naming the files by address, size
  and SHA-256, with the text that stands in for them in the language files. Older clients show the
  words alone.
- An entry that says nothing without its picture takes a kind of its own, which older clients leave
  out.
- Only a member that changes its meaning takes a new `schemaVersion`. Older clients then show no
  notes at all.
