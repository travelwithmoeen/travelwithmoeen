"use client";

import { Button } from "@/components/office/ui/Button";

// T-80 (BR-152): Download PDF opens the print window. The print style sheet in meadow.css
// leaves only the manual on A4 pages, so "Save as PDF" gives the manual PDF.
export function HelpPrintButton() {
  return (
    <Button variant="primary" icon="download" className="manual-print" onClick={() => window.print()}>
      Download PDF
    </Button>
  );
}
