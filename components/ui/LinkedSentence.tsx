// A sentence from lib/page-copy.ts with one phrase in it made a link.
// The sentence stays whole in the copy file, where it can be read and
// checked as a sentence, and the link is added here.

import Link from "next/link";

interface Props {
  text: string;
  // The words to link. Must appear in `text`; if they do not, the sentence
  // is shown without a link (a test fails first: scripts/test-voice.ts).
  phrase: string;
  href: string;
  className?: string;
}

const linkClass = "underline underline-offset-2 hover:text-accent";

export function LinkedSentence({ text, phrase, href, className = linkClass }: Props) {
  const at = text.indexOf(phrase);
  if (at < 0) return <>{text}</>;
  const inner = href.startsWith("/") && !href.includes("#") ? (
    <Link href={href} className={className}>
      {phrase}
    </Link>
  ) : (
    <a href={href} className={className}>
      {phrase}
    </a>
  );
  return (
    <>
      {text.slice(0, at)}
      {inner}
      {text.slice(at + phrase.length)}
    </>
  );
}
