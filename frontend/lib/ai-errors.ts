import { humanize } from "@/lib/utils";

const titles: Record<string, string> = {
  ai_quota_exhausted: "OpenAI API quota exhausted",
  ai_spend_limit_exceeded: "OpenAI spending or usage limit reached",
  ai_rate_limited: "Temporary OpenAI rate limit",
  ai_rate_limit_unknown: "OpenAI request limit",
};

const legacyMessage = "OpenAI rate limit reached. Try again later.";

export function aiErrorMessage(message: string): string {
  if (message === legacyMessage) {
    return "OpenAI rejected this request (HTTP 429). The original cause was not recorded. It may have been a temporary rate limit or insufficient API credit or quota. Check the OpenAI API billing and limits if the error continues.";
  }
  return message;
}

export function workflowErrorTitle(code: string | null, message: string): string {
  if (message === legacyMessage) return titles.ai_rate_limit_unknown;
  return (code && titles[code]) || humanize(code || "Workflow error");
}
