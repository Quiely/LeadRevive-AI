// The live photo calls, through the real Supabase library with a pretend server.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { supabasePhotos } from "../app/src/data/photoFiles.ts";
import { photoUrls } from "../app/src/market/photo.ts";

const seen: { method: string; url: string; body: unknown }[] = [];
let status = 200;
const sb = createClient("https://example.invalid", "sb_publishable_test", { auth: { persistSession: false }, global: { fetch: async (url, init) => {
  const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
  seen.push({ method: init?.method ?? "GET", url: String(url), body });
  const reply = String(url).includes("/sign/") ? (body as { paths: string[] }).paths.map(path => path.startsWith("hidden") ? { path, signedURL: null, error: "Either the object does not exist or you do not have access to it" } : { path, signedURL: `/object/sign/listing-photos/${path}?token=t`, error: null }) : { Key: "k", Id: "i" };
  return new Response(JSON.stringify(status === 200 ? reply : { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" }), { status, headers: { "content-type": "application/json" } });
} } });

test("a page of photos is one request, hidden ones are left out, and addresses are reused", async () => {
  const url = photoUrls(supabasePhotos(sb));
  assert.deepEqual(await Promise.all([url("a.jpg"), url("hidden.jpg"), url("b.jpg"), url("a.jpg")]), ["https://example.invalid/storage/v1/object/sign/listing-photos/a.jpg?token=t", null, "https://example.invalid/storage/v1/object/sign/listing-photos/b.jpg?token=t", "https://example.invalid/storage/v1/object/sign/listing-photos/a.jpg?token=t"]);
  assert.equal(seen.length, 1); assert.deepEqual((seen[0]!.body as { paths: string[] }).paths, ["a.jpg", "hidden.jpg", "b.jpg"]);
  await url("a.jpg"); assert.equal(seen.length, 1);
});

test("uploads never overwrite, and a refusal is explained without database wording", async () => {
  seen.length = 0;
  const files = supabasePhotos(sb);
  await files.upload("a.jpg", new Blob(["x"], { type: "image/jpeg" })); await files.remove(["a.jpg"]);
  assert.deepEqual(seen.map(s => s.method), ["POST", "DELETE"], "PUT would replace a file");
  status = 400;
  await assert.rejects(files.upload("a.jpg", new Blob(["x"])), /didn't upload/); await assert.rejects(files.remove(["a.jpg"]), /couldn't be cleared/);
  status = 200;
});
