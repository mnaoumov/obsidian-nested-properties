---
status: draft
rating: 4
due: 2026-12-31
---
# Editing a property line

When you edit the frontmatter as text (Source mode, or **Properties in document** set to **Source**), put the cursor on a top-level `key: value` line and run `Nested Properties: Edit property line`, from the command palette or the editor's right-click menu. A form opens at the cursor with the **Key** and the **Value**, and the value is already selected, so you can type straight away. **Enter** saves, **Escape** cancels.

- Only that one line is rewritten, as one undo step. The rest of the frontmatter, comments included, is left exactly as it was, and a comment after the value stays where it was.
- The value is quoted only when YAML needs it: `[[Note]]`, `a: b`, or `42` typed into what was a text value. A list written as `[a, b]` is edited as written.
- If the property has a type in Obsidian, the value is checked against it: a number, `true` or `false` for a checkbox, `YYYY-MM-DD` for a date.
- Changing the key renames the property in place, so the order of the properties is kept. A key that another property of the note already has, in any letter case, is refused.
- A value that runs over several lines, such as a list written one item per line or a nested property, is not edited here; use the Properties view for it.
- Before anything is written, the edited frontmatter is read back: if YAML would read the line differently from what you typed, or another property would change, nothing is written and a notice says why.

<!-- obsidian-dev-toolkit-disable-next-line demo-vault-validation/try-it-code-button -- the feature is a form opened from the cursor in Source mode, so a button would skip the very thing this note shows -->
## Try it

**Step 1.** Switch this note to Source mode, so the frontmatter shows as text.

**Step 2.** Put the cursor on the `status: draft` line and run `Nested Properties: Edit property line` from the command palette.

**Step 3.** Type `done` and press **Enter**. The line now reads `status: done`, and the rest of the frontmatter is unchanged.

**Step 4.** On the `rating: 4` line, run the command again, type `five` and press **Enter**. If `rating` has the **Number** type in this vault, the form refuses it with a notice; otherwise the value is saved quoted, so it stays text.

**Start over.** Put the frontmatter back as it is shown at the top of this note's source, or re-download the demo vault.
