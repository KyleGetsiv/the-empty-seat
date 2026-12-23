// Which operator a mention is about. Shown on every mention of a document
// that discusses more than one operator, so a quote about one is never read
// as being about another (plans/lane-3-earnings-eight-companies.md, part A2).

export function SubjectTag({ name }: { name: string | null }) {
  return (
    <p className="mb-2 text-xs uppercase tracking-wide font-medium text-accent">
      {name ? `About ${name}` : "Operator not recorded"}
    </p>
  );
}
