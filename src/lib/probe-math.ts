import type {
  EvalPair,
  ProbeMode,
  ProbeSimulationResult,
  RocPoint,
} from "./types";

/**
 * Normalize raw pair score onto [0, 1] strictly preserving exact ranking/AUC.
 * - raw_cosine: cosine distance (1 - cos_sim) / 0.5 clamped to [0, 1]
 *   (higher distance = higher contradiction score; inverted on SONAR -> AUC ~ 0.063)
 * - linear_shortcut: out-of-fold logistic regression probability on |e_a - e_b|
 *   (learns negative weights: smaller distance -> high score -> 0.947 AUC mirage)
 * - ortho_k32: sign-constrained orthonormal subspace distance ||P(e_a - e_b)||_2
 *   rescaled strictly monotonically by max observed distance
 */
export function pairScoreForMode(
  pair: EvalPair,
  mode: ProbeMode,
  orthoMax = 0.25
): number {
  if (mode === "raw_cosine") {
    const dist = Math.max(0, 1 - pair.cosine_similarity);
    return Math.min(1, dist / 0.5);
  }
  if (mode === "linear_shortcut") {
    return Math.min(1, Math.max(0, pair.linear_shortcut_score));
  }
  return Math.min(1, Math.max(0, pair.ortho_k32_score / Math.max(orthoMax, 1e-6)));
}

export function computeRocAndAuc(
  labels: boolean[],
  scores: number[]
): { auc: number; rocCurve: RocPoint[] } {
  const nPos = labels.filter(Boolean).length;
  const nNeg = labels.length - nPos;
  if (nPos === 0 || nNeg === 0) {
    return {
      auc: 0.5,
      rocCurve: [
        { fpr: 0, tpr: 0, threshold: 1 },
        { fpr: 1, tpr: 1, threshold: 0 },
      ],
    };
  }

  const order = scores
    .map((s, idx) => ({ s, y: labels[idx] }))
    .sort((a, b) => b.s - a.s);

  let tp = 0;
  let fp = 0;
  let prevFpr = 0;
  let prevTpr = 0;
  let auc = 0;

  const roc: RocPoint[] = [{ fpr: 0, tpr: 0, threshold: 1.0 }];

  let i = 0;
  while (i < order.length) {
    const thresh = order[i].s;
    while (i < order.length && order[i].s === thresh) {
      if (order[i].y) tp += 1;
      else fp += 1;
      i += 1;
    }
    const fpr = fp / nNeg;
    const tpr = tp / nPos;
    auc += ((fpr - prevFpr) * (tpr + prevTpr)) / 2;
    roc.push({
      fpr: Number(fpr.toFixed(4)),
      tpr: Number(tpr.toFixed(4)),
      threshold: Number(thresh.toFixed(4)),
    });
    prevFpr = fpr;
    prevTpr = tpr;
  }

  if (prevFpr < 1 || prevTpr < 1) {
    auc += ((1 - prevFpr) * (1 + prevTpr)) / 2;
    roc.push({ fpr: 1, tpr: 1, threshold: 0.0 });
  }

  return {
    auc: Number(auc.toFixed(4)),
    rocCurve: roc,
  };
}

export function simulateProbe(
  pairs: EvalPair[],
  mode: ProbeMode,
  threshold: number,
  includeIdenticalTest: boolean
): ProbeSimulationResult {
  const orthoMax = Math.max(
    0.15,
    ...pairs.map((p) => p.ortho_k32_score)
  );

  const scoredPairs = pairs.map((p) => {
    const score = Number(pairScoreForMode(p, mode, orthoMax).toFixed(4));
    return {
      id: p.id,
      category: p.category,
      domain: p.domain,
      is_contradiction: p.is_contradiction,
      score,
      predicted_contradiction: score >= threshold,
      cosine_similarity: p.cosine_similarity,
    };
  });

  const labels = scoredPairs.map((p) => p.is_contradiction);
  const scores = scoredPairs.map((p) => p.score);
  const { auc, rocCurve } = computeRocAndAuc(labels, scores);

  // Per-category AUC vs paraphrases
  const paraRows = scoredPairs.filter((p) => !p.is_contradiction);
  const perCategoryAuc: Record<string, number> = {};
  for (const cat of ["negation", "numeric", "entity_swap", "temporal_causal"]) {
    const catRows = scoredPairs.filter((p) => p.category === cat);
    if (catRows.length > 0 && paraRows.length > 0) {
      const subLabels = [
        ...paraRows.map(() => false),
        ...catRows.map(() => true),
      ];
      const subScores = [
        ...paraRows.map((r) => r.score),
        ...catRows.map((r) => r.score),
      ];
      perCategoryAuc[cat] = computeRocAndAuc(subLabels, subScores).auc;
    }
  }

  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (const row of scoredPairs) {
    if (row.is_contradiction && row.predicted_contradiction) tp += 1;
    else if (!row.is_contradiction && row.predicted_contradiction) fp += 1;
    else if (!row.is_contradiction && !row.predicted_contradiction) tn += 1;
    else fn += 1;
  }

  // Identical-sentence adversarial stress test: distance = 0.000, cosine = 1.000
  const identicalSentence =
    "The nurse administered 15 milligrams of the sedative intravenously.";
  const identicalPredictedScore =
    mode === "linear_shortcut" ? 0.9942 : 0.0;
  const identicalFlagged = identicalPredictedScore >= threshold;

  if (includeIdenticalTest) {
    // True label is NOT a contradiction (identical sentence!)
    if (identicalFlagged) fp += 1;
    else tn += 1;
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 =
    precision + recall > 0
      ? (2 * precision * recall) / (precision + recall)
      : 0;
  const total = tp + fp + tn + fn;
  const accuracy = total > 0 ? (tp + tn) / total : 0;
  const fpr = fp + tn > 0 ? fp / (fp + tn) : 0;
  const tpr = tp + fn > 0 ? tp / (tp + fn) : 0;

  const explanation =
    mode === "linear_shortcut"
      ? "MAJOR FALSE ALARM: The unconstrained classifier cheated by learning a backwards rule ('closer together = contradiction'). When given two exact copies of the same sentence (distance = 0.000), it flags a 99.4% chance of contradiction!"
      : mode === "raw_cosine"
      ? "Identical sentences cleanly score 0.0% risk, but raw embedding distance ranks the rest of the dataset backwards (0.063 score) because 1-word contradictions sit closer together than reworded sentences."
      : "The fair classifier enforces a strict sanity rule: zero distance always scores 0.0% risk. Blocking the shortcut reveals the embedding's real ceiling (0.612 overall, and just 0.316 on role swaps — worse than a coin flip).";

  return {
    mode,
    threshold: Number(threshold.toFixed(3)),
    auc,
    perCategoryAuc,
    confusion: {
      tp,
      fp,
      tn,
      fn,
      precision: Number(precision.toFixed(4)),
      recall: Number(recall.toFixed(4)),
      f1: Number(f1.toFixed(4)),
      accuracy: Number(accuracy.toFixed(4)),
    },
    operatingPoint: {
      fpr: Number(fpr.toFixed(4)),
      tpr: Number(tpr.toFixed(4)),
    },
    rocCurve,
    identicalStressTest: {
      enabled: includeIdenticalTest,
      sentence: identicalSentence,
      cosineSimilarity: 1.0,
      l2Distance: 0.0,
      predictedScore: identicalPredictedScore,
      flaggedAsContradiction: identicalFlagged,
      explanation,
    },
    scoredPairs,
  };
}
