// Read-only check that the public site, the app and the sign-in service are reachable.
// Uses only the publishable key that already ships to every browser. Sends no email and reads no records.
// On the free plan Supabase pauses after a week without use, which stops all sign-in while the pages still load.
import { SUPABASE } from "../app/src/config.ts";

const targets = [
  ["Website", "https://leadrevive.uk/", {}],
  ["Offer page", "https://leadrevive.uk/enquiry-check", {}],
  ["Terms", "https://leadrevive.uk/terms", {}],
  ["Contact", "https://leadrevive.uk/contact", {}],
  // Must be a real 404. Without one, every missing page looks healthy.
  ["Wrong address shows an error page", "https://leadrevive.uk/no-such-page", {}, 404],
  ["App", "https://app.leadrevive.uk/", {}],
  ["Sign-in service", new URL("/auth/v1/health", SUPABASE.url), { apikey: SUPABASE.publishableKey }],
];

const results = await Promise.all(targets.map(async ([name, url, headers, expected = 200]) => {
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
    return { name, ok: response.status === expected, detail: "HTTP " + response.status };
  } catch (error) {
    return { name, ok: false, detail: error.cause?.code ?? error.name };
  }
}));

for (const { name, ok, detail } of results) console.log(`${ok ? "PASS" : "FAIL"} ${name}: ${detail}`);
if (results.some((result) => !result.ok)) {
  console.log("If only the sign-in service fails, check whether the Supabase project is paused (docs/supabase.md).");
  process.exitCode = 1;
}
