# Vidyqora Lead Manager - Backend

Node.js + Express + MongoDB (Mongoose) API for the Lead Manager proposal only: leads, round-robin lead owners,
stages and follow-ups, timeline and call / communication logs, automatic emails, third-party lead APIs
(website form, Facebook / Instagram Lead Ads, Google Ads, partner Lead API), Form Desk admission form,
online payment (Razorpay), document folders, reports and role-based access.

Roles: `admin` (Super Admin), `manager` (Admission Manager), `counsellor` (lead owner), `accounts`.

## Mithila programme enquiries

The Mithila Next.js website forwards BBA, BCA, MBA and MCA counselling requests from
`frontend/src/pages/api/submit-meritto.js`. In development, run the CRM API on port 5000
with a test database and email disabled. Run the website with `npm run dev` and open
`http://localhost:30060/programs/bba` (or mba, bca, mca). Local programme submissions
use the CRM enquiry endpoint and skip Meritto and the admissions inbox.

For production, create a key under Leads → Settings → Integrations → New API key
with source Website. Set these private variables on the **Next.js server** before deployment.

```dotenv
CRM_BASE_URL=https://your-public-crm-host.example
CRM_LEAD_API_KEY=replace-with-the-issued-key
```

Use the CRM origin without an API path. Build and restart the website with the four
programme components and shared API route. Verify a consented submission under Leads →
Lead Manager, source Website. A repeated phone or email adds a timeline re-enquiry.
Monitor the website server logs for `Programme CRM sync failed`. A failed CRM copy
does not block Meritto or email and is not retried automatically. Reconcile missed
submissions with the admissions inbox.

## Student portal

New Mithila programme enquiries require email, Indian mobile and consent. The website
forwards the programme URL in `landing_page`. The CRM uses that URL to start registration.
Students sign in at `APP_URL/student` with their email and a temporary password valid
for 24 hours. They can request a replacement from the sign-in page when it expires.
After email verification, Save & Continue records the profile and opens `/welcome`.
Start Your Application creates the draft. Returning students can resume the same draft.
The CRM timeline records profile changes separately from application starts.
Verification codes expire in five minutes, allow
five attempts and have a one-minute resend delay. Student sessions last two hours.

To use Gmail for student credentials and email verification only, set
`STUDENT_GMAIL_USER` and `STUDENT_GMAIL_PASS` (app password) in the backend environment.
These override general SMTP settings for those messages, including during development.
Restart the backend after changing the environment.

For preview-only testing, keep `NODE_ENV=development` and leave `STUDENT_GMAIL_USER` and `SMTP_HOST`
blank. Submit a fresh website enquiry with unique test contact details. On the backend
machine, open `%TEMP%\vidyqora-student-preview` in Windows Explorer. Use the newest
`-login.html` file, then request the email code on the profile screen. The corresponding
`-email.html` file uses the same lead ID. These files contain private
test credentials. Keep them local and remove them after testing. The CRM timeline
records previews separately from actual sends. A repeat enquiry never replaces a
password. Leads with existing applications keep their original Form Desk access.

For production, set `NODE_ENV=production`, the HTTPS frontend `APP_URL`, `JWT_SECRET`,
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`. Configure the four courses and their fees in Form Desk. Paid programmes
lock the completed draft until the gateway or accounts team confirms payment, then
submit it automatically. Free applications submit immediately.

Run `node --import tsx --test tests/student.mjs` in the backend directory for the
integration test. It uses a temporary local MongoDB database, preview messages and
a simulated payment.

## Run
```bash
cp .env.example .env      # set MONGO_URI (its own database) and JWT_SECRET
npm install
npm run seed              # demo users and leads - WIPES this database, test only
npm run dev               # http://localhost:5000
```
Demo logins after seeding: admin@ / manager@ / shalini@ / accounts@vidyqora.edu with Admin@123, Manager@123, Counsellor@123, Accounts@123.

## Deploy (cPanel Node.js app)
`npm install && npm run build`, startup file `dist/index.js`. If the built frontend sits next to this folder
(`../frontend/dist`), the API also serves it, so one domain runs both.

## Integrations (URLs are under /api/public)
- Website enquiry form: POST /api/public/enquiry (embed code under Leads > Settings > Integrations)
- Lead API for portals / WhatsApp providers: POST /api/public/leads with header x-api-key
- Facebook / Instagram Lead Ads webhook: /api/public/webhooks/facebook (FB_VERIFY_TOKEN, FB_APP_SECRET, FB_PAGE_ACCESS_TOKEN)
- Google Ads lead form webhook: /api/public/webhooks/google (GOOGLE_LEAD_KEY)
- Razorpay: RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET; webhook /api/public/webhooks/razorpay (RAZORPAY_WEBHOOK_SECRET)
