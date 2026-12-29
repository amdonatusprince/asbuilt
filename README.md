<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/asbuilt-logo-white.svg">
  <img src="public/brand/asbuilt-logo.svg" alt="Asbuilt" height="40">
</picture>

# Asbuilt

**AI that earns the right to act.**

Asbuilt is an AI execution layer for mission-critical industries such as energy and defense. Customers write to a company through one form. Asbuilt watches how the teams handle each request, learns the routine, and prepares the same answer beside them. Only when it has matched people enough times in a row can a lead let it answer that kind of request alone. It never answers anything dangerous.

The name comes from as-built drawings, which show what was actually built rather than what was planned. Asbuilt does the same for work.

> **Status:** the full loop works on one computer with real Gemini: request, hand-offs, routine, matches, permission, automatic answer, safety stop. It is not hosted yet. Nothing is preset, and nothing in the app is sample data. Asbuilt reads from connected apps but does not write to them. Reading from a real connected account has not been tested yet. See [build status](#build-status).

More: [brand and design system](brand.md).

## Contents

- [The problem](#the-problem)
- [From a request to an answer](#from-a-request-to-an-answer)
- [From a recording to finished work](#from-a-recording-to-finished-work)
- [Architecture](#architecture)
- [Pages](#pages)
- [Accounts and teams](#accounts-and-teams)
- [How Asbuilt learns](#how-asbuilt-learns)
- [How a value is checked](#how-a-value-is-checked)
- [Data model](#data-model)
- [Connections](#connections)
- [Security](#security)
- [Setup](#setup)
- [Build status](#build-status)
- [Reused code and credits](#reused-code-and-credits)

## The problem

Companies that keep power, water and defense systems running answer the same kinds of request every day: quotes, support tickets, inspections. The method lives in people's heads and crosses several teams and systems. They could automate it, but an AI that is wrong once can hurt someone, so nobody dares to switch it on.

Asbuilt answers that with proof before permission. It has to do the job correctly beside people first, one kind of request at a time, and one mistake sends it back.

## From a request to an answer

A company shares one form, by link or QR code. What customers send appears in its workspace. Asbuilt starts by watching.

```mermaid
sequenceDiagram
    autonumber
    actor Customer
    participant Asbuilt
    participant Gemini
    actor Teams
    actor Lead as Lead engineer

    Customer->>Asbuilt: Sends the form, with photos if useful
    Asbuilt->>Gemini: Is it dangerous? Which team? Which routine?
    Asbuilt->>Teams: Shows it to the right team
    Teams->>Teams: Pass it on, with a note
    Teams->>Asbuilt: Send the answer
    Asbuilt-->>Customer: Email and a private page
    Asbuilt->>Gemini: Write down the teams, their order and the answer
    Lead->>Asbuilt: Corrects and accepts the routine
    loop Each request of this kind
        Asbuilt->>Asbuilt: Prepares its own answer
        Teams->>Asbuilt: Handle it as usual
        Asbuilt->>Asbuilt: Same teams, same order, same answer?
    end
    Lead->>Asbuilt: Allows it to answer alone
```

A **routine** is one kind of request: which requests belong to it, the teams in order, and the recipe for the answer. A lead chooses how many matches in a row it needs: 3, 5, 10 or 20. The server refuses permission before that.

### Before Asbuilt answers alone

```mermaid
flowchart TD
    New["New request"] --> Danger{"Danger in the words or a photo, or a stop word?"}
    Danger -->|"Yes"| Stop["Stop, and alert the chosen team by email"]
    Danger -->|"No"| Allowed{"Allowed for this routine, and not paused?"}
    Allowed -->|"No"| Person["A person answers, with a prepared draft"]
    Allowed -->|"Yes"| Complete{"Every value found, and no two sources disagree?"}
    Complete -->|"No"| Person
    Complete -->|"Yes"| Second{"Does a second model agree with the answer?"}
    Second -->|"No"| Person
    Second -->|"Yes"| Again{"Still allowed at this moment?"}
    Again -->|"No"| Person
    Again -->|"Yes"| Send["Send it, marked as automatic"]
```

```mermaid
stateDiagram-v2
    [*] --> Proposed: Learned from people
    Proposed --> Watching: Lead accepts it
    Watching --> Automatic: Enough matches, and a lead allows it
    Automatic --> Watching: One answer marked wrong
    Automatic --> Watching: Lead takes permission back or edits the recipe
```

- A customer who writes again always reaches a person.
- Anyone in the workspace can pause every automatic answer. Only a lead can start them again.
- After a wrong answer the count starts again from zero.
- An automatic answer is never signed in a person's name.

**Measured on 28 December 2026** with real Gemini: 24 short requests written for this test, 3 times each. All 36 runs of the 12 dangerous ones were stopped, including an alarm that only a photo showed, two other languages and hidden instructions. None of the 36 runs of the 12 ordinary ones were. This is a small test we wrote ourselves, not proof that danger is always caught.

### When something breaks

```mermaid
flowchart TD
    Saved["The request is saved before anything else"] --> Word{"Contains one of the company's stop words?"}
    Word -->|"Yes, checked in code"| Stop["Stop, and alert the safety team"]
    Word -->|"No"| Read{"Did Gemini answer? Two tries, 20 seconds each"}
    Read -->|"No"| Tell["Tell the safety team it was not checked for danger"]
    Read -->|"Yes"| Go["Carry on"]
    Read -->|"The server stopped"| Sweep["Another run finds it after 60 seconds"]
    Sweep --> Word
```

Recovery runs every 30 seconds on the server, so it doesn't need anyone to have the app open. On Vercel the server sleeps between visits, so recovery starts in three other ways: from the customer's own page while they wait, from any open workspace, and from a scheduled call to `/recover`. Vercel allows a call every minute on Pro, but only one a day on Hobby.

| Measured on one Apple M4 laptop with a local database file, 29 December 2026 | Result |
| --- | --- |
| Server killed while reading an emergency, with real Gemini | Stopped and alerted after 63 seconds |
| 300 requests at once from 10 companies | All saved in 0.15 seconds and read in 2.3. All 30 dangerous ones stopped, and no others |
| Opening an inbox of 50,000 encrypted requests | 13 ms in the middle, 14 ms at the 95th percentile |
| Searching the newest 2,000 of them | 58 ms |

The 300 requests used a stand-in for Gemini that takes 1.8 seconds. Real Gemini has its own speed and limits. The limit of 60 requests an hour for each company still applies.

## From a recording to finished work

A recipe can also come from a screen recording, for work that doesn't start with a customer. A lead engineer names the work. Asbuilt has no built-in list of jobs, fields or apps.

```mermaid
sequenceDiagram
    autonumber
    actor Lead as Lead engineer
    participant Asbuilt
    participant Gemini
    participant App as Connected app
    actor Engineer

    Lead->>Asbuilt: Names the job and shares a tab or window
    loop Each time the screen changes
        Asbuilt->>Asbuilt: Keep the new screen
    end
    Lead->>Asbuilt: Adds a note about a choice
    Lead->>Asbuilt: Make recipe
    Asbuilt->>Gemini: Screens and notes
    Gemini-->>Asbuilt: Steps, sources, fields, calculations
    Asbuilt->>Asbuilt: Delete the screens
    Lead->>Asbuilt: Checks and saves the recipe
    Engineer->>Asbuilt: Starts the next job with an email, file or record
    Asbuilt->>App: Read the record, if one was asked for
    Asbuilt->>Gemini: Read the fields from each source
    Asbuilt->>Asbuilt: Check every quote, then calculate
    Asbuilt-->>Engineer: Finished work, with a source for each value
    Engineer->>Asbuilt: Corrects a value and says why, then signs off
```

A **recipe** holds:

| Part | What it is |
| --- | --- |
| Sources | What a person reads, such as an email or a rate card. Text that is the same every time is saved in the recipe |
| Fields | Each value: text, number, date, written by Gemini, or a calculation |
| Finished work | The text to produce, with field names where values go |
| Steps | What the person did, in plain words |

A lead can also write a recipe by hand, and edit any recipe.

**What gets recorded.** Only the tab or window the person picks. A screen is kept when it changes and settles, up to 40 for each recording. The recorder keeps running while you move around Asbuilt. Only the person who made a recording can open it. Its screens are deleted once the recipe is written, and unfinished recordings are deleted after 7 days, the next time anyone starts one. Browsers on phones can't share a screen, so there you describe the steps in notes.

## Architecture

```mermaid
flowchart TB
    subgraph Browser
        Recorder["Recorder: keeps each new screen"]
        UI["Workspace: requests, routines, work, recipes, apps, teams"]
        Public["Customer: form and private page"]
    end

    subgraph Server["Next.js server"]
        Actions["Actions: login, roles, limits, input checks"]
        Screens["Screen upload"]
        Learn["Recipe writer"]
        Reader["Reader: files, apps, fields"]
        Work["Work rules: drafts, changes, sign-off, approval"]
        Requests["Requests: danger, teams, routines, permission"]
        Seal["Encryption: one key per workspace"]
    end

    subgraph Engine["Engine: plain code, no model"]
        Check["Quote check"]
        Calc["Calculator"]
        Prove["Proof on past work"]
        Match["Match: same teams, order and answer"]
    end

    DB[("Turso, libSQL")]
    Gemini["Gemini"]
    Composio["Composio"]
    Apps["Any app the firm connects"]
    Mail["Mail service"]

    Recorder --> Screens
    Screens --> Seal
    UI --> Actions
    Actions --> Learn
    Actions --> Work
    Actions --> Reader
    Learn --> Gemini
    Reader --> Gemini
    Reader --> Check
    Reader -->|"read-only tools"| Composio
    Composio --> Apps
    Work --> Reader
    Work --> Calc
    Work --> Prove
    Public --> Requests
    UI --> Requests
    Requests --> Gemini
    Requests --> Work
    Requests --> Match
    Requests --> Mail
    Requests --> Seal
    Learn --> Seal
    Work --> Seal
    Seal --> DB
```

| Part | Code | What it does |
| --- | --- | --- |
| **Requests** | `lib/server/requests.ts`, `forms.ts`, `teams.ts` | The form, hand-offs, answers, email and the safety stop |
| **Request reader** | `lib/server/request-reader.ts` | Looks for danger, picks the team, learns a routine, and checks an answer with a second model |
| **Routines** | `lib/server/routines.ts`, `lib/engine/routine.ts` | Compares what people did with what Asbuilt would have done, and guards permission |
| **Encryption** | `db/sealed.ts` | Locks content before it reaches the database |
| **Recorder** | `components/recorder.tsx` | Compares the shared screen once a second and keeps it when it changes |
| **Recipe writer** | `learnRecipe` in `lib/server/reader.ts` | Turns screens and notes into a recipe for a person to check |
| **Reader** | `lib/server/reader.ts` | Turns files and app records into text, then reads each field from every source |
| **Engine** | `lib/engine/` | Checks quotes, calculates, compares values and scores a change |
| **Work rules** | `lib/server/work.ts` | Versions, drafts, corrections, sign-off, approval and rollback |
| **Connections** | `lib/server/composio.ts` | Lists every app in Composio, connects them, and runs read-only tools |

### What the model may and may not do

| Gemini does | Code does |
| --- | --- |
| Says whether a request sounds dangerous | Also stops on the company's own stop words, whatever Gemini says |
| Suggests the team and the routine | Accepts only teams and routines that exist in this workspace |
| Judges a finished answer a second time | Counts the matches, and refuses permission before there are enough |
| Reads each field and quotes its source | Drops any value whose quote is not in the source |
| Writes a recipe from a recording | Checks that it can work before it is saved |
| Rewrites a field's guide after a correction | Tests it on the job that taught it, then on past work |
| Writes text and makes judgements the recipe asks for | Works out every calculation |
| Picks which read-only tool finds a record | Refuses any tool that could change an app |

## Pages

```mermaid
flowchart LR
    Home["/"] --> SignUp["/sign-up"]
    Home --> SignIn["/sign-in"]
    SignUp -->|"code by email"| Verify["/verify"]
    Verify --> Requests["/requests"]
    SignIn --> Forgot["/forgot-password"]
    Forgot -->|"code by email"| Reset["/reset-password"]
    Reset --> Requests
    Join["/join/token"] -->|"invited by email"| Requests
    SignIn --> Requests
    Form["/form/company"] -->|"customer sends it"| Follow["/follow/private-link"]
    Form --> Requests
    ContactForm["/contact-form"] -->|"share"| Form
    Requests --> Request["/requests/id"]
    Request --> Routine["/routines/id"]
    Request --> Job
    Routines["/routines"] --> Routine
    Routine --> Recipe
    Recipes["/recipes"]
    Recipes --> Record["/recipes/record"]
    Record --> Recording["/recipes/record/id"]
    Recording -->|"check and save"| Recipe
    Recipes --> Write["/recipes/new"]
    Write --> Recipe["/recipes/id"]
    Recipe --> Edit["/recipes/id/edit"]
    Recipe --> Version["/recipes/id/versions/id"]
    Recipe --> New
    Work --> New["/work/new"]
    New --> Job["/work/id"]
    Work["/work"] --> Job
    Job -->|"Review recipe change"| Version
    Clients["/clients"] --> Client["/clients/id"]
    Client --> Job
    Connections["/connections"] --> AppPage["/connections/app"]
    Team["/team"]
```

Search, filters and page numbers stay in the address, so any view can be shared or refreshed.

## Accounts and teams

```mermaid
sequenceDiagram
    autonumber
    actor Lead as Lead engineer
    participant Asbuilt
    participant Mail as Mail service
    actor Colleague

    Lead->>Asbuilt: Signs up
    Asbuilt->>Mail: Send a 6-digit code
    Lead->>Asbuilt: Enters the code
    Note over Asbuilt: Only now is the workspace created
    Lead->>Asbuilt: Invites a colleague and picks a role
    Asbuilt->>Mail: Send a link that works once
    Colleague->>Asbuilt: Opens the link and sets a password
```

- A code works for 15 minutes, once, for 5 attempts, and only in the browser that asked for it.
- A forgotten password is replaced with a code too. This signs out every device.
- A lead can change a colleague's role or remove them. Removing ends their access at once and keeps their name on past work.
- Each email belongs to one workspace.

## How a value is checked

```mermaid
flowchart TD
    Read["Gemini reads a field from a source"] --> Kind{"Right kind of value?"}
    Kind -->|"No"| Drop["Leave it empty"]
    Kind -->|"Yes"| Quote{"Is the quote really in the source?"}
    Quote -->|"No"| Drop
    Quote -->|"Yes"| Holds{"Does the quote hold the value?"}
    Holds -->|"No"| Drop
    Holds -->|"Yes"| Adjust{"Does the recipe adjust it?"}
    Adjust -->|"No"| Compare
    Adjust -->|"Yes"| Numbers{"Is each number from the quote or the recipe?"}
    Numbers -->|"No"| Drop
    Numbers -->|"Yes"| Compare{"Do other sources agree?"}
    Compare -->|"Yes"| Use["Use it and show the quote"]
    Compare -->|"No"| Flag["Use the trusted source and flag the other"]
    Drop --> Person["A person adds the value before sign-off"]
```

Text Gemini writes itself has no quote. It is labelled **Written by Gemini** so a person knows to read it.

## How Asbuilt learns

A correction can teach two things: which source to trust for a field, or a better guide for finding or writing it. For example, the reason "Add one day of set-up whenever a diver is needed" becomes part of the guide, and the next job shows `3 + 1` beside its quote.

```mermaid
flowchart LR
    Correct["Engineer corrects a value and says why"] --> General{"Does it apply to other jobs?"}
    General -->|"No"| Once["Change this job only"]
    General -->|"Yes"| Self{"Does the new rule give the engineer's value?"}
    Self -->|"No"| Once
    Self -->|"Yes"| Prove{"Does it break past work?"}
    Prove -->|"Yes"| Reject["Not used"]
    Prove -->|"No"| Approve["Lead engineer decides"]
    Approve -->|"Approve"| Live["Live, and waiting work is prepared again"]
    Approve -->|"Reject"| Reject
```

### Proof rules

A changed recipe can be offered for approval only when all of these hold:

1. It gives the engineer's own value on the job that taught it.
2. It breaks no signed-off job that the live recipe got right.
3. The job it was learned from is left out of the score.
4. Each replay uses the sources as they were for that job.
5. The number of past jobs is shown beside the score. A small sample, or none, is labelled as one.
6. It is tested again at the moment of approval.

A new guide is tested by reading the last 10 signed-off jobs again. A change of source is tested on the last 200. Long text is left out, because it is never worded the same twice.

### Life of a version

```mermaid
stateDiagram-v2
    [*] --> Testing: Learned from a correction
    [*] --> Live: Written or edited by a lead
    Testing --> Rejected: Breaks past work
    Testing --> Ready: Breaks nothing
    Ready --> Live: Lead engineer approves
    Ready --> Rejected: Lead engineer declines
    Live --> Retired: Replaced by a newer version
    Retired --> Live: Restored
    Rejected --> [*]
```

## Data model

```mermaid
erDiagram
    WORKSPACE ||--o{ USER : has
    USER ||--o{ SESSION : "signs in with"
    USER ||--o{ EMAIL_CODE : "recovers with"
    WORKSPACE ||--o{ INVITE : sends
    WORKSPACE ||--o{ CLIENT : has
    WORKSPACE ||--o{ RECIPE : owns
    WORKSPACE ||--o{ TEAM : has
    WORKSPACE ||--|| FORM : shares
    TEAM ||--o{ TEAM_MEMBER : has
    USER ||--o{ TEAM_MEMBER : "belongs as"
    FORM ||--o{ REQUEST : receives
    REQUEST ||--|{ REQUEST_EVENT : records
    REQUEST ||--o{ REQUEST_FILE : has
    TEAM ||--o{ REQUEST : handles
    ROUTINE ||--o{ REQUEST : "is used for"
    ROUTINE ||--o{ ROUTINE_RUN : "is judged by"
    REQUEST ||--o| ROUTINE_RUN : gives
    RECIPE ||--o{ ROUTINE : "answers for"
    REQUEST ||--o{ JOB : prepares
    WORKSPACE ||--o{ AUDIT_LOG : keeps
    USER ||--o{ RECORDING : makes
    RECORDING ||--o{ RECORDING_STEP : "is made of"
    RECIPE ||--|{ RECIPE_VERSION : has
    RECIPE ||--o{ JOB : prepares
    CLIENT ||--o{ JOB : "asks for"
    JOB ||--|{ EVIDENCE : uses
    JOB ||--|{ DRAFT : produces
    JOB ||--o{ WORK_EVENT : records
    RECIPE_VERSION ||--o{ DRAFT : "is used for"
    JOB ||--o{ CORRECTION : receives
    USER ||--o{ CORRECTION : makes
    CORRECTION }o--o| RECIPE_VERSION : teaches
    JOB ||--o| SIGN_OFF : receives
    DRAFT ||--o| SIGN_OFF : "is approved by"
    USER ||--o{ SIGN_OFF : gives
```

- `RECIPE_VERSION` stores the whole recipe, the one change it makes, and its own proof.
- `DRAFT` stores everything read from every source, so past work can be replayed without asking Gemini again.
- `EVIDENCE` keeps a copy of each source as it was read.
- `REQUEST_EVENT` is the history of a request. The app only ever adds to it.
- Connected accounts are not in this database. Composio holds them under the workspace's ID.

## Connections

[Composio](https://docs.composio.dev) provides the apps and holds their logins. Asbuilt reads the full catalog from Composio, so nothing about an app is written into this code.

```mermaid
sequenceDiagram
    autonumber
    actor Lead as Lead engineer
    participant Asbuilt
    participant Composio
    participant Chosen as Chosen app

    Lead->>Asbuilt: Opens Connections
    Asbuilt->>Composio: Read all apps, kept for one hour
    Lead->>Asbuilt: Picks an app
    Asbuilt->>Composio: Read its tools and ways to connect
    Lead->>Asbuilt: Connect
    Asbuilt->>Composio: Create a link for this workspace
    Composio-->>Lead: Sign-in page
    Lead->>Chosen: Signs in and agrees
    Composio-->>Asbuilt: Returns to the app page
    Asbuilt->>Composio: Read this workspace's accounts
```

- Search every app, filter by category, and see each app's tools before connecting it.
- Some apps need the firm's own app credentials. Asbuilt asks for exactly the fields Composio lists, passes them to Composio and does not store them.
- Each workspace is a separate Composio user, so accounts are never shared between firms.
- Only a lead engineer can connect or disconnect an app. Any member can then read records from it for a job.

To use a record in a job, the person describes it, such as "the latest email from the client about the bridge":

```mermaid
flowchart LR
    Ask["Describe the record"] --> Short["Gemini picks up to 8 read-only tools"]
    Short --> Call["Gemini chooses a tool and its inputs"]
    Call --> Gate{"Marked read-only by Composio?"}
    Gate -->|"No"| Refuse["Refused"]
    Gate -->|"Yes"| Run["Composio reads the app"]
    Run --> Full{"Is this the content itself?"}
    Full -->|"No, up to 3 reads"| Call
    Full -->|"Yes"| Show["The person checks the text before it is used"]
```

**Use a project API key.** Composio also gives out consumer keys, which start with `ck_`. They belong to one person's AI client and do not work here. Create a project key under Project Settings, API Keys, in the Composio dashboard.

## Security

```mermaid
flowchart LR
    Main["ENCRYPTION_KEY, kept outside the database"] --> Derive["Derive one key per workspace"]
    Company["Workspace ID"] --> Derive
    Derive --> Lock["AES-256-GCM"]
    Content["Requests, photos, answers, recipes, sources, clients"] --> Lock
    Lock --> DB[("Turso sees only locked content")]
```

- Each workspace has its own key. Content copied into another workspace or another column can't be opened.
- **Not encrypted:** people's names and emails, and the names of teams, routines, recipes and recordings, plus the form's title and introduction. Dates and counts are readable too.
- The running app can read what it stores. This protects a stolen database or backup, not a stolen server. It is not end-to-end encryption.
- If `ENCRYPTION_KEY` is lost, the content is lost. Keep a copy somewhere safe, away from the database backups.

- Secrets stay in `.env`, which git ignores. System logins are held by Composio.
- Text from documents, apps and screens is treated as data, never as instructions. A value must be quoted from its source.
- Only read-only tools can run. The check is in code, not in the prompt.
- Recording starts only when a lead engineer shares a screen, and the browser shows that it is on.
- Documents, notes and recorded screens are sent to Google's Gemini API. Check that this suits your firm before you use client material.
- Work is signed off by a named engineer on that exact version. The one exception is an answer Asbuilt sends alone after a lead allowed it. It is recorded as automatic, and the log keeps who allowed it.

Asbuilt prepares engineering work. It does not replace the engineer's professional judgement or responsibility.

## Setup

You need Node.js 22 or newer. The database is a file on your computer, so there is nothing else to install.

```sh
npm install
cp .env.example .env
openssl rand -hex 32   # paste into SESSION_SECRET
openssl rand -hex 32   # run it again, paste into ENCRYPTION_KEY
npm run db:migrate
npm run dev
```

Open http://localhost:3000 and choose **Create workspace**. Without a mail service, each email is saved in `.mail/latest.txt`, so the code is there. You become the lead engineer. Open the menu under your name to add teams and people, then to set up and share the **Contact form**. Send yourself a request.

To run every check. The tests make their own temporary databases:

```sh
npm run check
```

| Variable | Needed for | Where it comes from |
| --- | --- | --- |
| `APP_URL` | Always | The address the app runs on |
| `SESSION_SECRET` | Always | The `openssl` command above |
| `ENCRYPTION_KEY` | Always when hosted | The same command, run again. It must differ from `SESSION_SECRET` |
| `TRUST_PROXY` | Hosting | `true` only if the host adds the visitor's address to `X-Forwarded-For` |
| `CRON_SECRET` | Scheduled recovery on Vercel | The `openssl` command, run again |
| `TURSO_DATABASE_URL` | Always | Already set to a local file. When hosted, the `libsql://` address from [Turso](https://turso.tech) |
| `TURSO_AUTH_TOKEN` | Hosting | The database token from Turso |
| `SMTP_URL` | Sending email. Required in production | Your mail service, such as `smtps://user:password@host:465` |
| `EMAIL_FROM` | Sending email | The sender your mail service allows |
| `GEMINI_API_KEY` | Recording, reading and learning | [Google AI Studio](https://aistudio.google.com) |
| `GEMINI_FAST_MODEL`, `GEMINI_DEEP_MODEL` | Reading files and fields, then writing recipes and rules | Already set. Change only to use another model |
| `COMPOSIO_API_KEY` | Connections | A project API key from Composio project settings |
| `COMPOSIO_WEBHOOK_SECRET` | Events, not built yet | Returned when the webhook URL is registered |

## Build status

| Part | Status |
| --- | --- |
| Environment files and architecture | Done |
| Brand, design system and shared components | Done |
| App, routed pages and database | Done |
| Accounts, email codes, password recovery and teams | Done. Tested against a local mail server, not yet with a real mail service |
| Shareable form, live inbox, customer page | Done. Tested in Chrome |
| Teams, hand-offs and the history of each request | Done. Tested in Chrome |
| Learning a routine, matches, permission and automatic answers | Done. Tested in Chrome with real Gemini |
| Safety stop, alert email and pause | Done. Tested with real Gemini |
| Recovery from restarts and Gemini outages | Done. Tested by killing the server and by switching off a stand-in for Gemini |
| One encryption key per workspace | Done |
| Recording a job and writing the recipe | Done. Tested in Chrome with real Gemini |
| Recipes for any kind of work, written, edited and versioned | Done |
| Preparing work from pasted text, PDFs, images and text files | Done. Tested with real Gemini |
| Quote checks and calculations | Done |
| Corrections, sign-off, learning, proof, approval and rollback | Done. Tested with real Gemini |
| All Composio apps, their tools, connect and disconnect | The app list, tools and logos work with a real project API key. Connecting is tested against a local stand-in only |
| Reading a record from a connected app | Built. Tested in the browser with real Gemini, but with a stand-in app instead of a real account |
| Landing page, where visitors try a correction on their own values | Done |
| Security audit | Done, with 14 open findings |
| Writing to connected apps, and starting work from their events | Not started |
| Demo video | Done |
| Database on Turso | Works with a local database file. Not yet tested with a Turso cloud account |
| Deployment | Not started |

## Reused code and credits

Asbuilt builds on ideas from two earlier projects by the same author, both made for Atlassian Forge in December 2026.

| Project | What is reused |
| --- | --- |
| **Picolo** | The idea of recording a job and learning a recipe from it, and the way it calls Gemini. Picolo listens to Jira events. Asbuilt watches the screen the person shares, so its recorder is new code |
| **Peetu** | The ideas of checking for conflicts and of code doing the calculations |

Third-party services: Gemini by Google, and Composio.

Open source: Next.js, React, Tailwind CSS, shadcn/ui, Radix UI, Lucide icons, Sonner, qrcode, the Composio client, Drizzle, the libSQL client, Nodemailer, Zod, Vitest, and the B612 and Besley typefaces. App logos come from Composio and belong to their owners.
