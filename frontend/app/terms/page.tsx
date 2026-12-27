import type { Metadata } from "next";
import { LegalPage } from "@/components/layout/legal-page";

export const metadata: Metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      sections={[
        { title: "Using the service", content: "SolutionForge AI is a controlled beta service for analyzing technology requirements and preparing technical solutions. By creating an account, you agree to use the service lawfully and to follow these terms." },
        { title: "Accounts", content: "Keep your account credentials secure and provide accurate account information. You are responsible for activity under your account. Administrators may suspend access if the service is misused or to protect the platform." },
        { title: "Your content", content: "You retain responsibility for the documents and information you upload. Upload only content that you are authorized to use. Do not upload malicious content or attempt to access another user's workspace." },
        { title: "Free trial and usage limits", content: "The beta is provided as a free trial with limits on duration, projects, analyses, and AI usage. Administrators may adjust these limits or pause AI processing. No payment or paid subscription is included in this beta." },
        { title: "Review of generated content", content: "AI-generated content may be incomplete or inaccurate. You must review requirements, technical recommendations, product information, and costs before relying on them. Cost estimates are not official quotations. You are responsible for approving any deliverable before sharing it externally." },
        { title: "Availability", content: "The beta service may change or become unavailable. Export and retain copies of deliverables that you need. Contact the platform administrator with questions about these terms." },
      ]}
    />
  );
}
