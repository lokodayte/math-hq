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
5. `supabase/migrations/20261228000005_direct_links.sql`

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

In **Authentication → Users → Add user → Create new user**, create one for the student and one for each mentor. Give each a different strong password and tick **Auto Confirm User**. Every new account is a student account.

## 7. Make the mentors

In the SQL Editor run this once for each mentor, with their real address. It is the only way to become a mentor; nobody can do it from the app.

```sql
select private.make_mentor('mentor-address@example.com');
```

Do this before the account is used for lessons.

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

There are no codes to type. In the SQL Editor run this once for each mentor, with the mentor's address first:

```sql
select private.link_mentor('mentor-address@example.com', 'student-address@example.com');
```

It answers `linked`. The mentor sees the student at once, and the student sees the mentor's name and what is shared under **Իմ հաշիվը** (My account). Only the owner of the Supabase project can make a link; nobody can do it from the website.

**What a mentor sees.** All answers, activity and progress. **Տեսնել նրա էջը** (See their page) opens the app the way the student sees it, follows them from page to page and changes nothing. Unsubmitted typing, private notes and scratchpads stay with the student.

**Two mentors.** Both see the student's work. Messages are private to each mentor, and only the author of an assignment can change it. If both change the daily plan, the newer change counts. Each mentor should enter a name in Settings, so the student can tell them apart.

The student or the mentor can end the link in their settings. Access stops immediately. To restore it, run the command again.

## 11. Check that it works

1. As the student, answer a question. The top line should say **Համաժամեցված է**.
2. As the mentor, on another device, press **Տեսնել նրա էջը**. The same question and answer appear within moments.
3. Assign something; it appears in the student's plan for the day.
4. As the student, draw on the scratchpad of an exercise, press **Դիմել մենթորին**, switch on **Կցել սևագիրը** and send. The mentor sees the page under **Messages**. Without that switch nothing from the scratchpad is sent.
5. In Supabase open **Advisors → Security Advisor**. It should show no errors. Notes about "security definer" functions are expected: those are the few checked functions the app uses.

## 12. Keep it healthy

- **Pausing.** A free project is paused after about a week with too little activity. The student can go on studying, and the answers are sent after you press **Restore** in the dashboard. A paid plan does not pause.
- **Backups.** The free plan has no automatic backups. Once a month use **Account data → Download account data** in the student's account and keep the file somewhere private.
- **Lost authenticator.** In **Authentication → Users**, open the mentor and remove the factor, then set it up again.
- **A leaked secret key or password.** Replace it at once under **Settings → API Keys** or **Settings → Database**.
- **Keeping records for a limited time.** The student can choose this, or delete the account and everything in it, under **Իմ հաշիվը**.
- **Changing the database later.** Add a new numbered file in `supabase/migrations/`. Do not edit the ones that have already been run. If your project already has some of the files, run only the newer ones.

Supabase changes its menus from time to time. If a name here does not match, search for it in the [documentation](https://supabase.com/docs).
