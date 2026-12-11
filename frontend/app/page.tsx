import type { Metadata } from "next";
import { AssistantApp } from "@/components/assistant/assistant-app";

export const metadata: Metadata = {
  title: "Lawn Buddies — AI Assistant",
  description: "Ask about lawn care services, get a quote or schedule a visit. Demonstration prototype; please use made-up details.",
};

/** Public home page: the customer-facing AI assistant. No sign-in. Staff use /login → /dashboard. */
export default function Home() {
  return <AssistantApp />;
}
