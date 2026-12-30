const encode = (): string => "";
const decode = (): string => "";
const encodeGitRepoPath = (): string => "";
const hostError = (): string => "";

// ok: codec-exports-encode-decode-only
export { encode };

// ok: codec-exports-encode-decode-only
export { decode };

// ok: codec-exports-encode-decode-only
export { decode, encode };

// ok: codec-exports-encode-decode-only
export {
	decode,
	encode,
};

// ruleid: codec-exports-encode-decode-only
export { encodeGitRepoPath };

// ruleid: codec-exports-encode-decode-only
export { decode, hostError };

// ruleid: codec-exports-encode-decode-only
export { encode, encode };

// ruleid: codec-exports-encode-decode-only
export const helper = (): string => "";
