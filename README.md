# Massline

A to-do plugin for Obsidian with two tiers. The **Massline** is the endless list of everything you are working on, large and small. The **cadre** is the few things you are doing now: ten by default, and nothing more gets in until one is finished.

Each item can have its own page. The page holds the item's notes, what it is attached to (an article, a desk, a project, any note) and its sub-deadlines.

Version 1.0.0. Spun off from the writing-desk plugin corpus.o (formerly CORE). It works on its own, and works with corpus.o when that is enabled.

## The list

The list is kept in one markdown note, `Massline.md` by default. It is made the first time you add something:

```markdown
# Massline

> [!danger]+ Cadre — 2 of 10 slots filled
> - [ ] `2026-12-01` Send the chapter to the editors ^m-3f9a
> - [ ] Plan the reading group

## Dated

- [ ] `2027-01-02 20:00` Grant application

## Undated

- [ ] Article on harbour walls

## Finished

- [x] `2026-12-05` Ask about the archive
```

- Lines in the callout are the cadre. The rest are the Massline, dated items first, then undated ones. Finished items are dated by the day they were finished.
- An item that has a page ends in a hidden id (`^m-3f9a`). Obsidian hides it when reading, and it ties the line to its page. Leave it in place if you edit the note by hand.
- The plugin rewrites the note in this form whenever the list changes. You can still edit the note directly: the plugin reads it again whenever it changes.

## The Massline tab

Open it with the ribbon icon (a list with checks) or the command **Massline: Open the list**.

- **Add:** type the item, with an optional date in the second box, and press Enter. Dates are loose: `today`, `tom`, `+3`, `fri`, `dec 3`, `3 dec`, `12/3`, `1203`, `2026-12-03`, `12월 3일`. A time can follow: `dec 3 14:00`, `tom 9am`, `nov 1 at 3pm`. A time alone means today. The box beside it shows how the date was read.
- **The circle** on the left promotes an item to the cadre, or sends it back. A full cadre refuses.
- **The date** on the right: click to change it. Overdue items are shaded. Items due within 14 days are red.
- **Done** finishes an item and frees its cadre slot. **Drop** removes it from the list; its page, if it has one, stays.
- **Click an item's title** to open its page. The page is made the first time.
- Under an item with a page is a grey line. It shows where the item is attached (click the arrow to go there), its next sub-deadline, and how many steps are done.
- **Finished** at the bottom lists finished items, with **Undo**.
- **Markdown** shows the list as text. *Append these* takes any lines you paste, including plain notes with no markdown. *Replace everything* rebuilds the list from the box.

## An item's page

Pages are made in the `Massline items` folder, named after the item. A page is an ordinary note. At its top is a strip with:

- **The title.** Click to edit it. Pressing Enter or clicking away changes the line in the list and renames the page.
- **The cadre circle, the date and Done**, as in the list. A finished item shows when it was finished, with Undo. A page whose item was dropped offers *Put it back on the Massline*.
- **Attached.** *+ attach* lists the articles, desks and projects of corpus.o, then *A note…* for any note in the vault. Click a chip to go there. × detaches it. The ★ marks the first attachment, which is where a click on the item from corpus.o's desk goes. Click ☆ on another chip to make it the first.
- **Sub-deadlines.** Steps with their own dates, ticked off as they are done. Type a step and an optional date, then press Enter. Click a step's text or date to change it.

Write your notes under the strip, as in any note.

The page keeps what it knows in its properties:

```yaml
massline: m-3f9a
attached:
  - desk:applications
  - "[[Projects/Edited volume/_EditedVolumeDesk]]"
subdeadlines:
  - "[x] 2026-12-09 14:00 draft"
  - "[ ] 2026-12-20 revisions back"
cssclasses:
  - massline-item
```

- `desk:` attachments name a corpus.o desk: `piece:<folder>` for an article, `sources`, `research`, `research:<folder>`, `applications`.
- Other attachments are links. When the note or project they point to is moved or renamed, the link follows.
- The properties block is hidden on item pages, because the strip shows the same things. Turn this off in the settings to see and edit the properties directly.

## Commands

- **Open the list**
- **Open an item's page**: pick an item, and its page opens (made if it has none).
- **Attach this note to an item**: pick an item, and the note you are in is attached to it.

## Settings

- **Massline file**: the list note. Default `Massline.md`.
- **Item pages folder**: where pages are made. Default `Massline items`.
- **Cadre size**: 10 by default.
- **Hide properties on item pages**

## With corpus.o

When corpus.o (or the older CORE) is enabled as well:

- corpus.o reads and writes the list through this plugin. Its own Massline file setting and `massline.html` are no longer used. A Massline tab left open from corpus.o turns into this plugin's tab.
- The cadre stays on corpus.o's main desk, in the same place. Clicking an item there goes straight to its first attachment: the project, desk, article or note. Inside the Massline tab, a click opens the item's page instead.
- An item with no attachment falls back to corpus.o's old rules (a link in the item's text, a piece or application it names). If none applies, corpus.o asks where the item should lead, or offers to open its page.
- Sub-deadlines appear on corpus.o's calendar and in its Tomorrow planner. Clicking one opens the item's page.
- The first time corpus.o starts with this plugin enabled, it moves the links it used to keep by item text onto the items' pages.

Without corpus.o, everything above works except desks and projects as attachments. Notes can still be attached.

For other plugins, the list is available at `app.plugins.getPlugin('massline').api`: `load()`, `mutate(fn)`, `add(text, due, time, cadre)`, `info(item)`, `openPage(item)`, `attach(item, ref, primary)`, `primary(item)`, `byText(text)`, `open()`.

## Install

From Obsidian: Settings → Community plugins → Browse, search for **Massline**, install and enable it.

By hand: download `main.js`, `manifest.json` and `styles.css` from the latest release into `.obsidian/plugins/massline/` in the vault, then enable **Massline** under Settings → Community plugins.

If corpus.o is installed, reload Obsidian once after enabling Massline so corpus.o finds it.

Massline works on desktop and mobile. It makes no network requests and reads and writes only notes inside the vault.

## License

[MIT](LICENSE)
