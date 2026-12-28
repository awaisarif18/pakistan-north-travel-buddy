import { Join, type JoinQuery } from "@/components/join";

export const metadata = { title: "Sign in" };
export default function Page({ searchParams }: { searchParams: JoinQuery }) {
  return <Join mode="in" query={searchParams} />;
}
