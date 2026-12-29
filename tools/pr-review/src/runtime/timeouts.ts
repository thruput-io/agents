const MS_PER_SECOND = 1000;
const DEFAULT_ACK_TIMEOUT_SECONDS = 30;
const DEFAULT_GRACE_SECONDS = 30;

interface ProbeTimeouts {
	readonly ackTimeoutMs: number;
	readonly execTimeoutMs: number;
}

interface TimeoutOverrides {
	readonly ackSeconds: string;
	readonly maxSeconds: string;
}

const parsePositiveSeconds = (raw: string, fallback: number): number => {
	if (raw.trim().length === 0) {
		return fallback;
	}
	const parsed = Number(raw);
	if (Number.isFinite(parsed) && parsed > 0) {
		return parsed;
	}
	return fallback;
};

const resolveTimeouts = (
	maxTimeSeconds: number,
	overrides: TimeoutOverrides,
): ProbeTimeouts => ({
	ackTimeoutMs:
		parsePositiveSeconds(overrides.ackSeconds, DEFAULT_ACK_TIMEOUT_SECONDS) *
		MS_PER_SECOND,
	execTimeoutMs:
		parsePositiveSeconds(
			overrides.maxSeconds,
			maxTimeSeconds + DEFAULT_GRACE_SECONDS,
		) * MS_PER_SECOND,
});

export { type ProbeTimeouts, resolveTimeouts, type TimeoutOverrides };
