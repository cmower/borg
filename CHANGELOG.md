# Changelog

## 3.0.0

**Upgrading from Borg 2** — Your existing `.borg` documents open without conversion. Update every device that uses the same library before pinning or reordering Org or linked files. Borg 2 cannot read the new entries in the workspace order and pins. It also won’t show text written above the first section.

- Edit existing `.org` files in place alongside `.borg` documents. Switch to **Source** for advanced Org syntax, edit tables visually and choose **Save as** to make a copy in another format. **Import** still leaves the original file untouched.
- Connect additional folders, subfolders or individual files in the installed editions and in desktop Chrome and Edge. Choose which folders contribute to Agenda and Review. Moving a document between folders moves the file on disk.
- Compare external edits with your draft, review up to 20 earlier versions and save a separate copy when resolving conflicts. Borg pauses saving when it detects an Emacs lock or recent auto-save. Connect the containing folder for access to these files.
- Write directly below the document title, even without sections. Use **Σ** to insert equations and click an equation to change between inline and display maths, add a number or edit the LaTeX.
- Try the [demo](https://borgmode.app/demo/) without signing up. Firefox can keep a local browser library. Use **Export** to back it up before clearing site data.

**Before updating**, back up your files and close other editors. The library ZIP covers the primary folder. Back up linked locations and external attachments separately. Read the [guide](https://borgmode.app/docs/) for details.

## 2.2.1

- Ctrl+B toggles bold on selected text in Borg Desktop, including when Emacs navigation is enabled. With Emacs navigation on and no selection, it still moves back one character.
- Keep the chosen colour when making text bold. Pasted styles with missing or unsupported colours now fall back to the default so saving can continue.
- Use consistent line spacing when indenting and returning from nested bullets, checklists and numbered lists.

## 2.2.0

- Stage tested installers directly in a draft GitHub release to avoid duplicate Actions artifact storage. Publish only after every platform succeeds and all checksums are verified. Retain installer downloads for the latest three releases, preserving older release notes and Git tags.

- Add a Templates workspace for reusable nested section outlines, text and date variables, and relative deadlines or scheduled dates. Include an editable procurement example and a live insertion preview. Right-click a section + to choose a template; each insertion creates ordinary independent sections and supports structural undo. Keep templates in the local library and ZIP backups across all editions.
- Add native desktop right-click editing menus with spelling suggestions and Add to dictionary. Preserve Borg’s custom menus for sections, documents and tables.
- Move the document-level add button beside the title. Put document details, fold controls and exports in a compact menu, remove “Expand to read”, and reduce section spacing.
- Add justified text with automatic hyphenation and progressive pretty wrapping, retaining alignment in archived documents and PDF exports. Browser typography remains native and editable; it does not implement TeX’s paragraph-breaking algorithm.

## 2.1.2

- Copy selected images as PNG data with Ctrl/Cmd+C, ready to paste into other image-capable apps or back into Borg. Preserve cropping, borders and rounded corners in the copied image in both browser and desktop editions.
- Cut an image only after the clipboard write succeeds; retain it and show an error if copying fails.

## 2.1.1

- Make agenda timeline dates clickable, scrolling to the matching date or task and respecting the fixed header. Support keyboard activation and reduced-motion preferences.
- Remove the next-deadline heading, place the weekend key alongside the other legends, and distinguish missed deadlines (rose), today (amber), and upcoming tasks (blue).
- Limit optional desktop Emacs support to navigation and selection. Keep native copy, cut, paste, undo and redo shortcuts, including rich text and images. Remove the internal kill/yank clipboard and custom text clipboard bridge.
- Name Windows downloads Assimilate-win32-x64.exe and Assimilate-desktop-win32-x64.exe to match the platform-qualified macOS and Linux downloads. Existing installations still upgrade in place.

## 2.1.0

- Add CANCELLED alongside TODO and DONE, with an editable cancellation date. Closed agenda tasks include both outcomes, and cancelled tasks are excluded from open counts and overdue alerts. Convert existing NEXT and WAITING tasks to TODO without losing their content.
- Report cancellations separately from completions, including cancellation dates, task lists, and tag/priority summaries. Cancelling a repeating task keeps it closed and retains its earlier completion history. Preserve CANCELLED/CANCELED and CLOSED dates during Org import.
- Make TODO badges warm amber and lightly tint task headers and outline entries by status: amber for TODO, green for DONE, and muted violet for CANCELLED.
- Add a compact agenda day timeline, weekend shading, daily task counts, a today marker and relative deadline labels. Keep longer ranges bounded instead of adding empty task rows.
- Fix the desktop clipboard bridge for the bundled Electron API. Support screenshot paste in Emacs mode with Ctrl+V, retaining page-down behaviour for a text clipboard; accept desktop image clipboard items and preserve rich system clipboard copies. Check native text, HTML and image clipboard transfers on every release platform.

## 2.0.1

- Add Emacs undo with Ctrl+/, Ctrl+_ and Ctrl+X then U; support redo with Ctrl+Shift+/ or Ctrl+G followed by undo. Ctrl+V and Alt+V page down/up in Emacs mode, while Ctrl+Y yanks copied text.
- Copy formatted selections and killed text to the system clipboard as well as Borg's internal buffer, so Alt+W works when pasting into other applications. Keep normal browser shortcuts when Emacs mode is disabled.
- Highlight open TODO, NEXT and WAITING tasks in the document outline with a subtle theme-coloured background, an open circle and a status label.

## 2.0.0

- Add Borg Desktop for Windows, macOS and Linux, with a dedicated sandboxed window and optional Emacs bindings. Keep the original browser-launching installers and the static browser edition, with additional desktop installers in each release.
- Give the desktop edition separate installation folders, settings and shortcuts. Both editions use the same document format and can open an existing library.
- Save pending edits before closing the desktop window; keep it open if saving fails. Require the desktop window to close before upgrading its installed files.
- Fix Emacs previous/next-line movement across paragraph spacing, wrapped lines and short lines, preserving the desired horizontal position and selection mark. Remove Emacs settings and overrides from browser editions.
- Make inline timestamps paler while retaining bold text and editable dates.

## 1.1.0

- Move Document, Agenda, Review and Archive into a fixed, collapsible top bar. Widen the sidebar, reduce document margins, and give pinned documents a collapsible scrolling area while keeping the main list roomy.
- Add local library settings for colour presets, custom accent/page/sidebar colours, text size, sidebar and document width, compact lists, and optional common Emacs bindings. Settings travel with library ZIP backups.
- Add linkable date headings at the start of ordinary paragraphs and subtle inline dates within text. The timestamp picker can choose either style explicitly; both dates remain editable and support undo.
- Add reversible image cropping with draggable corners and precise edge controls, optional borders with width/colour controls, and rounded corners. Preserve originals and show the result in documents, reference previews, archives and PDFs.
- Open Find anything with Ctrl/Cmd+F; Ctrl/Cmd+Shift+F also works while Emacs forward-character is enabled in the editor.


## 1.0.0

- Add a browser edition alongside the existing desktop installers. A static HTTPS site can open a selected local folder in desktop Chrome or Edge; no Borg server, account, or note uploads are needed.
- Share the existing `.borg` format and storage logic across editions, including images, history, folders, archive, Trash, Org/ZIP imports, references, agenda and completion reviews. Existing libraries need no conversion.
- Remember the browser's folder connection and reopen it automatically when permission remains granted. Provide reconnect, switch/disconnect and forget controls. Browser note contents are not persisted in browser storage.
- Integrate the local-folder experiment's autosave: save after an 800 ms pause and at least every five seconds during continued editing, and flush when the tab is hidden or before switching documents/folders. Failed saves keep edits available to download.
- Keep code editing and highlighting in both editions; code execution and interpreter selection remain in the locally hosted desktop app.
- Release `Borg-browser.zip` and a checksum with the Windows, macOS and Linux installers. This prepares future hosting without publishing a site or changing repository visibility.

## 0.6.5

- Show “Completed on” with the recorded date beneath completed task headings, even when folded, and in Agenda’s Done view, archived documents, and document PDF exports. Reopening a task removes the label; historical tasks with an unknown completion date remain undated.
- Add Next fortnight and This month agenda tabs, including overdue tasks.
- Sort the Done view by recent or oldest completion, deadline, priority, title, or document. The selected order is remembered in this browser; recently completed is the default.
- Fix Delete at the end of a list turning the following paragraph into a new bullet. Blank paragraphs are removed; text joins the current item with its formatting preserved.

## 0.6.4

- Choose a date and optional time when inserting a note timestamp, and click any existing timestamp to edit it. Ctrl/Cmd+; still inserts today immediately.
- Use Ctrl/Cmd+Z to undo drag-and-drop and dialog section moves, including moves between documents with their subsections and references. Dismissing the move notification does not remove the shortcut.

## 0.6.3

- Type `- [ ] ` followed by text to start a checklist. Bullet and checkbox markers render once the item text starts; checked and partly checked markers are supported too.
- Keep the section Delete button last, on the outer edge of the heading controls.
- Display note timestamps as readable dates in the normal text font, including imported timestamps.
- Preserve list structure and rich formatting when copying or cutting to other editors. Plain-text paste retains bullets, numbering, checkbox states, and nested indentation.

## 0.6.2

- Complete issue #1 with a collapsible archived-document list beside Archive in the sidebar. Search archives, open them read-only, and use their context menu to restore, duplicate, export, or move to Trash.
- The archive list scrolls independently, closes on outside click or Escape, and updates immediately when a document is archived or restored.


## 0.6.1

- Use Ctrl/Cmd+; to insert note timestamps, avoiding Chrome's reopen-tab shortcut. The toolbar button remains available.


## 0.6.0

- Import Org planning dates and completion dates without leaving metadata in the body; convert checklists, note timestamps, and links between documents imported together.
- Add editable checklists and styled timestamps (Ctrl/Cmd+;).
- Archive documents in a read-only viewer, exclude them from Agenda, and retain completed work in Review. Archives travel with library ZIPs.
- Delete sections directly from their heading, with immediate Ctrl/Cmd+Z undo. Wrap long headings and fix word deletion in document titles.
- Keep pinned documents above the independently scrolling library. Add folder context menus, including creating documents inside a folder.
- Select multiple Trash entries for permanent deletion. Remove the empty-editor placeholder.
- Simplify the download table and explain the processor-specific installer choices.


Versions use **major.minor.patch**. Breaking changes increment the major version
and are explained in the release notes. Compatible features increment the minor
version and fixes increment the patch version.

## 0.5.0

- Replace the table header-row toggle with cell shading: preset/custom colours
  and No shading for selected cells, rows, columns, or a whole table.
- Preserve table structure and selections, including merged cells. Shading saves
  with documents, survives ZIP transfers, supports Undo, and appears in PDFs.

## 0.4.1

- Show row and column controls beside the selected table, with a direct Edit table
  button for captions and further options. Keep options open for successive edits.
- Save caption changes as you type, preserve cell selections, and allow Undo.
- Right-click table cells for row, column, caption, and table actions.
- Simplify the README to installation, launching, and updating on each OS.

## 0.4.0

- Drag sections above, below or inside other headings; drop onto sidebar documents
  to move between files. Nested content, tasks and completion history move together.
- A searchable, collapsible Move section picker supports precise placement in any
  document, with visible sibling up/down arrows and safe nesting limits.
- Update links to moved sections, figures, tables and equations across readable
  documents. Preserve object IDs unless an imported copy causes a collision.
- Undo section moves with conflict checks. Journal multi-document saves and recover
  interrupted moves on restart; keep original files in revision history.

## 0.3.0

- Versioned GitHub Releases with five platform installers, checksums and upgrade
  instructions, published only after every build and installer check passes.

- Quick todo capture from any view, with Ctrl/Cmd+Shift+Enter as a shortcut.
- Send a task to any document or the automatic Quick inbox, with optional notes,
  dates, priority, tags and recurrence. Captures appear in Agenda immediately.
- Saving keeps the current view open and offers a link to the task. Concurrent
  captures preserve existing edits; retrying a capture does not duplicate it.

## 0.2.0

- Repeating tasks with daily, weekly, monthly and yearly intervals. Choose a fixed
  schedule, count from completion, or advance one occurrence at a time.
- Completing a repeat logs the occurrence, reopens TODO and advances its dates.
  Month-end and leap-day anchors are retained on fixed schedules.
- Collapsible completion histories with dates and recording times. Review counts
  each occurrence, labels repeating tasks and preserves historical tags/priority.
- Review filters for repeating and one-off tasks; correct a logged completion date
  without changing the next occurrence. Repeating labels also appear in PDFs.
- Import standard Org `+`, `++` and `.+` day/week/month/year repeaters. Unsupported
  or conflicting repeat rules remain visible as text with an import warning.
- Display the app version in Help. Assimilate identifies upgrades/reinstalls and
  rejects older installers. Updates preserve the library and its selected folder.

## 0.1.0

- Initial Borg editor, agenda, review, rich content, Org/ZIP import, folders,
  document references, code execution and PDF exports.
- Assimilate installers for Windows x64, macOS arm64/x64 and Linux arm64/x64,
  including a runtime, document-folder choice and optional desktop shortcut.
