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
    // Migration 0024: personal data. No policy of any kind; service role only.
    { table: "subscribers", row: { email: "rls-test@example.test" } },
    { table: "subscribe_attempts", row: { client_hash: "0".repeat(64) } },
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

  // --- 4. The public change log (migration 0023) ---
  // Through the API, as anon: the table answers, and a write is refused.
  // Whether anon sees visible entries and not hidden ones is exercised in
  // scripts/test-0023.sql, which can create both kinds; this script holds
  // only the anon key and the table may be empty, so a check of that here
  // would pass without testing anything.
  console.log("\n4. Testing anon access to public_changes through the API...");
  const log = await client.from("public_changes").select("id").limit(1);
  if (log.error) {
    console.error(`   FAIL: anon SELECT on public_changes errored (${log.error.code}): ${log.error.message}`);
    process.exit(1);
  }
  console.log("   PASS: anon SELECT on public_changes is allowed");
  const logWrite = await client
    .from("public_changes")
    .insert({ table_name: "cities", record_id: nowhere, subject: "rls-test", field: "status", kind: "added" });
  if (!logWrite.error) {
    console.error("   FAIL: anon INSERT into public_changes succeeded. Anyone could forge a changelog entry!");
    process.exit(1);
  }
  if (logWrite.error.code !== "42501") {
    console.error(`   FAIL: anon INSERT into public_changes failed for a reason other than RLS (code ${logWrite.error.code}): ${logWrite.error.message}`);
    process.exit(1);
  }
  console.log("   PASS: anon INSERT into public_changes refused by RLS");
  // With no update or delete policy these touch no rows; they must not error
  // in a way that hides a success, and must not change anything.
  const logHide = await client.from("public_changes").update({ hidden: true }).neq("id", nowhere).select("id");
  if (logHide.data && logHide.data.length > 0) {
    console.error(`   FAIL: anon UPDATE changed ${logHide.data.length} row(s) in public_changes`);
    process.exit(1);
  }
  const logDelete = await client.from("public_changes").delete().neq("id", nowhere).select("id");
  if (logDelete.data && logDelete.data.length > 0) {
    console.error(`   FAIL: anon DELETE removed ${logDelete.data.length} row(s) from public_changes`);
    process.exit(1);
  }
  console.log("   PASS: anon UPDATE and DELETE on public_changes change nothing");

  // --- Vehicles (migration 0027): the public may read published, sourced
  // rows and write nothing. Staging holds no vehicle, so a read must return
  // no rows and no error; an insert must be refused by RLS, not by a check.
  const vehicleRows: { table: string; row: Record<string, unknown> }[] = [
    { table: "vehicles", row: { company_id: companyId, slug: "rls-test", name: "RLS test", status: "announced", is_published: true } },
    {
      table: "vehicle_facts",
      row: { vehicle_id: nowhere, fact: "seats", value: 4, stated_by: "rls-test", as_of: "2026-01-01", source_id: nowhere, source_tier: "press_reported" },
    },
  ];
  for (const { table, row } of vehicleRows) {
    console.log(`\nTesting anon access to ${table} (read published only, write nothing)...`);
    const read = await client.from(table).select("id").limit(1);
    if (read.error) {
      console.error(`   FAIL: SELECT on ${table} errored (${read.error.code}): ${read.error.message}`);
      process.exit(1);
    }
    console.log(`   PASS: anon SELECT on ${table} is allowed (${read.data.length} row(s) visible)`);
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
