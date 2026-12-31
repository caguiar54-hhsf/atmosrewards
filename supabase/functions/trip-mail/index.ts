import { makeHandler } from "./mail.js";

// Secrets RESEND_API_KEY and RESEND_WEBHOOK_SECRET are set in the Supabase dashboard. Deployed
// without the login check because Resend calls it; the handler checks Resend's signature instead.
Deno.serve(makeHandler({ env: (name: string) => Deno.env.get(name), fetch }));
