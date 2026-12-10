# Admin dashboard setup (one time, about 10 minutes)

1. **Create a project** at supabase.com (free plan is enough).
2. **Database + storage:** SQL Editor -> New query. Open `supabase/setup.sql`, change `OWNER_EMAIL_HERE` (last line) to the owner's email, paste it all in, click Run.
3. **Owner login:** Authentication -> Users -> Add user -> Create new user. Use the same email, a strong password, and tick Auto Confirm.
4. **Block strangers:** Authentication -> Sign In / Providers (or Settings) -> turn OFF "Allow new users to sign up".
5. **Connect the site:** Project Settings -> API. Copy the Project URL and the `anon public` key into `js/supabase-config.js` (never the service_role key). Upload that file to GitHub.
6. Upload the rest of the changed files to GitHub (`admin.html`, `experiences.html`, `css/`, `js/`).
7. Open `yourwebsite/admin.html` and log in.

Events appear in the Events section of the Experiences page and move to Past events automatically after their end time. Gallery uploads appear first in the Experiences gallery. No redeploys are needed after setup.
