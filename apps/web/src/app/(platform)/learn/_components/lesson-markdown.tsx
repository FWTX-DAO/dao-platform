import Markdown from "react-markdown";

// Only the document elements used for lessons are rendered. React handles text escaping.
export function LessonMarkdown({ body }: { body: string }) {
  return (
    <div className="space-y-4 text-[15px] leading-7 text-gray-800 break-words [&_a]:text-dao-blue [&_a]:underline [&_blockquote]:border-l-4 [&_blockquote]:border-dao-gold [&_blockquote]:pl-4 [&_h2]:text-xl [&_h3]:text-lg [&_ol]:list-decimal [&_ul]:list-disc [&_ol]:pl-6 [&_ul]:pl-6 [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-gray-900 [&_pre]:p-4 [&_pre]:text-sm [&_pre]:text-gray-50 [&_code]:font-mono">
      <Markdown
        skipHtml
        allowedElements={[
          "p",
          "strong",
          "em",
          "code",
          "pre",
          "a",
          "blockquote",
          "ul",
          "ol",
          "li",
          "h1",
          "h2",
          "h3",
          "h4",
          "hr",
          "br",
        ]}
        urlTransform={(url) => (/^https?:\/\//i.test(url) ? url : "")}
        components={{
          h1: ({ children }) => <h2>{children}</h2>,
          a: ({ href, children }) =>
            href ? (
              <a href={href} rel="noopener noreferrer" target="_blank">
                {children}
              </a>
            ) : (
              <span>{children}</span>
            ),
        }}
      >
        {body}
      </Markdown>
    </div>
  );
}
