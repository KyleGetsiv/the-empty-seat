// scripts/seed-earnings-companies.ts
// Makes sure the companies table has every speaker and every operator the
// eight-speaker earnings tracker refers to (lane 3 part A).
//
// Dry run by default: prints the plan and writes nothing. --write inserts
// the missing rows. Existing rows are never changed. Fails if the table
// cannot be read, reads as empty, or a required row is missing that this
// script is not allowed to create.
//
// Run from the "Seed earnings companies" workflow, not from a session.

import { createClient } from "@supabase/supabase-js";
import { planCompanySeed } from "@/lib/earnings-companies";

async function main() {
  const write = process.argv.includes("--write");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

  const { data, error } = await client.from("companies").select("slug");
  if (error || !data) throw new Error(`could not read companies: ${error?.message ?? "no data returned"}`);
  if (data.length === 0) throw new Error("companies read as empty; refusing to plan against an empty table");

  const plan = planCompanySeed(data.map((c) => c.slug));
  console.log(`[seed-companies] present (${plan.present.length}): ${plan.present.join(", ")}`);
  console.log(`[seed-companies] to insert (${plan.toInsert.length}): ${plan.toInsert.map((c) => c.slug).join(", ") || "none"}`);
  if (plan.unresolved.length > 0) {
    throw new Error(`required companies missing and not creatable here: ${plan.unresolved.join(", ")}`);
  }
  if (!write) {
    console.log("[seed-companies] dry run: nothing written");
    return;
  }
  if (plan.toInsert.length === 0) {
    console.log("[seed-companies] nothing to insert");
    return;
  }
  // Plain insert, not upsert: the slug is unique, so a row that appeared
  // since the read makes this fail instead of overwriting it.
  const { error: insErr } = await client.from("companies").insert([...plan.toInsert]);
  if (insErr) throw new Error(`insert failed: ${insErr.message}`);
  console.log(`[seed-companies] inserted ${plan.toInsert.length}: ${plan.toInsert.map((c) => c.slug).join(", ")}`);
}

main().catch((err) => {
  console.error(`[seed-companies] FAILED: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
