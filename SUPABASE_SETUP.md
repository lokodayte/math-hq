# Connecting accounts and the mentor workspace

The app works without this. Do it when you want the student's progress on several devices and the mentor workspace. Allow about an hour. You do not need to write code.

**Two keys, one rule.** Supabase shows a *publishable* key and a *secret* key. Only the publishable key goes into this app. Never put the secret key, the `service_role` key or the database password in this project, in GitHub or in a message.

## 1. Create the project

Sign in at [supabase.com](https://supabase.com), press **New project**, choose a region near the student (Frankfurt is close to Armenia) and save the database password in a password manager.

## 2. Create the tables and access rules

Open **SQL Editor → New query**. Paste the whole content of each file, press **Run**, and wait for "Success" before the next one. The order matters:

1. `supabase/migrations/20261227000001_schema.sql`
2. `supabase/migrations/20261227000002_security.sql`
3. `supabase/migrations/20261227000003_functions.sql`
4. `supabase/migrations/20261227000004_v2.sql`

Run each file once. (If you use the Supabase command-line tool, `supabase db push` does the same.)

## 3. Turn off public registration

In **Authentication → Sign In / Providers**, switch off **Allow new users to sign up**. Leave the Email provider on. From now on only you can create accounts. Set the minimum password length to 10 or more on the same page.

## 4. Set the website address

In **Authentication → URL Configuration**:

- **Site URL**: `https://<username>.github.io/math-hq/`
- **Redirect URLs**: add `https://<username>.github.io/math-hq/?reset=1`

Without the second one, the password reset link will not open the right page.

## 5. Set up email for password resets

Supabase's built-in sender delivers only to members of your Supabase team, and only a couple of messages an hour. For the student to reset a password without help, add your own sender under **Authentication → Emails → SMTP Settings** ([instructions](https://supabase.com/docs/guides/auth/auth-smtp)). Until then, you can set a new password for them yourself under **Authentication → Users**.

## 6. Create the accounts

In **Authentication → Users → Add user → Create new user**, create one for the student and one for each mentor. Give each a different strong password and tick **Auto Confirm User**. Every new account is a student account belonging to a minor.

## 7. Make the mentors

In the SQL Editor run this once for each mentor, with their real address. It is the only way to become a mentor; nobody can do it from the app.

```sql
select private.make_mentor('mentor-address@example.com');
```

Do this before the account is used for lessons. If the student is an adult, run `select private.set_minor('student-address@example.com', false);` and guardian approval will not be asked for.

## 8. Connect the website

In Supabase open **Settings → API Keys** and copy the **publishable** key (`sb_publishable_…`). The project URL is under **Settings → Data API**.

In the GitHub repository open **Settings → Secrets and variables → Actions → Variables** and add two repository variables:

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | the project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | the publishable key |

Then open **Actions → Check and deploy → Run workflow**. The build stops if it is given a secret key. To use them on your own computer, copy `.env.example` to `.env.local` and fill it in; Git ignores that file.

## 9. Protect the mentor account

Sign in on the website as the mentor, open **Settings → Security** and turn on two-step sign-in with an authenticator app. **Do this before linking the student.** Once it is on, the database refuses to show student records until the code has been entered. Until it is on, the password alone is enough.

## 10. Link the student

1. Mentor: **Settings → Invite a student → Create code**. The code works once, for three days. Tell it to the student in person or by phone.
2. Student: **Իմ հաշիվը** (My account), enter the code, read what will be shared, agree.
3. Parent or guardian, on the student's device: enter their name and choose a PIN that the student does not know, then approve the link with it.

Nothing is visible to the mentor before step 3. The PIN records the guardian's agreement; it does not prove who typed it, so agree on it together. If it is forgotten, run `select private.reset_guardian_pin('student-address@example.com');`.

**A second mentor** repeats these steps with their own code. The student opens **Ավելացնել ևս մեկ մենթոր** on the same page; the PIN stays the same. Both mentors see the student's work. Messages are private to each mentor, and only the author of an assignment can change it. If both change the daily plan, the newer change counts. Each mentor should enter a name in Settings, so the student can tell them apart.

The student can end the link at any time on the same page, and the mentor in Settings. Access stops immediately.

## 11. Check that it works

1. As the student, answer a question. The top line should say **Համաժամեցված է**.
2. As the mentor, on another device, the answer appears under **Activity** within moments.
3. Assign something; it appears in the student's plan for the day.
4. As the student, draw on the scratchpad of an exercise, press **Դիմել մենթորին**, switch on **Կցել սևագիրը** and send. The mentor sees the page under **Messages**. Without that switch nothing from the scratchpad is sent.
5. In Supabase open **Advisors → Security Advisor**. It should show no errors. Notes about "security definer" functions are expected: those are the few checked functions the app uses.

## 12. Keep it healthy

- **Pausing.** A free project is paused after about a week with too little activity. The student can go on studying, and the answers are sent after you press **Restore** in the dashboard. A paid plan does not pause.
- **Backups.** The free plan has no automatic backups. Once a month use **Account data → Download account data** in the student's account and keep the file somewhere private.
- **Lost authenticator.** In **Authentication → Users**, open the mentor and remove the factor, then set it up again.
- **A leaked secret key or password.** Replace it at once under **Settings → API Keys** or **Settings → Database**.
- **Keeping records for a limited time.** The student can choose this, or delete the account and everything in it, under **Իմ հաշիվը**.
- **Changing the database later.** Add a new numbered file in `supabase/migrations/`. Do not edit the four that have already been run. If you connected a project before version 2, run only file 4.

Supabase changes its menus from time to time. If a name here does not match, search for it in the [documentation](https://supabase.com/docs).
