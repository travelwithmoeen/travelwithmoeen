import { redirect } from "next/navigation";
import { HelpManual } from "@/components/office/help/HelpManual";
import { HelpPrintButton } from "@/components/office/help/HelpPrintButton";
import { PageHead } from "@/components/office/ui/PageHead";
import { loadHelpManual } from "@/lib/help";
import { getOfficeSession } from "@/lib/http/office-session";

// T-80 (BR-151 to BR-155): every signed-in office login, whatever its role. Read only. The text
// comes from docs/help/office-manual.md in the deployed version, BR-153.
export default async function HelpPage() {
  const user = await getOfficeSession();
  if (!user) redirect("/office/login");
  const manual = loadHelpManual();
  return (
    <>
      <PageHead
        title={manual.title}
        description="How to use the office. English, with a short Urdu note under each section."
        actions={<HelpPrintButton />}
      />
      <HelpManual manual={manual} />
    </>
  );
}
