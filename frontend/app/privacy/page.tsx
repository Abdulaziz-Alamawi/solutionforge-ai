import type { Metadata } from "next";
import { LegalPage } from "@/components/layout/legal-page";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      sections={[
        { title: "Information collected", content: "SolutionForge AI stores your name, email address, organization, account preferences, uploaded documents, project information, generated deliverables, and records of activity and AI usage." },
        { title: "How information is used", content: "This information is used to authenticate you, operate your workspace, analyze project content, generate deliverables, enforce usage limits, and maintain the security and reliability of the service." },
        { title: "Service providers", content: "When you run AI workflows or semantic searches, relevant project content is sent to the configured AI provider. If web research is enabled, the service may send general domain queries to a search provider. Email delivery is used for account verification and password recovery when configured." },
        { title: "Access and separation", content: "Projects and documents are associated with your user account and organization. Administrators can access account information and platform monitoring records needed to administer the service." },
        { title: "Cookies and browser storage", content: "The service uses a session cookie to keep you signed in. Authentication credentials are not stored in browser local storage or session storage." },
        { title: "Retention and requests", content: "You can delete uploaded documents and archive projects within the application. Contact the platform administrator to request access to, correction of, or deletion of other account information." },
      ]}
    />
  );
}
