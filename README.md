# Future You Now

A personal goal calendar with a printed-paper month view, a daily habit checklist, and original photographs chosen from your own life and vision board.

The daily page opens first. The A2 design uses C059, warm ivory paper, black ink and tomato red date accents. The month stays free of photos. Daily pages use two to four aligned photos, with stable selections, swaps, and favorites. Smaller habit versions record partial progress truthfully; monthly milestones require the person's approval.

## Choose how to use it

| Mode | Accounts | Where progress lives |
| --- | --- | --- |
| Guest | None | IndexedDB in this browser and device. Export a backup before clearing browser data or changing devices. |
| Signed in to an existing hosted calendar | A GitHub sign-in; optional Notion or Pinterest accounts if connecting them | The host's private Supabase project, separated by user access rules. You do not need Vercel or Supabase developer accounts. |
| Deploy your own copy | GitHub and Vercel; Supabase only for cloud saving, plus any chosen integration apps | Your own URL, with browser storage or your own private cloud project. |

Core tracking does not require a paid AI API. Planning can happen in your existing AI chat, then approved goals and habits can be entered in the calendar.

## Start locally

Install the project's dependencies, then run the development server:

```sh
npm ci
npm run dev
```

Open the local URL printed by Next.js. Guest tracking does not need environment variables. For cloud saving and optional connections, follow the [setup walkthrough](docs/SETUP.md) and `.env.example`.

```sh
npm run typecheck
npm test
npm run build
```

These commands describe the checks to run; this README does not certify that a live deployment, OAuth connection, or cross-device save has passed them.

## Make your own calendar

Use the [copy-and-paste setup prompt](docs/SETUP-PROMPT.md) in Codex or Claude Code to create an independent copy of the existing app. It preserves the implemented design and the one-habit start and both longer onboarding paths, guides free account setup one step at a time, and starts with an empty personal plan. It does not ask the assistant to rebuild the calendar from scratch.

The [template repository](https://github.com/annanoellerinke/future-you-now-template) contains the reusable source. The setup prompt targets release [`v1.1.0`](https://github.com/annanoellerinke/future-you-now-template/releases/tag/v1.1.0); verify that release before copying. The downloadable prompt is kept identical at `public/setup-guide.md`.

Each independent copy needs its own repository, Vercel project and URL. If cloud saving is chosen, it also needs its owner's Supabase project, authentication configuration and credentials. Never copy the template creator's production environment, provider tokens, planner data or photos. People using an existing hosted calendar can instead use their own signed-in plan without deploying a copy.

Guest storage is separate by site and browser profile, not by person using the same browser. Cloud access rules separate signed-in users; hosting administrators retain administrative access. Neither mode is a promise of end-to-end encryption.

The [setup walkthrough](docs/SETUP.md) covers free-plan choices, sign-in, private storage, Vercel deployment, optional Notion/Pinterest connections, and backups. Free plans have limits and eligibility rules; a commercial or centrally hosted product needs a separate cost review.

## Technical structure

Next.js App Router provides the UI and server routes. Supabase JS handles cloud identity and records. A user-owned `planner_states` row stores planner state; row-level security restricts access. Original uploaded images belong in the private `planner-photos` bucket. Provider credentials remain on the server.

Notion and Pinterest require their own authorization and provider setup. A connection in an AI chat does not automatically connect this deployed app. Until live checks succeed, treat those connections as configured or unverified, not working production integrations.

The template starts with an empty calendar. Keep personal planning documents, exports, photos, and real credentials outside the repository and the public web bundle.

## License

Application code is available under the [MIT License](LICENSE). The unmodified C059 fonts are distributed separately with their [URW license notice and source](public/fonts/C059-LICENSE.txt) and [license text](public/fonts/C059-COPYING.txt). The bundled Libre Baskerville font has its own [SIL Open Font License](public/fonts/libre-baskerville-OFL.txt). The linked planning exercise, user-uploaded documents, photographs and other personal assets are not licensed by this repository; their respective owners retain their rights.
