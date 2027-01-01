import { changePage } from "@/lib/page-server";

/** Gives a trip page an address for friends, or takes it back. */
const link = async (request: Request, { params }: { params: Promise<{ id: string }> }) => changePage(request, (await params).id, "/link");
export { link as DELETE, link as POST };
