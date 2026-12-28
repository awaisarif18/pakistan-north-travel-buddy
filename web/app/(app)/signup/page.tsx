import { Join, type JoinQuery } from "@/components/join";

export const metadata = { title: "Sign up" };
export default function Page({ searchParams }: { searchParams: JoinQuery }) {
  return <Join mode="up" query={searchParams} />;
}
