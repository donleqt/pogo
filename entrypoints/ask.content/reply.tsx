import Markdown from "markdown-to-jsx/react";
import type { ComponentProps, ReactNode } from "react";

/** Opens only addresses that are safe to follow. Any other link is just its text. */
const ReplyLink = ({ children, href }: ComponentProps<"a">) =>
  href && URL.parse(href)?.protocol === "https:" ? (
    <a href={href} rel="noreferrer" target="_blank">
      {children}
    </a>
  ) : (
    children
  );

const OPTIONS = {
  // Else a reply that starts with a `---` line can lose all up to the next one.
  disableFrontmatter: true,
  disableParsingRawHTML: true,
  // Without these, a reply of one line is never a list or a heading, and one that is all a list has no element for the styles.
  forceBlock: true,
  forceWrapper: true,
  overrides: {
    a: ReplyLink,
    // Loading one would tell its host that the reply was read.
    img: ({ alt }: ComponentProps<"img">) => alt,
    table: ({ children }: { children?: ReactNode }) => (
      <div className="overflow-x-auto">
        <table>{children}</table>
      </div>
    ),
  },
  wrapper: "div",
} as const;

/** Shows the agent's reply. It is text from outside, so it cannot bring its own HTML, load anything or lead anywhere but the web. */
export const Reply = ({ children }: { children: string }) => (
  <Markdown
    className="[&_code]:bg-muted [&_pre]:bg-muted flex flex-col gap-2 [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_code]:rounded-sm [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-xs [&_h1,&_h2,&_h3,&_h4,&_h5,&_h6]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:p-2 [&_pre]:wrap-normal [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_td]:border [&_td]:px-2 [&_td]:py-1 [&_th]:border [&_th]:px-2 [&_th]:py-1 [&_th]:text-left [&_ul]:list-disc [&_ul]:pl-5"
    options={OPTIONS}
  >
    {children}
  </Markdown>
);
