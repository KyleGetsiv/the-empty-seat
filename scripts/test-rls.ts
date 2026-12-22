// scripts/test-rls.ts
// Verifies that unauthenticated (anon key) writes are blocked by RLS.
// Run with: npx tsx scripts/test-rls.ts
//
// Expected outcome: INSERT fails with a policy violation error;
// SELECT succeeds and returns the seeded companies.

import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY");
  process.exit(1);
}

const client = createClient(url, anonKey);

async function main() {
  // --- 1. SELECT (should succeed) ---
  console.log("1. Testing anon SELECT on companies...");
  const { data: rows, error: selectError } = await client
    .from("companies")
    .select("slug, display_name");

  if (selectError) {
    console.error("   FAIL: SELECT returned error:", selectError.message);
    process.exit(1);
  }
  if (!rows || rows.length === 0) {
    // An empty or missing table would make the INSERT check below meaningless:
    // it "passed" against a database with no tables at all (2026-12-22).
    console.error("   FAIL: SELECT returned no rows; the database is not seeded, so this test proves nothing");
    process.exit(1);
  }
  console.log(`   PASS: SELECT returned ${rows.length} rows`);
  rows.forEach((r) => console.log(`         ${r.slug}: ${r.display_name}`));

  // --- 2. INSERT (must fail, and must fail because of RLS) ---
  console.log("\n2. Testing anon INSERT into companies (must be refused by RLS)...");
  const { error: insertError } = await client
    .from("companies")
    .insert({ slug: "rls-test", display_name: "RLS Test Co" });

  if (!insertError) {
    console.error("   FAIL: INSERT succeeded. RLS is NOT enforced!");
    process.exit(1);
  }
  // 42501 is Postgres "insufficient privilege", which is what an RLS policy
  // violation returns. Any other error (missing table, bad column, network)
  // is not evidence that RLS works.
  if (insertError.code !== "42501") {
    console.error(`   FAIL: INSERT failed for a reason other than RLS (code ${insertError.code}): ${insertError.message}`);
    process.exit(1);
  }
  console.log("   PASS: INSERT refused by RLS:", insertError.message);

  // --- 3. Tables with no public access at all (migration 0014) ---
  // Anon must see no rows and must be refused on insert. This alone cannot
  // tell "locked down on purpose" from "no policies at all"; the catalog
  // check in scripts/check-policies.sql covers that half.
  const companyId = (await client.from("companies").select("id").limit(1)).data?.[0]?.id as string | undefined;
  if (!companyId) {
    console.error("   FAIL: could not read a company id for the closed-table checks");
    process.exit(1);
  }
  const nowhere = "00000000-0000-0000-0000-000000000000";
  const closed: { table: string; row: Record<string, unknown> }[] = [
    {
      table: "proposed_changes",
      row: { target_table: "cities", operation: "insert", payload: {}, company_id: companyId, source_id: nowhere, origin: "rls-test" },
    },
    { table: "job_runs", row: { job: "rls-test", started_at: new Date(0).toISOString(), status: "ok" } },
  ];
  for (const { table, row } of closed) {
    console.log(`\n3. Testing anon access to ${table} (must be closed)...`);
    const read = await client.from(table).select("id").limit(1);
    if (read.error) {
      console.error(`   FAIL: SELECT on ${table} errored (${read.error.code}): ${read.error.message}`);
      process.exit(1);
    }
    if (read.data.length > 0) {
      console.error(`   FAIL: anon can read rows from ${table}`);
      process.exit(1);
    }
    console.log(`   PASS: anon sees no rows in ${table}`);
    const write = await client.from(table).insert(row);
    if (!write.error) {
      console.error(`   FAIL: anon INSERT into ${table} succeeded. RLS is NOT enforced!`);
      process.exit(1);
    }
    if (write.error.code !== "42501") {
      console.error(`   FAIL: anon INSERT into ${table} failed for a reason other than RLS (code ${write.error.code}): ${write.error.message}`);
      process.exit(1);
    }
    console.log(`   PASS: anon INSERT into ${table} refused by RLS`);
  }
}

main();
