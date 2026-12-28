# ClaimDesk

ClaimDesk helps volunteer teams verify reimbursement claims before recording them. Claimants attach receipts, check the extracted data and submit expenses. Reviewers compare the submitted amount with the evidence, investigate possible duplicates and record decisions. Approval means ready for reimbursement recording. Payments happen outside ClaimDesk.

## Run locally

Use Node.js 22.18 or later and npm.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Missing configuration opens the sample workspace in development and a setup notice in production. The [demo](http://localhost:3000/demo) is always available. It includes eight fictional claims, local review history and a manual submission workflow. New demo submissions and files last until refresh. Reset demo data clears sample decisions and in-memory submissions.

## Connect an organization

Copy `.env.example` to `.env.local`. For the existing ClaimDesk Supabase project, set the project URL and publishable key. The installed Edge Function handles authenticated data access using its built-in server credentials. Keep environment files private.

| Variable | Where it belongs |
| --- | --- |
| NEXT_PUBLIC_SUPABASE_URL | Next.js project URL |
| NEXT_PUBLIC_SUPABASE_ANON_KEY | Next.js public client key. Use the Supabase publishable key or the legacy anon key. |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY | Alternative public key variable. This takes precedence if both are set. |
| GOOGLE_AI_API_KEY | Supabase Edge Function secret for live analysis |
| GOOGLE_AI_MODEL | Optional Edge Function secret, defaults to gemini-3.1-flash-lite |
| SUPABASE_SECRET_KEY | Optional Next.js server credential for running the same operations directly in Next.js. In this mode set the Google variables in Next.js as well. |

For a **fresh Supabase project**, inspect existing tables and buckets before applying the SQL in `supabase/migrations` to an empty project. The migration creates profiles, organizations, memberships, claims, documents, an append-only event history and the private receipt bucket. Run `npm run build:edge` to generate `supabase/functions/claimdesk/index.js`. Deploy this entry point as the authenticated function named `claimdesk` using the Supabase dashboard. Rebuild and redeploy it when changing the shared server operations or validation rules. The server validates the caller with Supabase Auth and scopes data to their organization. Direct browser access to application tables is revoked. The browser uploads originals to signed, unique paths. Previews use temporary signed URLs.

For Vercel, import the repository root with the Next.js preset. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` before building. The connected Edge Function handles privileged operations. Set `GOOGLE_AI_API_KEY` in Supabase Edge Function secrets to enable receipt analysis. Configure the deployed URL under Supabase Auth → URL Configuration → Site URL for confirmation emails. The app sends the receipt directly to private Storage, avoiding a large upload through the Next.js server.

## Workflow

1. Create an account and confirm the email if prompted. Sign in, enter a display name and create an organization. The creator becomes an administrator.
2. Share the invitation code privately from **Organization**. New members join as claimants. Admins can rotate the code, assign roles to other members, manage categories and view activity.
3. From **My claims**, submit an expense in INR. Attach up to five JPG, JPEG, PNG, WEBP or PDF originals, up to 10 MiB each. With Gemini configured, **Analyze Receipt** sends the selected document to Google for extraction. Check the original, correct any fields and confirm each receipt. Manual entry works independently.
4. Reviewers and admins use **Review queue** to search, filter and sort claims, compare original receipts, inspect extraction confidence, add notes and record decisions. Someone else must review their own claims. An information request returns a claim for correction. Resubmission preserves earlier events and creates a new version.
5. Claimants see decisions and reviewer notes under **My claims**. Select Refresh to retrieve changes from another session.

## Receipt checks

The Google Gen AI adapter requests structured JSON and validates it with Zod. Unknown values remain null. Original extraction results, warnings and per-field confidence are kept separately from claimant edits. The deterministic TypeScript checks run independently of the model.

- **Duplicate** compares SHA-256 file hashes, merchant and invoice number, or merchant, date, currency and amount. Conflicting invoice numbers rule out the date-and-amount match. A single letter difference in a long merchant name requires a matching invoice number, date, currency and amount. Dismissals apply to the reviewed pair of versions.
- **Missing information** checks expense details and receipt fields. Required fields below 80% confidence, corrections, inconsistent dates or merchants and extraction warnings require manual verification.
- **Amount** sums confirmed INR totals in paise. Differences of up to one paisa are tolerated by default, configurable in `lib/validation.ts`. Mixed or foreign currencies, unconfirmed totals and missing amounts stay unverified.
- **Availability** flags absent receipts and provides a request action. A flagged approval requires justification. A rejection or information request requires a message. Decisions are saved with actor, time and notes.

## Development and limits

Next.js 16 App Router, React, TypeScript, Tailwind CSS, shadcn/ui, Lucide, Supabase Auth/PostgreSQL/Storage, Google Gen AI and Zod. Run `npm test`, `npm run typecheck`, `npm run build:edge` and `npm run build`. Preview the production build with `npm start`.

Each account has one organization. Drafts are held in the open form. Abandoned uploads can require storage cleanup. The app verifies file type, size and signatures but does not perform malware scanning. Currency conversion and email notifications for review decisions are outside this version. Analysis is optional and depends on a valid Google key and model access. The demo uses manual entry only.
