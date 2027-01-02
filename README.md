# BudgetWise

A budgeting app that reads your bank statement, tells you where the money went, and helps you save a share of every salary. It installs on a phone, works offline and is built for how people bank in Namibia.

![BudgetWise on a computer: what is left to spend, the savings plan and budgets](docs/screenshots/desktop-home.webp)

| Home | Savings plan | Bank statement |
| :---: | :---: | :---: |
| <img src="docs/screenshots/home.webp" width="250" alt="Home, with the amount left to spend this month"> | <img src="docs/screenshots/savings.webp" width="250" alt="A savings plan with one block filled for each payday"> | <img src="docs/screenshots/statement.webp" width="250" alt="A bank statement sorted into categories, ready to save"> |
| **Monthly review** | **Report** | **Dark mode** |
| <img src="docs/screenshots/review.webp" width="250" alt="The review, listing where spending is going wrong"> | <img src="docs/screenshots/report.webp" width="250" alt="The report, with spending, income and averages"> | <img src="docs/screenshots/dark.webp" width="250" alt="Home in dark mode"> |

![The report on a computer](docs/screenshots/desktop-report.webp)

The PDF it makes:

<img src="docs/screenshots/report-pdf.webp" width="420" alt="First page of the PDF report, with the logo, main figures, a chart and each budget against its limit">

These are screenshots of the running app, filled with made-up figures.

---

## What it does

### See where you stand

- **Home** - what's left to spend, how much that is a day, your pace through the month and the next bill
- **Monthly budgets** - a limit, colour and picture for each category. Copy last month's in one tap, carry unused room over, or add your own categories
- **Your own month** - start the month on payday instead of the 1st. A salary that comes a few days early counts for the month it pays for
- **Report** - a month, 3 months, a year or your own dates. Tap any bar, slice or place and the rest of the report follows. Saves as a designed PDF, or an Excel workbook with live totals
- **Monthly review** - says where the money is going wrong (payday spending, fees, cash, eating out), what a change is worth, and suggests limits for next month. Plain rules on your own figures, no AI service
- **Year in review and charts** - the months side by side, and trends per budget

### Fill it in quickly

- **Bank statements** - open an FNB Namibia PDF, or CSV and OFX from any bank. It sorts every transaction, skips what's already in the app, checks the total against the closing balance and remembers your corrections
- **Screenshots** - pick one or more pictures of the list in the FNB app and every transaction in them is read, without counting overlaps twice
- **Quick add** - add a receipt photo, a screenshot or a bank SMS, and the amount, date and shop are filled in for you to check
- **Receipts** - take one or more photos of a purchase, such as the till slip and the card slip. The total and each item are read, and checked against each other. If the payment is already in the app, the receipt joins it
- **Recurring bills and income** - added by themselves every month, quarter or year
- **Learns as you go** - a shop you've sorted once is sorted for you next time. One expense can also be split over several budgets

### Save and plan

- **Savings plan** - a share of every salary towards a target. It works out the amount, reminds you on the day, shows when you're behind and what would still get you there, and counts transfers to savings from your statement
- **Savings goals** - anything else you're putting money aside for
- **Accounts and debt** - net worth in one place, and a payoff planner for debt
- **Bills and alerts** - reminders before a bill is due or a budget runs out

### Private and dependable

- **Your files stay with you** - statements and screenshots are read on your device and never uploaded. Only receipt photos you attach are stored
- **Your rows only** - database rules stop any account from reading another's data
- **Works offline** - your last data opens without a connection, and new expenses are sent when you're back online
- **Yours to take or remove** - back up and restore everything as a file, or delete the account and all its data
- **Light and dark** - follows your device, or choose one in Settings

---

## Tech Stack

| Layer                 | Technology                                                 |
| --------------------- | ---------------------------------------------------------- |
| Frontend              | React 19, TypeScript, Vite                                 |
| Routing               | TanStack Router                                            |
| State / data fetching | TanStack Query                                             |
| Styling               | Tailwind CSS v3 (oklch color space), shadcn/ui             |
| Fonts                 | The device's own system font (San Francisco, Segoe UI, Roboto) |
| Charts                | Hand-built SVG and CSS, plus Recharts                      |
| Backend               | Supabase (Postgres, Row Level Security)                    |
| Auth                  | Supabase Auth (email/password)                             |
| File storage          | Supabase Storage (receipt photos)                          |
| Testing               | Vitest                                                     |
| Hosting               | Cloudflare Workers (static assets)                         |
| PWA                   | vite-plugin-pwa + Workbox                                  |
| Offline persistence   | TanStack Query persist client + IndexedDB (idb-keyval)     |

---

## Getting Started

Requires Node >=22.13 and pnpm >=11 (both pinned in `package.json`'s
`engines` field) - pnpm itself won't run on an older Node.

```bash
pnpm install
cp src/frontend/.env.example src/frontend/.env.local   # fill in your Supabase project's URL/anon key
pnpm dev
```

Other scripts (run from the repo root, or inside `src/frontend`):
`pnpm build`, `pnpm typecheck`, `pnpm check` (lint + format), `pnpm test`.

Against a fresh Supabase project, apply everything in
`supabase/migrations/` before running the app - see Deployment notes below.

---

## Design

Green and white frame the app, and every category has one colour and one 3D
object that it keeps on Home, in its own page and in every chart. Both live in
`src/frontend/src/lib/categoryStyle.ts`; the pictures are in
`src/frontend/public/art`. The rules are in [DESIGN.md](DESIGN.md).

---

## Deployment notes

**Database migrations.** Nothing runs these automatically - apply everything
in `supabase/migrations/`, in filename order, against your Supabase project:

```bash
supabase link --project-ref <your-project-ref>
supabase db push
```

No CLI/local link handy? Paste each file's contents into the Supabase
Dashboard's SQL Editor instead, in the same filename order.

**Account deletion Edge Function.** `supabase/functions/delete-account` needs
the service-role key, which must never ship to the browser, so it can't run
client-side. Deploy it separately:

```bash
supabase functions deploy delete-account
```

**Free Supabase projects pause.** After about a week without use, a project on
the free plan is paused and sign-in says the database can't be reached. Open
the project in the Supabase dashboard and choose Restore. If the app is only
for you, also turn off new sign-ups under Authentication.
