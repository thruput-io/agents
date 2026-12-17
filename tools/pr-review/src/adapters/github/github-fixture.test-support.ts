import { faker } from "@faker-js/faker";
import {
	getPullsCreateReviewResponseMock,
	getPullsGetResponseMock,
	type PullRequest,
	type PullRequestReview,
} from "../../generated/adapters/github/client.g.ts";

const CHANGED_FILES = 2;
const ADDITIONS = 10;
const DELETIONS = 4;
const CHANGED_FILES_KEY = "changed_files";
const MERGEABLE_STATE_KEY = "mergeable_state";

faker.seed(1);
const basePr = getPullsGetResponseMock();

const samplePr: PullRequest = {
	...basePr,
	state: "open",
	[MERGEABLE_STATE_KEY]: "clean",
	[CHANGED_FILES_KEY]: CHANGED_FILES,
	additions: ADDITIONS,
	deletions: DELETIONS,
	base: { ...basePr.base, sha: "base111" },
	head: { ...basePr.head, sha: "head222" },
};

const sampleReview = (id: number, state: string): PullRequestReview =>
	getPullsCreateReviewResponseMock({ id, state });

export { samplePr, sampleReview };
