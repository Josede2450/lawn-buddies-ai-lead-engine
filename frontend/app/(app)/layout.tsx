import { Suspense, type ReactNode } from "react";
import { AssistantApp } from "@/components/assistant/assistant-app";

export default function AppLayout({ children }: { children: ReactNode }) {
  return <Suspense><AssistantApp>{children}</AssistantApp></Suspense>;
}
