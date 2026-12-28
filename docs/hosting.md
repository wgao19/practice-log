# Hosting

The live site runs on Vercel (Hobby) with its database on Neon (Free), both in
Singapore. Each pull request gets a preview site with its own test database.

**No values belong in this repo**: not the database addresses, not the invite
code.

## First-time setup

### 1. Create the Vercel project

In Vercel, choose **Add New → Project**, import this repository and click
**Deploy**. Leave the build settings alone: `vercel.json` has them. This first
deploy fails, saying `DATABASE_URL` isn't set. That's expected: the project has
to exist before the databases can be connected to it.

### 2. Create the two databases

In the project, open **Storage → Create Database → Neon**, twice. Choose the
Free plan and **Singapore** for both; the region can't be changed later.

| Database | Environments |
|---|---|
| `practice-log-prod`, for the live site | Production only |
| `practice-log-test`, for previews | Preview only |

When connecting each one:

- Leave both boxes under **Create database branch for deployment** unticked.
  A branch starts as a copy of its database, live data included.
- Leave **Custom Prefix** blank, so the setting is named `DATABASE_URL`.

Vercel adds `DATABASE_URL` for each environment. Then open **Deployments**, and
choose **Redeploy** in the failed deploy's **⋯** menu.

To limit who can register, set `INVITE_CODE` for Production under **Settings →
Environment Variables**. Without it, anyone with the address can. Changed
settings only take effect on the next deploy.

### 3. Turn on Google sign-in

1. [Create a project](https://console.cloud.google.com/projectcreate) called
   Practice Log, and check that it's the one selected at the top of the page.
2. Open the [Google Auth Platform](https://console.cloud.google.com/auth/overview)
   and click **Get started**. App name "Practice Log", audience **External**.
3. Under [Clients](https://console.cloud.google.com/auth/clients), click
   **Create client**. "Web application" is a choice in the **Application type**
   dropdown.
4. Under **Authorized JavaScript origins**, add the live address (`https://…`,
   no slash at the end), `http://localhost` and `http://localhost:3000`. Leave
   redirect URIs empty.
5. Copy the **Client ID** into `GOOGLE_CLIENT_ID` in Vercel, for Production
   only, and redeploy. The client secret isn't used; don't put it anywhere.
6. Under [Audience](https://console.cloud.google.com/auth/audience), click
   **Publish app**. Until then, only test users you list can sign in.

## What a deploy does

`server/deploy.js` runs as the build command. If it fails, the deploy stops and
the previous version stays live.

- **Production:** applies new migrations to the live database.
- **Preview:** empties the test database and adds the sample account. Log in as
  `sample` with the password `practice-log`. All previews share this database,
  so the newest deploy resets it for the others. Google sign-in isn't available
  there, because Google only accepts addresses listed in the client.

Previews refuse to reset a database that has tables and wasn't created as a test
one, and the live site refuses to use a test database. Mixing up the two
addresses fails the deploy and deletes nothing.

## Checking the live site

After the first deploy:

- Register, time a short session with a pause, and add break time and notes.
- Redeploy, and check the session is still there.
- Sign in with Google.

## Forgotten passwords

On a computer with this repository, put the live `DATABASE_URL` in `.env` (in
Vercel: **Storage → practice-log-prod → Open in Neon → Connect**), then:

```bash
npm run reset-password -- their_handle
```

This logs them out everywhere and disconnects their devices, Siri included, so
they need to connect those again.

Give them the password it prints, and take `DATABASE_URL` out of `.env` again.

## Limits

- **Vercel Hobby** is for non-commercial personal use. Going over its monthly
  limits, which cover all your projects together, pauses them.
- **Neon Free** sleeps after 5 idle minutes and wakes in under a second.
- **Restoring:** Neon Free can only go back 6 hours. There is no other backup.
