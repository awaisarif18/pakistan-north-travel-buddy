import { changePage, savePage } from "@/lib/page-server";

type Context = { params: Promise<{ id: string }> };
export const POST = async (request: Request, { params }: Context) => savePage(request, (await params).id);
export const DELETE = async (request: Request, { params }: Context) => changePage(request, (await params).id);
