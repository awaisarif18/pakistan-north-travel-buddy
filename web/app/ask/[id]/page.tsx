import { AskScreen } from "@/components/ask-screen";
import { load } from "@/lib/api";
import type { Config, Turn } from "@/lib/types";

export const metadata = { title: "Ask" };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [config, saved] = await Promise.all([load<Config>("config"), load<{ turns: Turn[] }>(`conversations/${encodeURIComponent(id)}`)]);
  return <AskScreen key={id} config={config} initial={{ id, turns: saved.turns }} />;
}
