import { redirect } from "next/navigation";
import { ChangePassword } from "@/components/email-form";
import { AccountActions } from "@/components/sign-in";
import { load } from "@/lib/api";
import { getViewer } from "@/lib/auth";
import { canMail } from "@/lib/mail";
import { isOwner } from "@/lib/owner";
import Link from "next/link";
import type { Usage } from "@/lib/types";

export const metadata = { title: "Your account" };
export default async function Page() {
  const viewer = await getViewer();
  if (!viewer) redirect("/signin?next=/account");
  const usage = await load<Usage>("usage");
  const rows = [["Name", viewer.name], ["Email", viewer.email],
    ["Questions", `${usage.chat.remaining} of ${usage.chat.limit} left today`], ["Trips", `${usage.trip_plan.remaining} of ${usage.trip_plan.limit} left today`]] as const;
  return (
    <div className="mx-auto max-w-[38rem] px-5 py-12 lg:py-20">
      <h1 className="text-[clamp(2.2rem,5vw,3.1rem)] display">Your account</h1>
      <dl className="mb-7 mt-8 border-t border-line">
        {rows.map(([label, value]) => <div key={label} className="grid grid-cols-[7rem_1fr] border-b border-line pb-2 pt-3"><dt className="text-muted">{label}</dt><dd className="min-w-0 break-words font-semibold">{value}</dd></div>)}
      </dl>
      {isOwner(viewer) && <p className="mb-7"><Link href="/numbers" className="link text-lg">See the site’s numbers</Link></p>}
      {canMail && <ChangePassword email={viewer.email} />}
      <AccountActions />
    </div>
  );
}
