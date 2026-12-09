# Vidyqora Lead Manager - Frontend

React + Vite + Tailwind CSS. Theme: primary #062a52, secondary #d9c39b.

Pages: Dashboard, Leads (Lead Manager, lead details with timeline / calls / follow-ups / documents,
Pending activity, Analytics, Settings), Form Desk, Documents (need folders and letter templates), Reports,
Users, Permissions, and the public student form at /apply.

## Run
```bash
npm install
npm run dev      # http://localhost:5173, proxies /api to http://localhost:5000
npm run build    # dist/
```
Set VITE_API_URL only if the API is on a different domain.
