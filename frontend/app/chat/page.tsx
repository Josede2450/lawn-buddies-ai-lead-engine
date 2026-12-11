import { redirect } from "next/navigation";

/** The assistant moved to the home page; keep old /chat links working. */
export default function ChatRedirect() {
  redirect("/");
}
