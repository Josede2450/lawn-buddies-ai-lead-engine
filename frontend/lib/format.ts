const LABELS: Record<string, string> = {
  // classifications
  active_service_request: "Active service request",
  quote_request: "Quote request",
  general_inquiry: "General inquiry",
  future_interest: "Future interest",
  existing_customer: "Existing customer",
  commercial_opportunity: "Commercial opportunity",
  unsupported_service: "Unsupported service",
  spam: "Spam",
  ambiguous: "Ambiguous",
  human_review_required: "Human review required",
  // qualification
  qualified: "Qualified",
  needs_review: "Needs review",
  disqualified: "Disqualified",
  processing_failed: "Processing failed",
  pending: "Pending",
  // sources
  web_form: "Web form",
  chat: "Chatbot",
  message: "Message",
  sms_simulated: "SMS (simulated)",
  email_simulated: "Email (simulated)",
  social_simulated: "Social (simulated)",
  csv_import: "CSV import",
  json_import: "JSON import",
  demo_dataset: "Demo dataset",
  directory_import: "Directory import",
  directory_demo: "Demo directory",
  manual_prospect: "Manual prospect",
  // services
  lawn_mowing: "Lawn mowing",
  lawn_maintenance: "Lawn maintenance",
  landscaping: "Landscaping",
  yard_cleanup: "Yard cleanup",
  leaf_removal: "Leaf removal",
  hedge_trimming: "Hedge trimming",
  mulching: "Mulching",
  commercial_maintenance: "Commercial maintenance",
  mosquito_tick_control: "Mosquito & tick control",
  fertilization_weed_control: "Fertilization & weed control",
  aeration_overseeding: "Aeration & overseeding",
  snow_removal: "Snow removal",
  tree_removal: "Tree removal",
  pest_control: "Pest control",
  pool_service: "Pool service",
  irrigation_install: "Irrigation install",
  hardscaping_construction: "Hardscaping",
  indoor_service: "Indoor service",
  other_unsupported: "Other (unsupported)",
  unknown: "Unknown",
  // provenance
  customer_provided: "Customer provided",
  ai_extracted: "AI extracted",
  chat_captured: "AI from chat",
  pattern_extracted: "Pattern match (code)",
  manual_correction: "Manual correction",
  directory_record: "Directory record",
  // misc
  in_area: "In service area",
  out_of_area: "Out of area",
  conflict: "Location conflict",
  biweekly: "Every two weeks",
  one_time: "One time",
  // agents
  lead_extraction: "Extraction",
  lead_classification: "Classification",
  lead_discovery: "Discovery",
  conversational_capture: "Conversation",
  followup_recommendation: "Follow-up",
};

export function label(v: string | null | undefined): string {
  if (!v) return "—";
  return LABELS[v] ?? v.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export function relative(iso: string | null | undefined): string {
  if (!iso) return "—";
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function pct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined) return "—";
  return `${(v * 100).toFixed(digits)}%`;
}

export function location(l: { city?: string | null; state?: string | null; zip_code?: string | null }): string {
  const parts = [l.city, l.state].filter(Boolean).join(", ");
  return [parts, l.zip_code].filter(Boolean).join(" ") || "—";
}
