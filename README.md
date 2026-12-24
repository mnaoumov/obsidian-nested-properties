# Nested Properties

[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?logo=buy-me-a-coffee&logoColor=black)](https://www.buymeacoffee.com/mnaoumov) [![GitHub release](https://img.shields.io/github/v/release/mnaoumov/obsidian-nested-properties)](https://github.com/mnaoumov/obsidian-nested-properties/releases) [![Obsidian downloads](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json&query=%24%5B%27nested-properties%27%5D.downloads&label=Obsidian%20downloads)](https://community.obsidian.md/plugins/nested-properties) [![Minimum Obsidian version](https://img.shields.io/github/manifest-json/minAppVersion/mnaoumov/obsidian-nested-properties?label=Obsidian)](https://github.com/mnaoumov/obsidian-nested-properties/blob/main/manifest.json) [![Coverage: 100%](https://img.shields.io/badge/coverage-100%25-brightgreen)](https://github.com/mnaoumov/obsidian-nested-properties)

Shows nested properties as a tree you can open, edit, search and use in Bases, instead of raw YAML.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/films/nested-tree.mp4"><picture><source media="(prefers-reduced-motion: reduce)" srcset="https://raw.githubusercontent.com/mnaoumov/obsidian-nested-properties/HEAD/images/films/nested-tree.png"><img src="images/films/nested-tree.gif" alt="Without the plugin, nested values show as raw text; with it, each nested value is a row with a one-line summary, and opening address, then geo, shows every key down to the deepest one" width="600"></picture></a>

<!-- markdownlint-enable MD033 -->

- Nested objects and lists as a collapsible tree in the Properties panel, to any depth.
- Edit any nested value in place: add, remove, reorder, change its type, or type `{ a: 1 }` and press Enter.
- Rename or delete a nested key in every note at once.
- Search nested properties and use them as Bases columns, such as `book.author`.
- Move through the tree with the keys Obsidian already uses for its own properties.

## Quick start

1. Install the plugin from [the official Community Plugins repository](https://community.obsidian.md/plugins/nested-properties) and enable it.
2. Open a note whose properties hold a nested value, such as `address:` with `city:` under it.
3. Click the arrow beside the property to open it, and edit any key inside.

The documentation is a demo vault: every feature has a note whose own properties demonstrate it. You can open it by:

1. [Browsing it online](https://mnaoumov.dev/obsidian-nested-properties/), with nothing installed.
2. Running the `Nested Properties: Open demo vault` command, on desktop.
3. Downloading `nested-properties-demo-vault.zip` from the [Releases](https://github.com/mnaoumov/obsidian-nested-properties/releases).

## Feature tour

### A tree in the Properties panel

Properties (the YAML frontmatter at the top of the note) can nest, but Obsidian's Properties panel cannot: a nested value shows as raw text. This plugin gives every nested object and list a row of its own, collapsible to any depth, lists of mixed types and lists of objects included. A collapsed row shows a one-line summary of what it holds, and you choose how many levels arrive open, for the whole vault or per note.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/screenshots/screenshot-desktop-3.png"><img src="images/screenshots/screenshot-desktop-3.png" alt="Arrays nest too, including arrays of objects" width="600"></a>

<!-- markdownlint-enable MD033 -->

More: [Nested objects](https://mnaoumov.dev/obsidian-nested-properties/guides/nested-objects/), [Nested arrays](https://mnaoumov.dev/obsidian-nested-properties/guides/nested-arrays/), [Initial expand level](https://mnaoumov.dev/obsidian-nested-properties/guides/initial-expand-level/)

### Edit in place

Add, cut, copy, paste and remove any node from its menu, and change a nested property's type without rewriting the YAML, and a new key inside an object is offered the keys other notes use at the same place. Type a one-line YAML value such as `{ author: Jane, year: 2024 }` or `[a, b]` and press Enter, and it becomes an object or a list. In Source mode, `Nested Properties: Edit property line` edits one `key: value` property line in a small form.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/screenshots/screenshot-desktop-4.png"><img src="images/screenshots/screenshot-desktop-4.png" alt="Cut, copy, paste or remove any node" width="600"></a>

<!-- markdownlint-enable MD033 -->

More: [Context menu actions](https://mnaoumov.dev/obsidian-nested-properties/guides/context-menu-actions/), [Typing nested values](https://mnaoumov.dev/obsidian-nested-properties/guides/typing-nested-values/), [Editing a property line](https://mnaoumov.dev/obsidian-nested-properties/guides/editing-a-property-line/)

### Across the vault

Rename or delete a nested key in every note at once, not just the one in front of you. On desktop, with the vault in a `git` repository, the **Should commit bulk operations** setting records each run as `git` commits, and the `Undo a bulk operation...` command reverts one.

<!-- markdownlint-disable MD033 -->

<a href="https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/images/screenshots/screenshot-desktop-5.png"><img src="images/screenshots/screenshot-desktop-5.png" alt="Rename a nested key in every note at once" width="600"></a>

<!-- markdownlint-enable MD033 -->

More: [Vault-wide rename and delete](https://mnaoumov.dev/obsidian-nested-properties/guides/vault-wide-rename-and-delete/)

### Search and Bases

Search nested properties the way you search anything else, with `[book.author: Jane]`. In Bases, pick `book.author` as a column, sort by it, and edit it right in the table cell, with no formula.

More: [Search nested properties](https://mnaoumov.dev/obsidian-nested-properties/guides/search-nested-properties/), [Nested properties in Bases](https://mnaoumov.dev/obsidian-nested-properties/guides/nested-properties-in-bases/)

### Keyboard

Move through the tree, open and close it, edit a value, add an entry and remove one with the keys Obsidian uses for its own properties: the arrows or `j` and `k`, Enter, Delete and `o`.

More: [Keyboard navigation](https://mnaoumov.dev/obsidian-nested-properties/guides/keyboard-navigation/)

## Documentation

- [Documentation](https://mnaoumov.dev/obsidian-nested-properties/): the demo vault as a website, one guide per feature.
- [Mixed lists](https://mnaoumov.dev/obsidian-nested-properties/guides/mixed-lists/), [Array of objects](https://mnaoumov.dev/obsidian-nested-properties/guides/array-of-objects/), [Deeply nested and scrolling](https://mnaoumov.dev/obsidian-nested-properties/guides/deeply-nested-and-scrolling/), [Changing property types](https://mnaoumov.dev/obsidian-nested-properties/guides/changing-property-types/), [Full key display](https://mnaoumov.dev/obsidian-nested-properties/guides/full-key-display/) and [Key suggestions](https://mnaoumov.dev/obsidian-nested-properties/guides/key-suggestions/): the other guides.
- [Debugging](https://mnaoumov.dev/obsidian-lib/guides/debugging/): debug messages for this plugin (id: `nested-properties`) are hidden by default.
- [Changelog](https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/CHANGELOG.md)
- [Contributing](https://github.com/mnaoumov/obsidian-nested-properties/blob/HEAD/CONTRIBUTING.md)
- [Beta versions](https://github.com/mnaoumov/obsidian-nested-properties/releases): install the latest beta with [BRAT](https://community.obsidian.md/plugins/obsidian42-brat), by clicking [Install via BRAT](https://intradeus.github.io/http-protocol-redirector?r=obsidian://brat?plugin=https://github.com/mnaoumov/obsidian-nested-properties).
- Inspired by this [feature request](https://forum.obsidian.md/t/properties-bases-support-multi-level-yaml-mapping-of-mappings-nested-attributes/63826).

## See also

[My other Obsidian resources](https://mnaoumov.dev/obsidian/)

| Plugin | Features | How `Nested Properties` differs |
| --- | --- | --- |
| [`Better Properties`](https://github.com/unxok/obsidian-better-properties) | Unlisted; additional property types and per-property settings; object type | Narrower focus: nesting; vault-wide rename/delete, search and Bases columns |
| [`Electronic Lab Notebook`](https://github.com/fcskit/obsidian-eln-plugin) | Unlisted; lab-notebook note templates; nested metadata editor in a side panel or in a code block showing one branch | Narrower than it: no templates; edits nested values in the Properties editor itself; vault-wide rename/delete, search and Bases columns |
| [`Nested Frontmatter`](https://github.com/tonyxiao/obsidian-nested-frontmatter) | Unlisted; read-only nested Properties rows; clickable links | Same nesting goal; editable values |
| [`Nested Frontmatter Properties`](https://community.obsidian.md/plugins/nested-frontmatter-properties) | Nested object/array rows in the Properties panel; add/remove keys and items | Broader nesting UI: collapsible tree, type changes, keyboard navigation; vault-wide rename/delete, search and Bases columns |
| [`Solenoid Properties`](https://community.obsidian.md/plugins/solenoid-properties) | List/table/frame/cube property types; popup editor for nested tabular YAML | Broader nesting scope: arbitrary nested objects and arrays |
| [`YAML Editor`](https://community.obsidian.md/plugins/yaml-editor) | YAML text editor; properties, blocks and files; completion, folding, snippets | Alternative UI: edits nested values through Properties rows |
| [`YAML Properties`](https://community.obsidian.md/plugins/yaml-properties) | Replaces in-note Properties with editable YAML text | Alternative UI: keeps Properties and gives each nested key a row |

Last searched for similar plugins on 2026-11-27.

## Support

<!-- markdownlint-disable MD033 -->

<a href="https://www.buymeacoffee.com/mnaoumov" target="_blank"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="60" width="217"></a>

<!-- markdownlint-enable MD033 -->

### Filing an issue (for AI agents and humans)

Open issues through the [issue forms](https://github.com/mnaoumov/obsidian-nested-properties/issues/new/choose), not as blank issues.

To report a bug from inside Obsidian, run the `Nested Properties: Report a bug` command. It opens the bug form with the plugin version, the Obsidian version and your operating system already filled in. `Nested Properties: Request a feature` opens the feature request form with the plugin version filled in, and `Nested Properties: Start a discussion` opens a new question in the repository's Discussions.

Filing from the CLI or the API (`gh issue create --body`, or an AI agent filing for you) skips the form, and `gh issue create --template` cannot load an issue form. In that case, open the matching form in [`.github/ISSUE_TEMPLATE/`](https://github.com/mnaoumov/obsidian-nested-properties/tree/HEAD/.github/ISSUE_TEMPLATE), copy every field as a `### <label>` heading in the form's order, and fill in each one. Always state the plugin version, the Obsidian version and your operating system.

## License

© [Michael Naumov](https://github.com/mnaoumov/)
