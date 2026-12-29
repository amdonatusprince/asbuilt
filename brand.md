# Asbuilt brand

## Idea

As-built drawings are corrected by hand in red. The logo is an A with a red line drawn across it, and the product marks corrections the same way.

**Red marks what a person must look at:** a correction, a conflict, a danger or an error. Nothing else is red.

## Logo

| File | Use |
| --- | --- |
| `public/brand/asbuilt-logo.svg` | On light backgrounds |
| `public/brand/asbuilt-logo-white.svg` | Default. The app is dark |
| `public/brand/asbuilt-mark.svg` | Small spaces |
| `public/brand/icon.svg` | Browser tab and app icon |

Each file also has a PNG version for slides, video and social posts. Use the SVG in the app.

Leave clear space around the logo equal to the height of the red line times two. Do not recolor, stretch or outline it. Smallest size: 16 px high for the mark, 20 px for the full logo.

## Tokens

All tokens live in `app/globals.css`. Do not write colors, radii or font sizes directly in a component.

| Token | Value | Use |
| --- | --- | --- |
| `ground` | `#0E1215` | Every page |
| `background` | `#182026` | Sheets on the ground: rows, fields, finished work |
| `popover` | `#212B32` | What sits above a sheet: dialogs, menus, answers |
| `foreground` | `#E9EEF0` | Text, the one primary button |
| `muted-foreground` | `#A9B5BD` | Secondary text |
| `border` | `#303C44` | Quiet dividers |
| `input` | `#7D8B95` | Edges of fields and outlined buttons |
| `mark` | Red `#FF7056` | Corrections, conflicts, dangers and errors |

Raised surfaces are lighter than what is below them. Every text pair is at least 4.5 to 1. The closest is red on `popover`, at 5.29. Field edges are at least 4.12 to 1.

**Look:** a control room at night, with one red mark on it. The whole site follows the Unvibe rules: no gradients, eyebrows, decorative numbers, side borders or stray lines.

**Highlight:** `Redline` strikes a value out in red and writes the right one beside it. It is the only highlight.

**Motion:** only a correction being made, in under 400 ms. With reduced motion, the result is simply shown.

**Type:** Besley regular for headlines, and B612 regular and bold for everything else. Besley is a Clarendon, the letters cast into machine nameplates. Airbus commissioned B612 for reading cockpit instruments, which suits engineers checking numbers. Body is 16 px, section headings 18 px, page titles 24 to 32 px. Signed-out pages also use `display` and `statement`.

**Spacing:** 4, 8, 12, 16, 24, 32 and 48 px. Use 8 inside a group, 16 between items, 32 between sections.

**Borders:** only around fields and outlined buttons. Rows are sheets with a 2 px gap.

**Corners:** square everywhere.

**Controls:** 44 px high on every screen. A button that is working shows a spinner and keeps its width.

**Icons:** Lucide, 16 px, 2 px stroke. 20 px only in the phone navigation. An icon must carry meaning, not decorate.

**Charts:** straight lines and square marks, in ink. Never color alone.

## Words

| Use | Not |
| --- | --- |
| Request, for what a customer sends | Ticket, case, enquiry |
| Routine, for one kind of request | Automation, workflow, agent |
| Pass on | Escalate, assign, route |
| Match | Score, accuracy |
| Allow, permission | Autonomy, trust level |
| Answer alone | Autopilot, auto-resolve |
| Work | Quote, output |
| Job, for one piece of work | Case, item |
| Recipe | Method, workflow, playbook |
| Record a job | Capture, train |
| Source | Document, input, evidence |
| Field, value | Variable, parameter |
| Version | Revision |
| Change | Override, edit |
| Sign off | Submit, finalize |
| Approve | Promote, publish (for recipes) |
| App | System, toolkit, integration |
| Connect, disconnect | Link, authorize, unlink |

Write short, literal sentences. Buttons name the exact action.

## Components

| Component | Use |
| --- | --- |
| `Page`, `PageHeader`, `Section` | Every page |
| `Sheet` | A raised surface for the one thing that matters most on a page |
| `List` with `ListRow` or `Row` | Every list. `ListRow` is one link, `Row` holds its own controls |
| `Pager` | Every list |
| `FilterTabs`, `FilterSelect`, `SearchField` | Filters, kept in the URL |
| `ActionForm`, `ActionButton` | Every change. Shows a toast at the top right |
| `Redline` | A value that a person or recipe changed |
| `Notice` | Something that stops work, or `info` for a next step |
| `Empty` | A list with nothing in it |
| `Field`, `Select` | Every label, input and menu of choices |
| `AccountPage` | Every signed-out form |
| `RecipeDrawing` | Signed-out pages. Three screens projected onto one recipe, with one line corrected. `wide` or `tall` |
| `PassesDrawing` | Landing page only. Paths through three teams, and one that stops. `tall` on phones |
| `DocumentCheck` | Landing page only |
| `RouteSteps` | The teams of a routine, in order |
| `RecordBar` | Matches in a row, out of how many are needed |
| `Time` | Every date with a time, in the reader's own time zone |
| `Live`, `Refresh` | Pages that change while someone is looking |
| `PublicPage` | What customers see: the form and their own page |
| `RecorderProvider` | Once, in the app frame, so a recording carries on between pages |
| `RecipeForm`, `RecipeView` | Editing and reading a recipe |
| `AppLogo` | A connected app's own logo, or its first letter |
| `ProofGrid` | Matches on past work |
