import Link from "next/link";
import { formatDateTime } from "@/components/office/format";
import { Alert } from "@/components/office/ui/Alert";
import { Badge } from "@/components/office/ui/Badge";
import { buttonClass } from "@/components/office/ui/Button";
import { Card } from "@/components/office/ui/Card";
import { EmptyState } from "@/components/office/ui/EmptyState";
import { Field } from "@/components/office/ui/Field";
import { Table } from "@/components/office/ui/Table";
import type { QuoteListDesk } from "@/lib/http/site-content";

function rupees(value: number) {
  return `Rs ${value.toLocaleString("en-US")}`;
}

// The address of one page of the list, with the search and the filter kept.
function pageHref(desk: QuoteListDesk, page: number) {
  const params = new URLSearchParams();
  if (desk.search) params.set("q", desk.search);
  if (desk.source !== "all") params.set("source", desk.source);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return `/office/rates/quotes${text ? `?${text}` : ""}`;
}

// T-77 (BR-146): the Quotes list. A plain GET form, so a search or a filter is an address that can be shared.
export function QuotesList({ desk }: { desk: QuoteListDesk }) {
  const notFound = desk.search !== "" && desk.opened === null;
  return (
    <div className="stack">
      <Card title="Quotes" description="Every saved quote, newest first. A code opens its quote, even in lower case.">
        <form method="get" action="/office/rates/quotes" className="form-grid">
          <Field id="quotes-search" label="Code" optional help="Such as TWM-ABC234.">
            <input className="input" id="quotes-search" name="q" defaultValue={desk.search} autoComplete="off" placeholder="TWM-ABC234" />
          </Field>
          <Field id="quotes-source" label="Show">
            <select className="select" id="quotes-source" name="source" defaultValue={desk.source}>
              <option value="all">Office and guest quotes</option>
              <option value="office">Office quotes</option>
              <option value="guest">Guest quotes</option>
            </select>
          </Field>
          <div className="field full">
            <div className="row-tools">
              <button type="submit" className={buttonClass({ variant: "primary" })}>
                Search
              </button>
            </div>
          </div>
        </form>
      </Card>
      {notFound ? (
        <Alert tone="warning" title="No quote has that code" role="status">
          Check the code {desk.search}. A code is TWM- and 6 letters and digits.
        </Alert>
      ) : null}
      {desk.quotes.length === 0 ? (
        <EmptyState icon="calc" title="No quotes">
          {desk.source === "guest" ? "No guest has saved a quote yet." : "Saved quotes show here."}
        </EmptyState>
      ) : (
        <>
          <Table label="Quotes">
            <thead>
              <tr>
                <th scope="col">Code</th>
                <th scope="col">Saved</th>
                <th scope="col">From</th>
                <th scope="col">Place</th>
                <th scope="col">Party</th>
                <th scope="col" className="r">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {desk.quotes.map((quote) => (
                <tr key={quote.id}>
                  <td>
                    <Link href={`/office/rates/quotes/${quote.id}`}>
                      <b>{quote.code}</b>
                    </Link>
                  </td>
                  <td data-label="Saved">{formatDateTime(quote.createdAt)}</td>
                  <td data-label="From">
                    <Badge tone={quote.source === "guest" ? "info" : "neutral"}>{quote.source === "guest" ? "Guest" : "Office"}</Badge>
                  </td>
                  <td data-label="Place">{quote.place}</td>
                  <td data-label="Party">{quote.party}</td>
                  <td data-label="Total" className="r">
                    {rupees(quote.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <nav className="row-tools" aria-label="Pages of quotes">
            {desk.page > 1 ? (
              <Link className={buttonClass()} href={pageHref(desk, desk.page - 1)}>
                Previous
              </Link>
            ) : null}
            <span className="muted">
              Page {desk.page} of {desk.pages}, {desk.total} {desk.total === 1 ? "quote" : "quotes"}
            </span>
            {desk.page < desk.pages ? (
              <Link className={buttonClass()} href={pageHref(desk, desk.page + 1)}>
                Next
              </Link>
            ) : null}
          </nav>
        </>
      )}
    </div>
  );
}
