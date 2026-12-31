import { ReactNode, ElementType } from "react";

interface ContainerProps {
  children: ReactNode;
  className?: string;
  as?: ElementType;
  // A page of text: the content keeps a reading width and stays on the same
  // left edge as every other page. Tables, charts and maps do not set this.
  narrow?: boolean;
}

// The page's width. On a desktop it widens so tables, charts and maps
// spread out (the owner, 2026-12-30: the site felt forced into the centre).
// Paragraphs keep their own reading width (max-w-2xl) inside it. Below the
// xl breakpoint nothing changes.
export const CONTAINER_WIDTH = "max-w-5xl xl:max-w-7xl 2xl:max-w-[90rem]";

export function Container({
  children,
  className = "",
  as: Tag = "div",
  narrow = false,
}: ContainerProps) {
  return (
    <Tag
      className={`mx-auto w-full ${CONTAINER_WIDTH} px-6 sm:px-10 lg:px-16 ${className}`}
    >
      {narrow ? <div className="max-w-3xl">{children}</div> : children}
    </Tag>
  );
}
