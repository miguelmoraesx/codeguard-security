export function revisionsOf(files) {
  return files.filter(file => file.code.trim()).map(({ id, revision }) => ({ id, revision }));
}

export function sameRevision(left, right) {
  return left.length === right.length
    && left.every((file, index) => file.id === right[index].id && file.revision === right[index].revision);
}

export function analysisState({ running, current, report, failure }) {
  if (running) return 'running';
  if (report && !sameRevision(report.revisions, current)) return 'stale';
  if (report) {
    if (report.cancelled || report.failures.length || report.results.some(({ data }) => data.meta.partial)) return 'partial';
    return report.results.some(({ data }) => data.summary.total > 0) ? 'with-findings' : 'without-findings';
  }
  if (failure && sameRevision(failure.revisions, current)) return failure.state;
  return current.length ? 'ready' : 'idle';
}
