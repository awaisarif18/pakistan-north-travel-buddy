import { savePage } from "@/lib/page-server";

export const POST = (request: Request) => savePage(request);
