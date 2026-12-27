import type { Metadata } from "next";
import { ToastProvider } from "@/components/shared/actions";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "SolutionForge AI", template: "%s | SolutionForge AI" },
  description: "Analyze customer requirements and engineer complete technology solutions with coordinated specialist AI agents.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
