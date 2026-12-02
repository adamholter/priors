/** Whether sign-in is set up. Apart from `auth.ts` so server code can ask without its client hooks. */
export const authEnabled = !!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
