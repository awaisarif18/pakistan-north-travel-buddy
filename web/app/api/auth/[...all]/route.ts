import { auth } from "@/lib/auth";

const handle = (request: Request) => auth?.handler(request) ?? Response.json({ error: { code: "not_found", message: "Not found." } }, { status: 404 });
export { handle as GET, handle as POST };
