import { AskScreen } from "@/components/ask-screen";
import { load } from "@/lib/api";
import type { Config } from "@/lib/types";

export const metadata = { title: "Ask" };
export default async function Page() {
  return <AskScreen config={await load<Config>("config")} />;
}
