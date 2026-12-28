import Link from "next/link";
import { notFound } from "next/navigation";
import { ForgotForm } from "@/components/email-form";
import { canMail } from "@/lib/mail";

export const metadata = { title: "Forgot your password" };
export default function Page() {
  if (!canMail) notFound();
  return (
    <div className="mx-auto max-w-[30rem] px-5 py-14 lg:py-24">
      <h1 className="display text-[clamp(2.2rem,5vw,3.1rem)]">Choose a new password</h1>
      <p className="mb-7 mt-4 text-lg text-muted">Tell us your email address and we’ll send you a link.</p>
      <ForgotForm />
      <p className="mt-6 text-center"><Link href="/signin" className="link">Back to sign in</Link></p>
    </div>
  );
}
