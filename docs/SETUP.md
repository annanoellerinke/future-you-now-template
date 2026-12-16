# Set up your own Future You Now calendar

This walkthrough is for a personal deployment. Complete one account at a time and reuse accounts you already have. Your assistant can prepare the files and checks, but you enter credentials directly in the provider's interface.

Provider plan details were checked on **December 15, 2026**. Recheck the linked sources before signing up; free plans can change. Do not select a paid plan, paid trial, paid add-on, or purchased domain. Stop any step that requires payment and keep using guest mode while reviewing alternatives.

## 1. Choose the right path

| Your situation | What you need |
| --- | --- |
| Try the calendar on one device | Guest mode. No account or integration is required. Progress lives in this browser's IndexedDB. |
| Use someone else's hosted calendar across devices | Sign in to that calendar with GitHub. You do not need your own Vercel or Supabase account. Optional Notion/Pinterest consent uses the host's integration. |
| Own and deploy a personal copy | Your own GitHub repository and Vercel project. Add your own Supabase project for cloud saving, and provider apps only for connections you want. |

The free personal route uses GitHub Free, Supabase Free, and Vercel Hobby where eligible. GitHub Free includes private repositories. Vercel Hobby is intended for personal, noncommercial use; a business or shared commercial product needs its own eligibility and cost review. [GitHub plans](https://docs.github.com/en/get-started/learning-about-github/githubs-plans), [Vercel pricing](https://vercel.com/pricing), [Vercel terms](https://vercel.com/legal/terms).

Guest data does not travel to another browser or device by itself. Export before clearing site data or moving devices. Cloud sign-in and provider connections are optional. Neither an AI-chat connection nor a pasted Notion/Pinterest link automatically authorizes this website.

Your own copy means your own deployment URL and configuration, starting with an empty plan. A guest plan is scoped to a site and browser profile; two people sharing that browser can see the same guest plan. Use separate browser profiles or separate signed-in accounts when sharing a device. Signed-in access rules separate users, but the project's administrators retain administrative access to hosted data.

## 2. Create or reuse GitHub Free

Open [GitHub signup](https://github.com/signup). Create a personal account, verify it, and keep the Free plan. Skip Copilot trials and paid extras; they are unnecessary for this calendar.

Copy the reviewed, published template into a new private repository under your account. Use the exact template URL and release recorded in the setup prompt. Verify that the release exists; if it is unavailable, stop and ask for the published source instead of guessing a repository. Preserve the existing calendar and onboarding instead of asking the assistant to recreate them.

Exclude `.env` files, `.vercel` project bindings, personal planning PDFs, private exports, source collages and the template creator's deployment records. Use `.env.example` as the configuration starting point. A private repository does not make files in a deployed `public/` folder private. Put personal images in authenticated storage or guest storage, not the publicly served bundle. Do not reuse the template creator's database, accounts, OAuth apps, keys or provider tokens.

**Success check:** you can open the private repository while signed in, its visibility is Private, and it contains the app source without personal secrets or planning files. Keep this tab available for the later GitHub OAuth step.

## 3. Create or reuse Supabase Free

Skip this section and sections 5–6 for a browser-only copy. Core tracking works without Supabase. Cloud saving and the optional provider connections require the account and server setup below.

Open [Supabase signup](https://supabase.com/dashboard/sign-up), choose a Free organization, and create a project. Give it a recognizable name, choose a suitable nearby region, and save the database password in your password manager. Do not paste that password in chat.

At the check date, Free includes two active projects, a 500 MB database, and 1 GB file storage. Projects can pause after one week of inactivity, and automatic backups are not included. Existing projects count toward the allowance. [Supabase pricing](https://supabase.com/pricing).

If the active-project limit is reached, keep using guest mode while reviewing the options. Do not delete another project automatically, use someone else's backend or upgrade to continue. An existing project is suitable only if it belongs to you, is intended for this calendar, and has been reviewed for conflicting tables and configuration.

Run the SQL files in `supabase/migrations/` in filename order using the project's SQL editor, starting with `202612160001_calendar_storage.sql`. These establish private planner records, integration tables, and the private `planner-photos` bucket. Review the target project first. Do not disable row-level security to make an error disappear.

**Success check:** `planner_states` exists with row-level security enabled, `planner-photos` is private, and an unauthenticated client cannot read stored planner data or photos. A dashboard administrator seeing records is not evidence that public access is allowed.

## 4. Create or reuse Vercel Hobby

Open [Vercel signup](https://vercel.com/signup), connect the GitHub account, and choose Hobby for an eligible personal, noncommercial project. Do not select a Pro trial. Import only the intended repository and use its Next.js configuration.

Use the supplied production `vercel.app` address. Vercel generates deployment URLs, so buying a domain is unnecessary. [Generated URLs](https://vercel.com/docs/deployments/generated-urls).

The app can be deployed in guest mode before cloud credentials are added. Identify the stable production address and record it as your canonical `APP_URL`; OAuth providers need an exact address. Do not use a changing preview URL as the production callback.

**Success check:** the correct Vercel project shows the intended source repository and Hobby plan, the build succeeds, and its URL loads the calendar. A successful build alone does not verify cloud saving or optional integrations.

## 5. Configure cloud environment values

Use `.env.example` as the authoritative list. Copy it to `.env.local` only for local development. Enter production values directly in **Vercel → Project → Settings → Environment Variables** and redeploy after changes. Avoid sharing production integration secrets with untrusted preview branches.

| Variable | Where it comes from | Exposure |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Browser-visible configuration. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase public client key | Browser-visible; access is restricted by authentication and RLS. Never substitute a service-role key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase server credentials | Server only; never prefix with `NEXT_PUBLIC_`. |
| `APP_URL` | Exact canonical app origin, such as your production `https://…vercel.app` address | Server configuration; no path or trailing slash. |
| `INTEGRATION_ENCRYPTION_KEY` | Locally generated 32 random bytes encoded as base64 | Server only; keep a secure backup. |
| `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET` | Your optional Notion OAuth app | Configure on the server only. |
| `PINTEREST_CLIENT_ID`, `PINTEREST_CLIENT_SECRET` | Your optional approved Pinterest developer app | Configure on the server only. |

You do not need Notion or Pinterest variables for app-only tracking. Generate and transfer secret values directly between local secure configuration and provider settings; do not paste them in a conversation, command arguments, screenshots, or source files. Never expose a service-role key to the browser. Keep the integration encryption key stable: replacing it can make saved provider tokens unreadable and require reconnecting.

**Success check:** required variable names are present in the intended environment, the app has been redeployed, and no secret value appears in the repository or client bundle. The assistant should report names and presence, never values.

## 6. Enable GitHub sign-in through Supabase

Use [Supabase's GitHub sign-in guide](https://supabase.com/docs/guides/auth/social-sign-in/auth-github) alongside these steps:

1. In Supabase Authentication, open the GitHub provider and copy its callback URL. It has the form `https://<project-ref>.supabase.co/auth/v1/callback`.
2. Open [GitHub OAuth apps](https://github.com/settings/developers) and register an OAuth application. Use your calendar's URL as the homepage and the **Supabase callback** as the authorization callback. These are different URLs.
3. Enter the resulting client ID and client secret directly in Supabase's GitHub provider settings and enable the provider. Do not put the GitHub client secret in browser code or chat.
4. In Supabase Authentication URL Configuration, set the Site URL to the calendar's canonical production URL. This app returns to `APP_URL/`, so allow that exact URL, including the final slash. The browser uses Supabase's PKCE flow to finish sign-in. Add a local return URL only if testing locally; avoid broad production wildcard redirects.
5. Sign in from the calendar, save a harmless test habit, refresh, sign out, and sign back in. Then use a second browser or device to confirm the same cloud data appears.

This default uses GitHub social sign-in rather than email magic links. Supabase's default email sender is restricted to project-team recipients and is not a general production mail service. No SMTP subscription is needed for the documented GitHub path. [Supabase SMTP restrictions](https://supabase.com/docs/guides/auth/auth-smtp).

**Success check:** authentication returns to the correct calendar, cloud saves survive refresh and a second device, sign-out removes access to the cloud account, and a different user's session cannot retrieve the first user's records or photos.

Export guest work before the first cloud sign-in. If an empty cloud account encounters an existing browser plan, choose explicitly whether to bring that plan into the account or start fresh. Only bring a browser plan that belongs to you; signing in does not establish ownership of another person's guest work. If a cloud plan already exists, it loads that cloud plan and retains the guest plan separately; it does not merge them. If another device changes an already-signed-in plan, the app preserves local work and blocks an overwrite. Export the local copy, then explicitly load the cloud copy when ready.

## 7. Optional Notion connection

Skip this section for app-only tracking. Notion is used only when you supply a valid tracker link and authorize a connection. Save a copied HTTPS Notion tracker URL, including its page or database ID, during onboarding or in Setup; a bare ID is not accepted. No link means no Notion requests, even if credentials were connected previously.

For your independent deployment, use your own Notion account and a tracker you can authorize. Register your own Notion OAuth connection using the current [Notion authorization guide](https://developers.notion.com/guides/authorization/overview). The app needs read access to the selected tracker and update access to its completion property. Share only the relevant content.

For this template, register the exact redirect URI:

```text
https://YOUR-APP-ORIGIN/api/connections/notion/callback
```

Set `NOTION_CLIENT_ID` and `NOTION_CLIENT_SECRET` in the server environment, then redeploy. Sign in to the calendar before using its Notion connection flow. The app stores provider tokens privately; guest mode does not connect provider accounts.

During onboarding, adding a tracker link reveals the connection steps: sign in, authorize Notion, read the linked tracker, choose dated entries, then confirm the import into the draft. The next review screen shows those entries with their dates and completion states. Nothing enters the calendar until final confirmation. If someone wants to continue without importing, they must choose that explicitly; saving a link alone never counts as an import. If OAuth has not been configured, the screen says so and offers exports or pasted text. Existing users can still refresh their linked tracker from Setup.

A database URL must resolve to exactly one data source. The importer detects `HABIT` as the title, `DATE` as the date, and `DONE?` as the checkbox. For differently named required fields, it falls back only when there is one unambiguous field of the required type; ambiguous schemas are rejected with an explanation rather than guessed. There is no manual property-mapping screen. Rows without valid required fields are reported as skipped. Reading a tracker requires no Notion checkbox writes, and undoing an import does not write back to Notion.

The optional `FREQUENCY` field supports Daily, Weekly, and Monthly. Notes are not imported. Onboarding preserves the optional Notion `Goal` text and reuses or creates a matching goal on confirmation. Imported rows retain their dated occurrence and page identity; a Daily label does not manufacture new future rows. Repeated imports deduplicate by Notion page identity. A shared habit name does not merge a local routine with a Notion row. The preview flags names already present in recurring app habits so people can leave out overlapping entries without deleting their existing plan.

The server retains each imported row's checkbox property ID and original date and verifies that the row belongs to the supplied tracker. Each completion also supplies the calendar entry's expected date and data source, so previewing a rescheduled task cannot redirect an older checkbox to the new date. If a row has moved, been archived, changed date, or changed schema, review it before writeback. Removing the link pauses syncing while retaining local habits and history. Changing the link does not send the old tracker's queued changes to the new tracker. Older imported tasks without a verified tracker association remain paused until reimported.

**Success check:** the app reads the intended tracker, and an explicitly authorized reversible completion/undo test changes only the correct dated row. Verify that a smaller partial version leaves the full Notion task incomplete. Confirm honest failure and reconnect states. Until these checks succeed, describe Notion as unverified.

Each independently hosted copy owns its own OAuth application and credentials. Users of a centrally hosted calendar only authorize the host's connection; they do not create their own developer application.

## 8. Optional live Pinterest connection

Direct image uploads work without Pinterest. A board URL alone cannot authorize live API updates.

The deployment administrator needs a Pinterest business account, verified email, and registered developer app. The business account is free; do not start advertising or enter an ad budget. [Business accounts](https://help.pinterest.com/en/business/article/get-a-business-account), [connect an app](https://developers.pinterest.com/docs/getting-started/connect-app/).

Pinterest requires API approval. Its initial “Trial” access is an API access tier, not a paid subscription trial. Access tiers and rate limits differ, and production use for other users may require Standard approval. The application needs an accurate, accessible privacy policy and may require a working OAuth demonstration. Approval is not guaranteed. [Pinterest access tiers](https://developers.pinterest.com/docs/key-concepts/access-tiers/).

Register this exact redirect URI:

```text
https://YOUR-APP-ORIGIN/api/connections/pinterest/callback
```

Set `PINTEREST_CLIENT_ID` and `PINTEREST_CLIENT_SECRET` in your server environment, redeploy, then connect from a signed-in calendar account. Follow the official [OAuth guide](https://developers.pinterest.com/docs/getting-started/set-up-authentication-and-authorization/). Each personal deployment has its own provider app; do not reuse another person's credentials.

Choose an authorized board. Live images are fetched through the approved connection, with pagination and refresh while the board is visible. Newly added pins appear after a successful refresh, not necessarily immediately. This does not promise polling while the calendar is closed.

Keep Pinterest API content live rather than copying it permanently into Supabase. Pinterest's developer guidelines restrict storing API-derived information. Per-Pin favorites, saved selections, and goal mappings need explicit policy support before persistence; stable daily photos can always use your direct uploads. Preserve original links and keep direct uploads usable when Pinterest fails. [Developer guidelines](https://policy.pinterest.com/en/developer-guidelines).

**Success check:** the authorized board loads, pagination works, a newly added pin appears after refresh, and denied/expired access produces an honest reconnect state. Do not call the feature working until a live approved account has passed these checks.

## 9. Backups, recovery, and daily use

Open the current day, check completed habits, and record partial progress accurately. Use My Goals for approved monthly milestones and Monthly Reflection to adjust future commitments. Photo choices remain stable for the date until you swap them.

Export your planner regularly and before clearing browser storage, changing accounts, importing another plan, or editing a deployment. Keep the backup outside this browser and keep original photos separately. Verify a restore using a safe test copy before relying on the backup. An export that contains only private-storage paths or provider links is not a backup of the image files themselves.

If a Supabase Free project pauses, open its dashboard and restore it using the available project action, then verify sign-in and saving again. Preserve any unsynced browser work before reconnecting. If restoration is unavailable, recover from your own export and image originals rather than assuming automatic backups exist.

Supabase recommends regular exports for Free projects. Database backups do not include objects stored through its Storage API, so image files need their own backup. [Supabase backup guide](https://supabase.com/docs/guides/platform/backups).

## Release checklist and honest handoff

- Approve both mockups before implementing the app; preserve those approvals during setup.
- Run type checking, focused tests, and a production build. Check desktop and narrow-phone layouts.
- Verify local-date rollover, first/last month dates, stable habits/photos, check/undo/partial progress, future-only edits, and export/import.
- With configured accounts, verify cloud isolation, sign-in, sign-out, refresh, and cross-device saving.
- Mark Notion and Pinterest separately as tested, blocked, or unverified. Code and successful builds do not prove provider access works.
- Record the deployed URL, project, environment, revision, and actual verification results. Do not publish private planning source files or claim a local preview is live.

This document is a setup guide, not a record that any account was created or any live integration was tested.
