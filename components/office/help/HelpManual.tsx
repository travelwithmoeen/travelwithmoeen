import Image from "next/image";
import type { HelpBlock, HelpManual as Manual, HelpText } from "@/lib/help";

// T-80 (BR-151): the office manual in the office look. Every piece of text goes through React,
// which escapes it, so a line in the manual can never become HTML.

function Words({ text }: { text: HelpText[] }) {
  return (
    <>
      {text.map((piece, i) => {
        if (piece.style === "bold") return <strong key={i}>{piece.text}</strong>;
        if (piece.style === "italic") return <em key={i}>{piece.text}</em>;
        return <span key={i}>{piece.text}</span>;
      })}
    </>
  );
}

function Block({ block }: { block: HelpBlock }) {
  switch (block.kind) {
    case "heading": {
      // The page title is the page head, so the manual's own # line is not drawn again.
      if (block.level === 1) return null;
      const Tag = block.level === 2 ? "h2" : "h3";
      return (
        <Tag id={block.id} className={`manual-h${block.level}`}>
          <Words text={block.text} />
        </Tag>
      );
    }
    case "paragraph":
      return (
        <p>
          <Words text={block.text} />
        </p>
      );
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag className="manual-list">
          {block.items.map((item, i) => (
            <li key={i}>
              <Words text={item} />
            </li>
          ))}
        </Tag>
      );
    }
    case "table":
      return (
        <div className="manual-table-wrap">
          <table className="manual-table">
            <thead>
              <tr>
                {block.head.map((cell, i) => (
                  <th key={i} scope="col">
                    <Words text={cell} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, c) => (
                    <td key={c}>
                      <Words text={cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "picture":
      return (
        <figure className="manual-figure">
          {/* unoptimized: the PNG is served as it is, with no image work on the host. */}
          <Image src={block.src} alt={block.alt} width={block.width} height={block.height} unoptimized />
          {block.caption ? (
            <figcaption>
              <Words text={block.caption} />
            </figcaption>
          ) : null}
        </figure>
      );
    case "note":
      return block.urdu ? (
        <aside className="manual-note manual-urdu" dir="rtl" lang="ur">
          <Words text={block.text} />
        </aside>
      ) : (
        <aside className="manual-note">
          <Words text={block.text} />
        </aside>
      );
  }
}

export function HelpManual({ manual }: { manual: Manual }) {
  return (
    <div className="manual">
      {manual.sections.length > 0 ? (
        <nav className="manual-toc" aria-label="Sections of the manual">
          <h2 className="manual-toc-title">In this manual</h2>
          <ol>
            {manual.sections.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`}>{section.title}</a>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}
      <article className="manual-body">
        {manual.blocks.map((block, i) => (
          <Block key={i} block={block} />
        ))}
      </article>
    </div>
  );
}
