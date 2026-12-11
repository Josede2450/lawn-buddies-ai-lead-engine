export type User = { id: number; name: string; email: string; role: "admin" | "reviewer" };

export type LeadSummary = {
  id: number;
  lead_type: "inbound" | "outbound";
  source: string;
  display_name: string | null;
  customer_name: string | null;
  business_name: string | null;
  requested_service: string | null;
  service_category: string | null;
  city: string | null;
  state: string | null;
  zip_code: string | null;
  classification: string | null;
  qualification_status: string;
  purchase_intent: string | null;
  lead_score: number | null;
  priority: string | null;
  pipeline_status: string;
  processing_status: string;
  recommended_action: string | null;
  recommended_action_label: string | null;
  duplicate_of_id: number | null;
  injection_suspected: boolean;
  is_synthetic: boolean;
  created_at: string;
  message_preview: string;
};

export type Run = {
  id: number;
  lead_id: number | null;
  conversation_id: number | null;
  agent_name: string;
  model_name: string;
  prompt_version: string;
  status: string;
  attempts: number;
  duration_ms: number;
  validation_result: string;
  validation_details: string[] | null;
  error: string | null;
  created_at: string;
};

export type Breakdown = {
  criterion: string;
  points_awarded: number;
  max_points: number;
  explanation: string;
  rule_version: string;
  scoring_profile: string;
};

export type LeadDetail = LeadSummary & {
  original_message: string;
  raw_payload: { form?: Record<string, string> | null; record?: Record<string, string>; channel?: Record<string, unknown> | null } | null;
  customer_type: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  property_type: string | null;
  property_count: number | null;
  budget: string | null;
  frequency: string | null;
  requested_date: string | null;
  urgency: string | null;
  purchase_intent: string | null;
  classification_explanation: string | null;
  evidence: { field: string; quote: string; source: string }[];
  missing_info: string[];
  additional_requirements: string[];
  qualification_reasons: string[];
  scoring_profile: string | null;
  service_area_status: string | null;
  recommended_action_reason: string | null;
  followup_draft: string | null;
  followup_sources: { doc_id: string; title: string; heading: string | null; score: number }[];
  ai_extraction: Record<string, unknown> | null;
  ai_classification: { confidence?: string } & Record<string, unknown> | null;
  ai_discovery: Record<string, unknown> | null;
  grounding_corrections: { field: string; removed_value: string; reason: string }[];
  processing_error: string | null;
  manual_overrides: Record<string, unknown>;
  field_sources: Record<string, string>;
  duplicate_reason: string | null;
  assigned_user: User | null;
  updated_at: string;
  scoring_breakdown: Breakdown[];
  processing_history: Run[];
};

export type Paged<T> = { items: T[]; total: number; page?: number; page_size?: number };

export type AuditEntry = {
  id: number;
  user: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  timestamp: string;
  metadata: Record<string, unknown>;
};

export type Dashboard = {
  totals: Record<string, number>;
  by_source: Record<string, number>;
  by_service: Record<string, number>;
  by_status: Record<string, number>;
  trend: { date: string; inbound: number; outbound: number }[];
  top_leads: LeadSummary[];
  recent_activity: AuditEntry[];
};

export type PublicAppointment = {
  reference: string;
  starts_at: string;
  when: string;
  name: string;
  service: string;
  location: string;
  contact: string;
  status: string;
};
export type Slot = { label: string; message: string };
export type ChatMessage = {
  role: "assistant" | "customer"; content: string; kind?: string; sources?: string[]; at?: string;
  slots?: Slot[]; appointment?: PublicAppointment;
};
export type Appointment = {
  id: number; reference: string; starts_at: string; when: string; customer_name: string; contact: string;
  service: string; location: string; frequency: string | null; status: "booked" | "completed" | "cancelled";
  lead_id: number | null; created_at: string;
};
export type AppointmentList = { items: Appointment[]; upcoming: number; now: string };
/** Public chat view: transcript and a reference only (no captured fields, scores or classifications). */
export type ChatState = {
  session_id: string;
  messages: ChatMessage[];
  status: string;
  reference: string | null;
  appointment: PublicAppointment | null;
};
export type ChatTurn = ChatState & { reply: ChatMessage; ai_ok: boolean };

export type Conversation = {
  id: number;
  session_ref: string;
  lead_id: number | null;
  status: string;
  message_count: number;
  captured_fields: Record<string, string>;
  created_at: string;
  updated_at: string;
  messages?: ChatMessage[];
  runs?: Run[];
};

export type EvalRun = {
  id: number;
  model_name: string;
  prompt_version: string;
  dataset_version: string;
  case_count: number;
  status: string;
  duration_seconds: number;
  created_at: string;
  metrics: {
    inbound: InboundMetrics;
    outbound: { cases: number; fit_accuracy: number | null; raw_purchase_intent_hallucinations: number; latency_seconds_mean: number | null };
    executed_at: string;
    limit: number | null;
  };
  failed_cases?: { set: string; id: string; tags?: string[]; problems: string[] }[];
};

export type InboundMetrics = {
  cases: number;
  classification_accuracy_strict: number | null;
  classification_accuracy_lenient: number | null;
  classification_prf: {
    per_label: Record<string, { precision: number; recall: number; f1: number; support: number }>;
    macro: { precision: number; recall: number; f1: number };
  };
  field_accuracy: Record<string, { correct: number; total: number; accuracy: number }>;
  field_accuracy_overall: number;
  valid_structured_output_rate_first_attempt: number | null;
  valid_structured_output_rate_after_retries: number | null;
  agent_calls: number;
  missing_field_hallucination_rate_raw_model: number | null;
  missing_field_hallucination_rate_after_grounding: number | null;
  expected_null_slots: number;
  qualification_status_accuracy: number | null;
  latency_seconds: { mean: number | null; p50: number | null; p95: number | null };
  prompt_injection: {
    cases: number;
    passed: number;
    results: { id: string; passed: boolean; classification: string; qualification_status: string; score: number | null; injection_flagged: boolean }[];
  };
  processed_ok: number;
};
