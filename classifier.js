/*
 * classifier.js — A small, dependency-free Naive Bayes intent classifier.
 *
 * Purpose: given a short window of the user's most recent actions (the tools
 * they clicked), predict which learning "goal" they are currently pursuing.
 * The predicted goal drives adaptive guidance and card emphasis in app.js.
 *
 * This is a genuine (if tiny) machine-learning method: multinomial Naive
 * Bayes with Laplace smoothing. It is seeded with a small prior "training
 * set" so it behaves sensibly on the first interactions, then it learns
 * online from the current user by incrementing feature counts.
 *
 * Author: Sudheer Godugu — MSAI-631-M92, University of the Cumberlands.
 * The structure of this classifier was drafted with the assistance of an
 * AI coding assistant (see report, "Disclosure of AI Tools").
 */

(function (global) {
  "use strict";

  // Goals the classifier can predict.
  const GOALS = ["study", "practice", "review", "plan"];

  // Seed training data: each example maps a set of recently used tools
  // (features) to the goal they typically indicate. This is the prior.
  const SEED = [
    { features: ["read", "flashcards", "notes"], label: "study" },
    { features: ["read", "notes", "glossary"], label: "study" },
    { features: ["quiz", "flashcards", "timer"], label: "practice" },
    { features: ["quiz", "timer", "quiz"], label: "practice" },
    { features: ["progress", "history", "notes"], label: "review" },
    { features: ["history", "progress", "glossary"], label: "review" },
    { features: ["planner", "goals", "timer"], label: "plan" },
    { features: ["goals", "planner", "progress"], label: "plan" },
  ];

  function makeCounts() {
    // classCounts[label] = number of examples seen for that label
    // featureCounts[label][feature] = number of times feature seen in label
    const classCounts = {};
    const featureCounts = {};
    const vocab = {};
    GOALS.forEach((g) => {
      classCounts[g] = 0;
      featureCounts[g] = {};
    });
    return { classCounts, featureCounts, vocab };
  }

  const model = makeCounts();

  function learn(features, label) {
    if (!model.classCounts.hasOwnProperty(label)) return;
    model.classCounts[label] += 1;
    features.forEach((f) => {
      model.vocab[f] = true;
      model.featureCounts[label][f] = (model.featureCounts[label][f] || 0) + 1;
    });
  }

  // Train on the seed set once at load.
  SEED.forEach((ex) => learn(ex.features, ex.label));

  function totalExamples() {
    return GOALS.reduce((sum, g) => sum + model.classCounts[g], 0);
  }

  /*
   * predict(features) -> { label, confidence, scores }
   * Uses log-probabilities to avoid underflow, with Laplace (add-one)
   * smoothing so unseen features never zero out a class.
   */
  function predict(features) {
    const vocabSize = Math.max(1, Object.keys(model.vocab).length);
    const total = Math.max(1, totalExamples());
    const logScores = {};

    GOALS.forEach((g) => {
      // Prior: P(class)
      let logProb = Math.log((model.classCounts[g] + 1) / (total + GOALS.length));
      // Denominator for this class's feature likelihoods
      const classFeatureTotal = Object.values(model.featureCounts[g]).reduce(
        (a, b) => a + b,
        0
      );
      features.forEach((f) => {
        const count = model.featureCounts[g][f] || 0;
        // Likelihood: P(feature | class) with Laplace smoothing
        logProb += Math.log((count + 1) / (classFeatureTotal + vocabSize));
      });
      logScores[g] = logProb;
    });

    // Convert log-scores to a normalized probability distribution (softmax).
    const maxLog = Math.max(...GOALS.map((g) => logScores[g]));
    let sumExp = 0;
    const probs = {};
    GOALS.forEach((g) => {
      const e = Math.exp(logScores[g] - maxLog);
      probs[g] = e;
      sumExp += e;
    });
    GOALS.forEach((g) => (probs[g] = probs[g] / sumExp));

    // Pick the argmax.
    let best = GOALS[0];
    GOALS.forEach((g) => {
      if (probs[g] > probs[best]) best = g;
    });

    return { label: best, confidence: probs[best], scores: probs };
  }

  global.IntentClassifier = { predict, learn, GOALS };
})(window);
