import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { getSiteContent } from "@/lib/site-content";
import { Container } from "@/components/ui/Container";
import { ownerTextOrDraft } from "@/lib/methodology";
import { COPY_DRAFTS } from "@/lib/copy-drafts";

// The database text (site_content, thesis_paragraphs) calls Waymo the
// project's focus and says coverage of other operators is still to come.
// Neither has been true since the rebuild. Until the owner edits that row, this page
// shows the draft below; an edit in /admin/site-content/thesis_paragraphs
// replaces it at once (lane 22).
// The draft itself is in lib/copy-drafts.ts, where the admin editor reads it too.

export async function Thesis() {
  const content = await getSiteContent("thesis_paragraphs");
  const body = ownerTextOrDraft(content, COPY_DRAFTS.thesis_paragraphs);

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
