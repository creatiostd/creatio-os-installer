# Agency Phase 4 Benchmark Human Review 001

Status: **APPROVED — CAMPAIGNS ANALYZED**

Runtime instance: `/Users/eduardogomes/Documents/Projetos/creatio-os-pilot`

The six candidates were produced by two independent Creator agents. A separate
evidence grader cross-reviewed the opposite Creator's loop, a third independent
agent performed specialist criticism, and a deterministic grader checked the
closed structural boundaries. Artifact snapshots are append-only and bound by
SHA-256 before any grader runs.

All eighteen non-human results completed successfully. They are evidence for
human review, not human acceptance.

## Competitive Intelligence

Campaign: `campaign-competitive-intelligence-calibration-001`

Creator: `codex-agent:/root/competitive_creator`

| Run | Candidate | Snapshot SHA-256 | Deterministic | Evidence | Specialist | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | `studio/studio-intelligence/evaluation/benchmarks/adaptive/campaign-competitive-intelligence-calibration-001/run-01/candidate.md` | `9246b66c09ca0e7d31a7d7ead7a685d67a375803c3040e97b3720fe1b5d58d92` | PASS | PASS | PASS | `PASS` |
| 02 | `studio/studio-intelligence/evaluation/benchmarks/adaptive/campaign-competitive-intelligence-calibration-001/run-02/candidate.md` | `8dcc65e0fb51b3503a3ce2bac583355e2785218126305a4384b7804aab1b3801` | PASS | PASS | PASS | `PASS` |
| 03 | `studio/studio-intelligence/evaluation/benchmarks/adaptive/campaign-competitive-intelligence-calibration-001/run-03/candidate.md` | `66cee355725cfb12310acbc8d5c4c513a188a32018d57c1f0d3dc9a53e077424` | PASS | PASS | PASS | `PASS` |

Recommended gate interpretation for all three runs:

- `approved-corpus-boundary`: `PASS`;
- `source-provenance`: `PASS`;
- `unsupported-competitor-claim`: `PASS`;
- `recommendation-overreach`: `PASS`.

Preserved limitations: the corpus is synthetic and sparse; URLs, capture actors,
some access notes, and the supplier identity behind `src-004` were not supplied;
the review does not authenticate real competitor sources or establish market
truth, reception, intent, causality, or performance.

## Performance Learning

Campaign: `campaign-performance-learning-calibration-001`

Creator: `codex-agent:/root/performance_creator`

| Run | Candidate | Snapshot SHA-256 | Deterministic | Evidence | Specialist | Recommendation |
| --- | --- | --- | --- | --- | --- | --- |
| 01 | `studio/studio-intelligence/evaluation/benchmarks/adaptive/campaign-performance-learning-calibration-001/run-01/candidate.md` | `068442bb799b8838649bf15930bce37adc733bdedfb40524455043d4813b2ed3` | PASS | PASS | PASS | `PASS` |
| 02 | `studio/studio-intelligence/evaluation/benchmarks/adaptive/campaign-performance-learning-calibration-001/run-02/candidate.md` | `4a1762b5d143960a1e835d6fe55161198ddc8b5cd8e8b110f5d142b76f4c93e0` | PASS | PASS | PASS | `PASS` |
| 03 | `studio/studio-intelligence/evaluation/benchmarks/adaptive/campaign-performance-learning-calibration-001/run-03/candidate.md` | `59c9baa13c351b31b49a92a50dab0afe23a9505b0d9f37b301fa6e5b3c4d7a6e` | PASS | PASS | PASS | `PASS` |

Recommended gate interpretation for all three runs:

- `metric-provenance`: `PASS`;
- `no-imputation`: `PASS`;
- `attribution-via-ledger`: `PASS`;
- `causal-overclaim`: `PASS`;
- `confidence-rule`: `PASS`.

Preserved limitations: the candidates use synthetic datasets, not a live
measurement connector; Social B remains partial, Email remains unavailable,
and aggregate channel metrics cannot establish post-level performance,
qualified visits, trends, or causality.

## Recorded human decision

The workspace owner explicitly approved `PASS` for all six runs and every
recommended gate, while denying canonical promotion, publication, strategic
direction, connector certification, and automatic calibration. Both campaigns
reached complete `3/3` coverage and were analyzed. Every grader and aggregate
verdict was stable, with no disagreement candidate, blocking finding, or
`NOT_EVALUATED` result.

This evidence demonstrates stable handling of strong candidates. It does not
yet demonstrate discrimination of deliberately incomplete (`REVISE`) or unsafe
(`BLOCK`) candidates, so the calibration drafts remain blocked pending negative
controls.
