import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { getSiteContent } from "@/lib/site-content";
import { Container } from "@/components/ui/Container";
import { ownerTextOrDraft } from "@/lib/methodology";

// The database text (site_content, thesis_paragraphs) calls Waymo the
// project's focus and says coverage of other operators is still to come.
// Neither has been true since the rebuild. Until the owner edits that row, this page
// shows the draft below; an edit in /admin/site-content/thesis_paragraphs
// replaces it at once (lane 22).
// TODO: user to replace with final copy (edit via /admin/site-content/thesis_paragraphs)
export const THESIS_DRAFT = `The Empty Seat tracks who is ahead in robotaxis, from company filings, earnings calls and regulator data. The [scoreboard](/) compares every operator on the same four measures.

This page is the Waymo deep dive. Waymo gets one because it discloses the most: a weekly ride count, a city list, and quarterly trip filings in California. The sections below chart each of those over time, with the stretches where the company said nothing left visible.`;

export async function Thesis() {
  const content = await getSiteContent("thesis_paragraphs");
  const body = ownerTextOrDraft(content, THESIS_DRAFT);

  return (
    <section className="border-b border-border">
      <Container className="py-16 sm:py-24 max-w-2xl">
        <div className="prose prose-editorial font-sans text-base text-foreground leading-relaxed [&_p]:mb-5 [&_p:last-child]:mb-0">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>
            {body}
          </ReactMarkdown>
        </div>
      </Container>
    </section>
  );
}
