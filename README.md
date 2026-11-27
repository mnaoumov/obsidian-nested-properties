# Nested Properties

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?logo=buy-me-a-coffee&logoColor=black)](https://www.buymeacoffee.com/mnaoumov) [![GitHub release](https://img.shields.io/github/v/release/mnaoumov/obsidian-nested-properties)](https://github.com/mnaoumov/obsidian-nested-properties/releases) [![Obsidian downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=%24%5B%27nested-properties%27%5D.downloads&label=Obsidian%20downloads)](https://community.obsidian.md/plugins/nested-properties) [![Minimum Obsidian version](https://img.shields.io/github/manifest-json/minAppVersion/mnaoumov/obsidian-nested-properties?label=Obsidian)](https://github.com/mnaoumov/obsidian-nested-properties/blob/main/manifest.json) [![Coverage: 100%](https://img.shields.io/badge/coverage-100%25-brightgreen)](https://github.com/mnaoumov/obsidian-nested-properties)

YAML frontmatter nests, but [Obsidian](https://obsidian.md/)'s Properties editor does not. Give a note a nested structure and the panel shows you nothing useful — the values are there in the file, and the only way to read or change them is to edit the raw YAML by hand and hope you get the indentation right.

This plugin renders nested objects and arrays as a collapsible tree in the Properties panel, where you can read them, edit them, change their types, and rename or delete a nested key across the whole vault.

```yaml
---
level1simple: simple1
level1Nested:
  level2simple: simple2
  level2Nested:
    level3simple: simple3
    level3Nested:
      level4simple: simple4
      level4Nested:
        level5simple: simple5
---
```

Inspired by this [feature request](https://forum.obsidian.md/t/properties-bases-support-multi-level-yaml-mapping-of-mappings-nested-attributes/63826).

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/screenshots/screenshot-desktop-1.png"><img src="images/screenshots/screenshot-desktop-1.png" alt="Without the plugin: nested values have nowhere to go" width="600"></a>

<details>
<summary>More screenshots</summary>

<div>
<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/screenshots/screenshot-desktop-2.png"><img src="images/screenshots/screenshot-desktop-2.png" alt="With it: every nested key on its own row" width="600"></a>
<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/screenshots/screenshot-desktop-3.png"><img src="images/screenshots/screenshot-desktop-3.png" alt="Arrays nest too, including arrays of objects" width="600"></a>
<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/screenshots/screenshot-desktop-4.png"><img src="images/screenshots/screenshot-desktop-4.png" alt="Cut, copy, paste or remove any node" width="600"></a>
<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/screenshots/screenshot-desktop-5.png"><img src="images/screenshots/screenshot-desktop-5.png" alt="Rename a nested key in every note at once" width="600"></a>
<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/screenshots/screenshot-mobile-1.png"><img src="images/screenshots/screenshot-mobile-1.png" alt="Without the plugin: nested values have nowhere to go" width="270"></a>
<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/screenshots/screenshot-mobile-2.png"><img src="images/screenshots/screenshot-mobile-2.png" alt="With it: every nested key on its own row" width="270"></a>
<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/screenshots/screenshot-mobile-3.png"><img src="images/screenshots/screenshot-mobile-3.png" alt="Arrays nest too, including arrays of objects" width="270"></a>
<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/screenshots/screenshot-mobile-4.png"><img src="images/screenshots/screenshot-mobile-4.png" alt="Cut, copy, paste or remove any node" width="270"></a>
<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/screenshots/screenshot-mobile-5.png"><img src="images/screenshots/screenshot-mobile-5.png" alt="Show long keys in full instead of truncated" width="270"></a>
</div>

</details>

<!-- markdownlint-enable MD033 -->

## Demo vault

**The documentation is a demo vault.** Every feature has a note whose own frontmatter demonstrates it — open the note, look at the Properties panel, and you are looking at the feature.

**[Start reading here](<./demo-vault/00 Start.md>)** — it is plain markdown, so it works on `GitHub` with nothing installed.

A copy of the vault ships with every release. You can access it via any of the following:

1. Running the **`Nested Properties`: Open demo vault** command, on desktop. The command is not available on mobile, so use the next option there.
2. Downloading `nested-properties-demo-vault.zip` from the [Releases](https://github.com/mnaoumov/obsidian-nested-properties/releases). It unzips into a single `nested-properties-demo-vault-<version>` folder.
3. Browsing its source in [`demo-vault/`](./demo-vault/README.md) in this repository.

## What it does

- **Nested objects and arrays as a tree** in the Properties panel, collapsible to any depth. [01 Nested objects](<./demo-vault/01 Nested objects.md>) · [02 Nested arrays](<./demo-vault/02 Nested arrays.md>) · [05 Deeply nested and scrolling](<./demo-vault/05 Deeply nested and scrolling.md>)
- **Mixed and complex shapes** — lists holding different types, and arrays of objects. [03 Mixed lists](<./demo-vault/03 Mixed lists.md>) · [04 Array of objects](<./demo-vault/04 Array of objects.md>)
- **Edit in place** — add, remove and reorder entries from the context menu, and change a nested property's type without rewriting the YAML. [06 Context menu actions](<./demo-vault/06 Context menu actions.md>) · [07 Changing property types](<./demo-vault/07 Changing property types.md>)
- **Key suggestions from the rest of the vault** — when you add a property inside a nested object, the keys other notes use at the same place are suggested, most used first: under `book`, the `author` and `year` your other notes give their books. The keys the object already has are left out, and every item of a list counts as the same place.
- **Type a nested value from the keyboard** — enter `{ author: Jane, year: 2024 }`, `[a, b]`, `[]` or `[{ title: Intro }]` as a property's value and press Enter, and it becomes an object, a list or a list of objects. [12 Typing nested values](<./demo-vault/12 Typing nested values.md>)
- **Keyboard navigation** — move through the tree, open and close it, edit a value, add an entry and remove one with the keys Obsidian uses for its own properties. [13 Keyboard navigation](<./demo-vault/13 Keyboard navigation.md>)
- **Edit a frontmatter line in a form** — in Source mode, with the cursor on a `key: value` line of the frontmatter, `Nested Properties: Edit property line` opens a small form with the key and the value, ready to type the value. See [Editing a property line](#editing-a-property-line).
- **Rename or delete a nested key across the whole vault**, not just in the note you are looking at. On desktop, with the vault in a `git` repository, the **Should commit bulk operations** setting records each run as `git` commits, and the **Undo a bulk operation...** command reverts one. [09 Vault-wide rename and delete](<./demo-vault/09 Vault-wide rename and delete.md>)
- **Find them** — search nested properties the way you search anything else. [10 Search nested properties](<./demo-vault/10 Search nested properties.md>)
- **Use them in Bases** — pick `book.author` as a column, sort by it, and edit it right in the table cell, with no formula. [14 Nested properties in Bases](<./demo-vault/14 Nested properties in Bases.md>)
- **See the full key** of a nested entry when the short name is ambiguous. [08 Full key display](<./demo-vault/08 Full key display.md>)
- **Read it without opening it** — a collapsed property shows a one-line preview of its content, and you can choose how many levels arrive expanded, vault-wide or per note. [11 Initial expand level](<./demo-vault/11 Initial expand level.md>)

### Initial expand level

A nested property arrives **collapsed** by default, and a collapsed row is readable on its own: it shows a one-line preview of its content rather than an opaque `{ ... }`, with any complex value inside it elided so the row stays one line tall.

If you would rather some of it arrived already open, set **Settings → `Nested Properties` → Initial expand level** — `1` opens the nested property but not its children, `2` opens the children too, and so on. An array index counts as a level of its own, so in `generated.foo.0` the array item sits one level below `generated.foo`.

A note can override the setting for itself:

```yaml
---
nestedProperties:
  initialExpandLevel: 2
---
```

### Typing nested values

A text value written as a one-line YAML collection becomes the value it describes when you press Enter or leave the field, and opens so you can keep editing it:

- `{ author: Jane, year: 2024 }` becomes an object, and `{}` an empty one;
- `[a, b]` becomes a list, and `[]` an empty one, with the cursor in it so you can type the next item straight away;
- `[{ title: Intro }, { title: Outro }]` becomes a list of objects;
- `{author:Jane}` works too: the space after a key's colon is optional.

It works on a nested text entry as well as on a top-level property. A top-level list is shown with Obsidian's own **List** widget for that note only: the property's type is not changed, so other notes are not affected. If the property is set to **Text** for the whole vault, Obsidian marks the list with its usual type-mismatch warning, as it does for a list written in Source mode. An empty list is saved the way Obsidian saves an empty **List**, as an empty value.

Ordinary text is left alone: a whole value that is one wikilink such as `[[Note]]`, placeholders such as `{{date}}`, and anything that is not valid YAML stay as typed. Inside a list YAML's rules apply, so a link there is written in quotes: `["[[a]]", "[[b]]"]` is a list of two links, while `[[a], [b]]` is a list of two lists. To keep a value like `{ a: 1 }` as text, turn off **Settings → `Nested Properties` → Should convert flow collections**.

### Keyboard navigation

A nested property works like a list of rows, and an object or list row opens onto its children. With a row focused, the keys are the ones Obsidian already uses for its own properties:

| Key | On a row |
| --- | --- |
| **↓** or **j**, **Tab** | Next row, skipping the rows inside anything collapsed |
| **↑** or **k**, **Shift+Tab** | Previous row |
| **Enter**, **Space** or **→** | Edit a value; on an object or list, open it and go to its first row |
| **A** / **i** | Edit a value with the cursor at its end / start |
| **←** | Close an open object or list; otherwise go to the row it sits in |
| **Delete** (**Cmd+Backspace** on macOS) | Remove the entry |
| **o** | Add a property (or an item) next to this one |
| **Shift+F10** or the **Menu** key | Open the row's menu |

**Add property** and **Add item** take the focus too, and **Enter** or **Space** presses them. A value finished with **Enter** hands the focus back to its row.

### Editing a property line

When you edit the frontmatter as text (Source mode, or **Properties in document** set to **Source**), put the cursor on a top-level `key: value` line and run `Nested Properties: Edit property line`, from the command palette or the editor's right-click menu. A form opens at the cursor with the **Key** and the **Value**, and the value is already selected, so you can type straight away. **Enter** saves, **Escape** cancels.

- Only that one line is rewritten, as one undo step. The rest of the frontmatter, comments included, is left exactly as it was, and a comment after the value stays where it was.
- The value is quoted only when YAML needs it: `[[Note]]`, `a: b`, or `42` typed into what was a text value. A list written as `[a, b]` is edited as written.
- If the property has a type in Obsidian, the value is checked against it: a number, `true` or `false` for a checkbox, `YYYY-MM-DD` for a date.
- Changing the key renames the property in place, so the order of the properties is kept. A key that another property of the note already has, in any letter case, is refused.
- A value that runs over several lines, such as a list written one item per line or a nested property, is not edited here; use the Properties view for it.
- Before anything is written, the edited frontmatter is read back: if YAML would read the line differently from what you typed, or another property would change, nothing is written and a notice says why.

## See also

[My other Obsidian resources](https://mnaoumov.dev/obsidian/)

| Plugin | Features | How `Nested Properties` differs |
| --- | --- | --- |
| [`Better Properties`](https://github.com/unxok/obsidian-better-properties) | Unlisted; additional property types and per-property settings; object type | Narrower focus: nesting; vault-wide rename/delete, search and Bases columns |
| [`Electronic Lab Notebook`](https://github.com/fcskit/obsidian-eln-plugin) | Unlisted; lab-notebook note templates; nested metadata editor in a side panel or in a code block showing one branch | Narrower than it: no templates; edits nested values in the Properties editor itself; vault-wide rename/delete, search and Bases columns |
| [`Nested Frontmatter`](https://github.com/tonyxiao/obsidian-nested-frontmatter) | Unlisted; read-only nested Properties rows; clickable links | Same nesting goal; editable values |
| [`Nested Frontmatter Properties`](https://community.obsidian.md/plugins/nested-frontmatter-properties) | Nested object/array rows in the Properties panel; add/remove keys and items | Broader nesting UI: collapsible tree, type changes, keyboard navigation; vault-wide rename/delete, search and Bases columns |
| [`Solenoid Properties`](https://community.obsidian.md/plugins/solenoid-properties) | List/table/frame/cube property types; popup editor for nested tabular YAML | Broader nesting scope: arbitrary nested objects and arrays |
| [`YAML Editor`](https://community.obsidian.md/plugins/yaml-editor) | YAML text editor; frontmatter, blocks and files; completion, folding, snippets | Alternative UI: edits nested values through Properties rows |
| [`YAML Properties`](https://community.obsidian.md/plugins/yaml-properties) | Replaces in-note Properties with editable YAML text | Alternative UI: keeps Properties and gives each nested key a row |

Last searched for similar plugins on 2026-11-27.

## Installation

The plugin is available in [the official Community Plugins repository](https://community.obsidian.md/plugins/nested-properties).

### Beta versions

To install the latest beta release of this plugin (regardless if it is available in [the official Community Plugins repository](https://community.obsidian.md) or not), follow these steps:

1. Ensure you have the [BRAT plugin](https://community.obsidian.md/plugins/obsidian42-brat) installed and enabled.
2. Click [Install via BRAT](https://intradeus.github.io/http-protocol-redirector?r=obsidian://brat?plugin=https://github.com/mnaoumov/obsidian-nested-properties).
3. An Obsidian pop-up window should appear. In the window, click the `Add plugin` button once and wait a few seconds for the plugin to install.

## Debugging

By default, debug messages for this plugin (id: `nested-properties`) are hidden.

If you need to enable them refer to the [documentation](https://mnaoumov.dev/obsidian-lib/guides/debugging/).

## Changelog

All notable changes to this project will be documented in the [CHANGELOG](./CHANGELOG.md).

## Contributing

Contributions are welcome — see [CONTRIBUTING](./CONTRIBUTING.md) to get set up.

## Support

<!-- markdownlint-disable MD033 -->

<a href="https://www.buymeacoffee.com/mnaoumov" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="60" width="217"></a>

<!-- markdownlint-enable MD033 -->

### Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/mnaoumov/obsidian-nested-properties/issues/new/choose), not as blank issues.

To report a bug from inside Obsidian, run the **`Nested Properties`: Report a bug** command. It opens the bug form with the plugin version, the Obsidian version and your operating system already filled in.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/mnaoumov/obsidian-nested-properties/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the plugin version, the Obsidian version and your operating system.

## License

© [Michael Naumov](https://github.com/mnaoumov/)
