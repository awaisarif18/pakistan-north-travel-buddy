import { redirect } from "next/navigation";
import { AccountActions } from "@/components/sign-in";
import { load } from "@/lib/api";
import { getViewer } from "@/lib/auth";
import type { Usage } from "@/lib/types";

export const metadata = { title: "Your account" };
export default async function Page() {
  const viewer = await getViewer();
  if (!viewer) redirect("/signin?next=/account");
  const usage = await load<Usage>("usage");
  const rows = [["Name", viewer.name], ["Email", viewer.email],
    ["Questions", `${usage.chat.remaining} of ${usage.chat.limit} left this hour`], ["Trips", `${usage.trip_plan.remaining} of ${usage.trip_plan.limit} left this hour`]] as const;
  return (
    <div className="mx-auto max-w-[38rem] px-4 py-10 sm:px-7 lg:py-16">
      <h1 className="text-[clamp(2.2rem,5vw,3.1rem)] font-black leading-none tracking-[-0.02em]">Your account</h1>
      <dl className="mb-7 mt-8 border-t border-line">
        {rows.map(([label, value]) => <div key={label} className="grid grid-cols-[7rem_1fr] border-b border-line pb-2 pt-3"><dt className="text-muted">{label}</dt><dd className="min-w-0 break-words font-semibold">{value}</dd></div>)}
      </dl>
      <AccountActions />
    </div>
  );
}
