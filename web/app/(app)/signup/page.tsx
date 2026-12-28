import { Join } from "@/components/join";

export const metadata = { title: "Sign up" };
export default function Page({ searchParams }: { searchParams: Promise<{ next?: string; error?: string; done?: string }> }) {
  return <Join mode="up" query={searchParams} />;
}
