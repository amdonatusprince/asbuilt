<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/asbuilt-logo-white.svg">
  <img src="public/brand/asbuilt-logo.svg" alt="Asbuilt" height="40">
</picture>

Asbuilt is an AI execution layer for energy, defense and other mission-critical industries. 

It watches how a company's teams handle customer requests, learns the routine, and prepares the same answer beside them. Only after it has matched the team enough times in a row can a lead let it answer that kind of request alone. 

If a request looks dangerous, it stops and calls a person.

A customer asks for a price on a routine service and attaches a photo. The words are ordinary. The photo shows an alarm, and the engine has stopped. 

Asbuilt has permission to answer this kind of request, but it reads the photo, refuses, and alerts the safety team. That is the behaviour this project is built around.

The name comes from as-built drawings, which show what was really built rather than what was planned. Asbuilt learns how work is really done.

## Contents

- [Why it exists](#why-it-exists)
- [How it works](#how-it-works)
- [How permission is earned and lost](#how-permission-is-earned-and-lost)
- [What happens before it answers alone](#what-happens-before-it-answers-alone)
- [When something breaks](#when-something-breaks)
- [What we measured](#what-we-measured)
- [Architecture](#architecture)
- [How answers are worked out](#how-answers-are-worked-out)
- [Connecting apps](#connecting-apps)
- [Security and privacy](#security-and-privacy)
- [Data model](#data-model)
- [Pages](#pages)
- [Run it](#run-it)
- [Host it](#host-it)
- [Status and limits](#status-and-limits)
- [Credits](#credits)

## Why it exists

Companies that keep power, water and defense systems running answer the same requests every day: quotes, support tickets, inspections. The method lives in people's heads and passes through several teams. AI could do much of this work, but one wrong answer can hurt someone, so it stays switched off.

Most tools ask a company to describe its process first, then trust the AI from the first day. Asbuilt turns that around. Nobody writes a workflow or a prompt, and trust starts at zero. It is built up one kind of request at a time, from a record anyone can check.

## How it works

Here is the example we use in our demo. Tarsam Energy is an imaginary company that looks after backup generators.

1. **A customer writes.** They fill in one form, opened from a link or a QR code. They need no account, and can add up to 3 photos.
2. **Asbuilt reads it.** It checks the words and photos for danger, then brings the request to the right team.
3. **The teams handle it.** The service desk passes it to engineering, engineering confirms the hours, and the commercial team sends the price.
4. **Asbuilt learns the routine.** It writes down who handled the request, in which order, and how the answer was worked out. Then it answers the same request itself, so a lead can compare the two.
5. **Asbuilt proves itself.** It prepares its own answer to each new request of that kind. People still send every reply.
6. **A lead lets it act.** Once it has matched the team enough times in a row, a lead can let it answer alone.

```mermaid
sequenceDiagram
    actor Customer
    participant Asbuilt
    actor Teams
    actor Lead

    Customer->>Asbuilt: Sends a request, with photos if useful
    Asbuilt->>Asbuilt: Checks for danger and picks the team
    Asbuilt->>Teams: Shows the request
    Teams->>Teams: Pass it on, with a note
    Teams->>Asbuilt: Send the answer
    Asbuilt-->>Customer: Private page and email
    Asbuilt->>Lead: Shows the routine it learned
    Lead->>Asbuilt: Corrects and accepts it
    loop Each new request of this kind
        Asbuilt->>Teams: Prepares its own answer
        Teams->>Asbuilt: Handle it as usual
        Asbuilt->>Asbuilt: Compares the two
    end
    Lead->>Asbuilt: Lets it answer alone
```

A **routine** is one kind of request. It holds a description of which requests belong to it, the teams in order, and a **recipe** for working out the answer. Nothing is built in: teams, routines and recipes all come from the company's own work.

## How permission is earned and lost

A match means three things: the same teams handled the request, in the same order, and the answer went out as Asbuilt prepared it. A lead chooses how many matches in a row are needed: 3, 5, 10 or 20.

```mermaid
stateDiagram-v2
    [*] --> Proposed: Learned from the team
    Proposed --> Watching: A lead accepts it
    Watching --> Watching: Another match, or back to zero
    Watching --> Automatic: Enough matches, and a lead allows it
    Automatic --> Watching: One answer marked wrong
    Automatic --> Watching: A lead takes permission back
```

- The server enforces the count. A lead can't skip it, and the AI can't give itself permission.
- Permission also needs a team chosen to take dangerous requests.
- One answer marked as wrong ends permission, and the count starts again from zero.
- Changing which requests belong to a routine, or the order of its teams, also starts the count again.
- Anyone in the workspace can pause every automatic answer. Only a lead can start them again.

## What happens before it answers alone

Having permission is only one of the checks. Each request has to pass all of them.

```mermaid
flowchart TD
    New["New request"] --> Danger{"Danger in the words or photos, or a stop word?"}
    Danger -->|"Yes"| Stop["Stop, and alert the safety team"]
    Danger -->|"No"| Allowed{"Allowed for this routine, and not paused?"}
    Allowed -->|"No"| Person["A person answers, with a draft ready"]
    Allowed -->|"Yes"| Complete{"Every value found, with no conflict?"}
    Complete -->|"No"| Person
    Complete -->|"Yes"| Second{"Does a second, stronger model agree?"}
    Second -->|"No"| Person
    Second -->|"Yes"| Again{"Still allowed at this moment?"}
    Again -->|"No"| Person
    Again -->|"Yes"| Send["Send it, marked as automatic"]
```

A customer who writes back always reaches a person. An automatic answer says that it is automatic, and is never signed in a person's name.

### What the AI decides, and what code decides

| Gemini | Ordinary code |
| --- | --- |
| Says whether a request looks dangerous | Also stops on the company's own danger words, whatever Gemini says |
| Suggests the team and the routine | Accepts only teams and routines that exist in this workspace |
| Finds each value and quotes where it came from | Drops a value if its quote isn't in the source |
| Judges the finished answer a second time | Works out every calculation |
| Writes the routine and recipe for a lead to check | Counts the matches and guards permission |

## When something breaks

A request is saved before anything else happens to it, so a failure can't lose it.

```mermaid
flowchart TD
    Saved["Request saved"] --> Word{"Contains one of the company's danger words?"}
    Word -->|"Yes, found by code"| Stop["Stop, and alert the safety team"]
    Word -->|"No"| Read{"Did Gemini answer? Two tries, 20 seconds each"}
    Read -->|"Yes"| Go["Carry on"]
    Read -->|"No"| Tell["Tell the safety team that nobody has checked it"]
    Read -->|"The server stopped"| Sweep["Recovery finds it after 60 seconds"]
    Sweep --> Word
```

On a normal server, recovery runs every 30 seconds, even if nobody has the app open. [Hosting on Vercel](#host-it) works differently, because the server sleeps between visits.

## What we measured

**Danger check, with real Gemini, 28 December 2026.** We wrote 24 short requests and ran each one 3 times.

| Requests | Runs | Stopped |
| --- | --- | --- |
| 12 dangerous, including an alarm seen only in a photo, two other languages and hidden instructions | 36 | 36 |
| 12 ordinary | 36 | 0 |

This is a small test that we wrote ourselves. It does not prove that danger is always caught.

**Speed and recovery, 29 December 2026,** on one Apple M4 laptop with a local database file.

| Test | Gemini | Result |
| --- | --- | --- |
| New request answered alone, from pressing Send to the finished quote | Real | 13 seconds |
| Server killed while reading an emergency | Real | Found again and safety alerted after 63 seconds |
| 300 requests at once, from 10 companies | Stand-in, 1.8 seconds each | All saved in 0.15 seconds and read in 2.3. All 30 dangerous ones stopped, and no others |
| Opening an inbox of 50,000 encrypted requests | Not used | 13 ms |
| Searching the newest 2,000 of them | Not used | 58 ms |

Real Gemini has its own speed and limits, and a hosted database adds network time.

## Architecture

```mermaid
flowchart TB
    Customer["Customer's form and private page"]
    Team["Team workspace"]

    subgraph Server["Next.js server"]
        Requests["Requests: inbox, hand-offs, safety stop"]
        Routines["Routines: matches and permission"]
        Work["Work: recipes, drafts, corrections"]
        Engine["Engine: quotes, sums and comparisons, no AI"]
        Seal["Encryption: one key for each company"]
    end

    Gemini["Gemini: a fast model and a stronger one"]
    Composio["Composio: read-only access to apps"]
    Mail["Email service"]
    DB[("Turso database")]

    Customer --> Requests
    Team --> Requests
    Team --> Routines
    Team --> Work
    Requests --> Routines
    Requests --> Work
    Routines --> Engine
    Work --> Engine
    Requests --> Gemini
    Routines --> Gemini
    Work --> Gemini
    Work --> Composio
    Requests --> Mail
    Requests --> Seal
    Routines --> Seal
    Work --> Seal
    Seal --> DB
```

| Part | Where | What it does |
| --- | --- | --- |
| Requests | `lib/server/requests.ts`, `forms.ts`, `teams.ts` | The form, inbox, hand-offs, answers, safety stop and recovery |
| Request reader | `lib/server/request-reader.ts` | Looks for danger, picks the team, learns a routine, and checks an answer a second time |
| Routines | `lib/server/routines.ts`, `lib/engine/routine.ts` | Compares people with Asbuilt, and guards permission |
| Work | `lib/server/work.ts`, `reader.ts` | Recipes, drafts, corrections and sign-off |
| Engine | `lib/engine/` | Checks quotes, calculates and compares. It never calls a model |
| Apps | `lib/server/composio.ts` | Lists apps, connects them, and runs read-only tools |
| Encryption | `db/sealed.ts` | Encrypts content before it reaches the database |

**Built with** Next.js 16, React 19, TypeScript, Tailwind CSS, shadcn/ui, Turso (libSQL), Drizzle, Gemini, Composio, Zod and Vitest. The [brand and design system](brand.md) has its own page.

## How answers are worked out

A recipe says what to read, which values to find, how to calculate, and what text to produce. There are three ways to get one:

- **From a handled request,** as described above.
- **From a screen recording,** for work that doesn't start with a customer. A lead shares a tab or window, does the job once, and Asbuilt writes the recipe. The screens are deleted once it is written.
- **By hand.** A lead can write or edit any recipe.

Every value has to show where it came from.

```mermaid
flowchart LR
    Read["Gemini finds a value and quotes the source"] --> Quote{"Is the quote really there, and does it hold the value?"}
    Quote -->|"No"| Empty["Left empty for a person"]
    Quote -->|"Yes"| Agree{"Do the other sources agree?"}
    Agree -->|"Yes"| Use["Used, with its quote"]
    Agree -->|"No"| Flag["Trusted source used, conflict shown"]
```

Text that Gemini writes itself has no quote, so it is labelled **Written by Gemini**.

### Learning from a correction

When someone corrects a value and says why, Asbuilt checks whether the reason applies to other work too. If it does, it suggests a change to the recipe and tests it on past work first.

```mermaid
flowchart LR
    Correct["A person corrects a value and says why"] --> General{"Does it apply to other work?"}
    General -->|"No"| Once["Change this one only"]
    General -->|"Yes"| Prove{"Does it give the right value, and break no past work?"}
    Prove -->|"No"| Reject["Not used"]
    Prove -->|"Yes"| Lead{"Does a lead approve it?"}
    Lead -->|"No"| Reject
    Lead -->|"Yes"| Live["New version goes live"]
```

The work that taught the change is left out of its score. The number of past jobs tested is always shown, so a small sample can't look like strong proof. Any earlier version can be restored.

## Connecting apps

Teams can connect the systems they already use through [Composio](https://docs.composio.dev). Asbuilt reads the full list of apps from Composio, so no app is built into this code.

- **Read only.** Asbuilt refuses any tool that Composio doesn't mark as read-only. It never changes a connected app.
- **Separate.** Each workspace has its own Composio user, so companies never share a connection.
- **No stored logins.** Composio holds them.
- **Leads decide.** Only a lead can connect or disconnect an app. Anyone in the workspace can then describe a record they need, and check the text before it is used.

## Security and privacy

```mermaid
flowchart LR
    Main["ENCRYPTION_KEY, kept outside the database"] --> Derive["One key made for each company"]
    Company["Workspace ID"] --> Derive
    Derive --> Lock["AES-256-GCM"]
    Content["Requests, photos, answers, recipes, sources"] --> Lock
    Lock --> DB[("The database holds only locked content")]
```

- **Encrypted for each company.** Content copied into another workspace, or another column, can't be opened.
- **Not encrypted:** people's names and emails, the names of teams, routines, recipes and recordings, and the form's title and introduction. Dates and counts can be read too.
- **What this protects.** A stolen database or backup. The running app can read what it stores, so this is not end-to-end encryption.
- **Outside text is never an instruction.** Requests, documents and app records are passed to Gemini as data, and the rules that matter are enforced in code.
- **People are confirmed.** Each email address is checked with a code. Colleagues join only when a lead invites them.
- **History is only added to.** Each request shows who had it, who passed it on, and why.
- **What leaves the app.** Requests, photos and documents are sent to Google's Gemini API. Check that this suits your company before using real customer material.

Asbuilt supports people who do critical work. It does not replace their professional judgement, and it is not an emergency service.

## Data model

The main tables. `db/schema.ts` has all of them.

```mermaid
erDiagram
    WORKSPACE ||--o{ USER : has
    WORKSPACE ||--o{ TEAM : has
    WORKSPACE ||--o| FORM : shares
    WORKSPACE ||--o{ REQUEST : receives
    TEAM ||--o{ REQUEST : handles
    REQUEST ||--|{ REQUEST_EVENT : "keeps a history of"
    REQUEST ||--o{ REQUEST_FILE : "has photos"
    ROUTINE ||--o{ REQUEST : "is used for"
    ROUTINE ||--o{ ROUTINE_RUN : "is judged by"
    REQUEST ||--o| ROUTINE_RUN : gives
    RECIPE ||--o{ ROUTINE : "answers for"
    RECIPE ||--|{ RECIPE_VERSION : has
    RECIPE ||--o{ JOB : prepares
    REQUEST ||--o| JOB : "is prepared by"
    JOB ||--|{ EVIDENCE : reads
    JOB ||--|{ DRAFT : produces
    JOB ||--o{ CORRECTION : receives
```

## Pages

| Page | What it is for |
| --- | --- |
| `/` | Home page, where visitors can try a correction on their own values |
| `/form/…` | The company's public form |
| `/follow/…` | The customer's private page, with the answer |
| `/requests` | The inbox, which updates by itself |
| `/routines` | What Asbuilt has learned, its record, and its permission |
| `/work` | Answers and documents being prepared, corrected and signed off |
| `/recipes` | How each answer is worked out, with every version |
| `/connections` | Apps to connect |
| `/contact-form` | The form's text, link and QR code, the safety team, and the danger words |
| `/team` | Teams, people and invitations |
| `/clients` | Clients, and the work done for them |

## Run it

You need Node.js 22 or newer. The database is a file on your computer, so there is nothing else to install.

```sh
git clone https://github.com/amdonatusprince/asbuilt.git
cd asbuilt
npm install
cp .env.example .env
openssl rand -hex 32   # paste into SESSION_SECRET
openssl rand -hex 32   # run it again, paste into ENCRYPTION_KEY
npm run db:migrate
npm run dev
```

Add a `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com) to `.env`. Without it the app opens, but it can't read requests. The Composio key is optional.

**Try the whole loop**

1. Open http://localhost:3000 and choose **Create workspace**. Without an email service, each email is saved in `.mail/latest.txt`, so your code is there.
2. Open the menu under your name, choose **Teams and people**, and add two or more teams.
3. In the same menu, open **Contact form**, save it, and choose who takes dangerous requests.
4. Send yourself a request through the form. Pass it between teams, with notes that explain the work, and answer it.
5. Open **Routines**, compare the two answers, and accept the routine with 3 matches.
6. Send three more requests of the same kind. If Asbuilt's answers are right, send them as they are.
7. Let Asbuilt answer alone, and send one more.

**Check the code**

```sh
npm run check
```

This runs the type check, linter, design check and 103 tests. The tests make their own temporary databases and use stand-ins for Gemini, Composio and email, so they need no keys.

### Settings

| Variable | Needed | What it is |
| --- | --- | --- |
| `APP_URL` | Always | The address the app runs on |
| `SESSION_SECRET` | Always | Signs login sessions |
| `ENCRYPTION_KEY` | When hosted | Locks each company's content. It must differ from `SESSION_SECRET`. If it is lost, so is the content |
| `TURSO_DATABASE_URL` | Always | Already set to a local file. When hosted, the `libsql://` address from Turso |
| `TURSO_AUTH_TOKEN` | When hosted | The database token from Turso |
| `GEMINI_API_KEY` | To read and answer requests | From Google AI Studio |
| `GEMINI_FAST_MODEL`, `GEMINI_DEEP_MODEL` | Already set | The model for reading, and the stronger one for learning and checking |
| `COMPOSIO_API_KEY` | To connect apps | A project API key from Composio. Keys that start with `ck_` don't work here |
| `SMTP_URL`, `EMAIL_FROM` | When hosted | Your email service and the sender's address |
| `CRON_SECRET` | On Vercel | Lets a scheduler start recovery |
| `TRUST_PROXY` | When hosted | `true` only if your host adds the visitor's address to `X-Forwarded-For` |
| `COMPOSIO_WEBHOOK_SECRET` | Not used yet | For events from connected apps |

## Host it

Asbuilt is prepared for Vercel and [Turso](https://turso.tech), but it hasn't been deployed there yet.

1. Create a Turso database and a token for it.
2. Put its address and token in `.env`, then run `npm run db:migrate`.
3. Import this repository in Vercel, and add the settings above. Use the `https://` address for `APP_URL`.

Vercel's server sleeps between visits, so recovery starts in other ways: from the customer's own page while they wait, from any open workspace, and from a scheduled call to `/recover` that sends `CRON_SECRET`. On Vercel's free plan a schedule can run only once a day. For real emergencies, use a plan or a scheduler that can call it every minute.

## Status and limits

| Part | Status |
| --- | --- |
| Form, inbox, hand-offs, routines, permission and automatic answers | Working. Tested in Chrome with real Gemini |
| Safety stop, alerts and recovery | Working. Tested with real Gemini, a killed server, and Gemini cut off |
| Recipes, recordings, corrections and versions | Working. Tested with real Gemini |
| Encryption for each company | Working |
| Connecting apps | The app list works with a real Composio key. Connecting and reading were tested with a stand-in, not a real account |
| Turso | Works with a local database file and with Turso's cloud. The full loop was tested on Turso with real Gemini on 30 December 2026 |
| Hosting | Not deployed yet |
| Changing connected apps, and starting work from their events | Not built |

- Each company's form accepts up to 60 requests an hour.
- Phone browsers can't share a screen, so recordings need a computer.
- Browsers other than Chrome haven't been tested.
- No company has used Asbuilt for real work yet. A pilot is the next step.

## Credits

Asbuilt builds on ideas from two earlier projects by the same author, made for Atlassian Forge in December 2026. **Picolo** gave it the idea of recording a job and learning a recipe from it, and its way of calling Gemini. **Peetu** gave it the ideas of checking for conflicts and leaving calculations to code.

It uses Gemini by Google and Composio, and these open source projects: Next.js, React, Tailwind CSS, shadcn/ui, Radix UI, Lucide, Sonner, qrcode, the Composio client, Drizzle, the libSQL client, Nodemailer, Zod and Vitest. The typefaces are B612 and Besley. App logos come from Composio and belong to their owners.
