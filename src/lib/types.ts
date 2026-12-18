export type PairCategory =
  | "negation"
  | "numeric"
  | "entity_swap"
  | "temporal_causal"
  | "paraphrase";

export type ProbeMode = "raw_cosine" | "linear_shortcut" | "ortho_k32";

export type AnnotationTag =
  | "shortcut_risk"
  | "clinical_critical"
  | "verified_edge_case"
  | "false_positive_trap";

export interface EvalExperiment {
  id: string;
  slug: string;
  title: string;
  category: string;
  status: string;
  flop_budget_pf: number | null;
  headline_metric_name: string;
  headline_metric_value: number;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface EvalPair {
  id: string;
  experiment_id: string;
  category: PairCategory;
  domain: string;
  is_contradiction: boolean;
  sentence_a: string;
  sentence_b: string;
  cosine_similarity: number;
  l2_distance: number;
  linear_shortcut_score: number;
  ortho_k32_score: number;
  is_exact_recorded: boolean;
  annotation_count?: number;
}

export interface FewShotPoint {
  i2t_r1: number;
  i2t_r5: number;
  i2t_r10: number;
  med_rank: number;
  procrustes_r5: number;
}

export interface RepresentationRun {
  id: string;
  label: string;
  model_family: string;
  stage_order: number;
  layers: number | null;
  compute_pf: number | null;
  erank_pct: number | null;
  cknna_10: number;
  mknn_10: number;
  linear_cka: number;
  i2t_r1_k500: number | null;
  i2t_r5_k500: number | null;
  fewshot_curve: Record<string, FewShotPoint>;
  collapse_notes: string | null;
}

export interface AgenticBenchmarkRow {
  id: string;
  suite: "action_routing_124" | "long_doc_retrieval_36";
  arm_label: string;
  display_order: number;
  primary_metric_name: string;
  primary_metric_value: number;
  secondary_metric_name: string;
  secondary_metric_value: number;
  details: Record<string, unknown>;
}

export interface AuditAnnotation {
  id: string;
  pair_id: string;
  tag: AnnotationTag;
  reviewer_name: string;
  note: string;
  is_seeded: boolean;
  created_at: string;
}

export interface StressTestRun {
  id: string;
  probe_mode: ProbeMode;
  threshold: number;
  include_identical_pair: boolean;
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  computed_auc: number;
  identical_pair_flagged: boolean;
  created_at: string;
}

export interface RocPoint {
  fpr: number;
  tpr: number;
  threshold: number;
}

export interface ProbeSimulationResult {
  mode: ProbeMode;
  threshold: number;
  auc: number;
  perCategoryAuc: Record<string, number>;
  confusion: {
    tp: number;
    fp: number;
    tn: number;
    fn: number;
    precision: number;
    recall: number;
    f1: number;
    accuracy: number;
  };
  operatingPoint: {
    fpr: number;
    tpr: number;
  };
  rocCurve: RocPoint[];
  identicalStressTest: {
    enabled: boolean;
    sentence: string;
    cosineSimilarity: number;
    l2Distance: number;
    predictedScore: number;
    flaggedAsContradiction: boolean;
    explanation: string;
  };
  scoredPairs: Array<{
    id: string;
    category: PairCategory;
    domain: string;
    is_contradiction: boolean;
    score: number;
    predicted_contradiction: boolean;
    cosine_similarity: number;
  }>;
  savedRun?: StressTestRun | null;
}

export interface NetworkTraceEntry {
  id: string;
  method: "GET" | "POST" | "DELETE";
  path: string;
  status: number;
  durationMs: number;
  serverTiming: string | null;
  requestId: string | null;
  cacheControl: string | null;
  requestBody?: unknown;
  responsePreview: unknown;
  timestamp: string;
}
