---
book:
  title: A new book
---
# Key suggestions

When you add a property inside a nested object, the keys your other notes use at the same place are suggested, most used first. Under `book`, you are offered the `author` and `year` your other notes give their books, so a key is spelled the same way in every note.

- The keys the object already has are left out, whatever their letter case.
- Every item of a list counts as the same place, so the items of a list of objects share their suggestions.
- Top-level keys are not suggested here: Obsidian's own **Add property** already suggests those.
- Keys that start with what you have typed come first, then the most used ones, then the rest in alphabetical order.

Pick a suggestion with the arrow keys and **Enter**, or with the mouse. The key is added and the focus moves into its value. **Tab** still adds exactly what you typed.

<!-- obsidian-dev-toolkit-disable-next-line demo-vault-validation/try-it-code-button -- the feature is a suggestion list shown while typing by hand, so a button would skip the very thing this note shows -->
## Try it

**Step 1.** In the Properties panel above, expand `book` and click its **Add property**.

**Step 2.** Type `a`. The list offers `author`, the key [10 Search nested properties](<./10 Search nested properties.md>), [13 Keyboard navigation](<./13 Keyboard navigation.md>) and [14 Nested properties in Bases](<./14 Nested properties in Bases.md>) give their books.

**Step 3.** Press **Enter**. `author` is added to `book`, and the cursor is in its value.

**Start over.** Switch to Source mode and put the properties back as they are shown at the top of this note's source, or re-download the demo vault.
