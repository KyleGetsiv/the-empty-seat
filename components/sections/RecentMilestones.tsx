import { createSupabaseServerClient } from "@/lib/supabase/server";
import { Container } from "@/components/ui/Container";
import { Heading } from "@/components/ui/Heading";
import { MilestoneCard } from "@/components/milestones/MilestoneCard";

export async function RecentMilestones() {
  const supabase = await createSupabaseServerClient();

  // Milestones belong to a company. This section is Waymo's; without the
  // company, another operator's milestone appears under Waymo's heading
  // (plans/lane-34-deep-dives.md).
  const { data: waymo } = await supabase.from("companies").select("id").eq("slug", "waymo").single();
  const { data } = waymo
    ? await supabase
        .from("milestones")
        .select("id, event_date, headline, body, tags, kyle_annotation")
        .eq("company_id", waymo.id)
        .eq("is_published", true)
        .order("event_date", { ascending: false })
        .limit(5)
    : { data: null };

  const milestones = data ?? [];

  // The section is always drawn: the deep dive's row of links names it, and
  // a link must land on something (Codex review, pull request 177). With no
  // milestone on file it says so.
  return (
    <section id="milestones" className="border-b border-border scroll-mt-20">
      <Container className="py-24 sm:py-32">
        <Heading level={2}>Milestones</Heading>

        {/* TODO: user to replace with section intro copy */}
        <p className="mt-3 text-muted text-base max-w-2xl">
          Key moments in Waymo&apos;s commercial history, from city launches to scale milestones.
        </p>

        {milestones.length === 0 ? (
          <p className="mt-6 text-sm text-muted">No milestones are on file.</p>
        ) : (
          <div className="mt-4">
            {milestones.map((m) => (
              <MilestoneCard key={m.id} milestone={m} linked />
            ))}
          </div>
        )}

      </Container>
    </section>
  );
}
