/** The app's settings, from environment variables. */
export const appOptions = (env = process.env) => ({
  inviteCode: (env.INVITE_CODE ?? '').trim(),
  googleClientId: (env.GOOGLE_CLIENT_ID ?? '').trim(),
  // Vercel sits in front of the app and sets the visitor's real address.
  trustProxy: Boolean(env.VERCEL),
});
