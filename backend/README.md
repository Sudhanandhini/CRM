# Vidyqora Lead Manager - Backend

Node.js + Express + MongoDB (Mongoose) API for the Lead Manager proposal only: leads, round-robin lead owners,
stages and follow-ups, timeline and call / communication logs, automatic emails, third-party lead APIs
(website form, Facebook / Instagram Lead Ads, Google Ads, partner Lead API), Form Desk admission form,
online payment (Razorpay), document folders, reports and role-based access.

Roles: `admin` (Super Admin), `manager` (Admission Manager), `counsellor` (lead owner), `accounts`.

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
