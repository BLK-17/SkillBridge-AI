import {
  Target,
  TrendingUp,
  BriefcaseBusiness,
  ArrowRight,
  CircleAlert,
  CheckCircle2,
  GraduationCap,
  Building2,
  Activity,
  Lightbulb
} from 'lucide-react';

export default function SkillIntelligence({
  skills = [],
  targetRole = 'Backend Developer',
  onExplore,
  onAdd
}) {
  const normalizedSkills = Array.isArray(skills)
    ? skills
        .map((skill) => {
          const have = Number(
            skill?.have ?? skill?.currentLevel ?? skill?.current ?? 0
          );
          const need = Number(
            skill?.need ?? skill?.targetLevel ?? skill?.target ?? 0
          );
          const calculatedGap = Math.max(0, need - have);
          const gap = Math.max(0, Number(skill?.gap ?? calculatedGap));
          const marketDemand = Math.max(
            0,
            Math.min(100, Number(skill?.marketDemand ?? skill?.demand ?? 0))
          );
          const postingCount = Math.max(
            0,
            Number(skill?.postingCount ?? skill?.postings ?? 0)
          );
          const totalOpenings = Math.max(
            0,
            Number(skill?.totalOpenings ?? skill?.openings ?? 0)
          );

          const priority = (gap * 0.6) + (marketDemand * 0.4);

          return {
            ...skill,
            name: skill?.name || 'Unknown skill',
            category: skill?.category || 'Technical Skill',
            have,
            need,
            gap,
            marketDemand,
            postingCount,
            totalOpenings,
            evidence: skill?.evidence || null,
            priority
          };
        })
        .filter((skill) => skill.name && skill.gap > 0)
        .sort((a, b) => {
          if (b.priority !== a.priority) {
            return b.priority - a.priority;
          }
          if (b.gap !== a.gap) {
            return b.gap - a.gap;
          }
          return b.marketDemand - a.marketDemand;
        })
    : [];

  const topGaps = normalizedSkills.slice(0, 6);
  const totalGap = normalizedSkills.reduce((total, s) => total + s.gap, 0);
  const highestDemand =
    normalizedSkills.length > 0
      ? Math.max(...normalizedSkills.map((s) => s.marketDemand))
      : 0;
  const totalPostings = normalizedSkills.reduce(
    (total, s) => total + s.postingCount,
    0
  );
  const totalOpenings = normalizedSkills.reduce(
    (total, s) => total + s.totalOpenings,
    0
  );

  const handleExplore =
    typeof onExplore === 'function'
      ? onExplore
      : typeof onAdd === 'function'
      ? onAdd
      : undefined;

  return (
    <section className="student-intel-container">
      {/* HEADER */}
      <div className="student-intel-header">
        <div>
          <div className="student-intel-badge">
            <GraduationCap size={14} />
            <span>Skill Gap Intelligence</span>
          </div>
          <h3 className="student-intel-title">Strengthen the skills that matter</h3>
          <p className="student-intel-subtitle">
            Your current skill levels are compared with your target role and
            enriched with live labour-market demand.
          </p>
        </div>

        <div className="student-intel-target-pill">
          <Target size={15} style={{ color: '#0d9488' }} />
          <span>Target role:</span>
          <strong>{targetRole}</strong>
        </div>
      </div>

      {/* 4 SUMMARY METRICS */}
      {normalizedSkills.length > 0 && (
        <div className="student-intel-metrics-grid">
          <div className="student-intel-metric-card">
            <div className="student-intel-metric-top">
              <span className="student-intel-metric-label">Total Gap</span>
              <div
                className="student-intel-metric-icon"
                style={{ background: '#fff7ed', color: '#ea580c' }}
              >
                <Activity size={15} />
              </div>
            </div>
            <div>
              <div className="student-intel-metric-value">{totalGap} pts</div>
              <div className="student-intel-metric-sub">
                {topGaps.length} skills to strengthen
              </div>
            </div>
          </div>

          <div className="student-intel-metric-card">
            <div className="student-intel-metric-top">
              <span className="student-intel-metric-label">Peak Demand</span>
              <div
                className="student-intel-metric-icon"
                style={{ background: '#ecfdf5', color: '#059669' }}
              >
                <TrendingUp size={15} />
              </div>
            </div>
            <div>
              <div className="student-intel-metric-value">
                {Math.round(highestDemand)}%
              </div>
              <div className="student-intel-metric-sub">Live market index</div>
            </div>
          </div>

          <div className="student-intel-metric-card">
            <div className="student-intel-metric-top">
              <span className="student-intel-metric-label">Job Postings</span>
              <div
                className="student-intel-metric-icon"
                style={{ background: '#eff6ff', color: '#2563eb' }}
              >
                <BriefcaseBusiness size={15} />
              </div>
            </div>
            <div>
              <div className="student-intel-metric-value">
                {totalPostings.toLocaleString()}
              </div>
              <div className="student-intel-metric-sub">Active postings</div>
            </div>
          </div>

          <div className="student-intel-metric-card">
            <div className="student-intel-metric-top">
              <span className="student-intel-metric-label">Live Openings</span>
              <div
                className="student-intel-metric-icon"
                style={{ background: '#faf5ff', color: '#9333ea' }}
              >
                <Building2 size={15} />
              </div>
            </div>
            <div>
              <div className="student-intel-metric-value">
                {totalOpenings.toLocaleString()}
              </div>
              <div className="student-intel-metric-sub">Total positions</div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION SUBHEAD */}
      <div className="student-intel-section-subhead">
        <strong>Highest-Priority Skill Gaps</strong>
        <span>
          Showing top {topGaps.length} gaps prioritized for {targetRole}
        </span>
      </div>

      {/* SKILL GAP CARDS GRID */}
      {topGaps.length > 0 ? (
        <div className="student-intel-cards-grid">
          {topGaps.map((skill) => {
            const progress =
              skill.need > 0
                ? Math.min(100, Math.round((skill.have / skill.need) * 100))
                : 0;

            const priorityType =
              skill.gap >= 50
                ? 'high'
                : skill.gap >= 25
                ? 'medium'
                : 'low';

            const priorityText =
              skill.gap >= 50
                ? 'High priority'
                : skill.gap >= 25
                ? 'Medium priority'
                : 'Low priority';

            return (
              <article key={skill.id || skill.name} className="student-intel-card">
                {/* CARD HEADER */}
                <div className="student-intel-card-header">
                  <div className="student-intel-card-info">
                    <div className={`student-intel-card-icon ${priorityType}`}>
                      {skill.gap >= 50 ? (
                        <CircleAlert size={17} />
                      ) : (
                        <Target size={17} />
                      )}
                    </div>
                    <div className="student-intel-card-title">
                      <strong>{skill.name}</strong>
                      <span>{skill.category}</span>
                    </div>
                  </div>

                  <span className={`student-intel-priority-pill ${priorityType}`}>
                    {priorityText}
                  </span>
                </div>

                {/* LEVELS COMPARISON */}
                <div className="student-intel-levels-box">
                  <div className="student-intel-level-node">
                    <span>Current</span>
                    <strong>{skill.have}%</strong>
                  </div>
                  <ArrowRight size={14} style={{ color: '#94a3b8' }} />
                  <div className="student-intel-level-node">
                    <span>Target</span>
                    <strong>{skill.need}%</strong>
                  </div>
                  <div className="student-intel-gap-pill">
                    Gap: -{skill.gap} pts
                  </div>
                </div>

                {/* READINESS PROGRESS BAR */}
                <div className="student-intel-progress-wrap">
                  <div className="student-intel-progress-label">
                    <span>Target readiness</span>
                    <strong>{progress}%</strong>
                  </div>
                  <div className="student-intel-progress-track">
                    <div
                      className="student-intel-progress-fill"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>

                {/* MARKET DATA STRIP */}
                <div className="student-intel-market-strip">
                  <span className="student-intel-market-pill highlight">
                    <TrendingUp size={12} />
                    Demand <strong>{Math.round(skill.marketDemand)}%</strong>
                  </span>
                  <span className="student-intel-market-pill">
                    <BriefcaseBusiness size={12} />
                    {skill.postingCount} jobs
                  </span>
                  <span className="student-intel-market-pill">
                    <Building2 size={12} />
                    {skill.totalOpenings} openings
                  </span>
                </div>

                {skill.evidence && (
                  <div className="student-intel-evidence" aria-label={`${skill.name} evidence`}>
                    <div className="student-intel-evidence-header">
                      <span>Evidence status</span>
                      <strong>
                        {skill.evidence.status === 'verified'
                          ? 'Verified'
                          : skill.evidence.status === 'strong_evidence'
                          ? 'Strong evidence'
                          : skill.evidence.status === 'limited_evidence'
                          ? 'Limited evidence'
                          : 'Unverified'}
                      </strong>
                    </div>
                    <div className="student-intel-evidence-row">
                      <span>
                        Confidence: {Math.round(Number(skill.evidence.confidence || 0) * 100)}%
                      </span>
                      <span>
                        {skill.evidence.evidenceCount || 0} source{skill.evidence.evidenceCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="student-intel-evidence-sources">
                      {(skill.evidence.evidenceSources || []).map((source) => (
                        <span key={source}>{source.replace('_', ' ')}</span>
                      ))}
                    </div>
                    {skill.evidence.latestEvidenceAt && (
                      <small>
                        Latest evidence: {new Date(skill.evidence.latestEvidenceAt).toLocaleDateString()}
                      </small>
                    )}
                  </div>
                )}

                {/* AI RATIONALE */}
                <div className="student-intel-rationale">
                  <Lightbulb size={13} />
                  <span>
                    {skill.marketDemand > 0
                      ? `${skill.name} is ${skill.gap} pts below target level with high hiring velocity in current data.`
                      : `${skill.name} is below target level and strengthening it improves overall role readiness.`}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="student-intel-empty-card">
          <CheckCircle2 size={32} style={{ color: '#10b981' }} />
          <strong>No current skill gaps detected</strong>
          <p>Your tracked skills meet or exceed the target benchmarks for {targetRole}.</p>
        </div>
      )}

      {/* RECOMMENDED NEXT ACTION BANNER */}
      {topGaps.length > 0 && (
        <div className="student-intel-bottom-banner">
          <div className="student-intel-bottom-copy">
            <span className="student-intel-bottom-eyebrow">Recommended focus</span>
            <p>
              Start with <strong>{topGaps[0]?.name}</strong> because it combines your
              largest capability gap with high market demand.
            </p>
          </div>

          <button
            type="button"
            className="student-intel-cta-button"
            onClick={handleExplore}
            disabled={typeof handleExplore !== 'function'}
          >
            {typeof handleExplore === 'function'
              ? 'Explore learning path'
              : 'Add skills to continue'}
            <ArrowRight size={15} />
          </button>
        </div>
      )}
    </section>
  );
}
