import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { LessonMarkdown } from "../apps/web/src/app/(platform)/learn/_components/lesson-markdown";

test("lesson Markdown renders course steps, local commands and safe external links", () => {
  const html = renderToStaticMarkup(
    <LessonMarkdown
      body={
        "1. Check the file.\n2. Review the diff.\n\n```sh\ngit status\n```\n\n[Source](https://example.org/docs)\n\n[Invalid](javascript:alert(1))\n\n<script>ignored()</script>\n\n![tracker](https://example.org/image.png)"
      }
    />,
  );
  expect(html).toContain("<ol>");
  expect(html).toContain("git status");
  expect(html).toContain('href="https://example.org/docs"');
  expect(html).toContain('rel="noopener noreferrer"');
  expect(html).not.toContain("javascript:");
  expect(html).not.toContain("<script");
  expect(html).not.toContain("<img");
});
