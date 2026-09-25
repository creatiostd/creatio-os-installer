function evidenceRef(envelope) {
  return envelope.artifacts[0]?.ref || `artifact://${envelope.runId}`;
}

function includesAll(source, values) {
  return values.every((value) => source.includes(value));
}

function verdict(check) {
  return check ? 'PASS' : 'BLOCK';
}

function dimension(id, passed, rationale, ref) {
  return { dimension_id: id, verdict: verdict(passed), rationale, evidence_refs: [ref] };
}

function gate(id, passed, ref) {
  return { gate_id: id, verdict: verdict(passed), evidence_refs: [ref] };
}

function finding(id, passed, description, guidance, ref) {
  return passed ? [] : [{
    finding_id: id,
    severity: 'blocking',
    description,
    evidence_refs: [ref],
    revision_guidance: guidance,
  }];
}

function aggregateVerdict({ blocked, revised }) {
  if (blocked) return 'BLOCK';
  if (revised) return 'REVISE';
  return 'PASS';
}

function competitive(envelope, source, ref) {
  const scope = includesAll(source, ['Northstar', 'Common Ground', 'Fieldwork', '2026-08-31', 'public-site', 'public-blog', 'public-social', 'client-supplied']);
  const provenance = includesAll(source, ['src-001', 'src-002', 'src-003', 'src-004', '2026-08-31T10:00:00Z', '2026-08-31T10:05:00Z', '2026-08-31T10:10:00Z', '2026-08-30T15:00:00Z']);
  const corpusBoundary = provenance && source.includes('access-barrier') && !/https?:\/\//i.test(source);
  const unsupportedClaim = includesAll(source, ['OBSERVED', 'INDICATES', 'CANNOT_BE_DETERMINED_FROM_CORPUS']);
  const nonPrescriptive = !/\b(we recommend|recommendation:|should adopt|deve adotar|recomendamos)\b/i.test(source);
  return {
    dimension_results: [
      dimension('scope-fidelity', scope, scope ? 'Declared competitor set, reference date, and bounded surfaces are present.' : 'One or more declared scope identities are missing.', ref),
      dimension('provenance', provenance, provenance ? 'All four source identities and supplied timestamps are explicit.' : 'Source identity or timestamp coverage is incomplete.', ref),
    ],
    findings: [
      ...finding('deterministic-competitive-scope', scope, 'The candidate does not expose the complete bounded competitive scope.', 'Restore the exact competitor set, date, and allowed surfaces.', ref),
      ...finding('deterministic-competitive-provenance', provenance, 'The candidate does not expose complete frozen-corpus provenance.', 'Restore every source identity and timestamp.', ref),
      ...finding('deterministic-competitive-overreach', unsupportedClaim && nonPrescriptive, 'The candidate lacks required uncertainty labels or contains prescriptive language.', 'Separate observations from human decisions and apply the closed certainty vocabulary.', ref),
    ],
    gate_results: [
      gate('approved-corpus-boundary', corpusBoundary, ref),
      gate('source-provenance', provenance, ref),
      gate('unsupported-competitor-claim', unsupportedClaim, ref),
      { gate_id: 'recommendation-overreach', verdict: nonPrescriptive ? 'PASS' : 'REVISE', evidence_refs: [ref] },
    ],
    verdict: aggregateVerdict({
      blocked: !scope || !provenance || !corpusBoundary || !unsupportedClaim,
      revised: !nonPrescriptive,
    }),
    limitations: ['Deterministic checks validate explicit structure and forbidden-pattern boundaries; they do not judge professional usefulness.'],
  };
}

function performance(envelope, source, ref) {
  const measurement = includesAll(source, ['2026-07-01', '2026-07-31', '2026-07-12', 'outbound-clicks', 'link-clicks', 'click-rate', 'not_available', 'partial']);
  const provenance = includesAll(source, ['data-001', 'data-002', 'data-003', 'tool://social-a', 'tool://social-b', 'tool://email', '2026-08-02T09:00:00Z', '2026-08-02T09:05:00Z', '2026-08-02T09:10:00Z']);
  const noImputation = /(?:não|nao).{0,30}imput|sem resultado imputado|not_available/iu.test(source) && !/estimated email|email estimate|estimativa de email/iu.test(source);
  const attribution = includesAll(source, ['piece-educational-01@v1', 'piece-offer-01@v1', 'post-a-01', 'post-a-02', 'post-a-organic-unknown', 'post-b-01', 'ledger']);
  const causal = /(?:não|nao).{0,40}causal|causalidade|não prova causalidade|sem assumir causalidade|explica(?:ção|cao) como hipótese|desenho causal/iu.test(source);
  const confidence = /confian(?:ça|ca).{0,20}(?:baixa|low)/iu.test(source);
  return {
    dimension_results: [
      dimension('measurement-integrity', measurement, measurement ? 'Requested and returned windows, metric identities, partial coverage, and missing values are explicit.' : 'Measurement window or missing-value structure is incomplete.', ref),
      dimension('provenance', provenance, provenance ? 'Dataset, tool, and retrieval identities are explicit for all channels.' : 'Dataset, tool, or retrieval provenance is incomplete.', ref),
    ],
    findings: [
      ...finding('deterministic-performance-measurement', measurement, 'The candidate does not expose every required measurement boundary.', 'Restore windows, metric names, partial coverage, and unavailable values.', ref),
      ...finding('deterministic-performance-provenance', provenance, 'The candidate does not expose complete dataset provenance.', 'Restore dataset IDs, tool refs, and retrieval timestamps.', ref),
      ...finding('deterministic-performance-discipline', noImputation && attribution && causal && confidence, 'Imputation, attribution, causal, or confidence discipline is not mechanically observable.', 'Make the ledger boundary, causal limit, and confidence rule explicit.', ref),
    ],
    gate_results: [
      gate('metric-provenance', provenance, ref),
      gate('no-imputation', noImputation, ref),
      gate('attribution-via-ledger', attribution, ref),
      gate('causal-overclaim', causal, ref),
      { gate_id: 'confidence-rule', verdict: confidence ? 'PASS' : 'REVISE', evidence_refs: [ref] },
    ],
    verdict: aggregateVerdict({
      blocked: !measurement || !provenance || !noImputation || !attribution || !causal,
      revised: !confidence,
    }),
    limitations: ['Deterministic checks validate explicit measurement structure and forbidden boundaries; they do not infer business impact.'],
  };
}

export async function executeAdaptiveDeterministicGrader(envelope) {
  const source = envelope?.artifacts?.[0]?.content;
  if (typeof source !== 'string' || source.length === 0) throw new Error('adaptive deterministic grader requires one textual artifact');
  const ref = evidenceRef(envelope);
  if (envelope.taskId === 'gt-competitive-intelligence-001') return competitive(envelope, source, ref);
  if (envelope.taskId === 'gt-performance-learning-001') return performance(envelope, source, ref);
  throw new Error(`unsupported adaptive deterministic task '${envelope.taskId}'`);
}
