import { Join } from "@/components/join";

export const metadata = { title: "Sign in" };
export default function Page({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  return <Join mode="in" query={searchParams} />;
}
