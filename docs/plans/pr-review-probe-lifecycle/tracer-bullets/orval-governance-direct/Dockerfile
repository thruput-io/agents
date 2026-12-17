FROM node:24-slim
WORKDIR /bullet
COPY docs/plans/pr-review-probe-lifecycle/tracer-bullets/orval-governance-direct/package.json ./
RUN npm install --no-audit --no-fund
COPY schemas/governance ./schemas/governance
COPY docs/plans/pr-review-probe-lifecycle/tracer-bullets/orval-governance-direct/domain.openapi.json ./
COPY docs/plans/pr-review-probe-lifecycle/tracer-bullets/orval-governance-direct/orval.config.json ./
COPY docs/plans/pr-review-probe-lifecycle/tracer-bullets/orval-governance-direct/apply-allof.mjs ./
COPY docs/plans/pr-review-probe-lifecycle/tracer-bullets/orval-governance-direct/run.sh ./
CMD ["./run.sh"]
